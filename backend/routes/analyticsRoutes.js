const express = require("express");
const router = express.Router();
const analyticsController = require("../controllers/analyticsController");
const gardenerAnalyticsController = require("../controllers/gardenerAnalyticsController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware);

router.get("/gardener-stats", requireRole("gardener"), gardenerAnalyticsController.getGardenerStats);

router.use(requireRole("admin"));

router.get("/metrics", analyticsController.getMetrics);
router.get("/charts", analyticsController.getChartsData);
router.get("/export/csv", analyticsController.exportCSV);

module.exports = router;

