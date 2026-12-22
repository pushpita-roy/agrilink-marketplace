const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => user.userId || user.user_id || user.id;

function parsePositiveInteger(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

const listAvailableSlots = async (req, res) => {
  const gardenerId = parsePositiveInteger(req.params.gardenerId);
  if (!gardenerId) return res.status(400).json({ success: false, message: "A valid gardener ID is required." });
  try {
    const [slots] = await db.query(
      `SELECT pickup_slot_id, gardener_user_id, starts_at, ends_at, capacity,
              reserved_count, capacity - reserved_count AS remaining_capacity
       FROM pickup_slots
       WHERE gardener_user_id = ? AND status = 'open'
         AND starts_at > NOW() AND reserved_count < capacity
       ORDER BY starts_at ASC LIMIT 100`,
      [gardenerId],
    );
    return res.status(200).json({ success: true, data: slots });
  } catch (error) {
    console.error("List Available Pickup Slots Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load pickup slots." });
  }
};

const listMySlots = async (req, res) => {
  try {
    const [slots] = await db.query(
      `SELECT pickup_slot_id, schedule_id, starts_at, ends_at, capacity, reserved_count, status, created_at
       FROM pickup_slots WHERE gardener_user_id = ? ORDER BY starts_at DESC LIMIT 200`,
      [getUserId(req.user)],
    );
    return res.status(200).json({ success: true, data: slots });
  } catch (error) {
    console.error("List Gardener Pickup Slots Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load your pickup slots." });
  }
};

const createSlot = async (req, res) => {
  const gardenerId = getUserId(req.user);
  const start = new Date(req.body?.starts_at);
  const end = new Date(req.body?.ends_at);
  const capacity = Number(req.body?.capacity ?? 1);
  const scheduleId = req.body?.schedule_id == null || req.body.schedule_id === "" ? null : parsePositiveInteger(req.body.schedule_id);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.getTime() <= Date.now() || end <= start) {
    return res.status(400).json({ success: false, message: "Provide a future start time and a later end time." });
  }
  if (end.getTime() - start.getTime() > 12 * 60 * 60 * 1000) {
    return res.status(400).json({ success: false, message: "A pickup slot cannot be longer than 12 hours." });
  }
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 100) {
    return res.status(400).json({ success: false, message: "Slot capacity must be a whole number from 1 to 100." });
  }
  if (req.body?.schedule_id != null && req.body.schedule_id !== "" && !scheduleId) {
    return res.status(400).json({ success: false, message: "A valid schedule ID is required." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (scheduleId) {
      const [schedules] = await connection.query(
        "SELECT schedule_id FROM gardener_pickup_schedules WHERE schedule_id = ? AND gardener_user_id = ? AND is_active = 1",
        [scheduleId, gardenerId],
      );
      if (!schedules.length) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: "Pickup schedule not found." });
      }
    }
    const [result] = await connection.query(
      `INSERT INTO pickup_slots (gardener_user_id, schedule_id, starts_at, ends_at, capacity)
       VALUES (?, ?, ?, ?, ?)`,
      [gardenerId, scheduleId, start, end, capacity],
    );
    await writeActivityLog(connection, {
      actorUserId: gardenerId,
      action: "pickup_slot.created",
      entityType: "pickup_slot",
      entityId: result.insertId,
      details: { starts_at: start.toISOString(), ends_at: end.toISOString(), capacity },
    });
    await connection.commit();
    return res.status(201).json({ success: true, pickup_slot_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "A slot already exists for that time." });
    console.error("Create Pickup Slot Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not create pickup slot." });
  } finally {
    connection.release();
  }
};

const reserveSlot = async (req, res) => {
  const buyerId = getUserId(req.user);
  const slotId = parsePositiveInteger(req.params.slotId);
  const orderId = parsePositiveInteger(req.body?.order_id);
  if (!slotId || !orderId) return res.status(400).json({ success: false, message: "A valid slot ID and order ID are required." });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [slots] = await connection.query("SELECT * FROM pickup_slots WHERE pickup_slot_id = ? FOR UPDATE", [slotId]);
    if (!slots.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Pickup slot was not found." });
    }
    const slot = slots[0];
    const [orders] = await connection.query("SELECT order_id, buyer_user_id, gardener_user_id, order_status, pickup_slot_id FROM orders WHERE order_id = ? FOR UPDATE", [orderId]);
    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Order was not found." });
    }
    const order = orders[0];
    if (Number(order.buyer_user_id) !== Number(buyerId)) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "You can only book a pickup slot for your own order." });
    }
    if (Number(order.gardener_user_id) !== Number(slot.gardener_user_id)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Pickup slot belongs to a different gardener." });
    }
    if (["completed", "cancelled", "declined", "no_show", "refunded"].includes(order.order_status)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "This order can no longer be scheduled for pickup." });
    }
    if (order.pickup_slot_id) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "This order already has a pickup slot." });
    }
    if (slot.status !== "open" || new Date(slot.starts_at).getTime() <= Date.now()) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "This pickup slot is no longer open." });
    }
    if (Number(slot.reserved_count) >= Number(slot.capacity)) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "This pickup slot has reached capacity." });
    }
    await connection.query("UPDATE pickup_slots SET reserved_count = reserved_count + 1 WHERE pickup_slot_id = ?", [slotId]);
    await connection.query("UPDATE orders SET pickup_slot_id = ?, scheduled_pickup_at = ? WHERE order_id = ?", [slotId, slot.starts_at, orderId]);
    await writeActivityLog(connection, {
      actorUserId: buyerId,
      action: "pickup_slot.reserved",
      entityType: "pickup_slot",
      entityId: slotId,
      details: { order_id: orderId },
    });
    await connection.commit();
    return res.status(200).json({ success: true, pickup_slot_id: slotId, scheduled_pickup_at: slot.starts_at });
  } catch (error) {
    await connection.rollback();
    console.error("Reserve Pickup Slot Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not reserve pickup slot." });
  } finally {
    connection.release();
  }
};

const closeSlot = async (req, res) => {
  const gardenerId = getUserId(req.user);
  const slotId = parsePositiveInteger(req.params.slotId);
  if (!slotId) return res.status(400).json({ success: false, message: "A valid slot ID is required." });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [slots] = await connection.query("SELECT * FROM pickup_slots WHERE pickup_slot_id = ? FOR UPDATE", [slotId]);
    if (!slots.length || Number(slots[0].gardener_user_id) !== Number(gardenerId)) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Pickup slot was not found." });
    }
    if (Number(slots[0].reserved_count) > 0) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "A slot with active bookings cannot be closed." });
    }
    await connection.query("UPDATE pickup_slots SET status = 'closed' WHERE pickup_slot_id = ?", [slotId]);
    await writeActivityLog(connection, { actorUserId: gardenerId, action: "pickup_slot.closed", entityType: "pickup_slot", entityId: slotId });
    await connection.commit();
    return res.status(200).json({ success: true });
  } catch (error) {
    await connection.rollback();
    console.error("Close Pickup Slot Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not close pickup slot." });
  } finally {
    connection.release();
  }
};

module.exports = { listAvailableSlots, listMySlots, createSlot, reserveSlot, closeSlot };
