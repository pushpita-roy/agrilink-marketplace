const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;
const reportStatuses = new Set(["pending", "reviewed", "resolved", "dismissed"]);

const createReport = async (req, res) => {
  const { product_id, reported_user_id, reason, description } = req.body || {};
  const reporterId = getUserId(req.user);
  const productId = product_id == null || product_id === "" ? null : Number(product_id);
  const reportedUserId = reported_user_id == null || reported_user_id === "" ? null : Number(reported_user_id);
  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  const cleanDescription = typeof description === "string" ? description.trim() : "";

  if (!cleanReason || cleanReason.length > 100) {
    return res.status(400).json({ success: false, message: "Reason is required and must be at most 100 characters." });
  }
  if (!cleanDescription && !productId && !reportedUserId) {
    return res.status(400).json({ success: false, message: "Choose a product or user to report." });
  }
  if (cleanDescription.length > 5000) {
    return res.status(400).json({ success: false, message: "Report details must be at most 5000 characters." });
  }
  if ((productId !== null && (!Number.isSafeInteger(productId) || productId < 1)) ||
      (reportedUserId !== null && (!Number.isSafeInteger(reportedUserId) || reportedUserId < 1))) {
    return res.status(400).json({ success: false, message: "Report target IDs must be positive integers." });
  }
  if (!productId && !reportedUserId) {
    return res.status(400).json({ success: false, message: "Choose a product or user to report." });
  }
  if (reportedUserId === Number(reporterId)) {
    return res.status(400).json({ success: false, message: "You cannot report your own account." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (productId) {
      const [products] = await connection.query(
        "SELECT product_id FROM products WHERE product_id = ? AND deleted_at IS NULL",
        [productId],
      );
      if (!products.length) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: "Reported product was not found." });
      }
    }
    if (reportedUserId) {
      const [users] = await connection.query("SELECT user_id FROM users WHERE user_id = ?", [reportedUserId]);
      if (!users.length) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: "Reported user was not found." });
      }
    }
    const [result] = await connection.query(
      `INSERT INTO reports (reporter_user_id, product_id, reported_user_id, reason, description, report_status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [reporterId, productId, reportedUserId, cleanReason, cleanDescription || null],
    );
    await writeActivityLog(connection, {
      actorUserId: reporterId,
      action: "report.created",
      entityType: "report",
      entityId: result.insertId,
      details: { product_id: productId, reported_user_id: reportedUserId },
    });
    await connection.commit();
    return res.status(201).json({ success: true, message: "Report submitted to admin moderation.", report_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    console.error("Create Report Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit report." });
  } finally {
    connection.release();
  }
};

const getReports = async (req, res) => {
  try {
    const [reports] = await db.query(
      `SELECT r.report_id, r.reporter_user_id, r.product_id, r.reported_user_id,
              r.reason, r.description, r.report_status, r.reviewed_by_admin_id,
              r.created_at, r.reviewed_at,
              u.full_name AS reporter_name, p.product_name,
              ru.full_name AS reported_user_name
       FROM reports r
       LEFT JOIN users u ON r.reporter_user_id = u.user_id
       LEFT JOIN products p ON r.product_id = p.product_id
       LEFT JOIN users ru ON r.reported_user_id = ru.user_id
       ORDER BY r.created_at DESC LIMIT 500`,
    );
    return res.status(200).json({ success: true, data: reports });
  } catch (error) {
    console.error("Get Reports Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load reports." });
  }
};

const updateReportStatus = async (req, res) => {
  const adminId = getUserId(req.user);
  const reportId = Number(req.params.id);
  const { status } = req.body || {};
  if (!Number.isSafeInteger(reportId) || reportId < 1) {
    return res.status(400).json({ success: false, message: "A valid report ID is required." });
  }
  if (!reportStatuses.has(status)) {
    return res.status(400).json({ success: false, message: "Invalid report status." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reports] = await connection.query(
      "SELECT report_status FROM reports WHERE report_id = ? FOR UPDATE",
      [reportId],
    );
    if (!reports.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Report was not found." });
    }
    await connection.query(
      `UPDATE reports SET report_status = ?, reviewed_by_admin_id = ?, reviewed_at = NOW()
       WHERE report_id = ?`,
      [status, adminId, reportId],
    );
    await writeActivityLog(connection, {
      actorUserId: adminId,
      action: "report.status_changed",
      entityType: "report",
      entityId: reportId,
      details: { old_status: reports[0].report_status, new_status: status },
    });
    await connection.commit();
    return res.status(200).json({ success: true, message: `Report status updated to ${status}.` });
  } catch (error) {
    await connection.rollback();
    console.error("Update Report Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not update report." });
  } finally {
    connection.release();
  }
};

module.exports = { createReport, getReports, updateReportStatus };
