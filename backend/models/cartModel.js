const db = require("../config/db");

const CartModel = {
  getCartByBuyerId: async (buyerUserId) => {
    const [rows] = await db.query(
      "SELECT cart_id FROM carts WHERE buyer_user_id = ?",
      [buyerUserId],
    );
    return rows[0];
  },

  addItem: async (cartId, productId, quantity) => {
    const [result] = await db.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity) 
       VALUES (?, ?, ?) 
       ON DUPLICATE KEY UPDATE quantity = quantity + ?`,
      [cartId, productId, quantity, quantity],
    );
    return result;
  },

  getCartItems: async (cartId) => {
    const [rows] = await db.query(
      `SELECT ci.cart_item_id, ci.quantity, p.product_id, p.product_name, p.price, 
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
