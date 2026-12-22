const db = require("../config/db");

// Get active FAQs for chip suggestions
const getFaqs = async (req, res) => {
  try {
    const [faqs] = await db.query(
      "SELECT faq_id, question, answer, category FROM chatbot_faqs WHERE is_active = 1 ORDER BY faq_id ASC"
    );
    return res.status(200).json({ success: true, data: faqs });
  } catch (error) {
    console.error("Get FAQs Error:", error);
    return res.status(500).json({ success: false, message: "Could not load FAQs." });
  }
};

// Process user message
const askChatbot = async (req, res) => {
  try {
    const { message } = req.body;

    if (!message || message.trim() === "") {
      return res
        .status(400)
        .json({ success: false, message: "Message is required." });
    }

    const cleanMsg = message.toLowerCase().trim();
    const words = cleanMsg.split(/[\s,?.!]+/).filter((w) => w.length > 1);

    // Fetch active FAQs from the database
    const [faqs] = await db.query(
      "SELECT faq_id, question, answer, keywords FROM chatbot_faqs WHERE is_active = 1",
    );

    let bestMatch = null;
    let highestScore = 0;

    for (const faq of faqs) {
      let score = 0;
      const faqKeywords = (faq.keywords || "")
        .toLowerCase()
        .split(",")
        .map((k) => k.trim());

      words.forEach((word) => {
        if (faqKeywords.includes(word)) score += 3;
        if (faq.question.toLowerCase().includes(word)) score += 1.5;
        if (faq.answer.toLowerCase().includes(word)) score += 0.5;
      });

      if (score > highestScore) {
        highestScore = score;
        bestMatch = faq;
      }
    }

    if (bestMatch && highestScore >= 2) {
      return res.status(200).json({
        success: true,
        answer: bestMatch.answer,
        matched_question: bestMatch.question,
      });
    }

    // Keyword rule-based fallback handlers if not found in DB
    if (cleanMsg.includes("register") || cleanMsg.includes("sign up") || cleanMsg.includes("join") || cleanMsg.includes("account")) {
      return res.status(200).json({
        success: true,
        answer: "To join AgriLink, click 'Join AgriLink' on the top right. You can register as a 'Buyer' to discover and purchase hyper-local crops, or as a 'Gardener' to list your rooftop harvests.",
        matched_question: "How do I register an account?",
      });
    }

    if (cleanMsg.includes("sell") || cleanMsg.includes("list") || cleanMsg.includes("crop") || cleanMsg.includes("product") || cleanMsg.includes("add")) {
      return res.status(200).json({
        success: true,
        answer: "To sell fresh produce, log in as a Gardener and navigate to 'Gardener Studio' -> 'List New Crop'. Upload a photo, set your price and stock, and buyers in your neighborhood can order directly.",
        matched_question: "How can I list my produce?",
      });
    }

    if (cleanMsg.includes("order") || cleanMsg.includes("buy") || cleanMsg.includes("cart") || cleanMsg.includes("basket")) {
      return res.status(200).json({
        success: true,
        answer: "To buy fresh crops, browse the 'Explore Market' page, select items from nearby rooftop growers, add them to your basket, and proceed to checkout with Cash-on-Pickup.",
        matched_question: "How do I order produce?",
      });
    }

    if (cleanMsg.includes("pickup") || cleanMsg.includes("delivery") || cleanMsg.includes("collect") || cleanMsg.includes("location") || cleanMsg.includes("where")) {
      return res.status(200).json({
        success: true,
        answer: "AgriLink uses a convenient Cash-on-Pickup model within 3km of your neighborhood. When your order status changes to 'Ready for Pickup', visit the gardener's designated pickup spot listed on your order details page.",
        matched_question: "How does pickup work?",
      });
    }

    if (cleanMsg.includes("weather") || cleanMsg.includes("rain") || cleanMsg.includes("temp") || cleanMsg.includes("climate")) {
      return res.status(200).json({
        success: true,
        answer: "You can check live rooftop microclimate conditions and tailored urban gardening tips on our 'Weather & Garden Tips' page at /weather.",
        matched_question: "Where can I view weather tips?",
      });
    }

    // Default polite response
    return res.status(200).json({
      success: true,
      answer:
        "I'm here to assist you with AgriLink! You can ask about registering as a buyer or gardener, 3km discovery, listing rooftop crops, order pickup instructions, or weather tips.",
      matched_question: null,
    });
  } catch (error) {
    console.error("Chatbot Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Chatbot service error." });
  }
};

module.exports = { askChatbot, getFaqs };
