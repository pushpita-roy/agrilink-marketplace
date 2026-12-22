import { useEffect, useMemo, useState } from "react";
import { Save, Settings } from "lucide-react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";

const inputStyle = {
  width: "100%",
  maxWidth: 220,
  padding: "9px 10px",
  border: "1px solid #d1d5db",
  borderRadius: 7,
  fontSize: "0.95rem",
};

export default function AdminPlatformSettings() {
  const [settings, setSettings] = useState([]);
  const [originalValues, setOriginalValues] = useState({});
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    axiosClient.get("/platform-settings")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load platform settings.");
        const rows = response.data.data || [];
        const nextValues = Object.fromEntries(rows.map((item) => [item.setting_key, String(item.setting_value)]));
        if (active) {
          setSettings(rows);
          setValues(nextValues);
          setOriginalValues(nextValues);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || "Could not load platform settings.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const changedSettings = useMemo(() => Object.fromEntries(
    Object.entries(values).filter(([key, value]) => value !== originalValues[key]),
  ), [originalValues, values]);

  const handleSave = async (event) => {
    event.preventDefault();
    if (Object.keys(changedSettings).length === 0) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await axiosClient.put("/platform-settings", { settings: changedSettings });
      if (!response.data.success) throw new Error(response.data.message || "Could not save platform settings.");
      setOriginalValues(values);
      setSuccess("Platform settings saved.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not save platform settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPageWrapper title="Platform Settings" icon={<Settings size={22} color="#16a34a" />} loading={loading} error={error && settings.length === 0 ? error : ""}>
      <form className="admin-platform-settings-form" onSubmit={handleSave} style={{ display: "grid", gap: 14 }}>
        <p style={{ color: "#4b5563", margin: "0 0 4px" }}>
          These values control marketplace rules. Changes are saved together and recorded in the activity log.
        </p>
        {error && <p role="alert" style={{ margin: 0, color: "#991b1b", background: "#fef2f2", borderRadius: 8, padding: 12 }}>{error}</p>}
        {success && <p role="status" style={{ margin: 0, color: "#166534", background: "#f0fdf4", borderRadius: 8, padding: 12 }}>{success}</p>}
        <div style={{ display: "grid", gap: 12 }}>
          {settings.map((setting) => (
            <label key={setting.setting_key} className="admin-platform-setting-row" style={{ display: "grid", gridTemplateColumns: "minmax(220px, 1fr) minmax(150px, 220px)", alignItems: "center", gap: 16, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 16 }}>
              <span>
                <strong style={{ display: "block", color: "#111827", marginBottom: 4 }}>{setting.label}</strong>
                <span style={{ color: "#6b7280", fontSize: "0.86rem" }}>{setting.description}</span>
              </span>
              <input
                type="number"
                required
                min={setting.min}
                max={setting.max}
                step={setting.step}
                value={values[setting.setting_key] ?? ""}
                onChange={(event) => setValues((current) => ({ ...current, [setting.setting_key]: event.target.value }))}
                aria-label={setting.label}
                style={inputStyle}
              />
            </label>
          ))}
        </div>
        {settings.length === 0 && !loading && <p>No platform settings are configured.</p>}
        <button type="submit" disabled={saving || Object.keys(changedSettings).length === 0} style={{ justifySelf: "start", display: "inline-flex", alignItems: "center", gap: 8, border: 0, borderRadius: 8, padding: "10px 16px", background: saving ? "#9ca3af" : "#166534", color: "#fff", fontWeight: 700, cursor: saving ? "default" : "pointer" }}>
          <Save size={16} /> {saving ? "Saving…" : "Save settings"}
        </button>
      </form>
    </AdminPageWrapper>
  );
}
