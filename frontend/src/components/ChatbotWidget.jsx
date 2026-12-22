import { useState } from "react";
import axiosClient from "../api/axiosClient";
import { MessageCircle, X, Send } from "lucide-react";

export default function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: "bot",
      text: "Hello! I am your AgriLink assistant. Ask me about 3km radius pickup, selling harvests, or platform rules.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userText = input.trim();
    setMessages((prev) => [...prev, { sender: "user", text: userText }]);
    setInput("");
    setLoading(true);

    try {
      const res = await axiosClient.post("/chatbot/ask", { message: userText });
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
          text: "Sorry, I am having trouble connecting to the support service.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{ position: "fixed", bottom: "24px", right: "24px", zIndex: 1000 }}
    >
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          style={{
            background: "#1e7040",
            color: "#fff",
            border: "none",
            borderRadius: "50%",
            width: "56px",
            height: "56px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 14px rgba(0,0,0,0.15)",
            cursor: "pointer",
          }}
        >
          <MessageCircle size={26} />
        </button>
      )}

      {isOpen && (
        <div
          style={{
            width: "340px",
            height: "460px",
            background: "#fff",
            borderRadius: "16px",
            boxShadow: "0 8px 30px rgba(0,0,0,0.15)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            border: "1px solid #e5e7eb",
          }}
        >
          {/* Header */}
          <div
            style={{
              background: "#1e7040",
              color: "#fff",
              padding: "1rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>
              🌱 AgriLink Assistant
            </span>
            <button
              onClick={() => setIsOpen(false)}
              style={{
                background: "none",
                border: "none",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Message List */}
          <div
            style={{
              flex: 1,
              padding: "1rem",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.sender === "user" ? "flex-end" : "flex-start",
                  background: m.sender === "user" ? "#1e7040" : "#f3f4f6",
                  color: m.sender === "user" ? "#fff" : "#1f2937",
                  padding: "8px 12px",
                  borderRadius: "12px",
                  maxWidth: "80%",
                  fontSize: "0.85rem",
                  lineHeight: 1.4,
                }}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                Thinking...
              </div>
            )}
          </div>

          {/* Input Box */}
          <form
            onSubmit={handleSend}
            style={{
              display: "flex",
              borderTop: "1px solid #e5e7eb",
              padding: "8px",
            }}
          >
            <input
              type="text"
              placeholder="Ask a question..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                padding: "8px",
                fontSize: "0.85rem",
              }}
            />
            <button
              type="submit"
              disabled={loading}
              style={{
                background: "none",
                border: "none",
                color: "#1e7040",
                cursor: "pointer",
                padding: "0 8px",
              }}
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
