/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect, useRef } from "react";
import axiosClient from "../../api/axiosClient";
import { DHAKA_AREAS } from "../../constants/locations";
import {
  CloudSun, Droplets, Wind, CloudRain, MapPin, Sparkles,
  Compass, Eye, Gauge, AlertTriangle, RefreshCw,
} from "lucide-react";

// ── Helpers ──────────────────────────────────────────────────────────────────
function rainBar(chance) {
  const pct = parseInt(chance) || 0;
  const color = pct >= 70 ? "#2563eb" : pct >= 40 ? "#7c3aed" : "#10b981";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <div style={{ flex: 1, background: "#e5e7eb", borderRadius: "4px", height: "6px", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, background: color, height: "100%", borderRadius: "4px" }} />
      </div>
      <span style={{ fontSize: "0.78rem", fontWeight: 700, color }}>{chance}</span>
    </div>
  );
}

function WMOIcon({ condition }) {
  const c = (condition || "").toLowerCase();
  if (c.includes("thunder")) return "⛈️";
  if (c.includes("rain") || c.includes("drizzle")) return "🌧️";
  if (c.includes("cloud") || c.includes("overcast")) return "⛅";
  if (c.includes("fog")) return "🌫️";
  if (c.includes("snow")) return "❄️";
  return "☀️";
}

const SEASONAL_TIPS = [
  {
    crop: "Tomatoes & Chilies",
    action: "Trellising & Moisture",
    desc: "During hot afternoons (>30°C), apply organic mulch like cocopeat to prevent root dehydration.",
    icon: "🍅",
  },
  {
    crop: "Herbs (Mint, Coriander, Basil)",
    action: "Partial Shade & Humidity",
    desc: "Mint thrives with morning sunlight but needs light shade cloth during intense mid-day Dhaka sun.",
    icon: "🌿",
  },
  {
    crop: "Creeper Gourds (Lau, Karela)",
    action: "Vertical Bamboo Framework",
    desc: "Gentle rooftop breeze encourages healthy airflow and natural bee pollination on vertical netting.",
    icon: "🥒",
  },
  {
    crop: "Organic Pest Defense",
    action: "Neem Oil Spraying",
    desc: "Spray diluted neem emulsion at dusk (~5:30 PM) to deter leafminers without affecting honeybees.",
    icon: "🛡️",
  },
];

export default function WeatherTips() {
  const [selectedArea, setSelectedArea] = useState("Mirpur-2");
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastFetched, setLastFetched] = useState(null);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [trackingLocation, setTrackingLocation] = useState(false);
  const [activeLocation, setActiveLocation] = useState(null);
  const [locationError, setLocationError] = useState("");
  const requestIdRef = useRef(0);
  const locationWatchRef = useRef(null);

  const fetchWeather = async (areaName, location = null) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const matched = DHAKA_AREAS.find((a) => a.name === areaName);
      const lat = location?.lat ?? matched?.lat ?? 23.8103;
      const lng = location?.lng ?? matched?.lng ?? 90.4125;
      const res = await axiosClient.get("/external/weather", {
        params: {
          area: areaName,
          lat,
          lng,
        },
      });
      if (requestId === requestIdRef.current && res.data.success) {
        setWeather(res.data);
        setLastFetched(res.data.fetched_at ? new Date(res.data.fetched_at) : new Date());
      }
    } catch (err) {
      if (requestId === requestIdRef.current) console.error("Weather fetch error:", err);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  const handleDetectLocation = () => {
    if (locationWatchRef.current != null) {
      navigator.geolocation.clearWatch(locationWatchRef.current);
      locationWatchRef.current = null;
      setDetectingLocation(false);
      setTrackingLocation(false);
      return;
    }
    setDetectingLocation(true);
    setTrackingLocation(true);
    setLocationError("");
    if (navigator.geolocation) {
      locationWatchRef.current = navigator.geolocation.watchPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          setActiveLocation({ lat, lng, accuracy: position.coords.accuracy, source: "gps", fixTime: Date.now() });
          setSelectedArea("My Location");
          setDetectingLocation(false);
        },
        (err) => {
          locationWatchRef.current = null;
          setDetectingLocation(false);
          setTrackingLocation(false);
          const messages = {
            1: "Location permission was denied. Allow location access in your browser settings, then try again.",
            2: "Your device could not determine a location. Check that Location Services are enabled.",
            3: "Getting your location timed out. Try again with Location Services enabled and a clear GPS signal.",
          };
          setLocationError(messages[err.code] || "Could not get your device location.");
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
      );
    } else {
      setDetectingLocation(false);
      setLocationError("Browser geolocation is not supported.");
    }
  };

  useEffect(() => () => {
    if (locationWatchRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatchRef.current);
    }
  }, []);

  useEffect(() => {
    fetchWeather(selectedArea, activeLocation);
    const interval = window.setInterval(() => fetchWeather(selectedArea, activeLocation), 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [selectedArea, activeLocation]);

  const handleAreaChange = (areaName) => {
    setActiveLocation(null);
    setSelectedArea(areaName);
  };

  const weatherPlace = activeLocation?.source === "gps"
    ? weather?.coordinates?.resolved_location || "My Location"
    : selectedArea;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: "1050px", margin: "2.5rem auto", padding: "0 1.5rem" }}>

      {/* Area Selector Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.75rem",
          background: "#fff",
          padding: "1rem 1.5rem",
          borderRadius: "14px",
          border: "1px solid #e5e7eb",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1f2937", margin: 0 }}>
            🌤️ Local Rooftop Weather Advisory
          </h2>
          <p style={{ color: "#6b7280", fontSize: "0.85rem", margin: "2px 0 0" }}>
            Real-time conditions for your Dhaka neighbourhood — powered by WeatherAPI &amp; Open-Meteo.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={handleDetectLocation}
            disabled={detectingLocation}
            title="Detect real-time weather using your exact geolocation"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "0.55rem 0.9rem",
              borderRadius: "8px",
              border: "1px solid #1e7040",
              background: "#eaf6ee",
              color: "#1e7040",
              fontWeight: 700,
              fontSize: "0.85rem",
              cursor: "pointer",
            }}
          >
            <Compass size={16} /> {detectingLocation ? "Locating..." : trackingLocation ? "Stop Location" : "Use My Location"}
          </button>

          <MapPin size={18} color="#1e7040" />
          <select
            value={selectedArea}
            onChange={(e) => handleAreaChange(e.target.value)}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "8px",
              border: "1px solid #1e7040",
              fontWeight: 700,
              color: "#1e7040",
              background: "#fff",
              fontSize: "0.9rem",
            }}
          >
            <option value={selectedArea}>{selectedArea}</option>
            {DHAKA_AREAS.filter((loc) => loc.name !== selectedArea).map((loc) => (
              <option key={loc.name} value={loc.name}>{loc.name}</option>
            ))}
          </select>

          {activeLocation?.source === "gps" && activeLocation.accuracy != null && (
            <span style={{ fontSize: "0.72rem", color: "#6b7280" }}>
              GPS accuracy ±{Math.round(activeLocation.accuracy)} m{trackingLocation ? " · updating" : ""}
            </span>
          )}
          {activeLocation?.source === "ip" && (
            <span style={{ fontSize: "0.72rem", color: "#92400e" }}>Approximate IP location</span>
          )}

          <button
            onClick={() => fetchWeather(selectedArea, activeLocation)}
            disabled={loading}
            title="Refresh weather"
            style={{
              background: "#f0fdf4",
              border: "1px solid #1e7040",
              borderRadius: "8px",
              padding: "0.5rem",
              cursor: "pointer",
              color: "#1e7040",
              display: "flex",
              alignItems: "center",
            }}
          >
            <RefreshCw size={16} style={{ animation: loading ? "spin 1s linear infinite" : "none" }} />
          </button>

          {(weather?.fetched_at || lastFetched) && (
            <span style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
              Fetched {new Date(weather?.fetched_at || lastFetched).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {weather && (
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: weather.weather_status === "Live" ? "#15803d" : weather.weather_status === "Delayed" ? "#b45309" : "#b91c1c" }}>
              ● {weather.weather_status || (weather.is_realtime ? "Live" : "Offline")}
            </span>
          )}
        </div>
      </div>

      {locationError && (
        <div role="alert" style={{ marginTop: "-1.2rem", marginBottom: "1.5rem", color: "#b91c1c", fontSize: "0.85rem" }}>
          {locationError}
        </div>
      )}

      {weather?.coordinates && (
        <div style={{ marginTop: "-1.2rem", marginBottom: "1.5rem", color: "#64748b", fontSize: "0.75rem", lineHeight: 1.5 }}>
          {activeLocation?.source === "gps" ? "GPS point sent" : activeLocation?.source === "ip" ? "Approximate IP point sent" : "Selected area point sent"}: {Number(weather.coordinates.requested?.lat).toFixed(4)}, {Number(weather.coordinates.requested?.lng).toFixed(4)}
          {weather.coordinates.resolved_location && <> · WeatherAPI location: {weather.coordinates.resolved_location}</>}
          {Number.isFinite(Number(weather.coordinates.resolved?.lat)) && Number.isFinite(Number(weather.coordinates.resolved?.lng)) && (
            <> ({Number(weather.coordinates.resolved.lat).toFixed(4)}, {Number(weather.coordinates.resolved.lng).toFixed(4)})</>
          )}
          <span> · WeatherAPI reports nearby-area conditions; it is not a thermometer at your exact GPS point.</span>
        </div>
      )}

      {/* Alert Banner (if any) */}
      {weather?.alerts?.length > 0 && (
        <div
          style={{
            background: "#fef3c7",
            border: "1px solid #f59e0b",
            borderRadius: "12px",
            padding: "1rem 1.5rem",
            marginBottom: "1.5rem",
            display: "flex",
            alignItems: "flex-start",
            gap: "10px",
          }}
        >
          <AlertTriangle size={20} color="#d97706" style={{ flexShrink: 0, marginTop: "2px" }} />
          <div>
            <div style={{ fontWeight: 700, color: "#92400e", fontSize: "0.9rem" }}>
              Weather Alert — {weather.area}
            </div>
            {weather.alerts.map((a, i) => (
              <p key={i} style={{ margin: "2px 0", color: "#78350f", fontSize: "0.85rem" }}>
                <strong>{a.severity}:</strong> {a.headline}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Main Climate Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #1e7040 0%, #155724 100%)",
          color: "#fff",
          borderRadius: "16px",
          padding: "2.5rem",
          marginBottom: "2rem",
          boxShadow: "0 6px 20px rgba(30,112,64,0.15)",
        }}
      >
        {loading ? (
          <div style={{ textAlign: "center", padding: "2rem", opacity: 0.7 }}>
            <RefreshCw size={28} style={{ animation: "spin 1s linear infinite", margin: "0 auto 8px" }} />
            <p>Fetching live weather for {selectedArea}…</p>
          </div>
        ) : weather ? (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1.6fr 1fr 1fr 1fr",
                gap: "1.5rem",
                alignItems: "center",
              }}
            >
              {/* Temperature panel */}
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    background: "rgba(255,255,255,0.2)",
                    padding: "4px 12px",
                    borderRadius: "20px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    marginBottom: "0.75rem",
                    textTransform: "uppercase",
                  }}
                >
                  <Compass size={12} />
                  {weatherPlace}, Dhaka •{" "}
                  {weather.weather_status || (weather.is_realtime ? "Live" : "Offline")}
                </div>
                <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                  {weather.condition_icon && (
                    <img
                      src={weather.condition_icon}
                      alt={weather.condition}
                      style={{ width: 56, height: 56, objectFit: "contain", marginTop: "-6px" }}
                    />
                  )}
                  <div>
                    <h1 style={{ fontSize: "3.2rem", fontWeight: 900, margin: "0 0 2px" }}>
                      {weather.temp}°C
                    </h1>
                    <p style={{ opacity: 0.9, fontSize: "0.95rem", margin: 0 }}>
                      {weather.condition}
                      {weather.feels_like != null && ` • Feels like ${weather.feels_like}°C`}
                    </p>
                  </div>
                </div>
              </div>

              {/* Humidity */}
              <div style={{ background: "rgba(255,255,255,0.12)", padding: "1.25rem", borderRadius: "12px", textAlign: "center" }}>
                <Droplets size={24} style={{ margin: "0 auto 4px", opacity: 0.9 }} />
                <div style={{ fontSize: "1.5rem", fontWeight: 800 }}>{weather.humidity}%</div>
                <div style={{ fontSize: "0.78rem", opacity: 0.8 }}>Humidity</div>
              </div>

              {/* Wind */}
              <div style={{ background: "rgba(255,255,255,0.12)", padding: "1.25rem", borderRadius: "12px", textAlign: "center" }}>
                <Wind size={24} style={{ margin: "0 auto 4px", opacity: 0.9 }} />
                <div style={{ fontSize: "1.5rem", fontWeight: 800 }}>{weather.wind_speed} km/h</div>
                <div style={{ fontSize: "0.78rem", opacity: 0.8 }}>Wind Speed</div>
              </div>

              {/* Rain */}
              <div style={{ background: "rgba(255,255,255,0.12)", padding: "1.25rem", borderRadius: "12px", textAlign: "center" }}>
                <CloudRain size={24} style={{ margin: "0 auto 4px", opacity: 0.9 }} />
                <div style={{ fontSize: "1.5rem", fontWeight: 800 }}>
                  {weather.rain_probability || weather.rain_chance || "—"}
                </div>
                <div style={{ fontSize: "0.78rem", opacity: 0.8 }}>Current-hour rain chance</div>
                {weather.rain_mm > 0 && (
                  <div style={{ fontSize: "0.72rem", opacity: 0.7 }}>{weather.rain_mm} mm current</div>
                )}
                {weather.daily_rain_mm != null && (
                  <div style={{ fontSize: "0.72rem", opacity: 0.7 }}>{weather.daily_rain_mm} mm expected today</div>
                )}
              </div>
            </div>

            {/* Extra stats row (if live WeatherAPI data) */}
            {(weather.uv_index != null || weather.pressure || weather.vis_km != null) && (
              <div
                style={{
                  display: "flex",
                  gap: "1.5rem",
                  marginTop: "1.25rem",
                  flexWrap: "wrap",
                }}
              >
                {weather.uv_index != null && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.82rem", opacity: 0.85 }}>
                    <CloudSun size={14} /> UV Index: <strong>{weather.uv_index}</strong>
                  </div>
                )}
                {weather.pressure && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.82rem", opacity: 0.85 }}>
                    <Gauge size={14} /> Pressure: <strong>{weather.pressure} hPa</strong>
                  </div>
                )}
                {weather.vis_km != null && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.82rem", opacity: 0.85 }}>
                    <Eye size={14} /> Visibility: <strong>{weather.vis_km} km</strong>
                  </div>
                )}
                {weather.provider_updated_at && (
                  <div style={{ fontSize: "0.75rem", opacity: 0.6, marginLeft: "auto" }}>
                    Provider observation: {weather.provider_updated_at}
                    {weather.data_age_minutes != null && ` (${weather.data_age_minutes} min old)`}
                  </div>
                )}
              </div>
            )}

            {/* Rooftop Tip Banner */}
            <div
              style={{
                marginTop: "1.75rem",
                background: "rgba(255,255,255,0.15)",
                padding: "1rem 1.5rem",
                borderRadius: "10px",
                border: "1px solid rgba(255,255,255,0.3)",
                display: "flex",
                alignItems: "center",
                gap: "10px",
                fontSize: "0.95rem",
              }}
            >
              <Sparkles size={20} style={{ flexShrink: 0 }} />
              <span>
                <strong>Today's Rooftop Advisory:</strong> {weather.rooftop_tip}
              </span>
            </div>
          </>
        ) : null}
      </div>

      {/* 3-Day Forecast */}
      {weather?.forecast?.length > 0 && (
        <div
          style={{
            background: "#fff",
            borderRadius: "14px",
            border: "1px solid #e5e7eb",
            padding: "1.5rem",
            marginBottom: "2rem",
          }}
        >
          <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1f2937", marginBottom: "1rem" }}>
            📅 3-Day Forecast — {weatherPlace}
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "1rem",
            }}
          >
            {weather.forecast.map((day, i) => (
              <div
                key={day.date}
                style={{
                  background: i === 0 ? "#f0fdf4" : "#f9fafb",
                  borderRadius: "12px",
                  border: `1px solid ${i === 0 ? "#bbf7d0" : "#e5e7eb"}`,
                  padding: "1rem",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#6b7280", marginBottom: "4px" }}>
                  {i === 0
                    ? "Today"
                    : i === 1
                    ? "Tomorrow"
                    : new Date(day.date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                </div>

                {day.condition_icon ? (
                  <img
                    src={day.condition_icon}
                    alt={day.condition}
                    style={{ width: 40, height: 40, margin: "4px auto" }}
                  />
                ) : (
                  <div style={{ fontSize: "1.75rem", margin: "4px 0" }}>
                    <WMOIcon condition={day.condition} />
                  </div>
                )}

                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#374151", marginBottom: "6px" }}>
                  {day.condition}
                </div>

                <div style={{ fontWeight: 800, fontSize: "1rem", color: "#1f2937", marginBottom: "6px" }}>
                  <span style={{ color: "#dc2626" }}>{day.max_temp}°</span>
                  {" / "}
                  <span style={{ color: "#2563eb" }}>{day.min_temp}°C</span>
                </div>

                {rainBar(`${day.rain_chance}%`)}

                {day.rain_mm > 0 && (
                  <div style={{ fontSize: "0.72rem", color: "#6b7280", marginTop: "4px" }}>
                    {day.rain_mm} mm expected
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Seasonal Gardening Tips */}
      <div style={{ marginBottom: "3rem" }}>
        <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "#1f2937", marginBottom: "0.5rem" }}>
          🌱 Seasonal Rooftop Care Practices
        </h2>
        <p style={{ color: "#6b7280", fontSize: "0.95rem", marginBottom: "1.5rem" }}>
          Tailored micro-gardening methods for healthy, pest-free home harvests in Dhaka.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "1.25rem" }}>
          {SEASONAL_TIPS.map((tip, idx) => (
            <div
              key={idx}
              style={{
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid #e5e7eb",
                padding: "1.5rem",
                boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
              }}
            >
              <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>{tip.icon}</div>
              <div style={{ fontSize: "0.73rem", fontWeight: 700, color: "#1e7040", textTransform: "uppercase" }}>
                {tip.action}
              </div>
              <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#1f2937", margin: "4px 0 8px" }}>{tip.crop}</h3>
              <p style={{ fontSize: "0.83rem", color: "#4b5563", lineHeight: 1.55 }}>{tip.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
