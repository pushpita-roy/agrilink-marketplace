const { Server } = require("socket.io");
const db = require("../config/db");
const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const { isMarketplaceChatPair, hasOrderRelationship } = require("./chatAccess");

let io = null;

// Track online users: userId -> Set of socket IDs
const userSockets = new Map();
// Track roles
const onlineRoles = {
  buyers: new Set(),
  gardeners: new Set(),
  admins: new Set(),
};
const activeCalls = new Map();

function finishCall(callId, reason, endedByUserId = null) {
  const session = activeCalls.get(callId);
  if (!session) return false;
  clearTimeout(session.timeout);
  activeCalls.delete(callId);
  const event = { call_id: callId, reason, ended_by_user_id: endedByUserId };
  emitToUser(session.callerId, "call:ended", event);
  emitToUser(session.receiverId, "call:ended", event);
  return true;
}

function isValidCallSignal(signal) {
  if (!signal || typeof signal !== "object") return false;
  if (signal.type === "candidate") {
    const candidate = signal.candidate;
    return typeof candidate?.candidate === "string" && candidate.candidate.length <= 2048;
  }
  if (signal.type === "description") {
    const description = signal.description;
    return ["offer", "answer"].includes(description?.type) &&
      typeof description.sdp === "string" && description.sdp.length <= 50000;
  }
  return false;
}

function initSocket(httpServer) {
  const allowedOrigins = (process.env.CLIENT_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin is not allowed by CORS."));
      },
      methods: ["GET", "POST", "PUT", "DELETE"],
      credentials: true,
    },
    pingTimeout: 30000,
    pingInterval: 15000,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token || !process.env.JWT_SECRET) return next(new Error("Unauthorized socket connection"));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const userId = Number(decoded.userId || decoded.user_id || decoded.id);
      if (!Number.isSafeInteger(userId) || userId < 1) return next(new Error("Unauthorized socket connection"));
      const [users] = await db.query(
        "SELECT role, account_status FROM users WHERE user_id = ?",
        [userId],
      );
      if (!users.length || users[0].account_status !== "active") {
        return next(new Error("Unauthorized socket connection"));
      }
      socket.user = { ...decoded, userId, user_id: userId, role: users[0].role };
      next();
    } catch {
      next(new Error("Unauthorized socket connection"));
    }
  });

  io.on("connection", (socket) => {
    let currentUserId = null;
    let currentUserRole = null;

    // ── Authentication & Room Join ──────────────────────────────────────────
    socket.on("user:join", () => {
      const { userId, role } = socket.user;
      if (!userId) return;
      currentUserId = Number(userId);
      currentUserRole = role;

      // Add to socket user map
      if (!userSockets.has(currentUserId)) {
        userSockets.set(currentUserId, new Set());
      }
      userSockets.get(currentUserId).add(socket.id);

      // Join private user room
      socket.join(`user_${currentUserId}`);

      // Track by role
      if (role === "admin") {
        socket.join("admin");
        onlineRoles.admins.add(currentUserId);
      } else if (role === "gardener") {
        onlineRoles.gardeners.add(currentUserId);
      } else if (role === "buyer") {
        onlineRoles.buyers.add(currentUserId);
      }

      // Broadcast user online status
      io.emit("presence:update", {
        userId: currentUserId,
        status: "online",
        last_seen_at: null,
        onlineUsersCount: userSockets.size,
      });

      // Broadcast updated admin stats
      emitToAdmin("admin:presence_updated", getOnlineStats());
    });

    // ── Live Chat Events ───────────────────────────────────────────────────
    socket.on("call:invite", async ({ receiver_id } = {}, acknowledge) => {
      const reply = (payload) => { if (typeof acknowledge === "function") acknowledge(payload); };
      try {
        const callerId = Number(socket.user.userId || socket.user.user_id);
        const receiverId = Number(receiver_id);
        if (!Number.isSafeInteger(receiverId) || receiverId < 1 || receiverId === callerId ||
            !["buyer", "gardener"].includes(socket.user.role)) {
          return reply({ success: false, message: "Audio calls are available between buyers and gardeners." });
        }
        const [receivers] = await db.query(
          "SELECT user_id, full_name, role FROM users WHERE user_id = ? AND account_status = 'active'",
          [receiverId],
        );
        if (!receivers.length || !isMarketplaceChatPair(socket.user.role, receivers[0].role)) {
          return reply({ success: false, message: "This person cannot receive marketplace calls." });
        }
        if (!await hasOrderRelationship(db, callerId, receiverId)) {
          return reply({ success: false, message: "Audio calls are available between buyers and gardeners with an order relationship." });
        }
        if (!isUserOnline(receiverId)) return reply({ success: false, message: "This person is offline." });
        const busy = [...activeCalls.values()].some((call) =>
          call.callerId === callerId || call.receiverId === callerId ||
          call.callerId === receiverId || call.receiverId === receiverId);
        if (busy) return reply({ success: false, message: "One of you is already on a call." });

        const callId = crypto.randomUUID();
        const callerName = socket.user.fullName || socket.user.full_name || "Marketplace user";
        const receiverName = receivers[0].full_name;
        const timeout = setTimeout(() => finishCall(callId, "no_answer"), 45000);
        timeout.unref?.();
        activeCalls.set(callId, { callerId, receiverId, callerName, receiverName, timeout, accepted: false });
        emitToUser(receiverId, "call:incoming", { call_id: callId, caller_id: callerId, caller_name: callerName });
        reply({ success: true, call_id: callId, receiver_id: receiverId, receiver_name: receiverName });
      } catch (error) {
        console.error("Socket call:invite error:", error.message);
        reply({ success: false, message: "Could not start the audio call." });
      }
    });

    socket.on("call:accept", ({ call_id: callId } = {}, acknowledge) => {
      const session = activeCalls.get(String(callId));
      const userId = Number(socket.user.userId || socket.user.user_id);
      if (!session || session.receiverId !== userId) {
        if (typeof acknowledge === "function") acknowledge({ success: false, message: "This call is no longer available." });
        return;
      }
      clearTimeout(session.timeout);
      session.accepted = true;
      emitToUser(session.callerId, "call:accepted", {
        call_id: String(callId), peer_id: userId, peer_name: session.receiverName,
      });
      if (typeof acknowledge === "function") acknowledge({ success: true });
    });

    socket.on("call:reject", ({ call_id: callId } = {}) => {
      const session = activeCalls.get(String(callId));
      const userId = Number(socket.user.userId || socket.user.user_id);
      if (!session || session.receiverId !== userId) return;
      finishCall(String(callId), "declined", userId);
    });

    socket.on("call:signal", ({ call_id: callId, signal } = {}) => {
      const session = activeCalls.get(String(callId));
      const userId = Number(socket.user.userId || socket.user.user_id);
      if (!session || !session.accepted || ![session.callerId, session.receiverId].includes(userId) || !isValidCallSignal(signal)) return;
      const recipientId = userId === session.callerId ? session.receiverId : session.callerId;
      emitToUser(recipientId, "call:signal", { call_id: String(callId), from_id: userId, signal });
    });

    socket.on("call:end", ({ call_id: callId } = {}) => {
      const session = activeCalls.get(String(callId));
      const userId = Number(socket.user.userId || socket.user.user_id);
      if (!session || ![session.callerId, session.receiverId].includes(userId)) return;
      finishCall(String(callId), "ended", userId);
    });

    socket.on("chat:send", async (data) => {
      try {
        const { receiver_id, message_text, order_id, product_id } = data || {};
        const sender_id = Number(socket.user.userId || socket.user.user_id);
        const recipientId = Number(receiver_id);
        const message = typeof message_text === "string" ? message_text.trim() : "";
        if (!Number.isSafeInteger(sender_id) || sender_id < 1 ||
            !Number.isSafeInteger(recipientId) || recipientId < 1 || recipientId === sender_id ||
            !message || message.length > 2000) return;

        const [recipients] = await db.query("SELECT role FROM users WHERE user_id = ? AND account_status = 'active'", [recipientId]);
        if (!recipients.length || !isMarketplaceChatPair(socket.user.role, recipients[0].role)) return;
        if (!await hasOrderRelationship(db, sender_id, recipientId)) return;
        if (order_id) {
          const [orderRows] = await db.query(
            `SELECT order_id FROM orders WHERE order_id = ?
             AND ((buyer_user_id = ? AND gardener_user_id = ?) OR (buyer_user_id = ? AND gardener_user_id = ?))`,
            [Number(order_id), sender_id, recipientId, recipientId, sender_id],
          );
          if (!orderRows.length) return;
        }

        // Persist message in database
        const [result] = await db.query(
          `INSERT INTO messages (sender_id, receiver_id, order_id, product_id, message_text, is_read)
           VALUES (?, ?, ?, ?, ?, 0)`,
          [sender_id, recipientId, order_id || null, product_id || null, message]
        );

        const newMsg = {
          message_id: result.insertId,
          sender_id: Number(sender_id),
          receiver_id: recipientId,
          order_id: order_id || null,
          product_id: product_id || null,
          message_text: message,
          is_read: 0,
          attachment_type: null,
          attachment_url: null,
          edited_at: null,
          deleted_at: null,
          created_at: new Date().toISOString(),
        };

        // Emit to receiver room
        emitToUser(recipientId, "chat:received", newMsg);
        // Echo back to sender for instant sync across multiple tabs/devices
        emitToUser(sender_id, "chat:sent", newMsg);

        // Also emit notification to receiver
        emitToUser(recipientId, "notification:new", {
          title: `New message from ${socket.user.fullName || "a marketplace user"}`,
          message: message.slice(0, 80),
          notification_type: "chat",
          sender_id,
          sender_name: socket.user.fullName || "Marketplace user",
          message_id: newMsg.message_id,
        });
      } catch (err) {
        console.error("Socket chat:send error:", err.message);
      }
    });

    // Typing indicator
    socket.on("chat:typing", async ({ receiver_id, isTyping } = {}) => {
      try {
        const senderId = Number(socket.user.userId || socket.user.user_id);
        const recipientId = Number(receiver_id);
        if (!Number.isSafeInteger(recipientId) || recipientId < 1 || recipientId === senderId) return;
        const [recipients] = await db.query("SELECT role FROM users WHERE user_id = ? AND account_status = 'active'", [recipientId]);
        if (recipients.length && isMarketplaceChatPair(socket.user.role, recipients[0].role) &&
            await hasOrderRelationship(db, senderId, recipientId)) {
          emitToUser(recipientId, "chat:user_typing", { sender_id: senderId, isTyping: Boolean(isTyping) });
        }
      } catch (err) {
        console.error("Socket chat:typing error:", err.message);
      }
    });

    // Mark as read
    socket.on("chat:mark_read", async ({ sender_id } = {}) => {
      try {
        const receiverId = Number(socket.user.userId || socket.user.user_id);
        const senderId = Number(sender_id);
        if (!Number.isSafeInteger(senderId) || senderId < 1 || senderId === receiverId) return;
        const [senders] = await db.query("SELECT role FROM users WHERE user_id = ? AND account_status = 'active'", [senderId]);
        if (!senders.length || !isMarketplaceChatPair(socket.user.role, senders[0].role) ||
            !await hasOrderRelationship(db, receiverId, senderId)) return;
        await db.query(
          "UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ?",
          [senderId, receiverId]
        );
        emitToUser(senderId, "chat:messages_read", { readBy: receiverId });
      } catch (e) {
        console.error("Socket chat:mark_read error:", e.message);
      }
    });

    // ── Disconnection ──────────────────────────────────────────────────────
    socket.on("disconnect", async () => {
      if (currentUserId && userSockets.has(currentUserId)) {
        const sockets = userSockets.get(currentUserId);
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          userSockets.delete(currentUserId);
          const lastSeenAt = new Date().toISOString();
          try {
            await db.query("UPDATE users SET last_seen_at = NOW() WHERE user_id = ?", [currentUserId]);
          } catch (error) {
            console.error("Save last seen error:", error.message);
          }
          if (currentUserRole === "admin") onlineRoles.admins.delete(currentUserId);
          if (currentUserRole === "gardener") onlineRoles.gardeners.delete(currentUserId);
          if (currentUserRole === "buyer") onlineRoles.buyers.delete(currentUserId);

          io.emit("presence:update", {
            userId: currentUserId,
            status: "offline",
            last_seen_at: lastSeenAt,
            onlineUsersCount: userSockets.size,
          });

          for (const [callId, call] of activeCalls) {
            if (call.callerId === currentUserId || call.receiverId === currentUserId) {
              finishCall(callId, "connection_lost", currentUserId);
            }
          }

          emitToAdmin("admin:presence_updated", getOnlineStats());
        }
      }
    });
  });

  return io;
}

function getIO() {
  return io;
}

function emitToUser(userId, event, data) {
  if (io && userId) {
    io.to(`user_${userId}`).emit(event, data);
  }
}

function emitToAdmin(event, data) {
  if (io) {
    io.to("admin").emit(event, data);
  }
}

function broadcast(event, data) {
  if (io) {
    io.emit(event, data);
  }
}

function getOnlineStats() {
  return {
    totalOnline: userSockets.size,
    onlineBuyers: onlineRoles.buyers.size,
    onlineGardeners: onlineRoles.gardeners.size,
    onlineAdmins: onlineRoles.admins.size,
    timestamp: new Date().toISOString(),
  };
}

function isUserOnline(userId) {
  return userSockets.has(Number(userId));
}

module.exports = {
  initSocket,
  getIO,
  emitToUser,
  emitToAdmin,
  broadcast,
  getOnlineStats,
  isUserOnline,
};

