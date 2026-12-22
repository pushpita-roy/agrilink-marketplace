import { useCallback, useEffect, useState } from "react";
import { Download, Plus, Wallet, BadgeDollarSign, CircleDollarSign, TrendingUp, Users, ShoppingBag, Receipt, Check, X } from "lucide-react";
import axiosClient from "../../api/axiosClient";

const panelStyle = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 14, padding: "1.25rem" };
const inputStyle = { border: "1px solid #d1d5db", borderRadius: 7, padding: "9px 10px", minWidth: 0 };
const money = (value) => `BDT ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const localDateValue = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function MetricCard({ label, value, icon: Icon, color, growth, hint }) {
  return (
    <div style={{ ...panelStyle, padding: "1rem 1.1rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#6b7280", fontSize: ".76rem", fontWeight: 800, textTransform: "uppercase", gap: 8 }}>
        {label}<Icon size={17} color={color} />
      </div>
      <div style={{ color: "#111827", fontWeight: 850, fontSize: "1.4rem", margin: "7px 0 3px" }}>{value}</div>
      <div style={{ color: growth === undefined ? "#6b7280" : growth >= 0 ? "#15803d" : "#b91c1c", fontSize: ".75rem", fontWeight: 700 }}>
        {growth === undefined ? hint : `${growth >= 0 ? "+" : ""}${growth}% vs previous period`}
      </div>
    </div>
  );
}

function BarList({ title, rows, labelKey, valueKey, color = "#16a34a", formatter = money }) {
  const max = Math.max(1, ...(rows || []).map((row) => Number(row[valueKey]) || 0));
  return (
    <section style={panelStyle}>
      <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", color: "#111827" }}>{title}</h3>
      {(!rows || rows.length === 0) ? <p style={{ color: "#6b7280", margin: 0 }}>No records in this period.</p> : (
        <div style={{ display: "grid", gap: 12 }}>
          {rows.map((row, index) => {
            const value = Number(row[valueKey]) || 0;
            return <div key={`${row[labelKey]}-${index}`} title={`${row[labelKey]}: ${formatter(value)}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: ".82rem", marginBottom: 4 }}>
                <span style={{ color: "#374151", fontWeight: 650 }}>{row[labelKey]}</span>
                <strong style={{ color: "#111827", whiteSpace: "nowrap" }}>{formatter(value)}</strong>
              </div>
              <div style={{ height: 8, background: "#f3f4f6", borderRadius: 8, overflow: "hidden" }}>
                <div style={{ width: `${Math.max(2, (value / max) * 100)}%`, height: "100%", background: color, borderRadius: 8 }} />
              </div>
            </div>;
          })}
        </div>
      )}
    </section>
  );
}

function TimelineChart({ title, rows, metrics, labels, colors, valueFormatter = money, metricFormatters = [], independentScale = false }) {
  const max = Math.max(1, ...(rows || []).flatMap((row) => metrics.map((metric) => Number(row[metric]) || 0)));
  const metricMaxima = metrics.map((metric) => Math.max(1, ...(rows || []).map((row) => Number(row[metric]) || 0)));
  return (
    <section style={panelStyle}>
      <h3 style={{ margin: "0 0 .75rem", fontSize: "1rem", color: "#111827" }}>{title}</h3>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 12 }}>
        {labels.map((label, index) => <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: ".75rem", color: "#4b5563" }}><i style={{ width: 9, height: 9, borderRadius: 2, background: colors[index], display: "inline-block" }} />{label}</span>)}
      </div>
      {!rows?.length ? <p style={{ color: "#6b7280", margin: 0 }}>No records in this period.</p> : (
        <div style={{ display: "flex", alignItems: "stretch", gap: 5, minHeight: 190, overflowX: "auto", padding: "8px 2px 0" }}>
          {rows.map((row) => <div key={row.period} style={{ minWidth: rows.length > 24 ? 24 : 36, flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 150, width: "100%", justifyContent: "center" }}>
              {metrics.map((metric, index) => {
                const value = Number(row[metric]) || 0;
                const scale = independentScale ? metricMaxima[index] : max;
                const formatter = metricFormatters[index] || valueFormatter;
                return <div key={metric} title={`${row.period} · ${labels[index]}: ${formatter(value)}`} style={{ height: `${value > 0 ? Math.max(3, (value / scale) * 100) : 1}%`, width: metrics.length > 2 ? "45%" : "42%", maxWidth: 18, background: colors[index], borderRadius: "4px 4px 0 0", opacity: value > 0 ? 1 : .15 }} />;
              })}
            </div>
            <span style={{ color: "#6b7280", fontSize: ".62rem", marginTop: 5, whiteSpace: "nowrap", transform: rows.length > 18 ? "rotate(-30deg)" : undefined, transformOrigin: "top center" }}>{String(row.period).slice(rows.length > 18 ? 5 : 0)}</span>
          </div>)}
        </div>
      )}
    </section>
  );
}

export default function AdminFinance() {
  const [range, setRange] = useState("30days");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [bucket, setBucket] = useState("daily");
  const [dashboard, setDashboard] = useState(null);
  const [settlements, setSettlements] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ category: "hosting", amount: "", description: "", expense_date: localDateValue() });
  const [settlementFilter, setSettlementFilter] = useState("submitted");
  const [rejecting, setRejecting] = useState(null);

  const dateParams = useCallback(() => {
    const params = { range, bucket };
    if (range === "custom" && startDate && endDate) {
      params.startDate = startDate;
      params.endDate = endDate;
    }
    return params;
  }, [bucket, endDate, range, startDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = dateParams();
      const [dashboardResponse, settlementResponse, expenseResponse] = await Promise.all([
        axiosClient.get("/finance/admin/dashboard", { params }),
        axiosClient.get("/finance/admin/settlements", { params: { status: settlementFilter } }),
        axiosClient.get("/finance/admin/expenses", { params }),
      ]);
      setDashboard(dashboardResponse.data.data);
      setSettlements(settlementResponse.data.data || []);
      setExpenses(expenseResponse.data.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load financial data.");
    } finally {
      setLoading(false);
    }
  }, [dateParams, settlementFilter]);

  useEffect(() => {
    const timeout = window.setTimeout(loadData, 0);
    return () => window.clearTimeout(timeout);
  }, [loadData]);

  const exportCsv = async () => {
    setExporting(true);
    setError("");
    try {
      const response = await axiosClient.get("/finance/admin/export.csv", { params: dateParams(), responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `agrilink-financials-${range}.csv`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not export financial data.");
    } finally { setExporting(false); }
  };

  const submitExpense = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await axiosClient.post("/finance/admin/expenses", expenseForm);
      setExpenseForm((current) => ({ ...current, amount: "", description: "" }));
      setNotice("Expense recorded.");
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not record the expense.");
    }
  };

  const verifySettlement = async (settlementId, status, rejectionReason = "") => {
    setError("");
    setNotice("");
    try {
      await axiosClient.patch(`/finance/admin/settlements/${settlementId}`, { status, rejection_reason: rejectionReason });
      setRejecting(null);
      setNotice(status === "confirmed" ? "Settlement verified and collected." : "Settlement rejected.");
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update the settlement.");
    }
  };

  const summary = dashboard?.summary;
  const charts = dashboard?.charts;
  const growth = summary?.growth || {};

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div style={{ ...panelStyle, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.3rem", color: "#111827" }}>Platform financials</h2>
          <p style={{ margin: "4px 0 0", color: "#6b7280", fontSize: ".86rem" }}>Completed self-pickup orders, verified commission settlements and recorded operating expenses.</p>
        </div>
        <button onClick={exportCsv} disabled={exporting} style={{ ...inputStyle, background: "#fff", color: "#166534", fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 7, cursor: exporting ? "wait" : "pointer" }}><Download size={16} />{exporting ? "Preparing CSV..." : "Export CSV"}</button>
      </div>

      <div style={{ ...panelStyle, display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <strong style={{ color: "#374151", fontSize: ".85rem" }}>Date range</strong>
        <select value={range} onChange={(event) => setRange(event.target.value)} style={inputStyle}>
          <option value="7days">Last 7 days</option><option value="30days">Last 30 days</option><option value="this_month">This month</option><option value="last_month">Previous month</option><option value="this_year">This year</option><option value="last_year">Previous year</option><option value="custom">Custom dates</option>
        </select>
        {range === "custom" && <><input aria-label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} style={inputStyle} /><span>to</span><input aria-label="End date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} style={inputStyle} /></>}
        <label style={{ marginLeft: "auto", color: "#4b5563", fontSize: ".82rem", fontWeight: 700 }}>Chart grouping <select value={bucket} onChange={(event) => setBucket(event.target.value)} style={{ ...inputStyle, marginLeft: 8 }}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
      </div>

      {error && <p role="alert" style={{ margin: 0, color: "#991b1b", background: "#fef2f2", borderRadius: 8, padding: 12 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, color: "#166534", background: "#f0fdf4", borderRadius: 8, padding: 12 }}>{notice}</p>}
      {loading || !summary ? <p style={{ textAlign: "center", padding: "2rem", color: "#6b7280" }}>Loading database financials...</p> : <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(205px, 1fr))", gap: 12 }}>
          <MetricCard label="Total sales (GMV)" value={money(summary.totalSales)} icon={ShoppingBag} color="#15803d" growth={growth.sales} />
          <MetricCard label="Commission earned" value={money(summary.commissionEarned)} icon={BadgeDollarSign} color="#15803d" growth={growth.commissionEarned} />
          <MetricCard label="Commission collected" value={money(summary.commissionCollected)} icon={Wallet} color="#2563eb" growth={growth.commissionCollected} hint="Verified settlements in selected range" />
          <MetricCard label="Outstanding commission" value={money(summary.outstandingCommission)} icon={CircleDollarSign} color="#d97706" hint="All time balance, after verified settlements" />
          <MetricCard label="Gardener earnings" value={money(summary.gardenerEarnings)} icon={Users} color="#7c3aed" hint="Net earnings from completed orders" />
          <MetricCard label="Operating expenses" value={money(summary.operatingExpenses)} icon={Receipt} color="#dc2626" hint="Expenses recorded in selected range" />
          <MetricCard label="Net platform result" value={money(summary.netPlatformResult)} icon={TrendingUp} color={summary.netPlatformResult >= 0 ? "#15803d" : "#dc2626"} hint="Earned commission minus operating expenses" />
          <MetricCard label="Completed / cancelled" value={`${summary.completedOrders} / ${summary.cancelledOrders}`} icon={ShoppingBag} color="#2563eb" growth={growth.orders} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: 12 }}>
          <TimelineChart title="Current month vs previous month" rows={charts?.monthComparison} metrics={["gmv", "commission"]} labels={["GMV", "Commission"]} colors={["#15803d", "#60a5fa"]} independentScale />
          <TimelineChart title="Current year vs previous year" rows={charts?.yearComparison} metrics={["gmv", "commission"]} labels={["GMV", "Commission"]} colors={["#15803d", "#60a5fa"]} independentScale />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: 12 }}>
          <TimelineChart title={`Monthly GMV · ${charts?.yearLabels?.current} vs ${charts?.yearLabels?.previous}`} rows={charts?.monthlyYearComparison} metrics={["gmv_current", "gmv_previous"]} labels={[String(charts?.yearLabels?.current || "Current"), String(charts?.yearLabels?.previous || "Previous")]} colors={["#15803d", "#86efac"]} />
          <TimelineChart title={`Monthly commission · ${charts?.yearLabels?.current} vs ${charts?.yearLabels?.previous}`} rows={charts?.monthlyYearComparison} metrics={["commission_current", "commission_previous"]} labels={[String(charts?.yearLabels?.current || "Current"), String(charts?.yearLabels?.previous || "Previous")]} colors={["#2563eb", "#93c5fd"]} />
        </div>
        <p style={{ ...panelStyle, margin: 0, color: "#4b5563", fontSize: ".86rem" }}>
          Year-to-date GMV is <strong style={{ color: summary.yearComparison.growth.sales >= 0 ? "#15803d" : "#b91c1c" }}>{summary.yearComparison.growth.sales >= 0 ? "+" : ""}{summary.yearComparison.growth.sales}%</strong> and commission is <strong style={{ color: summary.yearComparison.growth.commissionEarned >= 0 ? "#15803d" : "#b91c1c" }}>{summary.yearComparison.growth.commissionEarned >= 0 ? "+" : ""}{summary.yearComparison.growth.commissionEarned}%</strong> versus the same dates last year.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: 12 }}>
          <TimelineChart title={`Sales and order growth (${bucket})`} rows={charts?.revenueTimeline} metrics={["gmv", "orders_count"]} labels={["Sales BDT", "Orders"]} colors={["#15803d", "#2563eb"]} metricFormatters={[money, (value) => `${value} orders`]} independentScale />
          <TimelineChart title={`Commission earned vs collected (${bucket})`} rows={charts?.revenueTimeline} metrics={["commission_earned", "commission_collected"]} labels={["Earned", "Collected"]} colors={["#15803d", "#60a5fa"]} />
          <TimelineChart title={`Revenue vs operating expenses (${bucket})`} rows={charts?.revenueTimeline} metrics={["commission_earned", "operating_expenses"]} labels={["Commission revenue", "Expenses"]} colors={["#15803d", "#f87171"]} />
          <TimelineChart title={`Sales revenue (${bucket})`} rows={charts?.revenueTimeline} metrics={["gmv"]} labels={["GMV"]} colors={["#16a34a"]} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 12 }}>
          <BarList title="Top-selling products" rows={charts?.topProducts} labelKey="product_name" valueKey="total_sales" />
          <BarList title="Top-performing gardeners" rows={charts?.topGardeners} labelKey="full_name" valueKey="gmv" color="#2563eb" />
          <BarList title="Outstanding commission by gardener" rows={charts?.outstandingGardeners} labelKey="full_name" valueKey="outstanding_commission" color="#f59e0b" />
        </div>
      </>}

      <section style={panelStyle}>
        <h3 style={{ margin: "0 0 1rem", fontSize: "1.05rem" }}>Record operating expense</h3>
        <form onSubmit={submitExpense} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", alignItems: "end", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: ".78rem", fontWeight: 700, color: "#4b5563" }}>Category<select value={expenseForm.category} onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })} style={inputStyle}><option value="hosting">Hosting</option><option value="maintenance">Maintenance</option><option value="marketing">Marketing</option><option value="sms">SMS</option><option value="other">Other</option></select></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".78rem", fontWeight: 700, color: "#4b5563" }}>Amount (BDT)<input required type="number" min="0.01" step="0.01" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} style={inputStyle} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".78rem", fontWeight: 700, color: "#4b5563" }}>Expense date<input required type="date" value={expenseForm.expense_date} onChange={(event) => setExpenseForm({ ...expenseForm, expense_date: event.target.value })} style={inputStyle} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: ".78rem", fontWeight: 700, color: "#4b5563", gridColumn: "span 2" }}>Description<input required maxLength="500" value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} placeholder="Invoice or business purpose" style={inputStyle} /></label>
          <button type="submit" style={{ ...inputStyle, border: 0, background: "#166534", color: "white", fontWeight: 800, display: "inline-flex", justifyContent: "center", alignItems: "center", gap: 6, cursor: "pointer" }}><Plus size={16} /> Add expense</button>
        </form>
        <div style={{ overflowX: "auto", marginTop: 16 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".82rem" }}>
          <thead><tr style={{ textAlign: "left", color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}><th style={{ padding: 8 }}>Date</th><th style={{ padding: 8 }}>Category</th><th style={{ padding: 8 }}>Description</th><th style={{ padding: 8 }}>Recorded by</th><th style={{ padding: 8 }}>Amount</th></tr></thead>
          <tbody>{expenses.map((expense) => <tr key={expense.expense_id} style={{ borderBottom: "1px solid #f3f4f6" }}><td style={{ padding: 8 }}>{String(expense.expense_date).slice(0, 10)}</td><td style={{ padding: 8, textTransform: "capitalize" }}>{expense.category}</td><td style={{ padding: 8 }}>{expense.description}</td><td style={{ padding: 8 }}>{expense.recorded_by_name}</td><td style={{ padding: 8, fontWeight: 750 }}>{money(expense.amount)}</td></tr>)}{expenses.length === 0 && <tr><td colSpan="5" style={{ padding: 12, color: "#6b7280" }}>No expenses in this period.</td></tr>}</tbody>
        </table></div>
      </section>

      <section style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div><h3 style={{ margin: 0, fontSize: "1.05rem" }}>Gardener commission settlements</h3><p style={{ margin: "4px 0 0", fontSize: ".82rem", color: "#6b7280" }}>Submitted bKash, Nagad and cash settlements need admin verification before they count as collected.</p></div>
          <select aria-label="Settlement status" value={settlementFilter} onChange={(event) => setSettlementFilter(event.target.value)} style={inputStyle}><option value="submitted">Needs verification</option><option value="confirmed">Verified</option><option value="rejected">Rejected</option><option value="all">All statuses</option></select>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".82rem" }}>
          <thead><tr style={{ textAlign: "left", color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}><th style={{ padding: 8 }}>Gardener</th><th style={{ padding: 8 }}>Amount</th><th style={{ padding: 8 }}>Method</th><th style={{ padding: 8 }}>Reference</th><th style={{ padding: 8 }}>Submitted</th><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8 }}>Action</th></tr></thead>
          <tbody>{settlements.map((settlement) => <tr key={settlement.settlement_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
            <td style={{ padding: 8 }}>{settlement.gardener_name}<br /><small style={{ color: "#6b7280" }}>{settlement.gardener_email}</small></td><td style={{ padding: 8, fontWeight: 750 }}>{money(settlement.amount)}</td><td style={{ padding: 8, textTransform: "capitalize" }}>{settlement.payment_method}</td><td style={{ padding: 8 }}>{settlement.transaction_reference}</td><td style={{ padding: 8 }}>{new Date(settlement.submitted_at).toLocaleDateString()}</td><td style={{ padding: 8, textTransform: "capitalize" }}>{settlement.settlement_status}</td>
            <td style={{ padding: 8 }}>{settlement.settlement_status === "submitted" && (rejecting?.id === settlement.settlement_id ? <form onSubmit={(event) => { event.preventDefault(); verifySettlement(settlement.settlement_id, "rejected", rejecting.reason); }} style={{ display: "flex", gap: 5 }}><input required autoFocus placeholder="Rejection reason" value={rejecting.reason} onChange={(event) => setRejecting({ ...rejecting, reason: event.target.value })} style={{ ...inputStyle, width: 150 }} /><button title="Confirm rejection" type="submit" style={{ ...actionButton, background: "#b91c1c" }}><X size={15} /></button><button title="Cancel" type="button" onClick={() => setRejecting(null)} style={actionButton}><X size={15} /></button></form> : <div style={{ display: "flex", gap: 6 }}><button title="Verify settlement" onClick={() => verifySettlement(settlement.settlement_id, "confirmed")} style={actionButton}><Check size={15} /> Verify</button><button title="Reject settlement" onClick={() => setRejecting({ id: settlement.settlement_id, reason: "" })} style={{ ...actionButton, color: "#b91c1c" }}><X size={15} /> Reject</button></div>)}</td>
          </tr>)}{settlements.length === 0 && <tr><td colSpan="7" style={{ padding: 12, color: "#6b7280" }}>No settlements match this filter.</td></tr>}</tbody>
        </table></div>
      </section>
    </div>
  );
}

const actionButton = { border: "1px solid #d1d5db", borderRadius: 6, background: "#fff", color: "#166534", padding: "6px 8px", fontSize: ".75rem", fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", whiteSpace: "nowrap" };

