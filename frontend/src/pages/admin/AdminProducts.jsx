import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { Package } from "lucide-react";

export default function AdminProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    axiosClient.get("/products/admin/all")
      .then(r => setProducts(r.data.data?.products || r.data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load products."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = products.filter(p =>
    !search || p.product_name?.toLowerCase().includes(search.toLowerCase()) || p.gardener_name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AdminPageWrapper title="Product Management" icon={<Package size={22} color="#16a34a" />} loading={loading} error={error}>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products or gardeners…" style={{ marginBottom: "1rem", width: "100%", maxWidth: 360, padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: "0.9rem" }} />
      <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}>
            <tr>{["Product","Category","Gardener","Price","Qty","Status"].map(h => (
              <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {filtered.map(p => (
              <tr key={p.product_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#111827" }}>{p.product_name}</td>
                <td style={{ padding: "10px 14px", color: "#6b7280", textTransform: "capitalize", fontSize: "0.85rem" }}>{p.category}</td>
                <td style={{ padding: "10px 14px", color: "#374151", fontSize: "0.85rem" }}>{p.gardener_name}</td>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#16a34a" }}>৳{p.price}/{p.unit}</td>
                <td style={{ padding: "10px 14px", color: "#374151" }}>{p.quantity_available}</td>
                <td style={{ padding: "10px 14px" }}>
                  <span style={{ background: p.availability === "available" ? "#dcfce7" : "#fee2e2", color: p.availability === "available" ? "#16a34a" : "#dc2626", padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{p.availability}</span>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={6} style={{ padding: "2rem", textAlign: "center", color: "#9ca3af" }}>No products found.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}

