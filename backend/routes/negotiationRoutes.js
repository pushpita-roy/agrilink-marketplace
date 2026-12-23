const express = require("express");
const router = express.Router();
const negotiationController = require("../controllers/negotiationController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware);

router.get("/buyer", requireRole("buyer"), negotiationController.getBuyerNegotiations);
router.get("/gardener", requireRole("gardener"), negotiationController.getGardenerNegotiations);
router.get("/admin", requireRole("admin"), negotiationController.getAdminNegotiations);

router.get("/:negotiationId", negotiationController.getNegotiationDetails);

router.post("/create", requireRole("buyer"), negotiationController.createOffer);
router.post("/:negotiationId/respond", requireRole("buyer", "gardener"), negotiationController.respondToOffer);
router.post("/:negotiationId/convert-order", requireRole("buyer"), negotiationController.convertToOrder);

module.exports = router;

