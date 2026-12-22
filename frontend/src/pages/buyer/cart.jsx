import { useState, useEffect, useContext, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { AuthContext } from "../../context/AuthContext";
import { useRealtime } from "../../context/RealtimeContext";
import {
  ShoppingBag,
  Trash2,
  MapPin,
  ArrowRight,
  Loader2,
  Plus,
  Minus,
  CheckCircle,
} from "lucide-react";

export default function Cart() {
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pickupPreference, setPickupPreference] = useState("Morning Pickup (8:00 AM - 10:00 AM)");
  const [orderNotes, setOrderNotes] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("cash_on_pickup");

  // Coupon State (Step 12)
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const { isAuthenticated } = useContext(AuthContext);
  const { setCartCount, setCartRemovalAlert } = useRealtime() || {};
  const navigate = useNavigate();

  // Load cart items from database
  const loadCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCartItems([]);
      setCartCount?.(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await axiosClient.get("/orders/cart");
      if (res.data.success) {
        const items = res.data.data || [];
        setCartItems(items);
        setCartCount?.(Number(res.data.count) || items.length);
        if (res.data.removedItems?.length) {
          setCartRemovalAlert?.({ items: res.data.removedItems, key: Date.now() });
        }
      }
    } catch (err) {
      console.error("Cart loading error:", err);
      setCartItems([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, setCartCount, setCartRemovalAlert]);

  useEffect(() => {
    const timeout = window.setTimeout(loadCart, 0);
    return () => window.clearTimeout(timeout);
  }, [loadCart]);

  const subtotal = cartItems.reduce(
    (acc, item) => acc + Number(item.price) * Number(item.quantity),
    0
  );

  const discountAmount = appliedCoupon ? Number(appliedCoupon.calculated_discount || 0) : 0;
  const grandTotal = Math.max(0, subtotal - discountAmount);

  // Update item quantity (+ or -)
  const handleUpdateQuantity = async (cartItemId, newQty) => {
    try {
      const res = await axiosClient.put(`/orders/cart/${cartItemId}`, {
        quantity: newQty,
      });
      if (res.data.success) {
        await loadCart();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not update quantity.");
    }
  };

  const handleRemoveItem = async (cartItemId) => {
    try {
      await axiosClient.delete(`/orders/cart/${cartItemId}`);
      await loadCart();
    } catch (err) {
      alert(err.response?.data?.message || "Could not remove item.");
    }
  };

  // Validate coupon
  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    if (!couponInput.trim()) return;

    setValidatingCoupon(true);
    setCouponError("");

    try {
      const res = await axiosClient.post("/coupons/validate", {
        code: couponInput.trim(),
        cart_total: subtotal,
      });

      if (res.data.success) {
        setAppliedCoupon(res.data.coupon);
      }
    } catch (err) {
      setCouponError(err.response?.data?.message || "Invalid coupon code.");
      setAppliedCoupon(null);
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleCheckout = async () => {
    if (cartItems.length === 0) return;

    setPlacingOrder(true);
    try {
      const res = await axiosClient.post("/orders/checkout", {
        pickup_preference: pickupPreference,
        order_notes: orderNotes,
        payment_method: paymentMethod,
        coupon_code: appliedCoupon ? appliedCoupon.code : null,
      });

      if (res.data.success) {
        const firstOrder = res.data.firstOrderNumber || res.data.orders?.[0];
        navigate(`/order-confirmation/${firstOrder}`);
      }
    } catch (err) {
      alert(err.response?.data?.message || "Checkout failed. Please ensure all items are in stock.");
    } finally {
      setPlacingOrder(false);
    }
  };

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "50vh",
          color: "#1e7040",
          gap: "8px",
          fontWeight: 600,
        }}
      >
        <Loader2 className="animate-spin" size={24} /> Loading your basket...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div style={{ maxWidth: "600px", margin: "4rem auto", textAlign: "center", padding: "0 1.5rem" }}>
        <ShoppingBag size={48} color="#1e7040" style={{ margin: "0 auto 1rem" }} />
        <h2 style={{ fontSize: "1.6rem", fontWeight: 800, marginBottom: "0.5rem" }}>
          Sign In to View Your Basket
        </h2>
        <p style={{ color: "#6b7280", marginBottom: "1.5rem" }}>
          Please sign in to order chemical-free crops from neighborhood rooftops.
        </p>
        <button
          onClick={() => navigate("/login")}
          style={{
            background: "#1e7040",
            color: "#fff",
            border: "none",
            padding: "0.75rem 2rem",
            borderRadius: "8px",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "1150px", margin: "2rem auto", padding: "0 1.5rem" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "1.85rem", fontWeight: 800, color: "#1f2937" }}>
          🛒 Shopping Basket & Checkout
        </h1>
        <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
          Review your selected harvests, arrange self pickup, and place your order.
        </p>
      </div>

      {cartItems.length === 0 ? (
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            border: "1px solid #e5e7eb",
            padding: "4rem 2rem",
            textAlign: "center",
          }}
        >
          <ShoppingBag size={48} style={{ margin: "0 auto 1rem", opacity: 0.3 }} />
          <h3 style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
            Your basket is empty
          </h3>
          <p style={{ color: "#6b7280", fontSize: "0.95rem", marginBottom: "1.5rem" }}>
            Explore fresh vegetables and herbs from rooftop growers near you!
          </p>
          <button
            onClick={() => navigate("/explore")}
            style={{
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.75rem 1.8rem",
              borderRadius: "8px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Explore Market
          </button>
        </div>
      ) : (
        <div
          className="shopping-cart-layout"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.8fr) minmax(0, 1.2fr)",
            gap: "2.5rem",
            alignItems: "start",
          }}
        >
          {/* Left: Cart Items List */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {cartItems.map((item) => (
              <div
                key={item.cart_item_id}
                className="shopping-cart-item"
                style={{
                  background: "#fff",
                  borderRadius: "14px",
                  border: "1px solid #e5e7eb",
                  padding: "1.25rem",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "1rem",
                }}
              >
                <div>
                  <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#1f2937", marginBottom: "3px" }}>
                    {item.product_name}
                  </h3>
                  <div style={{ fontSize: "0.85rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "6px" }}>
                    <span>Grower: <strong>{item.gardener_name}</strong></span>
                    <span>•</span>
                    <span style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                      <MapPin size={13} color="#1e7040" /> {item.general_area || "Dhaka"}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.9rem", fontWeight: 800, color: "#1e7040", marginTop: "6px" }}>
                    BDT {item.price} / {item.unit}
                  </div>
                </div>

                {/* Quantity Controls & Total */}
                <div className="shopping-cart-item-controls" style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      border: "1px solid #e5e7eb",
                      borderRadius: "6px",
                      overflow: "hidden",
                    }}
                  >
                    <button
                      onClick={() => handleUpdateQuantity(item.cart_item_id, item.quantity - 1)}
                      style={{
                        background: "#f9fafb",
                        border: "none",
                        padding: "6px 10px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      <Minus size={14} />
                    </button>
                    <span style={{ padding: "0 12px", fontWeight: 700, fontSize: "0.9rem" }}>
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => handleUpdateQuantity(item.cart_item_id, item.quantity + 1)}
                      disabled={item.quantity >= item.quantity_available}
                      style={{
                        background: "#f9fafb",
                        border: "none",
                        padding: "6px 10px",
                        cursor: item.quantity >= item.quantity_available ? "not-allowed" : "pointer",
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <div style={{ minWidth: "70px", textAlign: "right" }}>
                    <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "#1f2937" }}>
                      BDT {(Number(item.price) * Number(item.quantity)).toFixed(2)}
                    </div>
                  </div>

                  <button
                    onClick={() => handleRemoveItem(item.cart_item_id)}
                    style={{
                      background: "none",
                      border: "none",
                      color: "#dc2626",
                      cursor: "pointer",
                      padding: "6px",
                    }}
                    title="Remove item"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Right: Checkout & Order Summary */}
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              border: "1px solid #e5e7eb",
              padding: "1.75rem",
              boxShadow: "0 4px 15px rgba(0,0,0,0.03)",
            }}
          >
            <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1f2937", marginBottom: "1.25rem" }}>
              Order Summary
            </h2>

            <div style={{ marginBottom: "1.25rem", display: "flex", gap: "0.75rem", alignItems: "flex-start", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "0.9rem", borderRadius: "10px" }}>
              <MapPin size={18} color="#1e7040" />
              <div>
                <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#166534" }}>Self pickup only</div>
                <div style={{ fontSize: "0.8rem", color: "#4b5563" }}>Arrange a pickup time with each gardener after your order is accepted.</div>
              </div>
            </div>

            <div style={{ marginBottom: "1.25rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Preferred pickup time
              </label>
              <select
                value={pickupPreference}
                onChange={(e) => setPickupPreference(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.65rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  fontSize: "0.9rem",
                  background: "#fff",
                }}
              >
                <option value="Morning Pickup (8:00 AM - 10:00 AM)">Morning (8:00 AM - 10:00 AM)</option>
                <option value="Afternoon Pickup (2:00 PM - 4:00 PM)">Afternoon (2:00 PM - 4:00 PM)</option>
                <option value="Evening Pickup (5:00 PM - 7:00 PM)">Evening (5:00 PM - 7:00 PM)</option>
                <option value="Flexible / Contact upon confirmation">Flexible (Contact upon confirmation)</option>
              </select>
            </div>

            <div style={{ marginBottom: "1.25rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.65rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  fontSize: "0.9rem",
                  background: "#fff",
                }}
              >
                <option value="cash_on_pickup">Cash on pickup</option>
                <option value="bkash_manual">bKash (manual confirmation)</option>
                <option value="nagad_manual">Nagad (manual confirmation)</option>
              </select>
            </div>

            {/* Coupon Code Input (Step 12) */}
            <div style={{ marginBottom: "1.25rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Have a Promo Code?
              </label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="text"
                  placeholder="e.g. AGRI10"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  style={{
                    flex: 1,
                    padding: "0.55rem 0.75rem",
                    borderRadius: "6px",
                    border: "1px solid #d1d5db",
                    fontSize: "0.85rem",
                    fontWeight: 700,
                  }}
                />
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  disabled={validatingCoupon || !couponInput.trim()}
                  style={{
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    padding: "0.55rem 1rem",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                  }}
                >
                  {validatingCoupon ? "..." : "Apply"}
                </button>
              </div>

              {appliedCoupon && (
                <div style={{ marginTop: "6px", fontSize: "0.8rem", color: "#166534", fontWeight: 700, display: "flex", alignItems: "center", gap: "4px" }}>
                  <CheckCircle size={14} /> Coupon applied: -BDT {appliedCoupon.calculated_discount}
                </div>
              )}
              {couponError && (
                <div style={{ marginTop: "6px", fontSize: "0.8rem", color: "#dc2626" }}>
                  {couponError}
                </div>
              )}
            </div>

            {/* Price breakdown */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginBottom: "1.25rem", borderTop: "1px solid #f3f4f6", paddingTop: "0.75rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", color: "#6b7280" }}>
                <span>Subtotal ({cartItems.length} items):</span>
                <span style={{ fontWeight: 700, color: "#1f2937" }}>BDT {subtotal.toFixed(2)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", color: "#6b7280" }}>
                <span>Fulfilment:</span>
                <span style={{ fontWeight: 700, color: "#166534" }}>Self pickup</span>
              </div>
              {appliedCoupon && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", color: "#166534" }}>
                  <span>Discount ({appliedCoupon.code}):</span>
                  <span style={{ fontWeight: 700 }}>-BDT {discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div
                style={{
                  borderTop: "1px solid #e5e7eb",
                  paddingTop: "0.75rem",
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "1.25rem",
                  fontWeight: 800,
                  color: "#1e7040",
                }}
              >
                <span>Total Amount:</span>
                <span>BDT {grandTotal.toFixed(2)}</span>
              </div>
            </div>

            {/* Order Notes */}
            <div style={{ marginBottom: "1.5rem" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                📝 Order Notes for Grower (Optional)
              </label>
              <textarea
                rows="2"
                placeholder="e.g. Please harvest and pack in paper bag..."
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                style={{ width: "100%", padding: "0.65rem", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "0.85rem" }}
              />
            </div>

            {/* Checkout Confirmation Button */}
            <button
              onClick={handleCheckout}
              disabled={placingOrder}
              style={{
                width: "100%",
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.85rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "1rem",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
            >
              {placingOrder ? (
                <>
                  <Loader2 className="animate-spin" size={18} /> Processing Orders...
                </>
              ) : (
                <>
                  Confirm & Place Order <ArrowRight size={18} />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
