const express = require("express");
const router = express.Router();
const verificationController = require("../controllers/verificationController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// Public
router.get("/gardener/:gardener_id/badges", verificationController.getGardenerBadges);

// Protected
router.use(authMiddleware);
router.post("/submit", requireRole("gardener"), verificationController.submitVerification);
router.get("/my", requireRole("gardener"), verificationController.getMyVerifications);

// Admin
router.get("/admin/all", requireRole("admin"), verificationController.getAdminVerifications);
router.put("/:verification_id/review", requireRole("admin"), verificationController.reviewVerification);

module.exports = router;

