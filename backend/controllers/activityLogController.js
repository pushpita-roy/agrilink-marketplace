const db = require("../config/db");

async function getActivityLogs(req, res) {
  try {
    const requestedLimit = Number(req.query.limit) || 100;
    const limit = Math.min(200, Math.max(1, Math.trunc(requestedLimit)));
    const beforeId = req.query.before_id == null ? null : Number(req.query.before_id);
    if (beforeId !== null && (!Number.isInteger(beforeId) || beforeId <= 0)) {
      return res.status(400).json({ success: false, message: "before_id must be a positive integer." });
    }
    const params = [];
    let where = "";
    if (beforeId !== null) {
      where = "WHERE al.activity_id < ?";
      params.push(beforeId);
    }
    params.push(limit);
    const [rows] = await db.query(
      `SELECT al.activity_id, al.actor_user_id, u.full_name AS actor_name, u.role AS actor_role,
              al.action, al.entity_type, al.entity_id, al.details, al.created_at
       FROM activity_logs al LEFT JOIN users u ON u.user_id = al.actor_user_id
       ${where} ORDER BY al.activity_id DESC LIMIT ?`,
      params,
    );
    return res.status(200).json({ success: true, data: rows, next_before_id: rows.length === limit ? rows[rows.length - 1].activity_id : null });
  } catch (error) {
    console.error("Get Activity Logs Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load activity logs." });
  }
}

module.exports = { getActivityLogs };
