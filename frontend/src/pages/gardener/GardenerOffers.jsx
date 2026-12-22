import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import { TrendingUp } from "lucide-react";

const statusColor = { pending: "#d97706", countered: "#2563eb", accepted: "#16a34a", rejected: "#dc2626", expired: "#6b7280", converted_to_order: "#059669" };

export default function GardenerOffers() {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    axiosClient.get("/negotiations/gardener")
      .then(r => setOffers(r.data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load incoming offers."))
      .finally(() => setLoading(false));
  }, []);

  const respond = async (id, action, price) => {
    setError("");
    try {
      await axiosClient.post("/negotiations/" + id + "/respond", { action, counter_price: price });
      const response = await axiosClient.get("/negotiations/gardener");
      setOffers(response.data.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update this offer.");
    }
  };

  return (
    <div style={{ maxWidth: 1000, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <TrendingUp size={22} color="#16a34a" />
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827" }}>Incoming Offers</h1>
      </div>
      {error && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>{error}</p>}
      {loading ? <p style={{ color: "#6b7280" }}>Loading…</p> : offers.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 0", color: "#6b7280" }}>
          <TrendingUp size={48} style={{ opacity: 0.25, marginBottom: 12 }} />
          <p>No active offers at the moment.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {offers.map(o => (
            <div key={o.negotiation_id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "16px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, color: "#111827", marginBottom: 2 }}>{o.product_name || `Product #${o.product_id}`}</div>
                  <div style={{ fontSize: "0.82rem", color: "#6b7280" }}>From: {o.buyer_name} · Qty: {o.requested_quantity} · Listed: ৳{o.original_unit_price}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 800, color: "#16a34a", fontSize: "1.05rem" }}>Offered: ৳{o.current_offered_price}</div>
                  <span style={{ background: (statusColor[o.status] || "#6b7280") + "22", color: statusColor[o.status] || "#6b7280", padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{o.status}</span>
                </div>
              </div>
              {o.status === "pending" && (
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button onClick={() => respond(o.negotiation_id, "accept")} style={{ background: "#16a34a", color: "#fff", border: "none", padding: "6px 16px", borderRadius: 7, fontWeight: 700, cursor: "pointer" }}>Accept</button>
                  <button onClick={() => respond(o.negotiation_id, "reject")} style={{ background: "#dc2626", color: "#fff", border: "none", padding: "6px 16px", borderRadius: 7, fontWeight: 700, cursor: "pointer" }}>Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

