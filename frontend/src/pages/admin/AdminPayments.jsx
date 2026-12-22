import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { CreditCard } from "lucide-react";

const cellStyle = { padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #f3f4f6", fontSize: "0.84rem", verticalAlign: "top" };

export default function AdminPayments() {
  const [report, setReport] = useState({ summary: null, payments: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyOrderId, setBusyOrderId] = useState(null);

  const loadReport = async () => {
    const response = await axiosClient.get("/payments/report");
    if (!response.data.success) throw new Error(response.data.message || "Could not load payment report.");
    setReport({ summary: response.data.summary, payments: response.data.payments || [] });
  };

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/payments/report")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load payment report.");
        if (isMounted) setReport({ summary: response.data.summary, payments: response.data.payments || [] });
      })
      .catch((requestError) => { if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load payment report."); })
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, []);

  const refund = async (payment) => {
    const reason = window.prompt("Reason for full refund:");
    if (reason === null) return;
    if (!window.confirm("Issue a full refund of BDT " + Number(payment.amount).toFixed(2) + " for order " + payment.order_number + "?")) return;
    setBusyOrderId(payment.order_id);
    setError("");
    try {
      await axiosClient.post("/payments/refund", { order_id: payment.order_id, refund_amount: Number(payment.amount), reason });
      await loadReport();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not process refund.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const summary = report.summary || {};
  return (
    <AdminPageWrapper title="Payments & Refunds" icon={<CreditCard size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 20 }}>
        {[["Confirmed volume", summary.completed_volume], ["Refunded", summary.total_refunded], ["Platform commission", summary.total_commission_earned], ["Gardener earnings", summary.total_gardener_payouts_due]].map(([label, amount]) => (
          <div key={label} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 15 }}>
            <div style={{ color: "#6b7280", fontSize: "0.82rem", fontWeight: 600 }}>{label}</div>
            <div style={{ color: "#111827", fontSize: "1.25rem", fontWeight: 800 }}>BDT {Number(amount || 0).toFixed(2)}</div>
          </div>
        ))}
      </div>
      <div style={{ overflowX: "auto", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
        <table style={{ width: "100%", minWidth: 1150, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}><tr>{["Order", "Buyer", "Gardener", "Amount", "Method", "Payment", "Reference", "History", "Action"].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
          <tbody>{report.payments.map((payment) => {
            const canRefund = payment.payment_status === "confirmed" && ["completed", "disputed"].includes(payment.order_status) && payment.order_payment_status === "confirmed";
            return <tr key={payment.payment_id}>
              <td style={cellStyle}>{payment.order_number}<div style={{ color: "#6b7280", marginTop: 3 }}>{new Date(payment.created_at).toLocaleString()}</div></td>
              <td style={cellStyle}>{payment.buyer_name}</td><td style={cellStyle}>{payment.gardener_name}</td>
              <td style={cellStyle}>BDT {Number(payment.amount).toFixed(2)}</td><td style={cellStyle}>{payment.payment_method}</td>
              <td style={cellStyle}>{payment.payment_status}</td><td style={cellStyle}>{payment.transaction_id || payment.provider_reference || "—"}</td>
              <td style={cellStyle}>{(payment.history || []).map((entry) => <div key={entry.payment_history_id}>{entry.old_status || "new"} → {entry.new_status}<div style={{ color: "#6b7280" }}>{new Date(entry.created_at).toLocaleString()} · {entry.changed_by_name || "System"}{entry.note ? ": " + entry.note : ""}</div></div>)}</td>
              <td style={cellStyle}>{canRefund ? <button type="button" disabled={busyOrderId === payment.order_id} onClick={() => refund(payment)} style={{ background: "#b91c1c", color: "#fff", border: 0, borderRadius: 6, padding: "7px 10px", fontWeight: 700, cursor: "pointer" }}>{busyOrderId === payment.order_id ? "Processing…" : "Full refund"}</button> : "—"}</td>
            </tr>;
          })}{report.payments.length === 0 && <tr><td colSpan={9} style={{ ...cellStyle, textAlign: "center", color: "#6b7280" }}>No payment records found.</td></tr>}</tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}
