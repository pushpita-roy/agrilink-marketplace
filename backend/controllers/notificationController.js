const db = require("../config/db");

const getUserId = (user) => user.userId || user.user_id || user.id;

// 1. Get notifications for logged in user
const getNotifications = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const [rows] = await db.query(
      `SELECT notification_id, user_id, title, message, notification_type, related_order_id,
              related_product_id, related_negotiation_id, related_auction_id, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );

    const unreadCount = rows.filter((n) => !n.is_read).length;

    return res.status(200).json({
      success: true,
      data: rows,
      unreadCount,
    });
  } catch (error) {
    console.error("Get Notifications Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch notifications." });
  }
};

// 2. Mark single notification as read
const markAsRead = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { id } = req.params;

    await db.query(
      `UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ?`,
      [id, userId]
    );

    return res.status(200).json({ success: true, message: "Marked as read." });
  } catch (error) {
    console.error("Mark Read Error:", error);
    return res.status(500).json({ success: false, message: "Could not update notification." });
  }
};

// 3. Mark all notifications as read
const markAllAsRead = async (req, res) => {
  try {
    const userId = getUserId(req.user);

    await db.query(
      `UPDATE notifications SET is_read = 1 WHERE user_id = ?`,
      [userId]
    );

    return res.status(200).json({ success: true, message: "All notifications marked as read." });
  } catch (error) {
    console.error("Mark All Read Error:", error);
    return res.status(500).json({ success: false, message: "Could not mark all as read." });
  }
};

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
};

