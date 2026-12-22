const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.use(authMiddleware);

router.post("/record", requireRole("buyer"), paymentController.recordPayment);
router.post("/:orderId/confirm", requireRole("gardener"), paymentController.confirmPayment);
router.get("/report", requireRole("admin"), paymentController.getFinancialReport);
router.post("/refund", requireRole("admin"), paymentController.processRefund);

module.exports = router;

