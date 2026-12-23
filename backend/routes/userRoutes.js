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

router.get("/gardener-profile", authMiddleware, requireRole("gardener"), getGardenerProfile);
router.put("/gardener-profile", authMiddleware, requireRole("gardener"), updateGardenerProfile);

router.get("/buyer-profile", authMiddleware, requireRole("buyer"), getBuyerProfile);
router.put("/buyer-profile", authMiddleware, requireRole("buyer"), updateBuyerProfile);

router.get("/admin-profile", authMiddleware, requireRole("admin"), getAdminProfile);
router.put("/admin-profile", authMiddleware, requireRole("admin"), updateAdminProfile);

router.get("/gardeners/:id", getPublicGardenerProfile);

router.put("/change-password", authMiddleware, changePassword);

router.get("/admin/stats", authMiddleware, requireRole("admin"), getAdminStats);
router.get("/admin/all", authMiddleware, requireRole("admin"), getAllUsers);
router.put("/admin/:id/status", authMiddleware, requireRole("admin"), updateUserStatus);

module.exports = router;
