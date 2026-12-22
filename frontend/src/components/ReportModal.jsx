import { useState } from "react";
import { Flag, X } from "lucide-react";
import axiosClient from "../api/axiosClient";

const reasonOptions = [
  ["misleading_or_inaccurate", "Misleading or inaccurate"],
  ["unsafe_or_prohibited", "Unsafe or prohibited item"],
  ["inappropriate_content", "Inappropriate content"],
  ["other", "Other concern"],
];

export default function ReportModal({ target, targetLabel, onClose }) {
  const [reason, setReason] = useState(reasonOptions[0][0]);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await axiosClient.post("/reports", { ...target, reason, description: description.trim() || undefined });
      if (!response.data.success) throw new Error(response.data.message || "Could not submit report.");
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }} style={{ position: "fixed", inset: 0, zIndex: 1200, display: "grid", placeItems: "center", padding: 16, background: "rgba(15, 23, 42, 0.55)" }}>
      <section role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" style={{ width: "min(100%, 480px)", background: "#fff", borderRadius: 14, padding: 22, boxShadow: "0 20px 60px rgba(0,0,0,.25)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
          <div>
            <h2 id="report-dialog-title" style={{ margin: 0, fontSize: "1.2rem", color: "#111827", display: "flex", alignItems: "center", gap: 8 }}><Flag size={19} color="#b45309" /> Report {targetLabel}</h2>
            <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: "0.88rem" }}>Reports are reviewed by AgriLink administrators.</p>
          </div>
          <button type="button" aria-label="Close report form" onClick={onClose} disabled={submitting} style={{ display: "grid", placeItems: "center", padding: 6, border: 0, borderRadius: 7, background: "#f3f4f6", color: "#475569", cursor: "pointer" }}><X size={18} /></button>
        </div>

        {submitted ? (
          <div role="status" style={{ padding: 14, borderRadius: 9, background: "#f0fdf4", color: "#166534" }}>
            <strong>Report submitted.</strong>
            <p style={{ margin: "5px 0 0", fontSize: "0.9rem" }}>Thank you for helping keep the marketplace safe.</p>
            <button type="button" onClick={onClose} style={{ marginTop: 14, padding: "9px 14px", border: 0, borderRadius: 7, background: "#166534", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Close</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 13 }}>
            {error && <div role="alert" style={{ padding: 10, borderRadius: 8, background: "#fef2f2", color: "#991b1b", fontSize: "0.9rem" }}>{error}</div>}
            <label style={{ display: "grid", gap: 6, fontSize: "0.9rem", fontWeight: 700, color: "#374151" }}>
              Reason
              <select value={reason} onChange={(event) => setReason(event.target.value)} required style={{ width: "100%", boxSizing: "border-box", padding: 10, border: "1px solid #cbd5e1", borderRadius: 7, background: "#fff", font: "inherit", fontWeight: 400 }}>
                {reasonOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: "0.9rem", fontWeight: 700, color: "#374151" }}>
              Details (optional)
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} rows={4} placeholder="Add details that will help us review this report." style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: 10, border: "1px solid #cbd5e1", borderRadius: 7, font: "inherit", fontWeight: 400 }} />
              <span style={{ textAlign: "right", fontSize: "0.75rem", color: "#64748b", fontWeight: 400 }}>{description.length}/5000</span>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, flexWrap: "wrap" }}>
              <button type="button" onClick={onClose} disabled={submitting} style={{ padding: "9px 14px", border: "1px solid #cbd5e1", borderRadius: 7, background: "#fff", color: "#374151", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
              <button type="submit" disabled={submitting} style={{ padding: "9px 14px", border: 0, borderRadius: 7, background: submitting ? "#94a3b8" : "#b45309", color: "#fff", fontWeight: 700, cursor: submitting ? "wait" : "pointer" }}>{submitting ? "Submitting…" : "Submit report"}</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
