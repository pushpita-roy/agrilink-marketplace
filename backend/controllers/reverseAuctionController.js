const db = require("../config/db");
const { emitToUser } = require("../services/socketService");

const userIdOf = (user) => Number(user.userId || user.user_id || user.id);
const money = (value) => Number(Number(value).toFixed(2));
const comparableProductName = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

function publishNotification(notification) {
  emitToUser(notification.userId, "notification:new", {
    notification_id: notification.notificationId,
    user_id: notification.userId,
    title: notification.title,
    message: notification.message,
    notification_type: "reverse_auction",
    related_auction_id: notification.auctionId,
    related_negotiation_id: notification.negotiationId,
    is_read: 0,
    created_at: notification.createdAt,
  });
  emitToUser(notification.userId, "reverse-auction:updated", notification.payload);
}

async function notify(userId, title, message, payload = {}, links = {}, connection = db, publish = true) {
  const [result] = await connection.query(
    "INSERT INTO notifications (user_id, title, message, notification_type, related_auction_id, related_negotiation_id) VALUES (?, ?, ?, 'reverse_auction', ?, ?)",
    [userId, title, message, links.auctionId || null, links.negotiationId || null],
  );
  const notification = {
    notificationId: Number(result.insertId),
    userId,
    title,
    message,
    auctionId: links.auctionId || null,
    negotiationId: links.negotiationId || null,
    payload,
    createdAt: new Date().toISOString(),
  };
  if (publish) publishNotification(notification);
  return notification;
}

async function createAuction(req, res) {
  const buyerId = userIdOf(req.user);
  const { product_ids: productIds, target_price: targetPrice, quantity, duration_minutes: durationMinutes } = req.body || {};
  const ids = [...new Set((Array.isArray(productIds) ? productIds : []).map(Number).filter(Number.isInteger))];
  const target = Number(targetPrice);
  const requestedQuantity = Number(quantity);
  const duration = Number(durationMinutes);
  if (ids.length < 2 || !Number.isFinite(target) || target <= 0 || !Number.isFinite(requestedQuantity) || requestedQuantity <= 0 || ![15, 30].includes(duration)) {
    return res.status(400).json({ success: false, message: "Select at least 2 gardener listings, a valid maximum price, quantity, and a 15 or 30 minute time limit." });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const placeholders = ids.map(() => "?").join(",");
    const [products] = await connection.query(
      `SELECT p.product_id, p.product_name, p.category, p.price, p.unit, p.gardener_user_id, p.quantity_available, p.quantity_reserved, p.availability, p.allow_negotiation
       FROM products p WHERE p.product_id IN (${placeholders}) AND p.deleted_at IS NULL FOR UPDATE`,
      ids,
    );
    if (products.length !== ids.length) throw new Error("One or more selected listings are no longer available.");
    const comparableGroup = `${comparableProductName(products[0].product_name)}|${products[0].unit}`;
    if (products.some((product) => `${comparableProductName(product.product_name)}|${product.unit}` !== comparableGroup)) throw new Error("Choose listings with the same product name and unit. Different produce cannot compete in one auction.");
    if (products.some((product) => Number(product.gardener_user_id) === buyerId)) throw new Error("You cannot bid on your own listing.");
    if (new Set(products.map((product) => Number(product.gardener_user_id))).size !== products.length) throw new Error("Choose listings from different gardeners.");
    if (products.some((product) => Number(product.allow_negotiation) !== 1 || product.availability !== "available" || requestedQuantity > Number(product.quantity_available) - Number(product.quantity_reserved))) {
      throw new Error("Every selected listing must support negotiation and have enough available stock.");
    }
    const lowestListingPrice = Math.min(...products.map((product) => Number(product.price)));
    if (target > lowestListingPrice) throw new Error(`Your maximum price cannot be higher than the lowest selected listing price of BDT ${money(lowestListingPrice)}.`);
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + duration * 60 * 1000);
    const [auctionResult] = await connection.query(
      `INSERT INTO reverse_auctions (buyer_user_id, target_price, requested_quantity, duration_minutes, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [buyerId, target, requestedQuantity, duration, startsAt, endsAt],
    );
    const auctionId = auctionResult.insertId;
    for (const product of products) {
      await connection.query(
        "INSERT INTO reverse_auction_sellers (auction_id, product_id, gardener_user_id, listing_price) VALUES (?, ?, ?, ?)",
        [auctionId, product.product_id, product.gardener_user_id, product.price],
      );
    }
    await connection.commit();
    const payload = { auction_id: auctionId, product_ids: ids, target_price: target, requested_quantity: requestedQuantity, ends_at: endsAt, status: "active" };
    await Promise.all(products.map((product) => notify(product.gardener_user_id, "New live price request", `A buyer is requesting ${requestedQuantity} ${product.unit} of ${product.product_name}. Submit your best price before the timer ends.`, payload, { auctionId })));
    return res.status(201).json({ success: true, data: payload });
  } catch (error) {
    await connection.rollback();
    return res.status(400).json({ success: false, message: error.message || "Could not start the live price request." });
  } finally {
    connection.release();
  }
}

async function getAuction(req, res) {
  const viewerId = userIdOf(req.user);
  const auctionId = Number(req.params.auctionId);
  const [auctions] = await db.query(
    `SELECT a.*, u.full_name AS buyer_name FROM reverse_auctions a JOIN users u ON u.user_id = a.buyer_user_id WHERE a.auction_id = ?`,
    [auctionId],
  );
  if (!auctions.length) return res.status(404).json({ success: false, message: "Live price request not found." });
  const auction = auctions[0];
  const [sellers] = await db.query(
    `SELECT s.product_id, s.gardener_user_id, s.listing_price, p.product_name, p.unit, u.full_name AS gardener_name,
            (SELECT MIN(bid_price) FROM reverse_auction_bids b WHERE b.auction_id = s.auction_id AND b.product_id = s.product_id) AS best_bid
     FROM reverse_auction_sellers s JOIN products p ON p.product_id = s.product_id JOIN users u ON u.user_id = s.gardener_user_id WHERE s.auction_id = ? ORDER BY best_bid IS NULL, best_bid ASC`,
    [auctionId],
  );
  const canSeeAllPrices = req.user.role === "admin" || Number(auction.buyer_user_id) === viewerId;
  if (!canSeeAllPrices && !sellers.some((seller) => Number(seller.gardener_user_id) === viewerId)) return res.status(403).json({ success: false, message: "You are not part of this live price request." });
  const [bids] = await db.query(
    `SELECT b.bid_id, b.product_id, b.gardener_user_id, b.bid_price, b.requested_quantity, b.created_at, u.full_name AS gardener_name FROM reverse_auction_bids b JOIN users u ON u.user_id = b.gardener_user_id WHERE b.auction_id = ? ORDER BY b.bid_price ASC, b.created_at ASC`,
    [auctionId],
  );
  const lowest = bids[0] || null;
  const visibleBids = canSeeAllPrices ? bids : bids.filter((bid) => Number(bid.gardener_user_id) === viewerId);
  if (auction.status === "active" && new Date(auction.ends_at) <= new Date()) {
    await db.query("UPDATE reverse_auctions SET status = ?, winner_bid_id = ? WHERE auction_id = ? AND status = 'active'", [lowest ? "won" : "expired", lowest?.bid_id || null, auctionId]);
    auction.status = lowest ? "won" : "expired";
    auction.winner_bid_id = lowest?.bid_id || null;
  }
  return res.json({
    success: true,
    data: {
      ...auction,
      sellers: sellers.map((seller) => {
        const isMine = Number(seller.gardener_user_id) === viewerId;
        return {
          ...seller,
          listing_price: canSeeAllPrices || isMine ? seller.listing_price : null,
          best_bid: canSeeAllPrices || isMine ? seller.best_bid : null,
          is_mine: isMine,
        };
      }),
      bids: visibleBids,
      lowest_bid: canSeeAllPrices ? lowest : null,
    },
  });
}

async function listAuctions(req, res) {
  const id = userIdOf(req.user);
  const filter = req.user.role === "buyer" ? "a.buyer_user_id = ?" : "s.gardener_user_id = ?";
  const [rows] = await db.query(
    `SELECT DISTINCT a.auction_id, a.buyer_user_id, a.target_price, a.requested_quantity, a.duration_minutes, a.starts_at, a.ends_at, a.status, a.winner_bid_id, a.created_at, u.full_name AS buyer_name,
      (SELECT p.product_name FROM reverse_auction_sellers rs2 JOIN products p ON p.product_id = rs2.product_id WHERE rs2.auction_id = a.auction_id LIMIT 1) AS requested_product_name,
      (SELECT p.unit FROM reverse_auction_sellers rs3 JOIN products p ON p.product_id = rs3.product_id WHERE rs3.auction_id = a.auction_id LIMIT 1) AS requested_unit,
      ${req.user.role === "buyer" ? "(SELECT MIN(bid_price) FROM reverse_auction_bids b WHERE b.auction_id = a.auction_id)" : "NULL"} AS lowest_bid,
      (SELECT COUNT(*) FROM reverse_auction_sellers rs WHERE rs.auction_id = a.auction_id) AS seller_count
     FROM reverse_auctions a JOIN users u ON u.user_id = a.buyer_user_id JOIN reverse_auction_sellers s ON s.auction_id = a.auction_id WHERE ${filter} ORDER BY a.created_at DESC`,
    [id],
  );
  return res.json({ success: true, data: rows });
}

async function placeBid(req, res) {
  const gardenerId = userIdOf(req.user);
  const auctionId = Number(req.params.auctionId);
  const productId = Number(req.body?.product_id);
  const bidPrice = Number(req.body?.bid_price);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [auctions] = await connection.query("SELECT * FROM reverse_auctions WHERE auction_id = ? FOR UPDATE", [auctionId]);
    const [sellerRows] = await connection.query("SELECT s.*, p.product_name, p.unit, p.quantity_available, p.quantity_reserved, p.availability FROM reverse_auction_sellers s JOIN products p ON p.product_id = s.product_id WHERE s.auction_id = ? AND s.product_id = ? AND s.gardener_user_id = ? FOR UPDATE", [auctionId, productId, gardenerId]);
    if (!auctions.length || !sellerRows.length) throw new Error("This live price request is not available for your listing.");
    const auction = auctions[0];
    const seller = sellerRows[0];
    if (auction.status !== "active" || new Date(auction.ends_at) <= new Date()) throw new Error("This live price request has ended.");
    if (!Number.isFinite(bidPrice) || bidPrice <= 0) throw new Error("Enter a valid bid amount greater than zero.");
    await connection.query("INSERT INTO reverse_auction_bids (auction_id, product_id, gardener_user_id, bid_price, requested_quantity) VALUES (?, ?, ?, ?, ?)", [auctionId, productId, gardenerId, bidPrice, auction.requested_quantity]);
    const [sellerCountRows] = await connection.query("SELECT COUNT(*) AS seller_count FROM reverse_auction_sellers WHERE auction_id = ?", [auctionId]);
    const [bidderCountRows] = await connection.query("SELECT COUNT(DISTINCT gardener_user_id) AS bidder_count FROM reverse_auction_bids WHERE auction_id = ?", [auctionId]);
    const auctionEnded = Number(bidderCountRows[0]?.bidder_count) >= Number(sellerCountRows[0]?.seller_count);
    if (auctionEnded) await connection.query("UPDATE reverse_auctions SET ends_at = NOW() WHERE auction_id = ? AND status = 'active'", [auctionId]);
    await connection.commit();
    await notify(auction.buyer_user_id, auctionEnded ? "All seller bids received" : "New seller bid received", auctionEnded ? `All invited gardeners submitted prices for your ${seller.product_name} request.` : `A seller submitted a bid for your ${seller.product_name} request.`, { auction_id: auctionId, product_id: productId, bid_price: bidPrice, auction_ended: auctionEnded }, { auctionId });
    return res.status(201).json({ success: true, data: { auction_id: auctionId, product_id: productId, bid_price: bidPrice, auction_ended: auctionEnded } });
  } catch (error) {
    await connection.rollback();
    return res.status(400).json({ success: false, message: error.message || "Could not place bid." });
  } finally { connection.release(); }
}

async function chooseWinner(req, res) {
  const buyerId = userIdOf(req.user);
  const auctionId = Number(req.params.auctionId);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [auctions] = await connection.query("SELECT * FROM reverse_auctions WHERE auction_id = ? AND buyer_user_id = ? FOR UPDATE", [auctionId, buyerId]);
    if (!auctions.length) throw new Error("Live price request not found.");
    const auction = auctions[0];
    const [bids] = await connection.query("SELECT b.*, p.product_name, p.unit, p.price, p.gardener_user_id, p.quantity_available, p.quantity_reserved, p.availability FROM reverse_auction_bids b JOIN products p ON p.product_id = b.product_id WHERE b.auction_id = ? ORDER BY b.bid_price ASC, b.created_at ASC", [auctionId]);
    const bid = bids[0];
    if (!bid) throw new Error("No seller bid is available yet.");
    if (["cancelled", "converted"].includes(auction.status) || auction.converted_negotiation_id) throw new Error("This live price request is already closed.");
    if (auction.status === "active" && new Date(auction.ends_at) > new Date()) throw new Error("Wait until the bidding timer ends before selecting the lowest gardener price.");
    const availableQuantity = Number(bid.quantity_available) - Number(bid.quantity_reserved);
    if (bid.availability !== "available" || Number(bid.requested_quantity) > availableQuantity) throw new Error("The selected gardener no longer has enough stock for this bid.");
    const [cartRows] = await connection.query("SELECT cart_id FROM carts WHERE buyer_user_id = ? FOR UPDATE", [buyerId]);
    let cartId = cartRows[0]?.cart_id;
    if (!cartId) {
      const [cartResult] = await connection.query("INSERT INTO carts (buyer_user_id) VALUES (?)", [buyerId]);
      cartId = cartResult.insertId;
    }
    const [cartItems] = await connection.query("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ? FOR UPDATE", [cartId, bid.product_id]);
    const existingQuantity = cartItems.length ? Number(cartItems[0].quantity) : 0;
    if (existingQuantity + Number(bid.requested_quantity) > availableQuantity) throw new Error("Adding this bid would exceed the available stock.");
    await connection.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity, unit_price)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + ?, unit_price = ?`,
      [cartId, bid.product_id, bid.requested_quantity, bid.bid_price, bid.requested_quantity, bid.bid_price],
    );
    await connection.query("UPDATE reverse_auctions SET status = 'converted', winner_bid_id = ? WHERE auction_id = ?", [bid.bid_id, auctionId]);
    await connection.commit();
    await notify(bid.gardener_user_id, "Your bid was selected", `Your BDT ${money(bid.bid_price)} bid for ${bid.product_name} was selected and added to the buyer's cart.`, { auction_id: auctionId, cart_id: cartId }, { auctionId });
    return res.json({ success: true, message: "The lowest bid was added to your cart.", data: { auction_id: auctionId, cart_id: cartId, bid } });
  } catch (error) {
    await connection.rollback();
    return res.status(400).json({ success: false, message: error.message || "Could not select a winner." });
  } finally { connection.release(); }
}

async function cancelAuction(req, res) {
  const buyerId = userIdOf(req.user);
  const auctionId = Number(req.params.auctionId);
  const connection = await db.getConnection();
  const notifications = [];
  let committed = false;
  try {
    await connection.beginTransaction();
    const [auctions] = await connection.query(
      "SELECT auction_id, status FROM reverse_auctions WHERE auction_id = ? AND buyer_user_id = ? FOR UPDATE",
      [auctionId, buyerId],
    );
    if (!auctions.length || auctions[0].status !== "active") {
      throw new Error("Only an active auction owned by you can be cancelled.");
    }

    const [sellers] = await connection.query(
      `SELECT DISTINCT rs.gardener_user_id, p.product_name
       FROM reverse_auction_sellers rs
       JOIN products p ON p.product_id = rs.product_id
       WHERE rs.auction_id = ?`,
      [auctionId],
    );
    const [result] = await connection.query(
      "UPDATE reverse_auctions SET status = 'cancelled' WHERE auction_id = ? AND buyer_user_id = ? AND status = 'active'",
      [auctionId, buyerId],
    );
    if (!result.affectedRows) throw new Error("Only an active auction owned by you can be cancelled.");

    const productName = sellers[0]?.product_name || "produce";
    const payload = { auction_id: auctionId, status: "cancelled" };
    for (const seller of sellers) {
      notifications.push(await notify(
        Number(seller.gardener_user_id),
        "Buyer cancelled live price request",
        `The buyer cancelled their request for ${productName}. You no longer need to submit a price.`,
        payload,
        { auctionId },
        connection,
        false,
      ));
    }

    await connection.commit();
    committed = true;
    notifications.forEach(publishNotification);
    return res.json({ success: true });
  } catch (error) {
    if (!committed) await connection.rollback();
    return res.status(400).json({ success: false, message: error.message || "Could not cancel this request." });
  } finally {
    connection.release();
  }
}

module.exports = { createAuction, getAuction, listAuctions, placeBid, chooseWinner, cancelAuction };
