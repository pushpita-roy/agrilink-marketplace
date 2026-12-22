import { useState, useContext, useEffect, useRef } from "react";
import { AuthContext } from "../../context/AuthContext";
import axiosClient from "../../api/axiosClient";
import { formatBDPhone, isValidBDPhone } from "../../utils/formatPhone";
import {
  Settings as SettingsIcon, Bell, Lock, User, LogOut,
  Save, CheckCircle, Camera, Upload,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DHAKA_AREAS } from "../../constants/locations";

// ── Shared input style ────────────────────────────────────────────────────────
const inputStyle = {
  width: "100%",
  padding: "0.65rem",
  borderRadius: "8px",
  border: "1px solid #d1d5db",
  fontSize: "0.9rem",
  boxSizing: "border-box",
};

function normalizeCategories(categories, fallback = []) {
  let parsed = categories;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = fallback;
    }
  }
  if (!Array.isArray(parsed)) return fallback;
  return parsed.map((category) => String(category).charAt(0).toUpperCase() + String(category).slice(1).toLowerCase());
}

export default function Settings() {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const avatarInputRef = useRef(null);

  // ── State ──────────────────────────────────────────────────────────────────
  const [profileData, setProfileData] = useState({
    full_name: user?.fullName || "",
    email: user?.email || "",
    phone: "",
    general_area: "Mirpur-2",
    latitude: 23.8067,
    longitude: 90.3638,
    pickup_information: "",
    gardening_bio: "",
    location_visibility: "area_only",
    preferred_categories: ["Vegetables", "Herbs"],
    min_price: 0,
    max_price: 400,
    search_radius_km: 3,
  });

  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarPreview, setAvatarPreview] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState("");

  const [passwords, setPasswords] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });

  const [notifications, setNotifications] = useState({
    orderUpdates: true,
    harvestAlerts: true,
    marketingEmails: false,
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // ── Load existing profile ──────────────────────────────────────────────────
  useEffect(() => {
    const fetchCurrentProfile = async () => {
      try {
        if (user?.role === "gardener") {
          const res = await axiosClient.get("/users/gardener-profile");
          if (res.data.success && res.data.profile) {
            const p = res.data.profile;
            setProfileData({
              full_name: p.full_name || "",
              email: p.email || "",
              phone: formatBDPhone(p.phone),
              general_area: p.general_area || "Mirpur-2",
              latitude: p.latitude ?? null,
              longitude: p.longitude ?? null,
              pickup_information: p.pickup_information || "",
              gardening_bio: p.gardening_bio || "",
              location_visibility: p.location_visibility || "area_only",
            });
            if (p.profile_image) {
              setAvatarUrl(p.profile_image);
              setAvatarPreview(p.profile_image);
            }
          }
        } else if (user?.role === "buyer") {
          const res = await axiosClient.get("/users/buyer-profile");
          if (res.data.success && res.data.profile) {
            const p = res.data.profile;
            const preferences = res.data.preferences || {};
            setProfileData({
              full_name: p.full_name || "",
              email: p.email || "",
              phone: formatBDPhone(p.phone),
              general_area: p.general_area || "Mirpur-2",
              latitude: null,
              longitude: null,
              pickup_information: "",
              gardening_bio: "",
              location_visibility: "area_only",
              preferred_categories: normalizeCategories(preferences.preferred_categories, ["Vegetables", "Herbs"]),
              min_price: preferences.min_price ?? 0,
              max_price: preferences.max_price ?? 500,
              search_radius_km: preferences.search_radius_km ?? 3,
            });
            if (p.profile_image) {
              setAvatarUrl(p.profile_image);
              setAvatarPreview(p.profile_image);
            }
          }
        } else if (user?.role === "admin") {
          const res = await axiosClient.get("/users/admin-profile");
          if (res.data.success && res.data.profile) {
            const p = res.data.profile;
            setProfileData((prev) => ({
              ...prev,
              full_name: p.full_name || "",
              email: p.email || "",
              phone: "",
              general_area: "",
            }));
            if (p.profile_image) {
              setAvatarUrl(p.profile_image);
              setAvatarPreview(p.profile_image);
            }
          }
        }
      } catch (err) {
        console.error("Fetch profile in settings error:", err);
      }
    };
    fetchCurrentProfile();
  }, [user]);

  // ── Phone formatting on change ─────────────────────────────────────────────
  const handlePhoneChange = (e) => {
    const raw = e.target.value;
    // Keep raw while typing; format on blur
    setProfileData((prev) => ({ ...prev, phone: raw }));
  };

  const handlePhoneBlur = () => {
    setProfileData((prev) => ({
      ...prev,
      phone: formatBDPhone(prev.phone) || prev.phone,
    }));
  };

  const handleAreaChange = (e) => {
    const general_area = e.target.value;
    const area = DHAKA_AREAS.find((item) => item.name === general_area);
    setProfileData((prev) => ({
      ...prev,
      general_area,
      ...(area ? { latitude: area.lat, longitude: area.lng } : {}),
    }));
  };

  const togglePreferredCategory = (category) => {
    setProfileData((prev) => ({
      ...prev,
      preferred_categories: prev.preferred_categories.includes(category)
        ? prev.preferred_categories.filter((item) => item !== category)
        : [...prev.preferred_categories, category],
    }));
  };

  // ── Avatar upload ──────────────────────────────────────────────────────────
  const handleAvatarChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setAvatarError("");

    const validTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
    if (!validTypes.includes(file.type)) {
      setAvatarError("Please select a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setAvatarError("Profile photo must be under 3 MB.");
      return;
    }

    // Show instant local preview
    setAvatarPreview(URL.createObjectURL(file));
    setUploadingAvatar(true);

    try {
      const form = new FormData();
      form.append("avatar", file);
      const res = await axiosClient.post("/upload/avatar", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (res.data.success) {
        setAvatarUrl(res.data.imageUrl);
        setAvatarPreview(res.data.imageUrl);
      } else {
        setAvatarError("Upload failed. Please try again.");
      }
    } catch (err) {
      setAvatarError(err.response?.data?.message || "Upload failed.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  // ── Save profile ───────────────────────────────────────────────────────────
  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError("");
    setProfileSuccess(false);

    if (profileData.phone && profileData.phone.trim()) {
      if (!isValidBDPhone(profileData.phone)) {
        setProfileError("Contact Number must be in the format +880 1[3-9]XXXXXXXX (e.g. +880 1712345678).");
        setSavingProfile(false);
        return;
      }
    }

    try {
      const payload = user?.role === "gardener"
        ? { ...profileData, profile_image: avatarUrl }
        : user?.role === "buyer"
          ? {
            full_name: profileData.full_name,
            phone: profileData.phone,
            general_area: profileData.general_area,
            profile_image: avatarUrl,
            preferred_categories: profileData.preferred_categories.map((category) => category.toLowerCase()),
            min_price: profileData.min_price,
            max_price: profileData.max_price,
            search_radius_km: profileData.search_radius_km,
          }
          : { full_name: profileData.full_name, profile_image: avatarUrl };
      if (user?.role === "gardener") {
        await axiosClient.put("/users/gardener-profile", payload);
      } else if (user?.role === "buyer") {
        await axiosClient.put("/users/buyer-profile", payload);
      } else {
        await axiosClient.put("/users/admin-profile", payload);
      }
      setProfileSuccess(true);
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err) {
      setProfileError(err.response?.data?.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  // ── Password change ────────────────────────────────────────────────────────
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess(false);

    if (passwords.new_password !== passwords.confirm_password) {
      setPasswordError("New passwords do not match.");
      return;
    }

    const np = passwords.new_password;
    if (np.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (!/[A-Z]/.test(np)) {
      setPasswordError("New password must contain at least 1 uppercase letter.");
      return;
    }
    if (!/[a-z]/.test(np)) {
      setPasswordError("New password must contain at least 1 lowercase letter.");
      return;
    }
    if (!/[0-9]/.test(np)) {
      setPasswordError("New password must contain at least 1 number.");
      return;
    }
    if (!/[#@!$%^&*()_+=\-[\]{};':"\\|,.<>/?~`]/.test(np)) {
      setPasswordError("New password must contain at least 1 special character (e.g. #, @).");
      return;
    }

    setChangingPassword(true);
    try {
      const res = await axiosClient.put("/users/change-password", passwords);
      if (res.data.success) {
        setPasswordSuccess(true);
        setPasswords({ current_password: "", new_password: "", confirm_password: "" });
        setTimeout(() => setPasswordSuccess(false), 3000);
      }
    } catch (err) {
      setPasswordError(err.response?.data?.message || "Could not change password.");
    } finally {
      setChangingPassword(false);
    }
  };

  // ── Logout ─────────────────────────────────────────────────────────────────
  const handleLogout = () => {
    if (window.confirm("Are you sure you want to sign out of AgriLink?")) {
      logout();
      alert("You have been logged out successfully.");
      navigate("/login", { state: { logoutMessage: "You have been logged out successfully. See you again soon!" } });
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: "800px", margin: "2.5rem auto", padding: "0 1.5rem" }}>

      {/* Title */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "2rem" }}>
        <div style={{ background: "#eaf6ee", color: "#1e7040", padding: "10px", borderRadius: "12px" }}>
          <SettingsIcon size={26} />
        </div>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#1f2937", margin: 0 }}>
            Account Settings
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.9rem", margin: "2px 0 0" }}>
            {user?.role === "gardener"
              ? "Edit your profile, garden information, and pickup preferences here. My Profile shows the saved details."
              : user?.role === "buyer"
                ? "Edit your contact details and produce discovery preferences here. My Profile shows the saved details."
                : "Manage your admin account and password here. Marketplace rules are managed in Platform Settings."}
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>

        {/* ── Profile Picture Card ── */}
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.75rem" }}>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "1.25rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <Camera size={18} color="#1e7040" /> Profile Picture
          </h3>

          <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", flexWrap: "wrap" }}>
            {/* Avatar preview */}
            <div style={{ position: "relative", flexShrink: 0 }}>
              <div
                style={{
                  width: 90,
                  height: 90,
                  borderRadius: "50%",
                  overflow: "hidden",
                  border: "3px solid #1e7040",
                  background: "#eaf6ee",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Profile"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <User size={36} color="#1e7040" />
                )}
              </div>
              {/* Camera overlay */}
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                style={{
                  position: "absolute",
                  bottom: 0,
                  right: 0,
                  background: "#1e7040",
                  border: "2px solid #fff",
                  borderRadius: "50%",
                  width: 28,
                  height: 28,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#fff",
                }}
                title="Change profile photo"
              >
                <Camera size={13} />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: "none" }}
                onChange={handleAvatarChange}
              />
            </div>

            <div>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                style={{
                  background: "#f0fdf4",
                  color: "#1e7040",
                  border: "1px solid #1e7040",
                  borderRadius: "8px",
                  padding: "0.55rem 1rem",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Upload size={14} />
                {uploadingAvatar ? "Uploading…" : "Upload New Photo"}
              </button>
              <p style={{ color: "#6b7280", fontSize: "0.78rem", marginTop: "6px" }}>
                JPEG, PNG, or WebP • Max 3 MB
              </p>
              {avatarError && (
                <p style={{ color: "#dc2626", fontSize: "0.78rem", margin: "4px 0 0" }}>{avatarError}</p>
              )}
              {uploadingAvatar && (
                <p style={{ color: "#1e7040", fontSize: "0.78rem", margin: "4px 0 0" }}>⏳ Saving photo…</p>
              )}
              {avatarUrl && !uploadingAvatar && (
                <p style={{ color: "#16a34a", fontSize: "0.78rem", margin: "4px 0 0" }}>✓ Photo saved!</p>
              )}
            </div>
          </div>
        </div>

        {/* ── Account Profile Settings ── */}
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.75rem" }}>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <User size={18} color="#1e7040" /> Account Profile Settings
          </h3>

          {profileSuccess && (
            <div style={{ background: "#f0fdf4", color: "#166534", padding: "0.75rem", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "6px" }}>
              <CheckCircle size={16} /> Profile details saved successfully!
            </div>
          )}
          {profileError && (
            <div style={{ background: "#fef2f2", color: "#dc2626", padding: "0.75rem", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.85rem" }}>
              {profileError}
            </div>
          )}

          <form onSubmit={handleProfileSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: ["gardener", "buyer"].includes(user?.role) ? "1fr 1fr" : "1fr", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileData.full_name}
                  onChange={(e) => setProfileData({ ...profileData, full_name: e.target.value })}
                  style={inputStyle}
                />
              </div>

              {["gardener", "buyer"].includes(user?.role) && (
                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    placeholder="+880 1712345678"
                    value={profileData.phone}
                    onChange={handlePhoneChange}
                    onBlur={handlePhoneBlur}
                    style={inputStyle}
                  />
                  <p style={{ color: "#6b7280", fontSize: "0.72rem", margin: "3px 0 0" }}>
                    Format: <strong>+880 1[3-9]XXXXXXXX</strong> (e.g. +880 1712345678)
                  </p>
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={profileData.email}
                style={{ ...inputStyle, background: "#f9fafb", color: "#6b7280", border: "1px solid #e5e7eb" }}
              />
            </div>

            {["gardener", "buyer"].includes(user?.role) && (
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Neighbourhood / Area
                </label>
                <select
                  value={profileData.general_area}
                  onChange={handleAreaChange}
                  style={{ ...inputStyle, background: "#fff" }}
                >
                  {!DHAKA_AREAS.some((a) => a.name === profileData.general_area) && profileData.general_area && (
                    <option value={profileData.general_area}>{profileData.general_area}</option>
                  )}
                  {DHAKA_AREAS.map((a) => (
                    <option key={a.name} value={a.name}>{a.name}</option>
                  ))}
                </select>
              </div>
            )}

            {user?.role === "buyer" && (
              <>
                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "8px" }}>
                    Preferred Produce Categories
                  </label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {["Vegetables", "Fruits", "Herbs", "Microgreens", "Others"].map((category) => {
                      const selected = profileData.preferred_categories.includes(category);
                      return (
                        <button
                          type="button"
                          key={category}
                          aria-pressed={selected}
                          onClick={() => togglePreferredCategory(category)}
                          style={{ background: selected ? "#1e7040" : "#f3f4f6", color: selected ? "#fff" : "#374151", border: "none", padding: "0.55rem 1rem", borderRadius: 20, fontWeight: 700, cursor: "pointer" }}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
                  <label style={{ display: "grid", gap: 6, fontSize: "0.85rem", fontWeight: 700 }}>
                    Maximum discovery distance: {profileData.search_radius_km} km
                    <input
                      type="range"
                      min="1"
                      max="10"
                      step="0.5"
                      value={profileData.search_radius_km}
                      onChange={(e) => setProfileData({ ...profileData, search_radius_km: Number(e.target.value) })}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 6, fontSize: "0.85rem", fontWeight: 700 }}>
                    Minimum price (BDT)
                    <input type="number" min="0" value={profileData.min_price} onChange={(e) => setProfileData({ ...profileData, min_price: Number(e.target.value) })} style={inputStyle} />
                  </label>
                  <label style={{ display: "grid", gap: 6, fontSize: "0.85rem", fontWeight: 700 }}>
                    Maximum price (BDT)
                    <input type="number" min="0" value={profileData.max_price} onChange={(e) => setProfileData({ ...profileData, max_price: Number(e.target.value) })} style={inputStyle} />
                  </label>
                </div>
              </>
            )}

            {user?.role === "gardener" && (
              <>
                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    About Your Garden
                  </label>
                  <textarea
                    rows={4}
                    maxLength={5000}
                    placeholder="Describe your rooftop garden and growing practices..."
                    value={profileData.gardening_bio}
                    onChange={(e) => setProfileData({ ...profileData, gardening_bio: e.target.value })}
                    style={{ ...inputStyle, resize: "vertical" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    Pickup Instructions and Preferred Times
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="Share pickup instructions and preferred times for accepted orders."
                    value={profileData.pickup_information}
                    onChange={(e) => setProfileData({ ...profileData, pickup_information: e.target.value })}
                    style={{ ...inputStyle, resize: "vertical" }}
                  />
                  <p style={{ color: "#6b7280", fontSize: "0.72rem", margin: "3px 0 0" }}>
                    Pickup instructions are shared with buyers after an order is accepted.
                  </p>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    Location Privacy Mode
                  </label>
                  <select
                    value={profileData.location_visibility}
                    onChange={(e) => setProfileData({ ...profileData, location_visibility: e.target.value })}
                    style={{ ...inputStyle, background: "#fff" }}
                  >
                    <option value="area_only">Area Only (Show neighbourhood name, hide exact location)</option>
                    <option value="approximate">Approximate Pin (Show ~500m vicinity)</option>
                    <option value="hidden">Hidden (Share pickup info after order acceptance)</option>
                  </select>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              style={{
                alignSelf: "flex-start",
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.65rem 1.4rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Save size={16} /> {savingProfile ? "Saving…" : "Save Profile Details"}
            </button>
          </form>
        </div>

        {/* ── Password Change ── */}
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.75rem" }}>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <Lock size={18} color="#1e7040" /> Change Security Password
          </h3>

          {passwordSuccess && (
            <div style={{ background: "#f0fdf4", color: "#166534", padding: "0.75rem", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "6px" }}>
              <CheckCircle size={16} /> Password updated successfully!
            </div>
          )}
          {passwordError && (
            <div style={{ background: "#fef2f2", color: "#dc2626", padding: "0.75rem", borderRadius: "8px", marginBottom: "1rem", fontSize: "0.85rem" }}>
              {passwordError}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                Current Password *
              </label>
              <input
                type="password"
                required
                value={passwords.current_password}
                onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })}
                style={inputStyle}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  New Password *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Min 8 chars, 1 upper, 1 lower, 1 number, 1 special (# @)"
                  value={passwords.new_password}
                  onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
                  style={inputStyle}
                />
                <p style={{ color: "#6b7280", fontSize: "0.72rem", margin: "3px 0 0" }}>
                  Must include 8+ chars, 1 uppercase, 1 lowercase, 1 number, and 1 special char (#, @, etc.)
                </p>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Re-type new password"
                  value={passwords.confirm_password}
                  onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })}
                  style={inputStyle}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={changingPassword}
              style={{
                alignSelf: "flex-start",
                background: "#1e7040",
                color: "#fff",
                border: "none",
                padding: "0.65rem 1.4rem",
                borderRadius: "8px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: "pointer",
              }}
            >
              {changingPassword ? "Updating Password…" : "Update Password"}
            </button>
          </form>
        </div>

        {/* ── Notification Preferences ── */}
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.75rem" }}>
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <Bell size={18} color="#1e7040" /> Notification Preferences
          </h3>

          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {[
              { key: "orderUpdates", label: "In-App Order Status Alerts", desc: "Instant alerts when orders are accepted or ready for pickup" },
              { key: "harvestAlerts", label: "Neighbourhood Harvest Announcements", desc: "Notifications when rooftop growers in your 3km radius post fresh crops" },
            ].map(({ key, label, desc }) => (
              <label key={key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{label}</div>
                  <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={notifications[key]}
                  onChange={(e) => setNotifications({ ...notifications, [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </div>

        {/* ── Sign Out ── */}
        <div
          style={{
            background: "#fff",
            borderRadius: "14px",
            border: "1px solid #fee2e2",
            padding: "1.5rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontWeight: 700, color: "#991b1b" }}>Sign Out of AgriLink</div>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>Terminate active session on this device</div>
          </div>
          <button
            onClick={handleLogout}
            style={{
              background: "#fee2e2",
              color: "#dc2626",
              border: "none",
              padding: "0.6rem 1.25rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.85rem",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>

      </div>
    </div>
  );
}
