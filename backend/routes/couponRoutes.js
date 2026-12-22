const express = require("express");
const router = express.Router();
const couponController = require("../controllers/couponController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// Public endpoints
router.post("/validate", authMiddleware, requireRole("buyer"), couponController.validateCoupon);
router.get("/active", couponController.getActiveCoupons);

// Admin endpoints
router.post("/create", authMiddleware, requireRole("admin"), couponController.createCoupon);
router.get("/all", authMiddleware, requireRole("admin"), couponController.getAllCoupons);

module.exports = router;

