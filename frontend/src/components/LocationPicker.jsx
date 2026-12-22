import { useState } from "react";
import { DHAKA_AREAS } from "../constants/locations";
import { Compass } from "lucide-react";
import axiosClient from "../api/axiosClient";

export default function LocationPicker({ value, onChange }) {
  const [locating, setLocating] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const isValidCoordinate = (coordinate, minimum, maximum) => {
    if (coordinate === null || coordinate === undefined || coordinate === "") return false;
    const numericValue = Number(coordinate);
    return Number.isFinite(numericValue) && numericValue >= minimum && numericValue <= maximum;
  };

  // Select an area from the dropdown.
  const handleDropdownSelect = (e) => {
    const areaName = e.target.value;
    const selected = DHAKA_AREAS.find((a) => a.name === areaName);

    if (selected) {
      onChange({
        general_area: selected.name,
        latitude: selected.lat,
        longitude: selected.lng,
      });
      setStatusMessage(`Selected area: ${selected.name}`);
    } else {
      onChange({ general_area: "", latitude: null, longitude: null });
      setStatusMessage("");
    }
  };

  // Use browser geolocation to select a nearby area while masking the exact address.
  const handleDetectNearestArea = () => {
    setLocating(true);
    setStatusMessage("Detecting nearest neighborhood...");

    const applyCoordinates = (latitude, longitude, sourceLabel = "GPS") => {
      if (!isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
        setLocating(false);
        setStatusMessage("We could not verify your coordinates. Select your neighborhood from the list.");
        return;
      }
      const detectedLatitude = Number(latitude);
      const detectedLongitude = Number(longitude);
      // Find the nearest dropdown area with the Haversine formula.
      let nearestArea = null;
      let shortestDist = Infinity;

      DHAKA_AREAS.forEach((area) => {
        const dLat = ((area.lat - detectedLatitude) * Math.PI) / 180;
        const dLng = ((area.lng - detectedLongitude) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((detectedLatitude * Math.PI) / 180) *
            Math.cos((area.lat * Math.PI) / 180) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = 6371 * c; // Distance in KM

        if (distance < shortestDist) {
          shortestDist = distance;
          nearestArea = area;
        }
      });

      if (nearestArea) {
        onChange({
          general_area: nearestArea.name,
          latitude: nearestArea.lat,
          longitude: nearestArea.lng,
        });
        const label = ["default", "fallback"].includes(sourceLabel)
          ? "Dhaka fallback estimate"
          : sourceLabel === "ip"
            ? "Approximate location"
            : "GPS location";
        setStatusMessage(`${label}: ${nearestArea.name} (~${shortestDist.toFixed(1)} km away). Exact coordinates are not shared with buyers.`);
      }
      setLocating(false);
    };

    const detectByIp = async () => {
      try {
        const response = await axiosClient.get("/external/geolocation");
        const latitude = response.data?.latitude;
        const longitude = response.data?.longitude;
        if (!response.data?.success || !isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
          throw new Error("The location service did not return valid coordinates.");
        }
        const sourceLabel = ["default", "fallback"].includes(response.data.source) ? response.data.source : "ip";
        applyCoordinates(latitude, longitude, sourceLabel);
      } catch (error) {
        setLocating(false);
        setStatusMessage(error.response?.data?.message || "Could not detect your location. Select your neighborhood from the list.");
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          applyCoordinates(position.coords.latitude, position.coords.longitude, "GPS");
        },
        (error) => {
          console.warn("GPS unavailable; trying approximate IP geolocation:", error.message);
          void detectByIp();
        },
        { timeout: 12000, maximumAge: 60000, enableHighAccuracy: false }
      );
    } else {
      void detectByIp();
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#374151" }}>
        📍 Rooftop Location / General Area *
      </label>

      <div style={{ display: "flex", gap: "8px" }}>
        <select
          value={value?.general_area || ""}
          onChange={handleDropdownSelect}
          style={{
            flex: 1,
            padding: "0.75rem",
            borderRadius: "8px",
            border: "1px solid #d1d5db",
            background: "#fff",
            fontSize: "0.9rem",
          }}
          required
        >
          <option value="">Select Dhaka Thana / Neighborhood...</option>
          {DHAKA_AREAS.map((loc) => (
            <option key={loc.name} value={loc.name}>
              {loc.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleDetectNearestArea}
          disabled={locating}
          title="Detect nearest area and mask exact address"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            border: "1px solid #1e7040",
            background: "#eaf6ee",
            color: "#1e7040",
            fontWeight: 700,
            fontSize: "0.85rem",
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <Compass size={16} /> {locating ? "Locating..." : "Auto-Detect"}
        </button>
      </div>

      {statusMessage && (
        <span style={{ fontSize: "0.8rem", color: "#166534", fontWeight: 600 }}>
          {statusMessage}
        </span>
      )}
      <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>
        Residential privacy note: Buyers will see only your selected general
        area and designated pickup spot.
      </span>
    </div>
  );
}
