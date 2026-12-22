import { useState, useContext } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { AuthContext } from "../context/AuthContext";
import { Lock, Mail, CheckCircle } from "lucide-react";

export default function Login() {
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [logoutMessage, setLogoutMessage] = useState(location.state?.logoutMessage || "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await axiosClient.post("/auth/login", formData);
      if (response.data.success) {
        const { user, token } = response.data;
        login(user, token);

        // Redirect according to role
        if (user.role === "gardener") {
          navigate("/gardener/dashboard");
        } else if (user.role === "admin") {
          navigate("/admin/dashboard");
        } else {
          navigate("/buyer/dashboard");
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || "Invalid credentials. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: "440px", margin: "3.5rem auto", padding: "0 1.5rem" }}>
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          boxShadow: "0 4px 15px rgba(0,0,0,0.05)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div
            style={{
              display: "inline-flex",
              background: "#eaf6ee",
              color: "#1e7040",
              padding: "6px",
              borderRadius: "12px",
              marginBottom: "0.75rem",
            }}
          >
            <img src="/agrilink-mark.png" alt="AgriLink leaf logo" style={{ display: "block", width: "44px", height: "36px", objectFit: "contain", background: "#fcfcfc", borderRadius: "8px" }} />
          </div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#1f2937" }}>
            Sign In to AgriLink
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.9rem", marginTop: "4px" }}>
            Access your urban garden studio or neighbor basket
          </p>
        </div>

        {logoutMessage && (
          <div
            style={{
              background: "#f0fdf4",
              color: "#166534",
              border: "1px solid #bbf7d0",
              padding: "0.85rem 1rem",
              borderRadius: "10px",
              marginBottom: "1.25rem",
              fontSize: "0.88rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              fontWeight: 600,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle size={18} color="#16a34a" />
              <span>{logoutMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setLogoutMessage("")}
              style={{
                background: "none",
                border: "none",
                color: "#166534",
                cursor: "pointer",
                fontSize: "1.2rem",
                lineHeight: 1,
                padding: "0 4px",
              }}
            >
              ×
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              background: "#fef2f2",
              color: "#dc2626",
              padding: "0.8rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              fontSize: "0.85rem",
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
              Email or Username
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="text"
                required
                placeholder="name@example.com or username"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                style={{
                  width: "100%",
                  padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  outline: "none",
                  fontSize: "0.9rem",
                }}
              />
              <Mail size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#374151" }}>
                Password
              </label>
              <Link
                to="/forgot-password"
                style={{ fontSize: "0.8rem", color: "#1e7040", fontWeight: 700, textDecoration: "none" }}
              >
                Forgot Password?
              </Link>
            </div>
            <div style={{ position: "relative" }}>
              <input
                type="password"
                required
                placeholder="Enter your password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                style={{
                  width: "100%",
                  padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  outline: "none",
                  fontSize: "0.9rem",
                }}
              />
              <Lock size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "0.85rem",
              background: "#1e7040",
              color: "#fff",
              border: "none",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.95rem",
              cursor: "pointer",
              marginTop: "0.5rem",
            }}
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div style={{ textAlign: "center", marginTop: "1.75rem", borderTop: "1px solid #f3f4f6", paddingTop: "1.25rem" }}>
          <p style={{ fontSize: "0.9rem", color: "#6b7280" }}>
            Don't have an account?{" "}
            <Link to="/register" style={{ color: "#1e7040", fontWeight: 700, textDecoration: "none" }}>
              Create Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
