const express = require("express");
const router = express.Router();
const reviewController = require("../controllers/reviewController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// রিভিউ পোস্ট করা (Protected)
router.post("/add", authMiddleware, reviewController.addReview);

router.get("/admin/all", authMiddleware, requireRole("admin"), reviewController.getAdminReviews);
router.put("/admin/:reviewId/moderate", authMiddleware, requireRole("admin"), reviewController.moderateReview);
router.get("/mine", authMiddleware, requireRole("gardener"), reviewController.getMyReviews);
router.get("/eligible-buyers", authMiddleware, requireRole("gardener"), reviewController.getEligibleBuyerOrders);
router.put("/:reviewId/reply", authMiddleware, requireRole("gardener"), reviewController.replyToReview);
router.get("/eligible/:gardenerId", authMiddleware, requireRole("buyer"), reviewController.getEligibleOrders);

// গার্ডেনারের রিভিউ দেখা (Public)
router.get("/gardener/:gardenerId", reviewController.getGardenerReviews);

module.exports = router;
