const express = require("express");
const router = express.Router();
const activityLogController = require("../controllers/activityLogController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.get("/", authMiddleware, requireRole("admin"), activityLogController.getActivityLogs);

module.exports = router;
