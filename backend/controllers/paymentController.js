const db = require("../config/db");
const { emitToUser, emitToAdmin } = require("../services/socketService");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);
const terminalOrderStatuses = new Set(["cancelled", "declined", "no_show", "refunded"]);
const validPaymentMethods = new Set(["cash_on_pickup", "bkash_manual", "nagad_manual"]);

async function recordPayment(req, res) {
  let connection;
  let inTransaction = false;
  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({ success: false, message: "Only the buyer can submit payment details." });
    }

    const orderId = Number(req.body.order_id);
    const transactionId = typeof req.body.transaction_id === "string" ? req.body.transaction_id.trim() : "";
    const notes = typeof req.body.notes === "string" ? req.body.notes.trim() : "";
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ success: false, message: "A valid order ID is required." });
    }
    if (!transactionId || transactionId.length > 100) {
      return res.status(400).json({ success: false, message: "A transaction reference of 1 to 100 characters is required." });
    }
    if (notes.length > 500) {
      return res.status(400).json({ success: false, message: "Payment notes must be 500 characters or fewer." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;

    const [orders] = await connection.query(
      "SELECT order_id, order_number, buyer_user_id, gardener_user_id, total_amount, order_status, payment_method, payment_status FROM orders WHERE order_id = ? FOR UPDATE",
      [orderId],
    );
    if (!orders.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];
    if (Number(order.buyer_user_id) !== getUserId(req.user)) {
      await connection.rollback();
      inTransaction = false;
      return res.status(403).json({ success: false, message: "You can only submit payment for your own order." });
    }
    if (terminalOrderStatuses.has(order.order_status) || ["confirmed", "refunded"].includes(order.payment_status)) {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "This order is not accepting payment details." });
    }
    if (!validPaymentMethods.has(order.payment_method) || order.payment_method === "cash_on_pickup") {
      await connection.rollback();
      inTransaction = false;
      return res.status(400).json({ success: false, message: "Cash on pickup is confirmed by the gardener at handover." });
    }
    if (req.body.payment_method && req.body.payment_method !== order.payment_method) {
      await connection.rollback();
      inTransaction = false;
      return res.status(400).json({ success: false, message: "Payment method must match the method selected for this order." });
    }
    if (req.body.amount != null) {
      const suppliedAmount = Number(req.body.amount);
      if (!Number.isFinite(suppliedAmount) || Math.round(suppliedAmount * 100) !== Math.round(Number(order.total_amount) * 100)) {
        await connection.rollback();
        inTransaction = false;
        return res.status(400).json({ success: false, message: "Payment amount must match the order total." });
      }
    }

    const [payments] = await connection.query(
      "SELECT payment_id, payment_status, transaction_id FROM payments WHERE order_id = ? ORDER BY payment_id DESC LIMIT 1 FOR UPDATE",
      [orderId],
    );
    const previous = payments[0];
    if (previous?.payment_status === "confirmed" || previous?.payment_status === "refunded") {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "This order already has a completed payment." });
    }
    if (previous?.payment_status === "submitted") {
      await connection.rollback();
      inTransaction = false;
      if (previous.transaction_id === transactionId) {
        return res.status(200).json({
          success: true,
          message: "Payment details were already submitted.",
          payment_id: previous.payment_id,
          payment_status: "submitted",
          transaction_id: transactionId,
        });
      }
      return res.status(409).json({ success: false, message: "A payment reference is already awaiting gardener confirmation." });
    }

    let paymentId;
    if (previous) {
      await connection.query(
        "UPDATE payments SET amount = ?, payment_method = ?, payment_status = 'submitted', transaction_id = ?, notes = ?, updated_at = NOW() WHERE payment_id = ?",
        [order.total_amount, order.payment_method, transactionId, notes || null, previous.payment_id],
      );
      paymentId = previous.payment_id;
    } else {
      const [result] = await connection.query(
        "INSERT INTO payments (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status, transaction_id, notes) VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)",
        [orderId, order.buyer_user_id, order.gardener_user_id, order.total_amount, order.payment_method, transactionId, notes || null],
      );
      paymentId = result.insertId;
    }

    await connection.query(
      "INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note) VALUES (?, ?, ?, 'submitted', ?, ?)",
      [paymentId, getUserId(req.user), previous?.payment_status || null, transactionId, notes || "Buyer submitted a manual payment reference."],
    );
    await connection.query(
      "UPDATE orders SET payment_status = 'submitted' WHERE order_id = ?",
      [orderId],
    );
    await connection.query(
      "INSERT INTO notifications (user_id, title, message, notification_type, related_order_id) VALUES (?, 'Payment submitted', ?, 'payment', ?)",
      [order.gardener_user_id, "A buyer submitted payment reference " + transactionId + " for order #" + order.order_number + ".", orderId],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user), action: "payment.submitted", entityType: "payment", entityId: paymentId,
      details: { order_id: orderId, payment_status: "submitted" },
    });

    await connection.commit();
    inTransaction = false;
    emitToUser(order.gardener_user_id, "payment:received", {
      order_id: orderId,
      payment_id: paymentId,
      payment_status: "submitted",
    });
    emitToAdmin("admin:payment_activity", { order_id: orderId, payment_id: paymentId, payment_status: "submitted" });

    return res.status(200).json({
      success: true,
      message: "Payment reference submitted for gardener confirmation.",
      payment_id: paymentId,
      payment_status: "submitted",
      amount: order.total_amount,
    });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Record Payment Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit payment details." });
  } finally {
    if (connection) connection.release();
  }
}

async function confirmPayment(req, res) {
  let connection;
  let inTransaction = false;
  try {
    if (req.user.role !== "gardener") {
      return res.status(403).json({ success: false, message: "Only the order's gardener can confirm payment." });
    }

    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ success: false, message: "A valid order ID is required." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const [orders] = await connection.query(
      "SELECT order_id, order_number, buyer_user_id, gardener_user_id, total_amount, order_status, payment_method, payment_status FROM orders WHERE order_id = ? FOR UPDATE",
      [orderId],
    );
    if (!orders.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];
    if (Number(order.gardener_user_id) !== getUserId(req.user)) {
      await connection.rollback();
      inTransaction = false;
      return res.status(403).json({ success: false, message: "You can only confirm payment for your own orders." });
    }
    if (terminalOrderStatuses.has(order.order_status) || order.payment_status === "refunded") {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "This order cannot accept payment confirmation." });
    }
    if (order.payment_status === "confirmed") {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "Payment has already been confirmed." });
    }
    if (order.payment_method === "cash_on_pickup") {
      if (order.order_status !== "ready_for_pickup" || order.payment_status !== "pending") {
        await connection.rollback();
        inTransaction = false;
        return res.status(400).json({ success: false, message: "Cash payment can be confirmed when the order is ready for pickup." });
      }
    } else if (order.payment_status !== "submitted") {
      await connection.rollback();
      inTransaction = false;
      return res.status(400).json({ success: false, message: "There is no submitted payment reference to confirm." });
    }

    const [payments] = await connection.query(
      "SELECT payment_id, payment_status, transaction_id FROM payments WHERE order_id = ? ORDER BY payment_id DESC LIMIT 1 FOR UPDATE",
      [orderId],
    );
    const payment = payments[0];
    if (!payment || (order.payment_method !== "cash_on_pickup" && payment.payment_status !== "submitted")) {
      await connection.rollback();
      inTransaction = false;
      return res.status(409).json({ success: false, message: "The latest payment record is not awaiting confirmation." });
    }

    await connection.query(
      "UPDATE payments SET payment_status = 'confirmed', confirmed_by_user_id = ?, verified_at = NOW(), updated_at = NOW() WHERE payment_id = ?",
      [getUserId(req.user), payment.payment_id],
    );
    await connection.query(
      "INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note) VALUES (?, ?, ?, 'confirmed', ?, ?)",
      [payment.payment_id, getUserId(req.user), payment.payment_status, payment.transaction_id, "Gardener confirmed payment for pickup order."],
    );
    await connection.query(
      "UPDATE orders SET payment_status = 'confirmed' WHERE order_id = ?",
      [orderId],
    );
    await connection.query(
      "INSERT INTO notifications (user_id, title, message, notification_type, related_order_id) VALUES (?, 'Payment confirmed', ?, 'payment', ?)",
      [order.buyer_user_id, "Payment for order #" + order.order_number + " was confirmed.", orderId],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user), action: "payment.confirmed", entityType: "payment", entityId: payment.payment_id,
      details: { order_id: orderId, payment_status: "confirmed" },
    });

    await connection.commit();
    inTransaction = false;
    emitToUser(order.buyer_user_id, "payment:confirmed", { order_id: orderId, payment_id: payment.payment_id });
    emitToAdmin("admin:payment_activity", { order_id: orderId, payment_id: payment.payment_id, payment_status: "confirmed" });

    return res.status(200).json({ success: true, message: "Payment confirmed.", payment_status: "confirmed" });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Confirm Payment Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not confirm payment." });
  } finally {
    if (connection) connection.release();
  }
}

async function getFinancialReport(req, res) {
  try {
    const [payments] = await db.query(
      "SELECT p.*, o.order_number, o.order_status, o.payment_status AS order_payment_status, o.platform_commission_amount, o.gardener_earnings, b.full_name AS buyer_name, g.full_name AS gardener_name FROM payments p JOIN orders o ON p.order_id = o.order_id JOIN users b ON o.buyer_user_id = b.user_id JOIN users g ON o.gardener_user_id = g.user_id ORDER BY p.created_at DESC",
    );
    const [paymentHistory] = await db.query(
      "SELECT ph.*, u.full_name AS changed_by_name FROM payment_history ph LEFT JOIN users u ON u.user_id = ph.changed_by_user_id ORDER BY ph.created_at DESC",
    );
    const historyByPaymentId = new Map();
    for (const entry of paymentHistory) {
      const history = historyByPaymentId.get(entry.payment_id) || [];
      history.push(entry);
      historyByPaymentId.set(entry.payment_id, history);
    }
    for (const payment of payments) payment.history = historyByPaymentId.get(payment.payment_id) || [];
    const [totals] = await db.query(
      "SELECT COALESCE(SUM(CASE WHEN payment_status = 'confirmed' THEN amount ELSE 0 END), 0) AS completed_volume, COALESCE(SUM(CASE WHEN payment_status = 'refunded' THEN amount ELSE 0 END), 0) AS total_refunded FROM payments",
    );
    const [commissionTotals] = await db.query(
      "SELECT COALESCE(SUM(platform_commission_amount), 0) AS total_commission_earned, COALESCE(SUM(gardener_earnings), 0) AS total_gardener_payouts_due FROM orders WHERE commission_calculated_at IS NOT NULL AND order_status <> 'refunded'",
    );
    return res.status(200).json({
      success: true,
      summary: {
        total_payments_received: totals[0]?.completed_volume || 0,
        completed_volume: totals[0]?.completed_volume || 0,
        total_refunded: totals[0]?.total_refunded || 0,
        total_commission_earned: commissionTotals[0]?.total_commission_earned || 0,
        total_gardener_payouts_due: commissionTotals[0]?.total_gardener_payouts_due || 0,
      },
      payments,
    });
  } catch (error) {
    console.error("Financial Report Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to generate financial report." });
  }
}

async function processRefund(req, res) {
  let connection;
  let inTransaction = false;
  try {
    const orderId = Number(req.body.order_id);
    const refundAmount = Number(req.body.refund_amount);
    const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
    if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isFinite(refundAmount) || refundAmount <= 0) {
      return res.status(400).json({ success: false, message: "Valid order ID and positive refund amount are required." });
    }
    if (reason.length > 500) {
      return res.status(400).json({ success: false, message: "Refund reason must be 500 characters or fewer." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const [orders] = await connection.query(
      "SELECT order_id, order_number, buyer_user_id, gardener_user_id, order_status, payment_method, payment_status FROM orders WHERE order_id = ? FOR UPDATE",
      [orderId],
    );
    if (!orders.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];
    if (!["completed", "disputed"].includes(order.order_status) || order.payment_status !== "confirmed") {
      await connection.rollback();
      inTransaction = false;
      return res.status(400).json({ success: false, message: "Only paid completed or disputed orders can be refunded." });
    }

    const [paidRows] = await connection.query(
      "SELECT COALESCE(SUM(amount), 0) AS confirmed_amount FROM payments WHERE order_id = ? AND payment_status = 'confirmed'",
      [orderId],
    );
    const refundableAmount = Number(paidRows[0]?.confirmed_amount || 0);
    if (Math.round(refundAmount * 100) !== Math.round(refundableAmount * 100)) {
      await connection.rollback();
      inTransaction = false;
      return res.status(400).json({ success: false, message: "Only a full refund of the confirmed payment is supported." });
    }

    const refundReference = "RFND-" + order.order_number + "-" + Date.now();
    const [result] = await connection.query(
      "INSERT INTO payments (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status, transaction_id, notes, confirmed_by_user_id, verified_at) VALUES (?, ?, ?, ?, ?, 'refunded', ?, ?, ?, NOW())",
      [orderId, order.buyer_user_id, order.gardener_user_id, refundableAmount, order.payment_method, refundReference, reason || "Admin approved full refund", getUserId(req.user)],
    );
    await connection.query(
      "INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note) VALUES (?, ?, 'confirmed', 'refunded', ?, ?)",
      [result.insertId, getUserId(req.user), refundReference, reason || "Admin approved full refund"],
    );
    await connection.query(
      "UPDATE orders SET order_status = 'refunded', payment_status = 'refunded' WHERE order_id = ?",
      [orderId],
    );
    await connection.query(
      "INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note) VALUES (?, ?, ?, 'refunded', ?)",
      [orderId, getUserId(req.user), order.order_status, "Full refund issued: " + (reason || "Admin approved full refund")],
    );
    await connection.query(
      "INSERT INTO notifications (user_id, title, message, notification_type, related_order_id) VALUES (?, 'Refund issued', ?, 'payment', ?), (?, 'Order refunded', ?, 'payment', ?)",
      [
        order.buyer_user_id,
        "A full refund was issued for order #" + order.order_number + ".",
        orderId,
        order.gardener_user_id,
        "Order #" + order.order_number + " was refunded by an administrator.",
        orderId,
      ],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user), action: "payment.refunded", entityType: "payment", entityId: result.insertId,
      details: { order_id: orderId, amount: refundableAmount, payment_status: "refunded" },
    });

    await connection.commit();
    inTransaction = false;
    emitToUser(order.buyer_user_id, "order:updated", { order_id: orderId, order_status: "refunded", payment_status: "refunded" });
    emitToUser(order.gardener_user_id, "order:updated", { order_id: orderId, order_status: "refunded", payment_status: "refunded" });
    emitToAdmin("admin:payment_activity", { order_id: orderId, payment_status: "refunded" });
    return res.status(200).json({ success: true, message: "Full refund processed." });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Process Refund Error:", error.message);
    return res.status(500).json({ success: false, message: "Refund processing failed." });
  } finally {
    if (connection) connection.release();
  }
}

module.exports = { recordPayment, confirmPayment, getFinancialReport, processRefund };
