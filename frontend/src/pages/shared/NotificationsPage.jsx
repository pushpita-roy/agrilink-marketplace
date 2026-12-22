/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect, useContext } from "react";
import axiosClient from "../../api/axiosClient";
import { AuthContext } from "../../context/AuthContext";
import {
  Bell,
  Package,
  ShoppingBag,
  Info,
  Check,
  Clock,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useRealtime } from "../../context/RealtimeContext";

export default function NotificationsPage() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const realtime = useRealtime() || {};
  const { socket } = realtime;

  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState("all"); // 'all' or 'unread'
  const [loading, setLoading] = useState(true);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get("/notifications");
      if (res.data.success) {
        setNotifications(res.data.data);
      }
    } catch (err) {
      console.error("Notifications fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNotification = (notification) => {
      if (!notification?.notification_id || Number(notification.user_id) !== Number(user?.userId || user?.user_id || user?.id)) return;
      setNotifications((current) => current.some((item) => Number(item.notification_id) === Number(notification.notification_id))
        ? current
        : [notification, ...current].slice(0, 50));
    };
    socket.on("notification:new", handleNotification);
    return () => socket.off("notification:new", handleNotification);
  }, [socket, user?.userId, user?.user_id, user?.id]);

  const handleMarkAsRead = async (id) => {
    try {
      await axiosClient.put(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.notification_id === id ? { ...n, is_read: 1 } : n))
      );
    } catch (err) {
      console.error("Mark read error:", err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await axiosClient.put("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch (err) {
      console.error("Mark all read error:", err);
    }
  };

  const openNotification = async (notification) => {
    if (!notification.is_read) await handleMarkAsRead(notification.notification_id);
    if (notification.related_auction_id || notification.notification_type === "reverse_auction") {
      navigate(user?.role === "gardener" ? "/gardener/auctions" : "/buyer/auctions");
      return;
    }
    if (notification.related_negotiation_id || notification.notification_type === "negotiation") {
      navigate(user?.role === "gardener" ? "/gardener/dashboard" : "/buyer/dashboard");
      return;
    }
    if (notification.related_order_id) {
      navigate(user?.role === "admin" ? "/admin/orders" : user?.role === "gardener" ? "/gardener/orders" : "/buyer/orders");
      return;
    }
    if (notification.related_product_id) navigate(`/products/${notification.related_product_id}`);
  };

  const filtered = filter === "unread" ? notifications.filter((n) => !n.is_read) : notifications;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const getIcon = (type) => {
    switch (type) {
      case "new_order":
        return <ShoppingBag size={20} color="#1e7040" />;
      case "order_update":
        return <Package size={20} color="#0284c7" />;
      case "new_product":
        return <Package size={20} color="#15803d" />;
      case "account":
        return <Info size={20} color="#16a34a" />;
      default:
        return <Bell size={20} color="#6b7280" />;
    }
  };

  return (
    <div style={{ maxWidth: "800px", margin: "2.5rem auto", padding: "0 1.5rem" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.5rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              background: "#eaf6ee",
              color: "#1e7040",
              padding: "10px",
              borderRadius: "12px",
            }}
          >
            <Bell size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#1f2937" }}>
              Notifications
            </h1>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Stay informed on order progress, pickup schedules, and listings.
            </p>
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllAsRead}
            style={{
              background: "#eaf6ee",
              color: "#1e7040",
              border: "none",
              padding: "0.5rem 1rem",
              borderRadius: "8px",
              fontSize: "0.85rem",
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Check size={16} /> Mark all as read
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "1.5rem" }}>
        <button
          onClick={() => setFilter("all")}
          style={{
            background: filter === "all" ? "#1e7040" : "#f3f4f6",
            color: filter === "all" ? "#fff" : "#374151",
            border: "none",
            padding: "0.5rem 1.2rem",
            borderRadius: "20px",
            fontWeight: 600,
            fontSize: "0.85rem",
            cursor: "pointer",
          }}
        >
          All ({notifications.length})
        </button>
        <button
          onClick={() => setFilter("unread")}
          style={{
            background: filter === "unread" ? "#1e7040" : "#f3f4f6",
            color: filter === "unread" ? "#fff" : "#374151",
            border: "none",
            padding: "0.5rem 1.2rem",
            borderRadius: "20px",
            fontWeight: 600,
            fontSize: "0.85rem",
            cursor: "pointer",
          }}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {/* Notifications List */}
      {loading ? (
        <p style={{ textAlign: "center", color: "#6b7280", padding: "3rem" }}>Loading alerts...</p>
      ) : filtered.length === 0 ? (
        <div
          style={{
            background: "#fff",
            borderRadius: "14px",
            border: "1px solid #e5e7eb",
            padding: "3.5rem 1.5rem",
            textAlign: "center",
            color: "#6b7280",
          }}
        >
          <Bell size={40} style={{ margin: "0 auto 10px", opacity: 0.3 }} />
          <p style={{ fontWeight: 600 }}>No notifications to display.</p>
          <p style={{ fontSize: "0.85rem" }}>You are completely caught up!</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          {filtered.map((n) => (
            <div
              key={n.notification_id}
              onClick={() => (n.related_auction_id || n.related_negotiation_id || n.related_order_id || n.related_product_id || ["reverse_auction", "negotiation"].includes(n.notification_type)) && openNotification(n)}
              style={{
                background: n.is_read ? "#fff" : "#f0fdf4",
                border: n.is_read ? "1px solid #e5e7eb" : "1.5px solid #86efac",
                borderRadius: "12px",
                padding: "1.2rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "1rem",
                boxShadow: n.is_read ? "none" : "0 2px 8px rgba(22, 101, 52, 0.05)",
                cursor: (n.related_auction_id || n.related_negotiation_id || n.related_order_id || n.related_product_id || ["reverse_auction", "negotiation"].includes(n.notification_type)) ? "pointer" : "default",
              }}
            >
              <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                <div
                  style={{
                    background: "#f3f4f6",
                    padding: "8px",
                    borderRadius: "10px",
                    display: "flex",
                  }}
                >
                  {getIcon(n.notification_type)}
                </div>
                <div>
                  <h4 style={{ fontSize: "0.95rem", fontWeight: 700, color: "#1f2937", marginBottom: "3px" }}>
                    {n.title}
                  </h4>
                  <p style={{ fontSize: "0.85rem", color: "#4b5563", lineHeight: 1.4, margin: "2px 0 6px" }}>
                    {n.message}
                  </p>
                  <span style={{ fontSize: "0.75rem", color: "#9ca3af", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                    <Clock size={12} /> {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
              </div>

              {!n.is_read && (
                <button
                  onClick={(event) => { event.stopPropagation(); handleMarkAsRead(n.notification_id); }}
                  style={{
                    background: "#fff",
                    border: "1px solid #d1d5db",
                    color: "#374151",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Mark read
                </button>
              )}
              {n.related_product_id && (
                <button
                  type="button"
                  onClick={async (event) => {
                    event.stopPropagation();
                    if (!n.is_read) await handleMarkAsRead(n.notification_id);
                    navigate(`/products/${n.related_product_id}`);
                  }}
                  style={{ background: "#166534", border: 0, color: "#fff", padding: "6px 10px", borderRadius: 7, fontSize: ".78rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                >
                  View produce
                </button>
              )}
              {(n.related_auction_id || n.related_negotiation_id || n.related_order_id || ["reverse_auction", "negotiation"].includes(n.notification_type)) && (
                <button
                  type="button"
                  onClick={(event) => { event.stopPropagation(); openNotification(n); }}
                  style={{ background: "#174b35", border: 0, color: "#fff", padding: "6px 10px", borderRadius: 7, fontSize: ".78rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                >
                  Open {n.related_auction_id || n.notification_type === "reverse_auction" ? "request" : n.related_negotiation_id || n.notification_type === "negotiation" ? "negotiation" : "order"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

