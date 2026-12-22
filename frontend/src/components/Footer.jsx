import { useContext } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { Heart, MapPin, Mail, Phone } from "lucide-react";

export default function Footer() {
  const { user } = useContext(AuthContext);
  const isAdmin = user?.role?.toLowerCase() === "admin";

  return (
    <footer
      className="site-footer"
      style={{
        background: "#111827",
        color: "#9ca3af",
        padding: "3.5rem 2rem 1.5rem",
        marginTop: "auto",
        borderTop: "1px solid #1f2937",
      }}
    >
      <div
        style={{
          maxWidth: "1200px",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "2.5rem",
          marginBottom: "2.5rem",
        }}
      >
        {/* Brand Column */}
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              marginBottom: "0.8rem",
            }}
          >
            <img
              src="/agrilink-logo.png"
              alt="AgriLink"
              style={{ display: "block", width: "178px", height: "44px", objectFit: "contain", background: "#fcfcfc", borderRadius: "8px" }}
            />
          </div>
          <p style={{ fontSize: "0.85rem", lineHeight: "1.6", color: "#9ca3af" }}>
            Connecting urban rooftop and veranda gardeners in Dhaka with neighbors for chemical-free, morning-fresh micro-harvests with zero food miles.
          </p>
        </div>

        {isAdmin ? (
          <div>
            <h4 style={{ color: "#fff", fontSize: "0.95rem", fontWeight: 700, marginBottom: "1rem" }}>Admin Console</h4>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
              <li><Link to="/admin/dashboard" style={{ color: "#9ca3af", textDecoration: "none" }}>Overview</Link></li>
              <li><Link to="/admin/users" style={{ color: "#9ca3af", textDecoration: "none" }}>User Management</Link></li>
              <li><Link to="/admin/products" style={{ color: "#9ca3af", textDecoration: "none" }}>Product Management</Link></li>
              <li><Link to="/admin/orders" style={{ color: "#9ca3af", textDecoration: "none" }}>Order Management</Link></li>
            </ul>
          </div>
        ) : (
          <div>
            <h4 style={{ color: "#fff", fontSize: "0.95rem", fontWeight: 700, marginBottom: "1rem" }}>
              Marketplace
            </h4>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
              <li><Link to="/explore" style={{ color: "#9ca3af", textDecoration: "none" }}>Browse All Crops</Link></li>
              <li><Link to="/explore?category=vegetables" style={{ color: "#9ca3af", textDecoration: "none" }}>Organic Vegetables</Link></li>
              <li><Link to="/explore?category=fruits" style={{ color: "#9ca3af", textDecoration: "none" }}>Rooftop Fruits</Link></li>
              <li><Link to="/explore?category=herbs" style={{ color: "#9ca3af", textDecoration: "none" }}>Fresh Herbs & Mint</Link></li>
            </ul>
          </div>
        )}

        {isAdmin ? (
          <div>
            <h4 style={{ color: "#fff", fontSize: "0.95rem", fontWeight: 700, marginBottom: "1rem" }}>Trust & Operations</h4>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
              <li><Link to="/admin/reports" style={{ color: "#9ca3af", textDecoration: "none" }}>Reports & Disputes</Link></li>
              <li><Link to="/admin/reviews" style={{ color: "#9ca3af", textDecoration: "none" }}>Review Moderation</Link></li>
              <li><Link to="/admin/payments" style={{ color: "#9ca3af", textDecoration: "none" }}>Payments</Link></li>
              <li><Link to="/admin/logs" style={{ color: "#9ca3af", textDecoration: "none" }}>Activity Logs</Link></li>
              <li><Link to="/admin/settings" style={{ color: "#9ca3af", textDecoration: "none" }}>Platform Settings</Link></li>
            </ul>
          </div>
        ) : (
          <div>
            <h4 style={{ color: "#fff", fontSize: "0.95rem", fontWeight: 700, marginBottom: "1rem" }}>
              Platform & Tools
            </h4>
            <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
              <li><Link to="/weather" style={{ color: "#9ca3af", textDecoration: "none" }}>🌤️ Weather & Garden Tips</Link></li>
              <li><Link to="/chatbot" style={{ color: "#9ca3af", textDecoration: "none" }}>🤖 AgriLink Assistant</Link></li>
              <li><Link to="/about" style={{ color: "#9ca3af", textDecoration: "none" }}>How AgriLink Works</Link></li>
              <li><Link to="/settings" style={{ color: "#9ca3af", textDecoration: "none" }}>Account Settings</Link></li>
            </ul>
          </div>
        )}

        {/* Contact Information */}
        <div>
          <h4 style={{ color: "#fff", fontSize: "0.95rem", fontWeight: 700, marginBottom: "1rem" }}>
            Urban Hub & Support
          </h4>
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
            <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <MapPin size={15} color="#10b981" /> Mirpur & Dhanmondi, Dhaka
            </li>
            <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Mail size={15} color="#10b981" /> support@agrilink.local
            </li>
            <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Phone size={15} color="#10b981" /> +880 1700-000000
            </li>
          </ul>
        </div>
      </div>

      <div
        style={{
          maxWidth: "1200px",
          margin: "0 auto",
          paddingTop: "1.5rem",
          borderTop: "1px solid #1f2937",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.8rem",
          flexWrap: "wrap",
          gap: "0.8rem",
        }}
      >
        <span>© 2026 AgriLink Hyper-Local Urban Agricultural Platform. All rights reserved.</span>
        <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          Cultivated with <Heart size={14} color="#10b981" fill="#10b981" /> for zero food-mile rooftops.
        </span>
      </div>
    </footer>
  );
}
