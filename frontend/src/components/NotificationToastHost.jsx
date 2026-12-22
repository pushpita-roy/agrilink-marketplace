/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Gavel, Package, X } from "lucide-react";
import { useRealtime } from "../context/RealtimeContext";

export default function NotificationToastHost() {
  const realtime = useRealtime();
  const notification = realtime?.lastNotification;
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const isNewHarvest = notification?.notification_type === "new_product" && notification.related_product_id;
    const isAuctionCancellation = notification?.notification_type === "reverse_auction" && notification.title === "Buyer cancelled live price request";
    if (!isNewHarvest && !isAuctionCancellation) return;
    setToast(notification);
  }, [notification]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(null), 9000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  if (!toast) return null;
  const isAuctionCancellation = toast.notification_type === "reverse_auction";

  return (
    <div style={{ position: "fixed", zIndex: 1190, top: 84, right: 16, width: "min(390px, calc(100vw - 28px))" }}>
      <section role="status" aria-live="polite" style={{ position: "relative", padding: "14px 42px 13px 14px", border: "1px solid #bbf7d0", borderLeft: "5px solid #16804a", borderRadius: 13, background: "#fff", boxShadow: "0 12px 34px rgba(15, 23, 42, 0.2)" }}>
        <button
          type="button"
          onClick={() => setToast(null)}
          aria-label="Dismiss notification"
          style={{ position: "absolute", top: 8, right: 8, display: "flex", border: 0, borderRadius: 6, padding: 5, background: "transparent", color: "#64748b", cursor: "pointer" }}
        >
          <X size={16} />
        </button>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <span style={{ display: "grid", placeItems: "center", width: 34, height: 34, flex: "0 0 34px", borderRadius: 10, color: "#166534", background: "#dcfce7" }}>
            {isAuctionCancellation ? <Gavel size={18} /> : <Package size={18} />}
          </span>
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: "block", color: "#111827", fontSize: ".9rem", marginBottom: 3 }}>{toast.title}</strong>
            <p style={{ color: "#4b5563", fontSize: ".83rem", lineHeight: 1.4, margin: "0 0 7px", overflowWrap: "anywhere" }}>{toast.message}</p>
            <Link to={isAuctionCancellation ? "/gardener/auctions" : `/products/${toast.related_product_id}`} onClick={() => setToast(null)} style={{ color: "#166534", fontSize: ".8rem", fontWeight: 750, textDecoration: "none" }}>
              {isAuctionCancellation ? "Open live buyer requests" : "View new harvest"}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
