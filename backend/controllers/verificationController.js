const db = require("../config/db");
const { emitToUser } = require("../services/socketService");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;

// 1. Submit Verification Request
const submitVerification = async (req, res) => {
  const userId = getUserId(req.user);
  const { verification_type, document_path, notes } = req.body || {};
  const validTypes = ["phone", "nid", "rooftop_visit", "trade_license"];
  if (!validTypes.includes(verification_type)) {
    return res.status(400).json({ success: false, message: "Invalid verification type." });
  }
  if (document_path != null && (typeof document_path !== "string" || document_path.length > 500 || /[\r\n\0]/.test(document_path))) {
    return res.status(400).json({ success: false, message: "Document reference must be at most 500 valid characters." });
  }
  if (notes != null && (typeof notes !== "string" || notes.length > 5000)) {
    return res.status(400).json({ success: false, message: "Verification notes must be at most 5000 characters." });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query(
      "SELECT verification_id FROM user_verifications WHERE user_id = ? AND verification_type = ? FOR UPDATE",
      [userId, verification_type],
    );
    let verificationId = existing[0]?.verification_id || null;
    if (existing.length > 0) {
      await connection.query(
        `UPDATE user_verifications
         SET status = 'pending', document_path = COALESCE(?, document_path), notes = ?,
             reviewed_by_admin_id = NULL, reviewed_at = NULL, created_at = NOW()
         WHERE user_id = ? AND verification_type = ?`,
        [document_path || null, notes || null, userId, verification_type],
      );
    } else {
      const [inserted] = await connection.query(
        `INSERT INTO user_verifications (user_id, verification_type, status, document_path, notes)
         VALUES (?, ?, 'pending', ?, ?)`,
        [userId, verification_type, document_path || null, notes || null],
      );
      verificationId = inserted.insertId;
    }
    await writeActivityLog(connection, {
      actorUserId: userId,
      action: "verification.submitted",
      entityType: "verification",
      entityId: verificationId,
      details: { verification_type },
    });
    await connection.commit();
    return res.status(200).json({
      success: true,
      message: `${verification_type.replace('_', ' ').toUpperCase()} verification request submitted for review!`,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Submit Verification Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit verification." });
  } finally {
    connection.release();
  }
};

// 2. Get current user's verifications
const getMyVerifications = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const [rows] = await db.query(
      "SELECT * FROM user_verifications WHERE user_id = ?",
      [userId]
    );
    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 3. Get public gardener verification badges
const getGardenerBadges = async (req, res) => {
  try {
    const { gardener_id } = req.params;
    const [rows] = await db.query(
      "SELECT verification_type, status, reviewed_at AS verified_at FROM user_verifications WHERE user_id = ? AND status = 'verified'",
      [gardener_id]
    );
    return res.status(200).json({
      success: true,
      badges: rows.map(r => r.verification_type),
      details: rows,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 4. Admin: View all pending verifications
const getAdminVerifications = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const [rows] = await db.query(
      `SELECT uv.*, u.full_name, u.email, u.role, u.phone_number
       FROM user_verifications uv
       JOIN users u ON uv.user_id = u.user_id
       ORDER BY uv.created_at DESC`
    );

    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// 5. Admin: Review and verify/reject
const reviewVerification = async (req, res) => {
  const verificationId = Number(req.params.verification_id);
  const { status, notes } = req.body || {};
  if (!Number.isSafeInteger(verificationId) || verificationId < 1) {
    return res.status(400).json({ success: false, message: "A valid verification ID is required." });
  }
  if (!["verified", "rejected"].includes(status)) {
    return res.status(400).json({ success: false, message: "Status must be 'verified' or 'rejected'." });
  }
  if (notes != null && (typeof notes !== "string" || notes.length > 5000)) {
    return res.status(400).json({ success: false, message: "Review notes must be at most 5000 characters." });
  }
  const connection = await db.getConnection();
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    await connection.beginTransaction();
    const [check] = await connection.query("SELECT * FROM user_verifications WHERE verification_id = ? FOR UPDATE", [verificationId]);
    if (check.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Verification not found." });
    }

    const item = check[0];

    await connection.query(
      `UPDATE user_verifications 
       SET status = ?, notes = COALESCE(?, notes), reviewed_by_admin_id = ?, reviewed_at = NOW()
       WHERE verification_id = ?`,
      [status, notes || null, getUserId(req.user), verificationId],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: "verification.reviewed",
      entityType: "verification",
      entityId: verificationId,
      details: { user_id: item.user_id, verification_type: item.verification_type, old_status: item.status, status },
    });
    await connection.commit();

    emitToUser(item.user_id, "verification:updated", {
      verification_type: item.verification_type,
      status,
    });

    return res.status(200).json({
      success: true,
      message: `Verification marked as ${status}.`,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Review Verification Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to update verification." });
  } finally {
    connection.release();
  }
};

module.exports = {
  submitVerification,
  getMyVerifications,
  getGardenerBadges,
  getAdminVerifications,
  reviewVerification,
};

