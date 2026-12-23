require("dotenv").config({ path: require("node:path").join(__dirname, ".env") });

const bcrypt = require("bcryptjs");
const fs = require("node:fs");
const path = require("node:path");
const db = require("./config/db");
const { ensureReverseAuctionTables } = require("./services/reverseAuctionService");
const { createPickupOtp, decryptPickupOtp } = require("./services/pickupOtpService");
const { pickImage } = require("./scripts/seed_product_images");

const databaseName = process.env.DB_NAME || "agrilink_db";
const databaseHost = process.env.DB_HOST || "127.0.0.1";
const localSeedPassword = process.env.LOCAL_SEED_PASSWORD;

function checkSafetyGuards() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Local test data seeding is disabled when NODE_ENV=production.");
  }
  if (process.env.ALLOW_LOCAL_SEED !== "true") {
    throw new Error("Set ALLOW_LOCAL_SEED=true in this terminal to confirm local test-data seeding.");
  }
  if (/(prod|production|live)/i.test(databaseName)) {
    throw new Error(`Refusing to seed a database whose name looks production-like: ${databaseName}`);
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(databaseHost) &&
      process.env.ALLOW_REMOTE_LOCAL_SEED !== "true") {
    throw new Error("Remote database seeding requires ALLOW_REMOTE_LOCAL_SEED=true.");
  }
  if (!localSeedPassword || localSeedPassword.length < 12) {
    throw new Error("Set LOCAL_SEED_PASSWORD to a password of at least 12 characters.");
  }
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function localSqlDateTime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function localSqlDate(date) {
  return localSqlDateTime(date).slice(0, 10);
}

function monthDate(year, monthIndex, day, hour = 11) {
  const date = new Date(year, monthIndex, day, hour, 0, 0, 0);
  const monthEnd = new Date(year, monthIndex + 1, 0).getDate();
  date.setDate(Math.min(day, monthEnd));
  return date;
}

function buildHistoricalOrderSpecs(ids, productDefinitions, now = new Date()) {
  const productKeys = ["tomatoes", "papaya", "spinach", "cucumber", "chilies", "coriander", "mint"];
  const gardenerKeys = ["gardener", "gardenerTwo", "gardenerThree", "gardenerFour", "gardenerFive"];
  const paymentMethods = ["bkash_manual", "nagad_manual", "cash_on_pickup"];
  const supplementalProducts = productDefinitions.filter((entry) => entry.key.startsWith("catalog"));
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const specs = [];
  let monthIndex = 0;
  for (let cursor = new Date(2025, 0, 1); cursor < currentMonth; cursor.setMonth(cursor.getMonth() + 1)) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const monthKey = `${year}${String(month + 1).padStart(2, "0")}`;
    const gardenerKey = monthIndex % 2 === 0 ? "gardener" : "gardenerTwo";
    const buyerKey = monthIndex % 3 === 0 ? "buyerTwo" : "buyer";
    const productKey = productKeys[monthIndex % productKeys.length];
    const product = productDefinitions.find((entry) => entry.key === productKey);
    const seasonalFactor = [0.92, 1.04, 0.97, 1.08, 1.0, 0.95][month % 6];
    const unitPrice = roundMoney(product.price * seasonalFactor);
    const quantity = year < now.getFullYear() ? 1 : 2;
    const completionDate = monthDate(year, month, 18 + (monthIndex % 8), 10 + (monthIndex % 7));
    const method = paymentMethods[monthIndex % paymentMethods.length];
    const transactionPrefix = method === "bkash_manual" ? "BKS" : method === "nagad_manual" ? "NGD" : "CASH";
    specs.push({
      key: `history${monthKey}`,
      orderNumber: `AGL-HIST-${monthKey}`,
      buyerId: ids[buyerKey],
      gardenerId: ids[gardenerKey],
      status: "completed",
      paymentMethod: method,
      paymentStatus: "confirmed",
      transactionId: `${transactionPrefix}-HIST-${monthKey}`,
      completionDate,
      notes: `Synthetic local analytics fixture: completed ${product.name.toLowerCase()} sale for ${monthKey}.`,
      pickupPreference: "Self-pickup arranged with the gardener.",
      items: [{ key: productKey, quantity, unitPrice }],
    });

    for (let saleIndex = 0; saleIndex < 5; saleIndex += 1) {
      const catalogProduct = supplementalProducts[(monthIndex * 5 + saleIndex) % supplementalProducts.length];
      const sellerKey = gardenerKeys.find((key) => Number(ids[key]) === Number(catalogProduct.gardenerId));
      const saleMethod = paymentMethods[(monthIndex + saleIndex) % paymentMethods.length];
      const salePrefix = saleMethod === "bkash_manual" ? "BKS" : saleMethod === "nagad_manual" ? "NGD" : "CASH";
      const saleQuantity = (monthIndex + saleIndex) % 3 === 0 ? 2 : 1;
      const saleDate = monthDate(year, month, [4, 9, 14, 19, 24][saleIndex], 10 + ((monthIndex + saleIndex) % 7));
      specs.push({
        key: `history${monthKey}extra${saleIndex + 1}`,
        orderNumber: `AGL-HIST-${monthKey}-E${saleIndex + 1}`,
        buyerId: ids[(monthIndex + saleIndex) % 2 === 0 ? "buyer" : "buyerTwo"],
        gardenerId: ids[sellerKey || "gardener"],
        status: "completed",
        paymentMethod: saleMethod,
        paymentStatus: "confirmed",
        transactionId: `${salePrefix}-HIST-${monthKey}-E${saleIndex + 1}`,
        completionDate: saleDate,
        notes: `Synthetic local analytics fixture: completed ${catalogProduct.name.toLowerCase()} sale for ${monthKey}.`,
        pickupPreference: "Self-pickup arranged with the gardener.",
        items: [{
          key: catalogProduct.key,
          quantity: saleQuantity,
          unitPrice: roundMoney(catalogProduct.price * seasonalFactor),
        }],
      });
    }
    monthIndex += 1;
  }
  return specs;
}

async function stampHistoricalOrderDate(connection, orderId, completionDate) {
  const completedAt = localSqlDateTime(completionDate);
  const orderedAt = localSqlDateTime(new Date(completionDate.getTime() - 24 * 60 * 60 * 1000));
  await connection.query(
    `UPDATE orders
     SET created_at = ?, updated_at = ?, completed_at = ?, commission_calculated_at = ?, pickup_verified_at = ?
     WHERE order_id = ? AND order_status = 'completed'`,
    [orderedAt, completedAt, completedAt, completedAt, completedAt, orderId],
  );
  const [historyRows] = await connection.query(
    "SELECT history_id FROM order_status_history WHERE order_id = ? ORDER BY changed_at, history_id",
    [orderId],
  );
  const startAt = new Date(completionDate.getTime() - Math.max(1, historyRows.length) * 60 * 60 * 1000);
  for (let index = 0; index < historyRows.length; index += 1) {
    await connection.query(
      "UPDATE order_status_history SET changed_at = ? WHERE history_id = ?",
      [localSqlDateTime(new Date(startAt.getTime() + index * 15 * 60 * 1000)), historyRows[index].history_id],
    );
  }
  await connection.query(
    `UPDATE payments SET created_at = ?, updated_at = ?,
       verified_at = IF(payment_status IN ('confirmed', 'refunded'), ?, verified_at)
     WHERE order_id = ?`,
    [orderedAt, completedAt, completedAt, orderId],
  );
  await connection.query(
    `UPDATE payment_history ph JOIN payments p ON p.payment_id = ph.payment_id
     SET ph.created_at = ? WHERE p.order_id = ?`,
    [completedAt, orderId],
  );
}

async function ensureUser(connection, passwordHash, user) {
  const emails = [user.email, ...(user.legacyEmails || [])];
  const [existingRows] = await connection.query(
    `SELECT user_id, role FROM users WHERE email IN (${emails.map(() => "?").join(",")}) ORDER BY user_id ASC LIMIT 1`,
    emails,
  );
  if (existingRows.length) {
    if (existingRows[0].role !== user.role) {
      throw new Error(`The local test account ${user.email} already belongs to a different role.`);
    }
    await connection.query(
      "UPDATE users SET full_name = ?, username = ?, email = ?, password_hash = ?, account_status = ? WHERE user_id = ?",
      [user.fullName, user.username, user.email, passwordHash, user.accountStatus || "active", existingRows[0].user_id],
    );
    return Number(existingRows[0].user_id);
  }

  const [result] = await connection.query(
    `INSERT INTO users (full_name, username, email, password_hash, role, account_status)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [user.fullName, user.username, user.email, passwordHash, user.role, user.accountStatus || "active"],
  );
  return Number(result.insertId);
}

async function ensureGardenerProfile(connection, userId, profile, imageUrl) {
  await connection.query(
    `INSERT IGNORE INTO gardener_profiles
     (user_id, phone, general_area, rooftop_location, gardening_bio, pickup_information,
      profile_image, latitude, longitude, location_visibility)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      profile.phone,
      profile.area,
      profile.rooftop,
      profile.bio,
      profile.pickup,
      imageUrl,
      profile.latitude,
      profile.longitude,
      profile.visibility,
    ],
  );
  await connection.query(
    `UPDATE gardener_profiles SET phone = ?, general_area = ?, rooftop_location = ?,
       gardening_bio = ?, pickup_information = ?, latitude = ?, longitude = ?, location_visibility = ?,
       profile_image = CASE WHEN profile_image LIKE '%demo-produce.png' OR profile_image LIKE '%local-harvest.svg'
                            THEN NULL ELSE profile_image END
     WHERE user_id = ?`,
    [profile.phone, profile.area, profile.rooftop, profile.bio, profile.pickup,
      profile.latitude, profile.longitude, profile.visibility, userId],
  );
}

async function ensureBuyerProfile(connection, userId, profile, imageUrl) {
  await connection.query(
    `INSERT IGNORE INTO buyer_profiles (user_id, phone, general_area, profile_image)
     VALUES (?, ?, ?, ?)`,
    [userId, profile.phone, profile.area, null],
  );
  await connection.query(
    `UPDATE buyer_profiles SET phone = ?, general_area = ?,
       profile_image = CASE WHEN profile_image LIKE '%demo-produce.png' OR profile_image LIKE '%local-harvest.svg'
                            THEN NULL ELSE profile_image END
     WHERE user_id = ?`,
    [profile.phone, profile.area, userId],
  );
  await connection.query(
    `INSERT INTO buyer_preferences
     (buyer_user_id, preferred_categories, min_price, max_price, search_radius_km)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE preferred_categories = VALUES(preferred_categories),
       min_price = VALUES(min_price), max_price = VALUES(max_price), search_radius_km = VALUES(search_radius_km)`,
    [userId, JSON.stringify(profile.preferredCategories || ["vegetables", "fruits", "herbs"]),
      profile.minPrice ?? 0, profile.maxPrice ?? 1200, profile.searchRadius ?? 5],
  );
}

async function ensureProduct(connection, product, imageUrl) {
  const [existingRows] = await connection.query(
    `SELECT product_id FROM products
     WHERE gardener_user_id = ? AND product_name IN (?, ?)
     ORDER BY CASE WHEN product_name = ? THEN 0 ELSE 1 END
     LIMIT 1`,
    [product.gardenerId, product.name, product.legacyName, product.name],
  );
  if (existingRows.length) {
    const productId = Number(existingRows[0].product_id);
    await connection.query(
      `UPDATE products SET product_name = ?, category = ?, description = ?, price = ?, unit = ?,
         availability = ?, freshness_note = ?, quality_grade = ?, production_method = ?,
         min_purchase_qty = ?, max_purchase_qty = ?, harvest_availability = ?, bulk_pricing = ?,
         allow_negotiation = ?, minimum_acceptable_price = ?
       WHERE product_id = ?`,
      [product.name, product.category, product.description, product.price, product.unit,
        product.availability || "available", product.freshnessNote, product.quality || "grade_a",
        product.productionMethod || "organic", product.minPurchase || 1, product.maxPurchase || null,
        product.harvestAvailability || "available_now", JSON.stringify(product.bulkPricing || []),
        product.allowNegotiation ? 1 : 0, product.minimumPrice || null, productId],
    );
    await connection.query(
      `UPDATE order_items SET product_name_snapshot = ?
       WHERE product_id = ? AND product_name_snapshot LIKE '[DEMO]%'`,
      [product.name, productId],
    );
    await connection.query(
      `UPDATE inventory_logs SET reason = 'Opening stock recorded when the listing was published.'
       WHERE product_id = ? AND reason = 'Initial demo inventory'`,
      [productId],
    );
    const [imageRows] = await connection.query(
      "SELECT image_id, image_path FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, image_id ASC LIMIT 1",
      [productId],
    );
    if (!imageRows.length) {
      await connection.query(
        "INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)",
        [productId, imageUrl],
      );
    } else if (/demo-produce\.png|hero\.png|neighbourhood-harvest\.svg|local-harvest\.svg/i.test(imageRows[0].image_path || "")) {
      await connection.query(
        "UPDATE product_images SET image_path = ?, is_primary = 1 WHERE image_id = ?",
        [imageUrl, imageRows[0].image_id],
      );
    }
    return productId;
  }

  const [result] = await connection.query(
    `INSERT INTO products (
       gardener_user_id, product_name, category, description, price,
       quantity_available, quantity_reserved, quantity_sold, opening_stock, unit,
       availability, freshness_note, harvest_date, expected_harvest_date, best_before_date,
       freshness_status, quality_grade, production_method, min_purchase_qty, max_purchase_qty,
       harvest_availability, bulk_pricing, allow_negotiation, minimum_acceptable_price
     ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 1 DAY),
       DATE_ADD(CURDATE(), INTERVAL 5 DAY), 'freshly_harvested', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      product.gardenerId,
      product.name,
      product.category,
      product.description,
      product.price,
      product.stock,
      product.stock,
      product.unit,
      product.availability || "available",
      product.freshnessNote,
      product.quality || "grade_a",
      product.productionMethod || "organic",
      product.minPurchase || 1,
      product.maxPurchase || null,
      product.harvestAvailability || "available_now",
      JSON.stringify(product.bulkPricing || []),
      product.allowNegotiation ? 1 : 0,
      product.minimumPrice || null,
    ],
  );
  const productId = Number(result.insertId);
  await connection.query(
    "INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)",
    [productId, imageUrl],
  );
  await connection.query(
    `INSERT INTO inventory_logs
     (product_id, gardener_user_id, changed_by_user_id, quantity_before, quantity_after,
      quantity_delta, reserved_before, reserved_after, change_type, reason)
     VALUES (?, ?, ?, 0, ?, ?, 0, 0, 'opening_stock', 'Initial harvest stock recorded')`,
    [productId, product.gardenerId, product.gardenerId, product.stock, product.stock],
  );
  return productId;
}

async function ensurePickupSchedule(connection, gardenerId, weekday) {
  const [existingRows] = await connection.query(
    `SELECT schedule_id FROM gardener_pickup_schedules
     WHERE gardener_user_id = ? AND weekday = ? AND starts_at = '10:00:00' AND ends_at = '16:00:00'
     LIMIT 1`,
    [gardenerId, weekday],
  );
  if (existingRows.length) return Number(existingRows[0].schedule_id);

  const [result] = await connection.query(
    `INSERT INTO gardener_pickup_schedules
     (gardener_user_id, weekday, starts_at, ends_at, slot_duration_minutes, slot_capacity, is_active)
     VALUES (?, ?, '10:00:00', '16:00:00', 30, 2, 1)`,
    [gardenerId, weekday],
  );
  return Number(result.insertId);
}

async function ensureOpenPickupSlot(connection, gardenerId, scheduleId) {
  const [availableRows] = await connection.query(
    `SELECT pickup_slot_id, starts_at, ends_at, capacity, reserved_count, status
     FROM pickup_slots
     WHERE gardener_user_id = ? AND status = 'open' AND starts_at > NOW()
       AND reserved_count < capacity
     ORDER BY starts_at ASC LIMIT 1`,
    [gardenerId],
  );
  if (availableRows.length) return availableRows[0];

  const start = new Date();
  start.setDate(start.getDate() + 7);
  start.setHours(10, 0, 0, 0);
  let startSql = localSqlDateTime(start);
  let end = new Date(start.getTime() + 60 * 60 * 1000);
  let endSql = localSqlDateTime(end);

  for (let attempt = 0; attempt < 21; attempt += 1) {
    const [conflicts] = await connection.query(
      `SELECT pickup_slot_id, starts_at, ends_at, capacity, reserved_count, status
       FROM pickup_slots WHERE gardener_user_id = ? AND starts_at = ? AND ends_at = ? LIMIT 1`,
      [gardenerId, startSql, endSql],
    );
    if (conflicts.length) {
      const row = conflicts[0];
      if (row.status === "open" && Number(row.reserved_count) < Number(row.capacity)) return row;
      start.setDate(start.getDate() + 1);
      startSql = localSqlDateTime(start);
      end = new Date(start.getTime() + 60 * 60 * 1000);
      endSql = localSqlDateTime(end);
      continue;
    }

    const [result] = await connection.query(
      `INSERT INTO pickup_slots (gardener_user_id, schedule_id, starts_at, ends_at, capacity, reserved_count, status)
       VALUES (?, ?, ?, ?, 2, 0, 'open')`,
      [gardenerId, scheduleId, startSql, endSql],
    );
    return {
      pickup_slot_id: Number(result.insertId),
      starts_at: startSql,
      ends_at: endSql,
      capacity: 2,
      reserved_count: 0,
      status: "open",
    };
  }

  throw new Error("Could not find an unused future pickup-slot time.");
}

async function ensureCoupon(connection) {
  const [existingRows] = await connection.query(
    "SELECT coupon_id, coupon_code FROM coupons WHERE coupon_code IN ('ROOFTOP10', 'DEMO10') ORDER BY coupon_code = 'ROOFTOP10' DESC LIMIT 1",
  );
  if (existingRows.length) {
    await connection.query(
      `UPDATE coupons SET coupon_code = 'ROOFTOP10', title = 'Neighbourhood Harvest Savings',
         discount_type = 'percentage', discount_value = 10, min_purchase_amount = 0,
         max_discount_amount = 50, usage_limit = 100, valid_from = DATE_SUB(NOW(), INTERVAL 1 DAY),
         valid_until = DATE_ADD(NOW(), INTERVAL 1 YEAR), is_active = 1
       WHERE coupon_id = ?`,
      [existingRows[0].coupon_id],
    );
    return Number(existingRows[0].coupon_id);
  }

  const [result] = await connection.query(
    `INSERT INTO coupons
     (coupon_code, title, discount_type, discount_value, min_purchase_amount, max_discount_amount,
      usage_limit, times_used, valid_from, valid_until, is_active)
     VALUES ('ROOFTOP10', 'Neighbourhood Harvest Savings', 'percentage', 10, 0, 50, 100, 0,
       DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 1 YEAR), 1)`,
  );
  return Number(result.insertId);
}

async function ensureReverseAuctionFixture(connection, ids, productIds, productDefinitions) {
  const selectedProducts = [];
  const seenGardeners = new Set();
  for (const product of productDefinitions.filter((entry) => entry.name === "Rooftop Deshi Tomatoes" && entry.unit === "kg")) {
    if (!productIds[product.key] || seenGardeners.has(Number(product.gardenerId))) continue;
    seenGardeners.add(Number(product.gardenerId));
    selectedProducts.push(product);
    if (selectedProducts.length === 4) break;
  }
  if (selectedProducts.length < 3) return;
  const targetPrice = Math.min(...selectedProducts.map((product) => Number(product.price)));

  const [existingRows] = await connection.query(
    "SELECT auction_id FROM reverse_auctions WHERE buyer_user_id = ? AND status = 'active' ORDER BY auction_id DESC LIMIT 1",
    [ids.buyer],
  );
  let auctionId = existingRows[0]?.auction_id;
  if (!auctionId) {
    const [result] = await connection.query(
      `INSERT INTO reverse_auctions (buyer_user_id, target_price, requested_quantity, duration_minutes, starts_at, ends_at)
       VALUES (?, ?, 2, 30, NOW(), DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
      [ids.buyer, targetPrice],
    );
    auctionId = result.insertId;
  }
  await connection.query("UPDATE reverse_auctions SET target_price = ? WHERE auction_id = ?", [targetPrice, auctionId]);
  for (const product of selectedProducts) {
    await connection.query(
      "INSERT IGNORE INTO reverse_auction_sellers (auction_id, product_id, gardener_user_id, listing_price) VALUES (?, ?, ?, ?)",
      [auctionId, productIds[product.key], product.gardenerId, product.price],
    );
  }

  const [bidRows] = await connection.query(
    "SELECT product_id FROM reverse_auction_bids WHERE auction_id = ?",
    [auctionId],
  );
  const existingBidProducts = new Set(bidRows.map((row) => Number(row.product_id)));
  const sampleBids = [82, 84, 86, 88];
  for (let index = 0; index < selectedProducts.length; index += 1) {
    const product = selectedProducts[index];
    if (existingBidProducts.has(Number(productIds[product.key]))) continue;
    await connection.query(
      `INSERT INTO reverse_auction_bids (auction_id, product_id, gardener_user_id, bid_price, requested_quantity)
       VALUES (?, ?, ?, ?, 2)`,
      [auctionId, productIds[product.key], product.gardenerId, sampleBids[index]],
    );
  }
  return auctionId;
}

async function ensureOrder(connection, spec, slot, pickupOtp) {
  const [existingRows] = await connection.query(
    `SELECT order_id, order_status, pickup_slot_id, pickup_otp_hash, pickup_otp_expires_at
     FROM orders WHERE order_number IN (?, ?) LIMIT 1`,
    [spec.orderNumber, spec.legacyOrderNumber || spec.orderNumber],
  );
  if (existingRows.length) {
    const existing = existingRows[0];
    await connection.query(
      `UPDATE orders SET order_number = ?, order_notes = ?, pickup_preference = ?,
         coupon_code = ?, cancellation_reason = COALESCE(?, cancellation_reason)
       WHERE order_id = ?`,
      [spec.orderNumber, spec.notes || "Order placed through the local produce marketplace.",
        spec.pickupPreference || "Choose a pickup time with the gardener.", spec.couponCode || null,
        spec.cancellationReason || null, existing.order_id],
    );
    await connection.query(
      `UPDATE order_status_history SET note = 'Status history for a local marketplace order.'
       WHERE order_id = ? AND note LIKE 'Demo fixture:%'`,
      [existing.order_id],
    );
    await connection.query(
      `UPDATE inventory_logs SET reason = 'Inventory change recorded for marketplace order.'
       WHERE reference_order_id = ? AND reason LIKE 'Demo order%'`,
      [existing.order_id],
    );
    const expiredOtp = !existing.pickup_otp_expires_at || new Date(existing.pickup_otp_expires_at).getTime() <= Date.now();
    if (
      spec.status === "ready_for_pickup" &&
      existing.order_status === "ready_for_pickup" &&
      pickupOtp &&
      (!existing.pickup_otp_hash || expiredOtp)
    ) {
      await connection.query(
        `UPDATE orders SET pickup_otp_ciphertext = ?, pickup_otp_nonce = ?, pickup_otp_auth_tag = ?,
             pickup_otp_hash = ?, pickup_otp_issued_at = NOW(),
             pickup_otp_expires_at = DATE_ADD(NOW(), INTERVAL 14 DAY), pickup_otp_attempts = 0,
             pickup_verified_at = NULL
         WHERE order_id = ?`,
        [pickupOtp.ciphertext, pickupOtp.nonce, pickupOtp.authTag, pickupOtp.hash, existing.order_id],
      );
    }
    if (spec.negotiationId) {
      await connection.query(
        `UPDATE negotiations SET status = 'converted_to_order', converted_order_id = ?
         WHERE negotiation_id = ? AND (converted_order_id IS NULL OR converted_order_id = ?)`,
        [existing.order_id, spec.negotiationId, existing.order_id],
      );
    }
    return { orderId: Number(existing.order_id), created: false };
  }

  const subtotal = roundMoney(spec.items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const discount = roundMoney(spec.discount || 0);
  const total = roundMoney(Math.max(0, subtotal - discount));
  const commissionRate = spec.commissionRate;
  const commission = spec.status === "completed" ? roundMoney(total * (commissionRate / 100)) : 0;
  const earnings = spec.status === "completed" ? roundMoney(total - commission) : 0;
  const pickupSlotId = spec.usePickupSlot ? slot.pickup_slot_id : null;
  const scheduledPickupAt = spec.usePickupSlot ? slot.starts_at : null;

  const [result] = await connection.query(
    `INSERT INTO orders (
       buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status,
       delivery_type, payment_method, payment_status, pickup_slot_id, scheduled_pickup_at,
       pickup_preference, pickup_otp_ciphertext, pickup_otp_nonce, pickup_otp_auth_tag,
       pickup_otp_hash, pickup_otp_issued_at, pickup_otp_expires_at, pickup_verified_at,
       order_notes, estimated_prep_time, cancellation_reason, discount_amount, coupon_code,
       platform_commission_rate, platform_commission_amount, gardener_earnings,
       commission_calculated_at, completed_at, negotiation_id
     ) VALUES (?, ?, ?, ?, ?, ?, 'self_pickup', ?, ?, ?, ?, ?, ?, ?, ?, ?,
       IF(? IS NULL, NULL, NOW()), IF(? IS NULL, NULL, DATE_ADD(NOW(), INTERVAL 14 DAY)),
       IF(? = 'completed', NOW(), NULL), ?, ?, ?, ?, ?, ?, ?, ?,
       IF(? = 'completed', NOW(), NULL), IF(? = 'completed', NOW(), NULL), ?)`,
    [
      spec.buyerId,
      spec.gardenerId,
      spec.orderNumber,
      subtotal,
      total,
      spec.status,
      spec.paymentMethod,
      spec.paymentStatus,
      pickupSlotId,
      scheduledPickupAt,
      spec.pickupPreference || "Choose one of the available pickup times.",
      pickupOtp?.ciphertext || null,
      pickupOtp?.nonce || null,
      pickupOtp?.authTag || null,
      pickupOtp?.hash || null,
      pickupOtp?.hash || null,
      pickupOtp?.hash || null,
      spec.status,
      spec.notes || "Order placed through the local produce marketplace.",
      spec.estimatedPrepTime || null,
      spec.cancellationReason || null,
      discount,
      spec.couponCode || null,
      commissionRate,
      commission,
      earnings,
      spec.status,
      spec.status,
      spec.negotiationId || null,
    ],
  );
  const orderId = Number(result.insertId);

  for (const item of spec.items) {
    await connection.query(
      `INSERT INTO order_items
       (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, line_total, negotiation_id, unit_snapshot, harvest_date_snapshot)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURDATE())`,
      [orderId, item.productId, item.name, item.price, item.quantity, roundMoney(item.price * item.quantity), item.negotiationId || spec.negotiationId || null, item.unit],
    );

    const [productRows] = await connection.query(
      "SELECT quantity_available, quantity_reserved, quantity_sold FROM products WHERE product_id = ? FOR UPDATE",
      [item.productId],
    );
    if (!productRows.length) throw new Error(`Missing seeded product ${item.productId}.`);
    const beforeAvailable = Number(productRows[0].quantity_available);
    const beforeReserved = Number(productRows[0].quantity_reserved);
    const beforeSold = Number(productRows[0].quantity_sold);
    const isReserved = ["pending", "accepted", "preparing", "preparing_harvest", "ready_for_pickup"].includes(spec.status);
    const isSold = ["completed", "disputed", "refunded"].includes(spec.status);

    if (isReserved) {
      if (beforeAvailable - beforeReserved < item.quantity) {
        throw new Error(`Not enough available stock for ${item.name}.`);
      }
      await connection.query(
        "UPDATE products SET quantity_reserved = quantity_reserved + ? WHERE product_id = ?",
        [item.quantity, item.productId],
      );
      await connection.query(
        `INSERT INTO inventory_logs
         (product_id, gardener_user_id, changed_by_user_id, reference_order_id, quantity_before,
          quantity_after, quantity_delta, reserved_before, reserved_after, change_type, reason)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'reserved', ?)`,
        [item.productId, spec.gardenerId, spec.buyerId, orderId, beforeAvailable, beforeAvailable,
          beforeReserved, beforeReserved + item.quantity, `Reserved stock for order ${spec.orderNumber}`],
      );
    } else if (isSold) {
      if (beforeAvailable - beforeReserved < item.quantity) {
        throw new Error(`Not enough available stock for ${item.name}.`);
      }
      await connection.query(
        "UPDATE products SET quantity_available = quantity_available - ?, quantity_sold = quantity_sold + ? WHERE product_id = ?",
        [item.quantity, item.quantity, item.productId],
      );
      await connection.query(
        `INSERT INTO inventory_logs
         (product_id, gardener_user_id, changed_by_user_id, reference_order_id, quantity_before,
          quantity_after, quantity_delta, reserved_before, reserved_after, change_type, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sold', ?)`,
        [item.productId, spec.gardenerId, spec.gardenerId, orderId, beforeAvailable,
          beforeAvailable - item.quantity, -item.quantity, beforeReserved, beforeReserved,
          `Stock updated for completed order ${spec.orderNumber}`],
      );
    }
  }

  if (spec.negotiationId) {
    await connection.query(
      `UPDATE negotiations SET status = 'converted_to_order', converted_order_id = ?
       WHERE negotiation_id = ? AND converted_order_id IS NULL`,
      [orderId, spec.negotiationId],
    );
  }

  const statusHistory = {
    pending: ["pending"],
    accepted: ["pending", "accepted"],
    preparing: ["pending", "accepted", "preparing"],
    preparing_harvest: ["pending", "accepted", "preparing_harvest"],
    ready_for_pickup: ["pending", "accepted", "preparing", "ready_for_pickup"],
    completed: ["pending", "accepted", "preparing", "ready_for_pickup", "completed"],
    cancelled: ["pending", "cancelled"],
    declined: ["pending", "declined"],
    no_show: ["pending", "accepted", "preparing", "ready_for_pickup", "no_show"],
    disputed: ["pending", "accepted", "preparing", "ready_for_pickup", "completed", "disputed"],
    refunded: ["pending", "accepted", "preparing", "ready_for_pickup", "completed", "refunded"],
  }[spec.status] || ["pending", spec.status];
  let oldStatus = null;
  for (const status of statusHistory) {
    const actorId = ["pending"].includes(status) ? spec.buyerId : spec.gardenerId;
    await connection.query(
      `INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, ?, ?, ?)`,
      [orderId, actorId, oldStatus, status, `Order status changed to ${status.replaceAll("_", " ")}.`],
    );
    oldStatus = status;
  }

  if (pickupSlotId) {
    const [slotUpdate] = await connection.query(
      `UPDATE pickup_slots SET reserved_count = reserved_count + 1
       WHERE pickup_slot_id = ? AND reserved_count < capacity`,
      [pickupSlotId],
    );
    if (!slotUpdate.affectedRows) throw new Error("The pickup slot has no remaining capacity.");
  }

  if (spec.couponCode) {
    const [couponRows] = await connection.query("SELECT coupon_id FROM coupons WHERE coupon_code = ?", [spec.couponCode]);
    const [redemptions] = await connection.query(
      "SELECT redemption_id FROM coupon_redemptions WHERE coupon_id = ? AND user_id = ? LIMIT 1",
      [couponRows[0].coupon_id, spec.buyerId],
    );
    if (!redemptions.length) {
      await connection.query(
        `INSERT INTO coupon_redemptions (coupon_id, user_id, order_id, discount_applied)
         VALUES (?, ?, ?, ?)`,
        [couponRows[0].coupon_id, spec.buyerId, orderId, discount],
      );
    }
  }

  return { orderId, created: true };
}

async function ensurePayment(connection, orderId, spec) {
  const [existingRows] = await connection.query(
    "SELECT payment_id, transaction_id, notes FROM payments WHERE order_id = ? ORDER BY payment_id ASC LIMIT 1",
    [orderId],
  );
  if (existingRows.length) {
    const existing = existingRows[0];
    const transactionId = String(existing.transaction_id || "").startsWith("DEMO-")
      ? spec.transactionId || null
      : existing.transaction_id;
    const notes = /^Demo\b/i.test(existing.notes || "") ? spec.note : existing.notes;
    await connection.query(
      "UPDATE payments SET transaction_id = ?, notes = ? WHERE payment_id = ?",
      [transactionId, notes, existing.payment_id],
    );
    await connection.query(
      `UPDATE payment_history SET transaction_id = ?, note = ?
       WHERE payment_id = ? AND note LIKE 'Demo%'`,
      [transactionId, "Payment history recorded for the marketplace order.", existing.payment_id],
    );
    return Number(existing.payment_id);
  }

  const paymentStatus = spec.paymentRecordStatus || spec.paymentStatus;
  const confirmed = paymentStatus === "confirmed" || paymentStatus === "refunded";
  const transactionId = spec.transactionId || null;
  const [result] = await connection.query(
    `INSERT INTO payments
     (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status,
      transaction_id, notes, confirmed_by_user_id, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? = 1, NOW(), NULL))`,
    [orderId, spec.buyerId, spec.gardenerId, spec.amount, spec.paymentMethod, paymentStatus,
      transactionId, spec.note, confirmed ? spec.gardenerId : null, confirmed ? 1 : 0],
  );
  const paymentId = Number(result.insertId);
  await connection.query(
    `INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note)
     VALUES (?, ?, NULL, ?, ?, ?)`,
    [paymentId, confirmed ? spec.gardenerId : spec.buyerId, paymentStatus, transactionId, "Payment history recorded for the marketplace order."],
  );
  return paymentId;
}

async function ensureCommissionSettlement(connection, ids, fixture) {
  const [existingRows] = await connection.query(
    `SELECT settlement_id, settlement_status FROM commission_settlements
     WHERE payment_method = ? AND transaction_reference = ? LIMIT 1`,
    [fixture.paymentMethod, fixture.reference],
  );
  let settlementId;
  const oldStatus = existingRows[0]?.settlement_status || null;
  if (existingRows.length) {
    settlementId = Number(existingRows[0].settlement_id);
    await connection.query(
      `UPDATE commission_settlements
       SET gardener_user_id = ?, amount = ?, notes = ?, settlement_status = ?,
           submitted_at = ?, verified_at = ?, verified_by_user_id = ?, rejection_reason = ?
       WHERE settlement_id = ?`,
      [fixture.gardenerId, fixture.amount, fixture.notes, fixture.status, fixture.submittedAt,
        fixture.verifiedAt, fixture.status === "submitted" ? null : ids.admin,
        fixture.status === "rejected" ? fixture.rejectionReason : null, settlementId],
    );
  } else {
    const [result] = await connection.query(
      `INSERT INTO commission_settlements
       (gardener_user_id, amount, payment_method, transaction_reference, notes, settlement_status,
        submitted_at, verified_at, verified_by_user_id, rejection_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [fixture.gardenerId, fixture.amount, fixture.paymentMethod, fixture.reference, fixture.notes,
        fixture.status, fixture.submittedAt, fixture.verifiedAt,
        fixture.status === "submitted" ? null : ids.admin,
        fixture.status === "rejected" ? fixture.rejectionReason : null],
    );
    settlementId = Number(result.insertId);
  }

  const [historyRows] = await connection.query(
    `SELECT history_id FROM commission_settlement_history
     WHERE settlement_id = ? AND new_status = ? LIMIT 1`,
    [settlementId, fixture.status],
  );
  if (!historyRows.length || oldStatus !== fixture.status) {
    await connection.query(
      `INSERT INTO commission_settlement_history
       (settlement_id, changed_by_user_id, old_status, new_status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [settlementId, fixture.status === "submitted" ? fixture.gardenerId : ids.admin,
        oldStatus, fixture.status,
        fixture.status === "rejected" ? fixture.rejectionReason : "Synthetic local commission settlement fixture.",
        fixture.verifiedAt || fixture.submittedAt],
    );
  }
}

async function ensureOperatingExpense(connection, adminId, fixture) {
  const [existingRows] = await connection.query(
    `SELECT expense_id FROM operating_expenses
     WHERE category = ? AND expense_date = ? AND description = ? LIMIT 1`,
    [fixture.category, fixture.expenseDate, fixture.description],
  );
  if (existingRows.length) {
    await connection.query(
      `UPDATE operating_expenses SET amount = ?, recorded_by_user_id = ? WHERE expense_id = ?`,
      [fixture.amount, adminId, existingRows[0].expense_id],
    );
    return;
  }
  await connection.query(
    `INSERT INTO operating_expenses (category, amount, description, expense_date, recorded_by_user_id)
     VALUES (?, ?, ?, ?, ?)`,
    [fixture.category, fixture.amount, fixture.description, fixture.expenseDate, adminId],
  );
}

async function ensureFinancialFixtures(connection, ids, now = new Date()) {
  for (const gardenerKey of ["gardener", "gardenerTwo"]) {
    let cursor = new Date(2025, 0, 1);
    let quarter = 0;
    while (cursor < new Date(now.getFullYear(), now.getMonth(), 1)) {
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      if ((month + 1) % 3 === 0) {
        const submittedAt = monthDate(year, month, 24, 14);
        const verifiedAt = monthDate(year, month, 26, 10);
        const method = ["bkash", "nagad", "cash"][(quarter + (gardenerKey === "gardenerTwo" ? 1 : 0)) % 3];
        const gardenerTag = gardenerKey === "gardener" ? "MIRPUR" : "DHANMONDI";
        await ensureCommissionSettlement(connection, ids, {
          gardenerId: ids[gardenerKey],
          amount: "2.50",
          paymentMethod: method,
          reference: `LOCAL-COMMISSION-${gardenerTag}-${year}${String(month + 1).padStart(2, "0")}`,
          notes: "Partial platform-fee settlement recorded for monthly statement testing.",
          status: "confirmed",
          submittedAt: localSqlDateTime(submittedAt),
          verifiedAt: localSqlDateTime(verifiedAt),
        });
        quarter += 1;
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const pendingSubmittedAt = new Date(now.getTime() - 36 * 60 * 60 * 1000);
  for (const gardenerKey of ["gardener", "gardenerTwo"]) {
    const gardenerTag = gardenerKey === "gardener" ? "MIRPUR" : "DHANMONDI";
    await ensureCommissionSettlement(connection, ids, {
      gardenerId: ids[gardenerKey],
      amount: "3.50",
      paymentMethod: gardenerKey === "gardener" ? "bkash" : "nagad",
      reference: `LOCAL-COMMISSION-PENDING-${gardenerTag}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`,
      notes: "Awaiting admin verification; does not count as collected yet.",
      status: "submitted",
      submittedAt: localSqlDateTime(pendingSubmittedAt),
      verifiedAt: null,
    });
  }

  const rejectionDate = monthDate(now.getFullYear(), now.getMonth(), 5, 13);
  await ensureCommissionSettlement(connection, ids, {
    gardenerId: ids.gardenerTwo,
    amount: "2.50",
    paymentMethod: "cash",
    reference: "LOCAL-COMMISSION-REJECTED-DHANMONDI",
    notes: "Cash settlement fixture for rejected-payment review.",
    status: "rejected",
    submittedAt: localSqlDateTime(rejectionDate),
    verifiedAt: localSqlDateTime(new Date(rejectionDate.getTime() + 60 * 60 * 1000)),
    rejectionReason: "Receipt number was missing from the gardener's submission.",
  });

  for (let cursor = new Date(2025, 0, 1); cursor <= currentMonthStart; cursor.setMonth(cursor.getMonth() + 1)) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
    const expenseDay = monthDate(year, month, 6, 9);
    await ensureOperatingExpense(connection, ids.admin, {
      category: "hosting",
      amount: year === now.getFullYear() ? "1450.00" : "1200.00",
      description: `Synthetic cloud hosting and database bill for ${monthKey}.`,
      expenseDate: localSqlDate(expenseDay),
    });
    await ensureOperatingExpense(connection, ids.admin, {
      category: "sms",
      amount: year === now.getFullYear() ? "380.00" : "300.00",
      description: `Synthetic pickup and order notification SMS costs for ${monthKey}.`,
      expenseDate: localSqlDate(monthDate(year, month, 12, 9)),
    });
    if ((month + 1) % 3 === 0) {
      await ensureOperatingExpense(connection, ids.admin, {
        category: "marketing",
        amount: year === now.getFullYear() ? "2400.00" : "1800.00",
        description: `Synthetic neighbourhood harvest campaign for ${monthKey}.`,
        expenseDate: localSqlDate(monthDate(year, month, 19, 9)),
      });
    }
    if ([3, 9].includes(month)) {
      await ensureOperatingExpense(connection, ids.admin, {
        category: "maintenance",
        amount: "950.00",
        description: `Synthetic marketplace maintenance and backups for ${monthKey}.`,
        expenseDate: localSqlDate(monthDate(year, month, 22, 9)),
      });
    }
  }
}

async function ensureNegotiation(connection, spec) {
  const legacyMarker = `[DEMO] ${spec.key}`;
  const [existingRows] = await connection.query(
    `SELECT n.negotiation_id, nm.message_text FROM negotiations n
     JOIN negotiation_messages nm ON nm.negotiation_id = n.negotiation_id
     WHERE n.product_id = ? AND n.buyer_user_id = ? AND n.gardener_user_id = ?
       AND nm.sender_user_id = ?
       AND (nm.message_text = ? OR nm.message_text LIKE CONCAT('%', ?, '%'))
     ORDER BY n.negotiation_id ASC LIMIT 1`,
    [spec.productId, spec.buyerId, spec.gardenerId, spec.messages[0].senderId,
      spec.messages[0].text, legacyMarker],
  );
  if (existingRows.length) {
    const negotiationId = Number(existingRows[0].negotiation_id);
    if (String(existingRows[0].message_text || "").includes(legacyMarker)) {
      await connection.query(
        `UPDATE negotiations SET original_unit_price = ?, current_offered_price = ?,
           accepted_unit_price = ?, counter_rounds_used = ? WHERE negotiation_id = ?`,
        [spec.originalPrice, spec.currentPrice, spec.acceptedPrice || null, spec.rounds || 0, negotiationId],
      );
    }
    for (const message of spec.messages) {
      await connection.query(
        `UPDATE negotiation_messages SET message_text = ?, offered_unit_price = ?, requested_quantity = ?
         WHERE negotiation_id = ? AND sender_user_id = ? AND counter_round = ?`,
        [message.text, message.price, spec.quantity, negotiationId, message.senderId, message.round || 0],
      );
    }
    return negotiationId;
  }

  const [result] = await connection.query(
    `INSERT INTO negotiations
     (product_id, buyer_user_id, gardener_user_id, requested_quantity, original_unit_price,
      current_offered_price, accepted_unit_price, last_action_by, status, counter_rounds_used, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
    [spec.productId, spec.buyerId, spec.gardenerId, spec.quantity, spec.originalPrice,
      spec.currentPrice, spec.acceptedPrice || null, spec.lastAction, spec.status, spec.rounds || 0],
  );
  const negotiationId = Number(result.insertId);
  for (const message of spec.messages) {
    await connection.query(
      `INSERT INTO negotiation_messages
       (negotiation_id, sender_user_id, offered_unit_price, requested_quantity, message_text, action_type, counter_round)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [negotiationId, message.senderId, message.price, spec.quantity, message.text, message.action, message.round || 0],
    );
  }
  return negotiationId;
}

async function ensureNotification(connection, userId, title, message, type, orderId = null) {
  const [rows] = await connection.query(
    `SELECT notification_id FROM notifications
     WHERE user_id = ? AND (title = ? OR title LIKE '[DEMO]%')
     ORDER BY title = ? DESC, notification_id ASC LIMIT 1`,
    [userId, title, title],
  );
  if (rows.length) {
    await connection.query(
      `UPDATE notifications SET title = ?, message = ?, notification_type = ?, related_order_id = ?
       WHERE notification_id = ?`,
      [title, message, type, orderId, rows[0].notification_id],
    );
    return;
  }
  await connection.query(
    `INSERT INTO notifications (user_id, title, message, notification_type, related_order_id)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, title, message, type, orderId],
  );
}

async function ensureLocalRelationships(connection, ids, productIds, orderIds, couponId, imageUrl) {
  const cartItems = [
    { buyerId: ids.buyer, productId: productIds.tomatoes, quantity: 1 },
    { buyerId: ids.buyer, productId: productIds.mint, quantity: 2 },
    { buyerId: ids.buyerTwo, productId: productIds.papaya, quantity: 1 },
  ];
  for (const item of cartItems) {
    const [cartRows] = await connection.query("SELECT cart_id FROM carts WHERE buyer_user_id = ? LIMIT 1", [item.buyerId]);
    let cartId;
    if (cartRows.length) cartId = Number(cartRows[0].cart_id);
    else {
      const [cartResult] = await connection.query("INSERT INTO carts (buyer_user_id) VALUES (?)", [item.buyerId]);
      cartId = Number(cartResult.insertId);
    }
    await connection.query(
      "INSERT IGNORE INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)",
      [cartId, item.productId, item.quantity],
    );
  }

  await connection.query("INSERT IGNORE INTO wishlists (buyer_user_id, product_id) VALUES (?, ?)", [ids.buyer, productIds.papaya]);
  await connection.query("INSERT IGNORE INTO wishlists (buyer_user_id, product_id) VALUES (?, ?)", [ids.buyerTwo, productIds.tomatoes]);
  await connection.query("INSERT IGNORE INTO gardener_follows (buyer_user_id, gardener_user_id) VALUES (?, ?)", [ids.buyer, ids.gardenerTwo]);
  await connection.query("INSERT IGNORE INTO gardener_follows (buyer_user_id, gardener_user_id) VALUES (?, ?)", [ids.buyerTwo, ids.gardener]);

  const [reviewRows] = await connection.query(
    "SELECT review_id FROM reviews WHERE order_id = ? AND reviewer_user_id = ? LIMIT 1",
    [orderIds.completed, ids.buyer],
  );
  let reviewId;
  if (reviewRows.length) reviewId = Number(reviewRows[0].review_id);
  else {
    const [reviewResult] = await connection.query(
      `INSERT INTO reviews
       (order_id, buyer_user_id, gardener_user_id, reviewer_user_id, reviewee_user_id,
        reviewer_role, reviewee_role, product_id, rating, review_text)
       VALUES (?, ?, ?, ?, ?, 'buyer', 'gardener', ?, 5,
        'The lal shak and herbs were fresh, clean, and ready on time. Pickup near Dhanmondi 27 was easy.')`,
      [orderIds.completed, ids.buyer, ids.gardener, ids.buyer, ids.gardener, productIds.chilies],
    );
    reviewId = Number(reviewResult.insertId);
  }
  await connection.query(
    `UPDATE reviews SET review_text = 'The rooftop harvest was fresh and carefully packed. Pickup in Mirpur-10 was easy.'
     WHERE review_id = ? AND review_text LIKE '%[DEMO]%'`,
    [reviewId],
  );
  await connection.query(
    `INSERT IGNORE INTO review_replies (review_id, gardener_user_id, reply_text)
     VALUES (?, ?, 'Thank you for your kind feedback. I am glad the harvest and pickup worked well for you.')`,
    [reviewId, ids.gardener],
  );
  await connection.query(
    `UPDATE review_replies SET reply_text = 'Thank you for your kind feedback. I am glad the harvest and pickup worked well for you.'
     WHERE review_id = ? AND reply_text LIKE '%[DEMO]%'`,
    [reviewId],
  );
  await connection.query(
    `INSERT IGNORE INTO review_moderation (review_id, moderator_user_id, status, reason)
     VALUES (?, ?, 'visible', 'Reviewed and approved for display.')`,
    [reviewId, ids.admin],
  );
  await connection.query(
    `UPDATE review_moderation SET reason = 'Reviewed and approved for display.'
     WHERE review_id = ? AND reason LIKE '%demo%'`,
    [reviewId],
  );

  const [disputeRows] = await connection.query(
    "SELECT dispute_id FROM disputes WHERE order_id = ? LIMIT 1",
    [orderIds.disputed],
  );
  if (disputeRows.length) {
    await connection.query(
      `UPDATE disputes SET details = 'The buyer reports that the cucumber was softer than expected at pickup and has requested a quality review.'
       WHERE dispute_id = ? AND details LIKE 'DEMO-SEED:%'`,
      [disputeRows[0].dispute_id],
    );
  } else {
    await connection.query(
      `INSERT INTO disputes (order_id, raised_by_user_id, reason, details, status)
       VALUES (?, ?, 'quality_issue', 'The buyer reports that the cucumber was softer than expected at pickup and has requested a quality review.', 'opened')`,
      [orderIds.disputed, ids.buyerTwo],
    );
  }

  const reportTargets = [
    { productId: productIds.tomatoes, reportedUserId: null, reason: "product_quality", description: "The listing says pesticide-free, but the growing method is not explained. Please confirm the details with the seller." },
    { productId: null, reportedUserId: ids.gardenerTwo, reason: "profile_concern", description: "Please review whether the pickup location information is accurate and clear for buyers." },
  ];
  for (const report of reportTargets) {
    const [reports] = await connection.query(
      `SELECT report_id FROM reports WHERE reporter_user_id = ?
       AND (description = ? OR description LIKE 'DEMO-SEED:%') ORDER BY description = ? DESC LIMIT 1`,
      [ids.buyerTwo, report.description, report.description],
    );
    if (reports.length) {
      await connection.query(
        `UPDATE reports SET product_id = ?, reported_user_id = ?, reason = ?, description = ?
         WHERE report_id = ?`,
        [report.productId, report.reportedUserId, report.reason, report.description, reports[0].report_id],
      );
    } else {
      await connection.query(
        `INSERT INTO reports (reporter_user_id, product_id, reported_user_id, reason, description, report_status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [ids.buyerTwo, report.productId, report.reportedUserId, report.reason, report.description],
      );
    }
  }

  const verificationRows = [
    { userId: ids.gardener, type: "rooftop_visit", status: "verified", note: "Site visit completed for the Mirpur-10 rooftop growing area." },
    { userId: ids.gardenerTwo, type: "phone", status: "pending", note: "Phone contact is awaiting confirmation by the account holder." },
  ];
  for (const verification of verificationRows) {
    await connection.query(
      `UPDATE user_verifications SET notes = ?
       WHERE user_id = ? AND verification_type = ? AND notes LIKE 'DEMO-SEED:%'`,
      [verification.note, verification.userId, verification.type],
    );
    await connection.query(
      `INSERT IGNORE INTO user_verifications
       (user_id, verification_type, status, notes, reviewed_by_admin_id, reviewed_at)
       VALUES (?, ?, ?, ?, ?, IF(? = 'verified', NOW(), NULL))`,
      [verification.userId, verification.type, verification.status, verification.note,
        verification.status === "verified" ? ids.admin : null, verification.status],
    );
  }

  const sampleMessages = [
    { sender: ids.buyer, receiver: ids.gardener, productId: productIds.tomatoes, legacyText: "DEMO-SEED: Are the tomatoes ready for pickup tomorrow?", text: "Assalamu alaikum, will the tomatoes be ready for pickup tomorrow morning?" },
    { sender: ids.gardener, receiver: ids.buyer, productId: productIds.tomatoes, legacyText: "DEMO-SEED: Yes, I can set aside a fresh basket for you.", text: "Wa alaikum assalam. Yes, I can keep one kilo ready after 9 AM." },
  ];
  for (const message of sampleMessages) {
    const [messages] = await connection.query(
      `SELECT message_id FROM messages WHERE sender_id = ? AND receiver_id = ? AND product_id = ?
       AND (message_text = ? OR message_text = ?) LIMIT 1`,
      [message.sender, message.receiver, message.productId, message.text, message.legacyText],
    );
    if (messages.length) {
      await connection.query(
        "UPDATE messages SET message_text = ? WHERE message_id = ?",
        [message.text, messages[0].message_id],
      );
    } else {
      await connection.query(
        `INSERT INTO messages (sender_id, receiver_id, product_id, message_text, is_read)
         VALUES (?, ?, ?, ?, ?)`,
        [message.sender, message.receiver, message.productId, message.text, message.sender === ids.gardener ? 1 : 0],
      );
    }
  }

  await ensureNotification(connection, ids.buyer, "Order awaiting acceptance", "Your order for rooftop tomatoes and pudina is waiting for the gardener to confirm a pickup time.", "order_update", orderIds.pending);
  await ensureNotification(connection, ids.buyerTwo, "Pickup code ready", "Your accepted order is ready. Open the order details to view the pickup code.", "order_update", orderIds.ready);
  await ensureNotification(connection, ids.gardener, "New harvest order", "A buyer placed an order for tomatoes and pudina from your Mirpur-10 garden.", "new_order", orderIds.pending);
  await ensureNotification(connection, ids.gardenerTwo, "Payment reference submitted", "A buyer submitted a bKash payment reference for your order.", "payment", orderIds.preparing);
  await ensureNotification(connection, ids.admin, "Marketplace review queue", "There are sample order, listing, profile, and verification cases available for review.", "account");

  const [couponRows] = await connection.query("SELECT times_used FROM coupons WHERE coupon_id = ?", [couponId]);
  const [redemptionCountRows] = await connection.query(
    "SELECT COUNT(*) AS count FROM coupon_redemptions WHERE coupon_id = ?",
    [couponId],
  );
  if (Number(couponRows[0].times_used) < Number(redemptionCountRows[0].count)) {
    await connection.query("UPDATE coupons SET times_used = ? WHERE coupon_id = ?", [redemptionCountRows[0].count, couponId]);
  }

  const [activityRows] = await connection.query(
    "SELECT activity_id FROM activity_logs WHERE (action = 'local_test_data.seeded' AND entity_type = 'test_data') OR (action = 'demo.seeded' AND entity_type = 'demo') LIMIT 1",
  );
  if (activityRows.length) {
    await connection.query(
      `UPDATE activity_logs SET action = 'local_test_data.seeded', entity_type = 'test_data',
         details = ? WHERE activity_id = ?`,
      [JSON.stringify({ imageUrl, orders: Object.keys(orderIds), note: "Synthetic Bangladesh-local marketplace test data." }), activityRows[0].activity_id],
    );
  } else {
    await connection.query(
      `INSERT INTO activity_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'local_test_data.seeded', 'test_data', ?, ?)`,
      [ids.admin, ids.admin, JSON.stringify({ imageUrl, orders: Object.keys(orderIds), note: "Synthetic Bangladesh-local marketplace test data." })],
    );
  }
}

async function seedLocalData() {
  checkSafetyGuards();
  await ensureReverseAuctionTables();
  const connection = await db.getConnection();
  let readyPickupCode = null;
  try {
    await connection.beginTransaction();
    const [requiredTables] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN
       ('users', 'products', 'orders', 'pickup_slots', 'commission_settlements',
        'commission_settlement_history', 'operating_expenses')`,
    );
    if (requiredTables.length !== 7) {
      throw new Error("The current canonical AgriLink schema is not fully loaded. Import agrilink_database_schema.sql first.");
    }

    const passwordHash = await bcrypt.hash(localSeedPassword, 10);
    const users = [
      { key: "admin", role: "admin", email: "farhana.rahman@agrilink.test", legacyEmails: ["demo.admin@gmail.com", "admin.demo@agrilink.test"], username: "farhana_rahman", fullName: "Farhana Rahman" },
      { key: "gardener", role: "gardener", email: "arif.hossain@agrilink.test", legacyEmails: ["demo.gardener.a@gmail.com", "gardener.demo@agrilink.test"], username: "arif_hossain", fullName: "Arif Hossain" },
      { key: "gardenerTwo", role: "gardener", email: "nusrat.jahan@agrilink.test", legacyEmails: ["demo.gardener.b@gmail.com", "gardener.two@agrilink.test"], username: "nusrat_jahan", fullName: "Nusrat Jahan" },
      { key: "gardenerThree", role: "gardener", email: "rahima.sultana@agrilink.test", username: "rahima_sultana", fullName: "Rahima Sultana" },
      { key: "gardenerFour", role: "gardener", email: "sabbir.ahmed@agrilink.test", username: "sabbir_ahmed", fullName: "Sabbir Ahmed" },
      { key: "gardenerFive", role: "gardener", email: "lubna.akter@agrilink.test", username: "lubna_akter", fullName: "Lubna Akter" },
      { key: "buyer", role: "buyer", email: "sumaiya.akter@agrilink.test", legacyEmails: ["demo.buyer.a@gmail.com", "buyer.demo@agrilink.test"], username: "sumaiya_akter", fullName: "Sumaiya Akter" },
      { key: "buyerTwo", role: "buyer", email: "tawhid.islam@agrilink.test", legacyEmails: ["demo.buyer.b@gmail.com", "buyer.two@agrilink.test"], username: "tawhid_islam", fullName: "Tawhid Islam" },
      { key: "pendingGardener", role: "gardener", email: "mahmudul.hasan@agrilink.test", legacyEmails: ["demo.gardener.pending@gmail.com", "gardener.pending@agrilink.test"], username: "mahmudul_hasan", fullName: "Mahmudul Hasan", accountStatus: "pending" },
      { key: "suspendedBuyer", role: "buyer", email: "jannatul.ferdous@agrilink.test", legacyEmails: ["demo.buyer.suspended@gmail.com", "buyer.suspended@agrilink.test"], username: "jannatul_ferdous", fullName: "Jannatul Ferdous", accountStatus: "suspended" },
    ];
    const ids = {};
    for (const user of users) ids[user.key] = await ensureUser(connection, passwordHash, user);

    const sourceImage = path.join(__dirname, "..", "frontend", "src", "assets", "produce-placeholder.svg");
    const uploadDirectory = path.join(__dirname, "uploads");
    fs.mkdirSync(uploadDirectory, { recursive: true });
    const imageFile = path.join(uploadDirectory, "neighbourhood-harvest.svg");
    if (!fs.existsSync(imageFile)) fs.copyFileSync(sourceImage, imageFile);
    const publicApiUrl = (process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, "");
    const imageUrl = `${publicApiUrl}/uploads/neighbourhood-harvest.svg`;

    const gardenerProfiles = [
      { key: "gardener", phone: "+880 1700000001", area: "Mirpur-10", rooftop: "Rooftop growing space near Mirpur-10", bio: "I grow seasonal vegetables and herbs in raised beds, using compost made from kitchen scraps. Harvests are picked in small batches for nearby families.", pickup: "Pickup near Mirpur-10 Metro Station, usually 9:00–11:00 AM. I confirm the exact meeting point after accepting an order.", latitude: 23.8071, longitude: 90.3686, visibility: "area_only" },
      { key: "gardenerTwo", phone: "+880 1800000002", area: "Dhanmondi", rooftop: "Dhanmondi rooftop and balcony garden", bio: "My family grows lal shak, papaya, coriander, and seasonal greens in containers with compost and careful watering.", pickup: "Pickup near Dhanmondi 27 in the afternoon by arrangement. Exact details are shared after order acceptance.", latitude: 23.7461, longitude: 90.3742, visibility: "approximate" },
      { key: "gardenerThree", phone: "+880 1700000007", area: "Uttara Sector 11", rooftop: "Container beds and trellises in Uttara Sector 11", bio: "I grow seasonal greens, tomatoes, and climbing vegetables in rooftop containers for nearby households.", pickup: "Pickup near Uttara Sector 11 by arrangement; harvests are prepared in small batches.", latitude: 23.8760, longitude: 90.3900, visibility: "area_only" },
      { key: "gardenerFour", phone: "+880 1800000008", area: "Mohammadpur", rooftop: "Family rooftop garden in Mohammadpur", bio: "A mixed rooftop garden with leafy greens, herbs, seedlings, and a few seasonal fruits grown in pots and grow bags.", pickup: "Pickup near Mohammadpur Town Hall by arrangement after an order is accepted.", latitude: 23.7634, longitude: 90.3586, visibility: "approximate" },
      { key: "gardenerFive", phone: "+880 1900000009", area: "Banasree", rooftop: "Balcony and rooftop planters in Banasree", bio: "I grow herbs, peppers, and small-batch vegetables in containers and share the harvest with nearby families.", pickup: "Pickup near Banasree Block C by arrangement; exact meeting details are shared after order acceptance.", latitude: 23.7637, longitude: 90.4315, visibility: "area_only" },
      { key: "pendingGardener", phone: "+880 1900000003", area: "Uttara Sector 7", rooftop: "Uttara Sector 7 rooftop garden", bio: "Seasonal vegetables and seedlings grown in containers for nearby households.", pickup: "Pickup details will be shared after account verification.", latitude: 23.8719, longitude: 90.3995, visibility: "hidden" },
    ];
    for (const profile of gardenerProfiles) {
      await ensureGardenerProfile(connection, ids[profile.key], profile, imageUrl);
    }
    await ensureBuyerProfile(connection, ids.buyer, { phone: "+880 1600000004", area: "Mirpur-2", preferredCategories: ["vegetables", "herbs"], minPrice: 20, maxPrice: 450, searchRadius: 4 }, imageUrl);
    await ensureBuyerProfile(connection, ids.buyerTwo, { phone: "+880 1300000005", area: "Dhanmondi", preferredCategories: ["vegetables", "fruits", "herbs"], minPrice: 30, maxPrice: 900, searchRadius: 5 }, imageUrl);
    await ensureBuyerProfile(connection, ids.suspendedBuyer, { phone: "+880 1900000006", area: "Uttara Sector 3", preferredCategories: ["fruits", "vegetables"], minPrice: 50, maxPrice: 1200, searchRadius: 6 }, imageUrl);

    const productDefinitions = [
      { key: "tomatoes", imageFile: "tomatoes.jpg", legacyName: "[DEMO] Rooftop Tomatoes", gardenerId: ids.gardener, name: "Rooftop Deshi Tomatoes", category: "vegetables", description: "Vine-ripened tomatoes grown in compost on a Mirpur-10 rooftop. Harvested in small batches.", price: 95, stock: 20, unit: "kg", freshnessNote: "Picked around 7:00 AM", allowNegotiation: true, minimumPrice: 75, bulkPricing: [{ min_quantity: 5, price: 88 }] },
      { key: "tomatoesTwo", imageFile: "tomatoes.jpg", legacyName: "[DEMO] Rooftop Tomatoes Nusrat", gardenerId: ids.gardenerTwo, name: "Rooftop Deshi Tomatoes", category: "vegetables", description: "The same deshi tomato variety grown in a Dhanmondi rooftop garden. Available for live price competition.", price: 92, stock: 20, unit: "kg", freshnessNote: "Harvested this morning", allowNegotiation: true, minimumPrice: 72, bulkPricing: [{ min_quantity: 5, price: 85 }] },
      { key: "cucumber", imageFile: "cucumber.jpg", legacyName: "[DEMO] Fresh Cucumbers", gardenerId: ids.gardener, name: "Fresh Shosha (Cucumber)", category: "vegetables", description: "Crisp shosha picked from rooftop vines in Mirpur-10. Sold by the kilogram.", price: 45, stock: 20, unit: "kg", freshnessNote: "Harvested this morning", allowNegotiation: true, minimumPrice: 35 },
      { key: "chilies", imageFile: "green-chilies.jpg", legacyName: "[DEMO] Green Chilies", gardenerId: ids.gardener, name: "Green Morich", category: "vegetables", description: "Fresh green morich grown in containers and picked to order in Mirpur-10.", price: 110, stock: 20, unit: "kg", freshnessNote: "Picked to order", allowNegotiation: true, minimumPrice: 90 },
      { key: "mint", imageFile: "mint.jpg", legacyName: "[DEMO] Mint Leaves", gardenerId: ids.gardener, name: "Pudina (Mint Leaves)", category: "herbs", description: "Aromatic pudina for cha, chutney, and salads. Sold in hand-tied bunches.", price: 25, stock: 25, unit: "bunch", freshnessNote: "Cut this morning" },
      { key: "papaya", imageFile: "papaya.jpg", legacyName: "[DEMO] Balcony Papaya", gardenerId: ids.gardenerTwo, name: "Sweet Deshi Papaya", category: "fruits", description: "Tree-ripened deshi pepe grown in large rooftop containers in Dhanmondi.", price: 85, stock: 20, unit: "kg", freshnessNote: "Ripe for this week", allowNegotiation: true, minimumPrice: 70 },
      { key: "spinach", imageFile: "red-amaranth.jpg", legacyName: "[DEMO] Red Spinach", gardenerId: ids.gardenerTwo, name: "Lal Shak (Red Amaranth)", category: "vegetables", description: "Tender lal shak harvested from compost-fed rooftop beds in Dhanmondi.", price: 25, stock: 20, unit: "bunch", freshnessNote: "Cut before sunrise" },
      { key: "coriander", imageFile: "coriander.jpg", legacyName: "[DEMO] Coriander", gardenerId: ids.gardenerTwo, name: "Dhone Pata (Coriander)", category: "herbs", description: "Fresh dhone pata with roots intact to keep it crisp after pickup.", price: 20, stock: 20, unit: "bunch", freshnessNote: "Picked at 6:30 AM" },
      { key: "seedlings", imageFile: "tomato-seedlings.jpg", legacyName: "[DEMO] Tomato Seedlings", gardenerId: ids.gardenerTwo, name: "Tomato Seedling Plant", category: "others", description: "Healthy tomato seedlings ready for a balcony tub or rooftop grow bag.", price: 35, stock: 12, unit: "piece", freshnessNote: "Ready for transplant", harvestAvailability: "available_tomorrow" },
      { key: "paused", imageFile: "bottle-gourd.jpg", legacyName: "[DEMO] Paused Bottle Gourd", gardenerId: ids.gardenerTwo, name: "Lau (Bottle Gourd)", category: "vegetables", description: "Seasonal lau grown on a rooftop trellis in Dhanmondi. Listing temporarily paused while the next harvest develops.", price: 55, stock: 10, unit: "kg", availability: "paused", freshnessNote: "Next harvest expected soon" },
    ];
    const supplementalProductCatalog = [
      { name: "Begun (Purple Eggplant)", category: "vegetables", price: 85, stock: 12, unit: "kg", gardenerKey: "gardener" },
      { name: "Deshi Long Begun", category: "vegetables", price: 95, stock: 10, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Dherosh (Okra)", category: "vegetables", price: 75, stock: 12, unit: "kg", gardenerKey: "gardener" },
      { name: "Korola (Bitter Gourd)", category: "vegetables", price: 95, stock: 10, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Jhinga (Ridge Gourd)", category: "vegetables", price: 65, stock: 12, unit: "kg", gardenerKey: "gardener" },
      { name: "Chichinga (Snake Gourd)", category: "vegetables", price: 60, stock: 10, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Potol (Pointed Gourd)", category: "vegetables", price: 80, stock: 10, unit: "kg", gardenerKey: "gardener" },
      { name: "Kakrol (Spiny Gourd)", category: "vegetables", price: 105, stock: 8, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Borboti (Yardlong Beans)", category: "vegetables", price: 85, stock: 10, unit: "kg", gardenerKey: "gardener" },
      { name: "Sheem (Hyacinth Beans)", category: "vegetables", price: 70, stock: 10, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Misti Kumra (Pumpkin)", category: "vegetables", price: 75, stock: 9, unit: "kg", gardenerKey: "gardener" },
      { name: "Palong Shak (Spinach)", category: "vegetables", price: 35, stock: 16, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Pui Shak (Malabar Spinach)", category: "vegetables", price: 30, stock: 15, unit: "bunch", gardenerKey: "gardener" },
      { name: "Kolmi Shak (Water Spinach)", category: "vegetables", price: 25, stock: 18, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Shorisha Shak (Mustard Greens)", category: "vegetables", price: 30, stock: 12, unit: "bunch", gardenerKey: "gardener" },
      { name: "Methi Shak (Fenugreek Leaves)", category: "vegetables", price: 30, stock: 10, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Green Leaf Lettuce", category: "vegetables", price: 45, stock: 12, unit: "piece", gardenerKey: "gardener" },
      { name: "Spring Onion", category: "vegetables", price: 30, stock: 16, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Mula (Radish)", category: "vegetables", price: 55, stock: 12, unit: "kg", gardenerKey: "gardener" },
      { name: "Gajor (Carrot)", category: "vegetables", price: 100, stock: 8, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Beetroot", category: "vegetables", price: 130, stock: 8, unit: "kg", gardenerKey: "gardener" },
      { name: "Green Capsicum", category: "vegetables", price: 160, stock: 6, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Red Capsicum", category: "vegetables", price: 220, stock: 5, unit: "kg", gardenerKey: "gardener" },
      { name: "Cherry Tomatoes", category: "vegetables", price: 165, stock: 5, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "French Beans", category: "vegetables", price: 120, stock: 8, unit: "kg", gardenerKey: "gardener" },
      { name: "Green Peas", category: "vegetables", price: 160, stock: 5, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Cauliflower", category: "vegetables", price: 65, stock: 8, unit: "piece", gardenerKey: "gardener" },
      { name: "Cabbage", category: "vegetables", price: 55, stock: 8, unit: "piece", gardenerKey: "gardenerTwo" },
      { name: "Zucchini", category: "vegetables", price: 145, stock: 6, unit: "kg", gardenerKey: "gardener" },
      { name: "Baby Spinach", category: "vegetables", price: 40, stock: 10, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Kagzi Lebu (Lime)", category: "fruits", price: 12, stock: 20, unit: "piece", gardenerKey: "gardener" },
      { name: "Kacha Pepe (Green Papaya)", category: "fruits", price: 60, stock: 8, unit: "kg", gardenerKey: "gardenerTwo" },
      { name: "Rooftop Guava", category: "fruits", price: 120, stock: 5, unit: "kg", gardenerKey: "gardener" },
      { name: "Container Strawberry (250 g pack)", category: "fruits", price: 220, stock: 4, unit: "pack", gardenerKey: "gardenerTwo" },
      { name: "Dragon Fruit", category: "fruits", price: 280, stock: 3, unit: "piece", gardenerKey: "gardener" },
      { name: "Curry Leaves", category: "herbs", price: 30, stock: 10, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Sweet Basil", category: "herbs", price: 35, stock: 10, unit: "bunch", gardenerKey: "gardener" },
      { name: "Thai Basil", category: "herbs", price: 40, stock: 8, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Lemongrass", category: "herbs", price: 25, stock: 12, unit: "bunch", gardenerKey: "gardener" },
      { name: "Dill Leaves (Shulfa)", category: "herbs", price: 35, stock: 8, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Parsley", category: "herbs", price: 45, stock: 6, unit: "bunch", gardenerKey: "gardener" },
      { name: "Chives", category: "herbs", price: 40, stock: 8, unit: "bunch", gardenerKey: "gardenerTwo" },
      { name: "Rosemary Starter Plant", category: "others", price: 90, stock: 5, unit: "piece", gardenerKey: "gardener" },
      { name: "Aloe Vera Leaf", category: "others", price: 18, stock: 12, unit: "piece", gardenerKey: "gardenerTwo" },
      { name: "Cherry Tomato Seedling", category: "others", price: 45, stock: 15, unit: "piece", gardenerKey: "gardener" },
      { name: "Green Chili Seedling", category: "others", price: 50, stock: 12, unit: "piece", gardenerKey: "gardenerTwo" },
      { name: "Purple Eggplant Seedling", category: "others", price: 45, stock: 12, unit: "piece", gardenerKey: "gardener" },
      { name: "Dwarf Papaya Seedling", category: "others", price: 140, stock: 5, unit: "piece", gardenerKey: "gardenerTwo" },
      { name: "Radish Microgreens (100 g pack)", category: "others", price: 70, stock: 6, unit: "pack", gardenerKey: "gardener" },
      { name: "Mustard Microgreens (100 g pack)", category: "others", price: 65, stock: 6, unit: "pack", gardenerKey: "gardenerTwo" },
      { name: "Rooftop Deshi Tomatoes", category: "vegetables", price: 93, stock: 22, unit: "kg", gardenerKey: "gardenerThree" },
      { name: "Rooftop Deshi Tomatoes", category: "vegetables", price: 91, stock: 22, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "Rooftop Deshi Tomatoes", category: "vegetables", price: 94, stock: 22, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Yellow Cherry Tomatoes", category: "vegetables", price: 170, stock: 6, unit: "kg", gardenerKey: "gardenerThree" },
      { name: "White Eggplant (Dhakai Shada Begun)", category: "vegetables", price: 90, stock: 9, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "Baby Corn", category: "vegetables", price: 100, stock: 7, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Broccoli", category: "vegetables", price: 180, stock: 5, unit: "piece", gardenerKey: "gardenerThree" },
      { name: "Kale", category: "vegetables", price: 90, stock: 8, unit: "bunch", gardenerKey: "gardenerFour" },
      { name: "Pak Choi", category: "vegetables", price: 70, stock: 10, unit: "bunch", gardenerKey: "gardenerFive" },
      { name: "Baby Bok Choy", category: "vegetables", price: 65, stock: 10, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Rocket Leaves (Arugula)", category: "vegetables", price: 65, stock: 8, unit: "bunch", gardenerKey: "gardenerFour" },
      { name: "Celery Leaves", category: "vegetables", price: 50, stock: 8, unit: "bunch", gardenerKey: "gardenerFive" },
      { name: "Celery Stalks", category: "vegetables", price: 140, stock: 5, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Taro Leaves (Kochu Pata)", category: "vegetables", price: 35, stock: 12, unit: "bunch", gardenerKey: "gardenerFour" },
      { name: "Taro Root (Kochu)", category: "vegetables", price: 75, stock: 10, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Sweet Potato", category: "vegetables", price: 65, stock: 12, unit: "kg", gardenerKey: "gardenerThree" },
      { name: "New Potatoes", category: "vegetables", price: 55, stock: 10, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "Shallot (Chhoto Peyaj)", category: "vegetables", price: 95, stock: 8, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Garlic Greens", category: "vegetables", price: 35, stock: 10, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Lal Morich (Red Chili)", category: "vegetables", price: 160, stock: 6, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "Bird's Eye Chili", category: "vegetables", price: 180, stock: 4, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "English Cucumber", category: "vegetables", price: 85, stock: 10, unit: "kg", gardenerKey: "gardenerThree" },
      { name: "Lemon Cucumber", category: "vegetables", price: 95, stock: 8, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "Yellow Zucchini", category: "vegetables", price: 155, stock: 5, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Pumpkin Flowers", category: "vegetables", price: 25, stock: 8, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Purple Carrot", category: "vegetables", price: 120, stock: 7, unit: "kg", gardenerKey: "gardenerFour" },
      { name: "White Radish", category: "vegetables", price: 60, stock: 9, unit: "kg", gardenerKey: "gardenerFive" },
      { name: "Turnip (Shalgom)", category: "vegetables", price: 70, stock: 8, unit: "kg", gardenerKey: "gardenerThree" },
      { name: "Swiss Chard", category: "vegetables", price: 50, stock: 10, unit: "bunch", gardenerKey: "gardenerFour" },
      { name: "Chinese Cabbage (Napa)", category: "vegetables", price: 75, stock: 6, unit: "piece", gardenerKey: "gardenerFive" },
      { name: "Savoy Cabbage", category: "vegetables", price: 80, stock: 5, unit: "piece", gardenerKey: "gardenerThree" },
      { name: "Lemon Basil", category: "herbs", price: 35, stock: 8, unit: "bunch", gardenerKey: "gardenerFour" },
      { name: "Moringa Leaves (Sajna Pata)", category: "herbs", price: 30, stock: 12, unit: "bunch", gardenerKey: "gardenerFive" },
      { name: "Kaffir Lime Leaves", category: "herbs", price: 40, stock: 6, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Fenugreek Microgreens (100 g pack)", category: "others", price: 70, stock: 6, unit: "pack", gardenerKey: "gardenerFour" },
      { name: "Pea Shoots Microgreens (100 g pack)", category: "others", price: 85, stock: 6, unit: "pack", gardenerKey: "gardenerFive" },
      { name: "Sunflower Microgreens (100 g pack)", category: "others", price: 90, stock: 5, unit: "pack", gardenerKey: "gardenerThree" },
      { name: "Wheatgrass (100 g pack)", category: "others", price: 80, stock: 5, unit: "pack", gardenerKey: "gardenerFour" },
      { name: "Mung Bean Sprouts (250 g pack)", category: "others", price: 45, stock: 8, unit: "pack", gardenerKey: "gardenerFive" },
      { name: "Drumstick (Sajna)", category: "vegetables", price: 25, stock: 12, unit: "piece", gardenerKey: "gardenerThree" },
      { name: "Okra Seedling", category: "others", price: 40, stock: 12, unit: "piece", gardenerKey: "gardenerFour" },
      { name: "Lettuce Seedling", category: "others", price: 45, stock: 12, unit: "piece", gardenerKey: "gardenerFive" },
      { name: "Sweet Pepper Seedling", category: "others", price: 55, stock: 10, unit: "piece", gardenerKey: "gardenerThree" },
      { name: "Guava Seedling", category: "others", price: 120, stock: 5, unit: "piece", gardenerKey: "gardenerFour" },
      { name: "Curry Leaf Plant", category: "others", price: 100, stock: 6, unit: "piece", gardenerKey: "gardenerFive" },
      { name: "Strawberry Seedling", category: "others", price: 90, stock: 8, unit: "piece", gardenerKey: "gardenerThree" },
      { name: "Dwarf Lemon Tree", category: "others", price: 160, stock: 4, unit: "piece", gardenerKey: "gardenerFour" },
      { name: "Marigold Seedling", category: "others", price: 25, stock: 12, unit: "piece", gardenerKey: "gardenerFive" },
      { name: "Butterfly Pea Flowers", category: "herbs", price: 35, stock: 8, unit: "bunch", gardenerKey: "gardenerThree" },
      { name: "Yardlong Bean Seedling", category: "others", price: 40, stock: 12, unit: "piece", gardenerKey: "gardenerFive" },
    ].map((product, index) => {
      const areaByGardener = {
        gardener: "Mirpur-10",
        gardenerTwo: "Dhanmondi",
        gardenerThree: "Uttara Sector 11",
        gardenerFour: "Mohammadpur",
        gardenerFive: "Banasree",
      };
      const area = areaByGardener[product.gardenerKey] || "Dhaka";
      const isPlant = product.category === "others";
      return {
        ...product,
        key: `catalog${String(index + 1).padStart(2, "0")}`,
        legacyName: `[LOCAL] ${product.name}`,
        gardenerId: ids[product.gardenerKey],
        description: `${product.name} grown in soil-filled rooftop containers or raised beds near ${area}, offered in small batches for nearby pickup.`,
        freshnessNote: isPlant ? "Healthy rooted plant, ready for a balcony tub or grow bag" : "Small-batch harvest; freshness depends on harvest day",
        quality: "grade_a",
        productionMethod: "soil_pot",
        minPurchase: product.unit === "kg" ? 0.5 : 1,
        allowNegotiation: true,
        minimumPrice: roundMoney(product.price * 0.8),
      };
    });
    productDefinitions.push(...supplementalProductCatalog);

    const productIds = {};
    const productImageUrl = (fileName) => `${publicApiUrl}/uploads/product-images/${encodeURIComponent(fileName)}`;
    for (const product of productDefinitions) {
      const imageFile = product.imageFile || pickImage(product.name, product.category);
      productIds[product.key] = await ensureProduct(connection, product, productImageUrl(imageFile));
    }

    const reverseAuctionId = await ensureReverseAuctionFixture(connection, ids, productIds, productDefinitions);

    const couponId = await ensureCoupon(connection);
    const [commissionRows] = await connection.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'platform_commission_rate' LIMIT 1",
    );
    const commissionRate = Number(commissionRows[0]?.setting_value) || 5;

    const schedules = {};
    const activeGardenerKeys = ["gardener", "gardenerTwo", "gardenerThree", "gardenerFour", "gardenerFive"];
    for (let weekday = 0; weekday <= 6; weekday += 1) {
      schedules[weekday] = {};
      for (const gardenerKey of activeGardenerKeys) {
        const scheduleId = await ensurePickupSchedule(connection, ids[gardenerKey], weekday);
        schedules[weekday][gardenerKey] = scheduleId;
      }
    }
    const weekday = new Date().getDay();
    const pickupSlots = {};
    for (const gardenerKey of activeGardenerKeys) {
      pickupSlots[gardenerKey] = await ensureOpenPickupSlot(connection, ids[gardenerKey], schedules[weekday][gardenerKey]);
    }
    const pickupSlot = pickupSlots.gardener;
    const pickupOtp = createPickupOtp();
    const acceptedMintNegotiationId = await ensureNegotiation(connection, {
      key: "accepted mint offer",
      productId: productIds.mint,
      buyerId: ids.buyerTwo,
      gardenerId: ids.gardener,
      quantity: 2,
      originalPrice: 25,
      currentPrice: 23,
      acceptedPrice: 23,
      lastAction: "gardener",
      status: "accepted",
      messages: [
        { senderId: ids.buyerTwo, price: 22, text: "Would Tk 22 per bunch work if I take two bunches of pudina?", action: "initial_offer", round: 0 },
        { senderId: ids.gardener, price: 23, text: "I can do Tk 23 per bunch for two. Please collect before noon.", action: "accepted", round: 0 },
      ],
    });
    const negotiatedCompletionDate = new Date();
    negotiatedCompletionDate.setDate(Math.max(1, negotiatedCompletionDate.getDate() - 8));
    negotiatedCompletionDate.setHours(11, 0, 0, 0);

    const orderSpecs = [
      { key: "pending", orderNumber: "AGL-2026-1401", legacyOrderNumber: "DEMO-PENDING-1001", buyerId: ids.buyer, gardenerId: ids.gardener, status: "pending", paymentMethod: "cash_on_pickup", paymentStatus: "pending", items: [{ key: "tomatoes", quantity: 1 }, { key: "mint", quantity: 2 }], notes: "Please confirm a morning pickup near Mirpur-10 Metro Station.", pickupPreference: "Morning, 9:00–11:00 AM" },
      { key: "accepted", orderNumber: "AGL-2026-1402", legacyOrderNumber: "DEMO-ACCEPTED-1002", buyerId: ids.buyerTwo, gardenerId: ids.gardenerTwo, status: "accepted", paymentMethod: "cash_on_pickup", paymentStatus: "pending", items: [{ key: "papaya", quantity: 1 }], notes: "The buyer can collect the papaya after 3:00 PM.", pickupPreference: "Afternoon, 3:00–5:00 PM" },
      { key: "preparing", orderNumber: "AGL-2026-1403", legacyOrderNumber: "DEMO-PREPARING-1003", buyerId: ids.buyer, gardenerId: ids.gardenerTwo, status: "preparing", paymentMethod: "bkash_manual", paymentStatus: "submitted", items: [{ key: "spinach", quantity: 2 }], notes: "bKash payment reference submitted; awaiting seller confirmation.", transactionId: "BKS-26-1403-R8K4", estimatedPrepTime: "Today, 4:00 PM" },
      { key: "preparingHarvest", orderNumber: "AGL-2026-1412", buyerId: ids.buyerTwo, gardenerId: ids.gardener, status: "preparing_harvest", paymentMethod: "nagad_manual", paymentStatus: "submitted", items: [{ key: "tomatoes", quantity: 2 }], notes: "The gardener confirmed the order and is harvesting the requested tomatoes for pickup.", transactionId: "NGD-26-1412-Q3M8", estimatedPrepTime: "Today, 5:30 PM" },
      { key: "ready", orderNumber: "AGL-2026-1404", legacyOrderNumber: "DEMO-READY-1004", buyerId: ids.buyerTwo, gardenerId: ids.gardener, status: "ready_for_pickup", paymentMethod: "nagad_manual", paymentStatus: "confirmed", items: [{ key: "tomatoes", quantity: 1 }], notes: "Order packed and ready for collection.", pickupPreference: "Reserved morning pickup near Mirpur-10 Metro Station", usePickupSlot: true, otp: pickupOtp },
      { key: "completed", orderNumber: "AGL-2026-1405", legacyOrderNumber: "DEMO-COMPLETED-1005", buyerId: ids.buyer, gardenerId: ids.gardener, status: "completed", paymentMethod: "cash_on_pickup", paymentStatus: "confirmed", items: [{ key: "chilies", quantity: 2 }], notes: "Collected from the agreed Mirpur-10 pickup point.", discount: 22, couponCode: "ROOFTOP10" },
      { key: "negotiatedCompleted", orderNumber: "AGL-NEG-LOCAL-0001", buyerId: ids.buyerTwo, gardenerId: ids.gardener, status: "completed", paymentMethod: "bkash_manual", paymentStatus: "confirmed", transactionId: "BKS-NEG-LOCAL-0001", negotiationId: acceptedMintNegotiationId, completionDate: negotiatedCompletionDate, items: [{ key: "mint", quantity: 2, unitPrice: 23 }], notes: "Completed self-pickup order at the accepted negotiated price of Tk 23 per bunch." },
      { key: "refundable", orderNumber: "AGL-2026-1406", legacyOrderNumber: "DEMO-REFUNDABLE-1006", buyerId: ids.buyerTwo, gardenerId: ids.gardenerTwo, status: "completed", paymentMethod: "bkash_manual", paymentStatus: "confirmed", items: [{ key: "papaya", quantity: 2 }], notes: "Completed order retained for refund workflow review." },
      { key: "disputed", orderNumber: "AGL-2026-1407", legacyOrderNumber: "DEMO-DISPUTED-1007", buyerId: ids.buyerTwo, gardenerId: ids.gardener, status: "disputed", paymentMethod: "nagad_manual", paymentStatus: "confirmed", items: [{ key: "cucumber", quantity: 1 }], notes: "Buyer requested a quality review after pickup." },
      { key: "cancelled", orderNumber: "AGL-2026-1408", legacyOrderNumber: "DEMO-CANCELLED-1008", buyerId: ids.buyer, gardenerId: ids.gardenerTwo, status: "cancelled", paymentMethod: "cash_on_pickup", paymentStatus: "failed", paymentRecordStatus: "rejected", items: [{ key: "mint", quantity: 1 }], notes: "Cancelled before the gardener began packing.", cancellationReason: "The buyer's plans changed before pickup." },
      { key: "refunded", orderNumber: "AGL-2026-1409", legacyOrderNumber: "DEMO-REFUNDED-1009", buyerId: ids.buyerTwo, gardenerId: ids.gardenerTwo, status: "refunded", paymentMethod: "bkash_manual", paymentStatus: "refunded", items: [{ key: "coriander", quantity: 1 }], notes: "Refund completed after the order was cancelled." },
      { key: "declined", orderNumber: "AGL-2026-1410", legacyOrderNumber: "DEMO-DECLINED-1010", buyerId: ids.buyerTwo, gardenerId: ids.gardener, status: "declined", paymentMethod: "cash_on_pickup", paymentStatus: "failed", paymentRecordStatus: "rejected", items: [{ key: "cucumber", quantity: 1 }], notes: "The gardener could not fulfill this harvest quantity." },
      { key: "noShow", orderNumber: "AGL-2026-1411", legacyOrderNumber: "DEMO-NOSHOW-1011", buyerId: ids.buyer, gardenerId: ids.gardenerTwo, status: "no_show", paymentMethod: "cash_on_pickup", paymentStatus: "pending", items: [{ key: "papaya", quantity: 1 }], notes: "Pickup was missed after the agreed collection window." },
    ];

    const orderIds = {};
    const paymentSpecs = {};
    const allOrderSpecs = [...orderSpecs, ...buildHistoricalOrderSpecs(ids, productDefinitions)];
    for (const spec of allOrderSpecs) {
      const items = spec.items.map((item) => {
        const product = productDefinitions.find((entry) => entry.key === item.key);
        return {
          productId: productIds[item.key],
          name: product.name,
          price: item.unitPrice ?? product.price,
          quantity: item.quantity,
          unit: product.unit,
        };
      });
      const couponTotal = spec.couponCode ? roundMoney(items.reduce((sum, item) => sum + item.price * item.quantity, 0)) : 0;
      const actualDiscount = spec.discount || (spec.couponCode ? Math.min(couponTotal * 0.1, 50) : 0);
      const created = await ensureOrder(connection, {
        ...spec,
        items,
        discount: actualDiscount,
        couponCode: spec.couponCode,
        commissionRate: spec.commissionRate ?? commissionRate,
      }, pickupSlot, spec.otp);
      orderIds[spec.key] = created.orderId;

      const [orderRows] = await connection.query(
        "SELECT total_amount, payment_method, payment_status FROM orders WHERE order_id = ?",
        [created.orderId],
      );
      const transactionPrefix = spec.paymentMethod === "bkash_manual" ? "BKS" : spec.paymentMethod === "nagad_manual" ? "NGD" : null;
      const transactionId = spec.transactionId || (["confirmed", "refunded"].includes(spec.paymentStatus) && transactionPrefix
        ? `${transactionPrefix}-26-${spec.orderNumber.slice(-4)}`
        : null);
      paymentSpecs[spec.key] = {
        orderId: created.orderId,
        buyerId: spec.buyerId,
        gardenerId: spec.gardenerId,
        amount: Number(orderRows[0].total_amount),
        paymentMethod: orderRows[0].payment_method,
        paymentStatus: spec.paymentStatus,
        paymentRecordStatus: spec.paymentRecordStatus,
        transactionId,
        note: `Payment record for order ${spec.orderNumber}.`,
      };
      await ensurePayment(connection, created.orderId, paymentSpecs[spec.key]);
      if (spec.completionDate) await stampHistoricalOrderDate(connection, created.orderId, spec.completionDate);
    }

    await ensureFinancialFixtures(connection, ids);

    await ensureNegotiation(connection, {
      key: "countered tomatoes offer",
      productId: productIds.tomatoes,
      buyerId: ids.buyer,
      gardenerId: ids.gardener,
      quantity: 2,
      originalPrice: 95,
      currentPrice: 85,
      lastAction: "gardener",
      status: "countered",
      rounds: 1,
      messages: [
        { senderId: ids.buyer, price: 80, text: "Assalamu alaikum, would you consider Tk 80 per kg if I take two kilos?", action: "initial_offer", round: 0 },
        { senderId: ids.gardener, price: 85, text: "Wa alaikum assalam. I can do Tk 85 per kg for two kilos, picked fresh in the morning.", action: "counter_offer", round: 1 },
      ],
    });
    await ensureNegotiation(connection, {
      key: "pending papaya offer",
      productId: productIds.papaya,
      buyerId: ids.buyerTwo,
      gardenerId: ids.gardenerTwo,
      quantity: 1,
      originalPrice: 85,
      currentPrice: 78,
      lastAction: "buyer",
      status: "pending",
      messages: [
        { senderId: ids.buyerTwo, price: 78, text: "Could you accept Tk 78 per kg for today's papaya? I can pick it up this afternoon.", action: "initial_offer", round: 0 },
      ],
    });
    await ensureLocalRelationships(connection, ids, productIds, orderIds, couponId, imageUrl);

    const [couponCount] = await connection.query(
      "SELECT COUNT(*) AS count FROM coupon_redemptions WHERE coupon_id = ?",
      [couponId],
    );
    await connection.query("UPDATE coupons SET times_used = ? WHERE coupon_id = ?", [couponCount[0].count, couponId]);

    await connection.commit();

    const [legacyImageReferences] = await connection.query(
      `SELECT
         (SELECT COUNT(*) FROM product_images WHERE image_path LIKE '%demo-produce.png%') +
         (SELECT COUNT(*) FROM gardener_profiles WHERE profile_image LIKE '%demo-produce.png%') +
         (SELECT COUNT(*) FROM buyer_profiles WHERE profile_image LIKE '%demo-produce.png%') +
         (SELECT COUNT(*) FROM users WHERE profile_image LIKE '%demo-produce.png%') AS reference_count`,
    );
    const oldProduceImage = path.join(__dirname, "uploads", "demo-produce.png");
    if (Number(legacyImageReferences[0]?.reference_count) === 0 && fs.existsSync(oldProduceImage)) {
      fs.unlinkSync(oldProduceImage);
    }

    const [readyRows] = await connection.query(
      `SELECT order_status, pickup_otp_ciphertext, pickup_otp_nonce, pickup_otp_auth_tag,
              pickup_otp_expires_at
       FROM orders WHERE order_id = ?`,
      [orderIds.ready],
    );
    if (readyRows[0]?.order_status === "ready_for_pickup" && readyRows[0].pickup_otp_ciphertext) {
      const expiresAt = new Date(readyRows[0].pickup_otp_expires_at).getTime();
      if (expiresAt > Date.now()) {
        readyPickupCode = decryptPickupOtp(
          readyRows[0].pickup_otp_ciphertext,
          readyRows[0].pickup_otp_nonce,
          readyRows[0].pickup_otp_auth_tag,
        );
      }
    }

    console.log(`Bangladesh-local marketplace test data is ready in database: ${databaseName}`);
    console.log("Local test account logins (all use LOCAL_SEED_PASSWORD from this terminal):");
    for (const user of users) console.log(`  ${user.role.padEnd(8)} ${user.email}  (${user.accountStatus || "active"})`);
    if (readyPickupCode) console.log(`  Pickup code for ${orderSpecs.find((item) => item.key === "ready").orderNumber}: ${readyPickupCode}`);
    console.log(`Seeded ${productDefinitions.length} repeatable local product listings across five active rooftop growers, including ${supplementalProductCatalog.length} additional produce and plant listings.`);
    console.log(`Seeded ${allOrderSpecs.length} repeatable order fixtures including ${allOrderSpecs.filter((spec) => spec.key.startsWith("history")).length} historical completed sales records.`);
    console.log(`Live reverse-auction fixture: #${reverseAuctionId || "not created"} compares four Rooftop Deshi Tomatoes listings with sample bids from BDT 82 to BDT 88 per kg.`);
    console.log("Explore includes five Rooftop Deshi Tomatoes sellers for multi-grower bidding tests; live requests invite four.");
    console.log("Coverage includes local account states, seasonal listings, bargaining, pickup workflows, payment states, reviews, disputes, reports, settlements, expenses, and monthly financial analytics.");
    console.log("Run this command again to refresh fixtures; existing order workflow states and user-uploaded profile photos are preserved.");
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await db.end();
  }
}

seedLocalData().catch((error) => {
  console.error("Local test data seeding failed:", error.message);
  process.exitCode = 1;
});
