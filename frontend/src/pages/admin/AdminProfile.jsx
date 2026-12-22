import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, CalendarDays, Mail, Pencil, ShieldCheck, User } from "lucide-react";
import axiosClient from "../../api/axiosClient";

export default function AdminProfile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await axiosClient.get("/users/admin-profile");
        if (response.data.success && response.data.profile) {
          setProfile(response.data.profile);
        } else {
          setError("Your admin account could not be found.");
        }
      } catch {
        setError("Could not load your account profile.");
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  if (loading) {
    return <div style={{ textAlign: "center", padding: "4rem", color: "#6b7280" }}>Loading your account...</div>;
  }

  if (error || !profile) {
    return (
      <div style={{ maxWidth: 800, margin: "2rem auto", padding: "0 1.5rem" }}>
        <div role="alert" style={{ background: "#fef2f2", color: "#b91c1c", padding: "1rem", borderRadius: 10 }}>
          {error || "Could not load your account profile."}
        </div>
      </div>
    );
  }

  const displayName = profile.full_name || "Administrator";
  const joined = profile.created_at ? new Date(profile.created_at).toLocaleDateString() : "Not available";

  return (
    <div style={{ maxWidth: 900, margin: "2.5rem auto", padding: "0 1.5rem 3rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ color: "#1f2937", fontSize: "1.8rem", fontWeight: 800, margin: 0 }}>My Admin Profile</h1>
          <p style={{ color: "#6b7280", margin: "6px 0 0", fontSize: "0.92rem" }}>
            Your account identity and access status. Platform controls are in Platform Settings.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => navigate("/settings")} style={primaryButtonStyle}>
            <Pencil size={16} /> Edit Account
          </button>
          <button type="button" onClick={() => navigate("/admin/settings")} style={secondaryButtonStyle}>
            <ArrowUpRight size={16} /> Platform Settings
          </button>
        </div>
      </div>

      <section style={{ background: "linear-gradient(135deg, #fff8e7, #ffffff)", border: "1px solid #f0e1bd", borderRadius: 18, padding: "1.5rem", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div style={{ width: 100, height: 100, borderRadius: "50%", overflow: "hidden", background: "#fef3c7", border: "3px solid #fff", boxShadow: "0 2px 10px rgba(0,0,0,0.12)", display: "grid", placeItems: "center", flex: "0 0 100px" }}>
          {profile.profile_image ? (
            <img src={profile.profile_image} alt={`${displayName}'s profile`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <User size={42} color="#a56617" aria-hidden="true" />
          )}
        </div>
        <div style={{ flex: "1 1 260px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#92400e", background: "#fef3c7", borderRadius: 999, padding: "5px 10px", fontSize: "0.75rem", fontWeight: 800, marginBottom: 9 }}>
            <ShieldCheck size={14} /> Platform Administrator
          </span>
          <h2 style={{ fontSize: "1.45rem", color: "#1f2937", fontWeight: 800, margin: "0 0 6px" }}>{displayName}</h2>
          <span style={{ color: profile.account_status === "active" ? "#166534" : "#b91c1c", background: profile.account_status === "active" ? "#dcfce7" : "#fee2e2", borderRadius: 999, padding: "4px 9px", fontSize: "0.75rem", fontWeight: 700, textTransform: "capitalize" }}>
            {profile.account_status || "unknown"}
          </span>
        </div>
      </section>

      <section style={cardStyle}>
        <h2 style={sectionHeadingStyle}><ShieldCheck size={18} color="#a56617" /> Account Information</h2>
        <ProfileDetail icon={Mail} label="Email address" value={profile.email} />
        <ProfileDetail icon={CalendarDays} label="Account created" value={joined} />
        <ProfileDetail icon={User} label="Username" value={profile.username} />
      </section>
    </div>
  );
}

function ProfileDetail({ icon: Icon, label, value }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "14px 0", borderBottom: "1px solid #f3f4f6" }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, display: "grid", placeItems: "center", color: "#a56617", background: "#fff8e7", flexShrink: 0 }}>
        <Icon size={17} aria-hidden="true" />
      </div>
      <div>
        <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#6b7280", marginBottom: 4 }}>{label}</div>
        <div style={{ fontSize: "0.93rem", color: value ? "#1f2937" : "#9ca3af" }}>{value || "Not available"}</div>
      </div>
    </div>
  );
}

const cardStyle = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 16,
  padding: "1.25rem 1.5rem",
  boxShadow: "0 4px 15px rgba(0,0,0,0.025)",
};

const sectionHeadingStyle = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontSize: "1.05rem",
  color: "#1f2937",
  fontWeight: 800,
  margin: "0 0 2px",
};

const primaryButtonStyle = {
  background: "#92400e",
  color: "#fff",
  border: "none",
  padding: "0.7rem 1rem",
  borderRadius: 9,
  fontWeight: 700,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

const secondaryButtonStyle = {
  background: "#fff",
  color: "#92400e",
  border: "1px solid #92400e",
  padding: "0.7rem 1rem",
  borderRadius: 9,
  fontWeight: 700,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};
