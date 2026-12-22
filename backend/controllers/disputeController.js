const db = require("../config/db");
const { emitToUser, emitToAdmin } = require("../services/socketService");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);
const finalStatuses = new Set(["resolved", "rejected", "closed"]);
const allowedResolutionStatuses = new Set(["under_review", "more_info_needed", ...finalStatuses]);

const raiseDispute = async (req, res) => {
  let connection;
  try {
    const userId = getUserId(req.user);
    const orderId = Number(req.body.order_id);
    const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
    const details = typeof req.body.details === "string" ? req.body.details.trim() : "";
    const evidenceImage = typeof req.body.evidence_image === "string" ? req.body.evidence_image.trim() : "";

    if (!Number.isInteger(orderId) || orderId <= 0 || reason.length < 2 || reason.length > 100 || !details || details.length > 5000 || evidenceImage.length > 500) {
      return res.status(400).json({ success: false, message: "Provide a valid order, reason, and details of 1 to 5000 characters." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.query(
      "SELECT order_id, order_number, buyer_user_id, gardener_user_id, order_status, payment_status FROM orders WHERE order_id = ? FOR UPDATE",
      [orderId],
    );
    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Order not found." });
    }
    const order = orders[0];
    if (![Number(order.buyer_user_id), Number(order.gardener_user_id)].includes(userId)) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Only an order participant can raise a dispute." });
    }
    if (order.order_status !== "completed" || order.payment_status !== "confirmed") {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "A dispute can be raised after a paid pickup is completed." });
    }

    const [existing] = await connection.query(
      "SELECT dispute_id FROM disputes WHERE order_id = ? AND status IN ('opened', 'under_review', 'more_info_needed') LIMIT 1 FOR UPDATE",
      [orderId],
    );
    if (existing.length) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "This order already has an open dispute." });
    }

    const [result] = await connection.query(
      "INSERT INTO disputes (order_id, raised_by_user_id, reason, details, evidence_image, status) VALUES (?, ?, ?, ?, ?, 'opened')",
      [orderId, userId, reason, details, evidenceImage || null],
    );
    await connection.query("UPDATE orders SET order_status = 'disputed' WHERE order_id = ?", [orderId]);
    await connection.query(
      "INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note) VALUES (?, ?, 'completed', 'disputed', ?)",
      [orderId, userId, "Dispute opened: " + reason],
    );
    await connection.query(
      "INSERT INTO notifications (user_id, title, message, notification_type, related_order_id) VALUES (?, 'Dispute opened', ?, 'dispute', ?)",
      [order.gardener_user_id, "A dispute was opened for order #" + order.order_number + ".", orderId],
    );
    await writeActivityLog(connection, {
      actorUserId: userId,
      action: "dispute.opened",
      entityType: "dispute",
      entityId: result.insertId,
      details: { order_id: orderId, reason },
    });
    await connection.commit();

    const payload = { dispute_id: result.insertId, order_id: orderId, order_number: order.order_number, reason };
    emitToUser(order.gardener_user_id, "dispute:opened", payload);
    emitToAdmin("admin:dispute_activity", payload);
    return res.status(201).json({ success: true, message: "Dispute opened for review.", dispute_id: result.insertId });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Raise Dispute Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not file dispute." });
  } finally {
    if (connection) connection.release();
  }
};

const getDisputes = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const isAdmin = req.user.role === "admin";
    const emailFields = isAdmin ? "b.email AS buyer_email, g.email AS gardener_email," : "NULL AS buyer_email, NULL AS gardener_email,";
    const where = isAdmin ? "" : "WHERE d.raised_by_user_id = ? OR o.gardener_user_id = ?";
    const params = isAdmin ? [] : [userId, userId];
    const [disputes] = await db.query(
      `SELECT d.*, o.order_number, o.total_amount, o.order_status, o.payment_status,
              (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.order_id = o.order_id AND pay.payment_status = 'confirmed') AS confirmed_payment_amount,
              b.full_name AS buyer_name, ${emailFields} g.full_name AS gardener_name,
              reporter.full_name AS reporter_name
       FROM disputes d JOIN orders o ON d.order_id = o.order_id
       JOIN users b ON o.buyer_user_id = b.user_id JOIN users g ON o.gardener_user_id = g.user_id
       JOIN users reporter ON d.raised_by_user_id = reporter.user_id
       ${where} ORDER BY d.created_at DESC LIMIT 500`,
      params,
    );
    return res.status(200).json({ success: true, count: disputes.length, data: disputes });
  } catch (error) {
    console.error("Get Disputes Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load disputes." });
  }
};

const resolveDispute = async (req, res) => {
  let connection;
  let inTransaction = false;
  try {
    const disputeId = Number(req.params.dispute_id);
    const status = String(req.body.status || "");
    const resolution = typeof req.body.resolution === "string" ? req.body.resolution.trim() : "";
    const refundAmount = req.body.refund_amount == null || req.body.refund_amount === "" ? 0 : Number(req.body.refund_amount);
    if (!Number.isInteger(disputeId) || disputeId <= 0 || !allowedResolutionStatuses.has(status) || resolution.length > 5000 || (refundAmount !== 0 && (!Number.isFinite(refundAmount) || refundAmount < 0))) {
      return res.status(400).json({ success: false, message: "Provide a valid dispute status, resolution note, and refund amount." });
    }
    if (refundAmount > 0 && status !== "resolved") {
      return res.status(400).json({ success: false, message: "A refund must resolve the dispute." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const [rows] = await connection.query(
      `SELECT d.*, o.order_number, o.total_amount, o.buyer_user_id, o.gardener_user_id,
              o.order_status, o.payment_status, o.payment_method
       FROM disputes d JOIN orders o ON o.order_id = d.order_id
       WHERE d.dispute_id = ? FOR UPDATE`,
      [disputeId],
    );
    if (!rows.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Dispute not found." });
    }
    const dispute = rows[0];
    if (finalStatuses.has(dispute.status)) {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "This dispute has already been resolved." });
    }

    if (refundAmount > 0) {
      if (dispute.order_status !== "disputed" || dispute.payment_status !== "confirmed") {
        await connection.rollback();
        inTransaction = false;
        return res.status(400).json({ success: false, message: "Only a paid disputed order can be refunded." });
      }
      const [paidRows] = await connection.query(
        "SELECT COALESCE(SUM(amount), 0) AS confirmed_amount FROM payments WHERE order_id = ? AND payment_status = 'confirmed'",
        [dispute.order_id],
      );
      const confirmedAmount = Number(paidRows[0]?.confirmed_amount || 0);
      if (confirmedAmount <= 0 || Math.round(refundAmount * 100) !== Math.round(confirmedAmount * 100)) {
        await connection.rollback();
        inTransaction = false;
        return res.status(400).json({ success: false, message: "Only a full refund of the confirmed payment is supported." });
      }
      const refundReference = "RFND-" + dispute.order_number + "-" + Date.now();
      const [paymentResult] = await connection.query(
        "INSERT INTO payments (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status, transaction_id, notes, confirmed_by_user_id, verified_at) VALUES (?, ?, ?, ?, ?, 'refunded', ?, ?, ?, NOW())",
        [dispute.order_id, dispute.buyer_user_id, dispute.gardener_user_id, confirmedAmount, dispute.payment_method, refundReference, resolution || "Dispute refund", getUserId(req.user)],
      );
      await connection.query(
        "INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note) VALUES (?, ?, 'confirmed', 'refunded', ?, ?)",
        [paymentResult.insertId, getUserId(req.user), refundReference, resolution || "Dispute refund"],
      );
      await connection.query("UPDATE orders SET order_status = 'refunded', payment_status = 'refunded' WHERE order_id = ?", [dispute.order_id]);
      await connection.query(
        "INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note) VALUES (?, ?, 'disputed', 'refunded', ?)",
        [dispute.order_id, getUserId(req.user), "Dispute resolved with a full refund."],
      );
    } else if (finalStatuses.has(status) && dispute.order_status === "disputed") {
      await connection.query("UPDATE orders SET order_status = 'completed' WHERE order_id = ?", [dispute.order_id]);
      await connection.query(
        "INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note) VALUES (?, ?, 'disputed', 'completed', ?)",
        [dispute.order_id, getUserId(req.user), "Dispute closed without refund."],
      );
    }

    await connection.query(
      "UPDATE disputes SET status = ?, admin_notes = ?, resolved_by_admin_id = ?, resolved_at = NOW() WHERE dispute_id = ?",
      [status, resolution || null, getUserId(req.user), disputeId],
    );
    if (finalStatuses.has(status)) {
      const message = refundAmount > 0
        ? "A full refund was issued for order #" + dispute.order_number + "."
        : "The dispute for order #" + dispute.order_number + " was resolved.";
      await connection.query(
        "INSERT INTO notifications (user_id, title, message, notification_type, related_order_id) VALUES (?, 'Dispute resolved', ?, 'dispute', ?), (?, 'Dispute resolved', ?, 'dispute', ?)",
        [dispute.buyer_user_id, message, dispute.order_id, dispute.gardener_user_id, message, dispute.order_id],
      );
    }
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: refundAmount > 0 ? "dispute.refunded" : "dispute.updated",
      entityType: "dispute",
      entityId: disputeId,
      details: { order_id: dispute.order_id, status, refund_amount: refundAmount },
    });
    await connection.commit();
    inTransaction = false;

    if (finalStatuses.has(status)) {
      const orderStatus = refundAmount > 0 ? "refunded" : "completed";
      emitToUser(dispute.buyer_user_id, "order:updated", { order_id: dispute.order_id, order_status: orderStatus, payment_status: refundAmount > 0 ? "refunded" : dispute.payment_status });
      emitToUser(dispute.gardener_user_id, "order:updated", { order_id: dispute.order_id, order_status: orderStatus, payment_status: refundAmount > 0 ? "refunded" : dispute.payment_status });
    }
    emitToAdmin("admin:dispute_activity", { dispute_id: disputeId, order_id: dispute.order_id, status });
    return res.status(200).json({ success: true, message: refundAmount > 0 ? "Dispute resolved and full refund processed." : "Dispute updated successfully." });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Resolve Dispute Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not update dispute." });
  } finally {
    if (connection) connection.release();
  }
};

module.exports = { raiseDispute, getDisputes, resolveDispute };
