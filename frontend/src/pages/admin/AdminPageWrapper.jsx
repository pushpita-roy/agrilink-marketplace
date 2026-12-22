// Shared admin page wrapper — used by all admin sub-pages
export default function AdminPageWrapper({ title, icon, children, loading, error }) {
  return (
    <div style={{ maxWidth: 1200, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        {icon}
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827" }}>{title}</h1>
      </div>
      {loading ? <p style={{ color: "#6b7280" }}>Loading…</p> : error ? (
        <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", borderRadius: 8, padding: 12 }}>{error}</p>
      ) : children}
    </div>
  );
}

