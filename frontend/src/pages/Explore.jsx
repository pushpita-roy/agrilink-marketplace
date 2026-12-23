import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { AuthContext } from "../context/AuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { DHAKA_AREAS } from "../constants/locations";
import producePlaceholder from "../assets/produce-placeholder.svg";
import {
  MapPin,
  RotateCcw,
  Search,
  Plus,
  Filter,
  Compass,
  Star,
  Gavel,
  Check,
} from "lucide-react";

const CATEGORIES = ["All", "Vegetables", "Fruits", "Herbs", "Others"];
const comparableProductName = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
const comparableProductKey = (product) => `${comparableProductName(product?.product_name)}|${String(product?.unit || "").trim().toLowerCase()}`;

function getProductImageUrl(imageUrl) {
  if (typeof imageUrl !== "string" || !imageUrl.trim()) return producePlaceholder;
  if (/^(https?:|data:)/i.test(imageUrl)) return imageUrl;

  try {
    const apiOrigin = new URL(axiosClient.defaults.baseURL, window.location.origin).origin;
    return new URL(imageUrl.startsWith("/") ? imageUrl : `/${imageUrl}`, apiOrigin).href;
  } catch {
    return producePlaceholder;
  }
}

export default function Explore() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const productRequestRef = useRef(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useContext(AuthContext);
  const { socket } = useRealtime() || {};

  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get("category") || "All");
  const [area, setArea] = useState(searchParams.get("area") || "");
  const [maxPrice, setMaxPrice] = useState(300);
  const [availability, setAvailability] = useState("all");
  const [distanceRadius, setDistanceRadius] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [auctionSelection, setAuctionSelection] = useState([]);
  const [auctionOpen, setAuctionOpen] = useState(false);
  const [auctionForm, setAuctionForm] = useState({ target_price: "", quantity: "1", duration_minutes: "15" });
  const [auctionMessage, setAuctionMessage] = useState("");
  const [auctionSelectionHint, setAuctionSelectionHint] = useState("");

  const [userCoords, setUserCoords] = useState(null);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [trackingLocation, setTrackingLocation] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationWatchRef = useRef(null);
  const geocodeAttemptedRef = useRef(false);
  const displayedLocationError = locationError || (
    distanceRadius !== "all" && !userCoords
      ? "Use My Location before applying a distance radius."
      : ""
  );

  // Browser geolocation is permission-gated; IP geolocation is too coarse for neighborhood distances.
  const handleDetectLocation = () => {
    if (locationWatchRef.current != null) {
      navigator.geolocation.clearWatch(locationWatchRef.current);
      locationWatchRef.current = null;
      setTrackingLocation(false);
      setDetectingLocation(false);
      return;
    }
    if (!navigator.geolocation) {
      setLocationError("This browser does not support location services.");
      return;
    }
    setLocationError("");
    setDetectingLocation(true);
    setTrackingLocation(true);
    geocodeAttemptedRef.current = false;
    locationWatchRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setLocationError("");
        setUserCoords((current) => ({
          lat,
          lng,
          accuracy: position.coords.accuracy,
          name: "My Location",
          areaName: current?.areaName || "",
          source: "browser-gps",
        }));
        setDetectingLocation(false);
        if (!geocodeAttemptedRef.current) {
          geocodeAttemptedRef.current = true;
          try {
            const result = await axiosClient.get("/external/reverse-geocode", { params: { lat, lng } });
            const address = result.data?.address || {};
            const bengaliText = /[\u0980-\u09FF]/;
            const areaName = [
              address.road,
              address.neighbourhood || address.quarter || address.suburb,
              address.city_district || address.city || address.town,
            ].filter((value) => value && !bengaliText.test(value))
              .filter((value, index, values) => values.indexOf(value) === index).join(", ");
            if (areaName) {
              setUserCoords((current) => current?.source === "browser-gps" ? { ...current, areaName } : current);
            }
          } catch {
            // Coordinates and distance calculations remain available without a map label.
          }
        }
      },
      (error) => {
        locationWatchRef.current = null;
        setTrackingLocation(false);
        setDetectingLocation(false);
        const messages = {
          1: "Location permission denied. Allow location access in your browser settings and try again.",
          2: "Your device could not determine its location. Check Windows/device Location Services.",
          3: "Location timed out. Try again with Location Services enabled and a stronger signal.",
        };
        setLocationError(messages[error.code] || "Could not determine your location.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  };

  useEffect(() => () => {
    if (locationWatchRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatchRef.current);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    const requestId = ++productRequestRef.current;
    setLoading(true);
    setProductsError("");
    try {
      const params = {};
      if (searchTerm) params.search = searchTerm;
      if (selectedCategory && selectedCategory.toLowerCase() !== "all") {
        params.category = selectedCategory.toLowerCase();
      }
      if (area) params.area = area;
      if (availability && availability !== "all") {
        params.availability = availability;
      } else {
        params.availability = "all";
      }
      params.max_price = maxPrice;

      if (Number.isFinite(userCoords?.lat) && Number.isFinite(userCoords?.lng)) {
        params.user_lat = userCoords.lat;
        params.user_lng = userCoords.lng;
      } else if (area) {
        const matched = DHAKA_AREAS.find((a) => a.name === area);
        if (matched) {
          params.user_lat = matched.lat;
          params.user_lng = matched.lng;
        }
      }

      // A radius is meaningful only when it is measured from an actual user point.
      if (distanceRadius !== "all" && Number.isFinite(userCoords?.lat) && Number.isFinite(userCoords?.lng)) {
        params.radius_km = parseFloat(distanceRadius);
      }

      params.sortBy = sortBy;

      const res = await axiosClient.get("/products", { params });
      if (requestId === productRequestRef.current && res.data.success) {
        setProducts(res.data.data);
      }
    } catch (err) {
      console.error("Fetch Explore Products Error:", err);
      if (requestId === productRequestRef.current) {
        setProductsError(err.response?.data?.message || "Could not load products. Please try again.");
      }
    } finally {
      if (requestId === productRequestRef.current) setLoading(false);
    }
  }, [searchTerm, selectedCategory, area, availability, maxPrice, userCoords, distanceRadius, sortBy]);

  useEffect(() => {
    const timeout = window.setTimeout(fetchProducts, 250);
    return () => window.clearTimeout(timeout);
  }, [fetchProducts]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => fetchProducts();
    socket.on("product:created", refresh);
    socket.on("product:updated", refresh);
    socket.on("inventory:changed", refresh);
    return () => {
      socket.off("product:created", refresh);
      socket.off("product:updated", refresh);
      socket.off("inventory:changed", refresh);
    };
  }, [socket, fetchProducts]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchProducts();
  };

  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedCategory("All");
    setArea("");
    setMaxPrice(300);
    setAvailability("all");
    setDistanceRadius("all");
    setSortBy("newest");
    setSearchParams({});
  };

  const toggleAuctionSelection = (event, product) => {
    event.stopPropagation();
    if (auctionSelection.some((item) => item.product_id === product.product_id)) {
      setAuctionSelection(auctionSelection.filter((item) => item.product_id !== product.product_id));
      setAuctionSelectionHint(auctionSelection.length - 1 < 3 ? "Select 3 or 4 gardeners offering the same product." : "");
      return;
    }
    if (auctionSelection.length >= 4) {
      setAuctionSelectionHint("You can compare up to four gardeners at once.");
      return;
    }
    if (auctionSelection.length > 0 && comparableProductKey(auctionSelection[0]) !== comparableProductKey(product)) {
      setAuctionSelectionHint(`Choose another ${auctionSelection[0].product_name} listing. Different products cannot compete in one auction.`);
      return;
    }
    const nextSelection = [...auctionSelection, product];
    setAuctionSelection(nextSelection);
    setAuctionSelectionHint(nextSelection.length < 3 ? "Select 3 or 4 gardeners offering the same product." : "");
  };

  const startAuction = async (event) => {
    event.preventDefault();
    setAuctionMessage("");
    if (auctionSelection.length < 3 || auctionSelection.length > 4) {
      setAuctionMessage("Select 3 or 4 gardeners offering the same product before starting bidding.");
      return;
    }
    if (!Number.isFinite(Number(auctionForm.target_price)) || Number(auctionForm.target_price) <= 0 || Number(auctionForm.target_price) > lowestListingPrice) {
      setAuctionMessage(`Enter a maximum price at or below the lowest selected listing price of BDT ${lowestListingPrice.toFixed(2)}.`);
      return;
    }
    try {
      await axiosClient.post("/reverse-auctions", {
        product_ids: auctionSelection.map((item) => item.product_id),
        target_price: Number(auctionForm.target_price),
        quantity: Number(auctionForm.quantity),
        duration_minutes: Number(auctionForm.duration_minutes),
      });
      setAuctionOpen(false);
      setAuctionSelection([]);
      setAuctionSelectionHint("");
      navigate("/buyer/auctions");
    } catch (requestError) {
      setAuctionMessage(requestError.response?.data?.message || "Could not start the live price request.");
    }
  };

  const lowestListingPrice = auctionSelection.length
    ? Math.min(...auctionSelection.map((item) => Number(item.price)))
    : 0;

  const handleAddToCart = async (e, productId) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      alert("Please log in as a buyer to purchase items.");
      navigate("/login");
      return;
    }
    if (user?.role !== "buyer") {
      alert(user?.role === "admin" ? "Admin accounts cannot place buyer orders." : "Gardener accounts cannot purchase produce.");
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

  return (
    <div className="marketplace-page">
      <div className="marketplace-heading" style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.25rem" }}>
          Explore Hyper-Local Produce
        </h1>
        <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
          Browse rooftop crops, vegetables, and herbs cultivated within your neighborhood.
        </p>
      </div>

      <div
        className="marketplace-layout"
        style={{
          display: "grid",
          gridTemplateColumns: "270px 1fr",
          gap: "2rem",
          alignItems: "start",
        }}
      >
        <div
          className="marketplace-filters"
          style={{
            background: "#fff",
            borderRadius: "14px",
            border: "1px solid #e5e7eb",
            padding: "1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.5rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
              <Filter size={18} color="#1e7040" /> Filters
            </h3>
            <button
              onClick={handleResetFilters}
              style={{
                background: "none",
                border: "none",
                color: "#1e7040",
                fontSize: "0.8rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <RotateCcw size={13} /> Reset
            </button>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Search by Crop Name
            </label>
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                type="text"
                placeholder="e.g. Tomato, Mint"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: "1px solid #d1d5db",
                  fontSize: "0.85rem",
                }}
              />
              <button
                onClick={handleSearchSubmit}
                style={{
                  background: "#1e7040",
                  color: "#fff",
                  border: "none",
                  padding: "0 0.75rem",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                <Search size={15} />
              </button>
            </div>
          </div>

          <div className="marketplace-location" style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "0.85rem", borderRadius: "10px" }}>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, color: "#166534", marginBottom: "6px" }}>
              📍 Real-Time Geolocation
            </label>
            <button
              type="button"
              onClick={handleDetectLocation}
              disabled={detectingLocation}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "0.55rem 0.75rem",
                borderRadius: "6px",
                border: "1px solid #16a34a",
                background: "#fff",
                color: "#166534",
                fontWeight: 700,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              <Compass size={15} /> {detectingLocation ? "Getting GPS fix..." : trackingLocation ? "Stop location tracking" : "Use My Location"}
            </button>
            {userCoords && (
              <div style={{ marginTop: "6px", fontSize: "0.75rem", color: "#15803d", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>🎯 Measuring from: <strong>{userCoords.name}</strong></span>
                <button
                  type="button"
              onClick={() => {
                if (locationWatchRef.current != null) navigator.geolocation.clearWatch(locationWatchRef.current);
                locationWatchRef.current = null;
                setTrackingLocation(false);
                setUserCoords(null);
              }}
                  style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "0.75rem", fontWeight: 600 }}
                >
                  Reset
                </button>
              </div>
            )}
            {userCoords && <div style={{ marginTop: 6, color: "#15803d", fontSize: "0.72rem" }}>
              {userCoords.areaName && <div>Mapped area: <strong>{userCoords.areaName}</strong></div>}
              GPS ±{Math.round(userCoords.accuracy)} m · {userCoords.lat.toFixed(5)}, {userCoords.lng.toFixed(5)}
            </div>}
            {displayedLocationError && <div role="alert" style={{ marginTop: 8, color: "#b91c1c", fontSize: "0.76rem" }}>{displayedLocationError}</div>}
            <div style={{ marginTop: 7, color: "#64748b", fontSize: "0.72rem" }}>
              {userCoords
                ? "Distances are straight-line from your GPS point to each gardener’s saved profile location."
                : area
                  ? "Distances are approximate from the selected neighborhood center; use GPS for your distance."
                  : "Use GPS to calculate distance from your current location."}
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "8px" }}>
              Category
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.85rem",
                    color: "#374151",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="radio"
                    name="category"
                    checked={selectedCategory.toLowerCase() === cat.toLowerCase()}
                    onChange={() => setSelectedCategory(cat)}
                  />
                  {cat}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Neighborhood / Area
            </label>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              style={{
                width: "100%",
                padding: "0.55rem",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
                background: "#fff",
              }}
            >
              <option value="">All Dhaka Areas</option>
              {DHAKA_AREAS.map((loc) => (
                <option key={loc.name} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Distance Radius (3km Walkable)
            </label>
            <select
              value={distanceRadius}
              onChange={(e) => setDistanceRadius(e.target.value)}
              style={{
                width: "100%",
                padding: "0.55rem",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
                background: "#fff",
              }}
            >
              <option value="all">All Distances</option>
              <option value="1">Within 1 km (Walking)</option>
              <option value="3">Within 3 km (Standard Radius)</option>
              <option value="5">Within 5 km (Short Bicycle)</option>
              <option value="10">Within 10 km (Wider City)</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 700, marginBottom: "6px" }}>
              Availability
            </label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
              style={{
                width: "100%",
                padding: "0.55rem",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
                background: "#fff",
              }}
            >
              <option value="all">All Statuses</option>
              <option value="available">In Stock (Available)</option>
              <option value="paused">Paused / Temporarily Out</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 700 }}>Max Price</label>
              <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#1e7040" }}>BDT {maxPrice}</span>
            </div>
            <input
              type="range"
              min="20"
              max="500"
              step="10"
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>
        </div>

        <div className="marketplace-results">
          {productsError && <div role="alert" style={{ marginBottom: "1rem", padding: "0.8rem 1rem", borderRadius: 8, background: "#fef2f2", color: "#b91c1c" }}>{productsError}</div>}
          <div
            className="marketplace-sort"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1.5rem",
              background: "#fff",
              padding: "0.85rem 1.25rem",
              borderRadius: "10px",
              border: "1px solid #e5e7eb",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <span style={{ fontSize: "0.9rem", color: "#6b7280", fontWeight: 600 }}>
              Showing <strong>{products.length}</strong> harvest(s)
            </span>

            {user?.role === "buyer" && auctionSelection.length > 0 && (
              <button type="button" disabled={auctionSelection.length < 3} onClick={() => setAuctionOpen(true)} style={{ border: 0, borderRadius: 8, background: auctionSelection.length < 3 ? "#9ca3af" : "#174b35", color: "#fff", padding: "0.62rem 0.9rem", fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 7, cursor: auctionSelection.length < 3 ? "not-allowed" : "pointer" }}>
                <Gavel size={16} /> Request best price ({auctionSelection.length}/4)
              </button>
            )}
            {auctionSelectionHint && <span role="status" style={{ width: "100%", color: "#9a3412", background: "#fff7ed", border: "1px solid #fed7aa", padding: "7px 10px", borderRadius: 8, fontSize: ".78rem", fontWeight: 700 }}>{auctionSelectionHint}</span>}

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 600 }}>Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  padding: "0.4rem 0.8rem",
                  borderRadius: "6px",
                  border: "1px solid #d1d5db",
                  fontSize: "0.85rem",
                  background: "#fff",
                }}
              >
                <option value="newest">Newest Harvests</option>
                <option value="distance">📍 Distance: Nearest First</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="rating-high">Gardener Rating: Highest</option>
                <option value="rating-low">Gardener Rating: Lowest</option>
                <option value="name">Product Name (A-Z)</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p style={{ textAlign: "center", color: "#6b7280", padding: "4rem" }}>Loading marketplace...</p>
          ) : productsError ? null : products.length === 0 ? (

            <div
              className="marketplace-empty"
              style={{
                background: "#fff",
                borderRadius: "16px",
                border: "1px solid #e5e7eb",
                padding: "4rem 2rem",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: "70px",
                  height: "70px",
                  borderRadius: "50%",
                  background: "#fef3c7",
                  color: "#d97706",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "2rem",
                  margin: "0 auto 1.5rem",
                }}
              >
                🔍
              </div>
              <h3 style={{ fontSize: "1.4rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
                No Rooftop Crops Match Your Filters
              </h3>
              <p style={{ color: "#6b7280", fontSize: "0.95rem", maxWidth: "450px", margin: "0 auto 1.5rem" }}>
                We couldn't find any fresh harvests matching these specific criteria. Try clearing your search, selecting a wider radius, or exploring our popular categories below.
              </p>

              <div style={{ display: "flex", justifyContent: "center", gap: "10px", marginBottom: "2rem", flexWrap: "wrap" }}>
                <button
                  onClick={handleResetFilters}
                  style={{
                    background: "#1e7040",
                    color: "#fff",
                    border: "none",
                    padding: "0.65rem 1.5rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <RotateCcw size={15} /> Clear All Filters
                </button>
                <button
                  onClick={() => {
                    handleResetFilters();
                    navigate("/explore");
                  }}
                  style={{
                    background: "#f3f4f6",
                    color: "#374151",
                    border: "1px solid #d1d5db",
                    padding: "0.65rem 1.5rem",
                    borderRadius: "8px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Back to Explore
                </button>
              </div>

              <div>
                <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 600, display: "block", marginBottom: "8px" }}>
                  Suggested Categories:
                </span>
                <div style={{ display: "flex", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
                  {["Vegetables", "Fruits", "Herbs"].map((c) => (
                    <button
                      key={c}
                      onClick={() => {
                        setSelectedCategory(c);
                        setSearchTerm("");
                        setArea("");
                      }}
                      style={{
                        background: "#eaf6ee",
                        color: "#1e7040",
                        border: "1px solid #bbf7d0",
                        padding: "4px 12px",
                        borderRadius: "14px",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (

            <div
              className="marketplace-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                gap: "1.25rem",
              }}
            >
              {products.map((item) => (
                <div
                  className="marketplace-card"
                  key={item.product_id}
                  onClick={() => navigate(`/products/${item.product_id}`)}
                  style={{
                    background: "#fff",
                    borderRadius: "14px",
                    border: "1px solid #e5e7eb",
                    padding: "1.25rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    position: "relative",
                    cursor: "pointer",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
                    overflow: "hidden",
                  }}
                >
                  {user?.role === "buyer" && item.allow_negotiation ? <button type="button" aria-label={`Select ${item.product_name} for live bidding`} onClick={(event) => toggleAuctionSelection(event, item)} style={{ position: "absolute", zIndex: 2, top: 12, right: 12, width: 32, height: 32, borderRadius: 9, border: "2px solid #fff", background: auctionSelection.some((selected) => selected.product_id === item.product_id) ? "#174b35" : "rgba(255,255,255,.92)", color: auctionSelection.some((selected) => selected.product_id === item.product_id) ? "#fff" : "#174b35", display: "grid", placeItems: "center", boxShadow: "0 2px 8px rgba(0,0,0,.16)", cursor: "pointer" }}>{auctionSelection.some((selected) => selected.product_id === item.product_id) && <Check size={17} />}</button> : null}
                  <img
                    src={getProductImageUrl(item.image_url)}
                    alt={item.product_name}
                    loading="lazy"
                    decoding="async"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = producePlaceholder;
                    }}
                    style={{
                      width: "calc(100% + 2.5rem)",
                      height: 158,
                      objectFit: "cover",
                      margin: "-1.25rem -1.25rem 1rem",
                      borderRadius: "13px 13px 0 0",
                      background: "#edf5e9",
                    }}
                  />
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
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
                          {item.category}
                        </span>
                        {item.allow_negotiation ? (
                          <span
                            style={{
                              background: "#fef3c7",
                              color: "#92400e",
                              padding: "2px 6px",
                              borderRadius: "4px",
                              fontSize: "0.7rem",
                              fontWeight: 800,
                            }}
                          >
                            🤝 Negotiable
                          </span>
                        ) : null}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span style={{ fontSize: "0.8rem", color: "#6b7280", display: "flex", alignItems: "center", gap: "3px" }}>
                          <MapPin size={13} color="#1e7040" /> {item.location_visibility === "hidden" ? "Location hidden" : item.general_area || "Dhaka"}
                        </span>
                        {item.distance_km !== undefined && item.distance_km !== null && (
                          <span
                            style={{
                              background: "#e0f2fe",
                              color: "#0369a1",
                              fontSize: "0.75rem",
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: "12px",
                            }}
                          >
                            {item.distance_km} km
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.3rem" }}>
                      {item.product_name}
                    </h3>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: "0.55rem" }}>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/gardeners/${item.gardener_user_id}`);
                        }}
                        style={{ border: 0, background: "transparent", padding: 0, color: "#166534", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                      >
                        By {item.gardener_name}
                      </button>
                      <span
                        title={item.gardener_review_count > 0 ? `${item.gardener_review_count} verified buyer ratings` : "No verified buyer ratings yet"}
                        aria-label={item.gardener_review_count > 0 ? `Gardener rating ${Number(item.gardener_rating).toFixed(1)} out of 5 from ${item.gardener_review_count} buyers` : "Gardener has no ratings yet"}
                        style={{ display: "inline-flex", alignItems: "center", gap: 3, color: item.gardener_review_count > 0 ? "#a16207" : "#6b7280", fontSize: "0.78rem", whiteSpace: "nowrap" }}
                      >
                        <Star size={13} color={item.gardener_review_count > 0 ? "#f59e0b" : "#9ca3af"} fill={item.gardener_review_count > 0 ? "#f59e0b" : "none"} />
                        {item.gardener_review_count > 0 ? `${Number(item.gardener_rating).toFixed(1)} (${item.gardener_review_count})` : "No ratings"}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.85rem", color: "#6b7280", lineHeight: 1.4, marginBottom: "0.75rem" }}>
                      {item.description}
                    </p>
                    <div style={{ fontSize: "0.8rem", color: "#047857", fontWeight: 600, marginBottom: "0.5rem" }}>
                      🌿 {item.freshness_note || "Chemical-free harvest"}
                    </div>
                    {item.distance_km !== undefined && item.distance_km !== null && (
                      <div
                        style={{
                          fontSize: "0.76rem",
                          color: "#15803d",
                          background: "#f0fdf4",
                          border: "1px solid #dcfce7",
                          padding: "3px 8px",
                          borderRadius: "6px",
                          marginBottom: "0.75rem",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontWeight: 600,
                        }}
                      >
                        🚶 ~{Math.round(item.distance_km * 12)} min walk ({item.distance_km} km)
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.75rem" }}>
                      <span style={{ fontSize: "1.3rem", fontWeight: 800, color: "#1e7040" }}>
                        BDT {item.price}{" "}
                        <span style={{ fontSize: "0.85rem", color: "#6b7280", fontWeight: 500 }}>/ {item.unit}</span>
                      </span>
                      <span style={{ fontSize: "0.8rem", color: item.quantity_available > 0 ? "#6b7280" : "#dc2626" }}>
                        {item.quantity_available > 0 ? `${item.quantity_available} ${item.unit}` : "Sold out"}
                      </span>
                    </div>

                    {["admin", "gardener"].includes(user?.role) ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/products/${item.product_id}`);
                        }}
                        style={{
                          width: "100%",
                          background: "#f3f4f6",
                          color: "#374151",
                          border: "1px solid #d1d5db",
                          padding: "0.65rem",
                          borderRadius: "6px",
                          fontWeight: 600,
                          fontSize: "0.85rem",
                          cursor: "pointer",
                        }}
                      >
                        View Details
                      </button>
                    ) : (
                      <button
                        onClick={(e) => handleAddToCart(e, item.product_id)}
                        disabled={item.availability !== "available" || item.quantity_available <= 0}
                        style={{
                          width: "100%",
                          background: item.availability === "available" && item.quantity_available > 0 ? "#1e7040" : "#d1d5db",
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
                          cursor: item.availability === "available" && item.quantity_available > 0 ? "pointer" : "not-allowed",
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
      </div>

      {auctionOpen && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(15, 23, 42, .45)", display: "grid", placeItems: "center", padding: 16 }}>
          <form onSubmit={startAuction} style={{ width: "min(520px, 100%)", background: "#fff", borderRadius: 18, padding: "1.4rem", boxShadow: "0 24px 70px rgba(15,23,42,.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div>
                <span style={{ color: "#166534", fontSize: ".74rem", fontWeight: 800, textTransform: "uppercase" }}>Reverse bidding</span>
                <h2 style={{ margin: "4px 0", color: "#14251a" }}>Request the best price</h2>
                <p style={{ margin: 0, color: "#64748b", fontSize: ".84rem" }}>Choose 3 or 4 gardeners offering the same product. Their bids stay private until bidding ends.</p>
              </div>
              <button type="button" onClick={() => setAuctionOpen(false)} style={{ border: 0, background: "transparent", fontSize: "1.4rem", color: "#64748b" }}>×</button>
            </div>
            <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
              <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 800, color: "#475569" }}>
                Maximum price per {auctionSelection[0]?.unit || "unit"} (BDT)
                <input required type="number" min="0.01" max={lowestListingPrice || undefined} step="0.01" value={auctionForm.target_price} onChange={(event) => setAuctionForm({ ...auctionForm, target_price: event.target.value })} placeholder={`Up to ${lowestListingPrice || "the listing price"}`} style={{ border: "1px solid #d1d5db", borderRadius: 8, padding: 10 }} />
                <small style={{ color: "#64748b", fontWeight: 500 }}>Enter any positive amount at or below the lowest selected listing price. Gardener bids are unrestricted. Estimated order target: BDT {((Number(auctionForm.target_price) || 0) * (Number(auctionForm.quantity) || 0)).toFixed(2)}.</small>
              </label>
              <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 800, color: "#475569" }}>
                Quantity ({auctionSelection[0]?.unit || "units"})
                <input required type="number" min="0.01" step="0.01" value={auctionForm.quantity} onChange={(event) => setAuctionForm({ ...auctionForm, quantity: event.target.value })} style={{ border: "1px solid #d1d5db", borderRadius: 8, padding: 10 }} />
              </label>
              <label style={{ display: "grid", gap: 5, fontSize: ".8rem", fontWeight: 800, color: "#475569" }}>
                Bidding time
                <select value={auctionForm.duration_minutes} onChange={(event) => setAuctionForm({ ...auctionForm, duration_minutes: event.target.value })} style={{ border: "1px solid #d1d5db", borderRadius: 8, padding: 10 }}>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                </select>
              </label>
            </div>
            {auctionMessage && <p role="alert" style={{ color: "#991b1b", background: "#fef2f2", padding: 9, borderRadius: 7, fontSize: ".82rem" }}>{auctionMessage}</p>}
            <button type="submit" style={{ width: "100%", marginTop: 16, border: 0, borderRadius: 9, background: "#174b35", color: "#fff", padding: 12, fontWeight: 800 }}>Start live bidding</button>
          </form>
        </div>
      )}
    </div>
  );
}
