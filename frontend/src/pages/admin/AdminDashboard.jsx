import { useState, useEffect, useCallback } from "react";
import axiosClient from "../../api/axiosClient";
import { useRealtime } from "../../context/RealtimeContext";
import AdminFinance from "./AdminFinance";
import {
  ShieldCheck,
  Users,
  ShoppingBag,
  Sprout,
  DollarSign,
  BarChart3,
  TrendingUp,
  Download,
  ShieldAlert,
  Tag,
  Award,
  Printer,
  Handshake,
} from "lucide-react";

const analyticsPanel = {
  background: "#fff",
  padding: "1.35rem",
  borderRadius: "18px",
  border: "1px solid #e5ebe6",
  boxShadow: "0 10px 28px rgba(23, 75, 53, 0.06)",
};

const formatChartDate = (value, options = { month: "short", day: "numeric" }) => {
  if (!value) return "—";
  const datePart = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const parsed = datePart ? new Date(Number(datePart[1]), Number(datePart[2]) - 1, Number(datePart[3])) : new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 10);
  return parsed.toLocaleDateString("en-BD", options);
};

const formatCompactMoney = (value) => {
  const amount = Number(value) || 0;
  if (amount >= 1000000) return `৳${(amount / 1000000).toFixed(1)}m`;
  if (amount >= 1000) return `৳${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1)}k`;
  return `৳${Math.round(amount).toLocaleString("en-BD")}`;
};

function RevenueTrendChart({ rows }) {
  const points = (rows || []).map((row) => ({
    label: formatChartDate(row.date),
    value: Number(row.revenue) || 0,
  }));
  const max = Math.max(1, ...points.map((point) => point.value));
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const best = points.reduce((winner, point) => (point.value > winner.value ? point : winner), { value: 0, label: "—" });

  return (
    <section style={{ ...analyticsPanel, gridColumn: "1 / -1" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#166534", fontSize: ".74rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: ".06em" }}><TrendingUp size={15} /> Sales pulse</div>
          <h3 style={{ margin: "5px 0 0", fontSize: "1.15rem", color: "#14251a" }}>Revenue trend</h3>
          <p style={{ margin: "4px 0 0", color: "#6b7a70", fontSize: ".82rem" }}>Daily gross sales across the selected period</p>
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: ".78rem" }}>
          <div><span style={{ color: "#6b7a70", display: "block" }}>Period total</span><strong style={{ color: "#14251a", fontSize: "1.05rem" }}>{formatCompactMoney(total)}</strong></div>
          <div><span style={{ color: "#6b7a70", display: "block" }}>Best day</span><strong style={{ color: "#166534", fontSize: "1.05rem" }}>{formatCompactMoney(best.value)}</strong></div>
        </div>
      </div>
      {points.length === 0 ? <p style={{ color: "#9aa79e", textAlign: "center", padding: "2rem" }}>No revenue recorded in this period.</p> : (
        <div style={{ position: "relative", height: 245, padding: "1rem 0 2.1rem" }}>
          <div style={{ position: "absolute", inset: "0 0 2.1rem", display: "grid", gridTemplateRows: "repeat(4, 1fr)", pointerEvents: "none" }}>
            {["100%", "75%", "50%", "25%"].map((tick) => <div key={tick} style={{ borderTop: "1px dashed #dfe8e0", position: "relative" }}><span style={{ position: "absolute", right: 0, top: -10, fontSize: ".68rem", color: "#91a096" }}>{formatCompactMoney((max * Number(tick.replace("%", ""))) / 100)}</span></div>)}
          </div>
          <div style={{ position: "relative", zIndex: 1, height: "100%", display: "flex", alignItems: "flex-end", gap: points.length > 20 ? 3 : 8, paddingRight: 42 }}>
            {points.map((point, index) => {
              const height = point.value ? Math.max(8, (point.value / max) * 100) : 3;
              const showLabel = points.length <= 14 || index === 0 || index === points.length - 1 || index % Math.ceil(points.length / 7) === 0;
              return (
                <div key={`${point.label}-${index}`} title={`${point.label}: ${formatCompactMoney(point.value)}`} style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: points.length > 16 ? ".62rem" : ".7rem", color: point.value === best.value && point.value > 0 ? "#166534" : "#6b7a70", whiteSpace: "nowrap" }}>{point.value > 0 && (points.length <= 14 || point.value === best.value) ? formatCompactMoney(point.value) : ""}</strong>
                  <div style={{ width: "100%", maxWidth: 42, height: `${height}%`, minHeight: 3, borderRadius: "8px 8px 3px 3px", background: point.value === best.value && point.value > 0 ? "linear-gradient(180deg, #166534, #34b77a)" : "linear-gradient(180deg, #55c98c, #b5ead0)", boxShadow: point.value === best.value && point.value > 0 ? "0 5px 12px rgba(22, 101, 52, .22)" : "none" }} />
                  {showLabel ? <span style={{ fontSize: ".68rem", color: "#6b7a70", whiteSpace: "nowrap" }}>{point.label}</span> : <span style={{ height: 16 }} />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function RankedBars({ title, subtitle, rows, labelKey, valueKey, color = "#1e7040", icon: Icon = Award }) {
  const values = (rows || []).map((row) => Number(row[valueKey]) || 0);
  const max = Math.max(1, ...values);
  return (
    <section style={analyticsPanel}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 9, marginBottom: "1rem" }}><span style={{ display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, background: `${color}16`, color }}><Icon size={17} /></span><div><h3 style={{ margin: 0, fontSize: "1rem", color: "#14251a" }}>{title}</h3><p style={{ margin: "3px 0 0", color: "#718078", fontSize: ".77rem" }}>{subtitle}</p></div></div>
      {(!rows || rows.length === 0) ? <p style={{ color: "#9aa79e" }}>No records in this period.</p> : <div style={{ display: "grid", gap: 14 }}>{rows.slice(0, 5).map((row, index) => { const value = Number(row[valueKey]) || 0; return <div key={`${row[labelKey]}-${index}`}><div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginBottom: 5, fontSize: ".8rem" }}><span style={{ fontWeight: 700, color: "#314339", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><span style={{ color: "#95a39a", marginRight: 8 }}>{String(index + 1).padStart(2, "0")}</span>{row[labelKey]}</span><strong style={{ color, whiteSpace: "nowrap" }}>{formatCompactMoney(value)}</strong></div><div style={{ height: 8, borderRadius: 99, background: "#edf3ee", overflow: "hidden" }}><div style={{ width: `${Math.max(4, (value / max) * 100)}%`, height: "100%", borderRadius: 99, background: color }} /></div></div>; })}</div>}
    </section>
  );
}

function ProductRanking({ title, subtitle, rows, mode, color = "#1e7040", icon: Icon = Sprout }) {
  const values = (rows || []).map((row) => Number(mode === "quantity" ? row.total_quantity : row.total_revenue) || 0);
  const max = Math.max(1, ...values);
  const quantityText = (row) => `${(Number(row.total_quantity) || 0).toLocaleString("en-BD", { maximumFractionDigits: 2 })} ${row.unit_snapshot || "items"}`;
  const revenueText = (row) => `BDT ${(Number(row.total_revenue) || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <section style={analyticsPanel}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 9, marginBottom: "1rem" }}>
        <span style={{ display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, background: `${color}16`, color }}><Icon size={17} /></span>
        <div><h3 style={{ margin: 0, fontSize: "1rem", color: "#14251a" }}>{title}</h3><p style={{ margin: "3px 0 0", color: "#718078", fontSize: ".77rem" }}>{subtitle}</p></div>
      </div>
      {!rows?.length ? <p style={{ color: "#9aa79e" }}>No completed product sales in this period.</p> : (
        <div style={{ display: "grid", gap: 14 }}>
          {rows.slice(0, 5).map((row, index) => {
            const value = Number(mode === "quantity" ? row.total_quantity : row.total_revenue) || 0;
            return (
              <div key={`${row.product_name}-${row.unit_snapshot || ""}-${index}`}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", fontSize: ".8rem" }}>
                  <span style={{ minWidth: 0, fontWeight: 700, color: "#314339", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><span style={{ color: "#95a39a", marginRight: 8 }}>{String(index + 1).padStart(2, "0")}</span>{row.product_name}</span>
                  <strong style={{ color, whiteSpace: "nowrap" }}>{mode === "quantity" ? quantityText(row) : revenueText(row)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, color: "#718078", fontSize: ".72rem", margin: "3px 0 6px 26px" }}>
                  <span>{mode === "quantity" ? "Revenue" : "Quantity sold"}</span>
                  <span>{mode === "quantity" ? revenueText(row) : quantityText(row)}</span>
                </div>
                <div style={{ height: 8, borderRadius: 99, background: "#edf3ee", overflow: "hidden" }}><div style={{ width: `${Math.max(4, (value / max) * 100)}%`, height: "100%", borderRadius: 99, background: color }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function GrowerRanking({ title, subtitle, rows, mode, color = "#2871b8", icon: Icon = Users }) {
  const values = (rows || []).map((row) => Number(mode === "sales" ? row.completed_orders : row.gross_sales) || 0);
  const max = Math.max(1, ...values);
  const salesText = (row) => `${Number(row.completed_orders) || 0} completed sales`;
  const revenueText = (row) => `BDT ${(Number(row.gross_sales) || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <section style={analyticsPanel}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 9, marginBottom: "1rem" }}>
        <span style={{ display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, background: `${color}16`, color }}><Icon size={17} /></span>
        <div><h3 style={{ margin: 0, fontSize: "1rem", color: "#14251a" }}>{title}</h3><p style={{ margin: "3px 0 0", color: "#718078", fontSize: ".77rem" }}>{subtitle}</p></div>
      </div>
      {!rows?.length ? <p style={{ color: "#9aa79e" }}>No completed grower sales in this period.</p> : (
        <div style={{ display: "grid", gap: 14 }}>
          {rows.slice(0, 5).map((row, index) => {
            const value = Number(mode === "sales" ? row.completed_orders : row.gross_sales) || 0;
            return (
              <div key={`${row.user_id}-${index}`}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", fontSize: ".8rem" }}>
                  <span style={{ minWidth: 0, fontWeight: 700, color: "#314339", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><span style={{ color: "#95a39a", marginRight: 8 }}>{String(index + 1).padStart(2, "0")}</span>{row.full_name}</span>
                  <strong style={{ color, whiteSpace: "nowrap" }}>{mode === "sales" ? salesText(row) : revenueText(row)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, color: "#718078", fontSize: ".72rem", margin: "3px 0 6px 26px" }}>
                  <span>{mode === "sales" ? "Revenue" : "Completed sales"}</span>
                  <span>{mode === "sales" ? revenueText(row) : salesText(row)}</span>
                </div>
                <div style={{ height: 8, borderRadius: 99, background: "#edf3ee", overflow: "hidden" }}><div style={{ width: `${Math.max(4, (value / max) * 100)}%`, height: "100%", borderRadius: 99, background: color }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function StatusBreakdown({ rows }) {
  const total = (rows || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  const colors = { completed: "#1e9b61", delivered: "#1e9b61", cancelled: "#e15d5d", pending: "#e4a72c", confirmed: "#5c8fe8", processing: "#5c8fe8" };
  return <section style={analyticsPanel}><div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: "1rem" }}><span style={{ display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, background: "#fff6df", color: "#b7791f" }}><ShoppingBag size={17} /></span><div><h3 style={{ margin: 0, fontSize: "1rem", color: "#14251a" }}>Order health</h3><p style={{ margin: "3px 0 0", color: "#718078", fontSize: ".77rem" }}>Where every order stands right now</p></div></div><div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}><div style={{ width: 128, height: 128, borderRadius: "50%", background: `conic-gradient(${(rows || []).map((row, index) => { const start = (rows || []).slice(0, index).reduce((sum, item) => sum + (Number(item.count) || 0), 0) / Math.max(total, 1) * 360; const end = start + (Number(row.count) || 0) / Math.max(total, 1) * 360; return `${colors[row.status] || ["#8b6fd6", "#4aa9a0"][index % 2]} ${start}deg ${end}deg`; }).join(", ") || "#edf3ee 0 360deg"})`, display: "grid", placeItems: "center", flexShrink: 0 }}><div style={{ width: 78, height: 78, borderRadius: "50%", background: "#fff", display: "grid", placeItems: "center", textAlign: "center" }}><strong style={{ display: "block", fontSize: "1.35rem", color: "#14251a", lineHeight: 1 }}>{total}</strong><span style={{ fontSize: ".66rem", color: "#718078" }}>orders</span></div></div><div style={{ display: "grid", gap: 9, flex: 1, minWidth: 150 }}>{(rows || []).map((row) => { const count = Number(row.count) || 0; const pct = total ? Math.round((count / total) * 100) : 0; return <div key={row.status} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: ".78rem" }}><span style={{ display: "flex", alignItems: "center", gap: 7, color: "#4b5b50", textTransform: "capitalize" }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: colors[row.status] || "#8b6fd6" }} />{row.status.replace(/_/g, " ")}</span><strong style={{ color: "#14251a" }}>{count} <span style={{ color: "#91a096", fontWeight: 500 }}>({pct}%)</span></strong></div>; })}</div></div></section>;
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("analytics");
  const { socket } = useRealtime() || {};

  // Standard Admin Tables State
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [coupons, setCoupons] = useState([]);

  // Analytics State (Step 3)
  const [timeFilter, setTimeFilter] = useState("30days");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [analyticsMetrics, setAnalyticsMetrics] = useState(null);
  const [analyticsCharts, setAnalyticsCharts] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportError, setExportError] = useState("");

  // Dispute Resolution State (Step 9)
  const [resolveModal, setResolveModal] = useState({ open: false, dispute: null, status: "resolved", resolution: "", refundAmount: "" });

  // Coupon Creation State (Step 12)
  const [newCoupon, setNewCoupon] = useState({
    coupon_code: "",
    discount_type: "percentage",
    discount_value: "10",
    min_purchase_amount: "200",
    max_discount_amount: "100",
  });

  // Fetch all admin data
  const fetchAdminData = useCallback(async () => {
    try {
      const [uRes, pRes, oRes, dispRes, vRes, cpRes] = await Promise.all([
        axiosClient.get("/users/admin/all"),
        axiosClient.get("/products/admin/all"),
        axiosClient.get("/orders/admin/all"),
        axiosClient.get("/disputes/all"),
        axiosClient.get("/verifications/admin/all"),
        axiosClient.get("/coupons/all"),
      ]);

      if (uRes.data.success) setUsers(uRes.data.data);
      if (pRes.data.success) setProducts(pRes.data.data);
      if (oRes.data.success) setOrders(oRes.data.data);
      if (dispRes.data.success) setDisputes(dispRes.data.data);
      if (vRes.data.success) setVerifications(vRes.data.data);
      if (cpRes.data.success) setCoupons(cpRes.data.data);
    } catch (err) {
      console.error("Admin Data Fetch Error:", err);
    }
  }, []);

  // Fetch real analytics data with scoped time filter (Step 3)
  const fetchAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const params = { range: timeFilter };
      if (timeFilter === "custom" && customStart && customEnd) {
        params.startDate = customStart;
        params.endDate = customEnd;
      }

      const [mRes, cRes] = await Promise.all([
        axiosClient.get("/analytics/metrics", { params }),
        axiosClient.get("/analytics/charts", { params }),
      ]);

      if (mRes.data.success) setAnalyticsMetrics(mRes.data.metrics);
      if (cRes.data.success) setAnalyticsCharts(cRes.data.charts);
    } catch (err) {
      console.error("Fetch Analytics Error:", err);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [timeFilter, customStart, customEnd]);

  useEffect(() => {
    const timeout = window.setTimeout(fetchAdminData, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchAdminData]);

  useEffect(() => {
    const timeout = window.setTimeout(fetchAnalytics, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchAnalytics]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => {
      fetchAdminData();
      fetchAnalytics();
    };
    socket.on("admin:order_activity", refresh);
    socket.on("admin:payment_activity", refresh);
    socket.on("admin:dispute_activity", refresh);
    socket.on("product:updated", refresh);
    socket.on("inventory:changed", refresh);
    return () => {
      socket.off("admin:order_activity", refresh);
      socket.off("admin:payment_activity", refresh);
      socket.off("admin:dispute_activity", refresh);
      socket.off("product:updated", refresh);
      socket.off("inventory:changed", refresh);
    };
  }, [fetchAdminData, fetchAnalytics, socket]);

  // CSV Export (Step 3)
  const handleExportCSV = async () => {
    setExportingCsv(true);
    setExportError("");
    const params = { range: timeFilter };
    if (timeFilter === "custom" && customStart && customEnd) {
      params.startDate = customStart;
      params.endDate = customEnd;
    }
    try {
      const response = await axiosClient.get("/analytics/export/csv", { params, responseType: "blob" });
      const downloadUrl = window.URL.createObjectURL(new Blob([response.data], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "agrilink-analytics.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
    } catch (requestError) {
      setExportError(requestError.response?.data?.message || "Could not export analytics.");
    } finally {
      setExportingCsv(false);
    }
  };

  // User status toggle
  const handleToggleUserStatus = async (userId, currentStatus) => {
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    try {
      const res = await axiosClient.put(`/users/admin/${userId}/status`, { status: nextStatus });
      if (res.data.success) {
        setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, account_status: nextStatus } : u)));
      }
    } catch {
      alert("Failed to update user status.");
    }
  };

  // Product moderation
  const handleModerateProduct = async (productId) => {
    if (!window.confirm("Remove this produce listing from the marketplace?")) return;
    try {
      const res = await axiosClient.delete(`/products/${productId}`);
      if (res.data.success) {
        setProducts((prev) => prev.filter((p) => p.product_id !== productId));
      }
    } catch {
      alert("Failed to remove product.");
    }
  };

  // Dispute resolution (Step 9)
  const handleResolveDispute = async (e) => {
    e.preventDefault();
    if (!resolveModal.dispute) return;
    const refundRequested = resolveModal.status === "refunded";
    try {
      const res = await axiosClient.put(`/disputes/${resolveModal.dispute.dispute_id}/resolve`, {
        status: refundRequested ? "resolved" : resolveModal.status,
        resolution: resolveModal.resolution,
        refund_amount: refundRequested && resolveModal.refundAmount ? parseFloat(resolveModal.refundAmount) : 0,
      });
      if (res.data.success) {
        alert(res.data.message);
        setResolveModal({ open: false, dispute: null, status: "resolved", resolution: "", refundAmount: "" });
        fetchAdminData();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Failed to resolve dispute.");
    }
  };

  // Review Verification (Step 10)
  const handleReviewVerification = async (verificationId, status) => {
    try {
      const res = await axiosClient.put(`/verifications/${verificationId}/review`, { status });
      if (res.data.success) {
        alert(res.data.message);
        setVerifications((prev) => prev.map((v) => (v.verification_id === verificationId ? { ...v, status } : v)));
      }
    } catch {
      alert("Failed to review verification.");
    }
  };

  // Create coupon (Step 12)
  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      const res = await axiosClient.post("/coupons/create", newCoupon);
      if (res.data.success) {
        alert("Coupon code published successfully!");
        setNewCoupon({ coupon_code: "", discount_type: "percentage", discount_value: "10", min_purchase_amount: "200", max_discount_amount: "100" });
        fetchAdminData();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Failed to create coupon.");
    }
  };

  return (
    <div style={{ maxWidth: "1350px", margin: "2rem auto", padding: "0 1.5rem" }}>
      {/* Title Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.75rem", flexWrap: "wrap", gap: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ background: "#1e7040", color: "#fff", padding: "12px", borderRadius: "14px", display: "flex" }}>
            <ShieldCheck size={28} />
          </div>
          <div>
            <h1 style={{ fontSize: "1.85rem", fontWeight: 800, color: "#111827", margin: 0 }}>
              AgriLink Market Operations & Intelligence
            </h1>
            <p style={{ color: "#6b7280", fontSize: "0.9rem", margin: "3px 0 0" }}>
              Real-time hyper-local governance, SQL-aggregated analytics, dispatching, and disputes
            </p>
          </div>
        </div>

        {/* Global Quick Action Bar */}
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={handleExportCSV}
            disabled={exportingCsv}
            style={{
              background: "#fff",
              color: "#1e7040",
              border: "1px solid #1e7040",
              padding: "0.6rem 1.1rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: exportingCsv ? "wait" : "pointer",
            }}
          >
            <Download size={16} /> {exportingCsv ? "Exporting…" : "Export CSV"}
          </button>
          <button
            onClick={() => window.print()}
            style={{
              background: "#1e7040",
              color: "#fff",
              border: "none",
              padding: "0.6rem 1.1rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer",
            }}
          >
            <Printer size={16} /> Print Report
          </button>
        </div>
        {exportError && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", borderRadius: 8, padding: 10 }}>{exportError}</p>}
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "1.75rem", overflowX: "auto", paddingBottom: "6px" }}>
        {[
          { key: "analytics", label: "Analytics & BI", icon: BarChart3 },
          { key: "finance", label: "Financials", icon: DollarSign },
          { key: "orders", label: `Orders (${orders.length})`, icon: ShoppingBag },
          { key: "disputes", label: `Disputes (${disputes.length})`, icon: ShieldAlert },
          { key: "verifications", label: `Trust Badges (${verifications.length})`, icon: Award },
          { key: "coupons", label: `Coupons (${coupons.length})`, icon: Tag },
          { key: "products", label: `Listings (${products.length})`, icon: Sprout },
          { key: "users", label: `Users (${users.length})`, icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                background: isActive ? "#1e7040" : "#fff",
                color: isActive ? "#fff" : "#374151",
                border: isActive ? "none" : "1px solid #e5e7eb",
                padding: "0.65rem 1.15rem",
                borderRadius: "30px",
                fontWeight: 700,
                fontSize: "0.85rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                whiteSpace: "nowrap",
                boxShadow: isActive ? "0 4px 6px -1px rgba(30, 112, 64, 0.2)" : "none",
              }}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "finance" && <AdminFinance />}

      {/* TAB 1: ANALYTICS & BUSINESS INTELLIGENCE (STEP 3) */}
      {activeTab === "analytics" && (
        <div>
          <div style={{ marginBottom: "1rem" }}>
            <span style={{ color: "#166534", fontSize: ".74rem", fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase" }}>Sales operations</span>
            <h2 style={{ margin: "4px 0 0", color: "#14251a", fontSize: "1.45rem" }}>What is selling, where, and how fast?</h2>
            <p style={{ margin: "4px 0 0", color: "#6b7a70", fontSize: ".85rem" }}>Track completed trade value, order health, demand, and seller performance. Product prices are supporting context—not the headline.</p>
          </div>
          {/* Time Filter Bar */}
          <div
            style={{
              background: "#fff",
              padding: "1rem 1.25rem",
              borderRadius: "14px",
              border: "1px solid #e5e7eb",
              marginBottom: "1.75rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#374151", marginRight: "6px" }}>
                Time Range:
              </span>
              {[
                { key: "today", label: "Today" },
                { key: "yesterday", label: "Yesterday" },
                { key: "7days", label: "Last 7 Days" },
                { key: "30days", label: "Last 30 Days" },
                { key: "this_month", label: "This Month" },
                { key: "last_month", label: "Last Month" },
                { key: "this_year", label: "This Year" },
                { key: "custom", label: "Custom Range" },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setTimeFilter(f.key)}
                  style={{
                    background: timeFilter === f.key ? "#1e7040" : "#f3f4f6",
                    color: timeFilter === f.key ? "#fff" : "#4b5563",
                    border: "none",
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {timeFilter === "custom" && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #d1d5db", fontSize: "0.8rem" }}
                />
                <span style={{ color: "#6b7280" }}>to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #d1d5db", fontSize: "0.8rem" }}
                />
              </div>
            )}
          </div>

          {analyticsLoading || !analyticsMetrics ? (
            <p style={{ textAlign: "center", padding: "4rem", color: "#6b7280" }}>Loading real database metrics...</p>
          ) : (
            <>
              {/* Daily / Monthly Metric Cards with Growth vs Previous Period */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "1.25rem",
                  marginBottom: "2rem",
                }}
              >
                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    GROSS GMV SALES
                    <DollarSign size={16} color="#1e7040" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#111827", margin: "4px 0" }}>
                    BDT {analyticsMetrics.total_sales.value.toFixed(2)}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: analyticsMetrics.total_sales.growth >= 0 ? "#166534" : "#dc2626", fontWeight: 700 }}>
                    {analyticsMetrics.total_sales.growth >= 0 ? `+${analyticsMetrics.total_sales.growth}%` : `${analyticsMetrics.total_sales.growth}%`} vs prev period
                  </div>
                </div>

                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    PLATFORM COMMISSION
                    <TrendingUp size={16} color="#16a34a" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#166534", margin: "4px 0" }}>
                    BDT {analyticsMetrics.platform_commission.value.toFixed(2)}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>Accrued on completed orders at their saved rate</div>
                </div>

                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    TOTAL ORDERS
                    <ShoppingBag size={16} color="#f59e0b" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#111827", margin: "4px 0" }}>
                    {analyticsMetrics.total_orders.value}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 700 }}>
                    {analyticsMetrics.completed_orders.value} fulfilled • {analyticsMetrics.cancellation_rate}% cancel rate
                  </div>
                </div>

                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    AVERAGE ORDER VALUE
                    <BarChart3 size={16} color="#0284c7" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#0284c7", margin: "4px 0" }}>
                    BDT {analyticsMetrics.avg_order_value}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>Per completed trade</div>
                </div>

                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    PRICE NEGOTIATION SUCCESS
                    <Handshake size={16} color="#d97706" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#d97706", margin: "4px 0" }}>
                    {analyticsMetrics.negotiations.success_rate}%
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                    {analyticsMetrics.negotiations.accepted} accepted of {analyticsMetrics.negotiations.total} offers
                  </div>
                </div>

                <div style={{ background: "#fff", padding: "1.25rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#6b7280", fontSize: "0.8rem", fontWeight: 700 }}>
                    NEW REGISTRATIONS
                    <Users size={16} color="#7c3aed" />
                  </div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#7c3aed", margin: "4px 0" }}>
                    {analyticsMetrics.new_registrations.value}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                    +{analyticsMetrics.new_registrations.new_buyers} buyers, +{analyticsMetrics.new_registrations.new_gardeners} growers
                  </div>
                </div>
              </div>

              {/* 10 INTERACTIVE VISUAL CHARTS (STEP 3) */}
              {analyticsCharts && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem", marginBottom: "2rem" }}>
                  <RevenueTrendChart rows={analyticsCharts.revenueTimeline} />
                  <StatusBreakdown rows={analyticsCharts.statusBreakdown} />

                  <ProductRanking title="Top products by quantity sold" subtitle="Sales volume ranking with revenue for each product" rows={analyticsCharts.topProductsByQuantity} mode="quantity" icon={Sprout} />
                  <ProductRanking title="Top products by revenue" subtitle="Completed sales value with quantity sold for each product" rows={analyticsCharts.topProducts} mode="revenue" color="#2871b8" icon={DollarSign} />
                  <GrowerRanking title="Top rooftop growers by sales count" subtitle="Ranked by completed orders; revenue shown for each grower" rows={analyticsCharts.topGardenersByOrders} mode="sales" icon={Users} />
                  <GrowerRanking title="Top rooftop growers by revenue" subtitle="Ranked by gross sales; completed order count shown too" rows={analyticsCharts.topGardeners} mode="revenue" color="#2871b8" icon={DollarSign} />

                  <RankedBars title="Category performance" subtitle="Revenue mix by produce category" rows={analyticsCharts.categoryPerformance} labelKey="category" valueKey="total_revenue" color="#7a52b3" icon={BarChart3} />

                  {/* Chart 6: Neighborhood Sales Comparison */}
                  <div style={{ background: "#fff", padding: "1.5rem", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
                    <h3 style={{ margin: "0 0 1rem", fontSize: "1.05rem", fontWeight: 800, color: "#111827" }}>
                      6. Neighborhood Sales Comparison
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {analyticsCharts.neighborhoodSales.map((n, idx) => (
                        <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0" }}>
                          <span style={{ fontWeight: 600, fontSize: "0.85rem" }}>📍 {n.neighborhood}</span>
                          <span style={{ fontWeight: 800, color: "#1e7040" }}>BDT {Number(n.total_sales).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Chart 7: Monthly Sales Trend (12 Months) */}
                  <div style={analyticsPanel}>
                    <h3 style={{ margin: "0 0 1rem", fontSize: "1.05rem", fontWeight: 800, color: "#111827" }}>
                      Monthly sales pulse
                    </h3>
                    <p style={{ margin: "-8px 0 16px", color: "#718078", fontSize: ".77rem" }}>A quick view of demand momentum</p>
                    <div style={{ display: "flex", alignItems: "flex-end", gap: "8px", height: "160px", borderBottom: "1px solid #dfe8e0", paddingBottom: 22 }}>
                      {analyticsCharts.monthlyComparison.map((m, idx) => (
                        <div key={idx} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                          <strong style={{ fontSize: ".65rem", color: "#2871b8", marginBottom: 4 }}>{formatCompactMoney(m.sales)}</strong>
                          <div title={`${m.month_label}: ${formatCompactMoney(m.sales)}`} style={{ width: "100%", maxWidth: 34, height: `${Math.max(8, (Number(m.sales) / Math.max(1, ...analyticsCharts.monthlyComparison.map((item) => Number(item.sales) || 0))) * 100)}%`, background: "linear-gradient(180deg, #2871b8, #9bc4e8)", borderRadius: "7px 7px 2px 2px" }} />
                          <div style={{ fontSize: "0.65rem", color: "#6b7280", marginTop: "4px" }}>{m.month_label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: ORDER MONITORING (STEP 6) */}
      {activeTab === "orders" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>All Platform Orders</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280", textAlign: "left" }}>
                  <th style={{ padding: "8px" }}>Order #</th>
                  <th style={{ padding: "8px" }}>Buyer</th>
                  <th style={{ padding: "8px" }}>Gardener</th>
                  <th style={{ padding: "8px" }}>Total</th>
                  <th style={{ padding: "8px" }}>Commission</th>
                  <th style={{ padding: "8px" }}>Fulfillment</th>
                  <th style={{ padding: "8px" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.order_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "8px", fontWeight: 700 }}>{o.order_number}</td>
                    <td style={{ padding: "8px" }}>{o.buyer_name}</td>
                    <td style={{ padding: "8px" }}>{o.gardener_name}</td>
                    <td style={{ padding: "8px", fontWeight: 700, color: "#1e7040" }}>BDT {o.total_amount}</td>
                    <td style={{ padding: "8px", color: "#166534" }}>BDT {o.platform_commission_amount || 0}</td>
                    <td style={{ padding: "8px" }}>Self pickup</td>
                    <td style={{ padding: "8px" }}>
                      <span style={{ background: "#eaf6ee", color: "#1e7040", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>
                        {o.order_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DISPUTES & RESOLUTION (STEP 9) */}
      {activeTab === "disputes" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>Dispute Complaints & Mediation</h2>
          {disputes.length === 0 ? (
            <p style={{ textAlign: "center", color: "#6b7280", padding: "2rem" }}>No active disputes reported.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {disputes.map((disp) => (
                <div key={disp.dispute_id} style={{ border: "1px solid #fecaca", background: "#fef2f2", borderRadius: "10px", padding: "1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "1rem", color: "#991b1b" }}>
                      Dispute #{disp.dispute_id} • Order #{disp.order_number}
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "#4b5563", marginTop: "2px" }}>
                      Raised by: <strong>{disp.buyer_name}</strong> against <strong>{disp.gardener_name}</strong>
                    </div>
                    <div style={{ fontSize: "0.85rem", marginTop: "4px" }}>
                      Category: <strong>{disp.reason}</strong> | Details: {disp.details}
                    </div>
                  </div>
                  <button
                    onClick={() => setResolveModal({ open: true, dispute: disp, status: "resolved", resolution: "", refundAmount: String(disp.confirmed_payment_amount || disp.total_amount) })}
                    style={{ background: "#dc2626", color: "#fff", border: "none", padding: "6px 14px", borderRadius: "6px", fontWeight: 700, cursor: "pointer", fontSize: "0.85rem" }}
                  >
                    Resolve / Refund
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: USER TRUST VERIFICATIONS (STEP 10) */}
      {activeTab === "verifications" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>Grower Rooftop & ID Verifications</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280", textAlign: "left" }}>
                  <th style={{ padding: "8px" }}>User</th>
                  <th style={{ padding: "8px" }}>Verification Type</th>
                  <th style={{ padding: "8px" }}>Status</th>
                  <th style={{ padding: "8px" }}>Date</th>
                  <th style={{ padding: "8px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {verifications.map((v) => (
                  <tr key={v.verification_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "8px", fontWeight: 700 }}>{v.full_name} ({v.email})</td>
                    <td style={{ padding: "8px", textTransform: "uppercase" }}>{v.verification_type.replace('_', ' ')}</td>
                    <td style={{ padding: "8px" }}>
                      <span style={{ background: v.status === "verified" ? "#dcfce7" : "#fef3c7", color: v.status === "verified" ? "#166534" : "#92400e", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>
                        {v.status}
                      </span>
                    </td>
                    <td style={{ padding: "8px" }}>{new Date(v.created_at).toLocaleDateString()}</td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {v.status !== "verified" && (
                        <button
                          onClick={() => handleReviewVerification(v.verification_id, "verified")}
                          style={{ background: "#16a34a", color: "#fff", border: "none", padding: "4px 10px", borderRadius: "6px", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer", marginRight: "6px" }}
                        >
                          Verify Badge
                        </button>
                      )}
                      {v.status !== "rejected" && (
                        <button
                          onClick={() => handleReviewVerification(v.verification_id, "rejected")}
                          style={{ background: "#fee2e2", color: "#dc2626", border: "none", padding: "4px 10px", borderRadius: "6px", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
                        >
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: PROMOTIONS & COUPONS (STEP 12) */}
      {activeTab === "coupons" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>Promotion & Growth Coupons</h2>

          {/* Create Coupon Form */}
          <form onSubmit={handleCreateCoupon} style={{ background: "#f8fafc", padding: "1.25rem", borderRadius: "10px", border: "1px solid #e2e8f0", marginBottom: "1.5rem" }}>
            <h4 style={{ margin: "0 0 1rem", fontSize: "0.95rem", fontWeight: 700 }}>Create New Promo Code</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginBottom: "1rem" }}>
              <input
                type="text"
                required
                placeholder="Coupon Code (e.g. AGRI20)"
                value={newCoupon.coupon_code}
                onChange={(e) => setNewCoupon({ ...newCoupon, coupon_code: e.target.value.toUpperCase() })}
                style={{ padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
              />
              <select
                value={newCoupon.discount_type}
                onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })}
                style={{ padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "#fff" }}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed BDT Amount</option>
              </select>
              <input
                type="number"
                step="any"
                required
                placeholder="Discount Value"
                value={newCoupon.discount_value}
                onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: e.target.value })}
                style={{ padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
              />
              <input
                type="number"
                step="any"
                placeholder="Min Spend (BDT)"
                value={newCoupon.min_purchase_amount}
                onChange={(e) => setNewCoupon({ ...newCoupon, min_purchase_amount: e.target.value })}
                style={{ padding: "0.55rem", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.85rem" }}
              />
            </div>
            <button
              type="submit"
              style={{ background: "#1e7040", color: "#fff", border: "none", padding: "0.55rem 1.25rem", borderRadius: "6px", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer" }}
            >
              Publish Coupon
            </button>
          </form>

          {/* Coupons List */}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280", textAlign: "left" }}>
                  <th style={{ padding: "8px" }}>Code</th>
                  <th style={{ padding: "8px" }}>Discount</th>
                  <th style={{ padding: "8px" }}>Min Spend</th>
                  <th style={{ padding: "8px" }}>Times Used</th>
                  <th style={{ padding: "8px" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c.coupon_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "8px", fontWeight: 800, color: "#1e7040" }}>{c.coupon_code}</td>
                    <td style={{ padding: "8px" }}>
                      {c.discount_type === "percentage" ? `${c.discount_value}%` : `BDT ${c.discount_value}`}
                    </td>
                    <td style={{ padding: "8px" }}>BDT {c.min_purchase_amount || 0}</td>
                    <td style={{ padding: "8px" }}>{c.times_used} times</td>
                    <td style={{ padding: "8px" }}>
                      <span style={{ background: c.is_active ? "#dcfce7" : "#fee2e2", color: c.is_active ? "#166534" : "#991b1b", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: PRODUCT MODERATION */}
      {activeTab === "products" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>Produce Listings Moderation</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280", textAlign: "left" }}>
                  <th style={{ padding: "8px" }}>Crop Name</th>
                  <th style={{ padding: "8px" }}>Gardener</th>
                  <th style={{ padding: "8px" }}>Category</th>
                  <th style={{ padding: "8px" }}>Price</th>
                  <th style={{ padding: "8px" }}>Stock</th>
                  <th style={{ padding: "8px", textAlign: "right" }}>Moderation</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.product_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "8px", fontWeight: 700 }}>{p.product_name}</td>
                    <td style={{ padding: "8px" }}>{p.gardener_name}</td>
                    <td style={{ padding: "8px", textTransform: "capitalize" }}>{p.category}</td>
                    <td style={{ padding: "8px", color: "#1e7040", fontWeight: 700 }}>BDT {p.price}</td>
                    <td style={{ padding: "8px" }}>{p.quantity_available} {p.unit}</td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      <button
                        onClick={() => handleModerateProduct(p.product_id)}
                        style={{ background: "#fee2e2", color: "#dc2626", border: "none", padding: "4px 8px", borderRadius: "6px", fontSize: "0.75rem", cursor: "pointer", fontWeight: 700 }}
                      >
                        Remove Listing
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 8: USER MANAGEMENT */}
      {activeTab === "users" && (
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", padding: "1.5rem" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "1rem" }}>User Accounts</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", color: "#6b7280", textAlign: "left" }}>
                  <th style={{ padding: "8px" }}>Name</th>
                  <th style={{ padding: "8px" }}>Email</th>
                  <th style={{ padding: "8px" }}>Role</th>
                  <th style={{ padding: "8px" }}>Status</th>
                  <th style={{ padding: "8px", textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.user_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "8px", fontWeight: 700 }}>{u.full_name}</td>
                    <td style={{ padding: "8px" }}>{u.email}</td>
                    <td style={{ padding: "8px", textTransform: "capitalize" }}>{u.role}</td>
                    <td style={{ padding: "8px" }}>
                      <span style={{ background: u.account_status === "active" ? "#dcfce7" : "#fee2e2", color: u.account_status === "active" ? "#166534" : "#991b1b", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>
                        {u.account_status}
                      </span>
                    </td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      <button
                        onClick={() => handleToggleUserStatus(u.user_id, u.account_status)}
                        style={{ background: u.account_status === "active" ? "#fee2e2" : "#dcfce7", color: u.account_status === "active" ? "#dc2626" : "#166534", border: "none", padding: "4px 8px", borderRadius: "6px", fontSize: "0.75rem", cursor: "pointer", fontWeight: 700 }}
                      >
                        {u.account_status === "active" ? "Suspend" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Resolve Dispute Modal (Step 9) */}
      {resolveModal.open && resolveModal.dispute && (
        <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "1rem" }}>
          <div style={{ background: "#fff", borderRadius: "14px", maxWidth: "480px", width: "100%", padding: "2rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.2rem", fontWeight: 800 }}>Mediate Dispute Resolution</h3>
            <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: "1rem" }}>
              Dispute #{resolveModal.dispute.dispute_id} • Order #{resolveModal.dispute.order_number}
            </p>

            <form onSubmit={handleResolveDispute}>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Resolution Decision *
                </label>
                <select
                  value={resolveModal.status}
                  onChange={(e) => setResolveModal({ ...resolveModal, status: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                >
                  <option value="resolved">Resolved (No Refund / Replaced)</option>
                  <option value="refunded">Approved Refund</option>
                  <option value="rejected">Dismiss Dispute</option>
                </select>
              </div>

              {resolveModal.status === "refunded" && (
                <div style={{ marginBottom: "1rem" }}>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    Full confirmed payment (BDT) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={resolveModal.refundAmount}
                    onChange={(e) => setResolveModal({ ...resolveModal, refundAmount: e.target.value })}
                    style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                  />
                </div>
              )}

              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Resolution Notes *
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Explain resolution..."
                  value={resolveModal.resolution}
                  onChange={(e) => setResolveModal({ ...resolveModal, resolution: e.target.value })}
                  style={{ width: "100%", padding: "0.6rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                />
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setResolveModal({ open: false, dispute: null, status: "resolved", resolution: "", refundAmount: "" })}
                  style={{ background: "#f3f4f6", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 600, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ background: "#1e7040", color: "#fff", border: "none", padding: "0.6rem 1.2rem", borderRadius: "8px", fontWeight: 700, cursor: "pointer" }}
                >
                  Apply Resolution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
