import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { Activity } from "lucide-react";

const cellStyle = { padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #f3f4f6", fontSize: "0.84rem", verticalAlign: "top" };

export default function AdminLogs() {
  const [logs, setLogs] = useState([]);
  const [nextBeforeId, setNextBeforeId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");

  const loadLogs = async (beforeId) => {
    const response = await axiosClient.get("/activity-logs", { params: { limit: 100, ...(beforeId ? { before_id: beforeId } : {}) } });
    if (!response.data.success) throw new Error(response.data.message || "Could not load activity logs.");
    setLogs((current) => beforeId ? [...current, ...(response.data.data || [])] : (response.data.data || []));
    setNextBeforeId(response.data.next_before_id || null);
  };

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/activity-logs", { params: { limit: 100 } })
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load activity logs.");
        if (isMounted) {
          setLogs(response.data.data || []);
          setNextBeforeId(response.data.next_before_id || null);
        }
      })
      .catch((requestError) => { if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load activity logs."); })
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, []);

  const loadOlder = async () => {
    if (!nextBeforeId) return;
    setLoadingOlder(true);
    setError("");
    try {
      await loadLogs(nextBeforeId);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not load older activity.");
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <AdminPageWrapper title="Activity Logs" icon={<Activity size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ overflowX: "auto", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10 }}>
        <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}><tr>{["When", "Actor", "Action", "Entity", "Details"].map((heading) => <th key={heading} style={cellStyle}>{heading}</th>)}</tr></thead>
          <tbody>{logs.map((log) => (
            <tr key={log.activity_id}>
              <td style={cellStyle}>{new Date(log.created_at).toLocaleString()}</td>
              <td style={cellStyle}>{log.actor_name || "System"}{log.actor_role ? <div style={{ color: "#6b7280" }}>{log.actor_role}</div> : null}</td>
              <td style={cellStyle}>{log.action}</td>
              <td style={cellStyle}>{log.entity_type || "—"}{log.entity_id ? " #" + log.entity_id : ""}</td>
              <td style={{ ...cellStyle, maxWidth: 420, overflowWrap: "anywhere" }}>{JSON.stringify(log.details || {})}</td>
            </tr>
          ))}{logs.length === 0 && <tr><td colSpan={5} style={{ ...cellStyle, textAlign: "center", color: "#6b7280" }}>No activity has been recorded yet.</td></tr>}</tbody>
        </table>
      </div>
      {nextBeforeId && <button type="button" onClick={loadOlder} disabled={loadingOlder} style={{ marginTop: 14, padding: "9px 14px", background: "#166534", border: 0, borderRadius: 7, color: "#fff", fontWeight: 700, cursor: "pointer" }}>{loadingOlder ? "Loading…" : "Load older activity"}</button>}
    </AdminPageWrapper>
  );
}
