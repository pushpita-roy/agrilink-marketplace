const express = require("express");
const router = express.Router();
const deliveryController = require("../controllers/deliveryController");
const authMiddleware = require("../middleware/authMiddleware");

router.use(authMiddleware);

// Rider actions
router.post("/register", deliveryController.registerDeliveryPartner);
router.post("/availability", deliveryController.toggleAvailability);
router.get("/my-deliveries", deliveryController.getPartnerDeliveries);
router.put("/:delivery_id/status", deliveryController.updateDeliveryStatus);

// Admin actions
router.get("/partners", deliveryController.getDeliveryPartners);
router.post("/assign", deliveryController.assignDeliveryPartner);
router.get("/all", deliveryController.getAllDeliveries);

module.exports = router;

