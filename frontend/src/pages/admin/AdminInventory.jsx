import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { ClipboardList } from "lucide-react";

const cellStyle = { padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #f3f4f6", fontSize: "0.85rem" };

export default function AdminInventory() {
  const [data, setData] = useState({ stats: null, products: [], logs: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/inventory/admin/all")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load inventory.");
        if (isMounted) setData({ stats: response.data.stats, products: response.data.products || [], logs: response.data.logs || [] });
      })
      .catch((requestError) => {
        if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load inventory.");
      })
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, []);

  return (
    <AdminPageWrapper title="Platform Inventory" icon={<ClipboardList size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 20 }}>
        {[["Listings", data.stats?.totalListings], ["Low stock", data.stats?.lowStockListings], ["Out of stock", data.stats?.outOfStockListings]].map(([label, value]) => (
          <div key={label} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 15 }}>
            <div style={{ color: "#6b7280", fontSize: "0.82rem", fontWeight: 600 }}>{label}</div>
            <div style={{ color: "#111827", fontSize: "1.4rem", fontWeight: 800 }}>{value ?? 0}</div>
          </div>
        ))}
      </div>
      <h2>Current stock</h2>
      <div style={{ overflowX: "auto", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
        <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}><tr>{["Product", "Gardener", "Category", "On hand", "Reserved", "Available", "Status", "Adjustments"].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
          <tbody>{data.products.map((product) => (
            <tr key={product.product_id}>
              <td style={cellStyle}>{product.product_name} <span style={{ color: "#6b7280" }}>({product.price}/{product.unit})</span></td>
              <td style={cellStyle}>{product.gardener_name}</td><td style={cellStyle}>{product.category}</td>
              <td style={cellStyle}>{product.quantity_available}</td><td style={cellStyle}>{product.quantity_reserved}</td>
              <td style={cellStyle}>{Number(product.quantity_available) - Number(product.quantity_reserved)}</td>
              <td style={cellStyle}>{product.availability}</td><td style={cellStyle}>{product.total_adjustments}</td>
            </tr>
          ))}{data.products.length === 0 && <tr><td colSpan={8} style={{ ...cellStyle, textAlign: "center", color: "#6b7280" }}>No inventory listings found.</td></tr>}</tbody>
        </table>
      </div>
      <h2 style={{ marginTop: 28 }}>Recent stock movements</h2>
      <div style={{ overflowX: "auto", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
        <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}><tr>{["When", "Product", "Gardener", "Changed by", "Movement", "Before", "After", "Reason"].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
          <tbody>{data.logs.map((log) => (
            <tr key={log.log_id}><td style={cellStyle}>{new Date(log.created_at).toLocaleString()}</td><td style={cellStyle}>{log.product_name}</td><td style={cellStyle}>{log.gardener_name}</td><td style={cellStyle}>{log.changed_by_name || "System"}</td><td style={cellStyle}>{log.change_type} ({log.quantity_delta})</td><td style={cellStyle}>{log.quantity_before}</td><td style={cellStyle}>{log.quantity_after}</td><td style={cellStyle}>{log.reason}</td></tr>
          ))}{data.logs.length === 0 && <tr><td colSpan={8} style={{ ...cellStyle, textAlign: "center", color: "#6b7280" }}>No stock movements recorded.</td></tr>}</tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}
