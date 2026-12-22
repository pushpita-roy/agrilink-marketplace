const express = require("express");
const router = express.Router();

const orderController = require("../controllers/orderController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// Cart routes
router.get("/cart", authMiddleware, requireRole("buyer"), orderController.getCart);
router.post("/cart/add", authMiddleware, requireRole("buyer"), orderController.addToCart);
router.put("/cart/:cartItemId", authMiddleware, requireRole("buyer"), orderController.updateCartItemQuantity);
router.delete("/cart/:cartItemId", authMiddleware, requireRole("buyer"), orderController.removeCartItem);
router.post("/checkout", authMiddleware, requireRole("buyer"), orderController.checkout);

// Order confirmation contains participant and pickup information.
router.get("/confirmation/:identifier", authMiddleware, orderController.getOrderConfirmation);

// Buyer & Gardener orders
router.get("/buyer", authMiddleware, requireRole("buyer"), orderController.getBuyerOrders);
router.get("/gardener", authMiddleware, requireRole("gardener"), orderController.getGardenerOrders);
router.get("/admin/all", authMiddleware, requireRole("admin"), orderController.getAdminOrders);

// Single order details & status history (used by modal/pages)
router.get("/:orderId/details", authMiddleware, orderController.getOrderDetails);

// Update status
router.put("/:orderId/status", authMiddleware, requireRole("buyer", "gardener", "admin"), orderController.updateOrderStatus);

module.exports = router;
