const express = require("express");
const router = express.Router();
const inventoryController = require("../controllers/inventoryController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware);
router.get("/admin/all", requireRole("admin"), inventoryController.getAdminInventory);
router.use(requireRole("gardener"));

router.get("/gardener", inventoryController.getGardenerInventory);
router.post("/adjust", inventoryController.adjustStock);
router.post("/:productId/toggle-status", inventoryController.toggleListingStatus);
router.get("/:productId/logs", inventoryController.getInventoryLogs);

module.exports = router;

