import { useEffect, useState } from "react";
import { Flag } from "lucide-react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";

const statuses = ["pending", "reviewed", "resolved", "dismissed"];
const cellStyle = { padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", verticalAlign: "top", fontSize: "0.88rem" };

export default function AdminReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState("");

  const loadReports = async () => {
    const response = await axiosClient.get("/reports");
    if (!response.data.success) throw new Error(response.data.message || "Could not load reports.");
    setReports(response.data.data || []);
  };

  useEffect(() => {
    let active = true;
    axiosClient.get("/reports")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load reports.");
        if (active) setReports(response.data.data || []);
      })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.message || requestError.message || "Could not load reports."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateStatus = async (reportId, status) => {
    setUpdatingId(reportId);
    setError("");
    try {
      await axiosClient.put(`/reports/${reportId}/status`, { status });
      await loadReports();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not update report.");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <AdminPageWrapper title="User Reports" icon={<Flag size={22} color="#16a34a" />} loading={loading} error={loading || reports.length ? "" : error}>
      {error && reports.length > 0 && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", borderRadius: 8, padding: 12 }}>{error}</p>}
      <div style={{ overflowX: "auto", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
        <table style={{ width: "100%", minWidth: 950, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}><tr>{["Submitted", "Reporter", "Target", "Reason / Details", "Status", "Update"].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
          <tbody>{reports.map((report) => (
            <tr key={report.report_id}>
              <td style={cellStyle}>{new Date(report.created_at).toLocaleString()}</td>
              <td style={cellStyle}>{report.reporter_name || `User #${report.reporter_user_id}`}</td>
              <td style={cellStyle}>{report.product_name || report.reported_user_name || (report.product_id ? `Product #${report.product_id}` : `User #${report.reported_user_id}`)}</td>
              <td style={{ ...cellStyle, maxWidth: 340, overflowWrap: "anywhere" }}><strong>{report.reason}</strong>{report.description && <p style={{ whiteSpace: "pre-wrap", margin: "5px 0 0", color: "#4b5563" }}>{report.description}</p>}</td>
              <td style={cellStyle}>{report.report_status}</td>
              <td style={cellStyle}>
                <select aria-label={`Status for report ${report.report_id}`} value={report.report_status} disabled={updatingId === report.report_id} onChange={(event) => updateStatus(report.report_id, event.target.value)} style={{ padding: 7, border: "1px solid #cbd5e1", borderRadius: 6 }}>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </td>
            </tr>
          ))}{reports.length === 0 && <tr><td style={{ ...cellStyle, textAlign: "center", color: "#64748b" }} colSpan={6}>No reports have been submitted.</td></tr>}</tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}
