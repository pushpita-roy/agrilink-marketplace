const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");
const chatController = require("../controllers/chatController");
const {
  getConversations,
  getContacts,
  getMessages,
  sendMessage,
  markAsRead,
} = chatController;

router.use(authMiddleware);

router.post("/upload-image", requireRole("buyer", "gardener"), chatController.messageImageUpload.single("image"), chatController.uploadMessageImage);
router.get("/media/:messageId", requireRole("buyer", "gardener"), chatController.getMessageMedia);
router.get("/conversations", getConversations);
router.get("/contacts", getContacts);
router.get("/messages/:userId", getMessages);
router.post("/send", sendMessage);
router.patch("/messages/:messageId", requireRole("buyer", "gardener"), chatController.editMessage);
router.delete("/messages/:messageId", requireRole("buyer", "gardener"), chatController.deleteMessage);
router.put("/read/:userId", markAsRead);

module.exports = router;

