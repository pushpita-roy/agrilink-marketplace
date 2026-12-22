import { useState, useEffect, useContext, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { AuthContext } from "../../context/AuthContext";
import { useRealtime } from "../../context/RealtimeContext";
import WeatherWidget from "../../components/WeatherWidget";
import { formatBDPhone } from "../../utils/formatPhone";
import {
  Package,
  ShoppingBag,
  DollarSign,
  Plus,
  Clock,
  Eye,
  Edit,
  Trash2,
  User,
  Settings,
  ArrowRight,
  Handshake,
  Check,
  History,
  Layers,
  ArrowUpDown,
} from "lucide-react";

export default function GardenerDashboard({ section = "dashboard" }) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const { socket } = useRealtime() || {};

  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [negotiations, setNegotiations] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Counteroffer Modal state
  const [counterModal, setCounterModal] = useState({ open: false, negotiation: null, price: "", note: "" });

  // Inventory Adjustment Modal state
  const [adjustModal, setAdjustModal] = useState({ open: false, product: null, type: "stock_in", amount: "", reason: "" });

  // Inventory Logs Modal state
  const [logsModal, setLogsModal] = useState({ open: false, product: null, logs: [], loading: false });

  const fetchDashboardData = useCallback(async () => {
    try {
      // 1. Load products
      const pRes = await axiosClient.get("/inventory/gardener");
      if (pRes.data.success) {
        setProducts(pRes.data.products || []);
      }

      // 2. Load incoming gardener orders
      const oRes = await axiosClient.get("/orders/gardener");
      if (oRes.data.success) {
        setOrders(oRes.data.data);
      }

      // 3. Load gardener negotiations
      const negRes = await axiosClient.get("/negotiations/gardener");
      if (negRes.data.success) {
        setNegotiations(negRes.data.data);
      }
    } catch (err) {
      console.error("Gardener Dashboard Error:", err);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(fetchDashboardData, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchDashboardData();
    socket.on("order:new", refresh);
    socket.on("order:updated", refresh);
    socket.on("inventory:changed", refresh);
    socket.on("product:updated", refresh);
    socket.on("negotiation:new_offer", refresh);
    socket.on("negotiation:updated", refresh);
    socket.on("negotiation:new_message", refresh);

    return () => {
      socket.off("order:new", refresh);
      socket.off("order:updated", refresh);
      socket.off("inventory:changed", refresh);
      socket.off("product:updated", refresh);
      socket.off("negotiation:new_offer", refresh);
      socket.off("negotiation:updated", refresh);
      socket.off("negotiation:new_message", refresh);
    };
  }, [fetchDashboardData, socket]);

  // Update order status handler
  const handleUpdateOrderStatus = async (orderId, newStatus, extra = {}) => {
    try {
      const res = await axiosClient.put(`/orders/${orderId}/status`, {
        order_status: newStatus,
        ...extra,
      });
      if (res.data.success) {
        alert(`Order status updated to: ${newStatus.replace("_", " ")}`);
        fetchDashboardData();
        if (selectedOrder && selectedOrder.order_id === orderId) {
          handleViewItems(orderId);
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not update status.");
    }
  };

  const handleViewItems = async (orderId) => {
    try {
      const res = await axiosClient.get(`/orders/${orderId}/details`);
      if (res.data.success) {
        setSelectedOrder(res.data.data);
      }
    } catch (err) {
      console.error("Failed to load order items:", err);
    }
  };

  const handleConfirmPayment = async (orderId) => {
    if (!window.confirm("Confirm that this order has been paid?")) return;
    try {
      const response = await axiosClient.post("/payments/" + orderId + "/confirm");
      alert(response.data.message || "Payment confirmed.");
      await fetchDashboardData();
      await handleViewItems(orderId);
    } catch (error) {
      alert(error.response?.data?.message || "Could not confirm payment.");
    }
  };

  const handleToggleProductStatus = async (productId, currentStatus) => {
    try {
      const newStatus = currentStatus === "available" ? "paused" : "available";
      const res = await axiosClient.post(`/inventory/${productId}/toggle-status`, {
        action: newStatus === "paused" ? "pause" : "resume",
      });
      if (res.data.success) {
        setProducts((prev) =>
          prev.map((item) =>
            item.product_id === productId ? { ...item, availability: res.data.availability } : item
          )
        );
      }
    } catch (err) {
      alert(err.response?.data?.message || "Failed to update listing status.");
    }
  };

  const handleDeleteProduct = async (productId) => {
    if (!window.confirm("Are you sure you want to delete this produce listing?")) return;
    try {
      const res = await axiosClient.delete(`/products/${productId}`);
      if (res.data.success) {
        setProducts((prev) => prev.filter((item) => item.product_id !== productId));
      }
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete listing.");
    }
  };

  // Negotiation response handler
  const handleNegotiationResponse = async (negotiationId, action, counterPrice, note) => {
    try {
      const res = await axiosClient.post(`/negotiations/${negotiationId}/respond`, {
        action,
        counter_price: counterPrice ? parseFloat(counterPrice) : undefined,
        message: note,
      });
      alert(res.data.message || `Negotiation marked as ${action}.`);
      setCounterModal({ open: false, negotiation: null, price: "", note: "" });
      fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to respond to offer.");
    }
  };

  // Inventory adjustment handler
  const handleExecuteAdjustment = async (e) => {
    e.preventDefault();
    try {
      const res = await axiosClient.post("/inventory/adjust", {
        product_id: adjustModal.product.product_id,
        change_type: adjustModal.type,
        amount: parseFloat(adjustModal.amount),
        reason: adjustModal.reason,
      });
      if (res.data.success) {
        alert(res.data.message);
        setAdjustModal({ open: false, product: null, type: "stock_in", amount: "", reason: "" });
        fetchDashboardData();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Stock adjustment failed.");
    }
  };

  // View inventory audit logs
  const handleOpenLogs = async (product) => {
    setLogsModal({ open: true, product, logs: [], loading: true });
    try {
      const res = await axiosClient.get(`/inventory/${product.product_id}/logs`);
      if (res.data.success) {
        setLogsModal({ open: true, product, logs: res.data.logs, loading: false });
      }
    } catch {
      setLogsModal((prev) => ({ ...prev, loading: false }));
    }
  };

  // KPI Calculations
  const completedOrders = orders.filter((o) => o.order_status === "completed" || o.order_status === "delivered");
  const totalSales = completedOrders.reduce((acc, curr) => acc + Number(curr.total_amount || 0), 0);
  const pendingOrders = orders.filter((o) => o.order_status === "pending" || o.order_status === "accepted");
  const activeProducts = products.filter((p) => p.availability === "available");
  const pendingOffers = negotiations.filter((n) => n.status === "pending");

  return (
    <div style={{ maxWidth: "1200px", margin: "2rem auto", padding: "0 1.5rem" }}>
      {section === "products" && (
        <div style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: "0 0 6px", color: "#1f2937", fontSize: "1.8rem", fontWeight: 800 }}>My Products</h1>
          <p style={{ margin: 0, color: "#6b7280" }}>Manage listings launched from your gardener account.</p>
        </div>
      )}
      {section === "orders" && (
        <div style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: "0 0 6px", color: "#1f2937", fontSize: "1.8rem", fontWeight: 800 }}>Orders Received</h1>
          <p style={{ margin: 0, color: "#6b7280" }}>Manage orders placed for your own produce listings.</p>
        </div>
      )}
      {/* Top Welcome Header */}
      <div
        className="gardener-dashboard-welcome-grid"
        style={{
          display: section === "dashboard" ? "grid" : "none",
          gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
          gap: "1.5rem",
          marginBottom: "2rem",
          alignItems: "stretch",
        }}
      >
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            border: "1px solid #e5e7eb",
            padding: "2rem",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "0.5rem" }}>
            <span
              style={{
                background: "#eaf6ee",
                color: "#1e7040",
                fontSize: "0.8rem",
                fontWeight: 700,
                padding: "4px 10px",
                borderRadius: "20px",
                textTransform: "uppercase",
              }}
            >
              Gardener Studio
            </span>
          </div>
          <h1 style={{ fontSize: "1.85rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
            Welcome back, {user?.fullName || "Urban Gardener"}! 🌱
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.95rem", lineHeight: 1.5 }}>
            Manage your rooftop micro-farm, bargain with local buyers, and manage inventory logs.
          </p>

          <div style={{ display: "flex", gap: "10px", marginTop: "1.5rem", flexWrap: "wrap" }}>
            <button
              onClick={() => navigate("/gardener/products/new")}
              style={{
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.65rem 1.25rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.9rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Plus size={16} /> List New Crop
            </button>
            <button
              onClick={() => navigate(`/gardeners/${user?.userId || user?.user_id || 1}`)}
              style={{
                background: "#fff",
                color: "#1e7040",
                border: "1px solid #1e7040",
                padding: "0.65rem 1.25rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.9rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <User size={16} /> View Rooftop Profile
            </button>
            <button
              onClick={() => navigate("/gardener/profile")}
              style={{
                background: "#f3f4f6",
                color: "#374151",
                border: "1px solid #d1d5db",
                padding: "0.65rem 1.25rem",
                borderRadius: "8px",
                fontWeight: 600,
                fontSize: "0.9rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                cursor: "pointer",
              }}
            >
              <Settings size={16} /> Edit Rooftop Location
            </button>
          </div>
        </div>

        {/* Microclimate Card */}
        <div
          style={{
            background: "linear-gradient(135deg, #1e7040 0%, #155724 100%)",
            color: "#fff",
            borderRadius: "16px",
            padding: "1.5rem 1.8rem",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: "0.85rem", opacity: 0.9, marginBottom: "8px", fontWeight: 600 }}>
              🌤️ Rooftop Microclimate
            </div>
            <WeatherWidget />
          </div>
          <div style={{ marginTop: "1rem", borderTop: "1px solid rgba(255,255,255,0.2)", paddingTop: "0.75rem" }}>
            <Link
              to="/weather"
              style={{
                color: "#fff",
                textDecoration: "none",
                fontSize: "0.85rem",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              View Full Weather Advisory & Tips <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: section === "dashboard" ? "grid" : "none",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1.25rem",
          marginBottom: "2.5rem",
        }}
      >
        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Produce Items</span>
            <Package size={18} color="#1e7040" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1f2937" }}>{products.length}</div>
          <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 600 }}>{activeProducts.length} actively available</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Price Offers</span>
            <Handshake size={18} color="#d97706" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#d97706" }}>{pendingOffers.length}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>Pending your decision</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Active Orders</span>
            <Clock size={18} color="#f59e0b" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#f59e0b" }}>{pendingOrders.length}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>Orders being processed</span>
        </div>

        <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Gross Sales</span>
            <DollarSign size={18} color="#1e7040" />
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1e7040" }}>BDT {totalSales.toFixed(2)}</div>
          <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>From completed trades</span>
        </div>
      </div>

      {/* Smart Bidding & Price Negotiation Desk (Step 2) */}
      <div
        style={{
          display: section === "dashboard" ? "block" : "none",
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid #e5e7eb",
          padding: "1.75rem",
          marginBottom: "2.5rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1f2937", display: "flex", alignItems: "center", gap: "8px" }}>
              <Handshake size={22} color="#d97706" /> Price Negotiation Desk
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem", margin: "2px 0 0" }}>
              Review incoming price offers from neighbors, counteroffer, or accept deals.
            </p>
          </div>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#d97706", background: "#fef3c7", padding: "4px 10px", borderRadius: "20px" }}>
            {negotiations.length} Active Offers
          </span>
        </div>

        {negotiations.length === 0 ? (
          <div style={{ textAlign: "center", padding: "2.5rem", color: "#6b7280", background: "#fafafa", borderRadius: "10px" }}>
            <Handshake size={36} style={{ margin: "0 auto 8px", opacity: 0.3 }} />
            <p style={{ fontWeight: 600, margin: 0 }}>No price offers currently received.</p>
            <p style={{ fontSize: "0.8rem", margin: "4px 0 0" }}>When buyers propose offers on your crops, they appear here.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {negotiations.map((neg) => {
              const statusBadges = {
                pending: { bg: "#fef3c7", color: "#92400e", label: "Awaiting Your Decision" },
                countered: { bg: "#eff6ff", color: "#1e40af", label: "You Sent Counteroffer" },
                accepted: { bg: "#dcfce7", color: "#166534", label: "Offer Agreed" },
                rejected: { bg: "#fee2e2", color: "#991b1b", label: "Declined" },
                converted_to_order: { bg: "#f3f4f6", color: "#374151", label: "Converted to Order" },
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
                    background: neg.status === "pending" ? "#fffbeb" : "#fff",
                  }}
                >
                  <div style={{ flex: "1 1 320px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <span style={{ fontWeight: 800, fontSize: "1rem" }}>{neg.product_name}</span>
                      <span style={{ background: badge.bg, color: badge.color, padding: "2px 8px", borderRadius: "10px", fontSize: "0.75rem", fontWeight: 700 }}>
                        {badge.label}
                      </span>
                    </div>

                    <div style={{ fontSize: "0.85rem", color: "#4b5563" }}>
                      Buyer: <strong>{neg.buyer_name}</strong> • Requested: <strong>{neg.requested_quantity} {neg.unit}</strong>
                    </div>

                    <div style={{ display: "flex", gap: "14px", marginTop: "6px", fontSize: "0.85rem" }}>
                      <span>Listed: <del style={{ color: "#9ca3af" }}>BDT {neg.original_unit_price}</del></span>
                      <span style={{ color: "#b45309", fontWeight: 800 }}>
                        Offered: BDT {neg.current_offered_price}/{neg.unit} (Total: BDT {(parseFloat(neg.current_offered_price) * parseFloat(neg.requested_quantity)).toFixed(2)})
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    {neg.status === "pending" && (
                      <>
                        <button
                          onClick={() => handleNegotiationResponse(neg.negotiation_id, "accept")}
                          style={{
                            background: "#1e7040",
                            color: "#fff",
                            border: "none",
                            padding: "6px 14px",
                            borderRadius: "6px",
                            fontSize: "0.85rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            cursor: "pointer",
                          }}
                        >
                          <Check size={14} /> Accept Offer
                        </button>
                        <button
                          onClick={() => setCounterModal({ open: true, negotiation: neg, price: neg.current_offered_price, note: "" })}
                          style={{
                            background: "#eff6ff",
                            color: "#1e40af",
                            border: "1px solid #93c5fd",
                            padding: "6px 14px",
                            borderRadius: "6px",
                            fontSize: "0.85rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Counteroffer
                        </button>
                        <button
                          onClick={() => handleNegotiationResponse(neg.negotiation_id, "reject")}
                          style={{
                            background: "#fee2e2",
                            color: "#dc2626",
                            border: "none",
                            padding: "6px 14px",
                            borderRadius: "6px",
                            fontSize: "0.85rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Decline
                        </button>
                      </>
                    )}

                    {neg.status === "countered" && (
                      <span style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                        Waiting for buyer to respond to your counteroffer.
                      </span>
                    )}

                    {neg.status === "accepted" && (
                      <span style={{ fontSize: "0.85rem", color: "#166534", fontWeight: 700 }}>
                        ✓ Deal locked in. Awaiting buyer checkout.
                      </span>
                    )}

                    {neg.status === "converted_to_order" && (
                      <span style={{ fontSize: "0.85rem", color: "#1f2937", fontWeight: 700 }}>
                        ✓ Converted to order. See Inbound Orders below.
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inbound Harvest Orders Section */}
      <div
        style={{
          display: section === "products" ? "none" : "block",
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid #e5e7eb",
          padding: "1.75rem",
          marginBottom: "2.5rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1f2937" }}>
              📦 Inbound Harvest Orders
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Accept orders, advance status across harvest prep, and confirm delivery/pickups.
            </p>
          </div>
          <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 600 }}>
            {orders.length} order(s) total
          </span>
        </div>

        {orders.length === 0 ? (
          <div style={{ textAlign: "center", padding: "3rem 1rem", color: "#6b7280" }}>
            <ShoppingBag size={40} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
            <p style={{ fontWeight: 600 }}>No inbound orders yet.</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280" }}>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Order #</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Buyer</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Amount</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Fulfillment</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Status</th>
                  <th style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const statusColors = {
                    pending: { bg: "#fef3c7", text: "#92400e" },
                    accepted: { bg: "#e0f2fe", text: "#0369a1" },
                    preparing_harvest: { bg: "#fef3c7", text: "#b45309" },
                    ready_for_pickup: { bg: "#dcfce7", text: "#166534" },
                    delivery_assigned: { bg: "#f3e8ff", text: "#6b21a8" },
                    out_for_delivery: { bg: "#e0e7ff", text: "#3730a3" },
                    delivered: { bg: "#dcfce7", text: "#166534" },
                    completed: { bg: "#f3f4f6", text: "#374151" },
                    declined: { bg: "#fee2e2", text: "#991b1b" },
                    cancelled: { bg: "#fee2e2", text: "#991b1b" },
                  };
                  const color = statusColors[o.order_status] || statusColors.pending;

                  return (
                    <tr key={o.order_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                      <td style={{ padding: "0.85rem 0.5rem", fontWeight: 700, color: "#1f2937" }}>
                        {o.order_number}
                        <div style={{ fontSize: "0.75rem", color: "#9ca3af", fontWeight: 400 }}>
                          {new Date(o.created_at).toLocaleDateString()}
                        </div>
                      </td>
                      <td style={{ padding: "0.85rem 0.5rem" }}>
                        <div style={{ fontWeight: 600 }}>{o.buyer_name || "Neighbor"}</div>
                        <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{o.buyer_area || "Dhaka"}</div>
                      </td>
                      <td style={{ padding: "0.85rem 0.5rem", fontWeight: 700, color: "#1e7040" }}>
                        BDT {o.total_amount}
                      </td>
                      <td style={{ padding: "0.85rem 0.5rem", fontSize: "0.85rem", color: "#4b5563" }}>
                        📍 Self pickup
                      </td>
                      <td style={{ padding: "0.85rem 0.5rem" }}>
                        <span
                          style={{
                            background: color.bg,
                            color: color.text,
                            padding: "4px 8px",
                            borderRadius: "12px",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            textTransform: "capitalize",
                          }}
                        >
                          {o.order_status.replace("_", " ")}
                        </span>
                      </td>
                      <td style={{ padding: "0.85rem 0.5rem", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            onClick={() => handleViewItems(o.order_id)}
                            style={{
                              background: "#f3f4f6",
                              color: "#374151",
                              border: "none",
                              padding: "5px 9px",
                              borderRadius: "6px",
                              fontSize: "0.8rem",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <Eye size={14} /> Details
                          </button>

                          {o.order_status === "pending" && (
                            <>
                              <button
                                onClick={() => handleUpdateOrderStatus(o.order_id, "accepted")}
                                style={{ background: "#1e7040", color: "#fff", border: "none", padding: "5px 9px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600 }}
                              >
                                Accept
                              </button>
                              <button
                                onClick={() => handleUpdateOrderStatus(o.order_id, "declined")}
                                style={{ background: "#fee2e2", color: "#dc2626", border: "none", padding: "5px 9px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer" }}
                              >
                                Decline
                              </button>
                            </>
                          )}

                          {o.order_status === "accepted" && (
                            <button
                              onClick={() => handleUpdateOrderStatus(o.order_id, "preparing_harvest")}
                              style={{ background: "#d97706", color: "#fff", border: "none", padding: "5px 9px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600 }}
                            >
                              Preparing Harvest
                            </button>
                          )}

                          {o.order_status === "preparing_harvest" && (
                            <button
                              onClick={() => handleUpdateOrderStatus(o.order_id, "ready_for_pickup")}
                              style={{ background: "#0284c7", color: "#fff", border: "none", padding: "5px 9px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600 }}
                            >
                              Ready for Pickup
                            </button>
                          )}

                          {o.order_status === "ready_for_pickup" && (
                            <button
                              onClick={() => {
                                const pickupOtp = window.prompt("Enter the buyer's 6-digit pickup code:");
                                if (pickupOtp) {
                                  handleUpdateOrderStatus(o.order_id, "completed", {
                                    pickup_otp: pickupOtp.trim(),
                                  });
                                }
                              }}
                              style={{ background: "#16a34a", color: "#fff", border: "none", padding: "5px 9px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer", fontWeight: 600 }}
                            >
                              Verify Pickup Code
                            </button>
                          )}

                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Advanced Inventory Management & Produce Listings Section (Steps 4 & 5) */}
      <div
        style={{
          display: section === "orders" ? "none" : "block",
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid #e5e7eb",
          padding: "1.75rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1f2937", display: "flex", alignItems: "center", gap: "8px" }}>
              <Layers size={22} color="#1e7040" /> Advanced Rooftop Inventory Management
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem", margin: "2px 0 0" }}>
              Stock-In, Stock-Out, direct adjustments, and complete audit trail.
            </p>
          </div>
          <button
            onClick={() => navigate("/gardener/products/new")}
            style={{
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.6rem 1.2rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer",
            }}
          >
            <Plus size={16} /> Add Crop
          </button>
        </div>

        {products.length === 0 ? (
          <div style={{ textAlign: "center", padding: "3rem 1rem", color: "#6b7280" }}>
            <Package size={40} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
            <p style={{ fontWeight: 600 }}>No crops listed yet.</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280" }}>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Produce Name</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Category</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Price / Unit</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Stock Level</th>
                  <th style={{ padding: "0.75rem 0.5rem" }}>Status</th>
                  <th style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>Inventory Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.product_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "0.85rem 0.5rem", fontWeight: 700, color: "#1f2937" }}>
                      {p.product_name}
                      <div style={{ fontSize: "0.75rem", color: "#047857", fontWeight: 500 }}>
                        🌿 {p.quality_grade || "Grade A"} • {p.production_method || "Organic Rooftop"}
                      </div>
                    </td>
                    <td style={{ padding: "0.85rem 0.5rem", textTransform: "capitalize" }}>
                      <span style={{ background: "#eaf6ee", color: "#1e7040", padding: "3px 8px", borderRadius: "4px", fontSize: "0.75rem", fontWeight: 700 }}>
                        {p.category}
                      </span>
                    </td>
                    <td style={{ padding: "0.85rem 0.5rem", fontWeight: 700, color: "#1e7040" }}>
                      BDT {p.price} / {p.unit}
                    </td>
                    <td style={{ padding: "0.85rem 0.5rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontWeight: 800, fontSize: "0.95rem", color: p.quantity_available <= 0 ? "#dc2626" : p.quantity_available <= 3 ? "#d97706" : "#1e293b" }}>
                          {p.quantity_available} {p.unit}
                        </span>
                        {p.quantity_available <= 3 && p.quantity_available > 0 && (
                          <span style={{ background: "#fef3c7", color: "#92400e", fontSize: "0.7rem", fontWeight: 800, padding: "2px 6px", borderRadius: "4px" }}>
                            Low Stock
                          </span>
                        )}
                        {p.quantity_available <= 0 && (
                          <span style={{ background: "#fee2e2", color: "#dc2626", fontSize: "0.7rem", fontWeight: 800, padding: "2px 6px", borderRadius: "4px" }}>
                            Out of Stock
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: "0.85rem 0.5rem" }}>
                      <span
                        style={{
                          background: p.availability === "available" ? "#dcfce7" : "#fee2e2",
                          color: p.availability === "available" ? "#166534" : "#991b1b",
                          padding: "3px 8px",
                          borderRadius: "12px",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          textTransform: "capitalize",
                        }}
                      >
                        {p.availability}
                      </span>
                    </td>
                    <td style={{ padding: "0.85rem 0.5rem", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <button
                          onClick={() => setAdjustModal({ open: true, product: p, type: "stock_in", amount: "", reason: "" })}
                          title="Stock In / Out or Adjust"
                          style={{
                            background: "#e0f2fe",
                            color: "#0369a1",
                            border: "none",
                            padding: "5px 8px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <ArrowUpDown size={14} /> Adjust Stock
                        </button>

                        <button
                          onClick={() => handleOpenLogs(p)}
                          title="View Inventory History Audit Trail"
                          style={{
                            background: "#f3f4f6",
                            color: "#374151",
                            border: "1px solid #d1d5db",
                            padding: "5px 8px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <History size={14} /> Logs
                        </button>

                        <button
                          onClick={() => handleToggleProductStatus(p.product_id, p.availability)}
                          style={{
                            background: "#f9fafb",
                            color: p.availability === "available" ? "#d97706" : "#16a34a",
                            border: "1px solid #d1d5db",
                            padding: "5px 8px",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                            cursor: "pointer",
                          }}
                        >
                          {p.availability === "available" ? "Pause" : "Resume"}
                        </button>

                        <button
                          onClick={() => navigate(`/gardener/products/edit/${p.product_id}`)}
                          style={{ background: "#eaf6ee", color: "#1e7040", border: "none", padding: "5px 8px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer" }}
                        >
                          <Edit size={14} />
                        </button>

                        <button
                          onClick={() => handleDeleteProduct(p.product_id)}
                          style={{ background: "#fee2e2", color: "#dc2626", border: "none", padding: "5px 8px", borderRadius: "6px", fontSize: "0.8rem", cursor: "pointer" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal (Step 5) */}
      {adjustModal.open && adjustModal.product && (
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
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "480px", width: "100%", padding: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800 }}>
              Adjust Stock: {adjustModal.product.product_name}
            </h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1.25rem" }}>
              Current stock: <strong>{adjustModal.product.quantity_available} {adjustModal.product.unit}</strong>
            </p>

            <form onSubmit={handleExecuteAdjustment}>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Adjustment Action *
                </label>
                <select
                  value={adjustModal.type}
                  onChange={(e) => setAdjustModal({ ...adjustModal, type: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                >
                  <option value="stock_in">Stock-In (Fresh Harvest Added)</option>
                  <option value="stock_out">Stock-Out (Spoilage / Damage / Local Sale)</option>
                  <option value="restock">Restock (Replenish)</option>
                  <option value="adjustment">Exact Count Adjustment (Direct Set)</option>
                </select>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Quantity ({adjustModal.product.unit}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  placeholder="e.g. 5"
                  value={adjustModal.amount}
                  onChange={(e) => setAdjustModal({ ...adjustModal, amount: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                />
              </div>

              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Audit Reason (Recorded in Inventory Log) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Morning rooftop harvest, damaged leaves removed, etc."
                  value={adjustModal.reason}
                  onChange={(e) => setAdjustModal({ ...adjustModal, reason: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                />
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setAdjustModal({ open: false, product: null, type: "stock_in", amount: "", reason: "" })}
                  style={{ background: "#f3f4f6", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 600, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ background: "#1e7040", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
                >
                  Save Stock Change
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inventory Audit Logs Modal (Step 5) */}
      {logsModal.open && logsModal.product && (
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
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "650px", width: "100%", maxHeight: "85vh", overflowY: "auto", padding: "2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800 }}>
                Inventory Audit History: {logsModal.product.product_name}
              </h3>
              <button
                onClick={() => setLogsModal({ open: false, product: null, logs: [], loading: false })}
                style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {logsModal.loading ? (
              <p style={{ textAlign: "center", color: "#6b7280" }}>Loading audit records...</p>
            ) : logsModal.logs.length === 0 ? (
              <p style={{ textAlign: "center", color: "#6b7280", padding: "1.5rem" }}>No inventory adjustments logged yet.</p>
            ) : (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", overflow: "hidden" }}>
                {logsModal.logs.map((log) => (
                  <div key={log.log_id} style={{ padding: "0.75rem 1rem", borderBottom: "1px solid #f3f4f6", fontSize: "0.85rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                      <span style={{ textTransform: "capitalize", color: log.change_amount >= 0 ? "#166534" : "#dc2626" }}>
                        {log.change_type.replace('_', ' ')}: {log.change_amount >= 0 ? `+${log.change_amount}` : log.change_amount} {logsModal.product.unit}
                      </span>
                      <span style={{ color: "#6b7280", fontWeight: 400, fontSize: "0.75rem" }}>
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ color: "#4b5563", marginTop: "2px" }}>Reason: {log.reason}</div>
                    <div style={{ fontSize: "0.75rem", color: "#9ca3af", marginTop: "2px" }}>
                      Stock transitioned: {log.previous_quantity} → {log.new_quantity} {logsModal.product.unit}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Counteroffer Modal (Step 2) */}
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
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "460px", width: "100%", padding: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800 }}>Submit Counteroffer</h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
              Countering buyer offer for <strong>{counterModal.negotiation.product_name}</strong>
            </p>

            <div style={{ marginBottom: "1rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                Your Counter Unit Price (BDT):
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
                Note to Buyer:
              </label>
              <textarea
                rows={3}
                placeholder="E.g., I can do BDT 110/kg since this is Grade A organic cherry tomato."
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
                  handleNegotiationResponse(counterModal.negotiation.negotiation_id, "counter", counterModal.price, counterModal.note)
                }
                style={{ background: "#1e7040", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
              >
                Send Counteroffer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {selectedOrder && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1.5rem",
          }}
          onClick={() => setSelectedOrder(null)}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              maxWidth: "600px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "2rem",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h3 style={{ fontSize: "1.3rem", fontWeight: 800 }}>Order #{selectedOrder.order_number}</h3>
              <button
                onClick={() => setSelectedOrder(null)}
                style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.2rem" }}
              >
                ✕
              </button>
            </div>

            <div style={{ background: "#f9fafb", padding: "1rem", borderRadius: "8px", marginBottom: "1.5rem" }}>
              <p style={{ margin: "4px 0", fontSize: "0.9rem" }}>
                <strong>Buyer:</strong> {selectedOrder.buyer_name} ({selectedOrder.buyer_area || "Dhaka"})
              </p>
              {selectedOrder.buyer_phone && (
                <p style={{ margin: "4px 0", fontSize: "0.9rem" }}>
                  <strong>Phone:</strong> {formatBDPhone(selectedOrder.buyer_phone) || selectedOrder.buyer_phone}
                </p>
              )}
              <p style={{ margin: "4px 0", fontSize: "0.9rem" }}>
                <strong>Fulfillment:</strong> 📍 Self pickup — {selectedOrder.pickup_preference || "Arrange a pickup time with the buyer"}
              </p>
              {selectedOrder.order_notes && (
                <p style={{ margin: "4px 0", fontSize: "0.9rem" }}>
                  <strong>Order Notes:</strong> {selectedOrder.order_notes}
                </p>
              )}
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #e5e7eb" }}>
                <p style={{ margin: "4px 0", fontSize: "0.9rem" }}>
                  <strong>Payment:</strong> {selectedOrder.payment_method?.replace(/_/g, " ")} — {selectedOrder.payment_status}
                </p>
                {selectedOrder.payment?.transaction_id && (
                  <p style={{ margin: "4px 0", fontSize: "0.85rem" }}>
                    <strong>Transaction reference:</strong> {selectedOrder.payment.transaction_id}
                  </p>
                )}
                {(
                  selectedOrder.payment_status === "submitted" ||
                  (selectedOrder.payment_method === "cash_on_pickup" &&
                    selectedOrder.payment_status === "pending" &&
                    selectedOrder.order_status === "ready_for_pickup")
                ) && (
                  <button
                    type="button"
                    onClick={() => handleConfirmPayment(selectedOrder.order_id)}
                    style={{ marginTop: 8, background: "#166534", color: "#fff", border: 0, borderRadius: 7, padding: "8px 12px", fontWeight: 700, cursor: "pointer" }}
                  >
                    Confirm payment received
                  </button>
                )}
              </div>
            </div>

            <h4 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>Ordered Items</h4>
            <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", overflow: "hidden", marginBottom: "1.5rem" }}>
              {selectedOrder.items?.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "0.75rem 1rem",
                    borderBottom: idx < selectedOrder.items.length - 1 ? "1px solid #f3f4f6" : "none",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{item.product_name_snapshot}</div>
                    <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                      Qty: {item.quantity} × BDT {item.unit_price_snapshot}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, color: "#1e7040" }}>BDT {item.line_total}</div>
                </div>
              ))}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "0.75rem 1rem",
                  background: "#f9fafb",
                  fontWeight: 800,
                  fontSize: "1rem",
                }}
              >
                <span>Total Amount:</span>
                <span style={{ color: "#1e7040" }}>BDT {selectedOrder.total_amount}</span>
              </div>
            </div>

            {/* Status History */}
            {selectedOrder.history && selectedOrder.history.length > 0 && (
              <div style={{ marginBottom: "1.5rem" }}>
                <h4 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: "0.5rem" }}>
                  Status Audit Trail
                </h4>
                <div style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                  {selectedOrder.history.map((h, i) => (
                    <div key={i} style={{ marginBottom: "4px" }}>
                      • <strong>{h.new_status.replace("_", " ")}</strong> -{" "}
                      {new Date(h.changed_at).toLocaleString()} {h.note ? `(${h.note})` : ""}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => setSelectedOrder(null)}
              style={{
                width: "100%",
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.75rem",
                borderRadius: "8px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Close Details
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
