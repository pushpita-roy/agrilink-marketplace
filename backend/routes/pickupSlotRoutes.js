const express = require("express");
const router = express.Router();
const pickupSlotController = require("../controllers/pickupSlotController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.get("/gardener/:gardenerId/available", authMiddleware, requireRole("buyer"), pickupSlotController.listAvailableSlots);
router.get("/mine", authMiddleware, requireRole("gardener"), pickupSlotController.listMySlots);
router.post("/", authMiddleware, requireRole("gardener"), pickupSlotController.createSlot);
router.post("/:slotId/reserve", authMiddleware, requireRole("buyer"), pickupSlotController.reserveSlot);
router.post("/:slotId/close", authMiddleware, requireRole("gardener"), pickupSlotController.closeSlot);

module.exports = router;
