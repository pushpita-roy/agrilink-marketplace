const db = require("../config/db");
const { emitToUser, emitToAdmin, broadcast } = require("../services/socketService");

const getUserId = (user) => user.userId || user.user_id || user.id;

// 1. Buyer creates a new offer / negotiation
const createOffer = async (req, res) => {
  let connection;
  try {
    const buyerId = getUserId(req.user);
    if (req.user.role !== "buyer") {
      return res.status(403).json({ success: false, message: "Only registered buyers can make price offers." });
    }

    const { product_id, offered_price, quantity, message } = req.body;
    const numProductId = Number(product_id);
    const numOfferedPrice = parseFloat(offered_price);
    const numQuantity = parseFloat(quantity);

    if (!numProductId || isNaN(numOfferedPrice) || numOfferedPrice <= 0 || isNaN(numQuantity) || numQuantity <= 0) {
      return res.status(400).json({ success: false, message: "Valid product, offered price, and quantity are required." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    // Lock product row
    const [products] = await connection.query(
      `SELECT p.*, u.full_name as gardener_name
       FROM products p
       JOIN users u ON p.gardener_user_id = u.user_id
       WHERE p.product_id = ? AND p.deleted_at IS NULL FOR UPDATE`,
      [numProductId]
    );

    if (products.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Produce item not found." });
    }

    const product = products[0];

    if (product.gardener_user_id === buyerId) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "You cannot negotiate on your own listing." });
    }

    if (product.allow_negotiation === 0) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Price negotiation is disabled for this produce listing." });
    }

    const availableQuantity =
      Number(product.quantity_available) - Number(product.quantity_reserved);
    if (product.availability !== "available" || numQuantity > availableQuantity) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Requested quantity exceeds currently available harvest (${Math.max(0, availableQuantity)} ${product.unit}).`,
      });
    }

    if (product.min_purchase_qty && numQuantity < Number(product.min_purchase_qty)) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Minimum order quantity is ${product.min_purchase_qty} ${product.unit}.`,
      });
    }

    if (
      product.minimum_acceptable_price &&
      numOfferedPrice < Number(product.minimum_acceptable_price)
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "The offered price is below the gardener's acceptable range.",
      });
    }

    // Check for an existing pending offer by this buyer for this product
    const [existing] = await connection.query(
      `SELECT negotiation_id, status FROM negotiations
       WHERE product_id = ? AND buyer_user_id = ? AND status IN ('pending', 'countered')`,
      [numProductId, buyerId]
    );

    if (existing.length > 0) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "You already have an active negotiation for this produce. Please wait for gardener response or counter.",
      });
    }

    const [expirationSettings] = await connection.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'offer_expiration_hours'",
    );
    const expirationHours = Math.max(1, Number(expirationSettings[0]?.setting_value) || 24);
    const expiresAt = new Date(Date.now() + expirationHours * 60 * 60 * 1000);

    const [negResult] = await connection.query(
      `INSERT INTO negotiations (
        product_id, buyer_user_id, gardener_user_id, requested_quantity,
        original_unit_price, current_offered_price, last_action_by,
        status, counter_rounds_used, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'buyer', 'pending', 0, ?)`,
      [
        numProductId,
        buyerId,
        product.gardener_user_id,
        numQuantity,
        product.price,
        numOfferedPrice,
        expiresAt,
      ]
    );

    const negotiationId = negResult.insertId;

    // Record initial negotiation message
    await connection.query(
      `INSERT INTO negotiation_messages (
        negotiation_id, sender_user_id, offered_unit_price, requested_quantity,
        message_text, action_type
      ) VALUES (?, ?, ?, ?, ?, 'initial_offer')`,
      [
        negotiationId,
        buyerId,
        numOfferedPrice,
        numQuantity,
        message?.trim() || `Proposed ৳${numOfferedPrice}/${product.unit} for ${numQuantity} ${product.unit}`,
      ]
    );

    // Create notification for gardener
    await connection.query(
      `INSERT INTO notifications (user_id, title, message, notification_type)
       VALUES (?, 'New Price Offer Received', ?, 'negotiation')`,
      [
        product.gardener_user_id,
        `Buyer proposed ৳${numOfferedPrice}/${product.unit} for ${numQuantity} ${product.unit} of ${product.product_name}.`,
      ]
    );

    await connection.commit();

    // Live Socket dispatch
    const offerPayload = {
      negotiation_id: negotiationId,
      product_id: numProductId,
      product_name: product.product_name,
      buyer_user_id: buyerId,
      gardener_user_id: product.gardener_user_id,
      requested_quantity: numQuantity,
      unit: product.unit,
      original_unit_price: Number(product.price),
      current_offered_price: numOfferedPrice,
      status: "pending",
      expires_at: expiresAt,
      last_action_by: "buyer",
    };

    emitToUser(product.gardener_user_id, "negotiation:new_offer", offerPayload);
    emitToAdmin("admin:negotiation_activity", { type: "new_offer", ...offerPayload });

    return res.status(201).json({
      success: true,
      message: "Offer submitted successfully! Gardener has been notified in real time.",
      negotiation_id: negotiationId,
      data: offerPayload,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Create Offer Error:", error);
    return res.status(500).json({ success: false, message: error.message || "Failed to submit price offer." });
  } finally {
    if (connection) connection.release();
  }
};

// 2. Respond to an offer (Gardener: accept, reject, counter; Buyer: accept counter, reject, submit counter)
const respondToOffer = async (req, res) => {
  let connection;
  try {
    const userId = getUserId(req.user);
    const negotiationId = Number(req.params.negotiationId || req.params.id);
    const { action, counter_price, message, rejection_reason } = req.body;

    if (!["accept", "reject", "counter", "withdraw"].includes(action)) {
      return res.status(400).json({ success: false, message: "Invalid negotiation action." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [negs] = await connection.query(
      `SELECT n.*, p.product_name, p.unit, p.quantity_available, p.quantity_reserved,
              p.harvest_date, p.availability, p.deleted_at,
              p.minimum_acceptable_price, p.price as listing_price,
              bu.full_name as buyer_name, gu.full_name as gardener_name
       FROM negotiations n
       JOIN products p ON n.product_id = p.product_id
       JOIN users bu ON n.buyer_user_id = bu.user_id
       JOIN users gu ON n.gardener_user_id = gu.user_id
       WHERE n.negotiation_id = ? FOR UPDATE`,
      [negotiationId]
    );

    if (negs.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Negotiation not found." });
    }

    const neg = negs[0];

    // Check if negotiation is still active
    if (["accepted", "rejected", "withdrawn", "expired", "converted_to_order"].includes(neg.status)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: `This negotiation is already ${neg.status}.` });
    }

    if (new Date() > new Date(neg.expires_at)) {
      await connection.query("UPDATE negotiations SET status = 'expired' WHERE negotiation_id = ?", [negotiationId]);
      await connection.commit();
      return res.status(400).json({ success: false, message: "This negotiation offer has expired." });
    }

    const isGardener = Number(neg.gardener_user_id) === Number(userId);
    const isBuyer = Number(neg.buyer_user_id) === Number(userId);

    if (!isGardener && !isBuyer) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "You are not a participant in this negotiation." });
    }

    if (
      action !== "withdraw" &&
      ((neg.last_action_by === "buyer" && isBuyer) ||
        (neg.last_action_by === "gardener" && isGardener))
    ) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Wait for the other party to respond before taking another action." });
    }

    let newStatus = neg.status;
    let nextOfferedPrice = neg.current_offered_price;
    let counterRound = Number(neg.counter_rounds_used);
    let actionType = "counter_offer";
    let recipientId = isGardener ? neg.buyer_user_id : neg.gardener_user_id;

    if (action === "accept") {
      // Must be the party who did NOT make the last offer
      if (neg.last_action_by === "gardener" && !isBuyer) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Waiting for buyer to accept or counter." });
      }
      if (neg.last_action_by === "buyer" && !isGardener) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Waiting for gardener to accept or counter." });
      }

      // Check available stock
      if (
        Number(neg.requested_quantity) >
        Number(neg.quantity_available) - Number(neg.quantity_reserved || 0)
      ) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Stock is no longer available for this quantity." });
      }

      newStatus = "accepted";
      actionType = "accepted";

      await connection.query(
        `UPDATE negotiations
         SET status = 'accepted', accepted_unit_price = current_offered_price, updated_at = NOW()
         WHERE negotiation_id = ?`,
        [negotiationId]
      );

      await connection.query(
        `INSERT INTO notifications (user_id, title, message, notification_type)
         VALUES (?, 'Offer Accepted! 🎉', ?, 'negotiation')`,
        [
          recipientId,
          `${isGardener ? "Gardener" : "Buyer"} accepted the agreed price of ৳${neg.current_offered_price}/${neg.unit} for ${neg.requested_quantity} ${neg.unit} of ${neg.product_name}. You can now proceed to checkout!`,
        ]
      );
    } else if (action === "reject") {
      newStatus = "rejected";
      actionType = "rejected";

      await connection.query(
        `UPDATE negotiations
         SET status = 'rejected', rejection_reason = ?, updated_at = NOW()
         WHERE negotiation_id = ?`,
        [rejection_reason || "Price could not be agreed upon", negotiationId]
      );

      await connection.query(
        `INSERT INTO notifications (user_id, title, message, notification_type)
         VALUES (?, 'Offer Declined', ?, 'negotiation')`,
        [
          recipientId,
          `The price negotiation for ${neg.product_name} was declined: ${rejection_reason || "Price not accepted"}`,
        ]
      );
    } else if (action === "withdraw") {
      if (!isBuyer) {
        await connection.rollback();
        return res.status(403).json({ success: false, message: "Only the buyer can withdraw their offer." });
      }
      newStatus = "withdrawn";
      actionType = "withdrawn";

      await connection.query(
        `UPDATE negotiations SET status = 'withdrawn', updated_at = NOW() WHERE negotiation_id = ?`,
        [negotiationId]
      );
    } else if (action === "counter") {
      const numCounter = parseFloat(counter_price);
      if (isNaN(numCounter) || numCounter <= 0) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Please specify a valid counter-offer price." });
      }

      if (
        neg.minimum_acceptable_price &&
        numCounter < Number(neg.minimum_acceptable_price)
      ) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: "The counter-offer is below the gardener's acceptable range.",
        });
      }

      const [settings] = await connection.query(
        "SELECT setting_key, setting_value FROM platform_settings WHERE setting_key IN ('max_negotiation_rounds', 'offer_expiration_hours')",
      );
      const settingsByKey = Object.fromEntries(settings.map((setting) => [setting.setting_key, Number(setting.setting_value)]));
      const maximumRounds = Number.isInteger(settingsByKey.max_negotiation_rounds) && settingsByKey.max_negotiation_rounds > 0
        ? settingsByKey.max_negotiation_rounds
        : 3;
      const expirationHours = Number.isInteger(settingsByKey.offer_expiration_hours) && settingsByKey.offer_expiration_hours > 0
        ? settingsByKey.offer_expiration_hours
        : 24;

      if (Number(neg.counter_rounds_used) >= maximumRounds) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: `Maximum negotiation rounds (${maximumRounds}) reached. Please accept or decline the last offer.`,
        });
      }

      newStatus = "countered";
      nextOfferedPrice = numCounter;
      actionType = "counter_offer";
      counterRound += 1;

      const newExpiresAt = new Date(Date.now() + expirationHours * 60 * 60 * 1000);

      await connection.query(
        `UPDATE negotiations
         SET status = 'countered',
             current_offered_price = ?,
             last_action_by = ?,
             counter_rounds_used = ?,
             expires_at = ?,
             updated_at = NOW()
         WHERE negotiation_id = ?`,
        [numCounter, isGardener ? "gardener" : "buyer", counterRound, newExpiresAt, negotiationId]
      );

      await connection.query(
        `INSERT INTO notifications (user_id, title, message, notification_type)
         VALUES (?, 'Counter-Offer Received', ?, 'negotiation')`,
        [
          recipientId,
          `${isGardener ? "Gardener" : "Buyer"} counter-offered ৳${numCounter}/${neg.unit} for ${neg.requested_quantity} ${neg.unit} of ${neg.product_name}.`,
        ]
      );
    }

    // Insert history message
    await connection.query(
      `INSERT INTO negotiation_messages (
        negotiation_id, sender_user_id, offered_unit_price, requested_quantity,
        message_text, action_type, counter_round
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        negotiationId,
        userId,
        nextOfferedPrice,
        neg.requested_quantity,
        message?.trim() || `${action.toUpperCase()}: ৳${nextOfferedPrice}/${neg.unit}`,
        actionType,
        counterRound,
      ]
    );

    await connection.commit();

    const updatedPayload = {
      negotiation_id: negotiationId,
      product_id: neg.product_id,
      product_name: neg.product_name,
      status: newStatus,
      current_offered_price: nextOfferedPrice,
      last_action_by: isGardener ? "gardener" : "buyer",
      action,
    };

    emitToUser(neg.buyer_user_id, "negotiation:updated", updatedPayload);
    emitToUser(neg.gardener_user_id, "negotiation:updated", updatedPayload);

    return res.status(200).json({
      success: true,
      message: `Negotiation ${action}ed successfully.`,
      data: updatedPayload,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Respond to Offer Error:", error);
    return res.status(500).json({ success: false, message: error.message || "Failed to respond to offer." });
  } finally {
    if (connection) connection.release();
  }
};

// 3. Convert Accepted Negotiation to an Order at Locked Negotiated Price
const convertToOrder = async (req, res) => {
  let connection;
  try {
    const buyerId = getUserId(req.user);
    const negotiationId = Number(req.params.negotiationId || req.params.id);
    const {
      pickup_preference,
      payment_method = "cash_on_pickup",
      order_notes,
    } = req.body;
    if (!["cash_on_pickup", "bkash_manual", "nagad_manual"].includes(payment_method)) {
      return res.status(400).json({ success: false, message: "Invalid self-pickup payment method." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [negs] = await connection.query(
      `SELECT n.*, p.product_name, p.unit, p.quantity_available, p.quantity_reserved,
              p.price as original_price, p.harvest_date, p.availability, p.deleted_at,
              p.gardener_user_id
       FROM negotiations n
       JOIN products p ON n.product_id = p.product_id
       WHERE n.negotiation_id = ? AND n.buyer_user_id = ? FOR UPDATE`,
      [negotiationId, buyerId]
    );

    if (negs.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Accepted negotiation not found." });
    }

    const neg = negs[0];

    if (neg.status !== "accepted") {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Cannot checkout: negotiation status is ${neg.status}, must be accepted.`,
      });
    }

    if (neg.converted_order_id) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "This negotiated offer has already been converted into an order.",
      });
    }

    const reqQty = Number(neg.requested_quantity);
    if (
      neg.deleted_at ||
      neg.availability !== "available" ||
      reqQty > Number(neg.quantity_available) - Number(neg.quantity_reserved)
    ) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Stock has been depleted. Only ${Math.max(0, Number(neg.quantity_available) - Number(neg.quantity_reserved))} ${neg.unit} available.`,
      });
    }

    const agreedUnitPrice = Number(neg.accepted_unit_price || neg.current_offered_price);
    const itemTotal = agreedUnitPrice * reqQty;
    const totalAmount = itemTotal;

    const [commissionSettings] = await connection.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'platform_commission_rate'",
    );
    const commissionRate = commissionSettings.length ? Number(commissionSettings[0].setting_value) : 5.00;
    // Negotiated orders use the agreed price as their order total. Their
    // commission is accrued from this rate snapshot only after pickup completes.
    const commissionAmount = 0;
    const gardenerEarnings = 0;

    const orderNumber = `ORD-NEG-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    // 1. Insert order with locked negotiated price
    const [orderResult] = await connection.query(
      `INSERT INTO orders (
        buyer_user_id, gardener_user_id, order_number, subtotal, total_amount,
        order_status, payment_method, pickup_preference, platform_commission_rate,
        platform_commission_amount, gardener_earnings, order_notes, negotiation_id
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`,
      [
        buyerId,
        neg.gardener_user_id,
        orderNumber,
        itemTotal,
        totalAmount,
        payment_method,
        pickup_preference || "Standard Rooftop Pickup",
        commissionRate,
        commissionAmount,
        gardenerEarnings,
        order_notes || `Placed from accepted price negotiation (#NEG-${negotiationId})`,
        negotiationId,
      ]
    );

    const orderId = orderResult.insertId;

    // 2. Insert order item snapshot with negotiated unit price
    await connection.query(
      `INSERT INTO order_items (
        order_id, product_id, product_name_snapshot, unit_price_snapshot,
        quantity, line_total, negotiation_id, unit_snapshot, harvest_date_snapshot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        neg.product_id,
        `${neg.product_name} (Agreed Price)`,
        agreedUnitPrice,
        reqQty,
        itemTotal,
        negotiationId,
        neg.unit,
        neg.harvest_date,
      ]
    );

    // 3. Reserve product inventory until pickup is verified or the order is cancelled.
    await connection.query(
      "UPDATE products SET quantity_reserved = quantity_reserved + ? WHERE product_id = ?",
      [reqQty, neg.product_id]
    );

    // 4. Log inventory reservation.
    await connection.query(
      `INSERT INTO inventory_logs (
        product_id, gardener_user_id, changed_by_user_id, reference_order_id,
        quantity_before, quantity_after, quantity_delta, reserved_before, reserved_after,
        change_type, reason
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'reserved', ?)`,
      [
        neg.product_id,
        neg.gardener_user_id,
        buyerId,
        orderId,
        neg.quantity_available,
        neg.quantity_available,
        neg.quantity_reserved,
        Number(neg.quantity_reserved) + reqQty,
        `Purchased via Price Negotiation #NEG-${negotiationId}`,
      ]
    );

    // 5. Audit order history
    await connection.query(
      `INSERT INTO order_status_history (order_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, NULL, 'pending', 'Order placed from accepted negotiation offer')`,
      [orderId, buyerId]
    );

    // 7. Create payment ledger entry.
    if (totalAmount > 0) {
      await connection.query(
        `INSERT INTO payments (
          order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status
        ) VALUES (?, ?, ?, ?, ?, 'pending')`,
        [orderId, buyerId, neg.gardener_user_id, totalAmount, payment_method]
      );
    }

    // 8. Mark negotiation as converted_to_order
    await connection.query(
      `UPDATE negotiations
       SET status = 'converted_to_order', converted_order_id = ?, updated_at = NOW()
       WHERE negotiation_id = ?`,
      [orderId, negotiationId]
    );

    // 9. Notifications
    await connection.query(
      `INSERT INTO notifications (user_id, title, message, notification_type, related_order_id)
       VALUES (?, 'New Negotiated Order Placed! 🎉', ?, 'order', ?)`,
      [
        neg.gardener_user_id,
        `Buyer finalized order ${orderNumber} for ${reqQty} ${neg.unit} of ${neg.product_name} at agreed ৳${agreedUnitPrice}/${neg.unit}.`,
        orderId,
      ]
    );

    await connection.commit();

    // Broadcast live stock & order events
    broadcast("product:stock_updated", {
      product_id: neg.product_id,
      quantity_available: Number(neg.quantity_available) - Number(neg.quantity_reserved) - reqQty,
      availability: Number(neg.quantity_available) - Number(neg.quantity_reserved) - reqQty <= 0 ? "unavailable" : "available",
    });

    emitToUser(neg.gardener_user_id, "order:created", {
      order_id: orderId,
      order_number: orderNumber,
      total_amount: totalAmount,
    });

    emitToAdmin("admin:order_activity", {
      order_id: orderId,
      order_number: orderNumber,
      total_amount: totalAmount,
    });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully at negotiated price!",
      order_id: orderId,
      order_number: orderNumber,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Convert Negotiation to Order Error:", error);
    return res.status(500).json({ success: false, message: error.message || "Failed to create order from offer." });
  } finally {
    if (connection) connection.release();
  }
};

// 4. Get buyer's negotiations
const getBuyerNegotiations = async (req, res) => {
  try {
    const buyerId = getUserId(req.user);
    const query = `
      SELECT n.*, p.product_name, p.unit, p.price as original_price, p.quantity_available,
             pi.image_path as image_url, u.full_name as gardener_name, gp.general_area
      FROM negotiations n
      JOIN products p ON n.product_id = p.product_id
      JOIN users u ON n.gardener_user_id = u.user_id
      LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
      LEFT JOIN (
        SELECT product_id, image_path FROM product_images WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
      ) pi ON p.product_id = pi.product_id
      WHERE n.buyer_user_id = ?
      ORDER BY n.updated_at DESC
    `;

    const [rows] = await db.query(query, [buyerId]);
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    console.error("Get Buyer Negotiations Error:", error);
    return res.status(500).json({ success: false, message: "Could not load negotiations." });
  }
};

// 5. Get gardener's incoming negotiations
const getGardenerNegotiations = async (req, res) => {
  try {
    const gardenerId = getUserId(req.user);
    const query = `
      SELECT n.*, p.product_name, p.unit, p.price as original_price, p.quantity_available,
             pi.image_path as image_url, u.full_name as buyer_name, bp.phone as buyer_phone
      FROM negotiations n
      JOIN products p ON n.product_id = p.product_id
      JOIN users u ON n.buyer_user_id = u.user_id
      LEFT JOIN buyer_profiles bp ON bp.user_id = u.user_id
      LEFT JOIN (
        SELECT product_id, image_path FROM product_images WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
      ) pi ON p.product_id = pi.product_id
      WHERE n.gardener_user_id = ?
      ORDER BY n.updated_at DESC
    `;

    const [rows] = await db.query(query, [gardenerId]);
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    console.error("Get Gardener Negotiations Error:", error);
    return res.status(500).json({ success: false, message: "Could not load negotiations." });
  }
};

// 6. Get negotiation details & conversation thread
const getAdminNegotiations = async (req, res) => {
  try {
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;
    const [negotiations] = await db.query(
      "SELECT n.negotiation_id, n.product_id, p.product_name, n.buyer_user_id, bu.full_name AS buyer_name, n.gardener_user_id, gu.full_name AS gardener_name, n.requested_quantity, n.original_unit_price, n.current_offered_price, n.status, n.last_action_by, n.counter_rounds_used, n.expires_at, n.created_at, n.updated_at FROM negotiations n JOIN products p ON p.product_id = n.product_id JOIN users bu ON bu.user_id = n.buyer_user_id JOIN users gu ON gu.user_id = n.gardener_user_id ORDER BY n.updated_at DESC LIMIT ?",
      [limit],
    );
    return res.status(200).json({ success: true, data: negotiations });
  } catch (error) {
    console.error("Get Admin Negotiations Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load negotiation activity." });
  }
};

const getNegotiationDetails = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const negotiationId = Number(req.params.negotiationId || req.params.id);

    const [rows] = await db.query(
      `SELECT n.*, p.product_name, p.unit, p.price as original_price, p.quantity_available,
              p.quantity_reserved, p.allow_negotiation,
              bu.full_name as buyer_name, gu.full_name as gardener_name,
              pi.image_path as image_url
       FROM negotiations n
       JOIN products p ON n.product_id = p.product_id
       JOIN users bu ON n.buyer_user_id = bu.user_id
       JOIN users gu ON n.gardener_user_id = gu.user_id
       LEFT JOIN (
         SELECT product_id, image_path FROM product_images WHERE is_primary = 1 OR image_id IN (SELECT MIN(image_id) FROM product_images GROUP BY product_id)
       ) pi ON p.product_id = pi.product_id
       WHERE n.negotiation_id = ?`,
      [negotiationId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Negotiation not found." });
    }

    const negotiation = rows[0];
    if (negotiation.buyer_user_id !== userId && negotiation.gardener_user_id !== userId && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Unauthorized." });
    }

    const [messages] = await db.query(
      `SELECT nm.*, u.full_name as sender_name, u.role as sender_role
       FROM negotiation_messages nm
       JOIN users u ON nm.sender_user_id = u.user_id
       WHERE nm.negotiation_id = ?
       ORDER BY nm.created_at ASC`,
      [negotiationId]
    );

    return res.status(200).json({
      success: true,
      data: {
        ...negotiation,
        messages,
      },
    });
  } catch (error) {
    console.error("Get Negotiation Details Error:", error);
    return res.status(500).json({ success: false, message: "Could not load negotiation details." });
  }
};

module.exports = {
  createOffer,
  respondToOffer,
  convertToOrder,
  getBuyerNegotiations,
  getGardenerNegotiations,
  getAdminNegotiations,
  getNegotiationDetails,
};
