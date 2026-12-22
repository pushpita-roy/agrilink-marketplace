const express = require("express");
const router = express.Router();
const {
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
} = require("../controllers/userController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// Gardener Profile
router.get("/gardener-profile", authMiddleware, requireRole("gardener"), getGardenerProfile);
router.put("/gardener-profile", authMiddleware, requireRole("gardener"), updateGardenerProfile);

// Buyer Profile & Preferences
router.get("/buyer-profile", authMiddleware, requireRole("buyer"), getBuyerProfile);
router.put("/buyer-profile", authMiddleware, requireRole("buyer"), updateBuyerProfile);

// Admin account profile (marketplace settings have their own route)
router.get("/admin-profile", authMiddleware, requireRole("admin"), getAdminProfile);
router.put("/admin-profile", authMiddleware, requireRole("admin"), updateAdminProfile);

// Public Gardener Profile (open to all)
router.get("/gardeners/:id", getPublicGardenerProfile);

// Password Change
router.put("/change-password", authMiddleware, changePassword);

// Admin Routes
router.get("/admin/stats", authMiddleware, requireRole("admin"), getAdminStats);
router.get("/admin/all", authMiddleware, requireRole("admin"), getAllUsers);
router.put("/admin/:id/status", authMiddleware, requireRole("admin"), updateUserStatus);

module.exports = router;
