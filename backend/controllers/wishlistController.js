const db = require("../config/db");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);

async function listWishlist(req, res) {
  try {
    const [items] = await db.query(
      "SELECT w.product_id AS wishlist_id, w.product_id, w.created_at, p.product_name, p.price, p.unit, p.availability, p.quantity_available, p.gardener_user_id, u.full_name AS gardener_name, pi.image_path AS image_url FROM wishlists w JOIN products p ON p.product_id = w.product_id JOIN users u ON u.user_id = p.gardener_user_id LEFT JOIN (SELECT product_id, MIN(image_path) AS image_path FROM product_images GROUP BY product_id) pi ON pi.product_id = p.product_id WHERE w.buyer_user_id = ? AND p.deleted_at IS NULL ORDER BY w.created_at DESC",
      [getUserId(req.user)],
    );
    return res.status(200).json({ success: true, data: items });
  } catch (error) {
    console.error("List Wishlist Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load wishlist." });
  }
}

async function addWishlistItem(req, res) {
  try {
    const productId = Number(req.body.product_id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ success: false, message: "A valid product ID is required." });
    }

    const [products] = await db.query(
      "SELECT product_id FROM products WHERE product_id = ? AND deleted_at IS NULL",
      [productId],
    );
    if (!products.length) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    const [result] = await db.query(
      "INSERT IGNORE INTO wishlists (buyer_user_id, product_id) VALUES (?, ?)",
      [getUserId(req.user), productId],
    );
    return res.status(result.affectedRows ? 201 : 200).json({
      success: true,
      message: result.affectedRows ? "Product saved to wishlist." : "Product is already saved.",
      data: { product_id: productId },
    });
  } catch (error) {
    console.error("Add Wishlist Item Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not save product." });
  }
}

async function removeWishlistItem(req, res) {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ success: false, message: "A valid product ID is required." });
    }

    const [result] = await db.query(
      "DELETE FROM wishlists WHERE buyer_user_id = ? AND product_id = ?",
      [getUserId(req.user), productId],
    );
    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: "Saved product not found." });
    }
    return res.status(200).json({ success: true, message: "Product removed from wishlist." });
  } catch (error) {
    console.error("Remove Wishlist Item Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not remove product." });
  }
}

module.exports = { listWishlist, addWishlistItem, removeWishlistItem };
