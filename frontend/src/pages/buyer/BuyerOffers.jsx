import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import { TrendingUp } from "lucide-react";

const statusColor = { pending: "#d97706", countered: "#2563eb", accepted: "#16a34a", rejected: "#dc2626", expired: "#6b7280", converted_to_order: "#059669" };

export default function BuyerOffers() {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    axiosClient.get("/negotiations/buyer")
      .then(r => setOffers(r.data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load your offers."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ maxWidth: 1000, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <TrendingUp size={22} color="#16a34a" />
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827" }}>My Offers</h1>
      </div>
      {error && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>{error}</p>}
      {loading ? <p style={{ color: "#6b7280" }}>Loading…</p> : offers.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 0", color: "#6b7280" }}>
          <TrendingUp size={48} style={{ opacity: 0.25, marginBottom: 12 }} />
          <p>No offers yet. Browse products and make an offer!</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {offers.map(o => (
            <div key={o.negotiation_id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 700, color: "#111827", marginBottom: 2 }}>{o.product_name || `Product #${o.product_id}`}</div>
                <div style={{ fontSize: "0.82rem", color: "#6b7280" }}>Qty: {o.requested_quantity} · Original: ৳{o.original_unit_price}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 800, color: "#16a34a", fontSize: "1.05rem" }}>৳{o.current_offered_price}</div>
                <span style={{ background: (statusColor[o.status] || "#6b7280") + "22", color: statusColor[o.status] || "#6b7280", padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{o.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

