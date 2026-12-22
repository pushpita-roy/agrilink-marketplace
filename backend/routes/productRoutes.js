const express = require("express");
const router = express.Router();
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  updateProductStatus,
  updateProductStock,
  deleteProduct,
  getAdminProducts,
} = require("../controllers/productController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

// Public listing routes
router.get("/", getProducts);
router.get("/admin/all", authMiddleware, requireRole("admin"), getAdminProducts);
router.get("/:id", getProductById);

// Protected gardener & admin routes
router.post("/", authMiddleware, requireRole("gardener"), createProduct);
router.put("/:id", authMiddleware, requireRole("gardener", "admin"), updateProduct);
router.patch("/:id/status", authMiddleware, requireRole("gardener", "admin"), updateProductStatus);
router.patch("/:id/stock", authMiddleware, requireRole("gardener", "admin"), updateProductStock);
router.delete("/:id", authMiddleware, requireRole("gardener", "admin"), deleteProduct);

module.exports = router;
