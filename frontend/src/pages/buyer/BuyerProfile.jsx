import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  DollarSign,
  Heart,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Search,
  ShoppingBag,
  User,
} from "lucide-react";
import axiosClient from "../../api/axiosClient";
import { formatBDPhone } from "../../utils/formatPhone";

const cardStyle = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 16,
  padding: "1.25rem 1.5rem",
  boxShadow: "0 4px 15px rgba(0,0,0,0.025)",
};

function Detail({ icon: Icon, label, value, emptyText = "Not added yet" }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "14px 0", borderBottom: "1px solid #eef2ef" }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, display: "grid", placeItems: "center", color: "#28714d", background: "#edf7f0", flexShrink: 0 }}>
        <Icon size={17} aria-hidden="true" />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#6b7280", marginBottom: 4 }}>{label}</div>
        <div style={{ fontSize: "0.93rem", color: value ? "#1f2937" : "#9ca3af", overflowWrap: "anywhere" }}>{value || emptyText}</div>
      </div>
    </div>
  );
}

export default function BuyerProfile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchBuyerProfile = async () => {
      try {
        const response = await axiosClient.get("/users/buyer-profile");
        if (response.data.success && response.data.profile) {
          setProfile(response.data.profile);
          setPreferences(response.data.preferences || {});
        } else {
          setError("Your buyer profile could not be found.");
        }
      } catch {
        setError("Could not load your saved profile.");
      } finally {
        setLoading(false);
      }
    };
    fetchBuyerProfile();
  }, []);

  if (loading) {
    return <div style={{ textAlign: "center", padding: "4rem", color: "#6b7280" }}>Loading your profile...</div>;
  }

  if (error || !profile) {
    return (
      <div style={{ maxWidth: 800, margin: "2rem auto", padding: "0 1.5rem" }}>
        <div role="alert" style={{ background: "#fef2f2", color: "#b91c1c", padding: "1rem", borderRadius: 10 }}>
          {error || "Could not load your saved profile."}
        </div>
        <button type="button" onClick={() => navigate("/settings")} style={secondaryButtonStyle}>
          <ArrowLeft size={16} /> Open Account Settings
        </button>
      </div>
    );
  }

  const displayName = profile.full_name || "Buyer";
  const phone = formatBDPhone(profile.phone) || profile.phone;
  let categories = preferences?.preferred_categories || [];
  if (typeof categories === "string") {
    try {
      categories = JSON.parse(categories);
    } catch {
      categories = [];
    }
  }
  const formattedCategories = Array.isArray(categories)
    ? categories.map((category) => String(category).charAt(0).toUpperCase() + String(category).slice(1).toLowerCase())
    : [];

  return (
    <div style={{ maxWidth: 900, margin: "2.5rem auto", padding: "0 1.5rem 3rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ color: "#173b2c", fontSize: "1.8rem", fontWeight: 800, margin: 0 }}>My Buyer Profile</h1>
          <p style={{ color: "#6b7280", margin: "6px 0 0", fontSize: "0.92rem" }}>
            Your saved contact details and shopping preferences.
          </p>
        </div>
        <button type="button" onClick={() => navigate("/settings")} style={primaryButtonStyle}>
          <Pencil size={16} /> Edit in Account Settings
        </button>
      </div>

      <section style={{ background: "linear-gradient(135deg, #f0f8f0, #ffffff)", border: "1px solid #e2ede5", borderRadius: 18, padding: "1.5rem", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div style={{ width: 100, height: 100, borderRadius: "50%", overflow: "hidden", background: "#e8f1e9", border: "3px solid #fff", boxShadow: "0 2px 10px rgba(0,0,0,0.12)", display: "grid", placeItems: "center", flex: "0 0 100px" }}>
          {profile.profile_image ? (
            <img src={profile.profile_image} alt={`${displayName}'s profile`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <User size={42} color="#28714d" aria-hidden="true" />
          )}
        </div>
        <div style={{ flex: "1 1 260px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#28714d", background: "#e2f2e6", borderRadius: 999, padding: "5px 10px", fontSize: "0.75rem", fontWeight: 800, marginBottom: 9 }}>
            <ShoppingBag size={14} /> Buyer
          </div>
          <h2 style={{ fontSize: "1.45rem", color: "#1f2937", fontWeight: 800, margin: "0 0 6px" }}>{displayName}</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#5b6872", fontSize: "0.9rem" }}>
            <MapPin size={15} /> {profile.general_area || "Neighbourhood not set"}
          </div>
        </div>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1.25rem" }}>
        <section style={cardStyle}>
          <h2 style={sectionHeadingStyle}><User size={18} color="#28714d" /> Contact Information</h2>
          <Detail icon={Mail} label="Email address" value={profile.email} />
          <Detail icon={Phone} label="Phone number" value={phone} />
          <Detail icon={MapPin} label="Neighbourhood" value={profile.general_area} />
        </section>

        <section style={cardStyle}>
          <h2 style={sectionHeadingStyle}><Heart size={18} color="#28714d" /> Shopping Preferences</h2>
          <div style={{ padding: "14px 0", borderBottom: "1px solid #eef2ef" }}>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#6b7280", marginBottom: 9 }}>Preferred produce categories</div>
            {formattedCategories.length ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                {formattedCategories.map((category) => (
                  <span key={category} style={{ background: "#edf7f0", color: "#28714d", borderRadius: 999, padding: "5px 10px", fontWeight: 700, fontSize: "0.8rem" }}>
                    {category}
                  </span>
                ))}
              </div>
            ) : (
              <span style={{ color: "#9ca3af", fontSize: "0.93rem" }}>No preferred categories selected</span>
            )}
          </div>
          <Detail icon={DollarSign} label="Preferred price range" value={`BDT ${Number(preferences?.min_price ?? 0).toLocaleString()} – ${Number(preferences?.max_price ?? 500).toLocaleString()}`} />
          <Detail icon={Search} label="Discovery radius" value={`${Number(preferences?.search_radius_km ?? 3).toLocaleString()} km`} />
        </section>
      </div>
    </div>
  );
}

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
  background: "#1e7040",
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
  color: "#1e7040",
  border: "1px solid #1e7040",
  padding: "0.7rem 1rem",
  borderRadius: 9,
  fontWeight: 700,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  marginTop: "1rem",
};
