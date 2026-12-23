const express = require("express");
const router = express.Router();
const reviewController = require("../controllers/reviewController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

router.post("/add", authMiddleware, reviewController.addReview);

router.get("/admin/all", authMiddleware, requireRole("admin"), reviewController.getAdminReviews);
router.put("/admin/:reviewId/moderate", authMiddleware, requireRole("admin"), reviewController.moderateReview);
router.get("/mine", authMiddleware, requireRole("gardener"), reviewController.getMyReviews);
router.get("/eligible-buyers", authMiddleware, requireRole("gardener"), reviewController.getEligibleBuyerOrders);
router.put("/:reviewId/reply", authMiddleware, requireRole("gardener"), reviewController.replyToReview);
router.get("/eligible/:gardenerId", authMiddleware, requireRole("buyer"), reviewController.getEligibleOrders);

router.get("/gardener/:gardenerId", reviewController.getGardenerReviews);

module.exports = router;
