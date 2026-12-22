/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import { useState, useEffect } from "react";
import axiosClient from "../api/axiosClient";
import { CloudSun, Droplets, Wind, CloudRain, RefreshCw } from "lucide-react";

export default function WeatherWidget({ area, lat, lng }) {
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [weatherStatus, setWeatherStatus] = useState("Delayed");
  const [currentCoords, setCurrentCoords] = useState({ lat: lat || null, lng: lng || null, area: area || null });

  // Optional: Auto-detect location if none provided
  useEffect(() => {
    if (!lat && !lng && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCurrentCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            area: area || "My Location",
          });
        },
        () => {
          // Fallback to default
          setCurrentCoords({ lat: 23.8103, lng: 90.4125, area: area || "Dhaka" });
        },
        { timeout: 5000 }
      );
    } else {
      setCurrentCoords({ lat: lat || 23.8103, lng: lng || 90.4125, area: area || "Dhaka" });
    }
  }, [area, lat, lng]);

  const fetchWeather = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get("/external/weather", {
        params: {
          area: currentCoords.area || "Dhaka",
          lat: currentCoords.lat || 23.8103,
          lng: currentCoords.lng || 90.4125,
        },
      });
      if (res.data.success) {
        setWeather(res.data);
        setWeatherStatus(res.data.is_realtime ? "Live" : "Offline");
      }
    } catch {
      setWeatherStatus("Offline");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentCoords.lat && currentCoords.lng) {
      fetchWeather();
      const interval = window.setInterval(fetchWeather, 5 * 60 * 1000);
      return () => window.clearInterval(interval);
    }
  }, [currentCoords]);

  if (loading || !weather) {
    return (
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          background: "rgba(255,255,255,0.18)",
          backdropFilter: "blur(8px)",
          padding: "6px 14px",
          borderRadius: "20px",
          fontSize: "0.82rem",
          color: "#fff",
          fontWeight: 600,
          marginBottom: "1.25rem",
          opacity: 0.75,
        }}
      >
        <CloudSun size={16} className="spin-icon" /> Fetching real-time weather…
      </div>
    );
  }

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "12px",
        background: "rgba(255,255,255,0.18)",
        backdropFilter: "blur(8px)",
        padding: "7px 16px",
        borderRadius: "24px",
        fontSize: "0.85rem",
        color: "#fff",
        fontWeight: 600,
        marginBottom: "1.25rem",
        flexWrap: "wrap",
      }}
    >
      {/* Weather icon or fallback */}
      {weather.condition_icon ? (
        <img
          src={weather.condition_icon}
          alt={weather.condition}
          style={{ width: 28, height: 28, objectFit: "contain" }}
        />
      ) : (
        <CloudSun size={18} />
      )}

      <span>
        {weather.area || "Dhaka"} Rooftops •{" "}
        <strong>{weather.temp}°C</strong>{" "}
        <span style={{ opacity: 0.85 }}>({weather.condition})</span>
      </span>

      <span style={{ opacity: 0.5 }}>|</span>

      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <Droplets size={14} /> {weather.humidity}%
      </span>

      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <Wind size={14} /> {weather.wind_speed} km/h
      </span>

      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <CloudRain size={14} /> {weather.rain_probability || weather.rain_chance || "0%"}
      </span>

      {/* Real-time Free API badge */}
      <span
        style={{
          fontSize: "0.68rem",
          background: weather.is_realtime ? "rgba(34, 197, 94, 0.3)" : "rgba(255,255,255,0.2)",
          padding: "2px 8px",
          borderRadius: "10px",
          opacity: 0.9,
          textTransform: "uppercase",
          letterSpacing: "0.03em",
          display: "flex",
          alignItems: "center",
          gap: "4px",
        }}
        title={`Weather Source: ${weather.source} | Status: ${weatherStatus}`}
      >
        {weatherStatus === "Live" ? "🟢" : weatherStatus === "Delayed" ? "🟡" : "🔴"} {weatherStatus}
      </span>

      {/* Refresh button */}
      <button
        onClick={fetchWeather}
        title="Refresh real-time weather"
        style={{
          background: "none",
          border: "none",
          color: "#fff",
          cursor: "pointer",
          padding: 0,
          display: "flex",
          alignItems: "center",
          opacity: 0.85,
        }}
      >
        <RefreshCw size={14} />
      </button>
    </div>
  );
}
