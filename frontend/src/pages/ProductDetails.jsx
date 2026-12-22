import { useState, useEffect, useContext, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { AuthContext } from "../context/AuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { DHAKA_AREAS } from "../constants/locations";
import {
  ShoppingBag,
  ArrowLeft,
  Star,
  UserCheck,
  LayoutDashboard,
  User,
  Sparkles,
  Compass,
  Handshake,
  Award,
  Tag,
  X,
  Heart,
  Flag,
} from "lucide-react";
import ReportModal from "../components/ReportModal";

function isCoordinate(value, minimum, maximum) {
  if (value === null || value === undefined || value === "") return false;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= minimum && coordinate <= maximum;
}

function getPublicDistanceDestination(gardener) {
  if (!gardener || gardener.location_visibility === "hidden") return null;

  if (gardener.location_visibility === "approximate" &&
      isCoordinate(gardener.latitude, -90, 90) && isCoordinate(gardener.longitude, -180, 180)) {
    return {
      latitude: Number(gardener.latitude),
      longitude: Number(gardener.longitude),
      label: "gardener's approximate area",
    };
  }

  const areaName = String(gardener.general_area || "").trim().toLocaleLowerCase();
  const area = DHAKA_AREAS.find((entry) => entry.name.toLocaleLowerCase() === areaName);
  if (area) {
    return {
      latitude: area.lat,
      longitude: area.lng,
      label: `${area.name} neighborhood center`,
    };
  }

  return null;
}

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useContext(AuthContext);
  const { socket } = useRealtime() || {};

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [distanceInfo, setDistanceInfo] = useState(null);
  const [measuringDistance, setMeasuringDistance] = useState(false);
  const [distanceError, setDistanceError] = useState("");
  const [isInWishlist, setIsInWishlist] = useState(false);
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  // Negotiation Modal State
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [offeredPrice, setOfferedPrice] = useState("");
  const [offeredQuantity, setOfferedQuantity] = useState(1);
  const [offerMessage, setOfferMessage] = useState("");
  const [offerSubmitting, setOfferSubmitting] = useState(false);
  const [offerFeedback, setOfferFeedback] = useState(null);

  const measureDistance = useCallback(async (targetProd) => {
    const destination = getPublicDistanceDestination(targetProd);
    setDistanceInfo(null);
    setDistanceError("");
    if (!destination) {
      setDistanceError(targetProd?.location_visibility === "hidden"
        ? "This gardener keeps their neighborhood private, so distance is unavailable."
        : "This gardener has not shared a public neighborhood for distance estimates.");
      return;
    }

    setMeasuringDistance(true);
    try {
      let origin = null;
      let originLabel = "";
      if (navigator.geolocation) {
        try {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              maximumAge: 60_000,
              timeout: 12_000,
            });
          });
          origin = { latitude: position.coords.latitude, longitude: position.coords.longitude };
          originLabel = "your device GPS";
        } catch {
          // Use a clearly labeled approximate IP location when GPS is denied or unavailable.
        }
      }

      if (!origin) {
        const geoRes = await axiosClient.get("/external/geolocation");
        const latitude = Number(geoRes.data?.latitude);
        const longitude = Number(geoRes.data?.longitude);
        if (!geoRes.data?.success || !isCoordinate(latitude, -90, 90) || !isCoordinate(longitude, -180, 180)) {
          throw new Error("Could not determine your location. Allow location access and try again.");
        }
        origin = { latitude, longitude };
        originLabel = ["default", "fallback"].includes(geoRes.data.source)
          ? "Dhaka fallback estimate (GPS unavailable)"
          : "approximate IP location";
      }

      const distRes = await axiosClient.get("/external/distance", {
        params: {
          origin_lat: origin.latitude,
          origin_lng: origin.longitude,
          dest_lat: destination.latitude,
          dest_lng: destination.longitude,
        },
      });
      if (!distRes.data?.success) {
        throw new Error(distRes.data?.message || "Could not calculate distance.");
      }
      setDistanceInfo({
        ...distRes.data,
        origin_label: originLabel,
        destination_label: destination.label,
      });
    } catch (error) {
      console.error("Distance measurement error:", error);
      setDistanceError(error.response?.data?.message || error.message || "Could not calculate distance. Try again.");
    } finally {
      setMeasuringDistance(false);
    }
  }, []);

  useEffect(() => {
    const fetchProductDetails = async () => {
      setLoading(true);
      try {
        const res = await axiosClient.get(`/products/${id}`);
        const prodData = res.data.product || res.data.data;
        if (res.data.success && prodData) {
          setProduct(prodData);
          setOfferedPrice(Math.round(Number(prodData.price) * 0.9));
          setOfferedQuantity(prodData.min_purchase_qty ? Number(prodData.min_purchase_qty) : 1);
        }
      } catch (err) {
        console.error("Fetch Product Details Error:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchProductDetails();
  }, [id, measureDistance]);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== "buyer") return undefined;
    let isMounted = true;
    axiosClient.get("/wishlist")
      .then((response) => {
        const items = response.data.data || [];
        if (isMounted) setIsInWishlist(items.some((item) => Number(item.product_id) === Number(id)));
      })
      .catch(() => {
        if (isMounted) setIsInWishlist(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id, isAuthenticated, user?.role]);

  useEffect(() => {
    if (!socket) return undefined;
    const update = (payload) => {
      if (Number(payload.product_id) === Number(id)) {
        setProduct((current) => (current ? { ...current, ...payload } : current));
      }
    };
    socket.on("product:updated", update);
    socket.on("inventory:changed", update);
    return () => {
      socket.off("product:updated", update);
      socket.off("inventory:changed", update);
    };
  }, [socket, id]);

  const handleAddToCart = async () => {
    if (!isAuthenticated) {
      alert("Please sign in as a buyer to order produce.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert(user?.role === "admin" ? "Admin accounts cannot place buyer orders." : "Gardener accounts cannot purchase produce.");
      return;
    }

    try {
      await axiosClient.post("/orders/cart/add", {
        product_id: product.product_id,
        quantity: quantity,
      });
      alert(`Added ${quantity} ${product.unit} to your basket!`);
    } catch (err) {
      alert(err.response?.data?.message || "Could not add to basket.");
    }
  };

  const handleToggleWishlist = async () => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert("Only buyers can save products to a wishlist.");
      return;
    }

    setSavingWishlist(true);
    try {
      if (isInWishlist) {
        await axiosClient.delete("/wishlist/" + product.product_id);
        setIsInWishlist(false);
      } else {
        await axiosClient.post("/wishlist", { product_id: product.product_id });
        setIsInWishlist(true);
      }
    } catch (error) {
      alert(error.response?.data?.message || "Could not update your wishlist.");
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleBuyNow = async () => {
    if (!isAuthenticated) {
      alert("Please sign in as a buyer to order produce.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert(user?.role === "admin" ? "Admin accounts cannot place buyer orders." : "Gardener accounts cannot purchase produce.");
      return;
    }

    try {
      await axiosClient.post("/orders/cart/add", {
        product_id: product.product_id,
        quantity: quantity,
      });
      navigate("/cart");
    } catch (err) {
      alert(err.response?.data?.message || "Could not add to basket.");
    }
  };

  // Submit negotiation offer
  const handleSubmitOffer = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      alert("Please sign in as a buyer to negotiate prices.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert("Only buyers can submit price negotiation offers.");
      return;
    }

    setOfferSubmitting(true);
    setOfferFeedback(null);

    try {
      const res = await axiosClient.post("/negotiations/create", {
        product_id: product.product_id,
        offered_price: parseFloat(offeredPrice),
        quantity: parseFloat(offeredQuantity),
        message: offerMessage.trim(),
      });

      if (res.data.success) {
        setOfferFeedback({
          type: "success",
          message: "🎉 Your price offer was submitted! The gardener has been notified.",
          negotiationId: res.data.negotiation_id,
        });
      }
    } catch (err) {
      setOfferFeedback({
        type: "error",
        message: err.response?.data?.message || "Could not submit offer. Please try again.",
      });
    } finally {
      setOfferSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "3rem 1.5rem", textAlign: "center" }}>
        <p style={{ color: "#6b7280", fontSize: "1.1rem" }}>Loading fresh rooftop harvest details...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "3rem 1.5rem", textAlign: "center" }}>
        <h2>Produce Listing Not Found</h2>
        <p style={{ color: "#6b7280" }}>This produce item might have been unlisted or harvested.</p>
        <Link to="/explore" style={{ color: "#1e7040", fontWeight: 700 }}>
          ← Return to Marketplace
        </Link>
      </div>
    );
  }

  const isCurrentGardenerCrop = user?.role === "gardener" && user?.userId === product?.gardener_user_id;

  // Parse bulk pricing tiers if available
  let bulkTiers = [];
  if (product.bulk_pricing) {
    try {
      bulkTiers = typeof product.bulk_pricing === "string" ? JSON.parse(product.bulk_pricing) : product.bulk_pricing;
    } catch {
      bulkTiers = [];
    }
  }

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "2rem 1.5rem" }}>
      <button
        onClick={() => navigate(-1)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          background: "none",
          border: "none",
          color: "#4b5563",
          cursor: "pointer",
          fontSize: "0.95rem",
          fontWeight: 600,
          marginBottom: "1.5rem",
        }}
      >
        <ArrowLeft size={18} /> Back to Listings
      </button>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: "2.5rem",
          alignItems: "start",
        }}
      >
        {/* Left: Product Images & Quality Badges */}
        <div>
          <div
            style={{
              position: "relative",
              borderRadius: "16px",
              overflow: "hidden",
              border: "1px solid #e5e7eb",
              backgroundColor: "#f9fafb",
              aspectRatio: "4/3",
            }}
          >
            <img
              src={product.image_url || "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&q=80&w=800"}
              alt={product.product_name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />

            {/* Freshness Badge */}
            <span
              style={{
                position: "absolute",
                top: "16px",
                left: "16px",
                background: "rgba(30, 112, 64, 0.92)",
                color: "#fff",
                padding: "6px 14px",
                borderRadius: "30px",
                fontSize: "0.85rem",
                fontWeight: 700,
                backdropFilter: "blur(4px)",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <Sparkles size={14} />
              {product.freshness_status?.replace(/_/g, " ").toUpperCase() || "FRESH HARVEST"}
            </span>

            {/* Quality Grade Badge */}
            <span
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                background: "rgba(17, 24, 39, 0.85)",
                color: "#f59e0b",
                padding: "6px 12px",
                borderRadius: "30px",
                fontSize: "0.8rem",
                fontWeight: 800,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <Award size={14} />
              {product.quality_grade || "Grade A"}
            </span>
          </div>

          {/* Hyperlocal Agricultural Specs Box */}
          <div
            style={{
              marginTop: "1.25rem",
              padding: "1.25rem",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "1rem",
            }}
          >
            <div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                Production Method
              </div>
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#1e293b", marginTop: "2px" }}>
                🌱 {product.production_method || "Organic Rooftop"}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                Availability Status
              </div>
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#166534", marginTop: "2px" }}>
                ● {product.harvest_availability?.replace(/_/g, " ").toUpperCase() || "AVAILABLE NOW"}
              </div>
            </div>

            {product.harvest_date && (
              <div>
                <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                  Harvest Date
                </div>
                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginTop: "2px" }}>
                  📅 {new Date(product.harvest_date).toLocaleDateString()}
                </div>
              </div>
            )}

            {product.best_before_date && (
              <div>
                <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>
                  Best Before
                </div>
                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginTop: "2px" }}>
                  ⏳ {new Date(product.best_before_date).toLocaleDateString()}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Product Info & Purchase Actions */}
        <div>
          <div style={{ display: "flex", gap: "8px", marginBottom: "0.75rem", flexWrap: "wrap" }}>
            <span
              style={{
                textTransform: "uppercase",
                fontSize: "0.75rem",
                fontWeight: 800,
                color: "#1e7040",
                background: "#eaf6ee",
                padding: "4px 10px",
                borderRadius: "4px",
              }}
            >
              {product.category}
            </span>
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "#4b5563",
                background: "#f3f4f6",
                padding: "4px 10px",
                borderRadius: "4px",
              }}
            >
              {product.location_visibility === "hidden" ? "Location hidden" : product.general_area || "Hyperlocal Rooftop"}
            </span>
          </div>

          <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#111827", margin: "0 0 0.75rem" }}>
            {product.product_name}
          </h1>

          <div style={{ display: "flex", alignItems: "baseline", gap: "10px", marginBottom: "1.25rem" }}>
            <span style={{ fontSize: "2.2rem", fontWeight: 800, color: "#1e7040" }}>
              BDT {product.price}
            </span>
            <span style={{ fontSize: "1.1rem", color: "#6b7280", fontWeight: 600 }}>
              / {product.unit}
            </span>
            {product.allow_negotiation ? (
              <span
                style={{
                  marginLeft: "auto",
                  background: "#fef3c7",
                  color: "#92400e",
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: "20px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <Handshake size={14} /> Open to Offers
              </span>
            ) : null}
          </div>

          <p style={{ fontSize: "0.95rem", color: "#4b5563", lineHeight: 1.6, marginBottom: "1.5rem" }}>
            {product.description || "Fresh produce harvested straight from neighborhood rooftop gardens. Clean, pesticide-free, zero food miles."}
          </p>

          {/* Bulk Pricing Tier Callout */}
          {bulkTiers && bulkTiers.length > 0 && (
            <div
              style={{
                marginBottom: "1.5rem",
                padding: "1rem",
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                borderRadius: "10px",
              }}
            >
              <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#1e40af", display: "flex", alignItems: "center", gap: "6px" }}>
                <Tag size={16} /> Bulk Discount Tiers Available
              </div>
              <div style={{ display: "flex", gap: "10px", marginTop: "8px", flexWrap: "wrap" }}>
                {bulkTiers.map((tier, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: "#fff",
                      border: "1px solid #93c5fd",
                      padding: "6px 12px",
                      borderRadius: "6px",
                      fontSize: "0.8rem",
                    }}
                  >
                    Buy <strong>{tier.min_qty}+ {product.unit}</strong> @ <strong style={{ color: "#1e7040" }}>BDT {tier.unit_price}</strong>/{product.unit}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Gardener Box */}
          <div
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: "12px",
              padding: "1.25rem",
              marginBottom: "1.75rem",
              background: "#fafafa",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ background: "#eaf6ee", color: "#1e7040", padding: "8px", borderRadius: "50%" }}>
                  <UserCheck size={20} />
                </div>
                <div>
                  <h4 style={{ fontSize: "1rem", fontWeight: 700, margin: 0 }}>
                    {product.gardener_name}
                  </h4>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 3, color: product.gardener_review_count > 0 ? "#92400e" : "#6b7280", fontSize: "0.78rem" }}>
                    <Star size={13} color={product.gardener_review_count > 0 ? "#f59e0b" : "#9ca3af"} fill={product.gardener_review_count > 0 ? "#f59e0b" : "none"} />
                    {product.gardener_review_count > 0
                      ? `${Number(product.gardener_rating).toFixed(1)} / 5 · ${product.gardener_review_count} verified buyer ratings`
                      : "No ratings yet"}
                  </div>
                  <p style={{ fontSize: "0.8rem", color: "#6b7280", margin: "2px 0 0" }}>
                    Verified Rooftop Grower • {product.location_visibility === "hidden" ? "Location hidden" : product.general_area || "Dhaka"}
                  </p>
                </div>
              </div>

              <Link
                to={`/gardeners/${product.gardener_user_id}`}
                style={{
                  background: "#fff",
                  color: "#1e7040",
                  border: "1px solid #1e7040",
                  padding: "0.45rem 0.9rem",
                  borderRadius: "6px",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <User size={14} /> View Rooftop
              </Link>
            </div>

            {product.pickup_information && (
              <div
                style={{
                  fontSize: "0.85rem",
                  color: "#374151",
                  background: "#fff",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "6px",
                  marginTop: "0.5rem",
                  border: "1px solid #e5e7eb",
                }}
              >
                📍 <strong>Pickup Hub:</strong> {product.pickup_information}
              </div>
            )}

            {/* Geolocation Distance Measure Card */}
            <div
              style={{
                marginTop: "0.75rem",
                padding: "0.85rem",
                borderRadius: "8px",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.85rem", fontWeight: 700, color: "#166534" }}>
                  <Compass size={16} /> Hyperlocal Distance from You
                </div>
                <button
                  type="button"
                  onClick={() => measureDistance(product)}
                  disabled={measuringDistance}
                  style={{
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "3px 10px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {measuringDistance ? "Measuring..." : distanceInfo ? "Refresh Distance" : "Measure Distance"}
                </button>
              </div>

              {distanceError && <p role="alert" style={{ margin: "8px 0 0", color: "#991b1b", fontSize: "0.82rem" }}>{distanceError}</p>}
              {distanceInfo ? (
                <div style={{ marginTop: "6px", fontSize: "0.82rem", color: "#15803d" }}>
                  <div style={{ fontWeight: 800, fontSize: "1rem", color: "#1e7040" }}>
                    📍 {distanceInfo.distance_km} km away
                  </div>
                  <div style={{ color: "#4b5563", marginTop: "2px" }}>
                    🚶 ~{distanceInfo.walking_mins} min walk &nbsp;•&nbsp; 🚴 ~{distanceInfo.cycling_mins} min bicycle &nbsp;•&nbsp; 🚗 ~{distanceInfo.duration_mins} min drive
                  </div>
                </div>
              ) : (
                <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "#4b5563" }}>
                  Uses your device location when allowed, or an approximate IP location. Neighborhood-only listings use the neighborhood center to protect privacy.
                </p>
              )}
              {distanceInfo && (
                <p role="status" style={{ margin: "6px 0 0", color: "#64748b", fontSize: "0.74rem" }}>
                  {distanceInfo.source === "haversine-geodesic-free-api" ? "Straight-line estimate" : "Road-route estimate"} from {distanceInfo.origin_label} to {distanceInfo.destination_label}. Travel times are estimates.
                </p>
              )}
            </div>
          </div>

          {/* Role Check Action Section */}
          {user?.role === "gardener" ? (
            <div
              style={{
                background: "#f9fafb",
                border: "1px solid #e5e7eb",
                borderRadius: "12px",
                padding: "1.5rem",
                textAlign: "center",
              }}
            >
              <p style={{ color: "#374151", fontSize: "0.95rem", fontWeight: 600, marginBottom: "1rem" }}>
                {isCurrentGardenerCrop ? "🌿 You are managing this crop." : "🌱 Gardener Studio: Ordering reserved for buyers."}
              </p>
              <button
                onClick={() => navigate("/gardener/dashboard")}
                style={{
                  background: "#1e7040",
                  color: "#fff",
                  border: "none",
                  padding: "0.75rem 1.5rem",
                  borderRadius: "8px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  cursor: "pointer",
                }}
              >
                <LayoutDashboard size={18} /> Open Gardener Studio
              </button>
            </div>
          ) : user?.role === "admin" ? (
            <div
              style={{
                background: "#fffbeb",
                border: "1px solid #fde68a",
                borderRadius: "12px",
                padding: "1.5rem",
                textAlign: "center",
              }}
            >
              <p style={{ color: "#374151", fontSize: "0.95rem", fontWeight: 600, marginBottom: "1rem" }}>
                Admin view: use the admin product area to manage listings. Buyer ordering tools are only available to buyer accounts.
              </p>
              <button
                type="button"
                onClick={() => navigate("/admin/products")}
                style={{
                  background: "#1e7040",
                  color: "#fff",
                  border: "none",
                  padding: "0.75rem 1.5rem",
                  borderRadius: "8px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  cursor: "pointer",
                }}
              >
                <LayoutDashboard size={18} /> Open Admin Products
              </button>
            </div>
          ) : (
            <>
              {/* Quantity Counter */}
              <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", marginBottom: "1.75rem" }}>
                <label style={{ fontSize: "0.9rem", fontWeight: 700 }}>
                  Quantity ({product.unit}):
                </label>
                <div style={{ display: "flex", alignItems: "center", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
                  <button
                    onClick={() => setQuantity(Math.max(Number(product.min_purchase_qty) || 1, quantity - 1))}
                    style={{
                      padding: "0.5rem 1rem",
                      background: "#f9fafb",
                      border: "none",
                      borderRadius: "8px 0 0 8px",
                      fontSize: "1.1rem",
                      cursor: "pointer",
                    }}
                  >
                    -
                  </button>
                  <span style={{ padding: "0 1.25rem", fontWeight: 700 }}>{quantity}</span>
                  <button
                    onClick={() => setQuantity(Math.min(Number(product.quantity_available) || 1, quantity + 1))}
                    disabled={quantity >= (Number(product.quantity_available) || 1)}
                    style={{
                      padding: "0.5rem 1rem",
                      background: "#f9fafb",
                      border: "none",
                      borderRadius: "0 8px 8px 0",
                      fontSize: "1.1rem",
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                </div>
                <span style={{ fontSize: "0.85rem", color: "#6b7280" }}>
                  ({product.quantity_available} {product.unit} available)
                </span>
              </div>

              {/* Purchase & Bidding Action Grid */}
              <div style={{ display: "grid", gridTemplateColumns: product.allow_negotiation ? "1fr 1fr 1fr" : "1fr 1fr", gap: "0.75rem" }}>
                <button
                  onClick={handleAddToCart}
                  disabled={product.availability !== "available" || product.quantity_available <= 0}
                  style={{
                    background: "#fff",
                    border: "2px solid #1e7040",
                    color: "#1e7040",
                    padding: "0.85rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                    cursor: product.availability === "available" ? "pointer" : "not-allowed",
                  }}
                >
                  <ShoppingBag size={16} /> Basket
                </button>

                <button
                  onClick={handleBuyNow}
                  disabled={product.availability !== "available" || product.quantity_available <= 0}
                  style={{
                    background: product.availability === "available" && product.quantity_available > 0 ? "#1e7040" : "#d1d5db",
                    border: "none",
                    color: "#fff",
                    padding: "0.85rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    cursor: product.availability === "available" ? "pointer" : "not-allowed",
                  }}
                >
                  Buy Now
                </button>

                {product.allow_negotiation ? (
                  <button
                    onClick={() => {
                      if (!isAuthenticated) {
                        alert("Please sign in as a buyer to make price offers.");
                        navigate("/login");
                        return;
                      }
                      setShowOfferModal(true);
                    }}
                    disabled={product.availability !== "available" || product.quantity_available <= 0}
                    style={{
                      background: "#fffbeb",
                      border: "2px solid #d97706",
                      color: "#b45309",
                      padding: "0.85rem",
                      borderRadius: "8px",
                      fontWeight: 800,
                      fontSize: "0.9rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      cursor: "pointer",
                    }}
                  >
                    <Handshake size={16} /> Make Offer
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>

              {user?.role === "buyer" && (
                <button
                  type="button"
                  onClick={handleToggleWishlist}
                  disabled={savingWishlist}
                  aria-pressed={isInWishlist}
                  style={{ marginTop: "0.75rem", background: "#fff", color: "#166534", border: "1px solid #bbf7d0", borderRadius: 8, padding: "0.65rem 1rem", fontWeight: 700, cursor: savingWishlist ? "wait" : "pointer" }}
                >
                  <Heart size={16} fill={isInWishlist ? "#16a34a" : "none"} style={{ verticalAlign: "middle", marginRight: 7 }} />
                  {isInWishlist ? "Remove from wishlist" : "Save to wishlist"}
                </button>
              )}
              {user?.role !== "admin" && <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    navigate("/login");
                    return;
                  }
                  setShowReportModal(true);
                }}
                style={{ marginTop: "0.75rem", marginLeft: 8, background: "#fff", color: "#92400e", border: "1px solid #fcd34d", borderRadius: 8, padding: "0.65rem 1rem", fontWeight: 700, cursor: "pointer" }}
              >
                <Flag size={16} style={{ verticalAlign: "middle", marginRight: 7 }} /> Report listing
              </button>}
              {showReportModal && <ReportModal target={{ product_id: product.product_id }} targetLabel="this listing" onClose={() => setShowReportModal(false)} />}

      {/* Smart Bidding & Price Negotiation Modal */}
      {showOfferModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            background: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "16px",
              maxWidth: "520px",
              width: "100%",
              padding: "2rem",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
              position: "relative",
            }}
          >
            <button
              onClick={() => {
                setShowOfferModal(false);
                setOfferFeedback(null);
              }}
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                background: "none",
                border: "none",
                color: "#9ca3af",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "1rem" }}>
              <div style={{ background: "#fef3c7", color: "#d97706", padding: "10px", borderRadius: "10px" }}>
                <Handshake size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800 }}>Negotiate Produce Price</h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "#6b7280" }}>
                  Direct rooftop price agreement with {product.gardener_name}
                </p>
              </div>
            </div>

            {offerFeedback ? (
              <div
                style={{
                  padding: "1.25rem",
                  borderRadius: "10px",
                  background: offerFeedback.type === "success" ? "#f0fdf4" : "#fef2f2",
                  border: `1px solid ${offerFeedback.type === "success" ? "#bbf7d0" : "#fecaca"}`,
                  textAlign: "center",
                  marginTop: "1rem",
                }}
              >
                <p
                  style={{
                    color: offerFeedback.type === "success" ? "#166534" : "#991b1b",
                    fontWeight: 700,
                    margin: 0,
                  }}
                >
                  {offerFeedback.message}
                </p>
                {offerFeedback.type === "success" && (
                  <div style={{ marginTop: "1rem" }}>
                    <button
                      onClick={() => {
                        setShowOfferModal(false);
                        navigate("/buyer/dashboard?tab=negotiations");
                      }}
                      style={{
                        background: "#1e7040",
                        color: "#fff",
                        border: "none",
                        padding: "0.6rem 1.25rem",
                        borderRadius: "8px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Track My Negotiations →
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitOffer}>
                <div style={{ background: "#f9fafb", padding: "1rem", borderRadius: "10px", marginBottom: "1.25rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "4px" }}>
                    <span style={{ color: "#6b7280" }}>Produce Item:</span>
                    <span style={{ fontWeight: 700 }}>{product.product_name}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                    <span style={{ color: "#6b7280" }}>Listed Price:</span>
                    <span style={{ fontWeight: 700, color: "#1e7040" }}>
                      BDT {product.price} / {product.unit}
                    </span>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                      Proposed Unit Price (BDT):
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      value={offeredPrice}
                      onChange={(e) => setOfferedPrice(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "8px",
                        border: "1px solid #d1d5db",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                      Requested Quantity ({product.unit}):
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={product.min_purchase_qty || 0.1}
                      max={product.quantity_available}
                      required
                      value={offeredQuantity}
                      onChange={(e) => setOfferedQuantity(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "8px",
                        border: "1px solid #d1d5db",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                      }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "1rem" }}>
                  <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "4px" }}>
                    Message to Gardener (Optional):
                  </label>
                  <textarea
                    rows={3}
                    placeholder="E.g., I'm buying in bulk for a family dinner tonight, would you accept this rate?"
                    value={offerMessage}
                    onChange={(e) => setOfferMessage(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "8px",
                      border: "1px solid #d1d5db",
                      fontSize: "0.9rem",
                      resize: "vertical",
                    }}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    background: "#fef3c7",
                    padding: "0.85rem 1rem",
                    borderRadius: "8px",
                    marginBottom: "1.25rem",
                  }}
                >
                  <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#92400e" }}>
                    Estimated Total Offer:
                  </span>
                  <span style={{ fontSize: "1.2rem", fontWeight: 800, color: "#b45309" }}>
                    BDT {(parseFloat(offeredPrice || 0) * parseFloat(offeredQuantity || 0)).toFixed(2)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={offerSubmitting}
                  style={{
                    width: "100%",
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    padding: "0.85rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "1rem",
                    cursor: offerSubmitting ? "not-allowed" : "pointer",
                  }}
                >
                  {offerSubmitting ? "Submitting Offer..." : "Send Price Offer"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
