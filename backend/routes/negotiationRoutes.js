const express = require("express");
const router = express.Router();
const negotiationController = require("../controllers/negotiationController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// All negotiation routes require authenticated user
router.use(authMiddleware);

// Buyer & Gardener lists
router.get("/buyer", requireRole("buyer"), negotiationController.getBuyerNegotiations);
router.get("/gardener", requireRole("gardener"), negotiationController.getGardenerNegotiations);
router.get("/admin", requireRole("admin"), negotiationController.getAdminNegotiations);

// Negotiation detail with message history
router.get("/:negotiationId", negotiationController.getNegotiationDetails);

// Actions
router.post("/create", requireRole("buyer"), negotiationController.createOffer);
router.post("/:negotiationId/respond", requireRole("buyer", "gardener"), negotiationController.respondToOffer);
router.post("/:negotiationId/convert-order", requireRole("buyer"), negotiationController.convertToOrder);

module.exports = router;

