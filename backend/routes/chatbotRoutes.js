const express = require("express");
const router = express.Router();
const { askChatbot, getFaqs } = require("../controllers/chatbotController");

router.get("/faqs", getFaqs);
router.post("/ask", askChatbot);

module.exports = router;
