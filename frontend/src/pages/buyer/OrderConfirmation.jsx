/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { CheckCircle2, Package, MapPin, Clock, ShoppingBag, Phone } from "lucide-react";

export default function OrderConfirmation() {
  const { orderNumber } = useParams();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const res = await axiosClient.get(`/orders/confirmation/${orderNumber}`);
        if (res.data.success) {
          setOrder(res.data.order);
        }
      } catch (err) {
        console.error("Order confirmation fetch error:", err);
      } finally {
        setLoading(false);
      }
    };

    if (orderNumber) {
      fetchOrder();
    } else {
      setLoading(false);
    }
  }, [orderNumber]);

  return (
    <div style={{ maxWidth: "750px", margin: "3rem auto", padding: "0 1.5rem" }}>
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          boxShadow: "0 4px 20px rgba(0,0,0,0.05)",
          textAlign: "center",
        }}
      >
        {/* Celebration Header */}
        <div
          style={{
            display: "inline-flex",
            background: "#eaf6ee",
            color: "#1e7040",
            padding: "16px",
            borderRadius: "50%",
            marginBottom: "1rem",
          }}
        >
          <CheckCircle2 size={48} />
        </div>

        <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
          Harvest Order Placed Successfully!
        </h1>
        <p style={{ color: "#6b7280", fontSize: "0.95rem", maxWidth: "550px", margin: "0 auto 2rem" }}>
          Thank you for supporting hyper-local rooftop agriculture. The grower has received your order and will prepare it for pickup.
        </p>

        {loading ? (
          <p style={{ color: "#6b7280", padding: "2rem" }}>Loading confirmation details...</p>
        ) : order ? (
          <div style={{ textAlign: "left", marginBottom: "2rem" }}>
            {/* Order Details Card */}
            <div
              style={{
                background: "#f9fafb",
                borderRadius: "12px",
                border: "1px solid #e5e7eb",
                padding: "1.5rem",
                marginBottom: "1.5rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  borderBottom: "1px solid #e5e7eb",
                  paddingBottom: "1rem",
                  marginBottom: "1rem",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", textTransform: "uppercase", fontWeight: 700 }}>
                    Order Reference
                  </span>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#1e7040" }}>
                    {order.order_number}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", textTransform: "uppercase", fontWeight: 700 }}>
                    Payment Mode
                  </span>
                  <div style={{ fontWeight: 700, color: "#374151" }}>
                    Cash on Pickup (BDT {order.total_amount})
                  </div>
                </div>
              </div>

              {/* Pickup & Gardener Info */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
                <div>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", fontWeight: 600 }}>Grower Information:</span>
                  <div style={{ fontWeight: 700, color: "#1f2937" }}>{order.gardener_name}</div>
                  <div style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                    <MapPin size={14} style={{ display: "inline", verticalAlign: "middle" }} /> {order.general_area || "Dhaka"}
                  </div>
                  {order.gardener_phone && (
                    <div style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                      <Phone size={14} style={{ display: "inline", verticalAlign: "middle" }} /> {order.gardener_phone}
                    </div>
                  )}
                </div>

                <div>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", fontWeight: 600 }}>Pickup Preference:</span>
                  <div style={{ fontWeight: 700, color: "#1f2937" }}>
                    <Clock size={14} style={{ display: "inline", verticalAlign: "middle" }} /> {order.pickup_preference || "Standard Pickup"}
                  </div>
                  {order.pickup_information && (
                    <div style={{ fontSize: "0.85rem", color: "#047857", marginTop: "4px" }}>
                      📍 <strong>Spot:</strong> {order.pickup_information}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Ordered Products Table */}
            <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.75rem" }}>
              Ordered Produce Items
            </h3>
            <div style={{ border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden", marginBottom: "2rem" }}>
              {order.items?.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.85rem 1.25rem",
                    borderBottom: idx < order.items.length - 1 ? "1px solid #f3f4f6" : "none",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: "#1f2937" }}>{item.product_name_snapshot}</div>
                    <div style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                      {item.quantity} {item.unit || "unit"} × BDT {item.unit_price_snapshot}
                    </div>
                  </div>
                  <div style={{ fontWeight: 800, color: "#1e7040", fontSize: "1.05rem" }}>
                    BDT {item.line_total}
                  </div>
                </div>
              ))}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "1rem 1.25rem",
                  background: "#f9fafb",
                  borderTop: "1px solid #e5e7eb",
                  fontWeight: 800,
                  fontSize: "1.1rem",
                }}
              >
                <span>Total Amount Due at Pickup:</span>
                <span style={{ color: "#1e7040" }}>BDT {order.total_amount}</span>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ marginBottom: "2rem", padding: "1.5rem", background: "#f9fafb", borderRadius: "10px" }}>
            <p style={{ fontWeight: 600 }}>Your order has been recorded!</p>
            <p style={{ fontSize: "0.85rem", color: "#6b7280" }}>
              You can track preparation and status updates in your My Orders page.
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: "flex", justifyContent: "center", gap: "1rem", flexWrap: "wrap" }}>
          <button
            onClick={() => navigate("/buyer/orders")}
            style={{
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.85rem 1.75rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.95rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              cursor: "pointer",
            }}
          >
            <Package size={18} /> View Order Details
          </button>
          <button
            onClick={() => navigate("/explore")}
            style={{
              background: "#fff",
              color: "#1e7040",
              border: "1.5px solid #1e7040",
              padding: "0.85rem 1.75rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.95rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              cursor: "pointer",
            }}
          >
            <ShoppingBag size={18} /> Continue Shopping
          </button>
        </div>
      </div>
    </div>
  );
}

