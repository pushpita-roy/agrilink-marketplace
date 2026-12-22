import { useState, useEffect, useCallback } from "react";
import axiosClient from "../../api/axiosClient";
import { Calendar, Eye, ShoppingBag, ShieldAlert, Star } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useRealtime } from "../../context/RealtimeContext";

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [paymentReferences, setPaymentReferences] = useState({});
  const [submittingPaymentOrder, setSubmittingPaymentOrder] = useState(null);
  const [pickupSlotsByOrder, setPickupSlotsByOrder] = useState({});
  const [loadingSlotsOrder, setLoadingSlotsOrder] = useState(null);
  const [reservingSlotId, setReservingSlotId] = useState(null);
  const [pickupSlotErrors, setPickupSlotErrors] = useState({});

  // Dispute Modal State (Step 9)
  const [disputeModal, setDisputeModal] = useState({ open: false, order: null, reason: "damaged_goods", details: "", image: "" });
  const [submittingDispute, setSubmittingDispute] = useState(false);

  // Cancel Reason Modal State (Step 6)
  const [cancelModal, setCancelModal] = useState({ open: false, orderId: null, reason: "" });

  const navigate = useNavigate();
  const { socket } = useRealtime() || {};

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get("/orders/buyer");
      if (res.data.success) {
        setOrders(res.data.data);
      }
    } catch (err) {
      console.error("Fetch orders failed:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(fetchOrders, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchOrders]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchOrders();
    socket.on("order:updated", refresh);
    return () => {
      socket.off("order:updated", refresh);
    };
  }, [fetchOrders, socket]);

  const viewOrderItems = async (orderId) => {
    try {
      const res = await axiosClient.get(`/orders/${orderId}/details`);
      if (res.data.success) {
        setSelectedOrder(res.data.data);
      }
    } catch {
      alert("Could not load order details.");
    }
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelModal.orderId) return;

    setCancellingId(cancelModal.orderId);
    try {
      const res = await axiosClient.put(`/orders/${cancelModal.orderId}/status`, {
        order_status: "cancelled",
        cancellation_reason: cancelModal.reason || "Buyer requested cancellation",
      });
      if (res.data.success) {
        alert("Order cancelled successfully.");
        setCancelModal({ open: false, orderId: null, reason: "" });
        fetchOrders();
        if (selectedOrder?.order_id === cancelModal.orderId) {
          setSelectedOrder(null);
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not cancel order.");
    } finally {
      setCancellingId(null);
    }
  };

  const handleSubmitPayment = async (e, order) => {
    e.preventDefault();
    const transactionId = (paymentReferences[order.order_id] || "").trim();
    if (!transactionId) return;

    setSubmittingPaymentOrder(order.order_id);
    try {
      const response = await axiosClient.post("/payments/record", {
        order_id: order.order_id,
        transaction_id: transactionId,
      });
      setPaymentReferences((current) => ({ ...current, [order.order_id]: "" }));
      alert(response.data.message || "Payment reference submitted.");
      await fetchOrders();
      if (selectedOrder?.order_id === order.order_id) await viewOrderItems(order.order_id);
    } catch (error) {
      alert(error.response?.data?.message || "Could not submit payment reference.");
    } finally {
      setSubmittingPaymentOrder(null);
    }
  };

  const loadPickupSlots = async (order) => {
    const key = String(order.order_id);
    if (Object.prototype.hasOwnProperty.call(pickupSlotsByOrder, key)) {
      setPickupSlotsByOrder((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      return;
    }
    setLoadingSlotsOrder(order.order_id);
    setPickupSlotErrors((current) => ({ ...current, [key]: "" }));
    try {
      const response = await axiosClient.get(`/pickup-slots/gardener/${order.gardener_user_id}/available`);
      if (!response.data.success) throw new Error(response.data.message || "Could not load pickup times.");
      setPickupSlotsByOrder((current) => ({ ...current, [key]: response.data.data || [] }));
    } catch (requestError) {
      setPickupSlotErrors((current) => ({ ...current, [key]: requestError.response?.data?.message || requestError.message || "Could not load pickup times." }));
    } finally {
      setLoadingSlotsOrder(null);
    }
  };

  const reservePickupSlot = async (order, slot) => {
    setReservingSlotId(slot.pickup_slot_id);
    setPickupSlotErrors((current) => ({ ...current, [order.order_id]: "" }));
    try {
      const response = await axiosClient.post(`/pickup-slots/${slot.pickup_slot_id}/reserve`, { order_id: order.order_id });
      if (!response.data.success) throw new Error(response.data.message || "Could not reserve this pickup time.");
      setPickupSlotsByOrder((current) => {
        const next = { ...current };
        delete next[order.order_id];
        return next;
      });
      await fetchOrders();
    } catch (requestError) {
      setPickupSlotErrors((current) => ({ ...current, [order.order_id]: requestError.response?.data?.message || requestError.message || "Could not reserve this pickup time." }));
    } finally {
      setReservingSlotId(null);
    }
  };

  // Submit dispute (Step 9)
  const handleSubmitDispute = async (e) => {
    e.preventDefault();
    setSubmittingDispute(true);
    try {
      const res = await axiosClient.post("/disputes/raise", {
        order_id: disputeModal.order.order_id,
        reason: disputeModal.reason,
        details: disputeModal.details,
        evidence_image: disputeModal.image || null,
      });

      if (res.data.success) {
        alert("Dispute report submitted. AgriLink mediation is now investigating.");
        setDisputeModal({ open: false, order: null, reason: "damaged_goods", details: "", image: "" });
        fetchOrders();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not submit dispute.");
    } finally {
      setSubmittingDispute(false);
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: { bg: "#fef3c7", color: "#92400e", label: "Pending Confirmation" },
      accepted: { bg: "#e0f2fe", color: "#0369a1", label: "Accepted by Grower" },
      preparing: { bg: "#fef3c7", color: "#b45309", label: "Preparing Order" },
      preparing_harvest: { bg: "#fef3c7", color: "#b45309", label: "Harvest in Progress" },
      ready_for_pickup: { bg: "#dcfce7", color: "#166534", label: "Ready for Pickup!" },
      completed: { bg: "#f3f4f6", color: "#374151", label: "Completed Trade" },
      no_show: { bg: "#fef3c7", color: "#92400e", label: "Pickup Missed" },
      declined: { bg: "#fee2e2", color: "#991b1b", label: "Declined" },
      cancelled: { bg: "#fee2e2", color: "#991b1b", label: "Cancelled" },
      disputed: { bg: "#fef2f2", color: "#991b1b", label: "Disputed / Under Review" },
      refunded: { bg: "#e0e7ff", color: "#3730a3", label: "Refunded" },
    };
    const s = styles[status] || styles.pending;
    return (
      <span
        style={{
          background: s.bg,
          color: s.color,
          padding: "4px 10px",
          borderRadius: "20px",
          fontSize: "0.78rem",
          fontWeight: 700,
          textTransform: "capitalize",
          display: "inline-block",
        }}
      >
        {s.label}
      </span>
    );
  };

  // Filter orders by tab
  const filteredOrders = orders.filter((o) => {
    if (activeTab === "active") {
      return ["pending", "accepted", "preparing", "preparing_harvest", "ready_for_pickup"].includes(o.order_status);
    }
    if (activeTab === "completed") {
      return o.order_status === "completed";
    }
    if (activeTab === "issues") {
      return ["cancelled", "declined", "disputed", "refunded"].includes(o.order_status);
    }
    return true;
  });

  return (
    <div style={{ maxWidth: "1100px", margin: "2rem auto", padding: "0 1.5rem" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "1.85rem", fontWeight: 800, color: "#111827", margin: "0 0 0.5rem" }}>
          📦 My Harvest Orders
        </h1>
        <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
          Track self-pickup order progress, coordinate collection, and report issues.
        </p>
      </div>

      {/* Filter Tabs */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          marginBottom: "1.5rem",
          borderBottom: "1px solid #e5e7eb",
          paddingBottom: "12px",
        }}
      >
        {[
          { key: "all", label: "All Orders" },
          { key: "active", label: "Active Orders" },
          { key: "completed", label: "Completed" },
          { key: "issues", label: "Cancelled / Disputed" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              background: activeTab === tab.key ? "#1e7040" : "#f3f4f6",
              color: activeTab === tab.key ? "#fff" : "#4b5563",
              border: "none",
              padding: "6px 14px",
              borderRadius: "20px",
              fontSize: "0.85rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p style={{ textAlign: "center", padding: "3rem", color: "#6b7280" }}>Loading orders...</p>
      ) : filteredOrders.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 1rem", background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <ShoppingBag size={40} style={{ margin: "0 auto 10px", opacity: 0.3 }} />
          <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>No orders found</h3>
          <p style={{ color: "#6b7280", fontSize: "0.85rem", marginTop: "4px" }}>
            Explore hyper-local produce listings to make your first purchase.
          </p>
          <button
            onClick={() => navigate("/explore")}
            style={{
              marginTop: "1rem",
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.6rem 1.4rem",
              borderRadius: "8px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Explore Market
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {filteredOrders.map((order) => (
            <div
              key={order.order_id}
              style={{
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid #e5e7eb",
                padding: "1.5rem",
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontWeight: 800, fontSize: "1.1rem", color: "#111827" }}>
                      Order #{order.order_number}
                    </span>
                    {getStatusBadge(order.order_status)}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "#9ca3af", marginTop: "4px" }}>
                    Placed on {new Date(order.created_at).toLocaleString()}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1e7040" }}>
                    BDT {order.total_amount}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                    {order.payment_method?.replace(/_/g, " ").toUpperCase()} • 📍 Self pickup
                  </div>
                </div>
              </div>

              {/* Order Context Details */}
              <div
                style={{
                  background: "#f9fafb",
                  padding: "0.85rem 1rem",
                  borderRadius: "8px",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "10px",
                  fontSize: "0.85rem",
                }}
              >
                <div>
                  <span style={{ color: "#6b7280" }}>Grower:</span>
                  <div style={{ fontWeight: 700 }}>
                    {order.gardener_name} ({order.gardener_area || "Dhaka"})
                  </div>
                  {order.pickup_information && (
                    <div style={{ color: "#166534", fontSize: "0.8rem" }}>
                      Hub: {order.pickup_information}
                    </div>
                  )}
                </div>

                <div>
                  <span style={{ color: "#6b7280" }}>Fulfillment:</span>
                  <div style={{ fontWeight: 700 }}>
                    {order.pickup_preference || "Arrange a pickup time with the gardener"}
                  </div>
                </div>

                {order.cancellation_reason && (
                  <div>
                    <span style={{ color: "#dc2626", fontWeight: 700 }}>Cancellation Reason:</span>
                    <div style={{ color: "#991b1b" }}>{order.cancellation_reason}</div>
                  </div>
                )}
              </div>

              {order.pickup_slot_id && order.scheduled_pickup_at ? (
                <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, padding: "0.75rem 0.9rem", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, color: "#166534", fontSize: "0.88rem" }}>
                  <Calendar size={17} /> Pickup booked for {new Date(order.scheduled_pickup_at).toLocaleString()}.
                </div>
              ) : !["completed", "cancelled", "declined", "no_show", "refunded"].includes(order.order_status) ? (
                <section style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "0.8rem 0.9rem" }}>
                  <button type="button" onClick={() => loadPickupSlots(order)} disabled={loadingSlotsOrder === order.order_id} style={{ display: "inline-flex", alignItems: "center", gap: 7, border: 0, borderRadius: 7, padding: "8px 11px", background: "#eaf6ee", color: "#166534", fontWeight: 700, cursor: "pointer" }}>
                    <Calendar size={16} /> {loadingSlotsOrder === order.order_id ? "Loading times…" : pickupSlotsByOrder[order.order_id] ? "Hide pickup times" : "Choose pickup time"}
                  </button>
                  {pickupSlotErrors[order.order_id] && <p role="alert" style={{ color: "#991b1b", fontSize: "0.84rem", margin: "8px 0 0" }}>{pickupSlotErrors[order.order_id]}</p>}
                  {pickupSlotsByOrder[order.order_id] && (
                    pickupSlotsByOrder[order.order_id].length ? (
                      <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                        {pickupSlotsByOrder[order.order_id].map((slot) => (
                          <div key={slot.pickup_slot_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: 9, background: "#f8fafc", borderRadius: 7 }}>
                            <span style={{ fontSize: "0.86rem" }}>{new Date(slot.starts_at).toLocaleString()} · {slot.remaining_capacity} place(s) open</span>
                            <button type="button" onClick={() => reservePickupSlot(order, slot)} disabled={reservingSlotId === slot.pickup_slot_id} style={{ border: 0, borderRadius: 6, padding: "7px 10px", background: "#166534", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{reservingSlotId === slot.pickup_slot_id ? "Booking…" : "Book this time"}</button>
                          </div>
                        ))}
                      </div>
                    ) : <p style={{ color: "#64748b", fontSize: "0.84rem", margin: "8px 0 0" }}>The grower has no open pickup slots yet.</p>
                  )}
                </section>
              ) : null}

              {order.payment_status === "pending" && ["bkash_manual", "nagad_manual"].includes(order.payment_method) && (
                <form onSubmit={(event) => handleSubmitPayment(event, order)} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "0.85rem 1rem", background: "#fffbeb", borderRadius: 8, border: "1px solid #fde68a" }}>
                  <label htmlFor={"payment-reference-" + order.order_id} style={{ fontSize: "0.82rem", fontWeight: 700, color: "#78350f" }}>
                    {order.payment_method === "bkash_manual" ? "bKash" : "Nagad"} transaction reference
                  </label>
                  <input
                    id={"payment-reference-" + order.order_id}
                    required
                    maxLength={100}
                    value={paymentReferences[order.order_id] || ""}
                    onChange={(event) => setPaymentReferences((current) => ({ ...current, [order.order_id]: event.target.value }))}
                    placeholder="Enter the reference from your payment receipt"
                    style={{ flex: "1 1 240px", minWidth: 180, padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: 7 }}
                  />
                  <button type="submit" disabled={submittingPaymentOrder === order.order_id} style={{ background: "#92400e", color: "#fff", border: 0, borderRadius: 7, padding: "8px 12px", fontWeight: 700 }}>
                    {submittingPaymentOrder === order.order_id ? "Submitting…" : "Submit reference"}
                  </button>
                  <span style={{ flexBasis: "100%", fontSize: "0.78rem", color: "#78350f" }}>The gardener must confirm the submitted reference.</span>
                </form>
              )}
              {order.payment_method === "cash_on_pickup" && (
                <p style={{ margin: 0, color: "#6b7280", fontSize: "0.82rem" }}>
                  Cash is recorded by the gardener at pickup. Payment status: {order.payment_status || "pending"}.
                </p>
              )}

              {/* Actions Toolbar */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                {["pending", "accepted"].includes(order.order_status) && (
                  <button
                    onClick={() => setCancelModal({ open: true, orderId: order.order_id, reason: "" })}
                    style={{
                      background: "#fff",
                      color: "#dc2626",
                      border: "1px solid #fca5a5",
                      padding: "0.45rem 0.9rem",
                      borderRadius: "6px",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel Order
                  </button>
                )}

                {order.order_status === "ready_for_pickup" && order.pickup_otp && (
                  <div style={{ background: "#f0fdf4", color: "#166534", border: "1px solid #bbf7d0", padding: "0.45rem 0.8rem", borderRadius: "6px", fontSize: "0.82rem", fontWeight: 700 }}>
                    Pickup code: {order.pickup_otp} — show this to the gardener
                  </div>
                )}

                {order.order_status === "completed" && (
                  <button
                    type="button"
                    onClick={() => navigate(`/gardeners/${order.gardener_user_id}#reviews`)}
                    style={{
                      background: "#f0fdf4",
                      color: "#166534",
                      border: "1px solid #bbf7d0",
                      padding: "0.45rem 0.9rem",
                      borderRadius: "6px",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <Star size={14} fill={Number(order.buyer_reviewed_gardener) ? "#f59e0b" : "none"} color={Number(order.buyer_reviewed_gardener) ? "#f59e0b" : "#166534"} />
                    {Number(order.buyer_reviewed_gardener) ? "View your review" : "Rate gardener"}
                  </button>
                )}

                {order.order_status === "completed" && (
                  <button
                    onClick={() => setDisputeModal({ open: true, order, reason: "damaged_goods", details: "", image: "" })}
                    style={{
                      background: "#fff",
                      color: "#b45309",
                      border: "1px solid #fde68a",
                      padding: "0.45rem 0.9rem",
                      borderRadius: "6px",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <ShieldAlert size={14} /> Report Issue / Dispute
                  </button>
                )}

                <button
                  onClick={() => viewOrderItems(order.order_id)}
                  style={{
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    padding: "0.45rem 1rem",
                    borderRadius: "6px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Eye size={14} /> View Timeline & Items
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Order Details & Stepper Modal (Step 6) */}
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
              maxWidth: "640px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "2rem",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div>
                <h3 style={{ fontSize: "1.3rem", fontWeight: 800, margin: 0 }}>
                  Order #{selectedOrder.order_number}
                </h3>
                <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                  {new Date(selectedOrder.created_at).toLocaleString()}
                </span>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.2rem" }}
              >
                ✕
              </button>
            </div>

            {/* Visual Order Progress Stepper (Step 6) */}
            <div
              style={{
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: "12px",
                padding: "1.25rem",
                marginBottom: "1.5rem",
              }}
            >
              <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#166534", marginBottom: "10px" }}>
                Current Status: {selectedOrder.order_status?.replace(/_/g, " ").toUpperCase()}
              </div>
              {selectedOrder.order_status === "ready_for_pickup" && selectedOrder.pickup_otp && (
                <div style={{ fontSize: "0.9rem", color: "#166534", background: "#fff", padding: "0.75rem", borderRadius: "8px", border: "1px solid #bbf7d0" }}>
                  Pickup code: <strong>{selectedOrder.pickup_otp}</strong> — show this to the gardener at collection.
                </div>
              )}

            </div>

            <div style={{ background: "#f9fafb", padding: "1rem", borderRadius: "8px", marginBottom: "1.5rem", fontSize: "0.85rem" }}>
              <p style={{ margin: "3px 0" }}>
                <strong>Grower:</strong> {selectedOrder.gardener_name} ({selectedOrder.gardener_area})
              </p>
              {selectedOrder.gardener_phone && (
                <p style={{ margin: "3px 0" }}>
                  <strong>Phone:</strong> {selectedOrder.gardener_phone}
                </p>
              )}
              <p style={{ margin: "3px 0" }}>
                <strong>Fulfillment:</strong> Self pickup — {selectedOrder.pickup_preference || "Arrange a time with the gardener"}
              </p>
              {selectedOrder.order_notes && (
                <p style={{ margin: "3px 0" }}>
                  <strong>Notes:</strong> {selectedOrder.order_notes}
                </p>
              )}
            </div>

            <h4 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>
              Ordered Items
            </h4>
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

            {/* Audit Trail Timeline */}
            {selectedOrder.history?.length > 0 && (
              <div style={{ marginBottom: "1.5rem" }}>
                <h4 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: "0.5rem" }}>
                  Order Timeline & Status History
                </h4>
                <div style={{ fontSize: "0.82rem", color: "#4b5563" }}>
                  {selectedOrder.history.map((h, i) => (
                    <div key={i} style={{ marginBottom: "6px", display: "flex", alignItems: "baseline", gap: "6px" }}>
                      <span style={{ color: "#1e7040", fontWeight: 800 }}>●</span>
                      <div>
                        <strong>{h.new_status.replace(/_/g, " ").toUpperCase()}</strong> -{" "}
                        <span style={{ color: "#6b7280" }}>{new Date(h.changed_at).toLocaleString()}</span>
                        {h.note && <div style={{ color: "#64748b" }}>{h.note}</div>}
                      </div>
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

      {/* Cancel Reason Modal (Step 6) */}
      {cancelModal.open && (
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
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "450px", width: "100%", padding: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800 }}>Cancel Harvest Order</h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
              Please tell us why you are cancelling this order. Produce stock will be released back to the gardener.
            </p>

            <form onSubmit={handleConfirmCancel}>
              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Cancellation Reason *
                </label>
                <select
                  required
                  value={cancelModal.reason}
                  onChange={(e) => setCancelModal({ ...cancelModal, reason: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                >
                  <option value="">Select a reason...</option>
                  <option value="Changed mind / Ordered by mistake">Changed mind / Ordered by mistake</option>
                  <option value="Pickup time window no longer works">Pickup time window no longer works</option>
                  <option value="Found alternative local produce">Found alternative local produce</option>
                  <option value="Unable to contact gardener">Unable to contact gardener</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setCancelModal({ open: false, orderId: null, reason: "" })}
                  style={{ background: "#f3f4f6", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 600, cursor: "pointer" }}
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={cancellingId === cancelModal.orderId}
                  style={{ background: "#dc2626", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
                >
                  {cancellingId === cancelModal.orderId ? "Cancelling…" : "Confirm Cancellation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispute & Issue Report Modal (Step 9) */}
      {disputeModal.open && disputeModal.order && (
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
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "500px", width: "100%", padding: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800, display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldAlert size={22} color="#dc2626" /> Report Order Issue / Open Dispute
            </h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
              Order #{disputeModal.order.order_number}. AgriLink will mediate with the rooftop grower.
            </p>

            <form onSubmit={handleSubmitDispute}>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Issue Category *
                </label>
                <select
                  value={disputeModal.reason}
                  onChange={(e) => setDisputeModal({ ...disputeModal, reason: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                >
                  <option value="damaged_goods">Damaged / Bruised Produce</option>
                  <option value="wrong_item">Wrong Item or Missing Quantity</option>
                  <option value="quality_issue">Quality / Freshness Not as Described</option>
                  <option value="pickup_problem">Pickup Access / Scheduling Problem</option>
                  <option value="not_received">Produce Not Received</option>
                  <option value="other">Other Concern</option>
                </select>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Problem Details *
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Describe the condition or discrepancy in detail..."
                  value={disputeModal.details}
                  onChange={(e) => setDisputeModal({ ...disputeModal, details: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                />
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setDisputeModal({ open: false, order: null, reason: "damaged_goods", details: "", image: "" })}
                  style={{ background: "#f3f4f6", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 600, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDispute}
                  style={{ background: "#dc2626", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
                >
                  {submittingDispute ? "Submitting..." : "Submit Dispute"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
