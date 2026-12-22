const express = require("express");
const router = express.Router();
const reportController = require("../controllers/reportController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.post("/", authMiddleware, reportController.createReport);
router.get("/", authMiddleware, requireRole("admin"), reportController.getReports);
router.put("/:id/status", authMiddleware, requireRole("admin"), reportController.updateReportStatus);

module.exports = router;

