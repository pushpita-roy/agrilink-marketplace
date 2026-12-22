const db = require("../config/db");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);

async function getGardenerStats(req, res) {
  try {
    const gardenerId = getUserId(req.user);
    const sql = [
      "SELECT",
      "(SELECT COALESCE(SUM(gardener_earnings), 0) FROM orders",
      " WHERE gardener_user_id = ? AND order_status = 'completed') AS total_earnings,",
      "(SELECT COUNT(*) FROM orders WHERE gardener_user_id = ?) AS total_orders,",
      "(SELECT COUNT(*) FROM orders",
      " WHERE gardener_user_id = ? AND order_status = 'completed') AS completed_orders,",
      "(SELECT COUNT(*) FROM products",
      " WHERE gardener_user_id = ? AND deleted_at IS NULL AND availability = 'available'",
      " AND quantity_available > quantity_reserved) AS active_products",
    ].join(" ");
    const [rows] = await db.query(sql, [gardenerId, gardenerId, gardenerId, gardenerId]);

    return res.status(200).json({ success: true, data: rows[0] });
  } catch (error) {
    console.error("Get Gardener Stats Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load gardener analytics." });
  }
}

module.exports = { getGardenerStats };
