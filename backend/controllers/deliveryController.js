const db = require("../config/db");
const { emitToUser, emitToAdmin, broadcast } = require("../services/socketService");

const getUserId = (user) => user.userId || user.user_id || user.id;

// 1. Register / apply as delivery partner
const registerDeliveryPartner = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { vehicle_type, license_number } = req.body;

    const [existing] = await db.query(
      "SELECT * FROM delivery_partners WHERE user_id = ?",
      [userId]
    );

    if (existing.length > 0) {
      return res.status(400).json({ success: false, message: "You are already registered as a delivery partner." });
    }

    const [result] = await db.query(
      `INSERT INTO delivery_partners (user_id, vehicle_type, license_number, is_available, is_verified)
       VALUES (?, ?, ?, 1, 1)`,
      [userId, vehicle_type || "Bicycle", license_number || null]
    );

    return res.status(201).json({
      success: true,
      message: "Delivery partner profile registered successfully!",
      partner_id: result.insertId,
    });
  } catch (error) {
    console.error("Register Delivery Partner Error:", error);
    return res.status(500).json({ success: false, message: "Registration failed." });
  }
};

// 2. Toggle delivery partner availability
const toggleAvailability = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { is_available } = req.body;

    await db.query(
      "UPDATE delivery_partners SET is_available = ? WHERE user_id = ?",
      [is_available ? 1 : 0, userId]
    );

    return res.status(200).json({
      success: true,
      message: `Status updated to ${is_available ? "Online / Available" : "Offline"}.`,
      is_available: !!is_available,
    });
  } catch (error) {
    console.error("Toggle Availability Error:", error);
    return res.status(500).json({ success: false, message: "Could not update availability." });
  }
};

// 3. Admin: Get all delivery partners
const getDeliveryPartners = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin authorization required." });
    }

    const [partners] = await db.query(
      `SELECT dp.*, u.full_name, u.email, u.phone_number
       FROM delivery_partners dp
       JOIN users u ON dp.user_id = u.user_id
       ORDER BY dp.created_at DESC`
    );

    return res.status(200).json({ success: true, data: partners });
  } catch (error) {
    console.error("Get Delivery Partners Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch delivery partners." });
  }
};

// 4. Admin: Assign delivery partner to an order
const assignDeliveryPartner = async (req, res) => {
  let connection;
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin authorization required." });
    }

    const { order_id, delivery_partner_id, delivery_fee = 60 } = req.body;

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT o.*, gp.rooftop_location, gp.latitude as pickup_lat, gp.longitude as pickup_lng
       FROM orders o
       LEFT JOIN gardener_profiles gp ON o.gardener_user_id = gp.user_id
       WHERE o.order_id = ? FOR UPDATE`,
      [order_id]
    );

    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];

    const [partners] = await connection.query(
      "SELECT dp.*, u.full_name, u.user_id as partner_user_id FROM delivery_partners dp JOIN users u ON dp.user_id = u.user_id WHERE dp.partner_id = ?",
      [delivery_partner_id]
    );

    if (partners.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Delivery partner not found." });
    }

    const partner = partners[0];
    const partnerEarnings = Number(delivery_fee) * 0.8; // 80% to rider, 20% to platform

    // Check if delivery already exists for this order
    const [existingDelivery] = await connection.query(
      "SELECT delivery_id FROM deliveries WHERE order_id = ?",
      [order_id]
    );

    let deliveryId;
    if (existingDelivery.length > 0) {
      deliveryId = existingDelivery[0].delivery_id;
      await connection.query(
        `UPDATE deliveries 
         SET delivery_partner_id = ?, delivery_status = 'assigned', delivery_fee = ?, partner_earnings = ?
         WHERE delivery_id = ?`,
        [delivery_partner_id, delivery_fee, partnerEarnings, deliveryId]
      );
    } else {
      const [insertDel] = await connection.query(
        `INSERT INTO deliveries (
          order_id, delivery_partner_id, pickup_address, pickup_lat, pickup_lng,
          delivery_address, delivery_fee, partner_earnings, delivery_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned')`,
        [
          order_id,
          delivery_partner_id,
          order.rooftop_location || "Gardener Rooftop Hub",
          order.pickup_lat,
          order.pickup_lng,
          order.delivery_address || "Buyer Address",
          delivery_fee,
          partnerEarnings,
        ]
      );
      deliveryId = insertDel.insertId;
    }

    // Update order status to delivery_assigned
    await connection.query(
      `UPDATE orders 
       SET delivery_partner_id = ?, delivery_fee = ?, order_status = 'delivery_assigned'
       WHERE order_id = ?`,
      [partner.partner_user_id, delivery_fee, order_id]
    );

    // Order status history
    await connection.query(
      `INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, ?, 'delivery_assigned', ?)`,
      [order_id, getUserId(req.user), order.order_status, `Assigned to rider ${partner.full_name}`]
    );

    // Notify delivery partner
    await connection.query(
      `INSERT INTO notifications (user_id, title, message, notification_type, related_order_id)
       VALUES (?, ?, ?, 'delivery', ?)`,
      [
        partner.partner_user_id,
        "New Delivery Mission Assigned",
        `You have been assigned to deliver order ${order.order_number}.`,
        order_id,
      ]
    );

    await connection.commit();

    emitToUser(partner.partner_user_id, "delivery:assigned", {
      delivery_id: deliveryId,
      order_id,
      order_number: order.order_number,
    });
    emitToUser(order.buyer_user_id, "order:updated", {
      order_id,
      order_status: "delivery_assigned",
      delivery_partner_name: partner.full_name,
    });

    return res.status(200).json({
      success: true,
      message: `Order assigned to ${partner.full_name} successfully.`,
      delivery_id: deliveryId,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Assign Delivery Partner Error:", error);
    return res.status(500).json({ success: false, message: "Could not assign delivery partner." });
  } finally {
    if (connection) connection.release();
  }
};

// 5. Update delivery status (by Partner or Admin)
const updateDeliveryStatus = async (req, res) => {
  let connection;
  try {
    const userId = getUserId(req.user);
    const { delivery_id } = req.params;
    const { status, proof_of_delivery_image, notes } = req.body;

    const validStatuses = ["assigned", "accepted", "rejected", "picked_up", "out_for_delivery", "delivered", "failed"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid delivery status." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [deliveries] = await connection.query(
      `SELECT d.*, dp.user_id as partner_user_id, o.order_number, o.buyer_user_id, o.gardener_user_id
       FROM deliveries d
       JOIN delivery_partners dp ON d.delivery_partner_id = dp.partner_id
       JOIN orders o ON d.order_id = o.order_id
       WHERE d.delivery_id = ? FOR UPDATE`,
      [delivery_id]
    );

    if (deliveries.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Delivery not found." });
    }

    const delivery = deliveries[0];

    // Auth check: rider or admin
    if (delivery.partner_user_id !== userId && req.user.role !== "admin") {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Unauthorized." });
    }

    let actualPickup = delivery.actual_pickup_time;
    let actualDelivery = delivery.actual_delivery_time;

    if (status === "picked_up" && !actualPickup) {
      actualPickup = new Date();
    }
    if (status === "delivered" && !actualDelivery) {
      actualDelivery = new Date();
    }

    await connection.query(
      `UPDATE deliveries 
       SET delivery_status = ?, proof_of_delivery_image = COALESCE(?, proof_of_delivery_image),
           notes = COALESCE(?, notes), actual_pickup_time = ?, actual_delivery_time = ?
       WHERE delivery_id = ?`,
      [status, proof_of_delivery_image || null, notes || null, actualPickup, actualDelivery, delivery_id]
    );

    // Sync order status
    let correspondingOrderStatus = null;
    if (status === "picked_up") correspondingOrderStatus = "picked_up";
    else if (status === "out_for_delivery") correspondingOrderStatus = "out_for_delivery";
    else if (status === "delivered") correspondingOrderStatus = "delivered";

    if (correspondingOrderStatus) {
      await connection.query(
        "UPDATE orders SET order_status = ? WHERE order_id = ?",
        [correspondingOrderStatus, delivery.order_id]
      );

      await connection.query(
        `INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note)
         VALUES (?, ?, ?, ?, ?)`,
        [delivery.order_id, userId, delivery.delivery_status, correspondingOrderStatus, `Rider updated: ${status}`]
      );

      emitToUser(delivery.buyer_user_id, "order:updated", {
        order_id: delivery.order_id,
        order_status: correspondingOrderStatus,
      });
      emitToUser(delivery.gardener_user_id, "order:updated", {
        order_id: delivery.order_id,
        order_status: correspondingOrderStatus,
      });
    }

    // If delivered, update delivery partner stats & earnings
    if (status === "delivered") {
      await connection.query(
        `UPDATE delivery_partners
         SET total_completed_deliveries = total_completed_deliveries + 1,
             total_earnings = total_earnings + ?
         WHERE partner_id = ?`,
        [delivery.partner_earnings, delivery.delivery_partner_id]
      );
    }

    await connection.commit();

    return res.status(200).json({
      success: true,
      message: `Delivery status updated to ${status}.`,
      delivery_status: status,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Update Delivery Status Error:", error);
    return res.status(500).json({ success: false, message: "Could not update delivery status." });
  } finally {
    if (connection) connection.release();
  }
};

// 6. Get Partner Deliveries (Rider dashboard)
const getPartnerDeliveries = async (req, res) => {
  try {
    const userId = getUserId(req.user);

    const [partners] = await db.query(
      "SELECT partner_id FROM delivery_partners WHERE user_id = ?",
      [userId]
    );

    if (partners.length === 0) {
      return res.status(404).json({ success: false, message: "Rider profile not found." });
    }

    const partnerId = partners[0].partner_id;

    const [deliveries] = await db.query(
      `SELECT d.*, o.order_number, o.total_amount, o.delivery_type,
              b.full_name as buyer_name, b.phone_number as buyer_phone,
              g.full_name as gardener_name, g.phone_number as gardener_phone
       FROM deliveries d
       JOIN orders o ON d.order_id = o.order_id
       JOIN users b ON o.buyer_user_id = b.user_id
       JOIN users g ON o.gardener_user_id = g.user_id
       WHERE d.delivery_partner_id = ?
       ORDER BY d.created_at DESC`,
      [partnerId]
    );

    return res.status(200).json({ success: true, data: deliveries });
  } catch (error) {
    console.error("Get Partner Deliveries Error:", error);
    return res.status(500).json({ success: false, message: "Could not load deliveries." });
  }
};

// 7. Admin: View all deliveries
const getAllDeliveries = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin authorization required." });
    }

    const [deliveries] = await db.query(
      `SELECT d.*, o.order_number, o.total_amount, o.order_status,
              u.full_name as rider_name, u.phone_number as rider_phone,
              b.full_name as buyer_name, g.full_name as gardener_name
       FROM deliveries d
       JOIN orders o ON d.order_id = o.order_id
       LEFT JOIN delivery_partners dp ON d.delivery_partner_id = dp.partner_id
       LEFT JOIN users u ON dp.user_id = u.user_id
       JOIN users b ON o.buyer_user_id = b.user_id
       JOIN users g ON o.gardener_user_id = g.user_id
       ORDER BY d.created_at DESC`
    );

    return res.status(200).json({ success: true, data: deliveries });
  } catch (error) {
    console.error("Get All Deliveries Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch deliveries." });
  }
};

module.exports = {
  registerDeliveryPartner,
  toggleAvailability,
  getDeliveryPartners,
  assignDeliveryPartner,
  updateDeliveryStatus,
  getPartnerDeliveries,
  getAllDeliveries,
};

