import { useState, useEffect, useContext, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { AuthContext } from "../../context/AuthContext";
import { useRealtime } from "../../context/RealtimeContext";
import {
  ShoppingBag,
  Clock,
  MapPin,
  ArrowRight,
  CloudSun,
  Package,
  Plus,
  Sparkles,
  Handshake,
  Check,
} from "lucide-react";

export default function BuyerDashboard() {
  const { user } = useContext(AuthContext);
  const { socket } = useRealtime() || {};
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [negotiations, setNegotiations] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // Counteroffer modal state
  const [counterModal, setCounterModal] = useState({ open: false, negotiation: null, price: "", note: "" });

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Fetch buyer orders
      const ordersRes = await axiosClient.get("/orders/buyer");
      if (ordersRes.data.success) {
        setOrders(ordersRes.data.data);
      }

      // 2. Fetch negotiations
      const negRes = await axiosClient.get("/negotiations/buyer");
      if (negRes.data.success) {
        setNegotiations(negRes.data.data);
      }

      // 3. Fetch profile & preferences
      const profileRes = await axiosClient.get("/users/buyer-profile");
      if (profileRes.data.success) {
        setProfile(profileRes.data);
      }

      // 4. Fetch recommended harvests
      const productsRes = await axiosClient.get("/products");
      if (productsRes.data.success) {
        setRecommended(productsRes.data.data.slice(0, 4));
      }
    } catch (err) {
      console.error("Buyer Dashboard Fetch Error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(fetchDashboardData, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchDashboardData]);

  // Real-time socket events for negotiations and orders
  useEffect(() => {
    if (!socket) return;
    const handleNegUpdate = () => {
      axiosClient.get("/negotiations/buyer").then((res) => {
        if (res.data.success) setNegotiations(res.data.data);
      });
    };
    const handleOrderUpdate = () => {
      axiosClient.get("/orders/buyer").then((res) => {
        if (res.data.success) setOrders(res.data.data);
      });
    };

    socket.on("negotiation:updated", handleNegUpdate);
    socket.on("negotiation:new_message", handleNegUpdate);
    socket.on("order:updated", handleOrderUpdate);
    socket.on("order:new", handleOrderUpdate);

    return () => {
      socket.off("negotiation:updated", handleNegUpdate);
      socket.off("negotiation:new_message", handleNegUpdate);
      socket.off("order:updated", handleOrderUpdate);
      socket.off("order:new", handleOrderUpdate);
    };
  }, [socket]);

  // Quick stats
  const totalOrders = orders.length;
  const pendingOrders = orders.filter(
    (o) => o.order_status === "pending" || o.order_status === "accepted" || o.order_status === "ready_for_pickup"
  ).length;
  const completedOrders = orders.filter((o) => o.order_status === "completed" || o.order_status === "delivered").length;
  const activeNegotiations = negotiations.filter((n) => n.status === "pending" || n.status === "countered").length;

  const totalSpent = completedOrders > 0
    ? orders
        .filter((o) => o.order_status === "completed" || o.order_status === "delivered")
        .reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
    : 0;

  const handleAddToCart = async (e, productId) => {
    e.stopPropagation();
    try {
      await axiosClient.post("/orders/cart/add", {
        product_id: productId,
        quantity: 1,
      });
      alert("Added to your basket!");
    } catch (err) {
      alert(err.response?.data?.message || "Could not add to basket.");
    }
  };

  // Negotiation actions
  const handleNegotiationAction = async (negotiationId, action, counterPrice, note) => {
    try {
      const res = await axiosClient.post(`/negotiations/${negotiationId}/respond`, {
        action,
        counter_price: counterPrice ? parseFloat(counterPrice) : undefined,
        message: note,
      });
      alert(res.data.message || `Offer marked as ${action}.`);
      setCounterModal({ open: false, negotiation: null, price: "", note: "" });
      fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Action failed.");
    }
  };

  // Convert accepted negotiation to order directly
  const handleConvertToOrder = async (negotiationId) => {
    if (!window.confirm("Confirm purchase and generate an order at this agreed price?")) return;
    try {
      const res = await axiosClient.post(`/negotiations/${negotiationId}/convert-order`, {
        pickup_preference: "Standard Rooftop Pickup",
      });
      if (res.data.success) {
        alert("🎉 Order placed at agreed price!");
        navigate("/buyer/orders");
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not convert to order.");
    }
  };

  return (
    <div style={{ maxWidth: "1200px", margin: "2rem auto", padding: "0 1.5rem" }}>
      {/* Welcome Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #1e7040 0%, #155724 100%)",
          color: "#fff",
          borderRadius: "16px",
          padding: "2.5rem",
          marginBottom: "2rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1.5rem",
        }}
      >
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: "rgba(255,255,255,0.2)",
              padding: "4px 12px",
              borderRadius: "20px",
              fontSize: "0.8rem",
              fontWeight: 700,
              marginBottom: "0.75rem",
              textTransform: "uppercase",
            }}
          >
            <Sparkles size={14} /> Hyperlocal Marketplace
          </div>
          <h1 style={{ fontSize: "2rem", fontWeight: 800, marginBottom: "0.5rem" }}>
            Hello, {user?.fullName || "Neighbor"}! 🌿
          </h1>
          <p style={{ opacity: 0.9, fontSize: "0.95rem", maxWidth: "600px" }}>
            Discover fresh rooftop produce from neighborhood growers within walking distance. Zero food-miles, directly to your table.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={() => navigate("/explore")}
            style={{
              background: "#fff",
              color: "#1e7040",
              border: "none",
              padding: "0.75rem 1.4rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.9rem",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer",
            }}
          >
            <ShoppingBag size={18} /> Explore Market
          </button>
          <button
            onClick={() => navigate("/cart")}
            style={{
              background: "rgba(255,255,255,0.15)",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.4)",
              padding: "0.75rem 1.4rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
            }}
          >
            View Basket
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1.25rem",
          marginBottom: "2.5rem",
        }}
      >
        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Total Orders</span>
            <Package size={18} color="#1e7040" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1f2937" }}>{totalOrders}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>Orders placed with urban growers</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Active Offers</span>
            <Handshake size={18} color="#d97706" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#d97706" }}>{activeNegotiations}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>Live price negotiations</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Active Orders</span>
            <Clock size={18} color="#f59e0b" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#f59e0b" }}>{pendingOrders}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>In progress or out for delivery</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Total Spent</span>
            <span style={{ fontWeight: 800, color: "#1e7040" }}>BDT</span>
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1e7040" }}>BDT {totalSpent.toFixed(2)}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>Direct hyperlocal purchases</span>
        </div>
      </div>

      {/* Active Negotiations & Smart Bidding Section */}
      <div
        style={{
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid #e5e7eb",
          padding: "1.75rem",
          marginBottom: "2.5rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1f2937", display: "flex", alignItems: "center", gap: "8px" }}>
              <Handshake size={20} color="#d97706" /> Price Negotiations & Offers
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem", margin: "2px 0 0" }}>
              Real-time bargaining rounds between you and neighborhood rooftop growers.
            </p>
          </div>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#d97706", background: "#fef3c7", padding: "4px 10px", borderRadius: "20px" }}>
            {negotiations.length} Negotiations
          </span>
        </div>

        {negotiations.length === 0 ? (
          <div style={{ textAlign: "center", padding: "2rem", color: "#6b7280", background: "#fafafa", borderRadius: "10px" }}>
            <p style={{ margin: 0, fontWeight: 600 }}>You haven't made any price offers yet.</p>
            <p style={{ margin: "4px 0 0", fontSize: "0.8rem" }}>
              When viewing a crop on the marketplace, click <strong>"Make Offer"</strong> to propose a custom rate!
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {negotiations.map((neg) => {
              const statusBadges = {
                pending: { bg: "#fef3c7", color: "#92400e", label: "Awaiting Gardener" },
                countered: { bg: "#eff6ff", color: "#1e40af", label: "Gardener Counteroffered" },
                accepted: { bg: "#dcfce7", color: "#166534", label: "Offer Accepted!" },
                rejected: { bg: "#fee2e2", color: "#991b1b", label: "Offer Declined" },
                converted_to_order: { bg: "#f3f4f6", color: "#374151", label: "Order Placed" },
                expired: { bg: "#f3f4f6", color: "#6b7280", label: "Expired" },
              };
              const badge = statusBadges[neg.status] || statusBadges.pending;

              return (
                <div
                  key={neg.negotiation_id}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: "10px",
                    padding: "1.25rem",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "1rem",
                    background: neg.status === "countered" ? "#f8fafc" : "#fff",
                  }}
                >
                  <div style={{ flex: "1 1 320px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <span style={{ fontWeight: 800, fontSize: "1rem", color: "#111827" }}>
                        {neg.product_name}
                      </span>
                      <span
                        style={{
                          background: badge.bg,
                          color: badge.color,
                          padding: "2px 8px",
                          borderRadius: "10px",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div style={{ fontSize: "0.85rem", color: "#4b5563" }}>
                      Gardener: <strong>{neg.gardener_name}</strong> • Requested Qty: <strong>{neg.requested_quantity} {neg.unit}</strong>
                    </div>

                    <div style={{ display: "flex", gap: "12px", marginTop: "6px", fontSize: "0.82rem" }}>
                      <span>Listed: <del style={{ color: "#9ca3af" }}>BDT {neg.original_unit_price}</del></span>
                      <span>Current Offer: <strong>BDT {neg.current_offered_price}</strong></span>
                      {neg.accepted_unit_price && (
                        <span style={{ color: "#1e7040", fontWeight: 800 }}>
                          Agreed Price: BDT {neg.accepted_unit_price}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions based on negotiation status */}
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    {neg.status === "countered" && (
                      <>
                        <div style={{ fontSize: "0.85rem", color: "#1e40af", fontWeight: 700, marginRight: "4px" }}>
                          Grower Counter: BDT {neg.current_offered_price}/{neg.unit}
                        </div>
                        <button
                          onClick={() => handleNegotiationAction(neg.negotiation_id, "accept")}
                          style={{
                            background: "#1e7040",
                            color: "#fff",
                            border: "none",
                            padding: "6px 12px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            cursor: "pointer",
                          }}
                        >
                          <Check size={14} /> Accept Counter
                        </button>
                        <button
                          onClick={() => setCounterModal({ open: true, negotiation: neg, price: neg.current_offered_price, note: "" })}
                          style={{
                            background: "#eff6ff",
                            color: "#1e40af",
                            border: "1px solid #93c5fd",
                            padding: "6px 12px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Counter Again
                        </button>
                        <button
                          onClick={() => handleNegotiationAction(neg.negotiation_id, "reject")}
                          style={{
                            background: "#fff",
                            color: "#dc2626",
                            border: "1px solid #fca5a5",
                            padding: "6px 12px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {neg.status === "accepted" && (
                      <button
                        onClick={() => handleConvertToOrder(neg.negotiation_id)}
                        style={{
                          background: "#1e7040",
                          color: "#fff",
                          border: "none",
                          padding: "8px 16px",
                          borderRadius: "8px",
                          fontSize: "0.85rem",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        Buy Now at Agreed Price →
                      </button>
                    )}

                    {neg.status === "pending" && (
                      <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                        Waiting for grower review...
                      </span>
                    )}

                    {neg.status === "converted_to_order" && (
                      <button
                        onClick={() => navigate("/buyer/orders")}
                        style={{
                          background: "#f3f4f6",
                          border: "none",
                          padding: "6px 12px",
                          borderRadius: "6px",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: "#374151",
                          cursor: "pointer",
                        }}
                      >
                        View Placed Order →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Grid: Recent Orders & Quick Links */}
      <div
        className="buyer-dashboard-main-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
          gap: "2rem",
          marginBottom: "3rem",
        }}
      >
        {/* Left: Recent Orders */}
        <div
          style={{
            background: "#fff",
            borderRadius: "14px",
            border: "1px solid #e5e7eb",
            padding: "1.75rem",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1.25rem",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1f2937" }}>
                Recent Harvest Orders
              </h2>
              <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
                Track live preparation, delivery status, and pickup spots.
              </p>
            </div>
            <Link
              to="/buyer/orders"
              style={{
                color: "#1e7040",
                fontSize: "0.85rem",
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              View All <ArrowRight size={14} />
            </Link>
          </div>

          {loading ? (
            <p style={{ color: "#6b7280", textAlign: "center", padding: "2rem" }}>Loading orders...</p>
          ) : orders.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "#6b7280" }}>
              <ShoppingBag size={36} style={{ margin: "0 auto 8px", opacity: 0.4 }} />
              <p style={{ fontWeight: 600 }}>No orders placed yet.</p>
              <button
                onClick={() => navigate("/explore")}
                style={{
                  marginTop: "0.75rem",
                  background: "#1e7040",
                  color: "#fff",
                  border: "none",
                  padding: "0.5rem 1.2rem",
                  borderRadius: "6px",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                }}
              >
                Browse Fresh Crops
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {orders.slice(0, 3).map((o) => {
                const statusColors = {
                  pending: { bg: "#fef3c7", text: "#92400e", label: "Pending" },
                  accepted: { bg: "#e0f2fe", text: "#0369a1", label: "Accepted" },
                  preparing_harvest: { bg: "#fef3c7", text: "#b45309", label: "Preparing Harvest" },
                  ready_for_pickup: { bg: "#dcfce7", text: "#166534", label: "Ready for Pickup!" },
                  delivery_assigned: { bg: "#f3e8ff", text: "#6b21a8", label: "Rider Assigned" },
                  out_for_delivery: { bg: "#e0e7ff", text: "#3730a3", label: "Out for Delivery" },
                  delivered: { bg: "#dcfce7", text: "#166534", label: "Delivered" },
                  completed: { bg: "#f3f4f6", text: "#374151", label: "Completed" },
                  declined: { bg: "#fee2e2", text: "#991b1b", label: "Declined" },
                  cancelled: { bg: "#fee2e2", text: "#991b1b", label: "Cancelled" },
                  disputed: { bg: "#fef2f2", text: "#991b1b", label: "Disputed" },
                  refunded: { bg: "#e0e7ff", text: "#3730a3", label: "Refunded" },
                };
                const s = statusColors[o.order_status] || statusColors.pending;

                return (
                  <div
                    key={o.order_id}
                    style={{
                      border: "1px solid #e5e7eb",
                      borderRadius: "10px",
                      padding: "1rem",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "1rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                        <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "#1f2937" }}>
                          {o.order_number}
                        </span>
                        <span
                          style={{
                            background: s.bg,
                            color: s.text,
                            padding: "2px 8px",
                            borderRadius: "10px",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                          }}
                        >
                          {s.label}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                        Grower: <strong>{o.gardener_name}</strong> • {o.gardener_area || "Dhaka"}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "#9ca3af", marginTop: "2px" }}>
                        {new Date(o.created_at).toLocaleDateString()} • 📍 Self pickup
                      </div>
                    </div>

                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1e7040", marginBottom: "4px" }}>
                        BDT {o.total_amount}
                      </div>
                      <button
                        onClick={() => navigate("/buyer/orders")}
                        style={{
                          background: "#f3f4f6",
                          border: "none",
                          padding: "4px 10px",
                          borderRadius: "6px",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: "#374151",
                          cursor: "pointer",
                        }}
                      >
                        Track Order
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Quick Links & Account Overview */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {/* Quick Links */}
          <div
            style={{
              background: "#fff",
              borderRadius: "14px",
              border: "1px solid #e5e7eb",
              padding: "1.5rem",
            }}
          >
            <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1f2937", marginBottom: "1rem" }}>
              Quick Navigation
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <Link
                to="/explore"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  textDecoration: "none",
                  color: "#374151",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  padding: "0.6rem 0.8rem",
                  borderRadius: "8px",
                  background: "#f9fafb",
                }}
              >
                <ShoppingBag size={18} color="#1e7040" /> Browse Hyper-Local Market
              </Link>
              <Link
                to="/cart"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  textDecoration: "none",
                  color: "#374151",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  padding: "0.6rem 0.8rem",
                  borderRadius: "8px",
                  background: "#f9fafb",
                }}
              >
                <Package size={18} color="#1e7040" /> My Shopping Basket
              </Link>
              <Link
                to="/buyer/orders"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  textDecoration: "none",
                  color: "#374151",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  padding: "0.6rem 0.8rem",
                  borderRadius: "8px",
                  background: "#f9fafb",
                }}
              >
                <Clock size={18} color="#1e7040" /> Order Tracking & History
              </Link>
              <Link
                to="/weather"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  textDecoration: "none",
                  color: "#374151",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  padding: "0.6rem 0.8rem",
                  borderRadius: "8px",
                  background: "#f9fafb",
                }}
              >
                <CloudSun size={18} color="#1e7040" /> Rooftop Weather & Growing Tips
              </Link>
            </div>
          </div>

          {/* Account Overview */}
          <div
            style={{
              background: "#fff",
              borderRadius: "14px",
              border: "1px solid #e5e7eb",
              padding: "1.5rem",
            }}
          >
            <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.75rem" }}>
              Account Overview
            </h3>
            <div style={{ fontSize: "0.85rem", color: "#4b5563", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div><strong>Name:</strong> {user?.fullName || "Buyer"}</div>
              <div><strong>Email:</strong> {user?.email}</div>
              <div>
                <strong>Neighborhood:</strong> {profile?.profile?.general_area || "Mirpur-2"}
              </div>
              <div>
                <strong>Discovery Radius:</strong> {profile?.preferences?.search_radius_km || 3.0} km
              </div>
            </div>
            <button
              onClick={() => navigate("/buyer/profile")}
              style={{
                marginTop: "1rem",
                width: "100%",
                background: "#f3f4f6",
                color: "#1e7040",
                border: "1px solid #d1d5db",
                padding: "0.55rem",
                borderRadius: "6px",
                fontWeight: 700,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              Update Preferences
            </button>
          </div>
        </div>
      </div>

      {/* Recommended Produce Section */}
      <div style={{ marginBottom: "2rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 800, color: "#1f2937" }}>
              🌿 Recommended Near You
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Fresh harvests matched to your area and preferences.
            </p>
          </div>
          <Link
            to="/explore"
            style={{ color: "#1e7040", fontWeight: 700, fontSize: "0.85rem", textDecoration: "none" }}
          >
            View More →
          </Link>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: "1.25rem",
          }}
        >
          {recommended.map((item) => (
            <div
              key={item.product_id}
              onClick={() => navigate(`/products/${item.product_id}`)}
              style={{
                background: "#fff",
                borderRadius: "12px",
                border: "1px solid #e5e7eb",
                padding: "1.2rem",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                cursor: "pointer",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                  <span
                    style={{
                      background: "#eaf6ee",
                      color: "#1e7040",
                      padding: "3px 8px",
                      borderRadius: "4px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      textTransform: "capitalize",
                    }}
                  >
                    {item.category}
                  </span>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "2px" }}>
                    <MapPin size={13} color="#1e7040" /> {item.general_area || "Dhaka"}
                  </span>
                </div>
                <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.25rem" }}>
                  {item.product_name}
                </h3>
                <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.4, marginBottom: "0.75rem" }}>
                  {item.description}
                </p>
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.75rem" }}>
                  <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1e7040" }}>
                    BDT {item.price}{" "}
                    <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 500 }}>/ {item.unit}</span>
                  </span>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>Stock: {item.quantity_available}</span>
                </div>
                <button
                  onClick={(e) => handleAddToCart(e, item.product_id)}
                  style={{
                    width: "100%",
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    padding: "0.65rem",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                    cursor: "pointer",
                  }}
                >
                  <Plus size={15} /> Add to Basket
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Counteroffer Modal */}
      {counterModal.open && counterModal.negotiation && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            background: "rgba(0,0,0,0.5)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "14px",
              maxWidth: "460px",
              width: "100%",
              padding: "2rem",
            }}
          >
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800 }}>Submit Counteroffer</h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
              Countering gardener rate for <strong>{counterModal.negotiation.product_name}</strong>
            </p>

            <div style={{ marginBottom: "1rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                Your New Proposed Unit Price (BDT):
              </label>
              <input
                type="number"
                step="any"
                required
                value={counterModal.price}
                onChange={(e) => setCounterModal({ ...counterModal, price: e.target.value })}
                style={{ width: "100%", padding: "0.6rem 0.8rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
              />
            </div>

            <div style={{ marginBottom: "1.5rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                Note to Gardener:
              </label>
              <textarea
                rows={3}
                placeholder="Can we meet in the middle?"
                value={counterModal.note}
                onChange={(e) => setCounterModal({ ...counterModal, note: e.target.value })}
                style={{ width: "100%", padding: "0.6rem 0.8rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
              />
            </div>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setCounterModal({ open: false, negotiation: null, price: "", note: "" })}
                style={{ background: "#f3f4f6", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 600, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  handleNegotiationAction(counterModal.negotiation.negotiation_id, "counter", counterModal.price, counterModal.note)
                }
                style={{ background: "#1e7040", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
              >
                Submit Counter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
