import { useEffect, useState } from "react";
import axiosClient from "../../api/axiosClient";
import { Star } from "lucide-react";

export default function GardenerReviews() {
  const [reviews, setReviews] = useState([]);
  const [replyValues, setReplyValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/reviews/mine")
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load reviews.");
        if (isMounted) setReviews(response.data.data || []);
      })
      .catch((requestError) => {
        if (isMounted) setError(requestError.response?.data?.message || requestError.message || "Could not load reviews.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const saveReply = async (event, reviewId) => {
    event.preventDefault();
    setSavingId(reviewId);
    setError("");
    try {
      await axiosClient.put("/reviews/" + reviewId + "/reply", {
        reply_text: replyValues[reviewId] || "",
      });
      const replyText = (replyValues[reviewId] || "").trim();
      setReviews((current) => current.map((review) =>
        review.review_id === reviewId
          ? { ...review, reply_text: replyText, reply_updated_at: new Date().toISOString() }
          : review,
      ));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not save your reply.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div style={{ maxWidth: 900, margin: "2rem auto", padding: "0 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <Star size={22} color="#16a34a" fill="#16a34a" />
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111827" }}>Reviews Received</h1>
      </div>
      {error && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>{error}</p>}
      {loading ? <p style={{ color: "#6b7280" }}>Loading…</p> : reviews.length === 0 ? (
        <p style={{ color: "#6b7280", textAlign: "center", padding: "3rem 0" }}>No reviews yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {reviews.map((review) => (
            <article key={review.review_id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: "16px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                <div style={{ fontWeight: 700, color: "#111827" }}>{review.buyer_name || "Buyer"}</div>
                <div aria-label={"Rating: " + review.rating + " out of 5"} style={{ display: "flex", gap: 2 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} size={14} color="#f59e0b" fill={star <= review.rating ? "#f59e0b" : "none"} />
                  ))}
                </div>
              </div>
              {review.review_text && <p style={{ color: "#374151", fontSize: "0.9rem", lineHeight: 1.5 }}>{review.review_text}</p>}
              <div style={{ marginTop: 8, fontSize: "0.78rem", color: "#9ca3af" }}>
                {review.product_name ? review.product_name + " · " : ""}
                {new Date(review.created_at).toLocaleDateString()}
              </div>
              <form onSubmit={(event) => saveReply(event, review.review_id)} style={{ marginTop: 14 }}>
                <label htmlFor={"reply-" + review.review_id} style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: 5 }}>
                  Your reply
                </label>
                <textarea
                  id={"reply-" + review.review_id}
                  rows={3}
                  maxLength={5000}
                  value={replyValues[review.review_id] ?? review.reply_text ?? ""}
                  onChange={(event) => setReplyValues((current) => ({ ...current, [review.review_id]: event.target.value }))}
                  style={{ width: "100%", padding: 10, border: "1px solid #d1d5db", borderRadius: 8, resize: "vertical" }}
                />
                <button
                  type="submit"
                  disabled={savingId === review.review_id}
                  style={{ marginTop: 8, background: "#166534", color: "#fff", border: 0, borderRadius: 7, padding: "8px 14px", fontWeight: 700, cursor: "pointer" }}
                >
                  {savingId === review.review_id ? "Saving…" : review.reply_text ? "Update reply" : "Reply"}
                </button>
              </form>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
