const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");
const wishlistController = require("../controllers/wishlistController");

const router = express.Router();
router.use(authMiddleware, requireRole("buyer"));
router.get("/", wishlistController.listWishlist);
router.post("/", wishlistController.addWishlistItem);
router.delete("/:productId", wishlistController.removeWishlistItem);

module.exports = router;
