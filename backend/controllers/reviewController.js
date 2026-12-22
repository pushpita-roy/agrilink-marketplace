const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);

const reviewListSql = [
  "SELECT r.review_id, r.order_id, r.product_id, r.rating, r.review_text, r.created_at,",
  "reviewer.full_name AS reviewer_name, reviewer.full_name AS buyer_name, p.product_name,",
  "rr.reply_text, rr.updated_at AS reply_updated_at, COALESCE(rm.status, 'visible') AS moderation_status",
  "FROM reviews r",
  "JOIN users reviewer ON r.reviewer_user_id = reviewer.user_id",
  "LEFT JOIN products p ON r.product_id = p.product_id",
  "LEFT JOIN review_replies rr ON rr.review_id = r.review_id",
  "LEFT JOIN review_moderation rm ON rm.review_id = r.review_id",
  "WHERE r.gardener_user_id = ? AND r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'",
  "ORDER BY r.created_at DESC",
].join(" ");

async function listGardenerReviews(gardenerId, res, publicOnly = false) {
  const sql = publicOnly
    ? reviewListSql.replace("AND r.reviewee_role = 'gardener'", "AND r.reviewee_role = 'gardener' AND COALESCE(rm.status, 'visible') = 'visible'")
    : reviewListSql;
  const [reviews] = await db.query(sql, [gardenerId]);
  return res.status(200).json({ success: true, count: reviews.length, data: reviews });
}

exports.addReview = async (req, res) => {
  let connection;
  try {
    if (!["buyer", "gardener"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Only order participants can leave reviews." });
    }

    const userId = getUserId(req.user);
    const orderId = Number(req.body.order_id);
    const rating = Number(req.body.rating);
    const reviewText = String(req.body.review_text || req.body.review_comment || "").trim();
    const productId = req.body.product_id == null || req.body.product_id === ""
      ? null
      : Number(req.body.product_id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ success: false, message: "A valid completed order is required." });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: "Rating must be an integer from 1 to 5." });
    }
    if (reviewText.length > 5000) {
      return res.status(400).json({ success: false, message: "Review text must be 5000 characters or fewer." });
    }
    if (productId !== null && (!Number.isInteger(productId) || productId <= 0)) {
      return res.status(400).json({ success: false, message: "Product ID must be a positive integer." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.query(
      "SELECT order_id, buyer_user_id, gardener_user_id, order_status FROM orders WHERE order_id = ? FOR UPDATE",
      [orderId],
    );

    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    const order = orders[0];
    if (order.order_status !== "completed") {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Reviews are available after pickup is completed." });
    }

    let reviewerRole;
    let revieweeRole;
    let revieweeId;
    if (req.user.role === "buyer" && Number(order.buyer_user_id) === userId) {
      reviewerRole = "buyer";
      revieweeRole = "gardener";
      revieweeId = Number(order.gardener_user_id);
    } else if (req.user.role === "gardener" && Number(order.gardener_user_id) === userId) {
      reviewerRole = "gardener";
      revieweeRole = "buyer";
      revieweeId = Number(order.buyer_user_id);
    } else {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Only an order participant can review this order." });
    }

    if (req.body.gardener_user_id != null && Number(req.body.gardener_user_id) !== Number(order.gardener_user_id)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "The selected gardener does not match this order." });
    }

    if (productId !== null) {
      const [items] = await connection.query(
        "SELECT order_item_id FROM order_items WHERE order_id = ? AND product_id = ?",
        [orderId, productId],
      );
      if (!items.length) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: "The selected product was not part of this order." });
      }
    }

    await connection.query(
      "INSERT INTO reviews (order_id, buyer_user_id, gardener_user_id, reviewer_user_id, reviewee_user_id, reviewer_role, reviewee_role, product_id, rating, review_text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        orderId,
        Number(order.buyer_user_id),
        Number(order.gardener_user_id),
        userId,
        revieweeId,
        reviewerRole,
        revieweeRole,
        productId,
        rating,
        reviewText || null,
      ],
    );
    await connection.commit();

    return res.status(201).json({ success: true, message: "Review submitted." });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "You have already reviewed this order." });
    }
    console.error("Review Insert Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit review." });
  } finally {
    if (connection) connection.release();
  }
};

exports.getGardenerReviews = async (req, res) => {
  try {
    const gardenerId = Number(req.params.gardenerId);
    if (!Number.isInteger(gardenerId) || gardenerId <= 0) {
      return res.status(400).json({ success: false, message: "Invalid gardener ID." });
    }
    return await listGardenerReviews(gardenerId, res, true);
  } catch (error) {
    console.error("Fetch Reviews Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load reviews." });
  }
};

exports.getAdminReviews = async (req, res) => {
  try {
    const [reviews] = await db.query(
      `SELECT r.review_id, r.order_id, r.product_id, r.rating, r.review_text, r.created_at,
              r.reviewer_role, r.reviewee_role, reviewer.full_name AS reviewer_name,
              reviewee.full_name AS reviewee_name, p.product_name,
              COALESCE(rm.status, 'visible') AS moderation_status, rm.reason AS moderation_reason,
              rm.updated_at AS moderated_at, moderator.full_name AS moderator_name
       FROM reviews r JOIN users reviewer ON reviewer.user_id = r.reviewer_user_id
       JOIN users reviewee ON reviewee.user_id = r.reviewee_user_id
       LEFT JOIN products p ON p.product_id = r.product_id
       LEFT JOIN review_moderation rm ON rm.review_id = r.review_id
       LEFT JOIN users moderator ON moderator.user_id = rm.moderator_user_id
       ORDER BY r.created_at DESC LIMIT 500`,
    );
    return res.status(200).json({ success: true, data: reviews });
  } catch (error) {
    console.error("Admin Review List Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load reviews for moderation." });
  }
};

exports.moderateReview = async (req, res) => {
  let connection;
  let inTransaction = false;
  try {
    const reviewId = Number(req.params.reviewId);
    const status = String(req.body.status || "");
    const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
    if (!Number.isInteger(reviewId) || reviewId <= 0 || !["visible", "hidden"].includes(status) || reason.length > 1000 || (status === "hidden" && !reason)) {
      return res.status(400).json({ success: false, message: "Choose visible or hidden and provide a reason when hiding a review." });
    }
    connection = await db.getConnection();
    await connection.beginTransaction();
    inTransaction = true;
    const [reviews] = await connection.query("SELECT review_id FROM reviews WHERE review_id = ? FOR UPDATE", [reviewId]);
    if (!reviews.length) {
      await connection.rollback();
      inTransaction = false;
      return res.status(404).json({ success: false, message: "Review not found." });
    }
    const moderatorId = getUserId(req.user);
    await connection.query(
      "INSERT INTO review_moderation (review_id, moderator_user_id, status, reason) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE moderator_user_id = VALUES(moderator_user_id), status = VALUES(status), reason = VALUES(reason), updated_at = CURRENT_TIMESTAMP",
      [reviewId, moderatorId, status, status === "hidden" ? reason : null],
    );
    await writeActivityLog(connection, {
      actorUserId: moderatorId,
      action: status === "hidden" ? "review.hidden" : "review.restored",
      entityType: "review",
      entityId: reviewId,
      details: { status, reason: status === "hidden" ? reason : null },
    });
    await connection.commit();
    inTransaction = false;
    return res.status(200).json({ success: true, message: status === "hidden" ? "Review hidden from public profiles." : "Review restored to public profiles." });
  } catch (error) {
    if (connection && inTransaction) await connection.rollback();
    console.error("Review Moderation Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not update review visibility." });
  } finally {
    if (connection) connection.release();
  }
};

exports.getMyReviews = async (req, res) => {
  try {
    return await listGardenerReviews(getUserId(req.user), res);
  } catch (error) {
    console.error("Fetch Gardener Reviews Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load your reviews." });
  }
};

exports.getEligibleOrders = async (req, res) => {
  try {
    const gardenerId = Number(req.params.gardenerId);
    const buyerId = getUserId(req.user);
    if (!Number.isInteger(gardenerId) || gardenerId <= 0) {
      return res.status(400).json({ success: false, message: "Invalid gardener ID." });
    }

    const [completedOrders] = await db.query(
      `SELECT o.order_id, o.order_number, o.updated_at AS completed_at,
              IF(r.review_id IS NULL, 0, 1) AS has_review
       FROM orders o
       LEFT JOIN reviews r ON r.order_id = o.order_id AND r.reviewer_user_id = ?
         AND r.reviewer_role = 'buyer' AND r.reviewee_role = 'gardener'
       WHERE o.buyer_user_id = ? AND o.gardener_user_id = ? AND o.order_status = 'completed'
       ORDER BY o.updated_at DESC`,
      [buyerId, buyerId, gardenerId],
    );
    const orders = completedOrders
      .filter((order) => Number(order.has_review) === 0)
      .map(({ has_review, ...order }) => order);
    const reviewedOrderCount = completedOrders.length - orders.length;
    return res.status(200).json({
      success: true,
      data: orders,
      meta: {
        completedOrderCount: completedOrders.length,
        reviewedOrderCount,
        eligibleOrderCount: orders.length,
      },
    });
  } catch (error) {
    console.error("Eligible Review Orders Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load eligible orders." });
  }
};

exports.getEligibleBuyerOrders = async (req, res) => {
  try {
    const gardenerId = getUserId(req.user);
    const [orders] = await db.query(
      "SELECT o.order_id, o.order_number, o.updated_at AS completed_at, buyer.full_name AS buyer_name FROM orders o JOIN users buyer ON buyer.user_id = o.buyer_user_id LEFT JOIN reviews r ON r.order_id = o.order_id AND r.reviewer_user_id = ? WHERE o.gardener_user_id = ? AND o.order_status = 'completed' AND r.review_id IS NULL ORDER BY o.updated_at DESC",
      [gardenerId, gardenerId],
    );
    return res.status(200).json({ success: true, data: orders });
  } catch (error) {
    console.error("Eligible Buyer Review Orders Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load completed orders eligible for review." });
  }
};

exports.replyToReview = async (req, res) => {
  try {
    const reviewId = Number(req.params.reviewId);
    const gardenerId = getUserId(req.user);
    const replyText = String(req.body.reply_text || "").trim();
    if (!Number.isInteger(reviewId) || reviewId <= 0 || !replyText || replyText.length > 5000) {
      return res.status(400).json({ success: false, message: "A review ID and reply of 1 to 5000 characters are required." });
    }

    const [reviews] = await db.query(
      "SELECT review_id FROM reviews WHERE review_id = ? AND gardener_user_id = ? AND reviewee_role = 'gardener'",
      [reviewId, gardenerId],
    );
    if (!reviews.length) {
      return res.status(404).json({ success: false, message: "Review not found for this gardener." });
    }

    await db.query(
      "INSERT INTO review_replies (review_id, gardener_user_id, reply_text) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE reply_text = VALUES(reply_text), updated_at = CURRENT_TIMESTAMP",
      [reviewId, gardenerId, replyText],
    );
    return res.status(200).json({ success: true, message: "Reply saved." });
  } catch (error) {
    console.error("Review Reply Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not save reply." });
  }
};
