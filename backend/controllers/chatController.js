const db = require("../config/db");
const { emitToUser, isUserOnline } = require("../services/socketService");
const { hasOrderRelationship } = require("../services/chatAccess");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const multer = require("multer");

const getUserId = (user) => user.userId || user.user_id || user.id;
const privateChatMediaDirectory = process.env.PRIVATE_UPLOADS_DIR || path.join(__dirname, "..", "private_uploads", "chat");
fs.mkdirSync(privateChatMediaDirectory, { recursive: true });

const messageImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, privateChatMediaDirectory),
    filename: (req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      callback(null, `message-${getUserId(req.user)}-${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(_req, file, callback) {
    const allowed = new Map([[".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".png", "image/png"], [".webp", "image/webp"]]);
    if (allowed.get(path.extname(file.originalname).toLowerCase()) === file.mimetype) return callback(null, true);
    const error = new Error("Only JPEG, PNG, and WebP message images are allowed.");
    error.status = 400;
    return callback(error);
  },
});

async function hasValidImageSignature(file) {
  const handle = await fs.promises.open(file.path, "r");
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (file.mimetype === "image/jpeg") return bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    if (file.mimetype === "image/png") return bytesRead >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (file.mimetype === "image/webp") return bytesRead >= 12 && header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
    return false;
  } finally {
    await handle.close();
  }
}

async function removePrivateChatImage(filename) {
  if (!filename) return;
  try { await fs.promises.unlink(path.join(privateChatMediaDirectory, path.basename(filename))); } catch { /* ignore missing files */ }
}

function formatMessage(row) {
  const { attachment_path: attachmentPath, ...message } = row;
  return { ...message, attachment_url: attachmentPath ? `/chat/media/${message.message_id}` : null };
}

// Return eligible buyer/gardener contacts so a user can start the first message thread.
const getContacts = async (req, res) => {
  try {
    const currentUserId = getUserId(req.user);
    const contactRole = req.user.role === "buyer" ? "gardener" : req.user.role === "gardener" ? "buyer" : null;
    if (!contactRole) return res.status(200).json({ success: true, contacts: [] });

    const [rows] = await db.query(
      `SELECT u.user_id, u.full_name, u.username, u.role, u.last_seen_at,
              COALESCE(gp.profile_image, bp.profile_image) AS profile_image,
              gp.general_area, gp.location_visibility
       FROM users u
       LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
       LEFT JOIN buyer_profiles bp ON bp.user_id = u.user_id
       WHERE u.role = ? AND u.user_id <> ? AND u.account_status = 'active'
         AND EXISTS (
           SELECT 1 FROM orders o
           WHERE (o.buyer_user_id = ? AND o.gardener_user_id = u.user_id)
              OR (o.buyer_user_id = u.user_id AND o.gardener_user_id = ?)
         )
       ORDER BY u.full_name ASC`,
      [contactRole, currentUserId, currentUserId, currentUserId]
    );

    return res.status(200).json({
      success: true,
      contacts: rows.map((contact) => {
        const { location_visibility: visibility, ...publicContact } = contact;
        if (visibility === "hidden") publicContact.general_area = null;
        return { ...publicContact, is_online: isUserOnline(contact.user_id) };
      }),
    });
  } catch (error) {
    console.error("Get Chat Contacts Error:", error);
    return res.status(500).json({ success: false, message: "Could not load chat contacts." });
  }
};

// 1. Get recent conversations list
const getConversations = async (req, res) => {
  try {
    const currentUserId = getUserId(req.user);

    const query = `
      SELECT 
        u.user_id,
        u.full_name,
        u.username,
        u.role,
        u.last_seen_at,
        COALESCE(gp.profile_image, bp.profile_image) AS profile_image,
        CASE
          WHEN m.deleted_at IS NOT NULL THEN 'Message deleted'
          WHEN m.attachment_path IS NOT NULL AND m.message_text = '' THEN 'Photo'
          ELSE m.message_text
        END AS last_message,
        m.created_at AS last_message_time,
        m.sender_id AS last_sender_id,
        (
          SELECT COUNT(*) 
          FROM messages 
          WHERE sender_id = u.user_id AND receiver_id = ? AND is_read = 0
        ) AS unread_count
      FROM users u
      LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
      LEFT JOIN buyer_profiles bp ON bp.user_id = u.user_id
      INNER JOIN (
        SELECT 
          IF(sender_id = ?, receiver_id, sender_id) AS other_user_id,
          MAX(message_id) AS max_id
        FROM messages
        WHERE sender_id = ? OR receiver_id = ?
        GROUP BY other_user_id
      ) latest ON u.user_id = latest.other_user_id
      INNER JOIN messages m ON latest.max_id = m.message_id
      WHERE u.account_status = 'active'
        AND EXISTS (
          SELECT 1 FROM orders o
          WHERE (o.buyer_user_id = ? AND o.gardener_user_id = u.user_id)
             OR (o.buyer_user_id = u.user_id AND o.gardener_user_id = ?)
        )
      ORDER BY m.created_at DESC
    `;

    const [rows] = await db.query(query, [currentUserId, currentUserId, currentUserId, currentUserId, currentUserId, currentUserId]);

    const conversations = rows.map((r) => ({
      ...r,
      is_online: isUserOnline(r.user_id),
    }));

    return res.status(200).json({ success: true, conversations });
  } catch (error) {
    console.error("Get Conversations Error:", error);
    return res.status(500).json({ success: false, message: "Could not load conversations." });
  }
};

// 2. Get messages with a specific user
const getMessages = async (req, res) => {
  try {
    const currentUserId = getUserId(req.user);
    const otherUserId = Number(req.params.userId);
    const expectedRole = req.user.role === "buyer" ? "gardener" : req.user.role === "gardener" ? "buyer" : null;
    if (!Number.isInteger(otherUserId) || otherUserId === Number(currentUserId) || !expectedRole) {
      return res.status(400).json({ success: false, message: "Chat is available between buyers and gardeners only." });
    }
    const [eligibleUsers] = await db.query("SELECT user_id FROM users WHERE user_id = ? AND role = ? AND account_status = 'active'", [otherUserId, expectedRole]);
    if (!eligibleUsers.length) return res.status(404).json({ success: false, message: "Chat user not found." });
    if (!await hasOrderRelationship(db, currentUserId, otherUserId)) {
      return res.status(403).json({ success: false, message: "Messages are available between buyers and gardeners with an order relationship." });
    }

    const query = `
      SELECT 
        message_id, sender_id, receiver_id, order_id, product_id, 
        message_text, attachment_path, attachment_type, is_read, edited_at, deleted_at, created_at
      FROM messages
      WHERE (sender_id = ? AND receiver_id = ?)
         OR (sender_id = ? AND receiver_id = ?)
      ORDER BY created_at ASC
    `;

    const [messages] = await db.query(query, [currentUserId, otherUserId, otherUserId, currentUserId]);

    // Mark unread messages from other user as read
    await db.query(
      "UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ? AND is_read = 0",
      [otherUserId, currentUserId]
    );

    // Notify other user that their messages were read
    emitToUser(otherUserId, "chat:messages_read", { readBy: currentUserId });

    // Fetch other user's info
    const [userRows] = await db.query(
      `SELECT u.user_id, u.full_name, u.username, u.role, u.last_seen_at,
              COALESCE(gp.profile_image, bp.profile_image) AS profile_image
       FROM users u
       LEFT JOIN gardener_profiles gp ON gp.user_id = u.user_id
       LEFT JOIN buyer_profiles bp ON bp.user_id = u.user_id
       WHERE u.user_id = ?`,
      [otherUserId]
    );

    const otherUser = userRows[0] || null;
    if (otherUser) {
      otherUser.is_online = isUserOnline(otherUserId);
    }

    return res.status(200).json({
      success: true,
      messages: messages.map(formatMessage),
      otherUser,
    });
  } catch (error) {
    console.error("Get Messages Error:", error);
    return res.status(500).json({ success: false, message: "Could not load messages." });
  }
};

// 3. Send message via HTTP (fallback for socket)
const sendMessage = async (req, res) => {
  try {
    const senderId = getUserId(req.user);
    const { receiver_id, message_text, order_id, product_id, attachment_path } = req.body;
    const messageText = typeof message_text === "string" ? message_text.trim() : "";
    const attachmentPath = typeof attachment_path === "string" ? path.basename(attachment_path) : null;

    if (!receiver_id || (!messageText && !attachmentPath) || messageText.length > 2000) {
      return res.status(400).json({ success: false, message: "A receiver and a message or image are required; text must be 2,000 characters or fewer." });
    }

    const receiverId = Number(receiver_id);
    const expectedRole = req.user.role === "buyer" ? "gardener" : req.user.role === "gardener" ? "buyer" : null;
    if (!Number.isInteger(receiverId) || receiverId === Number(senderId) || !expectedRole) {
      return res.status(400).json({ success: false, message: "Chat is available between buyers and gardeners only." });
    }
    const [recipients] = await db.query("SELECT user_id, full_name FROM users WHERE user_id = ? AND role = ? AND account_status = 'active'", [receiverId, expectedRole]);
    if (!recipients.length) {
      return res.status(404).json({ success: false, message: "That chat contact is no longer available." });
    }
    if (!await hasOrderRelationship(db, senderId, receiverId)) {
      return res.status(403).json({ success: false, message: "Messaging is available between buyers and gardeners with an order relationship." });
    }

    if (order_id) {
      const [orderRows] = await db.query(
        `SELECT order_id FROM orders WHERE order_id = ?
         AND ((buyer_user_id = ? AND gardener_user_id = ?) OR (buyer_user_id = ? AND gardener_user_id = ?))`,
        [Number(order_id), senderId, receiverId, receiverId, senderId],
      );
      if (!orderRows.length) return res.status(400).json({ success: false, message: "The selected order does not belong to this conversation." });
    }

    if (attachmentPath) {
      const validName = new RegExp(`^message-${Number(senderId)}-[a-f0-9-]+\\.(?:jpg|jpeg|png|webp)$`, "i");
      if (!validName.test(attachmentPath)) {
        return res.status(400).json({ success: false, message: "Upload the image again before sending it." });
      }
      try {
        await fs.promises.access(path.join(privateChatMediaDirectory, attachmentPath));
      } catch {
        return res.status(400).json({ success: false, message: "The uploaded message image is no longer available." });
      }
    }

    const [result] = await db.query(
      `INSERT INTO messages
       (sender_id, receiver_id, order_id, product_id, message_text, attachment_path, attachment_type, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [senderId, receiverId, order_id || null, product_id || null, messageText,
        attachmentPath, attachmentPath ? "image" : null],
    );

    const newMsg = {
      message_id: result.insertId,
      sender_id: Number(senderId),
      receiver_id: receiverId,
      order_id: order_id || null,
      product_id: product_id || null,
      message_text: messageText,
      attachment_type: attachmentPath ? "image" : null,
      attachment_url: attachmentPath ? `/chat/media/${result.insertId}` : null,
      is_read: 0,
      edited_at: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
    };

    // Emit live socket event
    emitToUser(receiverId, "chat:received", newMsg);
    emitToUser(senderId, "chat:sent", newMsg);
    emitToUser(receiverId, "notification:new", {
      title: `New message from ${req.user.fullName || req.user.full_name || "a marketplace user"}`,
      message: messageText ? messageText.slice(0, 80) : "Sent you a photo.",
      notification_type: "chat",
      sender_id: Number(senderId),
      sender_name: req.user.fullName || req.user.full_name || "Marketplace user",
      message_id: newMsg.message_id,
    });

    return res.status(201).json({ success: true, message: newMsg });
  } catch (error) {
    console.error("Send Message Error:", error);
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "This uploaded image has already been sent." });
    return res.status(500).json({ success: false, message: "Could not send message." });
  }
};

async function uploadMessageImage(req, res) {
  if (!req.file) return res.status(400).json({ success: false, message: "Choose an image to upload." });
  if (!await hasValidImageSignature(req.file)) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ success: false, message: "Image contents do not match the uploaded file type." });
  }
  const userId = Number(getUserId(req.user));
  const orderColumn = req.user.role === "buyer" ? "buyer_user_id" : "gardener_user_id";
  const [orders] = await db.query(`SELECT order_id FROM orders WHERE ${orderColumn} = ? LIMIT 1`, [userId]);
  if (!orders.length) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(403).json({ success: false, message: "Message photos are available after you have an order relationship." });
  }
  return res.status(201).json({
    success: true,
    message: "Image uploaded for this chat.",
    data: { attachment_path: req.file.filename, attachment_type: "image" },
  });
}

async function getMessageMedia(req, res) {
  try {
    const messageId = Number(req.params.messageId);
    const userId = Number(getUserId(req.user));
    if (!Number.isSafeInteger(messageId) || messageId < 1 || !["buyer", "gardener"].includes(req.user.role)) {
      return res.status(400).json({ success: false, message: "Invalid message image request." });
    }
    const [rows] = await db.query(
      `SELECT message_id, sender_id, receiver_id, attachment_path, attachment_type, deleted_at
       FROM messages WHERE message_id = ?`,
      [messageId],
    );
    const message = rows[0];
    if (!message || (Number(message.sender_id) !== userId && Number(message.receiver_id) !== userId)) {
      return res.status(404).json({ success: false, message: "Message image not found." });
    }
    if (message.deleted_at || message.attachment_type !== "image" || !message.attachment_path) {
      return res.status(404).json({ success: false, message: "This message image is no longer available." });
    }
    const filePath = path.join(privateChatMediaDirectory, path.basename(message.attachment_path));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(filePath, (error) => {
      if (error && !res.headersSent) res.status(error.statusCode || 404).json({ success: false, message: "Message image could not be loaded." });
    });
  } catch (error) {
    console.error("Get Chat Media Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load the message image." });
  }
}

async function editMessage(req, res) {
  try {
    const userId = Number(getUserId(req.user));
    const messageId = Number(req.params.messageId);
    const messageText = typeof req.body?.message_text === "string" ? req.body.message_text.trim() : "";
    if (!["buyer", "gardener"].includes(req.user.role) || !Number.isSafeInteger(messageId) || messageId < 1 || !messageText || messageText.length > 2000) {
      return res.status(400).json({ success: false, message: "Enter a message of 1 to 2,000 characters." });
    }
    const [rows] = await db.query(
      `SELECT message_id, sender_id, receiver_id, attachment_path, deleted_at
       FROM messages WHERE message_id = ?`,
      [messageId],
    );
    const message = rows[0];
    if (!message) return res.status(404).json({ success: false, message: "Message not found." });
    if (Number(message.sender_id) !== userId) return res.status(403).json({ success: false, message: "You can edit only your own messages." });
    if (message.deleted_at) return res.status(409).json({ success: false, message: "Deleted messages cannot be edited." });
    if (message.attachment_path) return res.status(400).json({ success: false, message: "Photo messages cannot be edited." });
    const [updateResult] = await db.query(
      "UPDATE messages SET message_text = ?, edited_at = NOW() WHERE message_id = ? AND sender_id = ? AND deleted_at IS NULL",
      [messageText, messageId, userId],
    );
    if (!updateResult.affectedRows) return res.status(409).json({ success: false, message: "This message can no longer be edited." });
    const editedMessage = {
      message_id: messageId,
      sender_id: Number(message.sender_id),
      receiver_id: Number(message.receiver_id),
      message_text: messageText,
      edited_at: new Date().toISOString(),
      deleted_at: null,
      attachment_type: null,
      attachment_url: null,
    };
    emitToUser(message.sender_id, "chat:edited", editedMessage);
    emitToUser(message.receiver_id, "chat:edited", editedMessage);
    return res.status(200).json({ success: true, message: "Message updated.", data: editedMessage });
  } catch (error) {
    console.error("Edit Chat Message Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not edit the message." });
  }
}

async function deleteMessage(req, res) {
  try {
    const userId = Number(getUserId(req.user));
    const messageId = Number(req.params.messageId);
    if (!["buyer", "gardener"].includes(req.user.role) || !Number.isSafeInteger(messageId) || messageId < 1) {
      return res.status(400).json({ success: false, message: "Invalid message ID." });
    }
    const [rows] = await db.query(
      `SELECT message_id, sender_id, receiver_id, attachment_path, deleted_at
       FROM messages WHERE message_id = ?`,
      [messageId],
    );
    const message = rows[0];
    if (!message) return res.status(404).json({ success: false, message: "Message not found." });
    if (Number(message.sender_id) !== userId) return res.status(403).json({ success: false, message: "You can delete only your own messages." });
    if (message.deleted_at) return res.status(409).json({ success: false, message: "This message was already deleted." });
    const deletedAt = new Date().toISOString();
    const [updateResult] = await db.query(
      `UPDATE messages SET message_text = '', attachment_path = NULL, attachment_type = NULL,
         deleted_at = NOW() WHERE message_id = ? AND sender_id = ? AND deleted_at IS NULL`,
      [messageId, userId],
    );
    if (!updateResult.affectedRows) return res.status(409).json({ success: false, message: "This message was already deleted." });
    await removePrivateChatImage(message.attachment_path);
    const event = { message_id: messageId, sender_id: Number(message.sender_id), receiver_id: Number(message.receiver_id), deleted_at: deletedAt };
    emitToUser(message.sender_id, "chat:deleted", event);
    emitToUser(message.receiver_id, "chat:deleted", event);
    return res.status(200).json({ success: true, message: "Message deleted for both people in this chat.", data: event });
  } catch (error) {
    console.error("Delete Chat Message Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not delete the message." });
  }
}

// 4. Mark messages as read
const markAsRead = async (req, res) => {
  try {
    const currentUserId = getUserId(req.user);
    const senderId = Number(req.params.userId);
    if (!Number.isSafeInteger(senderId) || senderId < 1 || !await hasOrderRelationship(db, currentUserId, senderId)) {
      return res.status(403).json({ success: false, message: "This conversation is not available." });
    }

    await db.query(
      "UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ?",
      [senderId, currentUserId]
    );

    emitToUser(senderId, "chat:messages_read", { readBy: currentUserId });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Mark Read Error:", error);
    return res.status(500).json({ success: false, message: "Could not mark as read." });
  }
};

module.exports = {
  messageImageUpload,
  getContacts,
  getConversations,
  getMessages,
  sendMessage,
  uploadMessageImage,
  getMessageMedia,
  editMessage,
  deleteMessage,
  markAsRead,
};

