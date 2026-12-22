const express = require("express");
const router = express.Router();
const platformSettingsController = require("../controllers/platformSettingsController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware, requireRole("admin"));
router.get("/", platformSettingsController.getPlatformSettings);
router.put("/", platformSettingsController.updatePlatformSettings);

module.exports = router;
