import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { Sprout, ShoppingBag, Lock, Mail, User, Phone } from "lucide-react";
import { formatBDPhone, isValidBDPhone, sanitisePhoneInput } from "../utils/formatPhone";

const ALLOWED_DOMAINS = ["@gmail.com", "@yahoo.com", "@hotmail.com", "@outlook.com"];

export default function Register() {
  const [role, setRole] = useState("buyer"); // 'buyer' or 'gardener'
  const [formData, setFormData] = useState({
    full_name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    confirm_password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // Password criteria checks
  const passCriteria = {
    length: formData.password.length >= 8,
    upper: /[A-Z]/.test(formData.password),
    lower: /[a-z]/.test(formData.password),
    number: /[0-9]/.test(formData.password),
    special: /[#@!$%^&*()_+=\-[\]{};':"\\|,.<>/?~`]/.test(formData.password),
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");

    // 1. Validate email domain
    const cleanEmail = formData.email.toLowerCase().trim();
    const hasValidDomain = ALLOWED_DOMAINS.some((d) => cleanEmail.endsWith(d));
    if (!hasValidDomain) {
      setError("Email domain must be @gmail.com, @yahoo.com, @hotmail.com, or @outlook.com.");
      return;
    }

    // 2. Validate strong password
    if (!passCriteria.length) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (!passCriteria.upper) {
      setError("Password must contain at least 1 uppercase letter.");
      return;
    }
    if (!passCriteria.lower) {
      setError("Password must contain at least 1 lowercase letter.");
      return;
    }
    if (!passCriteria.number) {
      setError("Password must contain at least 1 number.");
      return;
    }
    if (!passCriteria.special) {
      setError("Password must contain at least 1 special character (e.g. #, @).");
      return;
    }

    if (formData.password !== formData.confirm_password) {
      setError("Passwords do not match.");
      return;
    }

    // 3. Validate contact phone if entered
    if (formData.phone && formData.phone.trim()) {
      if (!isValidBDPhone(formData.phone)) {
        setError("Contact Number must be in the format +880 1[3-9]XXXXXXXX (e.g. +880 1712345678).");
        return;
      }
    }

    setLoading(true);

    try {
      const payload = {
        full_name: formData.full_name,
        username: formData.username || undefined,
        email: formData.email,
        phone: formData.phone?.trim() || undefined,
        password: formData.password,
        role: role,
      };

      const res = await axiosClient.post("/auth/register", payload);
      if (res.data.success) {
        alert("Account created successfully! Please sign in with your credentials.");
        navigate("/login");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: "480px", margin: "3rem auto", padding: "0 1.5rem" }}>
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "1.75rem" }}>
          <div
            style={{
              display: "inline-flex",
              background: "#eaf6ee",
              color: "#1e7040",
              padding: "6px",
              borderRadius: "12px",
              marginBottom: "0.5rem",
            }}
          >
            <img src="/agrilink-mark.png" alt="AgriLink leaf logo" style={{ display: "block", width: "44px", height: "36px", objectFit: "contain", background: "#fcfcfc", borderRadius: "8px" }} />
          </div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#1f2937" }}>
            Join AgriLink
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.9rem" }}>
            The zero food-mile urban agriculture marketplace
          </p>
        </div>

        {/* Role Selection Tabs */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            background: "#f3f4f6",
            borderRadius: "10px",
            padding: "4px",
            marginBottom: "1.75rem",
          }}
        >
          <button
            type="button"
            onClick={() => setRole("buyer")}
            style={{
              background: role === "buyer" ? "#fff" : "none",
              color: role === "buyer" ? "#1e7040" : "#6b7280",
              border: "none",
              padding: "0.65rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              boxShadow: role === "buyer" ? "0 2px 4px rgba(0,0,0,0.05)" : "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
            }}
          >
            <ShoppingBag size={16} /> Buyer Account
          </button>
          <button
            type="button"
            onClick={() => setRole("gardener")}
            style={{
              background: role === "gardener" ? "#fff" : "none",
              color: role === "gardener" ? "#1e7040" : "#6b7280",
              border: "none",
              padding: "0.65rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              boxShadow: role === "gardener" ? "0 2px 4px rgba(0,0,0,0.05)" : "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
            }}
          >
            <Sprout size={16} /> Gardener Account
          </button>
        </div>

        {error && (
          <div
            style={{
              background: "#fee2e2",
              color: "#dc2626",
              padding: "0.75rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              fontSize: "0.85rem",
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Full Name *
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="text"
                required
                placeholder="e.g. Sadia Rahman"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                style={{
                  width: "100%",
                  padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  outline: "none",
                  fontSize: "0.9rem",
                }}
              />
              <User size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Username (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. sadiagardens"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              style={{
                width: "100%",
                padding: "0.75rem",
                borderRadius: "8px",
                border: "1px solid #d1d5db",
                outline: "none",
                fontSize: "0.9rem",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Email Address *
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="email"
                required
                placeholder="name@gmail.com"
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
            <p style={{ fontSize: "0.74rem", color: "#6b7280", margin: "4px 0 0" }}>
              Allowed domains: <strong>@gmail.com, @yahoo.com, @hotmail.com, @outlook.com</strong>
            </p>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Contact Number (Optional)
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="tel"
                placeholder="+880 1712345678"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: sanitisePhoneInput(e.target.value) })}
                onBlur={() =>
                  setFormData((prev) => ({
                    ...prev,
                    phone: formatBDPhone(prev.phone) || prev.phone,
                  }))
                }
                style={{
                  width: "100%",
                  padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  outline: "none",
                  fontSize: "0.9rem",
                }}
              />
              <Phone size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
            </div>
            <p style={{ fontSize: "0.74rem", color: "#6b7280", margin: "4px 0 0" }}>
              Format: <strong>+880 1[3-9]XXXXXXXX</strong> (e.g. +880 1712345678)
            </p>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Password *
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="password"
                required
                placeholder="Min 8 chars, 1 upper, 1 lower, 1 number, 1 special (# @)"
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

            {/* Live Password Criteria Badges */}
            {formData.password && (
              <div style={{ marginTop: "6px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px", fontSize: "0.72rem" }}>
                <span style={{ color: passCriteria.length ? "#16a34a" : "#dc2626", display: "flex", alignItems: "center", gap: "3px" }}>
                  {passCriteria.length ? "✓" : "×"} Min 8 characters
                </span>
                <span style={{ color: passCriteria.upper ? "#16a34a" : "#dc2626", display: "flex", alignItems: "center", gap: "3px" }}>
                  {passCriteria.upper ? "✓" : "×"} 1 Uppercase (A-Z)
                </span>
                <span style={{ color: passCriteria.lower ? "#16a34a" : "#dc2626", display: "flex", alignItems: "center", gap: "3px" }}>
                  {passCriteria.lower ? "✓" : "×"} 1 Lowercase (a-z)
                </span>
                <span style={{ color: passCriteria.number ? "#16a34a" : "#dc2626", display: "flex", alignItems: "center", gap: "3px" }}>
                  {passCriteria.number ? "✓" : "×"} 1 Number (0-9)
                </span>
                <span style={{ color: passCriteria.special ? "#16a34a" : "#dc2626", display: "flex", alignItems: "center", gap: "3px", gridColumn: "span 2" }}>
                  {passCriteria.special ? "✓" : "×"} 1 Special character (#, @, etc.)
                </span>
              </div>
            )}
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>
              Confirm Password *
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="password"
                required
                placeholder="Re-type your password"
                value={formData.confirm_password}
                onChange={(e) => setFormData({ ...formData, confirm_password: e.target.value })}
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
            {loading ? "Creating Account..." : `Register as ${role === "buyer" ? "Buyer" : "Gardener"}`}
          </button>
        </form>

        <div style={{ textAlign: "center", marginTop: "1.75rem", borderTop: "1px solid #f3f4f6", paddingTop: "1.25rem" }}>
          <p style={{ fontSize: "0.9rem", color: "#6b7280" }}>
            Already have an account?{" "}
            <Link to="/login" style={{ color: "#1e7040", fontWeight: 700, textDecoration: "none" }}>
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
