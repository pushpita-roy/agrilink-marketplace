import { useEffect, useState } from "react";
import { Calendar, Plus, RefreshCw, X } from "lucide-react";
import axiosClient from "../../api/axiosClient";

const cardStyle = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 18 };
const inputStyle = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 7, padding: "9px 10px", font: "inherit" };

export default function GardenerPickupSlots() {
  const [slots, setSlots] = useState([]);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [capacity, setCapacity] = useState("1");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [closingId, setClosingId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadSlots = async () => {
    const response = await axiosClient.get("/pickup-slots/mine");
    if (!response.data.success) throw new Error(response.data.message || "Could not load pickup slots.");
    setSlots(response.data.data || []);
  };

  useEffect(() => {
    let active = true;
    axiosClient.get("/pickup-slots/mine")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load pickup slots.");
        if (active) setSlots(response.data.data || []);
      })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.message || requestError.message || "Could not load pickup slots."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleCreateSlot = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await axiosClient.post("/pickup-slots", {
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        capacity: Number(capacity),
      });
      if (!response.data.success) throw new Error(response.data.message || "Could not create pickup slot.");
      setSuccess("Pickup slot created.");
      await loadSlots();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not create pickup slot.");
    } finally {
      setSaving(false);
    }
  };

  const closeSlot = async (slot) => {
    setClosingId(slot.pickup_slot_id);
    setError("");
    setSuccess("");
    try {
      await axiosClient.post(`/pickup-slots/${slot.pickup_slot_id}/close`);
      setSuccess("Pickup slot closed.");
      await loadSlots();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not close pickup slot.");
    } finally {
      setClosingId(null);
    }
  };

  const refreshSlots = async () => {
    setLoading(true);
    setError("");
    try { await loadSlots(); }
    catch (requestError) { setError(requestError.response?.data?.message || requestError.message || "Could not load pickup slots."); }
    finally { setLoading(false); }
  };

  return (
    <main style={{ maxWidth: 900, margin: "2rem auto", padding: "0 1.25rem", color: "#1f2937" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <Calendar size={22} color="#16803c" />
        <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 800 }}>Pickup Availability</h1>
      </div>
      <p style={{ color: "#64748b", margin: "0 0 20px" }}>Create one-time pickup windows. Buyers can reserve an open slot for their order.</p>
      {error && <p role="alert" style={{ padding: 11, borderRadius: 8, background: "#fef2f2", color: "#991b1b" }}>{error}</p>}
      {success && <p role="status" style={{ padding: 11, borderRadius: 8, background: "#f0fdf4", color: "#166534" }}>{success}</p>}

      <form onSubmit={handleCreateSlot} style={{ ...cardStyle, display: "grid", gap: 14, marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Create a pickup slot</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 6, fontSize: "0.86rem", fontWeight: 700 }}>Starts at<input type="datetime-local" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} style={inputStyle} /></label>
          <label style={{ display: "grid", gap: 6, fontSize: "0.86rem", fontWeight: 700 }}>Ends at<input type="datetime-local" required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} style={inputStyle} /></label>
          <label style={{ display: "grid", gap: 6, fontSize: "0.86rem", fontWeight: 700 }}>Bookings allowed<input type="number" min="1" max="100" step="1" required value={capacity} onChange={(event) => setCapacity(event.target.value)} style={inputStyle} /></label>
        </div>
        <button type="submit" disabled={saving} style={{ justifySelf: "start", display: "inline-flex", alignItems: "center", gap: 7, border: 0, borderRadius: 8, padding: "9px 13px", background: saving ? "#94a3b8" : "#166534", color: "#fff", fontWeight: 700, cursor: saving ? "wait" : "pointer" }}><Plus size={16} /> {saving ? "Creating…" : "Create slot"}</button>
      </form>

      <section style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Your pickup slots</h2>
          <button type="button" aria-label="Refresh pickup slots" onClick={refreshSlots} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: 7, background: "#fff", cursor: "pointer" }}><RefreshCw size={15} /> Refresh</button>
        </div>
        {loading ? <p style={{ color: "#64748b" }}>Loading pickup slots…</p> : slots.length === 0 ? (
          <p style={{ color: "#64748b", margin: 0 }}>No pickup slots yet. Add a future time window for buyers to book.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {slots.map((slot) => (
              <div key={slot.pickup_slot_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, padding: 12, border: "1px solid #e5e7eb", borderRadius: 9 }}>
                <div>
                  <strong>{new Date(slot.starts_at).toLocaleString()} – {new Date(slot.ends_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</strong>
                  <div style={{ color: "#64748b", fontSize: "0.84rem", marginTop: 3 }}>{slot.reserved_count}/{slot.capacity} reserved · {slot.status}</div>
                </div>
                {slot.status === "open" && Number(slot.reserved_count) === 0 && <button type="button" onClick={() => closeSlot(slot)} disabled={closingId === slot.pickup_slot_id} aria-label={`Close pickup slot ${slot.pickup_slot_id}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #fecaca", borderRadius: 7, padding: "7px 10px", background: "#fff", color: "#b91c1c", fontWeight: 700, cursor: "pointer" }}><X size={15} /> {closingId === slot.pickup_slot_id ? "Closing…" : "Close slot"}</button>}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
