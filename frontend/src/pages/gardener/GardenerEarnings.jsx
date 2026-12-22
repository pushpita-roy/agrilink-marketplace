import { useCallback, useEffect, useState } from "react";
import { BadgeDollarSign, CreditCard, TrendingUp, Wallet, Receipt } from "lucide-react";
import axiosClient from "../../api/axiosClient";

const panelStyle = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "1.15rem" };
const fieldStyle = { width: "100%", padding: "9px 10px", borderRadius: 7, border: "1px solid #d1d5db", boxSizing: "border-box" };
const money = (value) => `৳${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const localMonthValue = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

function EarningsCard({ label, value, icon: Icon, color = "#16a34a", hint }) {
  return <div style={{ ...panelStyle, display: "flex", alignItems: "center", gap: 13 }}>
    <div style={{ background: `${color}18`, color, padding: 10, borderRadius: 10 }}><Icon size={20} /></div>
    <div><div style={{ fontSize: ".78rem", color: "#6b7280", fontWeight: 650 }}>{label}</div><div style={{ fontSize: "1.32rem", fontWeight: 800, color: "#111827", marginTop: 3 }}>{value}</div>{hint && <small style={{ color: "#6b7280" }}>{hint}</small>}</div>
  </div>;
}

export default function GardenerEarnings() {
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [month, setMonth] = useState(localMonthValue());
  const [settlement, setSettlement] = useState({ amount: "", payment_method: "bkash", transaction_reference: "", notes: "" });

  const loadStatement = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await axiosClient.get("/finance/gardener/statement", { params: { month } });
      setStatement(response.data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load your earnings statement.");
    } finally { setLoading(false); }
  }, [month]);

  useEffect(() => {
    const timeout = window.setTimeout(loadStatement, 0);
    return () => window.clearTimeout(timeout);
  }, [loadStatement]);

  const submitSettlement = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await axiosClient.post("/finance/gardener/settlements", settlement);
      setSettlement({ amount: "", payment_method: settlement.payment_method, transaction_reference: "", notes: "" });
      setNotice(response.data.message || "Settlement submitted for verification.");
      await loadStatement();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not submit the settlement.");
    } finally { setSaving(false); }
  };

  const stats = statement || {};
  const availableCommission = Math.max(0, Number(stats.outstanding_commission || 0) - Number(stats.pending_commission || 0));
  return (
    <div style={{ maxWidth: 1100, margin: "2rem auto", padding: "0 1.25rem", display: "grid", gap: "1rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 2 }}><CreditCard size={23} color="#16a34a" /><div><h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827", margin: 0 }}>Earnings & commission</h1><p style={{ margin: "4px 0 0", color: "#6b7280", fontSize: ".88rem" }}>Sales and fees from completed self-pickup orders.</p></div></div>
      {error && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8, margin: 0 }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#166534", background: "#f0fdf4", padding: 12, borderRadius: 8, margin: 0 }}>{notice}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(205px, 1fr))", gap: 12 }}>
        <EarningsCard label="Total sales" value={loading ? "…" : money(stats.total_sales)} icon={Wallet} color="#2563eb" hint={`${Number(stats.completed_orders || 0)} completed orders`} />
        <EarningsCard label="Platform fees" value={loading ? "…" : money(stats.platform_fees)} icon={BadgeDollarSign} color="#d97706" hint="Based on each order's saved rate" />
        <EarningsCard label="Net earnings" value={loading ? "…" : money(stats.net_earnings)} icon={TrendingUp} color="#15803d" hint="After platform fees" />
        <EarningsCard label="Paid commission" value={loading ? "…" : money(stats.paid_commission)} icon={CreditCard} color="#2563eb" hint="Admin verified settlements" />
        <EarningsCard label="Outstanding commission" value={loading ? "…" : money(stats.outstanding_commission)} icon={Receipt} color="#b45309" hint={stats.pending_commission ? `${money(stats.pending_commission)} awaiting verification` : "Available to settle"} />
      </div>

      <section style={panelStyle}>
        <h2 style={{ margin: "0 0 .9rem", fontSize: "1.08rem" }}>Record a commission settlement</h2>
        <p style={{ margin: "0 0 1rem", color: "#6b7280", fontSize: ".85rem" }}>Submit a bKash, Nagad or cash payment reference. An admin verifies it before it reduces your outstanding balance. Partial payments are accepted.</p>
        <form onSubmit={submitSettlement} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 700, color: "#4b5563" }}>Amount (BDT)<input required type="number" min="0.01" max={availableCommission} step="0.01" value={settlement.amount} onChange={(event) => setSettlement({ ...settlement, amount: event.target.value })} style={fieldStyle} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 700, color: "#4b5563" }}>Payment method<select value={settlement.payment_method} onChange={(event) => setSettlement({ ...settlement, payment_method: event.target.value })} style={fieldStyle}><option value="bkash">bKash</option><option value="nagad">Nagad</option><option value="cash">Cash</option></select></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 700, color: "#4b5563" }}>{settlement.payment_method === "cash" ? "Cash receipt reference" : "Transaction reference"}<input required maxLength="100" value={settlement.transaction_reference} onChange={(event) => setSettlement({ ...settlement, transaction_reference: event.target.value })} style={fieldStyle} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 700, color: "#4b5563" }}>Notes (optional)<input maxLength="500" value={settlement.notes} onChange={(event) => setSettlement({ ...settlement, notes: event.target.value })} style={fieldStyle} /></label>
          <button type="submit" disabled={saving || availableCommission <= 0} style={{ ...fieldStyle, border: 0, background: saving ? "#9ca3af" : "#166534", color: "#fff", fontWeight: 800, cursor: saving ? "wait" : "pointer" }}>{saving ? "Submitting…" : "Submit for verification"}</button>
        </form>
      </section>

      <section style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}><h2 style={{ margin: 0, fontSize: "1.08rem" }}>Monthly settlement statement</h2><label style={{ fontSize: ".82rem", color: "#4b5563", fontWeight: 700 }}>Month <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} style={{ ...fieldStyle, width: 160, marginLeft: 8 }} /></label></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ background: "#f9fafb", padding: 12, borderRadius: 8 }}><small style={{ color: "#6b7280" }}>Month sales</small><strong style={{ display: "block", marginTop: 4 }}>{money(stats.selected_month_summary?.total_sales)}</strong></div>
          <div style={{ background: "#f9fafb", padding: 12, borderRadius: 8 }}><small style={{ color: "#6b7280" }}>Month platform fees</small><strong style={{ display: "block", marginTop: 4 }}>{money(stats.selected_month_summary?.platform_fees)}</strong></div>
          <div style={{ background: "#f9fafb", padding: 12, borderRadius: 8 }}><small style={{ color: "#6b7280" }}>Month net earnings</small><strong style={{ display: "block", marginTop: 4 }}>{money(stats.selected_month_summary?.net_earnings)}</strong></div>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".83rem" }}><thead><tr style={{ textAlign: "left", color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}><th style={{ padding: 8 }}>Month</th><th style={{ padding: 8 }}>Completed orders</th><th style={{ padding: 8 }}>Sales</th><th style={{ padding: 8 }}>Platform fees</th><th style={{ padding: 8 }}>Net earnings</th></tr></thead><tbody>{(stats.monthly_history || []).map((entry) => <tr key={entry.month} style={{ borderBottom: "1px solid #f3f4f6" }}><td style={{ padding: 8 }}>{entry.month}</td><td style={{ padding: 8 }}>{entry.completed_orders}</td><td style={{ padding: 8 }}>{money(entry.total_sales)}</td><td style={{ padding: 8 }}>{money(entry.platform_fees)}</td><td style={{ padding: 8 }}>{money(entry.net_earnings)}</td></tr>)}{!stats.monthly_history?.length && <tr><td colSpan="5" style={{ padding: 12, color: "#6b7280" }}>No completed sales in the last 12 months.</td></tr>}</tbody></table></div>
      </section>

      <section style={panelStyle}>
        <h2 style={{ margin: "0 0 .8rem", fontSize: "1.08rem" }}>Settlement history</h2>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".83rem" }}><thead><tr style={{ textAlign: "left", color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}><th style={{ padding: 8 }}>Submitted</th><th style={{ padding: 8 }}>Method</th><th style={{ padding: 8 }}>Reference</th><th style={{ padding: 8 }}>Amount</th><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8 }}>Details</th></tr></thead><tbody>{(stats.settlements || []).map((entry) => <tr key={entry.settlement_id} style={{ borderBottom: "1px solid #f3f4f6" }}><td style={{ padding: 8 }}>{new Date(entry.submitted_at).toLocaleDateString()}</td><td style={{ padding: 8, textTransform: "capitalize" }}>{entry.payment_method}</td><td style={{ padding: 8 }}>{entry.transaction_reference}</td><td style={{ padding: 8, fontWeight: 750 }}>{money(entry.amount)}</td><td style={{ padding: 8, textTransform: "capitalize" }}>{entry.settlement_status}</td><td style={{ padding: 8 }}>{entry.rejection_reason || entry.notes || "—"}</td></tr>)}{!stats.settlements?.length && <tr><td colSpan="6" style={{ padding: 12, color: "#6b7280" }}>No settlements submitted yet.</td></tr>}</tbody></table></div>
      </section>
    </div>
  );
}
