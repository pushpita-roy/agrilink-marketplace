import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { ClipboardList } from "lucide-react";

const emptyStats = {
  totalListings: 0,
  activeListings: 0,
  lowStockListings: 0,
  outOfStockListings: 0,
};

export default function GardenerInventory() {
  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState(emptyStats);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    axiosClient
      .get("/inventory/gardener")
      .then((response) => {
        if (!response.data.success) {
          throw new Error(response.data.message || "Could not load inventory.");
        }
        if (isMounted) {
          setProducts(response.data.products || []);
          setStats(response.data.stats || emptyStats);
        }
      })
      .catch((requestError) => {
        if (isMounted) {
          setError(requestError.response?.data?.message || requestError.message || "Could not load inventory.");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div style={{ maxWidth: 1100, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <ClipboardList size={22} color="#16a34a" />
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827", margin: 0 }}>Inventory</h1>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: "1rem" }}>
        {[
          ["Listings", stats.totalListings],
          ["Active", stats.activeListings],
          ["Low stock", stats.lowStockListings],
          ["Out of stock", stats.outOfStockListings],
        ].map(([label, value]) => (
          <div key={label} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: "14px 16px" }}>
            <div style={{ color: "#6b7280", fontSize: "0.82rem", fontWeight: 600 }}>{label}</div>
            <div style={{ color: "#111827", fontSize: "1.35rem", fontWeight: 800 }}>{loading ? "…" : value}</div>
          </div>
        ))}
      </div>

      {error && (
        <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca", borderRadius: 8, padding: "12px 14px", marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: "#6b7280" }}>Loading inventory…</p>
      ) : error ? null : products.length === 0 ? (
        <p style={{ color: "#6b7280", textAlign: "center", padding: "3rem 0" }}>No products are listed yet.</p>
      ) : (
        <div style={{ overflowX: "auto", background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
            <thead style={{ background: "#f9fafb" }}>
              <tr>
                {["Product", "On hand", "Reserved", "Available to sell", "Adjustments", "Status", ""].map((heading) => (
                  <th key={heading} style={{ padding: "10px 14px", textAlign: "left", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const onHand = Number(product.quantity_available) || 0;
                const reserved = Number(product.quantity_reserved) || 0;
                return (
                  <tr key={product.product_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "12px 14px", fontWeight: 700, color: "#111827" }}>{product.product_name}</td>
                    <td style={{ padding: "12px 14px" }}>{onHand} {product.unit}</td>
                    <td style={{ padding: "12px 14px" }}>{reserved} {product.unit}</td>
                    <td style={{ padding: "12px 14px", fontWeight: 700 }}>{Math.max(0, onHand - reserved)} {product.unit}</td>
                    <td style={{ padding: "12px 14px" }}>{product.total_adjustments || 0}</td>
                    <td style={{ padding: "12px 14px", textTransform: "capitalize" }}>{product.availability}</td>
                    <td style={{ padding: "12px 14px" }}>
                      <Link to={"/gardener/products/edit/" + product.product_id} style={{ color: "#166534", fontWeight: 700 }}>
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
