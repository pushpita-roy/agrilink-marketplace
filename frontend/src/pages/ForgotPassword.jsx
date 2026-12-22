import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { KeyRound, Mail, Lock, CheckCircle, ArrowLeft, ShieldCheck } from "lucide-react";

export default function ForgotPassword() {
  const navigate = useNavigate();

  const [step, setStep] = useState(1); // 1: Enter email, 2: Enter token & new password
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetToken, setResetToken] = useState("");

  const ALLOWED_DOMAINS = ["@gmail.com", "@yahoo.com", "@hotmail.com", "@outlook.com", "@agrilink.test"];

  // Step 1: Request reset token
  const handleRequestToken = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    const cleanEmail = email.toLowerCase().trim();
    const hasValidDomain = ALLOWED_DOMAINS.some((d) => cleanEmail.endsWith(d));
    if (!hasValidDomain) {
      setError("Use a supported email domain, including @agrilink.test for local accounts.");
      return;
    }

    setLoading(true);

    try {
      const res = await axiosClient.post("/auth/forgot-password", { email });
      if (res.data.success) {
        setMessage(res.data.message);
        if (res.data.resetToken) {
          setResetToken(res.data.resetToken);
          setToken(res.data.resetToken); // Pre-fill for seamless testing
        }
        setStep(2);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Could not process password reset request.");
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Reset password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (!/[A-Z]/.test(newPassword)) {
      setError("Password must contain at least 1 uppercase letter.");
      return;
    }
    if (!/[a-z]/.test(newPassword)) {
      setError("Password must contain at least 1 lowercase letter.");
      return;
    }
    if (!/[0-9]/.test(newPassword)) {
      setError("Password must contain at least 1 number.");
      return;
    }
    if (!/[#@!$%^&*()_+=\-[\]{};':"\\|,.<>/?~`]/.test(newPassword)) {
      setError("Password must contain at least 1 special character (e.g. #, @).");
      return;
    }

    setLoading(true);

    try {
      const res = await axiosClient.post("/auth/reset-password", {
        token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      if (res.data.success) {
        setMessage("Password updated successfully! Redirecting to login...");
        setTimeout(() => {
          navigate("/login");
        }, 2000);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to reset password. Please verify your token.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: "460px", margin: "3.5rem auto", padding: "0 1.5rem" }}>
      <button
        onClick={() => navigate("/login")}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          background: "none",
          border: "none",
          color: "#6b7280",
          fontWeight: 600,
          cursor: "pointer",
          marginBottom: "1.5rem",
        }}
      >
        <ArrowLeft size={16} /> Back to Sign In
      </button>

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
              padding: "12px",
              borderRadius: "50%",
              marginBottom: "1rem",
            }}
          >
            <KeyRound size={28} />
          </div>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#1f2937" }}>
            {step === 1 ? "Forgot Password?" : "Reset Password"}
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.9rem", marginTop: "4px" }}>
            {step === 1
              ? "Enter your account email to receive a secure password reset token."
              : "Enter your verification token and choose a new secure password."}
          </p>
        </div>

        {message && (
          <div
            style={{
              background: "#f0fdf4",
              color: "#166534",
              padding: "0.85rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <CheckCircle size={18} /> {message}
          </div>
        )}

        {resetToken && step === 2 && (
          <div
            style={{
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              color: "#1e40af",
              padding: "0.85rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              fontSize: "0.85rem",
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: "4px" }}>Password reset token:</div>
            <code style={{ wordBreak: "break-all", background: "#dbeafe", padding: "2px 6px", borderRadius: "4px" }}>
              {resetToken}
            </code>
          </div>
        )}

        {error && (
          <div
            style={{
              background: "#fef2f2",
              color: "#dc2626",
              padding: "0.85rem",
              borderRadius: "8px",
              marginBottom: "1.25rem",
              fontSize: "0.85rem",
            }}
          >
            {error}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestToken} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Email Address
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type="email"
                  required
                  placeholder="e.g. buyer@agrilink.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    fontSize: "0.95rem",
                  }}
                />
                <Mail size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.85rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.95rem",
                cursor: "pointer",
              }}
            >
              {loading ? "Generating Token..." : "Send Reset Token"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Reset Token
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type="text"
                  required
                  placeholder="Paste your reset token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    fontSize: "0.9rem",
                  }}
                />
                <ShieldCheck size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                New Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type="password"
                  required
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    fontSize: "0.95rem",
                  }}
                />
                <Lock size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                Confirm New Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type="password"
                  required
                  placeholder="Re-type new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.75rem 0.75rem 0.75rem 2.5rem",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    fontSize: "0.95rem",
                  }}
                />
                <Lock size={18} color="#9ca3af" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.85rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.95rem",
                cursor: "pointer",
              }}
            >
              {loading ? "Updating Password..." : "Update Password & Log In"}
            </button>

            <button
              type="button"
              onClick={() => setStep(1)}
              style={{
                background: "none",
                border: "none",
                color: "#6b7280",
                fontSize: "0.85rem",
                cursor: "pointer",
                textAlign: "center",
              }}
            >
              Didn't receive token? Request again
            </button>
          </form>
        )}

        <div style={{ textAlign: "center", marginTop: "1.75rem", borderTop: "1px solid #f3f4f6", paddingTop: "1rem" }}>
          <p style={{ fontSize: "0.85rem", color: "#6b7280" }}>
            Remember your password?{" "}
            <Link to="/login" style={{ color: "#1e7040", fontWeight: 700, textDecoration: "none" }}>
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

