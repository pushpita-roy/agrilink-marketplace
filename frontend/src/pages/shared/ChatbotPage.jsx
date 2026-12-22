import { useState, useEffect, useRef } from "react";
import axiosClient from "../../api/axiosClient";
import {
  Send,
  Sparkles,
  HelpCircle,
  ShoppingBag,
  UserPlus,
  MapPin,
  ShieldCheck,
  Bot,
} from "lucide-react";

export default function ChatbotPage() {
  const [messages, setMessages] = useState([
    {
      sender: "bot",
      text: "Hello! I am your AgriLink Virtual Assistant. How can I help you today? You can ask about our 3km neighborhood radius, listing surplus rooftop crops, picking up produce, or select a question below.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleSendMessage = async (textToSend) => {
    const query = textToSend || input;
    if (!query.trim() || loading) return;

    setMessages((prev) => [...prev, { sender: "user", text: query }]);
    if (!textToSend) setInput("");
    setLoading(true);

    try {
      const res = await axiosClient.post("/chatbot/ask", { message: query });
      if (res.data.success) {
        setMessages((prev) => [
          ...prev,
          { sender: "bot", text: res.data.answer },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: "I am having trouble connecting to the knowledge base right now. Please explore our About page or reach out to support.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const assistanceTopics = [
    {
      title: "Registration Help",
      icon: <UserPlus size={16} />,
      prompt: "How do I register an account as a buyer or gardener?",
    },
    {
      title: "Listing Rooftop Crops",
      icon: <Sparkles size={16} />,
      prompt: "How do I list surplus vegetables from my balcony?",
    },
    {
      title: "3km Hyper-Local Radius",
      icon: <MapPin size={16} />,
      prompt: "What is the 3km radius discovery rule?",
    },
    {
      title: "Pickup & Payments",
      icon: <ShoppingBag size={16} />,
      prompt: "How do I pick up my ordered produce and pay?",
    },
    {
      title: "Rooftop Privacy",
      icon: <ShieldCheck size={16} />,
      prompt: "Is my home address visible to everyone on AgriLink?",
    },
  ];

  return (
    <div style={{ maxWidth: "1000px", margin: "2rem auto", padding: "0 1.5rem" }}>
      {/* Title */}
      <div style={{ textAlign: "center", marginBottom: "2rem" }}>
        <div
          style={{
            display: "inline-flex",
            background: "#eaf6ee",
            color: "#1e7040",
            padding: "12px",
            borderRadius: "50%",
            marginBottom: "0.75rem",
          }}
        >
          <Bot size={32} />
        </div>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#1f2937" }}>
          AgriLink Virtual Assistant
        </h1>
        <p style={{ color: "#6b7280", fontSize: "0.95rem", maxWidth: "600px", margin: "0 auto" }}>
          Instant rule-based guidance for urban gardeners, buyers, pickup instructions, and zero food-mile commerce.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 2fr",
          gap: "1.75rem",
          alignItems: "start",
        }}
      >
        {/* Left: Quick FAQs & Guides */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          <div
            style={{
              background: "#fff",
              borderRadius: "14px",
              border: "1px solid #e5e7eb",
              padding: "1.5rem",
            }}
          >
            <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "6px" }}>
              <HelpCircle size={18} color="#1e7040" /> Frequent Questions
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {assistanceTopics.map((topic, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendMessage(topic.prompt)}
                  style={{
                    background: "#f9fafb",
                    border: "1px solid #e5e7eb",
                    borderRadius: "8px",
                    padding: "0.6rem 0.8rem",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    color: "#374151",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ color: "#1e7040" }}>{topic.icon}</span>
                  <span>{topic.title}</span>
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              background: "#eaf6ee",
              borderRadius: "14px",
              padding: "1.25rem",
              border: "1px solid #bbf7d0",
            }}
          >
            <h4 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#1e7040", marginBottom: "4px" }}>
              💡 About AgriLink Assistant
            </h4>
            <p style={{ fontSize: "0.8rem", color: "#166534", lineHeight: 1.5 }}>
              Powered by our rule-based knowledge engine, this assistant answers queries based on official platform guidelines.
            </p>
          </div>
        </div>

        {/* Right: Interactive Chat Interface */}
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            border: "1px solid #e5e7eb",
            height: "560px",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            boxShadow: "0 4px 15px rgba(0,0,0,0.03)",
          }}
        >
          {/* Header */}
          <div
            style={{
              background: "#1e7040",
              color: "#fff",
              padding: "1rem 1.5rem",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <Bot size={22} />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>AgriLink Assistant</div>
              <div style={{ fontSize: "0.75rem", opacity: 0.85 }}>Rule-based AI support</div>
            </div>
          </div>

          {/* Messages Body */}
          <div
            style={{
              flex: 1,
              padding: "1.25rem",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
              background: "#f9fafb",
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: m.sender === "user" ? "flex-end" : "flex-start",
                  gap: "8px",
                }}
              >
                {m.sender === "bot" && (
                  <div
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "50%",
                      background: "#1e7040",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.8rem",
                      flexShrink: 0,
                    }}
                  >
                    🌱
                  </div>
                )}
                <div
                  style={{
                    maxWidth: "75%",
                    padding: "0.85rem 1.1rem",
                    borderRadius: m.sender === "user" ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                    background: m.sender === "user" ? "#1e7040" : "#fff",
                    color: m.sender === "user" ? "#fff" : "#1f2937",
                    fontSize: "0.9rem",
                    lineHeight: 1.5,
                    border: m.sender === "bot" ? "1px solid #e5e7eb" : "none",
                    boxShadow: "0 2px 5px rgba(0,0,0,0.03)",
                  }}
                >
                  {m.text}
                </div>
              </div>
            ))}

            {loading && (
              <div style={{ display: "flex", gap: "8px", alignItems: "center", color: "#6b7280", fontSize: "0.85rem" }}>
                <span>🌱 AgriLink is searching rules...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            style={{
              padding: "1rem",
              background: "#fff",
              borderTop: "1px solid #e5e7eb",
              display: "flex",
              gap: "10px",
            }}
          >
            <input
              type="text"
              placeholder="Ask a question (e.g., 'How does pickup work?')..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              style={{
                flex: 1,
                padding: "0.75rem 1rem",
                borderRadius: "8px",
                border: "1px solid #d1d5db",
                outline: "none",
                fontSize: "0.9rem",
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.75rem 1.25rem",
                borderRadius: "8px",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Send size={16} /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

