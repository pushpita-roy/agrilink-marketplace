import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { ShoppingCart } from "lucide-react";

const statusColor = { pending:"#d97706", accepted:"#2563eb", completed:"#16a34a", cancelled:"#dc2626", declined:"#9ca3af", ready_for_pickup:"#059669" };

export default function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    axiosClient.get("/orders/admin/all")
      .then(r => setOrders(r.data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load orders."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminPageWrapper title="Order Management" icon={<ShoppingCart size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}>
            <tr>{["Order #","Buyer","Gardener","Total","Status","Items","Date"].map(h => (
              <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {orders.map(o => (
              <tr key={o.order_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#111827", fontSize: "0.85rem" }}>{o.order_number}</td>
                <td style={{ padding: "10px 14px", color: "#374151", fontSize: "0.85rem" }}>{o.buyer_name}</td>
                <td style={{ padding: "10px 14px", color: "#374151", fontSize: "0.85rem" }}>{o.gardener_name}</td>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#16a34a" }}>৳{Number(o.total_amount).toFixed(2)}</td>
                <td style={{ padding: "10px 14px" }}>
                  <span style={{ background: (statusColor[o.order_status] || "#6b7280") + "22", color: statusColor[o.order_status] || "#6b7280", padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{o.order_status}</span>
                </td>
                <td style={{ padding: "10px 14px", color: "#6b7280" }}>{o.total_items}</td>
                <td style={{ padding: "10px 14px", color: "#9ca3af", fontSize: "0.8rem" }}>{new Date(o.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td colSpan={7} style={{ padding: "2rem", textAlign: "center", color: "#9ca3af" }}>No orders found.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}

