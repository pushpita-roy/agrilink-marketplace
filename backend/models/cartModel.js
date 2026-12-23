const db = require("../config/db");

const CartModel = {
  getCartByBuyerId: async (buyerUserId) => {
    const [rows] = await db.query(
      "SELECT cart_id FROM carts WHERE buyer_user_id = ?",
      [buyerUserId],
    );
    return rows[0];
  },

  addItem: async (cartId, productId, quantity, unitPrice = null) => {
    const [result] = await db.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity, unit_price)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + ?, unit_price = COALESCE(?, unit_price)`,
      [cartId, productId, quantity, unitPrice, quantity, unitPrice],
    );
    return result;
  },

  getCartItems: async (cartId) => {
    const [rows] = await db.query(
      `SELECT ci.cart_item_id, ci.quantity, ci.unit_price, p.product_id, p.product_name,
              COALESCE(ci.unit_price, p.price) AS price,
              p.quantity_available, p.gardener_user_id, u.full_name AS gardener_name
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.product_id
       JOIN users u ON p.gardener_user_id = u.user_id
       WHERE ci.cart_id = ?`,
      [cartId],
    );
    return rows;
  },

  clearCart: async (cartId, connection = db) => {
    await connection.query("DELETE FROM cart_items WHERE cart_id = ?", [
      cartId,
    ]);
  },
};

module.exports = CartModel;
