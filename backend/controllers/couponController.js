const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;
const couponCodePattern = /^[A-Z0-9][A-Z0-9_-]{2,49}$/;

function parseAmount(value, { allowZero = false, maximum = 1000000 } = {}) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount > maximum || (allowZero ? amount < 0 : amount <= 0)) return null;
  return Number(amount.toFixed(2));
}

const calculateDiscount = (coupon, subtotal) => {
  if (coupon.discount_type === "percentage") {
    const raw = (subtotal * Number(coupon.discount_value)) / 100;
    return Number(Math.min(raw, Number(coupon.max_discount_amount) || raw).toFixed(2));
  }
  return Number(Math.min(subtotal, Number(coupon.discount_value)).toFixed(2));
};

const validateCoupon = async (req, res) => {
  try {
    const code = req.body?.code;
    if (typeof code !== "string" || !code.trim() || code.trim().length > 50) {
      return res.status(400).json({ success: false, message: "A valid coupon code is required." });
    }
    const cleanCode = code.trim().toUpperCase();
    const [coupons] = await db.query(
      `SELECT coupon_id, coupon_code, discount_type, discount_value,
              min_purchase_amount, max_discount_amount
       FROM coupons
       WHERE coupon_code = ? AND is_active = 1
         AND (valid_from IS NULL OR valid_from <= NOW())
         AND (valid_until IS NULL OR valid_until >= NOW())
         AND (usage_limit IS NULL OR times_used < usage_limit)`,
      [cleanCode],
    );
    if (!coupons.length) return res.status(404).json({ success: false, message: "Invalid or expired coupon code." });

    const userId = getUserId(req.user);
    const [cartTotals] = await db.query(
      `SELECT COALESCE(SUM(ci.quantity * p.price), 0) AS cart_total
       FROM carts c JOIN cart_items ci ON ci.cart_id = c.cart_id
       JOIN products p ON p.product_id = ci.product_id
       WHERE c.buyer_user_id = ? AND p.deleted_at IS NULL`,
      [userId],
    );
    const subtotal = Number(cartTotals[0]?.cart_total) || 0;
    const coupon = coupons[0];
    if (subtotal < Number(coupon.min_purchase_amount)) {
      return res.status(400).json({
        success: false,
        message: `This coupon requires a minimum cart total of ${coupon.min_purchase_amount} BDT.`,
      });
    }
    const calculatedDiscount = calculateDiscount(coupon, subtotal);
    return res.status(200).json({
      success: true,
      message: `Coupon applied: ${coupon.coupon_code}`,
      coupon: {
        code: coupon.coupon_code,
        discount_type: coupon.discount_type,
        discount_value: Number(coupon.discount_value),
        calculated_discount: calculatedDiscount,
        cart_total: subtotal,
      },
    });
  } catch (error) {
    console.error("Validate Coupon Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not validate coupon." });
  }
};

const getActiveCoupons = async (req, res) => {
  try {
    const [coupons] = await db.query(
      `SELECT coupon_id, coupon_code, discount_type, discount_value, min_purchase_amount, max_discount_amount, valid_until
       FROM coupons
       WHERE is_active = 1
         AND (valid_from IS NULL OR valid_from <= NOW())
         AND (valid_until IS NULL OR valid_until >= NOW())
         AND (usage_limit IS NULL OR times_used < usage_limit)
       ORDER BY created_at DESC`,
    );
    return res.status(200).json({ success: true, data: coupons });
  } catch (error) {
    console.error("Get Active Coupons Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not fetch coupons." });
  }
};

const createCoupon = async (req, res) => {
  const body = req.body || {};
  const cleanCode = typeof body.coupon_code === "string" ? body.coupon_code.trim().toUpperCase() : "";
  const discountType = body.discount_type || "percentage";
  const discountValue = parseAmount(body.discount_value, { maximum: discountType === "percentage" ? 100 : 1000000 });
  const minPurchase = parseAmount(body.min_purchase_amount ?? 0, { allowZero: true });
  const maxDiscount = body.max_discount_amount == null || body.max_discount_amount === ""
    ? null
    : parseAmount(body.max_discount_amount);
  const rawUsageLimit = body.usage_limit == null || body.usage_limit === "" ? null : body.usage_limit;
  const usageLimit = rawUsageLimit == null ? null : Number(rawUsageLimit);
  const rawValidUntil = body.valid_until == null || body.valid_until === "" ? null : body.valid_until;
  const validUntil = rawValidUntil == null ? null : new Date(rawValidUntil);

  if (!couponCodePattern.test(cleanCode)) {
    return res.status(400).json({ success: false, message: "Coupon code must be 3–50 letters, digits, dashes, or underscores." });
  }
  if (!new Set(["percentage", "fixed_amount"]).has(discountType) || discountValue === null) {
    return res.status(400).json({ success: false, message: "Provide a supported discount type and a positive value." });
  }
  if (minPurchase === null || (body.max_discount_amount != null && body.max_discount_amount !== "" && maxDiscount === null)) {
    return res.status(400).json({ success: false, message: "Minimum purchase and maximum discount must be valid amounts." });
  }
  if (discountType === "percentage" && discountValue > 100) {
    return res.status(400).json({ success: false, message: "Percentage discount cannot exceed 100%." });
  }
  if (usageLimit !== null && (!Number.isSafeInteger(usageLimit) || usageLimit < 1 || usageLimit > 1000000)) {
    return res.status(400).json({ success: false, message: "Usage limit must be a positive whole number." });
  }
  if (validUntil && (!Number.isFinite(validUntil.getTime()) || validUntil.getTime() <= Date.now())) {
    return res.status(400).json({ success: false, message: "Expiry date must be a valid future date." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query("SELECT coupon_id FROM coupons WHERE coupon_code = ? FOR UPDATE", [cleanCode]);
    if (existing.length) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "Coupon code already exists." });
    }
    const [result] = await connection.query(
      `INSERT INTO coupons (coupon_code, discount_type, discount_value, min_purchase_amount,
         max_discount_amount, valid_until, usage_limit, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [cleanCode, discountType, discountValue, minPurchase, maxDiscount, validUntil, usageLimit],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: "coupon.created",
      entityType: "coupon",
      entityId: result.insertId,
      details: { coupon_code: cleanCode, discount_type: discountType, discount_value: discountValue },
    });
    await connection.commit();
    return res.status(201).json({ success: true, message: "Promotion coupon created successfully!", coupon_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "Coupon code already exists." });
    console.error("Create Coupon Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to create coupon." });
  } finally {
    connection.release();
  }
};

const getAllCoupons = async (req, res) => {
  try {
    const [coupons] = await db.query("SELECT * FROM coupons ORDER BY created_at DESC");
    return res.status(200).json({ success: true, data: coupons });
  } catch (error) {
    console.error("Get All Coupons Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load coupons." });
  }
};

module.exports = { validateCoupon, getActiveCoupons, createCoupon, getAllCoupons };
