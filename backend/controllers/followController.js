const db = require("../config/db");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);

async function listFollows(req, res) {
  try {
    const [gardeners] = await db.query(
      "SELECT u.user_id AS gardener_user_id, u.full_name, gp.general_area, gp.profile_image, f.created_at FROM gardener_follows f JOIN users u ON u.user_id = f.gardener_user_id LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id WHERE f.buyer_user_id = ? AND u.role = 'gardener' ORDER BY f.created_at DESC",
      [getUserId(req.user)],
    );
    return res.status(200).json({ success: true, data: gardeners });
  } catch (error) {
    console.error("List Follows Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load followed gardeners." });
  }
}

async function followGardener(req, res) {
  try {
    const gardenerId = Number(req.params.gardenerId);
    const buyerId = getUserId(req.user);
    if (!Number.isInteger(gardenerId) || gardenerId <= 0) {
      return res.status(400).json({ success: false, message: "A valid gardener ID is required." });
    }
    if (gardenerId === buyerId) {
      return res.status(400).json({ success: false, message: "You cannot follow your own account." });
    }

    const [gardeners] = await db.query(
      "SELECT user_id FROM users WHERE user_id = ? AND role = 'gardener' AND account_status = 'active'",
      [gardenerId],
    );
    if (!gardeners.length) {
      return res.status(404).json({ success: false, message: "Gardener not found." });
    }

    await db.query(
      "INSERT IGNORE INTO gardener_follows (buyer_user_id, gardener_user_id) VALUES (?, ?)",
      [buyerId, gardenerId],
    );
    return res.status(200).json({ success: true, message: "Gardener followed.", data: { gardener_user_id: gardenerId } });
  } catch (error) {
    console.error("Follow Gardener Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not follow gardener." });
  }
}

async function unfollowGardener(req, res) {
  try {
    const gardenerId = Number(req.params.gardenerId);
    if (!Number.isInteger(gardenerId) || gardenerId <= 0) {
      return res.status(400).json({ success: false, message: "A valid gardener ID is required." });
    }
    const [result] = await db.query(
      "DELETE FROM gardener_follows WHERE buyer_user_id = ? AND gardener_user_id = ?",
      [getUserId(req.user), gardenerId],
    );
    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: "Followed gardener not found." });
    }
    return res.status(200).json({ success: true, message: "Gardener unfollowed." });
  } catch (error) {
    console.error("Unfollow Gardener Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not unfollow gardener." });
  }
}

module.exports = { listFollows, followGardener, unfollowGardener };
