import { useEffect } from "react";
import { Link } from "react-router-dom";
import { MessageCircle, X } from "lucide-react";
import { useRealtime } from "../context/RealtimeContext";

function MessageToast({ toast, onDismiss }) {
  useEffect(() => {
    const timeout = window.setTimeout(() => onDismiss(toast.id), 9000);
    return () => window.clearTimeout(timeout);
  }, [onDismiss, toast.id]);

  return (
    <section
      role="status"
      aria-live="polite"
      style={{
        position: "relative",
        width: "min(380px, calc(100vw - 28px))",
        padding: "14px 42px 13px 14px",
        border: "1px solid #bbf7d0",
        borderLeft: "5px solid #16804a",
        borderRadius: 13,
        background: "#fff",
        boxShadow: "0 12px 34px rgba(15, 23, 42, 0.2)",
        animation: "agrilink-message-toast-in 180ms ease-out",
      }}
    >
      <button
        type="button"
        aria-label={`Dismiss message from ${toast.senderName}`}
        onClick={() => onDismiss(toast.id)}
        style={{ position: "absolute", top: 8, right: 8, display: "flex", border: 0, borderRadius: 6, padding: 5, background: "transparent", color: "#64748b", cursor: "pointer" }}
      >
        <X size={16} />
      </button>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <span style={{ display: "grid", placeItems: "center", width: 34, height: 34, flex: "0 0 34px", borderRadius: 10, color: "#166534", background: "#dcfce7" }}>
          <MessageCircle size={18} />
        </span>
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: "block", color: "#111827", fontSize: ".9rem", marginBottom: 3 }}>
            New message from {toast.senderName}
          </strong>
          <p style={{ color: "#4b5563", fontSize: ".83rem", lineHeight: 1.4, margin: "0 0 7px", overflowWrap: "anywhere" }}>
            {toast.preview}
          </p>
          <Link
            to={`/messages?userId=${encodeURIComponent(toast.senderId)}`}
            onClick={() => onDismiss(toast.id)}
            style={{ color: "#166534", fontSize: ".8rem", fontWeight: 750, textDecoration: "none" }}
          >
            View message
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function MessageToastHost() {
  const realtime = useRealtime();
  const toasts = realtime?.messageToasts || [];
  const dismiss = realtime?.dismissMessageToast || (() => {});

  if (!toasts.length) return null;

  return (
    <div style={{ position: "fixed", zIndex: 1200, top: 84, right: 16, display: "grid", gap: 10, pointerEvents: "none" }}>
      <style>{`@keyframes agrilink-message-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: translateY(0); } }`}</style>
      {toasts.map((toast) => (
        <div key={toast.id} style={{ pointerEvents: "auto" }}>
          <MessageToast toast={toast} onDismiss={dismiss} />
        </div>
      ))}
    </div>
  );
}
