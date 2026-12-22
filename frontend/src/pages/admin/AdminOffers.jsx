import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { TrendingUp } from "lucide-react";
const statusColor = { pending:"#d97706", countered:"#2563eb", accepted:"#16a34a", rejected:"#dc2626", expired:"#9ca3af", converted_to_order:"#059669" };
export default function AdminOffers() {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    axiosClient.get("/negotiations/admin")
      .then(r => setOffers(r.data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load offer activity."))
      .finally(() => setLoading(false));
  }, []);
  return (
    <AdminPageWrapper title="Offer Management" icon={<TrendingUp size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}>
            <tr>{["#","Product","Buyer","Gardener","Offered","Listed","Status","Date"].map(h => (
              <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {offers.map(o => (
              <tr key={o.negotiation_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "10px 14px", color: "#9ca3af", fontSize: "0.82rem" }}>{o.negotiation_id}</td>
                <td style={{ padding: "10px 14px", fontWeight: 600, color: "#111827" }}>{o.product_name || `#${o.product_id}`}</td>
                <td style={{ padding: "10px 14px", color: "#374151", fontSize: "0.85rem" }}>{o.buyer_name}</td>
                <td style={{ padding: "10px 14px", color: "#374151", fontSize: "0.85rem" }}>{o.gardener_name}</td>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#16a34a" }}>৳{o.current_offered_price}</td>
                <td style={{ padding: "10px 14px", color: "#6b7280" }}>৳{o.original_unit_price}</td>
                <td style={{ padding: "10px 14px" }}><span style={{ background: (statusColor[o.status]||"#6b7280")+"22", color: statusColor[o.status]||"#6b7280", padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{o.status}</span></td>
                <td style={{ padding: "10px 14px", color: "#9ca3af", fontSize: "0.8rem" }}>{new Date(o.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {offers.length === 0 && <tr><td colSpan={8} style={{ padding: "2rem", textAlign: "center", color: "#9ca3af" }}>No offers found.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}

