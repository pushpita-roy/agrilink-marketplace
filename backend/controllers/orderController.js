const db = require("../config/db");
const CartModel = require("../models/cartModel");
const { emitToUser, emitToAdmin, broadcast } = require("../services/socketService");
const {
  createPickupOtp,
  verifyPickupOtp,
  decryptPickupOtp,
} = require("../services/pickupOtpService");
const writeActivityLog = require("../services/activityLog");
const calculateOrderCommission = require("../services/orderCommission");

const getUserId = (user) => user.userId || user.user_id || user.id;

function addBuyerPickupOtp(order, isBuyer) {
  if (isBuyer && order.order_status === "ready_for_pickup") {
    order.pickup_otp = decryptPickupOtp(
      order.pickup_otp_ciphertext,
      order.pickup_otp_nonce,
      order.pickup_otp_auth_tag,
    );
  }
  delete order.pickup_otp_ciphertext;
  delete order.pickup_otp_nonce;
  delete order.pickup_otp_auth_tag;
  delete order.pickup_otp_hash;
  delete order.pickup_otp_attempts;
}

// 1. Add product to buyer cart
exports.addToCart = async (req, res) => {
  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({
        success: false,
        message: "Only buyers can add products to cart.",
      });
    }

    const buyerId = getUserId(req.user);
    const productId = Number(req.body.product_id);
    const quantity = parseFloat(req.body.quantity);

    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      isNaN(quantity) ||
      quantity <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid product ID and positive quantity are required.",
      });
    }

    const [products] = await db.query(
      `SELECT product_id, quantity_available, quantity_reserved, availability, min_purchase_qty, max_purchase_qty
       FROM products WHERE product_id = ? AND deleted_at IS NULL`,
      [productId],
    );

    if (products.length === 0 || products[0].availability !== "available") {
      return res.status(404).json({
        success: false,
        message: "Product is not available.",
      });
    }

    const product = products[0];
    if (product.min_purchase_qty && quantity < parseFloat(product.min_purchase_qty)) {
      return res.status(400).json({
        success: false,
        message: `Minimum order quantity is ${product.min_purchase_qty}.`,
      });
    }
    if (product.max_purchase_qty && quantity > parseFloat(product.max_purchase_qty)) {
      return res.status(400).json({
        success: false,
        message: `Maximum purchase limit is ${product.max_purchase_qty}.`,
      });
    }

    let cart = await CartModel.getCartByBuyerId(buyerId);

    if (!cart) {
      const [result] = await db.query(
        "INSERT INTO carts (buyer_user_id) VALUES (?)",
        [buyerId],
      );
      cart = { cart_id: result.insertId };
    }

    const [existing] = await db.query(
      `SELECT quantity FROM cart_items
       WHERE cart_id = ? AND product_id = ?`,
      [cart.cart_id, productId],
    );

    const currentQuantity = existing.length ? parseFloat(existing[0].quantity) : 0;

    if (currentQuantity + quantity >
        parseFloat(product.quantity_available) - parseFloat(product.quantity_reserved)) {
      return res.status(400).json({
        success: false,
        message: `Requested quantity exceeds available stock (${Math.max(0, parseFloat(product.quantity_available) - parseFloat(product.quantity_reserved))}).`,
      });
    }

    await CartModel.addItem(cart.cart_id, productId, quantity);

    return res.status(200).json({
      success: true,
      message: "Produce added to basket successfully.",
    });
  } catch (error) {
    console.error("Add To Cart Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not add product to cart.",
    });
  }
};

// 2. Multi-gardener self-pickup checkout with commission calculation
exports.checkout = async (req, res) => {
  let connection;

  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({
        success: false,
        message: "Only buyers can place orders.",
      });
    }

    const buyerId = getUserId(req.user);
    const {
      pickup_preference,
      order_notes,
      payment_method = "cash_on_pickup",
      coupon_code,
    } = req.body;

    if (!["cash_on_pickup", "bkash_manual", "nagad_manual"].includes(payment_method)) {
      return res.status(400).json({
        success: false,
        message: "Choose cash on pickup, bKash manual payment, or Nagad manual payment.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [carts] = await connection.query(
      "SELECT cart_id FROM carts WHERE buyer_user_id = ?",
      [buyerId],
    );

    if (!carts.length) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Cart not found.",
      });
    }

    const cartId = carts[0].cart_id;

    const [items] = await connection.query(
      `SELECT
         ci.product_id,
         ci.quantity,
         p.product_name,
         p.price,
         p.quantity_available,
         p.quantity_reserved,
         p.gardener_user_id,
         p.availability,
         p.bulk_pricing,
         p.unit,
         p.harvest_date
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.product_id
       WHERE ci.cart_id = ? AND p.deleted_at IS NULL
       FOR UPDATE`,
      [cartId],
    );

    if (!items.length) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Your cart is empty.",
      });
    }

    // Validate stock and product availability
    for (const item of items) {
      if (
        item.availability !== "available" ||
        parseFloat(item.quantity) >
          parseFloat(item.quantity_available) - parseFloat(item.quantity_reserved)
      ) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${item.product_name}. Available: ${item.quantity_available}`,
        });
      }
    }

    // Platform commission rate
    const [settings] = await connection.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'platform_commission_rate'",
    );
    const commissionRate = settings.length ? parseFloat(settings[0].setting_value) : 5.0;

    // Validate Coupon if supplied
    let couponDiscount = 0;
    let couponRecord = null;
    if (coupon_code) {
      if (typeof coupon_code !== "string" || coupon_code.trim().length > 50) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Invalid coupon code." });
      }
      const [cpRows] = await connection.query(
        `SELECT * FROM coupons 
         WHERE coupon_code = ? AND is_active = 1 
           AND (valid_from IS NULL OR valid_from <= NOW())
           AND (valid_until IS NULL OR valid_until >= NOW())
           AND (usage_limit IS NULL OR times_used < usage_limit)
         FOR UPDATE`,
        [coupon_code.trim().toUpperCase()]
      );
      if (cpRows.length > 0) {
        couponRecord = cpRows[0];
      } else {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "Coupon is invalid, expired, or no longer available." });
      }
    }

    // Group products by gardener
    const groupedItems = {};
    for (const item of items) {
      const gardenerId = item.gardener_user_id;
      if (!groupedItems[gardenerId]) groupedItems[gardenerId] = [];
      groupedItems[gardenerId].push(item);
    }

    const createdOrders = [];
    const gardenerIds = Object.keys(groupedItems);
    let couponApplied = false;

    for (const gardenerId of gardenerIds) {
      const gardenerItems = groupedItems[gardenerId];

      let gardenerSubtotal = 0;
      for (const it of gardenerItems) {
        let unitPrice = parseFloat(it.price);
        // Check bulk pricing tier
        if (it.bulk_pricing) {
          try {
            const tiers = typeof it.bulk_pricing === "string" ? JSON.parse(it.bulk_pricing) : it.bulk_pricing;
            if (Array.isArray(tiers)) {
              for (const tier of tiers) {
                if (parseFloat(it.quantity) >= parseFloat(tier.min_qty)) {
                  unitPrice = parseFloat(tier.unit_price);
                }
              }
            }
          } catch (e) {
            // ignore JSON parse fallback
          }
        }
        it.appliedPrice = unitPrice;
        gardenerSubtotal += unitPrice * parseFloat(it.quantity);
      }

      // Calculate order discount if coupon applies
      let orderDiscount = 0;
      if (!couponApplied && couponRecord &&
          gardenerSubtotal >= parseFloat(couponRecord.min_purchase_amount || 0)) {
        if (couponRecord.discount_type === "percentage") {
          orderDiscount = (gardenerSubtotal * parseFloat(couponRecord.discount_value)) / 100;
          if (couponRecord.max_discount_amount && orderDiscount > parseFloat(couponRecord.max_discount_amount)) {
            orderDiscount = parseFloat(couponRecord.max_discount_amount);
          }
        } else {
          orderDiscount = Math.min(gardenerSubtotal, parseFloat(couponRecord.discount_value));
        }
        couponApplied = orderDiscount > 0;
      }

      const totalAmount = Math.max(0, gardenerSubtotal - orderDiscount);
      // Persist the rate snapshot now, then accrue the commission only after
      // the gardener verifies self-pickup and the order becomes completed.
      const commissionAmount = 0;
      const gardenerEarnings = 0;

      const orderNumber = "ORD-" + Date.now() + "-" + Math.floor(1000 + Math.random() * 9000);

      const [orderResult] = await connection.query(
        `INSERT INTO orders (
          buyer_user_id,
          gardener_user_id,
          order_number,
          subtotal,
          total_amount,
          order_status,
          payment_method,
          pickup_preference,
          platform_commission_rate,
          platform_commission_amount,
          gardener_earnings,
          order_notes,
          discount_amount,
          coupon_code
        ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          buyerId,
          gardenerId,
          orderNumber,
          gardenerSubtotal,
          totalAmount,
          payment_method,
          pickup_preference || "Standard Rooftop Pickup",
          commissionRate,
          commissionAmount,
          gardenerEarnings,
          order_notes || null,
          orderDiscount,
          couponRecord ? couponRecord.coupon_code : null,
        ],
      );

      const orderId = orderResult.insertId;

      // Status history entry
      await connection.query(
        `INSERT INTO order_status_history
         (order_id, changed_by_user_id, old_status, new_status, note)
         VALUES (?, ?, NULL, 'pending', ?)`,
        [orderId, buyerId, "Buyer initiated order checkout"],
      );

      // Order items & stock deduction with inventory audit logs
      for (const item of gardenerItems) {
        const itemLineTotal = item.appliedPrice * parseFloat(item.quantity);

        await connection.query(
          `INSERT INTO order_items (
            order_id,
            product_id,
            product_name_snapshot,
            unit_price_snapshot,
            quantity,
            line_total,
            unit_snapshot,
            harvest_date_snapshot
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.product_id,
            item.product_name,
            item.appliedPrice,
            item.quantity,
            itemLineTotal,
            item.unit,
            item.harvest_date,
          ],
        );

        await connection.query(
          `UPDATE products SET quantity_reserved = quantity_reserved + ?
           WHERE product_id = ?`,
          [item.quantity, item.product_id],
        );

        await connection.query(
          `INSERT INTO inventory_logs
           (product_id, gardener_user_id, changed_by_user_id, reference_order_id,
            quantity_before, quantity_after, quantity_delta, reserved_before, reserved_after,
            change_type, reason)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'reserved', ?)`,
          [
            item.product_id,
            gardenerId,
            buyerId,
            orderId,
            item.quantity_available,
            item.quantity_available,
            item.quantity_reserved,
            parseFloat(item.quantity_reserved) + parseFloat(item.quantity),
            `Checkout Order ${orderNumber}`,
          ]
        );
      }

      if (totalAmount > 0) {
        await connection.query(
          `INSERT INTO payments
           (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status)
           VALUES (?, ?, ?, ?, ?, 'pending')`,
          [orderId, buyerId, gardenerId, totalAmount, payment_method],
        );
      }

      // Record coupon redemption if applicable
      if (couponRecord && orderDiscount > 0) {
        await connection.query(
          `INSERT INTO coupon_redemptions (coupon_id, user_id, order_id, discount_applied)
           VALUES (?, ?, ?, ?)`,
          [couponRecord.coupon_id, buyerId, orderId, orderDiscount]
        );
        await connection.query(
          "UPDATE coupons SET times_used = times_used + 1 WHERE coupon_id = ?",
          [couponRecord.coupon_id]
        );
      }

      // Gardener notification
      await connection.query(
        `INSERT INTO notifications
         (user_id, title, message, notification_type, related_order_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          gardenerId,
          "New Order Received",
          `You received a self-pickup order: ${orderNumber}`,
          "new_order",
          orderId,
        ],
      );

      createdOrders.push({
        order_id: orderId,
        order_number: orderNumber,
        total_amount: totalAmount,
        gardener_id: gardenerId,
        delivery_type: "self_pickup",
      });
    }

    if (couponRecord && !couponApplied) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Your cart does not meet this coupon's minimum purchase requirement." });
    }

    // Clear cart after checkout
    await CartModel.clearCart(cartId, connection);

    await connection.commit();

    createdOrders.forEach((order) => {
      const payload = { ...order, order_status: "pending", event: "created" };
      emitToUser(order.gardener_id, "order:new", payload);
      emitToUser(buyerId, "order:updated", payload);
      emitToUser(order.gardener_id, "notification:new", {
        title: "New order received",
        message: `Order ${order.order_number} is waiting for review.`,
        notification_type: "new_order",
        related_order_id: order.order_id,
      });
      emitToAdmin("admin:order_activity", payload);
    });

    broadcast("inventory:changed", { event: "purchase", orders: createdOrders });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully.",
      orders: createdOrders.map((o) => o.order_number),
      orderDetails: createdOrders,
      firstOrderNumber: createdOrders[0]?.order_number,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Checkout Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not complete checkout.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// 3. Buyer's order history
exports.getBuyerOrders = async (req, res) => {
  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({
        success: false,
        message: "Only buyers can view this information.",
      });
    }

    const buyerId = getUserId(req.user);

    const [orders] = await db.query(
      `SELECT
         o.*,
         u.full_name AS gardener_name,
         EXISTS (
           SELECT 1 FROM reviews r
           WHERE r.order_id = o.order_id AND r.reviewer_user_id = ?
             AND r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'
         ) AS buyer_reviewed_gardener,
         gp.general_area AS gardener_area,
         gp.pickup_information,
         gp.phone AS gardener_phone
       FROM orders o
       JOIN users u ON o.gardener_user_id = u.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
       WHERE o.buyer_user_id = ?
       ORDER BY o.created_at DESC`,
      [buyerId, buyerId],
    );

    for (const order of orders) {
      const [items] = await db.query(
        `SELECT
           order_item_id,
           product_id,
           product_name_snapshot AS product_name,
           unit_price_snapshot AS price,
           quantity,
           line_total
         FROM order_items
         WHERE order_id = ?`,
        [order.order_id],
      );
      order.items = items;
      addBuyerPickupOtp(order, true);
    }

    return res.status(200).json({
      success: true,
      count: orders.length,
      data: orders,
    });
  } catch (error) {
    console.error("Buyer Orders Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load buyer orders.",
    });
  }
};

// 4. Gardener's incoming orders
exports.getGardenerOrders = async (req, res) => {
  try {
    if (req.user.role !== "gardener") {
      return res.status(403).json({
        success: false,
        message: "Only gardeners can view this information.",
      });
    }

    const gardenerId = getUserId(req.user);

    const [orders] = await db.query(
      `SELECT
         o.*,
         u.full_name AS buyer_name,
         bp.general_area AS buyer_area,
         bp.phone AS buyer_phone
       FROM orders o
       JOIN users u ON o.buyer_user_id = u.user_id
       LEFT JOIN buyer_profiles bp ON bp.user_id = u.user_id
       WHERE o.gardener_user_id = ?
       ORDER BY o.created_at DESC`,
      [gardenerId],
    );

    for (const order of orders) {
      const [items] = await db.query(
        `SELECT
           order_item_id,
           product_id,
           product_name_snapshot AS product_name,
           unit_price_snapshot AS price,
           quantity,
           line_total
         FROM order_items
         WHERE order_id = ?`,
        [order.order_id],
      );
      order.items = items;
      addBuyerPickupOtp(order, false);
    }

    return res.status(200).json({
      success: true,
      count: orders.length,
      data: orders,
    });
  } catch (error) {
    console.error("Gardener Orders Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load gardener orders.",
    });
  }
};

// 5. Update complete order status (13 states supported)
exports.updateOrderStatus = async (req, res) => {
  let connection;

  try {
    const userId = getUserId(req.user);
    const orderId = Number(req.params.orderId);
    const {
      status,
      order_status,
      note,
      cancellation_reason,
      estimated_prep_time,
      pickup_otp,
    } = req.body;

    const newStatus = status || order_status;

    const allowedTransitions = {
      pending: ["accepted", "declined", "cancelled"],
      accepted: ["preparing", "preparing_harvest", "ready_for_pickup", "cancelled"],
      preparing: ["preparing_harvest", "ready_for_pickup", "cancelled"],
      preparing_harvest: ["ready_for_pickup", "cancelled"],
      ready_for_pickup: ["completed", "cancelled", "no_show"],
      completed: ["disputed"],
      disputed: ["refunded", "completed"],
      cancelled: [],
      declined: [],
      no_show: [],
      refunded: [],
    };

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      !Object.prototype.hasOwnProperty.call(allowedTransitions, newStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID or unsupported status.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT order_id, buyer_user_id, gardener_user_id, order_status, order_number, total_amount,
              platform_commission_rate, platform_commission_amount, gardener_earnings,
              commission_calculated_at, payment_status, pickup_slot_id,
              pickup_otp_hash, pickup_otp_attempts, pickup_otp_expires_at
       FROM orders
       WHERE order_id = ?
       FOR UPDATE`,
      [orderId],
    );

    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Order not found.",
      });
    }

    const order = orders[0];

    // Authorization: gardener, buyer (for cancel or dispute), or admin
    const isAdmin = req.user.role === "admin";
    const isGardener = order.gardener_user_id === userId;
    const isBuyer = order.buyer_user_id === userId;

    if (!isAdmin) {
      if (isBuyer) {
        if (!["cancelled", "disputed"].includes(newStatus)) {
          await connection.rollback();
          return res.status(403).json({ success: false, message: "Buyers can only cancel, confirm receipt, or dispute orders." });
        }
      } else if (!isGardener) {
        await connection.rollback();
        return res.status(403).json({ success: false, message: "Unauthorized to update this order." });
      }

    }

    if (!allowedTransitions[order.order_status]?.includes(newStatus)) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Cannot transition order from '${order.order_status}' to '${newStatus}'.`,
      });
    }

    if (newStatus === "completed") {
      if (!isGardener) {
        await connection.rollback();
        return res.status(403).json({
          success: false,
          message: "Only the gardener can verify pickup and complete this order.",
        });
      }
      if (order.payment_status !== "confirmed") {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: "Confirm payment before completing the pickup.",
        });
      }
      const [otpAttemptSettings] = await connection.query(
        "SELECT setting_value FROM platform_settings WHERE setting_key = 'pickup_otp_max_attempts'",
      );
      const configuredAttempts = Number(otpAttemptSettings[0]?.setting_value);
      const maximumOtpAttempts = Number.isInteger(configuredAttempts) && configuredAttempts > 0 ? configuredAttempts : 5;
      if (
        !order.pickup_otp_hash ||
        !order.pickup_otp_expires_at ||
        new Date(order.pickup_otp_expires_at).getTime() <= Date.now() ||
        Number(order.pickup_otp_attempts) >= maximumOtpAttempts
      ) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: "The pickup code is missing, expired, or locked. Contact the buyer before completing the order.",
        });
      }
      if (!verifyPickupOtp(pickup_otp, order.pickup_otp_hash)) {
        await connection.query(
          `UPDATE orders SET pickup_otp_attempts = pickup_otp_attempts + 1
           WHERE order_id = ? AND pickup_otp_attempts < ?`,
          [orderId, maximumOtpAttempts],
        );
        await connection.commit();
        return res.status(400).json({ success: false, message: "Pickup code is incorrect." });
      }
      await connection.query(
        `UPDATE orders
         SET pickup_verified_at = NOW(), pickup_otp_ciphertext = NULL,
             pickup_otp_nonce = NULL, pickup_otp_auth_tag = NULL, pickup_otp_hash = NULL
         WHERE order_id = ?`,
        [orderId],
      );
    }

    if (newStatus === "ready_for_pickup") {
      const pickupOtp = createPickupOtp();
      const [settings] = await connection.query(
        "SELECT setting_value FROM platform_settings WHERE setting_key = 'pickup_otp_expiration_minutes'",
      );
      const expirationMinutes = Math.max(
        1,
        Number(settings[0]?.setting_value) || 30,
      );
      await connection.query(
        `UPDATE orders
         SET pickup_otp_ciphertext = ?, pickup_otp_nonce = ?, pickup_otp_auth_tag = ?,
             pickup_otp_hash = ?, pickup_otp_issued_at = NOW(),
             pickup_otp_expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE),
             pickup_otp_attempts = 0, pickup_verified_at = NULL
         WHERE order_id = ?`,
        [
          pickupOtp.ciphertext,
          pickupOtp.nonce,
          pickupOtp.authTag,
          pickupOtp.hash,
          expirationMinutes,
          orderId,
        ],
      );
    }

    // If declining or cancelling, restore product stock and log audit
    if (newStatus === "declined" || newStatus === "cancelled" || newStatus === "no_show") {
      const [items] = await connection.query(
        "SELECT product_id, quantity FROM order_items WHERE order_id = ?",
        [orderId]
      );
      for (const item of items) {
        if (item.product_id) {
          const [pCurrent] = await connection.query(
            "SELECT quantity_available, quantity_reserved, gardener_user_id FROM products WHERE product_id = ? FOR UPDATE",
            [item.product_id]
          );
          if (!pCurrent.length) continue;
          const product = pCurrent[0];
          const reservedBefore = Number(product.quantity_reserved);
          if (reservedBefore < Number(item.quantity)) {
            throw new Error("Reserved stock is inconsistent; order cancellation was stopped.");
          }
          const reservedAfter = reservedBefore - Number(item.quantity);

          await connection.query(
            "UPDATE products SET quantity_reserved = ?, availability = 'available' WHERE product_id = ?",
            [reservedAfter, item.product_id]
          );

          await connection.query(
            `INSERT INTO inventory_logs
             (product_id, gardener_user_id, changed_by_user_id, reference_order_id,
              quantity_before, quantity_after, quantity_delta, reserved_before, reserved_after,
              change_type, reason)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'restored', ?)`,
            [
              item.product_id,
              product.gardener_user_id,
              userId,
              orderId,
              product.quantity_available,
              product.quantity_available,
              reservedBefore,
              reservedAfter,
              `Order ${order.order_number} ${newStatus}: ${cancellation_reason || note || "Cancelled"}`,
            ]
          );
        }
      }
    }

    if (["completed", "cancelled", "declined", "no_show"].includes(newStatus) && order.pickup_slot_id) {
      const [released] = await connection.query(
        "UPDATE pickup_slots SET reserved_count = reserved_count - 1 WHERE pickup_slot_id = ? AND reserved_count > 0",
        [order.pickup_slot_id],
      );
      if (released.affectedRows !== 1) throw new Error("Pickup slot reservation is inconsistent; the order transition was stopped.");
    }

    if (newStatus === "completed") {
      const [items] = await connection.query(
        "SELECT product_id, quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL",
        [orderId],
      );
      for (const item of items) {
        const [products] = await connection.query(
          `SELECT quantity_available, quantity_reserved, gardener_user_id
           FROM products WHERE product_id = ? FOR UPDATE`,
          [item.product_id],
        );
        if (!products.length || Number(products[0].quantity_reserved) < Number(item.quantity)) {
          throw new Error("Reserved stock is inconsistent; order completion was stopped.");
        }
        const product = products[0];
        const quantity = Number(item.quantity);
        const quantityAfter = Number(product.quantity_available) - quantity;
        const reservedAfter = Number(product.quantity_reserved) - quantity;
        await connection.query(
          `UPDATE products
           SET quantity_available = ?, quantity_reserved = ?, quantity_sold = quantity_sold + ?
           WHERE product_id = ?`,
          [quantityAfter, reservedAfter, quantity, item.product_id],
        );
        await connection.query(
          `INSERT INTO inventory_logs
           (product_id, gardener_user_id, changed_by_user_id, reference_order_id,
            quantity_before, quantity_after, quantity_delta, reserved_before, reserved_after,
            change_type, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sold', ?)`,
          [
            item.product_id,
            product.gardener_user_id,
            userId,
            orderId,
            product.quantity_available,
            quantityAfter,
            -quantity,
            product.quantity_reserved,
            reservedAfter,
            `Order ${order.order_number} completed`,
          ],
        );
      }
    }

    if (["declined", "cancelled", "no_show"].includes(newStatus)) {
      await connection.query(
        `UPDATE orders
         SET pickup_otp_ciphertext = NULL, pickup_otp_nonce = NULL,
             pickup_otp_auth_tag = NULL, pickup_otp_hash = NULL
         WHERE order_id = ?`,
        [orderId],
      );
    }

    // Record the order-level commission exactly once, after pickup succeeds.
    // The order's stored rate preserves the terms shown at checkout.
    if (newStatus === "completed") {
      const financials = order.commission_calculated_at
        ? { commissionAmount: Number(order.platform_commission_amount), gardenerEarnings: Number(order.gardener_earnings) }
        : calculateOrderCommission(order.total_amount, order.platform_commission_rate);
      await connection.query(
        `UPDATE orders
         SET order_status = ?,
             cancellation_reason = COALESCE(?, cancellation_reason),
             estimated_prep_time = COALESCE(?, estimated_prep_time),
             platform_commission_amount = IF(commission_calculated_at IS NULL, ?, platform_commission_amount),
             gardener_earnings = IF(commission_calculated_at IS NULL, ?, gardener_earnings),
             commission_calculated_at = COALESCE(commission_calculated_at, NOW()),
             completed_at = COALESCE(completed_at, NOW())
         WHERE order_id = ?`,
        [newStatus, cancellation_reason || null, estimated_prep_time || null, financials.commissionAmount, financials.gardenerEarnings, orderId],
      );
    } else {
      await connection.query(
        `UPDATE orders
         SET order_status = ?,
             cancellation_reason = COALESCE(?, cancellation_reason),
             estimated_prep_time = COALESCE(?, estimated_prep_time)
         WHERE order_id = ?`,
        [newStatus, cancellation_reason || null, estimated_prep_time || null, orderId],
      );
    }

    // Record timeline history
    await connection.query(
      `INSERT INTO order_status_history
       (order_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, ?, ?, ?)`,
      [
        orderId,
        userId,
        order.order_status,
        newStatus,
        cancellation_reason ? `Reason: ${cancellation_reason}` : (note || `Status shifted to ${newStatus}`),
      ],
    );

    const recipientUserId = order.buyer_user_id === userId ? order.gardener_user_id : order.buyer_user_id;
    const formattedStatus = newStatus.replace(/_/g, " ").toUpperCase();

    await connection.query(
      `INSERT INTO notifications
       (user_id, title, message, notification_type, related_order_id)
       VALUES (?, ?, ?, ?, ?)`,
      [
        recipientUserId,
        `Order ${formattedStatus}`,
        `Order #${order.order_number} is now ${formattedStatus}.`,
        "order_update",
        orderId,
      ],
    );

    await writeActivityLog(connection, {
      actorUserId: userId,
      action: "order.status_changed",
      entityType: "order",
      entityId: orderId,
      details: { old_status: order.order_status, new_status: newStatus, actor_role: req.user.role },
    });

    await connection.commit();

    const update = {
      order_id: orderId,
      order_number: order.order_number,
      old_status: order.order_status,
      order_status: newStatus,
    };

    emitToUser(order.buyer_user_id, "order:updated", update);
    emitToUser(order.gardener_user_id, "order:updated", update);
    emitToUser(recipientUserId, "notification:new", {
      title: `Order ${formattedStatus}`,
      message: `Order #${order.order_number} status updated to ${formattedStatus}.`,
      notification_type: "order_update",
      related_order_id: orderId,
    });
    emitToAdmin("admin:order_activity", update);

    if (newStatus === "cancelled" || newStatus === "declined") {
      broadcast("inventory:changed", { event: "restocked", order_id: orderId });
    }

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully.",
      order_id: orderId,
      order_status: newStatus,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Update Order Status Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not update order status.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// 6. Get Cart
exports.getCart = async (req, res) => {
  if (req.user.role !== "buyer") {
    return res.status(403).json({
      success: false,
      message: "Only buyers can view their cart.",
    });
  }

  const buyerId = getUserId(req.user);
  let connection;
  let removedItems = [];
  let cartNotification = null;
  try {
    await db.query("INSERT IGNORE INTO carts (buyer_user_id) VALUES (?)", [buyerId]);
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [carts] = await connection.query(
      "SELECT cart_id FROM carts WHERE buyer_user_id = ? FOR UPDATE",
      [buyerId],
    );
    if (!carts.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Your cart could not be found." });
    }
    const cartId = carts[0].cart_id;

    const [unavailableItems] = await connection.query(
      `SELECT ci.cart_item_id, ci.product_id, ci.quantity, p.product_name
       FROM cart_items ci
       JOIN products p ON p.product_id = ci.product_id
       WHERE ci.cart_id = ?
         AND (p.deleted_at IS NOT NULL OR p.availability <> 'available'
              OR p.quantity_available <= COALESCE(p.quantity_reserved, 0))
       FOR UPDATE`,
      [cartId],
    );
    removedItems = unavailableItems.map((item) => ({
      product_id: item.product_id,
      product_name: item.product_name || "A product",
      quantity: Number(item.quantity),
    }));

    if (unavailableItems.length) {
      const itemIds = unavailableItems.map((item) => item.cart_item_id);
      await connection.query(
        `DELETE FROM cart_items WHERE cart_id = ? AND cart_item_id IN (${itemIds.map(() => "?").join(",")})`,
        [cartId, ...itemIds],
      );

      const names = removedItems.slice(0, 5).map((item) => item.product_name);
      const moreCount = removedItems.length - names.length;
      const productList = `${names.join(", ")}${moreCount > 0 ? ` and ${moreCount} more` : ""}`;
      const notificationMessage = `${productList} ${removedItems.length === 1 ? "was" : "were"} removed from your cart because ${removedItems.length === 1 ? "it is" : "they are"} no longer available.`;
      const [notificationResult] = await connection.query(
        `INSERT INTO notifications (user_id, title, message, notification_type, is_read)
         VALUES (?, 'Cart updated', ?, 'cart_update', 0)`,
        [buyerId, notificationMessage],
      );
      cartNotification = {
        notification_id: notificationResult.insertId,
        title: "Cart updated",
        message: notificationMessage,
        notification_type: "cart_update",
      };
    }

    const [rows] = await connection.query(
      `SELECT
        ci.cart_item_id,
        ci.product_id,
        ci.quantity,
        p.product_name,
        p.price,
        p.unit,
        GREATEST(0, p.quantity_available - p.quantity_reserved) AS quantity_available,
        p.availability,
        p.bulk_pricing,
        p.gardener_user_id,
        u.full_name AS gardener_name,
        gp.general_area,
        gp.pickup_information,
        pi.image_path
      FROM carts c
      JOIN cart_items ci ON ci.cart_id = c.cart_id
      JOIN products p ON p.product_id = ci.product_id
      JOIN users u ON u.user_id = p.gardener_user_id
      LEFT JOIN gardener_profiles gp ON gp.user_id = p.gardener_user_id
      LEFT JOIN (
        SELECT product_id, MAX(image_path) AS image_path
        FROM product_images
        WHERE is_primary = 1
        GROUP BY product_id
      ) pi ON pi.product_id = p.product_id
      WHERE c.cart_id = ? AND p.deleted_at IS NULL
      ORDER BY ci.added_at DESC`,
      [cartId],
    );

    await connection.commit();

    if (cartNotification) {
      emitToUser(buyerId, "notification:new", cartNotification);
    }

    const subtotal = rows.reduce(
      (sum, item) => sum + Number(item.price) * Number(item.quantity),
      0,
    );

    return res.status(200).json({
      success: true,
      count: rows.length,
      data: rows,
      subtotal,
      removedItems: removedItems.map(({ product_id, product_name, quantity }) => ({ product_id, product_name, quantity })),
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Get Cart Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not retrieve your cart.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// 7. Update Cart Item Quantity (+ / -)
exports.updateCartItemQuantity = async (req, res) => {
  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({ success: false, message: "Only buyers can modify cart." });
    }

    const buyerId = getUserId(req.user);
    const cartItemId = Number(req.params.cartItemId);
    const quantity = parseFloat(req.body.quantity);

    if (quantity <= 0) {
      await db.query(
        `DELETE ci FROM cart_items ci
         INNER JOIN carts c ON c.cart_id = ci.cart_id
         WHERE ci.cart_item_id = ? AND c.buyer_user_id = ?`,
        [cartItemId, buyerId],
      );
      return res.status(200).json({ success: true, message: "Item removed from cart." });
    }

    const [items] = await db.query(
      `SELECT ci.cart_item_id, p.quantity_available, p.quantity_reserved, p.product_name
       FROM cart_items ci
       INNER JOIN carts c ON c.cart_id = ci.cart_id
       INNER JOIN products p ON p.product_id = ci.product_id
       WHERE ci.cart_item_id = ? AND c.buyer_user_id = ?`,
      [cartItemId, buyerId]
    );

    if (items.length === 0) {
      return res.status(404).json({ success: false, message: "Cart item not found." });
    }

    if (quantity >
        parseFloat(items[0].quantity_available) - parseFloat(items[0].quantity_reserved)) {
      return res.status(400).json({
        success: false,
        message: `Quantity exceeds available stock (${Math.max(0, parseFloat(items[0].quantity_available) - parseFloat(items[0].quantity_reserved))}).`,
      });
    }

    await db.query("UPDATE cart_items SET quantity = ? WHERE cart_item_id = ?", [quantity, cartItemId]);

    return res.status(200).json({ success: true, message: "Cart quantity updated." });
  } catch (error) {
    console.error("Update Cart Quantity Error:", error);
    return res.status(500).json({ success: false, message: "Could not update quantity." });
  }
};

// 8. Remove item from cart
exports.removeCartItem = async (req, res) => {
  try {
    if (req.user.role !== "buyer") {
      return res.status(403).json({
        success: false,
        message: "Only buyers can modify their cart.",
      });
    }

    const buyerId = getUserId(req.user);
    const cartItemId = Number(req.params.cartItemId);

    if (!Number.isInteger(cartItemId) || cartItemId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid cart item ID.",
      });
    }

    const [result] = await db.query(
      `DELETE ci FROM cart_items ci
       INNER JOIN carts c ON c.cart_id = ci.cart_id
       WHERE ci.cart_item_id = ? AND c.buyer_user_id = ?`,
      [cartItemId, buyerId],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Cart item not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Item removed from cart.",
    });
  } catch (error) {
    console.error("Remove Cart Item Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not remove cart item.",
    });
  }
};

// 9. Single Order Details & Status History
exports.getOrderDetails = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const orderId = Number(req.params.orderId);

    const [orders] = await db.query(
      `SELECT o.*,
              bu.full_name AS buyer_name, bu.email AS buyer_email, bp.phone AS buyer_phone, bp.general_area AS buyer_area,
              gu.full_name AS gardener_name, gu.email AS gardener_email, gp.phone AS gardener_phone, gp.general_area AS gardener_area, gp.pickup_information, gp.rooftop_location
       FROM orders o
       JOIN users bu ON o.buyer_user_id = bu.user_id
       LEFT JOIN buyer_profiles bp ON bp.user_id = bu.user_id
       JOIN users gu ON o.gardener_user_id = gu.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = gu.user_id
       WHERE o.order_id = ?`,
      [orderId],
    );

    if (orders.length === 0) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];

    // Order details are limited to the two participants and platform admins.
    if (
      req.user.role !== "admin" &&
      Number(order.buyer_user_id) !== Number(userId) &&
      Number(order.gardener_user_id) !== Number(userId)
    ) {
      return res.status(403).json({ success: false, message: "Unauthorized to view this order." });
    }

    const [items] = await db.query(
      `SELECT oi.*, p.unit, pi.image_path
       FROM order_items oi
       LEFT JOIN products p ON oi.product_id = p.product_id
       LEFT JOIN (
         SELECT product_id, MAX(image_path) AS image_path FROM product_images GROUP BY product_id
       ) pi ON oi.product_id = pi.product_id
       WHERE oi.order_id = ?`,
      [orderId],
    );

    const [history] = await db.query(
      `SELECT osh.*, u.full_name AS changed_by_name, u.role AS changed_by_role
       FROM order_status_history osh
       LEFT JOIN users u ON osh.changed_by_user_id = u.user_id
       WHERE osh.order_id = ?
       ORDER BY osh.changed_at ASC`,
      [orderId],
    );

    order.items = items;
    order.history = history;
    const [paymentRows] = await db.query(
      "SELECT payment_id, amount, payment_method, payment_status, transaction_id, notes, confirmed_by_user_id, verified_at, created_at FROM payments WHERE order_id = ? ORDER BY payment_id DESC LIMIT 1",
      [orderId],
    );
    order.payment = paymentRows[0] || null;
    addBuyerPickupOtp(order, Number(order.buyer_user_id) === Number(userId));

    return res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error("Get Order Details Error:", error);
    return res.status(500).json({ success: false, message: "Could not load order details." });
  }
};

// 10. Order confirmation by Order Number or ID
exports.getOrderConfirmation = async (req, res) => {
  try {
    const { identifier } = req.params;

    const [orders] = await db.query(
      `SELECT o.*,
              gu.full_name AS gardener_name,
              gp.general_area,
              gp.rooftop_location,
              gp.pickup_information,
              gp.phone AS gardener_phone
       FROM orders o
       JOIN users gu ON o.gardener_user_id = gu.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = gu.user_id
       WHERE o.order_number = ? OR o.order_id = ?`,
      [identifier, isNaN(identifier) ? 0 : Number(identifier)],
    );

    if (orders.length === 0) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];
    if (
      req.user.role !== "admin" &&
      Number(order.buyer_user_id) !== Number(getUserId(req.user)) &&
      Number(order.gardener_user_id) !== Number(getUserId(req.user))
    ) {
      return res.status(403).json({ success: false, message: "Unauthorized to view this order." });
    }
    addBuyerPickupOtp(order, Number(order.buyer_user_id) === Number(getUserId(req.user)));

    const [items] = await db.query(
      `SELECT oi.*, p.unit
       FROM order_items oi
       LEFT JOIN products p ON oi.product_id = p.product_id
       WHERE oi.order_id = ?`,
      [order.order_id],
    );

    order.items = items;

    return res.status(200).json({ success: true, order });
  } catch (error) {
    console.error("Get Order Confirmation Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch confirmation." });
  }
};

// 11. Admin get all orders
exports.getAdminOrders = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required." });
    }

    const [orders] = await db.query(
      `SELECT o.*, 
              bu.full_name AS buyer_name,
              gu.full_name AS gardener_name,
              gp.general_area AS gardener_area,
              gp.rooftop_location,
              COUNT(oi.order_item_id) AS total_items
       FROM orders o
       JOIN users bu ON o.buyer_user_id = bu.user_id
       JOIN users gu ON o.gardener_user_id = gu.user_id
       LEFT JOIN gardener_profiles gp ON gp.user_id = gu.user_id
       LEFT JOIN order_items oi ON oi.order_id = o.order_id
       GROUP BY o.order_id
       ORDER BY o.created_at DESC`,
    );

    orders.forEach((order) => addBuyerPickupOtp(order, false));
    return res.status(200).json({ success: true, data: orders });
  } catch (error) {
    console.error("Admin Orders Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
