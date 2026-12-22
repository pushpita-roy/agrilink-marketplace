import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { Star, Users } from "lucide-react";

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [gardenerSort, setGardenerSort] = useState("newest");
  const [error, setError] = useState("");

  useEffect(() => {
    axiosClient.get("/users/admin/all")
      .then(r => setUsers(r.data.data || r.data.users || []))
      .catch((requestError) => setError(requestError.response?.data?.message || "Could not load users."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = users.filter(u =>
    (!roleFilter || u.role === roleFilter) &&
    (!search || u.full_name?.toLowerCase().includes(search.toLowerCase()) || u.email?.toLowerCase().includes(search.toLowerCase()))
  );

  if (gardenerSort !== "newest") {
    filtered.sort((left, right) => {
      const leftCount = Number(left.gardener_review_count) || 0;
      const rightCount = Number(right.gardener_review_count) || 0;
      if ((leftCount > 0) !== (rightCount > 0)) return leftCount > 0 ? -1 : 1;
      if (gardenerSort === "rating-high") {
        return (Number(right.gardener_rating) || 0) - (Number(left.gardener_rating) || 0) || rightCount - leftCount;
      }
      if (gardenerSort === "rating-low") {
        return (Number(left.gardener_rating) || 0) - (Number(right.gardener_rating) || 0) || rightCount - leftCount;
      }
      return rightCount - leftCount || (Number(right.gardener_rating) || 0) - (Number(left.gardener_rating) || 0);
    });
  }

  const badge = { buyer: { bg: "#f3f4f6", color: "#374151" }, gardener: { bg: "#dcfce7", color: "#16a34a" }, admin: { bg: "#fef3c7", color: "#d97706" } };

  return (
    <AdminPageWrapper title="User Management" icon={<Users size={22} color="#16a34a" />} loading={loading} error={error}>
      <div style={{ display: "flex", gap: 10, marginBottom: "1rem", flexWrap: "wrap" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email…" style={{ flex: 1, minWidth: 200, padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: "0.9rem" }} />
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} style={{ padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: "0.9rem", background: "#fff" }}>
          <option value="">All Roles</option>
          <option value="buyer">Buyer</option>
          <option value="gardener">Gardener</option>
          <option value="admin">Admin</option>
        </select>
        <select aria-label="Sort gardeners by rating" value={gardenerSort} onChange={e => setGardenerSort(e.target.value)} style={{ padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: 8, fontSize: "0.9rem", background: "#fff" }}>
          <option value="newest">Newest Users</option>
          <option value="rating-high">Highest Rated Gardeners</option>
          <option value="rating-low">Lowest Rated Gardeners</option>
          <option value="reviews">Most Gardener Reviews</option>
        </select>
      </div>
      <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflowX: "auto" }}>
        <table style={{ width: "100%", minWidth: 790, borderCollapse: "collapse" }}>
          <thead style={{ background: "#f9fafb" }}>
            <tr>{["#","Name","Email","Role","Rating","Status","Joined"].map(h => (
              <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: "0.8rem", fontWeight: 700, color: "#6b7280", borderBottom: "1px solid #e5e7eb" }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.user_id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                <td style={{ padding: "10px 14px", color: "#9ca3af", fontSize: "0.82rem" }}>{u.user_id}</td>
                <td style={{ padding: "10px 14px", fontWeight: 700, color: "#111827" }}>{u.full_name}</td>
                <td style={{ padding: "10px 14px", color: "#6b7280", fontSize: "0.85rem" }}>{u.email}</td>
                <td style={{ padding: "10px 14px" }}>
                  <span style={{ ...(badge[u.role] || {}), padding: "2px 10px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700 }}>{u.role}</span>
                </td>
                <td style={{ padding: "10px 14px", whiteSpace: "nowrap" }}>
                  {u.role !== "gardener" ? (
                    <span style={{ color: "#9ca3af" }}>—</span>
                  ) : Number(u.gardener_review_count) > 0 ? (
                    <div>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#92400e", fontWeight: 700, fontSize: "0.84rem" }}>
                        <Star size={14} fill="#f59e0b" color="#f59e0b" /> {Number(u.gardener_rating).toFixed(2)} / 5
                      </span>
                      <div style={{ color: "#6b7280", fontSize: "0.75rem" }}>{u.gardener_review_count} verified review{Number(u.gardener_review_count) === 1 ? "" : "s"}</div>
                    </div>
                  ) : (
                    <span style={{ color: "#6b7280", fontSize: "0.82rem" }}>Not rated yet</span>
                  )}
                </td>
                <td style={{ padding: "10px 14px" }}>
                  <span style={{ color: u.account_status === "active" ? "#16a34a" : "#dc2626", fontWeight: 700, fontSize: "0.82rem" }}>{u.account_status}</span>
                </td>
                <td style={{ padding: "10px 14px", color: "#9ca3af", fontSize: "0.8rem" }}>{new Date(u.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={7} style={{ padding: "2rem", textAlign: "center", color: "#9ca3af" }}>No users found.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminPageWrapper>
  );
}

