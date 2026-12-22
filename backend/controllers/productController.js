const db = require("../config/db");
const ProductModel = require("../models/productModel");
const { broadcast, emitToUser } = require("../services/socketService");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;
async function getLowStockThreshold(executor = db) {
  const [rows] = await executor.query("SELECT setting_value FROM platform_settings WHERE setting_key = 'low_stock_threshold'");
  const threshold = Number(rows[0]?.setting_value);
  return Number.isFinite(threshold) && threshold >= 0 ? threshold : 3;
}
const allowedCategories = new Set(["vegetables", "fruits", "herbs", "others"]);
const qualityGrades = new Set(["premium", "grade_a", "grade_b", "organic_standard"]);
const productionMethods = new Set([
  "organic",
  "rooftop_hydroponic",
  "soil_pot",
  "aquaponic",
  "chemical_free",
]);

function normalizeEnumValue(value, allowedValues, aliases = {}) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return aliases[normalized] || (allowedValues.has(normalized) ? normalized : null);
}

function removePrivateProductFields(product) {
  if (product.stock_available !== undefined) {
    product.quantity_available = Number(product.stock_available);
    delete product.stock_available;
  }
  delete product.minimum_acceptable_price;
  delete product.gardener_email;
  delete product.gardener_phone;
  delete product.rooftop_location;
  delete product.pickup_information;
  if (product.location_visibility === "hidden") {
    product.general_area = null;
    delete product.latitude;
    delete product.longitude;
  } else if (product.location_visibility === "approximate") {
    product.latitude = product.latitude == null ? null : Number(Number(product.latitude).toFixed(2));
    product.longitude = product.longitude == null ? null : Number(Number(product.longitude).toFixed(2));
  } else {
    delete product.latitude;
    delete product.longitude;
  }
}

// 1. Create Product
const createProduct = async (req, res) => {
  let connection;
  try {
    if (req.user.role !== "gardener") {
      return res.status(403).json({
        success: false,
        message: "Only gardeners can add produce listings.",
      });
    }

    const {
      product_name,
      category,
      description,
      price,
      quantity_available,
      unit,
      freshness_note,
      image_url,
      availability,
      harvest_date,
      expected_harvest_date,
      best_before_date,
      freshness_status,
      quality_grade,
      production_method,
      min_purchase_qty,
      max_purchase_qty,
      harvest_availability,
      bulk_pricing,
      allow_negotiation,
      min_negotiable_price,
      minimum_acceptable_price,
    } = req.body;

    if (!product_name || !category || price === undefined || quantity_available === undefined || !String(image_url || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields (Product name, category, price, quantity) and upload a real product photo.",
      });
    }

    const normalizedCategory = String(category).trim().toLowerCase();
    const initialQty = Number(quantity_available);
    const initialPrice = Number(price);
    const normalizedQuality = normalizeEnumValue(quality_grade || "grade_a", qualityGrades, {
      "grade_a": "grade_a",
      "grade_b": "grade_b",
      "organic_standard": "organic_standard",
    });
    const normalizedProduction = normalizeEnumValue(production_method || "organic", productionMethods, {
      "organic_rooftop": "organic",
      "soil_pot": "soil_pot",
    });

    if (!allowedCategories.has(normalizedCategory)) {
      return res.status(400).json({ success: false, message: "Choose a valid produce category." });
    }
    if (!Number.isFinite(initialPrice) || initialPrice <= 0 ||
        !Number.isFinite(initialQty) || initialQty < 0) {
      return res.status(400).json({ success: false, message: "Price must be positive and stock cannot be negative." });
    }
    if (!normalizedQuality || !normalizedProduction) {
      return res.status(400).json({ success: false, message: "Choose a valid quality grade and production method." });
    }

    const currentUserId = getUserId(req.user);

    connection = await db.getConnection();
    await connection.beginTransaction();

    // Ensure gardener profile exists
    const [pCheck] = await connection.query(
      "SELECT * FROM gardener_profiles WHERE user_id = ?",
      [currentUserId]
    );
    if (pCheck.length === 0) {
      await connection.query(
        "INSERT INTO gardener_profiles (user_id, pickup_information) VALUES (?, 'Direct rooftop pickup')",
        [currentUserId]
      );
    }

    const resolvedAvailability = availability || (initialQty > 0 ? "available" : "unavailable");
    const resolvedHarvestAvail = harvest_availability || (initialQty > 0 ? "available_now" : "out_of_stock");

    let formattedBulkPricing = null;
    if (bulk_pricing) {
      formattedBulkPricing = typeof bulk_pricing === "object" ? JSON.stringify(bulk_pricing) : bulk_pricing;
    }

    const [insertResult] = await connection.query(
      `INSERT INTO products (
        gardener_user_id, product_name, category, description, price, quantity_available, unit,
        freshness_note, availability, harvest_date, expected_harvest_date, best_before_date,
        freshness_status, quality_grade, production_method, min_purchase_qty, max_purchase_qty,
        harvest_availability, bulk_pricing, allow_negotiation, minimum_acceptable_price, opening_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        currentUserId,
        product_name.trim(),
        normalizedCategory,
        description || "",
        initialPrice,
        initialQty,
        unit || "kg",
        freshness_note || "Freshly harvested today",
        resolvedAvailability,
        harvest_date || null,
        expected_harvest_date || null,
        best_before_date || null,
        freshness_status || "freshly_harvested",
        normalizedQuality,
        normalizedProduction,
        min_purchase_qty ? parseFloat(min_purchase_qty) : 1.00,
        max_purchase_qty ? parseFloat(max_purchase_qty) : null,
        resolvedHarvestAvail,
        formattedBulkPricing,
        allow_negotiation === undefined || allow_negotiation === null ? 1 : (allow_negotiation ? 1 : 0),
        (minimum_acceptable_price ?? min_negotiable_price) != null
          ? Number(minimum_acceptable_price ?? min_negotiable_price)
          : null,
        initialQty,
      ]
    );

    const productId = insertResult.insertId;

    if (image_url) {
      await connection.query(
        "INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)",
        [productId, image_url]
      );
    }

    // Initial stock-in audit log
    await connection.query(
      `INSERT INTO inventory_logs
       (product_id, gardener_user_id, changed_by_user_id, quantity_before, quantity_after,
        quantity_delta, reserved_before, reserved_after, change_type, reason)
       VALUES (?, ?, ?, 0, ?, ?, 0, 0, 'opening_stock', 'Initial produce listing creation')`,
      [productId, currentUserId, currentUserId, initialQty, initialQty]
    );

    const followedBuyerNotifications = [];
    if (resolvedAvailability === "available" && initialQty > 0) {
      const [followers] = await connection.query(
        `SELECT f.buyer_user_id
         FROM gardener_follows f
         JOIN users buyer ON buyer.user_id = f.buyer_user_id AND buyer.account_status = 'active'
         WHERE f.gardener_user_id = ?`,
        [currentUserId],
      );
      for (const follower of followers) {
        const title = `New harvest from ${req.user.fullName || req.user.full_name || "a gardener you follow"}`;
        const message = `${String(product_name).trim()} is now listed for BDT ${initialPrice.toFixed(2)} per ${unit || "kg"}.`;
        const [notification] = await connection.query(
          `INSERT IGNORE INTO notifications
           (user_id, title, message, notification_type, related_product_id)
           VALUES (?, ?, ?, 'new_product', ?)`,
          [follower.buyer_user_id, title, message, productId],
        );
        if (notification.affectedRows > 0) {
          followedBuyerNotifications.push({
            notification_id: notification.insertId,
            user_id: Number(follower.buyer_user_id),
            title,
            message,
            notification_type: "new_product",
            related_product_id: Number(productId),
            is_read: 0,
            created_at: new Date().toISOString(),
          });
        }
      }
    }

    await connection.commit();

    for (const notification of followedBuyerNotifications) {
      emitToUser(notification.user_id, "notification:new", notification);
    }

    broadcast("product:created", {
      product_id: productId,
      product_name,
      price: initialPrice,
      quantity_available: initialQty,
      availability: resolvedAvailability,
      harvest_availability: resolvedHarvestAvail,
    });

    return res.status(201).json({
      success: true,
      message: "Produce listing created successfully!",
      productId,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Create Product Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    if (connection) connection.release();
  }
};

// 2. Public products list with advanced filters
const getProducts = async (req, res) => {
  try {
    const {
      area,
      category,
      search,
      user_lat,
      user_lng,
      radius_km,
      min_price,
      max_price,
      availability,
      harvest_availability,
      freshness_status,
      quality_grade,
      sortBy,
    } = req.query;

    const hasUserCoordinates =
      user_lat !== undefined &&
      user_lng !== undefined &&
      Number.isFinite(Number(user_lat)) &&
      Number.isFinite(Number(user_lng)) &&
      Number(user_lat) >= -90 &&
      Number(user_lat) <= 90 &&
      Number(user_lng) >= -180 &&
      Number(user_lng) <= 180;

    let query = `
      SELECT 
        p.*, 
        GREATEST(0, p.quantity_available - p.quantity_reserved) AS stock_available,
        u.full_name AS gardener_name,
        COALESCE(rating_summary.gardener_avg_rating, 0) AS gardener_rating,
        COALESCE(rating_summary.gardener_review_count, 0) AS gardener_review_count,
        gp.general_area, 
        gp.rooftop_location,
        gp.pickup_information,
        gp.latitude,
        gp.longitude,
        gp.location_visibility,
        pi.image_path AS image_url
    `;

    const params = [];

    // Haversine distance formula if coordinates provided
    if (hasUserCoordinates) {
      query += `,
        CASE WHEN gp.location_visibility = 'approximate' THEN ROUND((6371 * acos(
          LEAST(1.0, GREATEST(-1.0,
            cos(radians(?)) * cos(radians(ROUND(gp.latitude, 2))) *
            cos(radians(ROUND(gp.longitude, 2)) - radians(?)) +
            sin(radians(?)) * sin(radians(ROUND(gp.latitude, 2)))
          ))
        )), 1) ELSE NULL END AS distance_km
      `;
      params.push(
        parseFloat(user_lat),
        parseFloat(user_lng),
        parseFloat(user_lat)
      );
    }

    query += `
      FROM products p
      JOIN users u ON p.gardener_user_id = u.user_id
      LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
      LEFT JOIN (
        SELECT r.gardener_user_id, AVG(r.rating) AS gardener_avg_rating, COUNT(*) AS gardener_review_count
        FROM reviews r
        LEFT JOIN review_moderation rm ON rm.review_id = r.review_id
        WHERE r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'
          AND COALESCE(rm.status, 'visible') = 'visible'
        GROUP BY r.gardener_user_id
      ) rating_summary ON rating_summary.gardener_user_id = u.user_id
      LEFT JOIN (
        SELECT product_id, image_path 
        FROM product_images 
        WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
      ) pi ON p.product_id = pi.product_id
      WHERE p.deleted_at IS NULL
    `;

    // Filter by availability
    if (availability === "out_of_stock") {
      query += ` AND p.quantity_available <= p.quantity_reserved`;
    } else if (availability === "available") {
      query += ` AND p.availability = 'available' AND p.quantity_available > p.quantity_reserved`;
    } else if (availability && availability !== "all") {
      query += ` AND p.availability = ?`;
      params.push(availability);
    } else if (!availability) {
      query += ` AND p.availability = 'available' AND p.quantity_available > p.quantity_reserved`;
    }

    if (harvest_availability && harvest_availability !== "all") {
      query += ` AND p.harvest_availability = ?`;
      params.push(harvest_availability);
    }

    if (freshness_status && freshness_status !== "all") {
      query += ` AND p.freshness_status = ?`;
      params.push(freshness_status);
    }

    if (quality_grade && quality_grade !== "all") {
      query += ` AND p.quality_grade = ?`;
      params.push(quality_grade);
    }

    if (area && area !== "All" && area !== "all") {
      query += ` AND (LOWER(TRIM(gp.general_area)) = LOWER(TRIM(?)) OR LOWER(TRIM(gp.rooftop_location)) LIKE LOWER(CONCAT('%', ?, '%')))`;
      params.push(area, area);
    }

    if (category && category.toLowerCase() !== "all") {
      query += ` AND p.category = ?`;
      params.push(category.toLowerCase());
    }

    if (search && search.trim() !== "") {
      query += ` AND (p.product_name LIKE ? OR p.description LIKE ? OR gp.general_area LIKE ? OR gp.rooftop_location LIKE ?)`;
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    if (min_price !== undefined && min_price !== "") {
      query += ` AND p.price >= ?`;
      params.push(parseFloat(min_price));
    }

    if (max_price !== undefined && max_price !== "") {
      query += ` AND p.price <= ?`;
      params.push(parseFloat(max_price));
    }

    if (hasUserCoordinates && radius_km && radius_km !== "all") {
      const maxDistance = parseFloat(radius_km);
      if (!isNaN(maxDistance) && maxDistance > 0) {
        query += ` HAVING distance_km <= ?`;
        params.push(maxDistance);
      }
    }

    // Sorting
    if (sortBy === "distance" && hasUserCoordinates) {
      query += ` ORDER BY distance_km IS NULL ASC, distance_km ASC`;
    } else if (sortBy === "price-low") {
      query += ` ORDER BY p.price ASC`;
    } else if (sortBy === "price-high") {
      query += ` ORDER BY p.price DESC`;
    } else if (sortBy === "name") {
      query += ` ORDER BY p.product_name ASC`;
    } else if (sortBy === "rating-high") {
      query += ` ORDER BY rating_summary.gardener_avg_rating IS NULL ASC, rating_summary.gardener_avg_rating DESC, rating_summary.gardener_review_count DESC, p.created_at DESC`;
    } else if (sortBy === "rating-low") {
      query += ` ORDER BY rating_summary.gardener_avg_rating IS NULL ASC, rating_summary.gardener_avg_rating ASC, rating_summary.gardener_review_count DESC, p.created_at DESC`;
    } else if (sortBy === "harvest") {
      query += ` ORDER BY p.harvest_date DESC, p.created_at DESC`;
    } else if (sortBy === "newest") {
      query += ` ORDER BY p.created_at DESC`;
    } else if (hasUserCoordinates) {
      query += ` ORDER BY distance_km IS NULL ASC, distance_km ASC`;
    } else {
      query += ` ORDER BY p.created_at DESC`;
    }

    const [products] = await db.query(query, params);
    products.forEach(removePrivateProductFields);
    return res.status(200).json({ success: true, count: products.length, data: products });
  } catch (error) {
    console.error("Get Products Error:", error);
    return res.status(500).json({ success: false, message: "Could not load produce listings." });
  }
};

// 3. Single Product Details by ID
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    const { user_lat, user_lng } = req.query;

    const [rows] = await db.query(
      `SELECT 
         p.*, 
        GREATEST(0, p.quantity_available - p.quantity_reserved) AS stock_available,
         u.full_name AS gardener_name, 
         COALESCE(rating_summary.gardener_avg_rating, 0) AS gardener_rating,
         COALESCE(rating_summary.gardener_review_count, 0) AS gardener_review_count,
         gp.general_area, 
         gp.rooftop_location,
         gp.pickup_information,
         gp.gardening_bio,
         gp.latitude,
         gp.longitude,
         gp.location_visibility,
         gp.phone AS gardener_phone,
         pi.image_path AS image_url
       FROM products p
       JOIN users u ON p.gardener_user_id = u.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
       LEFT JOIN (
         SELECT r.gardener_user_id, AVG(r.rating) AS gardener_avg_rating, COUNT(*) AS gardener_review_count
         FROM reviews r
         LEFT JOIN review_moderation rm ON rm.review_id = r.review_id
         WHERE r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'
           AND COALESCE(rm.status, 'visible') = 'visible'
         GROUP BY r.gardener_user_id
       ) rating_summary ON rating_summary.gardener_user_id = u.user_id
       LEFT JOIN (
         SELECT product_id, image_path 
         FROM product_images 
         WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
       ) pi ON p.product_id = pi.product_id
       WHERE p.product_id = ? AND p.deleted_at IS NULL`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    const product = rows[0];

    // Compute distance if coords given
    if (
      user_lat !== undefined &&
      user_lng !== undefined &&
      product.location_visibility === "approximate" &&
      product.latitude !== null &&
      product.longitude !== null
    ) {
      const lat1 = parseFloat(user_lat);
      const lon1 = parseFloat(user_lng);
      const lat2 = Number(Number(product.latitude).toFixed(2));
      const lon2 = Number(Number(product.longitude).toFixed(2));
      const R = 6371;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      product.distance_km = Number((R * c).toFixed(2));
    }

    // Get all photos for product
    const [images] = await db.query(
      "SELECT image_id, image_path, is_primary FROM product_images WHERE product_id = ?",
      [id]
    );
    product.images = images;
    removePrivateProductFields(product);

    return res.status(200).json({ success: true, data: product });
  } catch (error) {
    console.error("Get Product Details Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 4. Update Product
const updateProduct = async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    const currentUserId = getUserId(req.user);
    const {
      product_name,
      category,
      description,
      price,
      quantity_available,
      unit,
      freshness_note,
      availability,
      image_url,
      harvest_date,
      expected_harvest_date,
      best_before_date,
      freshness_status,
      quality_grade,
      production_method,
      min_purchase_qty,
      max_purchase_qty,
      harvest_availability,
      bulk_pricing,
      allow_negotiation,
      min_negotiable_price,
      minimum_acceptable_price,
    } = req.body;

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [existing] = await connection.query(
      "SELECT * FROM products WHERE product_id = ? AND (gardener_user_id = ? OR ? = 'admin') FOR UPDATE",
      [id, currentUserId, req.user.role]
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(403).json({
        success: false,
        message: "You can only edit your own produce listings.",
      });
    }

    const prevProduct = existing[0];
    const prevQty = parseFloat(prevProduct.quantity_available) || 0;
    const newQty = quantity_available !== undefined ? Number(quantity_available) : prevQty;
    const newPrice = price !== undefined ? parseFloat(price) : parseFloat(prevProduct.price);
    const normalizedCategory = category ? category.toLowerCase() : prevProduct.category;
    const normalizedQuality = normalizeEnumValue(
      quality_grade ?? prevProduct.quality_grade,
      qualityGrades,
    );
    const normalizedProduction = normalizeEnumValue(
      production_method ?? prevProduct.production_method,
      productionMethods,
      { "organic_rooftop": "organic" },
    );
    const nextAllowNegotiation = allow_negotiation !== undefined
      ? Boolean(allow_negotiation)
      : Boolean(prevProduct.allow_negotiation);
    const rawMinimumPrice = minimum_acceptable_price ?? min_negotiable_price;
    const hasMinimumPrice = rawMinimumPrice !== undefined && rawMinimumPrice !== null && String(rawMinimumPrice).trim() !== "";
    const minimumPriceValue = nextAllowNegotiation && hasMinimumPrice ? Number(rawMinimumPrice) : null;

    if (
      !Number.isFinite(newQty) ||
      newQty < Number(prevProduct.quantity_reserved) ||
      !Number.isFinite(newPrice) ||
      newPrice <= 0 ||
      (minimumPriceValue !== null && (!Number.isFinite(minimumPriceValue) || minimumPriceValue <= 0)) ||
      !allowedCategories.has(normalizedCategory) ||
      !normalizedQuality ||
      !normalizedProduction
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Stock cannot be below reserved stock; provide a valid price, category, quality, and production method.",
      });
    }

    let formattedBulkPricing = prevProduct.bulk_pricing;
    if (bulk_pricing !== undefined) {
      formattedBulkPricing = typeof bulk_pricing === "object" ? JSON.stringify(bulk_pricing) : bulk_pricing;
    }

    await connection.query(
      `UPDATE products 
       SET product_name = ?, category = ?, description = ?, price = ?, 
           quantity_available = ?, unit = ?, freshness_note = ?, availability = ?,
           harvest_date = ?, expected_harvest_date = ?, best_before_date = ?,
           freshness_status = ?, quality_grade = ?, production_method = ?,
           min_purchase_qty = ?, max_purchase_qty = ?, harvest_availability = ?,
           bulk_pricing = ?, allow_negotiation = ?, minimum_acceptable_price = ?
       WHERE product_id = ?`,
      [
        product_name || prevProduct.product_name,
        category ? category.toLowerCase() : prevProduct.category,
        description !== undefined ? description : prevProduct.description,
        newPrice,
        newQty,
        unit || prevProduct.unit,
        freshness_note || prevProduct.freshness_note,
        availability || prevProduct.availability,
        harvest_date !== undefined ? (harvest_date || null) : prevProduct.harvest_date,
        expected_harvest_date !== undefined ? (expected_harvest_date || null) : prevProduct.expected_harvest_date,
        best_before_date !== undefined ? (best_before_date || null) : prevProduct.best_before_date,
        freshness_status || prevProduct.freshness_status,
        normalizedQuality,
        normalizedProduction,
        min_purchase_qty !== undefined ? parseFloat(min_purchase_qty) : prevProduct.min_purchase_qty,
        max_purchase_qty !== undefined ? (max_purchase_qty ? parseFloat(max_purchase_qty) : null) : prevProduct.max_purchase_qty,
        harvest_availability || prevProduct.harvest_availability,
        formattedBulkPricing,
        nextAllowNegotiation ? 1 : 0,
        minimumPriceValue,
        id,
      ]
    );

    // If quantity changed, log into inventory_logs
    if (Math.abs(newQty - prevQty) > 0.0001) {
      await connection.query(
        `INSERT INTO inventory_logs
         (product_id, gardener_user_id, changed_by_user_id, quantity_before, quantity_after,
          quantity_delta, reserved_before, reserved_after, change_type, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'adjustment', 'Listing details edited by gardener')`,
        [
          id,
          prevProduct.gardener_user_id,
          currentUserId,
          prevQty,
          newQty,
          newQty - prevQty,
          prevProduct.quantity_reserved,
          prevProduct.quantity_reserved,
        ]
      );
    }

    if (image_url) {
      const [imgCheck] = await connection.query(
        "SELECT * FROM product_images WHERE product_id = ?",
        [id]
      );
      if (imgCheck.length > 0) {
        await connection.query(
          "UPDATE product_images SET image_path = ? WHERE product_id = ?",
          [image_url, id]
        );
      } else {
        await connection.query(
          "INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)",
          [id, image_url]
        );
      }
    }

    if (req.user.role === "admin") {
      await writeActivityLog(connection, {
        actorUserId: currentUserId,
        action: "product.admin_updated",
        entityType: "product",
        entityId: Number(id),
        details: { product_name: product_name || prevProduct.product_name },
      });
    }

    await connection.commit();

    broadcast("product:updated", {
      product_id: Number(id),
      product_name: product_name || prevProduct.product_name,
      price: newPrice,
      quantity_available: newQty,
      availability: availability || prevProduct.availability,
    });

    return res.status(200).json({ success: true, message: "Produce updated successfully!" });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Update Product Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    if (connection) connection.release();
  }
};

// 5. Toggle or update product status (pause / resume)
const updateProductStatus = async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    const currentUserId = getUserId(req.user);
    const { availability } = req.body || {};
    const productId = Number(id);
    if (!Number.isSafeInteger(productId) || productId < 1) {
      return res.status(400).json({ success: false, message: "A valid product ID is required." });
    }

    if (!["available", "unavailable", "paused"].includes(availability)) {
      return res.status(400).json({ success: false, message: "Invalid status value." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [existing] = await connection.query(
      "SELECT * FROM products WHERE product_id = ? AND (gardener_user_id = ? OR ? = 'admin') FOR UPDATE",
      [productId, currentUserId, req.user.role],
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Unauthorized to update listing status." });
    }

    const harvestAvail = availability === "available" ? "available_now" : "temporarily_unavailable";

    await connection.query(
      "UPDATE products SET availability = ?, harvest_availability = ? WHERE product_id = ?",
      [availability, harvestAvail, productId],
    );
    if (req.user.role === "admin") {
      await writeActivityLog(connection, {
        actorUserId: currentUserId,
        action: "product.admin_status_changed",
        entityType: "product",
        entityId: productId,
        details: { old_status: existing[0].availability, new_status: availability },
      });
    }
    await connection.commit();

    broadcast("product:status_changed", { product_id: productId, availability, harvest_availability: harvestAvail });

    return res.status(200).json({
      success: true,
      message: `Listing is now ${availability}.`,
      availability,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Update Product Status Error:", error.message);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    if (connection) connection.release();
  }
};

// 5b. Quick Stock Update for Gardener
const updateProductStock = async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    const currentUserId = getUserId(req.user);
    const { quantity_available } = req.body;

    if (quantity_available === undefined || !Number.isFinite(Number(quantity_available)) || Number(quantity_available) < 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid non-negative stock quantity.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [existing] = await connection.query(
      "SELECT * FROM products WHERE product_id = ? AND (gardener_user_id = ? OR ? = 'admin') FOR UPDATE",
      [id, currentUserId, req.user.role]
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(403).json({
        success: false,
        message: "You can only update stock for your own produce listings.",
      });
    }

    const prevQty = parseFloat(existing[0].quantity_available) || 0;
    const newQty = parseFloat(quantity_available);
    if (newQty < Number(existing[0].quantity_reserved)) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Stock cannot be reduced below the ${existing[0].quantity_reserved} units already reserved.`,
      });
    }
    let updatedAvailability = existing[0].availability;
    let harvestAvail = existing[0].harvest_availability;

    if (newQty === 0) {
      updatedAvailability = "unavailable";
      harvestAvail = "out_of_stock";
    } else if (existing[0].availability === "unavailable" && newQty > 0) {
      updatedAvailability = "available";
      harvestAvail = "available_now";
    }

    await connection.query(
      "UPDATE products SET quantity_available = ?, availability = ?, harvest_availability = ? WHERE product_id = ?",
      [newQty, updatedAvailability, harvestAvail, id]
    );

    // Audit log
    await connection.query(
      `INSERT INTO inventory_logs
       (product_id, gardener_user_id, changed_by_user_id, quantity_before, quantity_after,
        quantity_delta, reserved_before, reserved_after, change_type, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Direct stock update from dashboard')`,
      [
        id,
        existing[0].gardener_user_id,
        currentUserId,
        prevQty,
        newQty,
        newQty - prevQty,
        existing[0].quantity_reserved,
        existing[0].quantity_reserved,
        newQty >= prevQty ? "stock_in" : "stock_out",
      ]
    );

    const lowStockThreshold = await getLowStockThreshold(connection);
    const remainingStock = newQty - Number(existing[0].quantity_reserved);
    if (req.user.role === "admin") {
      await writeActivityLog(connection, {
        actorUserId: currentUserId,
        action: "product.admin_stock_changed",
        entityType: "product",
        entityId: Number(id),
        details: { old_quantity: prevQty, new_quantity: newQty },
      });
    }

    await connection.commit();

    broadcast("inventory:changed", { product_id: Number(id), quantity_available: newQty, availability: updatedAvailability });
    if (remainingStock > 0 && remainingStock <= lowStockThreshold) emitToUser(existing[0].gardener_user_id, "notification:new", { title: "Low stock alert", message: `${existing[0].product_name} has only ${remainingStock} ${existing[0].unit} left.`, notification_type: "stock" });

    return res.status(200).json({
      success: true,
      message: `Stock updated to ${newQty} ${existing[0].unit || "unit(s)"}.`,
      quantity_available: newQty,
      availability: updatedAvailability,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Update Stock Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    if (connection) connection.release();
  }
};

// 6. Delete Product
const deleteProduct = async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    const currentUserId = getUserId(req.user);
    const productId = Number(id);
    if (!Number.isSafeInteger(productId) || productId < 1) {
      return res.status(400).json({ success: false, message: "A valid product ID is required." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [existing] = await connection.query(
      "SELECT product_name FROM products WHERE product_id = ? AND (gardener_user_id = ? OR ? = 'admin') FOR UPDATE",
      [productId, currentUserId, req.user.role],
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Unauthorized to delete this listing." });
    }

    await connection.query(
      "UPDATE products SET deleted_at = NOW(), availability = 'unavailable' WHERE product_id = ?",
      [productId],
    );
    if (req.user.role === "admin") {
      await writeActivityLog(connection, {
        actorUserId: currentUserId,
        action: "product.admin_deleted",
        entityType: "product",
        entityId: productId,
        details: { product_name: existing[0].product_name },
      });
    }
    await connection.commit();

    return res.status(200).json({ success: true, message: "Listing deleted successfully." });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Delete Product Error:", error.message);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    if (connection) connection.release();
  }
};

// 7. Admin: Get all products for moderation
const getAdminProducts = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const [products] = await db.query(
      `SELECT p.*, u.full_name AS gardener_name, gp.general_area, gp.rooftop_location
       FROM products p
       JOIN users u ON p.gardener_user_id = u.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
       ORDER BY p.created_at DESC`
    );

    return res.status(200).json({ success: true, data: products });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  updateProductStatus,
  updateProductStock,
  deleteProduct,
  getAdminProducts,
  addProduct: createProduct,
};
