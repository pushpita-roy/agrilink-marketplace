const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");
const controller = require("../controllers/reverseAuctionController");

router.use(authMiddleware);
router.get("/buyer", requireRole("buyer"), controller.listAuctions);
router.get("/gardener", requireRole("gardener"), controller.listAuctions);
router.post("/", requireRole("buyer"), controller.createAuction);
router.post("/:auctionId/bids", requireRole("gardener"), controller.placeBid);
router.post("/:auctionId/choose", requireRole("buyer"), controller.chooseWinner);
router.post("/:auctionId/cancel", requireRole("buyer"), controller.cancelAuction);
router.get("/:auctionId", controller.getAuction);

module.exports = router;
