/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect, useContext } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axiosClient from "../../api/axiosClient";
import { AuthContext } from "../../context/AuthContext";
import {
  MapPin,
  Star,
  ShieldCheck,
  ShoppingBag,
  Plus,
  ArrowLeft,
  Calendar,
  MessageSquare,
  Flag,
} from "lucide-react";
import ReportModal from "../../components/ReportModal";

export default function GardenerPublicProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useContext(AuthContext);

  const [gardener, setGardener] = useState(null);
  const [products, setProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewText, setReviewText] = useState("");
  const [rating, setRating] = useState(5);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [eligibleOrders, setEligibleOrders] = useState([]);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState("");
  const [reviewEligibilityError, setReviewEligibilityError] = useState("");
  const [reviewEligibilityLoading, setReviewEligibilityLoading] = useState(false);
  const [reviewStats, setReviewStats] = useState({ completedOrderCount: 0, reviewedOrderCount: 0 });
  const [isFollowing, setIsFollowing] = useState(false);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get(`/users/gardeners/${id}`);
      if (res.data.success) {
        setGardener(res.data.gardener);
        setProducts(res.data.products);
        setReviews(res.data.reviews);
      }
    } catch (err) {
      console.error("Fetch Gardener Profile Error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    axiosClient.get("/users/gardeners/" + id)
      .then((response) => {
        if (!response.data.success) throw new Error(response.data.message || "Could not load gardener profile.");
        if (isMounted) {
          setGardener(response.data.gardener);
          setProducts(response.data.products || []);
          setReviews(response.data.reviews || []);
        }
      })
      .catch(() => {
        if (isMounted) setGardener(null);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== "buyer") return undefined;

    let isMounted = true;
    setReviewEligibilityLoading(true);
    axiosClient.get("/reviews/eligible/" + id)
      .then((response) => {
        const orders = response.data.data || [];
        const meta = response.data.meta || {};
        if (isMounted) {
          setEligibleOrders(orders);
          setReviewStats({
            completedOrderCount: Number(meta.completedOrderCount ?? orders.length),
            reviewedOrderCount: Number(meta.reviewedOrderCount) || 0,
          });
          setSelectedReviewOrder((current) =>
            orders.some((order) => String(order.order_id) === current)
              ? current
              : String(orders[0]?.order_id || ""),
          );
          setReviewEligibilityError("");
        }
      })
      .catch((error) => {
        if (isMounted) {
          setEligibleOrders([]);
          setReviewEligibilityError(error.response?.data?.message || "Could not check completed orders for review.");
        }
      })
      .finally(() => {
        if (isMounted) setReviewEligibilityLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [id, isAuthenticated, user?.role]);

  useEffect(() => {
    if (loading || window.location.hash !== "#reviews") return;
    window.requestAnimationFrame(() => {
      document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [loading]);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== "buyer") return undefined;
    let isMounted = true;
    axiosClient.get("/follows")
      .then((response) => {
        const followed = response.data.data || [];
        if (isMounted) {
          setIsFollowing(followed.some((gardenerItem) => Number(gardenerItem.gardener_user_id) === Number(id)));
        }
      })
      .catch(() => {
        if (isMounted) setIsFollowing(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id, isAuthenticated, user?.role]);

  const handleAddToCart = async (e, productId) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      alert("Please log in as a buyer to purchase items.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert(user?.role === "admin" ? "Admin accounts cannot place buyer orders." : "Only buyers can purchase produce.");
      return;
    }

    try {
      await axiosClient.post("/orders/cart/add", {
        product_id: productId,
        quantity: 1,
      });
      alert("Added to your basket!");
    } catch (err) {
      alert(err.response?.data?.message || "Could not add to basket.");
    }
  };

  const handleToggleFollow = async () => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert("Only buyers can follow gardeners.");
      return;
    }

    setFollowingBusy(true);
    try {
      if (isFollowing) {
        await axiosClient.delete("/follows/" + id);
        setIsFollowing(false);
      } else {
        await axiosClient.post("/follows/" + id);
        setIsFollowing(true);
      }
    } catch (error) {
      alert(error.response?.data?.message || "Could not update followed gardeners.");
    } finally {
      setFollowingBusy(false);
    }
  };

  const handlePostReview = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      alert("Please sign in to leave a review.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert("Only registered buyers can leave reviews.");
      return;
    }
    if (!selectedReviewOrder) {
      alert("Complete a pickup order with this gardener before leaving a review.");
      return;
    }

    setSubmittingReview(true);
    try {
      const res = await axiosClient.post("/reviews/add", {
        order_id: Number(selectedReviewOrder),
        rating,
        review_text: reviewText,
      });

      if (res.data.success) {
        alert("Review posted successfully! Thank you for supporting local growers.");
        setReviewText("");
        setEligibleOrders((orders) => orders.filter((order) => String(order.order_id) !== selectedReviewOrder));
        setReviewStats((current) => ({ ...current, reviewedOrderCount: current.reviewedOrderCount + 1 }));
        setSelectedReviewOrder("");
        fetchProfile();
      }
    } catch (err) {
      alert(err.response?.data?.message || "Could not post review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: "4rem", color: "#6b7280" }}>
        Loading grower profile...
      </div>
    );
  }

  if (!gardener) {
    return (
      <div style={{ textAlign: "center", padding: "4rem" }}>
        <h2>Grower Profile Not Found</h2>
        <button
          onClick={() => navigate("/explore")}
          style={{
            marginTop: "1rem",
            background: "#1e7040",
            color: "#fff",
            border: "none",
            padding: "0.6rem 1.2rem",
            borderRadius: "8px",
            cursor: "pointer",
          }}
        >
          Explore Marketplace
        </button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "1100px", margin: "2rem auto", padding: "0 1.5rem" }}>
      {/* Back Button */}
      <button
        onClick={() => navigate(-1)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          background: "none",
          border: "none",
          color: "#6b7280",
          fontWeight: 600,
          cursor: "pointer",
          marginBottom: "1.5rem",
        }}
      >
        <ArrowLeft size={18} /> Back
      </button>

      {/* Gardener Header Profile Card */}
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          marginBottom: "2.5rem",
          display: "grid",
          gridTemplateColumns: "auto 1fr auto",
          gap: "2rem",
          alignItems: "center",
        }}
      >
        {/* Avatar */}
        <div
          style={{
            width: "110px",
            height: "110px",
            borderRadius: "50%",
            background: "linear-gradient(135deg, #eaf6ee 0%, #c8e6c9 100%)",
            color: "#1e7040",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "2.5rem",
            fontWeight: 800,
            border: "4px solid #fff",
            boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
          }}
        >
          {gardener.profile_image ? (
            <img
              src={gardener.profile_image}
              alt={`${gardener.full_name || "Gardener"} profile`}
              style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
            />
          ) : (
            gardener.full_name?.charAt(0) || "🌿"
          )}
        </div>

        {/* Bio & Details */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
            <h1 style={{ fontSize: "1.85rem", fontWeight: 800, color: "#1f2937", margin: 0 }}>
              {gardener.full_name}
            </h1>
            <span
              style={{
                background: "#eaf6ee",
                color: "#1e7040",
                padding: "3px 10px",
                borderRadius: "12px",
                fontSize: "0.75rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <ShieldCheck size={14} /> Verified Rooftop Grower
            </span>
          </div>

          <p style={{ color: "#4b5563", fontSize: "0.95rem", lineHeight: 1.5, marginBottom: "0.75rem" }}>
            {gardener.gardening_bio ||
              "Passionate urban rooftop gardener cultivating seasonal chemical-free produce for neighbors."}
          </p>

          <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap", fontSize: "0.85rem", color: "#6b7280" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <MapPin size={15} color="#1e7040" /> {gardener.general_area || "Dhaka"}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <Star size={15} color="#f59e0b" fill={gardener.totalReviews > 0 ? "#f59e0b" : "none"} />
              {gardener.totalReviews > 0 ? `${Number(gardener.avgRating).toFixed(1)} (${gardener.totalReviews} buyer ratings)` : "No ratings yet"}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <Calendar size={15} /> Member since {new Date(gardener.created_at).getFullYear()}
            </span>
          </div>

          {gardener.pickup_information && (
            <div
              style={{
                marginTop: "1rem",
                background: "#f9fafb",
                padding: "0.6rem 0.9rem",
                borderRadius: "8px",
                border: "1px solid #e5e7eb",
                fontSize: "0.85rem",
                color: "#374151",
              }}
            >
              📍 <strong>Designated Pickup Spot:</strong> {gardener.pickup_information}
            </div>
          )}
          {user?.role === "buyer" && (
            <button
              type="button"
              onClick={handleToggleFollow}
              disabled={followingBusy}
              aria-pressed={isFollowing}
              style={{ marginTop: "1rem", background: isFollowing ? "#f3f4f6" : "#1e7040", color: isFollowing ? "#374151" : "#fff", border: "none", padding: "0.6rem 1rem", borderRadius: 8, fontWeight: 700, cursor: followingBusy ? "wait" : "pointer" }}
            >
              {isFollowing ? "Following gardener" : "Follow gardener"}
            </button>
          )}
          {(!isAuthenticated || Number(user?.userId || user?.user_id || user?.id) !== Number(id)) && (
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  navigate("/login");
                  return;
                }
                setShowReportModal(true);
              }}
              style={{ marginTop: 10, marginLeft: 8, background: "#fff", color: "#92400e", border: "1px solid #fcd34d", padding: "0.6rem 1rem", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}
            >
              <Flag size={15} style={{ verticalAlign: "middle", marginRight: 6 }} /> Report profile
            </button>
          )}
          {showReportModal && <ReportModal target={{ reported_user_id: Number(id) }} targetLabel="this gardener profile" onClose={() => setShowReportModal(false)} />}
        </div>

        {/* Stats Pill */}
        <div
          style={{
            background: "#f9fafb",
            padding: "1.5rem",
            borderRadius: "12px",
            border: "1px solid #e5e7eb",
            textAlign: "center",
            minWidth: "150px",
          }}
        >
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1e7040" }}>
            {products.length}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#6b7280", fontWeight: 600 }}>Active Listings</div>
          {user?.role === "buyer" && Number(user?.userId || user?.user_id || user?.id) !== Number(id) && (
            <button
              type="button"
              onClick={() => navigate(`/chat?userId=${gardener.user_id || id}`)}
              style={{ marginTop: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, background: "#1e7040", color: "#fff", border: 0, borderRadius: 8, padding: "0.65rem 0.9rem", fontWeight: 700, cursor: "pointer" }}
            >
              <MessageSquare size={16} /> Message Gardener
            </button>
          )}
        </div>
      </div>

      {/* Available Produce Section */}
      <div style={{ marginBottom: "3rem" }}>
        <h2 style={{ fontSize: "1.4rem", fontWeight: 800, color: "#1f2937", marginBottom: "1.25rem" }}>
          🌿 Fresh Harvests by {gardener.full_name}
        </h2>

        {products.length === 0 ? (
          <div
            style={{
              background: "#fff",
              borderRadius: "12px",
              border: "1px solid #e5e7eb",
              padding: "3rem 1.5rem",
              textAlign: "center",
              color: "#6b7280",
            }}
          >
            <ShoppingBag size={40} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
            <p style={{ fontWeight: 600 }}>No crops currently in harvest.</p>
            <p style={{ fontSize: "0.85rem" }}>Check back soon as seasonal harvests ripen!</p>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap: "1.5rem",
            }}
          >
            {products.map((p) => (
              <div
                key={p.product_id}
                onClick={() => navigate(`/products/${p.product_id}`)}
                style={{
                  background: "#fff",
                  borderRadius: "14px",
                  border: "1px solid #e5e7eb",
                  padding: "1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                    <span
                      style={{
                        background: "#eaf6ee",
                        color: "#1e7040",
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "capitalize",
                      }}
                    >
                      {p.category}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                      Stock: {p.quantity_available} {p.unit}
                    </span>
                  </div>

                  <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.3rem" }}>
                    {p.product_name}
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.4, marginBottom: "0.75rem" }}>
                    {p.description}
                  </p>
                  <div style={{ fontSize: "0.8rem", color: "#047857", fontWeight: 600, marginBottom: "1rem" }}>
                    🌿 {p.freshness_note || "Chemical-free harvest"}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.75rem" }}>
                    <span style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1e7040" }}>
                      BDT {p.price}{" "}
                      <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 500 }}>/ {p.unit}</span>
                    </span>
                  </div>
                  {user?.role === "admin" || user?.role === "gardener" ? (
                    <button
                      onClick={() => navigate(`/products/${p.product_id}`)}
                      style={{
                        width: "100%",
                        background: "#f3f4f6",
                        color: "#374151",
                        border: "1px solid #d1d5db",
                        padding: "0.65rem",
                        borderRadius: "6px",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                      }}
                    >
                      View Details
                    </button>
                  ) : (
                    <button
                      onClick={(e) => handleAddToCart(e, p.product_id)}
                      style={{
                        width: "100%",
                        background: "#1e7040",
                        color: "#fff",
                        border: "none",
                        padding: "0.65rem",
                        borderRadius: "6px",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        cursor: "pointer",
                      }}
                    >
                      <Plus size={16} /> Add to Basket
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ratings & Verified Buyer Reviews */}
      <div
        id="reviews"
        style={{
          background: "#fff",
          borderRadius: "16px",
          border: "1px solid #e5e7eb",
          padding: "2.5rem",
          marginBottom: "3rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
          <div>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 800, color: "#1f2937" }}>
              ⭐ Neighbor Reviews & Ratings
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.85rem" }}>
              Verified reviews from buyers who have picked up harvests.
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "#f59e0b" }}>
              {gardener.totalReviews > 0 ? `★ ${Number(gardener.avgRating).toFixed(1)}` : <span style={{ fontSize: "0.95rem", color: "#6b7280" }}>Not rated yet</span>}
            </div>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{gardener.totalReviews} verified buyer ratings</div>
          </div>
        </div>

        {/* Existing Reviews List */}
        {reviews.length === 0 ? (
          <p style={{ color: "#6b7280", fontSize: "0.9rem", fontStyle: "italic", marginBottom: "2rem" }}>
            No reviews yet. Be the first neighbor to leave a review after ordering!
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "2rem" }}>
            {reviews.map((r) => (
              <div
                key={r.review_id}
                style={{
                  background: "#f9fafb",
                  borderRadius: "10px",
                  padding: "1rem 1.25rem",
                  border: "1px solid #e5e7eb",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                  <span style={{ fontWeight: 700, color: "#1f2937" }}>{r.buyer_name}</span>
                  <div style={{ color: "#f59e0b" }}>
                    {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}
                  </div>
                </div>
                <p style={{ color: "#4b5563", fontSize: "0.9rem", margin: "4px 0" }}>{r.review_text}</p>
                {r.reply_text && (
                  <div style={{ marginTop: 10, padding: "10px 12px", background: "#f0fdf4", borderRadius: 8, color: "#166534", fontSize: "0.88rem" }}>
                    <strong>Gardener reply:</strong> {r.reply_text}
                  </div>
                )}
                <span style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
                  {new Date(r.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Verified buyer review form */}
        {user?.role === "buyer" && isAuthenticated && (
          <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: "1.5rem" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.75rem" }}>
              Rate this gardener
            </h3>
            {reviewEligibilityError && <p role="alert" style={{ color: "#991b1b" }}>{reviewEligibilityError}</p>}
            {reviewEligibilityError ? null : reviewEligibilityLoading ? (
              <p style={{ color: "#6b7280", fontSize: "0.9rem" }}>Checking completed pickup orders…</p>
            ) : eligibleOrders.length === 0 ? (
              <p style={{ color: "#6b7280", fontSize: "0.9rem" }}>
                {reviewStats.completedOrderCount > 0
                  ? `You have reviewed all ${reviewStats.completedOrderCount} completed pickup order${reviewStats.completedOrderCount === 1 ? "" : "s"} with this gardener.`
                  : "Complete a pickup order with this gardener before leaving a verified rating."}
              </p>
            ) : <form onSubmit={handlePostReview} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label htmlFor="review-order" style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Completed order:
                </label>
                <select
                  id="review-order"
                  required
                  value={selectedReviewOrder}
                  onChange={(event) => setSelectedReviewOrder(event.target.value)}
                  style={{ padding: "0.5rem 1rem", borderRadius: "6px", border: "1px solid #d1d5db" }}
                >
                  {eligibleOrders.map((order) => (
                    <option key={order.order_id} value={order.order_id}>
                      Order #{order.order_number}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Your rating (1 to 5 stars):
                </label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  style={{ padding: "0.5rem 1rem", borderRadius: "6px", border: "1px solid #d1d5db" }}
                >
                  <option value={5}>⭐⭐⭐⭐⭐ (5 - Exceptional Freshness)</option>
                  <option value={4}>⭐⭐⭐⭐ (4 - Very Good)</option>
                  <option value={3}>⭐⭐⭐ (3 - Good)</option>
                  <option value={2}>⭐⭐ (2 - Average)</option>
                  <option value={1}>⭐ (1 - Needs Improvement)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                  Your Feedback:
                </label>
                <textarea
                  rows="3"
                  required
                  placeholder="Share details about harvest quality, taste, or pickup convenience..."
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", border: "1px solid #d1d5db" }}
                />
              </div>

              <button
                type="submit"
                disabled={submittingReview}
                style={{
                  alignSelf: "flex-start",
                  background: "#1e7040",
                  color: "#fff",
                  border: "none",
                  padding: "0.65rem 1.5rem",
                  borderRadius: "8px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {submittingReview ? "Submitting..." : "Submit Review"}
              </button>
            </form>}
          </div>
        )}
      </div>
    </div>
  );
}

