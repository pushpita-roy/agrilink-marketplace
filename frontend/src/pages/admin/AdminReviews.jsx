import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import AdminPageWrapper from "./AdminPageWrapper";
import { Star } from "lucide-react";

export default function AdminReviews() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/reviews/admin/all")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load reviews.");
        if (isMounted) setReviews(response.data.data || []);
      })
      .catch((requestError) => { if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load reviews."); })
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, []);

  const setVisibility = async (review, status) => {
    const reason = status === "hidden" ? window.prompt("Reason for hiding this review:") : "";
    if (reason === null) return;
    if (status === "hidden" && !reason.trim()) {
      setError("A moderation reason is required.");
      return;
    }
    setBusyId(review.review_id);
    setError("");
    try {
      await axiosClient.put("/reviews/admin/" + review.review_id + "/moderate", { status, reason });
      setReviews((current) => current.map((item) => item.review_id === review.review_id
        ? { ...item, moderation_status: status, moderation_reason: status === "hidden" ? reason.trim() : null }
        : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update review visibility.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminPageWrapper title="Review Moderation" icon={<Star size={22} color="#d97706" />} loading={loading} error={error}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {reviews.map((review) => (
          <article key={review.review_id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong>{review.reviewer_name}</strong> reviewed <strong>{review.reviewee_name}</strong>
                <div style={{ color: "#6b7280", fontSize: "0.82rem", marginTop: 3 }}>
                  Order #{review.order_id} · {review.product_name || "Order review"} · {review.reviewer_role} → {review.reviewee_role} · {new Date(review.created_at).toLocaleString()}
                </div>
              </div>
              <div style={{ fontWeight: 700, color: "#b45309" }}>{review.rating} / 5 · {review.moderation_status}</div>
            </div>
            {review.review_text && <p style={{ color: "#374151", whiteSpace: "pre-wrap", margin: "10px 0" }}>{review.review_text}</p>}
            {review.moderation_reason && <p style={{ color: "#991b1b", fontSize: "0.84rem", margin: "8px 0" }}>Moderation reason: {review.moderation_reason}</p>}
            <button type="button" disabled={busyId === review.review_id} onClick={() => setVisibility(review, review.moderation_status === "hidden" ? "visible" : "hidden")} style={{ background: review.moderation_status === "hidden" ? "#166534" : "#b91c1c", color: "#fff", border: 0, borderRadius: 6, padding: "7px 11px", fontWeight: 700, cursor: "pointer" }}>
              {busyId === review.review_id ? "Saving…" : review.moderation_status === "hidden" ? "Restore review" : "Hide review"}
            </button>
          </article>
        ))}
        {reviews.length === 0 && <p style={{ color: "#6b7280", textAlign: "center", padding: 28 }}>No reviews found.</p>}
      </div>
    </AdminPageWrapper>
  );
}
