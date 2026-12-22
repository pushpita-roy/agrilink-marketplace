/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import { useState, useEffect, useContext } from "react";
import { useNavigate, Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { AuthContext } from "../context/AuthContext";
import { DHAKA_AREAS } from "../constants/locations";
import WeatherWidget from "../components/WeatherWidget";
import {
  MapPin,
  Search,
  Plus,
  Sparkles,
  Sprout,
  ShoppingBag,
} from "lucide-react";

export default function Home() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [area, setArea] = useState("");
  const [search, setSearch] = useState("");
  const { user, isAuthenticated } = useContext(AuthContext);
  const navigate = useNavigate();

  const loadProducts = async (filters = {}) => {
    setLoading(true);
    setProductsError("");
    try {
      const res = await axiosClient.get("/products", {
        params: {
          area: (filters.area ?? area) || undefined,
          search: (filters.search ?? search) || undefined,
        },
      });
      if (res.data.success) {
        setProducts(res.data.data);
      }
    } catch (err) {
      console.error("Fetch Home Products Error:", err);
      setProductsError(err.response?.data?.message || "The marketplace is unavailable right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleAddToCart = async (e, productId) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      alert("Please sign in as a buyer to order produce.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert(user?.role === "admin" ? "Admin accounts cannot place buyer orders." : "Gardener accounts cannot purchase produce.");
      return;
    }
    try {
      await axiosClient.post("/orders/cart/add", {
        product_id: productId,
        quantity: 1,
      });
      alert("Added to your basket!");
    } catch (err) {
      alert(err.response?.data?.message || "Could not add to basket.");
    }
  };

  const categories = [
    { name: "Vegetables", icon: "🥦", count: "Tomatoes, Chilies, Gourd", tag: "vegetables" },
    { name: "Fruits", icon: "🍋", count: "Papaya, Guava, Lemon", tag: "fruits" },
    { name: "Herbs", icon: "🌿", count: "Mint, Basil, Coriander", tag: "herbs" },
    { name: "Others", icon: "🌱", count: "Microgreens & Seedlings", tag: "others" },
  ];

  const featured = products.slice(0, 3);
  const nearbyProducts = products.slice(featured.length);

  return (
    <div className="home-page">
      {/* Hero Section */}
      <div
        className="home-hero"
        style={{
          background: "linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)",
          color: "#fff",
          borderRadius: "20px",
          padding: "3.5rem 3rem",
          marginBottom: "2.5rem",
          position: "relative",
          overflow: "hidden",
          boxShadow: "0 10px 30px rgba(27, 94, 32, 0.15)",
        }}
      >
        <div className="home-hero-copy" style={{ maxWidth: "680px", zIndex: 2, position: "relative" }}>
          <div className="home-weather" style={{ display: "inline-block", marginBottom: "1rem" }}>
            <WeatherWidget />
          </div>
          <h1
            style={{
              fontSize: "2.8rem",
              fontWeight: 800,
              lineHeight: 1.15,
              marginBottom: "1rem",
              letterSpacing: "-0.5px",
            }}
          >
            Fresh harvests, right around the corner.
          </h1>
          <p
            style={{
              opacity: 0.95,
              fontSize: "1.1rem",
              lineHeight: 1.6,
              marginBottom: "2rem",
            }}
          >
            Meet your neighborhood gardeners and discover chemical-free produce grown fresh on nearby rooftops and balconies.
          </p>

          <div className="home-hero-actions" style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <button
              className="home-primary-button"
              onClick={() => navigate("/explore")}
              style={{
                background: "#fff",
                color: "#1b5e20",
                border: "none",
                padding: "0.85rem 1.8rem",
                borderRadius: "10px",
                fontWeight: 800,
                fontSize: "1rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                cursor: "pointer",
              }}
            >
              <ShoppingBag size={18} /> Explore Marketplace
            </button>

            {!isAuthenticated ? (
              <button
                className="home-secondary-button"
                onClick={() => navigate("/register")}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  color: "#fff",
                  border: "1.5px solid rgba(255,255,255,0.5)",
                  padding: "0.85rem 1.8rem",
                  borderRadius: "10px",
                  fontWeight: 700,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                Join as Grower or Buyer
              </button>
            ) : user?.role === "gardener" ? (
              <button
                className="home-secondary-button"
                onClick={() => navigate("/gardener/dashboard")}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  color: "#fff",
                  border: "1.5px solid rgba(255,255,255,0.5)",
                  padding: "0.85rem 1.8rem",
                  borderRadius: "10px",
                  fontWeight: 700,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                Go to Gardener Studio
              </button>
            ) : user?.role === "buyer" ? (
              <button
                className="home-secondary-button"
                onClick={() => navigate("/buyer/dashboard")}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  color: "#fff",
                  border: "1.5px solid rgba(255,255,255,0.5)",
                  padding: "0.85rem 1.8rem",
                  borderRadius: "10px",
                  fontWeight: 700,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                My Buyer Dashboard
              </button>
            ) : (
              <button
                className="home-secondary-button"
                onClick={() => navigate("/admin/dashboard")}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  color: "#fff",
                  border: "1.5px solid rgba(255,255,255,0.5)",
                  padding: "0.85rem 1.8rem",
                  borderRadius: "10px",
                  fontWeight: 700,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                Admin Dashboard
              </button>
            )}
          </div>
        </div>
        <div className="home-hero-side" aria-hidden="true">
          <div className="home-hero-garden">
            <div className="home-hero-sprout">
              <Sprout size={48} strokeWidth={1.5} />
            </div>
          </div>
          <div className="home-hero-note">
            <MapPin size={18} />
            <div>
              Grown close to home
              <span>Fresh from Dhaka gardens</span>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Location Bar */}
      <form
        className="home-search"
        onSubmit={(e) => {
          e.preventDefault();
          loadProducts();
        }}
        style={{
          background: "#fff",
          borderRadius: "14px",
          padding: "1rem",
          border: "1px solid #e5e7eb",
          display: "grid",
          gridTemplateColumns: "2fr 1.5fr auto",
          gap: "1rem",
          marginBottom: "3rem",
          boxShadow: "0 4px 15px rgba(0,0,0,0.03)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            border: "1px solid #e5e7eb",
            borderRadius: "8px",
            padding: "0.75rem 1rem",
          }}
        >
          <Search size={18} color="#6b7280" />
          <input
            type="text"
            placeholder="Search fresh crops (e.g. Tomatoes, Naga Chili, Mint)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              border: "none",
              outline: "none",
              width: "100%",
              fontSize: "0.95rem",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            border: "1px solid #e5e7eb",
            borderRadius: "8px",
            padding: "0.75rem 1rem",
          }}
        >
          <MapPin size={18} color="#1e7040" />
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            style={{
              border: "none",
              outline: "none",
              width: "100%",
              background: "#fff",
              fontSize: "0.95rem",
            }}
          >
            <option value="">All Neighborhoods in Dhaka</option>
            {DHAKA_AREAS.map((loc) => (
              <option key={loc.name} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          style={{
            background: "#1e7040",
            color: "#fff",
            border: "none",
            padding: "0 2rem",
            borderRadius: "8px",
            fontWeight: 700,
            fontSize: "0.95rem",
            cursor: "pointer",
          }}
        >
          Search
        </button>
      </form>

      {/* Product Categories */}
      <div className="home-section">
        <div className="home-section-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div>
            <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "#1f2937" }}>
              Explore by Category
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Chemical-free produce harvested from urban verandas and rooftops
            </p>
          </div>
          <Link
            className="home-section-link"
            to="/explore"
            style={{ color: "#1e7040", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}
          >
            View All →
          </Link>
        </div>

        <div
          className="home-category-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "1.25rem",
          }}
        >
          {categories.map((c) => (
            <button
              type="button"
              className="home-category-card"
              key={c.name}
              onClick={() => navigate(`/explore?category=${c.tag}`)}
              style={{
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid #e5e7eb",
                padding: "1.5rem",
                cursor: "pointer",
                transition: "transform 0.2s, box-shadow 0.2s",
                boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
              }}
            >
              <div style={{ fontSize: "2.5rem", marginBottom: "0.5rem" }}>{c.icon}</div>
              <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "4px" }}>
                {c.name}
              </h3>
              <p style={{ fontSize: "0.8rem", color: "#6b7280" }}>{c.count}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Featured Products */}
      {featured.length > 0 && (
        <div className="home-section">
          <div className="home-section-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Sparkles size={20} color="#1e7040" />
              <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "#1f2937", margin: 0 }}>
                Featured Morning Harvests
              </h2>
            </div>
            <span style={{ fontSize: "0.85rem", color: "#1e7040", fontWeight: 700, background: "#eaf6ee", padding: "4px 10px", borderRadius: "12px" }}>
              Zero Food Miles
            </span>
          </div>

          <div
            className="home-product-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "1.5rem",
            }}
          >
            {featured.map((item) => (
              <div
                className="home-featured-card"
                key={item.product_id}
                onClick={() => navigate(`/products/${item.product_id}`)}
                style={{
                  background: "#fff",
                  borderRadius: "16px",
                  border: "1px solid #e5e7eb",
                  padding: "1.5rem",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: "0 4px 15px rgba(0,0,0,0.03)",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                    <span
                      style={{
                        background: "#eaf6ee",
                        color: "#1e7040",
                        padding: "4px 10px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                      }}
                    >
                      {item.category}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "4px" }}>
                      <MapPin size={13} color="#1e7040" /> {item.general_area || "Dhaka"}
                    </span>
                  </div>

                  <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.35rem" }}>
                    {item.product_name}
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.5, marginBottom: "0.75rem" }}>
                    {item.description}
                  </p>
                  <div style={{ fontSize: "0.8rem", color: "#047857", fontWeight: 600, marginBottom: "1rem" }}>
                    🌿 {item.freshness_note || "Harvested fresh today"}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.75rem" }}>
                    <span style={{ fontSize: "1.4rem", fontWeight: 800, color: "#1e7040" }}>
                      BDT {item.price}{" "}
                      <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 500 }}>/ {item.unit}</span>
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>Stock: {item.quantity_available}</span>
                  </div>

                  {["admin", "gardener"].includes(user?.role) ? (
                    <button
                      className="home-card-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/products/${item.product_id}`);
                      }}
                      style={{
                        width: "100%",
                        background: "#f3f4f6",
                        color: "#374151",
                        border: "1px solid #d1d5db",
                        padding: "0.75rem",
                        borderRadius: "8px",
                        fontWeight: 600,
                        fontSize: "0.9rem",
                        cursor: "pointer",
                      }}
                    >
                      View Details
                    </button>
                  ) : (
                    <button
                      className="home-card-button"
                      onClick={(e) => handleAddToCart(e, item.product_id)}
                      style={{
                        width: "100%",
                        background: "#1e7040",
                        color: "#fff",
                        border: "none",
                        padding: "0.75rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "0.9rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        cursor: "pointer",
                      }}
                    >
                      <Plus size={16} /> Add to Basket
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Nearby Products Grid */}
      {(nearbyProducts.length > 0 || featured.length === 0) && (
      <div className="home-section">
        <div
          className="home-section-heading"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "1.5rem",
          }}
        >
          <div>
            <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "#1f2937" }}>
              Nearby Rooftop Harvests
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Locally grown vegetables within walking or short bicycle pickup distance
            </p>
          </div>
          <span style={{ fontSize: "0.9rem", color: "#6b7280", fontWeight: 600 }}>
            {nearbyProducts.length} more harvest(s)
          </span>
        </div>

        {productsError ? (
          <div className="home-product-empty" role="alert" style={{ textAlign: "center", padding: "2.5rem 1rem" }}>
            <p style={{ fontWeight: 600, color: "#374151" }}>{productsError}</p>
            <button
              className="home-primary-button"
              onClick={() => loadProducts()}
              style={{ marginTop: "1rem", border: "none" }}
            >
              Try again
            </button>
          </div>
        ) : loading ? (
          <p style={{ color: "#6b7280", textAlign: "center", padding: "3rem" }}>Loading nearby produce...</p>
        ) : products.length === 0 ? (
          <div className="home-product-empty" style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <p style={{ fontWeight: 600, color: "#374151" }}>No crops matching your search.</p>
            <button
              className="home-primary-button"
              onClick={() => {
                setArea("");
                setSearch("");
                loadProducts({ area: "", search: "" });
              }}
              style={{
                marginTop: "0.75rem",
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.5rem 1.2rem",
                borderRadius: "6px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div
            className="home-product-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
              gap: "1.5rem",
            }}
          >
            {nearbyProducts.map((item) => (
              <div
                className="home-product-card"
                key={item.product_id}
                onClick={() => navigate(`/products/${item.product_id}`)}
                style={{
                  background: "#fff",
                  borderRadius: "14px",
                  border: "1px solid #e5e7eb",
                  padding: "1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        color: "#1e7040",
                        background: "#eaf6ee",
                        padding: "3px 8px",
                        borderRadius: "6px",
                        textTransform: "uppercase",
                      }}
                    >
                      {item.category}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "3px" }}>
                      <MapPin size={13} color="#1e7040" /> {item.general_area || "Dhaka"}
                    </span>
                  </div>

                  <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.35rem" }}>
                    {item.product_name}
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.4, marginBottom: "0.75rem" }}>
                    {item.description}
                  </p>
                  <div style={{ fontSize: "0.8rem", color: "#047857", fontWeight: 600, marginBottom: "1rem" }}>
                    🌿 {item.freshness_note || "Harvested fresh"}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.8rem" }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 800, color: "#1e7040" }}>
                      BDT {item.price}{" "}
                      <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 500 }}>/ {item.unit}</span>
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>Stock: {item.quantity_available}</span>
                  </div>

                  {["admin", "gardener"].includes(user?.role) ? (
                    <button
                      className="home-card-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/products/${item.product_id}`);
                      }}
                      style={{
                        width: "100%",
                        background: "#f3f4f6",
                        color: "#374151",
                        border: "1px solid #d1d5db",
                        padding: "0.75rem",
                        borderRadius: "8px",
                        fontWeight: 600,
                        fontSize: "0.9rem",
                        cursor: "pointer",
                      }}
                    >
                      View Details
                    </button>
                  ) : (
                    <button
                      className="home-card-button"
                      onClick={(e) => handleAddToCart(e, item.product_id)}
                      style={{
                        width: "100%",
                        background: "#1e7040",
                        color: "#fff",
                        border: "none",
                        padding: "0.75rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        fontSize: "0.9rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        cursor: "pointer",
                      }}
                    >
                      <Plus size={16} /> Add to Basket
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
