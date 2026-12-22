const db = require("../config/db");
const bcrypt = require("bcryptjs");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

function readOptionalText(body, key, currentValue, maxLength, fallback = null) {
  if (!hasOwn(body, key)) return currentValue ?? fallback;
  const value = body[key];
  if (value == null || value === "") return fallback;
  if (typeof value !== "string" || value.trim().length > maxLength) return undefined;
  return value.trim();
}

function readCoordinate(body, key, currentValue, min, max) {
  if (!hasOwn(body, key)) return currentValue == null ? null : Number(currentValue);
  if (body[key] === null || body[key] === "") return null;
  if (typeof body[key] !== "number" && typeof body[key] !== "string") return undefined;
  const value = Number(body[key]);
  if (!Number.isFinite(value) || value < min || value > max) return undefined;
  return value;
}

function readPreferenceNumber(body, key, currentValue, fallback, maximum) {
  if (!hasOwn(body, key)) return currentValue == null ? fallback : Number(currentValue);
  if (typeof body[key] !== "number" && typeof body[key] !== "string") return undefined;
  const value = Number(body[key]);
  if (!Number.isFinite(value) || value < 0 || value > maximum) return undefined;
  return value;
}

function validatePassword(password) {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least 1 uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must contain at least 1 lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least 1 number.";
  }
  if (!/[#@!$%^&*()_+=\-[\]{};':"\\|,.<>/?~`]/.test(password)) {
    return "Password must contain at least 1 special character (e.g. #, @).";
  }
  return null;
}

function validateContactNumber(phone) {
  if (!phone) return null; // optional
  const phoneRegex = /^\+880\s1[3-9]\d{8}$/;
  if (!phoneRegex.test(phone.trim())) {
    return "Contact Number must be in the format +880 1[3-9]XXXXXXXX (e.g. +880 1712345678).";
  }
  return null;
}

// 1. Get current gardener profile
const getGardenerProfile = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const query = `
      SELECT u.user_id, u.full_name, u.username, u.email, u.role,
             gp.gardener_profile_id, gp.phone, gp.general_area, gp.pickup_information, 
             gp.gardening_bio, gp.latitude, gp.longitude, gp.location_visibility, gp.profile_image
      FROM users u
      LEFT JOIN gardener_profiles gp ON u.user_id = gp.user_id
      WHERE u.user_id = ?
    `;

    const [rows] = await db.query(query, [userId]);
    if (rows.length === 0)
      return res.status(404).json({ success: false, message: "User not found." });
    return res.status(200).json({ success: true, profile: rows[0] });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 2. Update current gardener profile
const updateGardenerProfile = async (req, res) => {
  const body = req.body || {};
  const userId = getUserId(req.user);
  const textFields = { full_name: 100, phone: 25, general_area: 150, pickup_information: 500, gardening_bio: 5000, profile_image: 255 };
  for (const [key, maxLength] of Object.entries(textFields)) {
    if (hasOwn(body, key) && body[key] != null && body[key] !== "" &&
        (typeof body[key] !== "string" || body[key].trim().length > maxLength)) {
      return res.status(400).json({ success: false, message: `${key.replaceAll("_", " ")} is invalid or too long.` });
    }
  }
  if (hasOwn(body, "phone") && body.phone) {
    const phoneErr = validateContactNumber(body.phone.trim());
    if (phoneErr) return res.status(400).json({ success: false, message: phoneErr });
  }
  if (hasOwn(body, "location_visibility") && !["area_only", "approximate", "hidden"].includes(body.location_visibility)) {
    return res.status(400).json({ success: false, message: "Invalid location visibility setting." });
  }
  if (hasOwn(body, "full_name") && (!body.full_name?.trim())) {
    return res.status(400).json({ success: false, message: "Full name cannot be empty." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.query("SELECT full_name FROM users WHERE user_id = ? FOR UPDATE", [userId]);
    if (!users.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "User not found." });
    }
    const [profiles] = await connection.query("SELECT * FROM gardener_profiles WHERE user_id = ? FOR UPDATE", [userId]);
    const current = profiles[0] || {};
    const fullName = readOptionalText(body, "full_name", users[0].full_name, 100);
    const phone = readOptionalText(body, "phone", current.phone, 25);
    const generalArea = readOptionalText(body, "general_area", current.general_area, 150, "Mirpur-2");
    const pickupInformation = readOptionalText(body, "pickup_information", current.pickup_information, 500);
    const gardeningBio = readOptionalText(body, "gardening_bio", current.gardening_bio, 5000);
    const profileImage = readOptionalText(body, "profile_image", current.profile_image, 255);
    const latitude = readCoordinate(body, "latitude", current.latitude, -90, 90);
    const longitude = readCoordinate(body, "longitude", current.longitude, -180, 180);
    const visibility = hasOwn(body, "location_visibility") ? body.location_visibility : current.location_visibility || "area_only";
    if ([fullName, phone, generalArea, pickupInformation, gardeningBio, profileImage, latitude, longitude].includes(undefined)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "One or more profile fields are invalid." });
    }
    if (Boolean(latitude == null) !== Boolean(longitude == null)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Provide both latitude and longitude, or leave both empty." });
    }
    await connection.query("UPDATE users SET full_name = ? WHERE user_id = ?", [fullName, userId]);
    await connection.query(
      `INSERT INTO gardener_profiles
         (user_id, phone, general_area, pickup_information, gardening_bio, latitude, longitude, location_visibility, profile_image)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE phone = VALUES(phone), general_area = VALUES(general_area),
         pickup_information = VALUES(pickup_information), gardening_bio = VALUES(gardening_bio),
         latitude = VALUES(latitude), longitude = VALUES(longitude),
         location_visibility = VALUES(location_visibility), profile_image = VALUES(profile_image)`,
      [userId, phone || null, generalArea, pickupInformation, gardeningBio, latitude, longitude, visibility, profileImage],
    );
    await connection.commit();
    return res.status(200).json({ success: true, message: "Gardener profile updated successfully." });
  } catch (error) {
    await connection.rollback();
    console.error("Update Gardener Profile Error:", error.message);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 3. Get current buyer profile & preferences
const getBuyerProfile = async (req, res) => {
  try {
    const userId = getUserId(req.user);

    const [userRows] = await db.query(
      `SELECT u.user_id, u.full_name, u.username, u.email, u.role,
              bp.phone, bp.general_area, bp.profile_image
       FROM users u
       LEFT JOIN buyer_profiles bp ON u.user_id = bp.user_id
       WHERE u.user_id = ?`,
      [userId]
    );

    if (userRows.length === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const [prefRows] = await db.query(
      `SELECT preferred_categories, min_price, max_price, search_radius_km
       FROM buyer_preferences
       WHERE buyer_user_id = ?`,
      [userId]
    );

    let preferences = {
      preferred_categories: ["vegetables", "fruits", "herbs"],
      min_price: 0,
      max_price: 500,
      search_radius_km: 3.0,
    };

    if (prefRows.length > 0) {
      let cats = prefRows[0].preferred_categories;
      if (typeof cats === "string") {
        try {
          cats = JSON.parse(cats);
        } catch (e) {
          cats = ["vegetables"];
        }
      }
      preferences = {
        preferred_categories: cats || ["vegetables"],
        min_price: prefRows[0].min_price !== null ? Number(prefRows[0].min_price) : 0,
        max_price: prefRows[0].max_price !== null ? Number(prefRows[0].max_price) : 500,
        search_radius_km: prefRows[0].search_radius_km !== null ? Number(prefRows[0].search_radius_km) : 3.0,
      };
    }

    return res.status(200).json({
      success: true,
      profile: userRows[0],
      preferences,
    });
  } catch (error) {
    console.error("Get Buyer Profile Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 4. Update current buyer profile & preferences
const updateBuyerProfile = async (req, res) => {
  const body = req.body || {};
  const userId = getUserId(req.user);
  for (const [key, maxLength] of Object.entries({ full_name: 100, phone: 25, general_area: 150, profile_image: 255 })) {
    if (hasOwn(body, key) && body[key] != null && body[key] !== "" &&
        (typeof body[key] !== "string" || body[key].trim().length > maxLength)) {
      return res.status(400).json({ success: false, message: `${key.replaceAll("_", " ")} is invalid or too long.` });
    }
  }
  if (hasOwn(body, "phone") && body.phone) {
    const phoneErr = validateContactNumber(body.phone.trim());
    if (phoneErr) return res.status(400).json({ success: false, message: phoneErr });
  }
  if (hasOwn(body, "full_name") && (!body.full_name?.trim())) {
    return res.status(400).json({ success: false, message: "Full name cannot be empty." });
  }
  if (hasOwn(body, "preferred_categories") &&
      (!Array.isArray(body.preferred_categories) || body.preferred_categories.length > 20 ||
       body.preferred_categories.some((category) => typeof category !== "string" || !category.trim() || category.trim().length > 50))) {
    return res.status(400).json({ success: false, message: "Preferred categories must be a list of up to 20 valid names." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.query("SELECT full_name FROM users WHERE user_id = ? FOR UPDATE", [userId]);
    if (!users.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "User not found." });
    }
    const [profiles] = await connection.query("SELECT * FROM buyer_profiles WHERE user_id = ? FOR UPDATE", [userId]);
    const [preferenceRows] = await connection.query("SELECT * FROM buyer_preferences WHERE buyer_user_id = ? FOR UPDATE", [userId]);
    const currentProfile = profiles[0] || {};
    const currentPreferences = preferenceRows[0] || {};
    const fullName = readOptionalText(body, "full_name", users[0].full_name, 100);
    const phone = readOptionalText(body, "phone", currentProfile.phone, 25);
    const generalArea = readOptionalText(body, "general_area", currentProfile.general_area, 150, "Mirpur-2");
    const profileImage = readOptionalText(body, "profile_image", currentProfile.profile_image, 255);
    let currentCategories = currentPreferences.preferred_categories;
    if (currentCategories == null) currentCategories = ["vegetables", "fruits", "herbs"];
    else if (typeof currentCategories === "string") currentCategories = JSON.parse(currentCategories);
    const categories = hasOwn(body, "preferred_categories")
      ? [...new Set(body.preferred_categories.map((category) => category.trim()))]
      : currentCategories;
    const minPrice = readPreferenceNumber(body, "min_price", currentPreferences.min_price, 0, 1000000);
    const maxPrice = readPreferenceNumber(body, "max_price", currentPreferences.max_price, 500, 1000000);
    const searchRadius = readPreferenceNumber(body, "search_radius_km", currentPreferences.search_radius_km, 3, 500);
    if ([fullName, phone, generalArea, profileImage, minPrice, maxPrice, searchRadius].includes(undefined) || minPrice > maxPrice) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "One or more profile or preference fields are invalid." });
    }
    await connection.query("UPDATE users SET full_name = ? WHERE user_id = ?", [fullName, userId]);
    await connection.query(
      `INSERT INTO buyer_profiles (user_id, phone, general_area, profile_image)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE phone = VALUES(phone), general_area = VALUES(general_area), profile_image = VALUES(profile_image)`,
      [userId, phone || null, generalArea, profileImage],
    );
    await connection.query(
      `INSERT INTO buyer_preferences (buyer_user_id, preferred_categories, min_price, max_price, search_radius_km)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE preferred_categories = VALUES(preferred_categories), min_price = VALUES(min_price),
         max_price = VALUES(max_price), search_radius_km = VALUES(search_radius_km)`,
      [userId, JSON.stringify(categories), minPrice, maxPrice, searchRadius],
    );
    await connection.commit();
    return res.status(200).json({
      success: true,
      message: "Buyer profile and preferences updated successfully.",
    });
  } catch (error) {
    await connection.rollback();
    console.error("Update Buyer Profile Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// Admin account profile (separate from marketplace platform settings)
const getAdminProfile = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const [rows] = await db.query(
      `SELECT user_id, full_name, username, email, role, account_status, created_at, profile_image
       FROM users
       WHERE user_id = ? AND role = 'admin'`,
      [userId],
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: "Admin account not found." });
    }
    return res.status(200).json({ success: true, profile: rows[0] });
  } catch (error) {
    console.error("Get Admin Profile Error:", error);
    return res.status(500).json({ success: false, message: "Could not load admin profile." });
  }
};

const updateAdminProfile = async (req, res) => {
  const body = req.body || {};
  const userId = getUserId(req.user);
  for (const [key, maxLength] of Object.entries({ full_name: 100, profile_image: 255 })) {
    if (hasOwn(body, key) && body[key] != null && body[key] !== "" &&
        (typeof body[key] !== "string" || body[key].trim().length > maxLength)) {
      return res.status(400).json({ success: false, message: `${key.replaceAll("_", " ")} is invalid or too long.` });
    }
  }
  if (hasOwn(body, "full_name") && !body.full_name?.trim()) {
    return res.status(400).json({ success: false, message: "Full name cannot be empty." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      "SELECT full_name, profile_image FROM users WHERE user_id = ? AND role = 'admin' FOR UPDATE",
      [userId],
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Admin account not found." });
    }
    const fullName = readOptionalText(body, "full_name", rows[0].full_name, 100);
    const profileImage = readOptionalText(body, "profile_image", rows[0].profile_image, 255);
    if (fullName === undefined || profileImage === undefined) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "One or more profile fields are invalid." });
    }
    await connection.query(
      "UPDATE users SET full_name = ?, profile_image = ? WHERE user_id = ? AND role = 'admin'",
      [fullName, profileImage, userId],
    );
    await connection.commit();
    return res.status(200).json({ success: true, message: "Admin profile updated successfully." });
  } catch (error) {
    await connection.rollback();
    console.error("Update Admin Profile Error:", error);
    return res.status(500).json({ success: false, message: "Could not update admin profile." });
  } finally {
    connection.release();
  }
};

// 5. Get Public Gardener Profile
const getPublicGardenerProfile = async (req, res) => {
  try {
    const gardenerId = req.params.id;

    const [users] = await db.query(
      `SELECT u.user_id, u.full_name, u.username, u.role, u.created_at,
              gp.general_area, gp.pickup_information, gp.gardening_bio, 
              gp.profile_image, gp.location_visibility, gp.latitude, gp.longitude
       FROM users u
       LEFT JOIN gardener_profiles gp ON u.user_id = gp.user_id
       WHERE u.user_id = ? AND u.role = 'gardener'`,
      [gardenerId]
    );

    if (users.length === 0) {
      return res.status(404).json({ success: false, message: "Gardener not found." });
    }

    const gardener = users[0];
    const locationVisibility = gardener.location_visibility || "area_only";
    delete gardener.pickup_information;
    if (locationVisibility === "hidden") {
      gardener.general_area = null;
      delete gardener.latitude;
      delete gardener.longitude;
    } else if (locationVisibility === "approximate") {
      gardener.latitude = gardener.latitude == null ? null : Number(Number(gardener.latitude).toFixed(2));
      gardener.longitude = gardener.longitude == null ? null : Number(Number(gardener.longitude).toFixed(2));
    } else {
      delete gardener.latitude;
      delete gardener.longitude;
    }

    // Fetch gardener's active products
    const [products] = await db.query(
      `SELECT p.*, pi.image_path AS image_url
       FROM products p
       LEFT JOIN (
         SELECT product_id, image_path FROM product_images WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
       ) pi ON p.product_id = pi.product_id
       WHERE p.gardener_user_id = ? AND p.availability = 'available'
       ORDER BY p.created_at DESC`,
      [gardenerId]
    );
    for (const product of products) {
      delete product.minimum_acceptable_price;
      delete product.min_negotiable_price;
      delete product.latitude;
      delete product.longitude;
      delete product.pickup_information;
      delete product.rooftop_location;
      delete product.gardener_email;
      delete product.gardener_phone;
    }

    // Fetch reviews
    const [reviews] = await db.query(
      [
        "SELECT r.review_id, r.rating, r.review_text, r.created_at,",
        "reviewer.full_name AS buyer_name, rr.reply_text, rr.updated_at AS reply_updated_at",
        "FROM reviews r",
        "JOIN users reviewer ON r.reviewer_user_id = reviewer.user_id",
        "LEFT JOIN review_replies rr ON rr.review_id = r.review_id",
        "LEFT JOIN review_moderation rm ON rm.review_id = r.review_id",
        "WHERE r.gardener_user_id = ? AND r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener' AND COALESCE(rm.status, 'visible') = 'visible'",
        "ORDER BY r.created_at DESC",
      ].join(" "),
      [gardenerId]
    );

    const totalReviews = reviews.length;
    const avgRating = totalReviews > 0
      ? Number((reviews.reduce((acc, r) => acc + Number(r.rating), 0) / totalReviews).toFixed(1))
      : null;

    return res.status(200).json({
      success: true,
      gardener: {
        ...gardener,
        avgRating,
        totalReviews,
      },
      products,
      reviews,
    });
  } catch (error) {
    console.error("Public Gardener Profile Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch gardener profile." });
  }
};

// 6. Change Password (Authenticated user)
const changePassword = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { current_password, new_password, confirm_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({ success: false, message: "Current and new password are required." });
    }

    if (confirm_password && new_password !== confirm_password) {
      return res.status(400).json({ success: false, message: "New passwords do not match." });
    }

    const passErr = validatePassword(new_password);
    if (passErr) {
      return res.status(400).json({ success: false, message: passErr });
    }

    const [rows] = await db.query("SELECT password_hash FROM users WHERE user_id = ?", [userId]);
    if (rows.length === 0) return res.status(404).json({ success: false, message: "User not found." });

    const isMatch = await bcrypt.compare(current_password, rows[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: "Current password is incorrect." });
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(new_password, salt);

    await db.query("UPDATE users SET password_hash = ? WHERE user_id = ?", [newHash, userId]);

    await db.query(
      `INSERT INTO notifications (user_id, title, message, notification_type)
       VALUES (?, 'Security Alert', 'Your account password was updated successfully.', 'account')`,
      [userId]
    );

    return res.status(200).json({ success: true, message: "Password changed successfully." });
  } catch (error) {
    console.error("Change Password Error:", error);
    return res.status(500).json({ success: false, message: "Could not change password." });
  }
};

// 7. Admin: Get platform statistics
const getAdminStats = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const [totalUsersRes] = await db.query("SELECT COUNT(*) AS count FROM users");
    const [totalBuyersRes] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'buyer'");
    const [totalGardenersRes] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'gardener'");
    const [totalProductsRes] = await db.query("SELECT COUNT(*) AS count FROM products");
    const [totalOrdersRes] = await db.query("SELECT COUNT(*) AS count FROM orders");
    const [revenueRes] = await db.query("SELECT COALESCE(SUM(total_amount), 0) AS revenue FROM orders WHERE order_status = 'completed'");
    const [pendingReportsRes] = await db.query("SELECT COUNT(*) AS count FROM reports WHERE report_status = 'pending'");

    return res.status(200).json({
      success: true,
      stats: {
        totalUsers: totalUsersRes[0].count,
        totalBuyers: totalBuyersRes[0].count,
        totalGardeners: totalGardenersRes[0].count,
        totalProducts: totalProductsRes[0].count,
        totalOrders: totalOrdersRes[0].count,
        grossRevenue: Number(revenueRes[0].revenue),
        pendingReports: pendingReportsRes[0].count,
      },
    });
  } catch (error) {
    console.error("Admin Stats Error:", error);
    return res.status(500).json({ success: false, message: "Could not load admin stats." });
  }
};

// 8. Admin: Get all users with stats
const getAllUsers = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const [users] = await db.query(
      `SELECT u.user_id, u.full_name, u.username, u.email, u.role, u.account_status, u.created_at,
              COALESCE(p_count.total_products, 0) AS total_products,
              COALESCE(o_count.total_orders, 0) AS total_orders,
              COALESCE(rating_stats.gardener_review_count, 0) AS gardener_review_count,
              rating_stats.gardener_rating AS gardener_rating
       FROM users u
       LEFT JOIN (
         SELECT gardener_user_id, COUNT(*) AS total_products FROM products GROUP BY gardener_user_id
       ) p_count ON u.user_id = p_count.gardener_user_id
       LEFT JOIN (
         SELECT buyer_user_id, COUNT(*) AS total_orders FROM orders GROUP BY buyer_user_id
       ) o_count ON u.user_id = o_count.buyer_user_id
       LEFT JOIN (
         SELECT r.gardener_user_id, ROUND(AVG(r.rating), 2) AS gardener_rating, COUNT(*) AS gardener_review_count
         FROM reviews r
         LEFT JOIN review_moderation rm ON rm.review_id = r.review_id
         WHERE r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'
           AND COALESCE(rm.status, 'visible') = 'visible'
         GROUP BY r.gardener_user_id
       ) rating_stats ON rating_stats.gardener_user_id = u.user_id
       ORDER BY u.created_at DESC`
    );

    return res.status(200).json({ success: true, data: users });
  } catch (error) {
    console.error("Get All Users Error:", error);
    return res.status(500).json({ success: false, message: "Could not load users." });
  }
};

// 9. Admin: Update user status (active / suspended)
const updateUserStatus = async (req, res) => {
  let connection;
  let inTransaction = false;
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const id = Number(req.params.id);
    const { status } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "A valid user ID is required." });
    }
    if (!["active", "suspended", "pending"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const [rows] = await connection.query("SELECT account_status FROM users WHERE user_id = ? FOR UPDATE", [id]);
    if (!rows.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "User not found." });
    }
    await connection.query("UPDATE users SET account_status = ? WHERE user_id = ?", [status, id]);
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: "user.status_changed",
      entityType: "user",
      entityId: id,
      details: { old_status: rows[0].account_status, new_status: status },
    });
    await connection.commit();
    inTransaction = false;

    return res.status(200).json({
      success: true,
      message: `User status changed to ${status}.`,
    });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Update User Status Error:", error);
    return res.status(500).json({ success: false, message: "Could not update user status." });
  } finally {
    if (connection) connection.release();
  }
};

module.exports = {
  getGardenerProfile,
  updateGardenerProfile,
  getBuyerProfile,
  updateBuyerProfile,
  getAdminProfile,
  updateAdminProfile,
  getPublicGardenerProfile,
  changePassword,
  getAdminStats,
  getAllUsers,
  updateUserStatus,
};
