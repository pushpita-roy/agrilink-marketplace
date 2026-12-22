const express = require("express");
const router = express.Router();
const disputeController = require("../controllers/disputeController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware);

router.post("/raise", requireRole("buyer", "gardener"), disputeController.raiseDispute);
router.get("/all", requireRole("admin"), disputeController.getDisputes);
router.put("/:dispute_id/resolve", requireRole("admin"), disputeController.resolveDispute);

module.exports = router;

