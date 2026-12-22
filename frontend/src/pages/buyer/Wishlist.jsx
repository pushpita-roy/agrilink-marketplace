import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import { Heart, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

export default function Wishlist() {
  const [wishlist, setWishlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const apiOrigin = (axiosClient.defaults.baseURL || "").replace(/\/api\/?$/, "");

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/wishlist")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load wishlist.");
        if (isMounted) setWishlist(response.data.data || []);
      })
      .catch((requestError) => {
        if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load wishlist.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const remove = async (productId) => {
    setError("");
    try {
      await axiosClient.delete("/wishlist/" + productId);
      setWishlist((items) => items.filter((item) => item.product_id !== productId));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not remove this product.");
    }
  };

  const imageSource = (imageUrl) => {
    if (!imageUrl) return "";
    if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
    return apiOrigin + (imageUrl.startsWith("/") ? imageUrl : "/" + imageUrl);
  };

  return (
    <div style={{ maxWidth: 900, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <Heart size={22} color="#16a34a" />
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827" }}>My Wishlist</h1>
      </div>
      {error && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>{error}</p>}
      {loading ? (
        <p style={{ color: "#6b7280" }}>Loading…</p>
      ) : error ? null : wishlist.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 0", color: "#6b7280" }}>
          <Heart size={48} style={{ marginBottom: 12, opacity: 0.3 }} />
          <p style={{ fontSize: "1.1rem" }}>Your wishlist is empty.</p>
          <Link to="/explore" style={{ marginTop: 16, display: "inline-block", background: "#16a34a", color: "#fff", padding: "0.6rem 1.4rem", borderRadius: 8, fontWeight: 700, textDecoration: "none" }}>
            <ShoppingBag size={15} style={{ marginRight: 6, verticalAlign: "middle" }} />Explore Products
          </Link>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "1rem" }}>
          {wishlist.map((item) => (
            <div key={item.product_id} style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}>
              {item.image_url && <img src={imageSource(item.image_url)} alt={item.product_name} style={{ width: "100%", height: 160, objectFit: "cover" }} />}
              <div style={{ padding: "12px 14px" }}>
                <div style={{ fontWeight: 700, color: "#111827", marginBottom: 4 }}>{item.product_name}</div>
                <div style={{ color: "#16a34a", fontWeight: 800, marginBottom: 8 }}>৳{item.price}/{item.unit}</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <Link to={"/products/" + item.product_id} style={{ background: "#16a34a", color: "#fff", padding: "5px 12px", borderRadius: 7, fontSize: "0.82rem", fontWeight: 700, textDecoration: "none" }}>View</Link>
                  <button onClick={() => remove(item.product_id)} aria-label={"Remove " + item.product_name + " from wishlist"} style={{ background: "none", border: "none", cursor: "pointer", color: "#dc2626" }}><Trash2 size={16} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
