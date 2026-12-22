const axios = require("axios");

// Weather keys
const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY || "";
const WEATHERAPI_KEY = process.env.WEATHERAPI_KEY || "";

// ── Rooftop tip generator ──────────────────────────────────────────────────
function generateRooftopTip(temp, humidity, conditionText = "") {
  const cond = conditionText.toLowerCase();
  if (cond.includes("rain") || cond.includes("drizzle") || cond.includes("thunder")) {
    return "Rain expected — move potted seedlings to sheltered spots and suspend watering.";
  }
  if (temp > 34) {
    return "Extreme heat — water containers twice (before 8 AM & after 5 PM) and use shade netting.";
  }
  if (temp > 30) {
    return "Hot day — apply organic mulch (cocopeat/dry leaves) around roots to retain moisture.";
  }
  if (humidity > 85) {
    return "Very high humidity — inspect leaves for fungal spots and improve container drainage.";
  }
  if (humidity > 75) {
    return "High humidity — spray diluted neem emulsion at dusk to deter aphids and leafminers.";
  }
  if (temp < 18) {
    return "Cool weather — reduce watering frequency; cold-sensitive herbs may need overnight covering.";
  }
  return "Favourable rooftop conditions — a great day for transplanting seedlings or pruning herbs.";
}

function generateWeatherAlerts(temp, humidity, windSpeed, rainMm, conditionText = "") {
  const alerts = [];
  const condition = conditionText.toLowerCase();
  if (rainMm >= 20 || condition.includes("heavy rain")) alerts.push({ headline: "Heavy rain alert", severity: "high" });
  if (condition.includes("thunder") || windSpeed >= 45) alerts.push({ headline: "Storm or strong wind alert", severity: "high" });
  if (temp >= 38 || temp <= 12) alerts.push({ headline: "Extreme temperature alert", severity: "medium" });
  if (humidity >= 90) alerts.push({ headline: "Very high humidity alert", severity: "low" });
  return alerts;
}

function getWeatherFreshness(observedAtEpoch, fetchedAt = new Date()) {
  const observedAt = Number(observedAtEpoch);
  if (!Number.isFinite(observedAt) || observedAt <= 0) return { status: "Delayed", age_minutes: null };
  const ageMinutes = Math.max(0, Math.floor((fetchedAt.getTime() / 1000 - observedAt) / 60));
  const status = ageMinutes <= 10 ? "Live" : ageMinutes <= 30 ? "Delayed" : "Stale";
  return { status, age_minutes: ageMinutes };
}

// ── Haversine Geodesic Distance (Free Math Formula) ──────────────────────────
function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // distance in km
}

// ── Open-Meteo (100% Free Open API, No Key Required, Real-Time) ─────────────
async function fetchFromOpenMeteo(lat, lng, areaName) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
    `&timezone=auto&forecast_days=3`;

  const { data } = await axios.get(url, { timeout: 6000 });
  const c = data.current || {};
  const d = data.daily || {};

  const WMO_DATA = {
    0: { text: "Clear Sky", icon: "https://openweathermap.org/img/wn/01d@2x.png" },
    1: { text: "Mainly Clear", icon: "https://openweathermap.org/img/wn/02d@2x.png" },
    2: { text: "Partly Cloudy", icon: "https://openweathermap.org/img/wn/03d@2x.png" },
    3: { text: "Overcast", icon: "https://openweathermap.org/img/wn/04d@2x.png" },
    45: { text: "Foggy", icon: "https://openweathermap.org/img/wn/50d@2x.png" },
    48: { text: "Depositing Rime Fog", icon: "https://openweathermap.org/img/wn/50d@2x.png" },
    51: { text: "Light Drizzle", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    53: { text: "Moderate Drizzle", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    55: { text: "Dense Drizzle", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    61: { text: "Slight Rain", icon: "https://openweathermap.org/img/wn/10d@2x.png" },
    63: { text: "Moderate Rain", icon: "https://openweathermap.org/img/wn/10d@2x.png" },
    65: { text: "Heavy Rain", icon: "https://openweathermap.org/img/wn/10d@2x.png" },
    71: { text: "Slight Snowfall", icon: "https://openweathermap.org/img/wn/13d@2x.png" },
    73: { text: "Moderate Snowfall", icon: "https://openweathermap.org/img/wn/13d@2x.png" },
    75: { text: "Heavy Snowfall", icon: "https://openweathermap.org/img/wn/13d@2x.png" },
    80: { text: "Slight Rain Showers", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    81: { text: "Moderate Rain Showers", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    82: { text: "Violent Rain Showers", icon: "https://openweathermap.org/img/wn/09d@2x.png" },
    95: { text: "Thunderstorm", icon: "https://openweathermap.org/img/wn/11d@2x.png" },
    96: { text: "Thunderstorm with Hail", icon: "https://openweathermap.org/img/wn/11d@2x.png" },
    99: { text: "Heavy Thunderstorm with Hail", icon: "https://openweathermap.org/img/wn/11d@2x.png" },
  };

  const temp = Math.round(c.temperature_2m ?? 28);
  const feels_like = Math.round(c.apparent_temperature ?? temp);
  const humidity = c.relative_humidity_2m ?? c.relativehumidity_2m ?? 60;
  const wind_speed = Math.round(c.wind_speed_10m ?? c.windspeed_10m ?? 8);
  const code = c.weather_code ?? c.weathercode ?? 0;
  const wmoInfo = WMO_DATA[code] || { text: "Clear Sky", icon: "https://openweathermap.org/img/wn/01d@2x.png" };
  const condition = wmoInfo.text;
  const is_day = c.is_day ?? 1;

  const forecast = (d.time || []).map((date, i) => {
    const fCode = d.weather_code?.[i] ?? d.weathercode?.[i] ?? 0;
    const fInfo = WMO_DATA[fCode] || { text: "Clear", icon: null };
    return {
      date,
      max_temp: Math.round(d.temperature_2m_max?.[i] ?? temp),
      min_temp: Math.round(d.temperature_2m_min?.[i] ?? temp - 5),
      condition: fInfo.text,
      condition_icon: fInfo.icon,
      rain_chance: d.precipitation_probability_max?.[i] ?? 0,
      rain_mm: d.precipitation_sum?.[i] ?? 0,
    };
  });

  const rain_chance = forecast[0]?.rain_chance ?? Math.round((c.precipitation || 0) > 0 ? 80 : 10);
  const rain_mm = c.precipitation ?? forecast[0]?.rain_mm ?? 0;
  const fetchedAt = new Date();
  const providerUpdatedAt = c.time || fetchedAt.toISOString();
  const providerEpoch = c.time
    ? Math.floor(Date.parse(`${c.time}:00Z`) / 1000) - Number(data.utc_offset_seconds || 0)
    : Math.floor(fetchedAt.getTime() / 1000);
  const freshness = getWeatherFreshness(providerEpoch, fetchedAt);

  return {
    success: true,
    source: "open-meteo (free real-time api)",
    is_realtime: freshness.status === "Live",
    weather_status: freshness.status,
    area: areaName || "Dhaka",
    city: areaName || "Dhaka",
    country: "Bangladesh",
    temp,
    feels_like,
    humidity,
    wind_speed,
    condition,
    condition_icon: wmoInfo.icon,
    description: condition,
    rain_mm,
    rain_chance: `${rain_chance}%`,
    rain_probability: `${rain_chance}%`,
    is_day,
    last_updated: providerUpdatedAt,
    provider_updated_at: providerUpdatedAt,
    provider_updated_epoch: providerEpoch,
    fetched_at: fetchedAt.toISOString(),
    data_age_minutes: freshness.age_minutes,
    forecast,
    alerts: generateWeatherAlerts(temp, humidity, wind_speed, rain_mm, condition),
    rooftop_tip: generateRooftopTip(temp, humidity, condition),
  };
}

// ── OpenWeatherMap (Free Tier API) ──────────────────────────────────────────
async function fetchFromOpenWeather(lat, lng, areaName) {
  if (!OPENWEATHER_API_KEY) throw new Error("No OpenWeather API key found");
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${OPENWEATHER_API_KEY}&units=metric`;
  const { data } = await axios.get(url, { timeout: 5000 });

  const temp = Math.round(data.main?.temp ?? 28);
  const feels_like = Math.round(data.main?.feels_like ?? temp);
  const humidity = data.main?.humidity ?? 65;
  const wind_speed = Math.round((data.wind?.speed ?? 3) * 3.6); // m/s to km/h
  const condition = data.weather?.[0]?.main || "Clear";
  const description = data.weather?.[0]?.description || condition;
  const iconCode = data.weather?.[0]?.icon || "01d";
  const condition_icon = `https://openweathermap.org/img/wn/${iconCode}@2x.png`;
  const rain_mm = data.rain?.["1h"] || 0;
  const rain_chance = condition.toLowerCase().includes("rain") ? 85 : 15;

  const fetchedAt = new Date();
  const freshness = getWeatherFreshness(data.dt, fetchedAt);
  return {
    success: true,
    source: "openweathermap (free api)",
    is_realtime: freshness.status === "Live",
    weather_status: freshness.status,
    area: areaName || data.name || "Dhaka",
    city: data.name || areaName || "Dhaka",
    country: data.sys?.country || "BD",
    temp,
    feels_like,
    humidity,
    wind_speed,
    condition,
    condition_icon,
    description,
    rain_mm,
    rain_chance: `${rain_chance}%`,
    rain_probability: `${rain_chance}%`,
    is_day: iconCode.includes("d") ? 1 : 0,
    last_updated: data.dt ? new Date(data.dt * 1000).toISOString() : null,
    provider_updated_at: data.dt ? new Date(data.dt * 1000).toISOString() : null,
    fetched_at: fetchedAt.toISOString(),
    data_age_minutes: freshness.age_minutes,
    forecast: [
      {
        date: new Date().toISOString().split("T")[0],
        max_temp: Math.round(data.main?.temp_max ?? temp + 2),
        min_temp: Math.round(data.main?.temp_min ?? temp - 3),
        condition,
        condition_icon,
        rain_chance,
        rain_mm,
      },
    ],
    alerts: generateWeatherAlerts(temp, humidity, wind_speed, rain_mm, condition),
    rooftop_tip: generateRooftopTip(temp, humidity, condition),
  };
}

// ── WeatherAPI.com (Free Tier API) ──────────────────────────────────────────
async function fetchFromWeatherAPI(lat, lng, areaName) {
  if (!WEATHERAPI_KEY) throw new Error("No WeatherAPI key found");
  const url = `https://api.weatherapi.com/v1/forecast.json?key=${WEATHERAPI_KEY}&q=${lat},${lng}&days=3&aqi=no&alerts=yes`;
  const { data } = await axios.get(url, { timeout: 5000 });

  const current = data.current;
  const today = data.forecast?.forecastday?.[0]?.day || {};
  const alerts = data.alerts?.alert || [];

  const temp = Math.round(current.temp_c);
  const humidity = current.humidity;
  const wind_speed = Math.round(current.wind_kph);
  const condition = current.condition?.text || "Clear";
  const condition_icon = current.condition?.icon ? `https:${current.condition.icon}` : null;
  const currentEpoch = current.last_updated_epoch || Math.floor(Date.now() / 1000);
  const currentHour = (data.forecast?.forecastday || [])
    .flatMap((day) => day.hour || [])
    .reduce((best, hour) => {
      if (!best) return hour;
      return Math.abs(hour.time_epoch - currentEpoch) < Math.abs(best.time_epoch - currentEpoch) ? hour : best;
    }, null);
  const rain_mm = Number(current.precip_mm ?? 0);
  const rain_chance = currentHour?.chance_of_rain ?? today.daily_chance_of_rain ?? 0;
  const uv_index = current.uv ?? 0;
  const feels_like = Math.round(current.feelslike_c);

  const forecast = (data.forecast?.forecastday || []).map((d) => ({
    date: d.date,
    max_temp: Math.round(d.day.maxtemp_c),
    min_temp: Math.round(d.day.mintemp_c),
    condition: d.day.condition?.text || "",
    condition_icon: d.day.condition?.icon ? `https:${d.day.condition.icon}` : null,
    rain_chance: Number(d.day.daily_chance_of_rain ?? 0),
    rain_mm: d.day.totalprecip_mm ?? 0,
  }));

  const fetchedAt = new Date();
  const freshness = getWeatherFreshness(current.last_updated_epoch, fetchedAt);

  return {
    success: true,
    source: "weatherapi (free api)",
    is_realtime: freshness.status === "Live",
    weather_status: freshness.status,
    area: areaName || data.location?.name || "Dhaka",
    city: data.location?.name || "Dhaka",
    coordinates: {
      requested: { lat, lng },
      resolved: { lat: data.location?.lat ?? null, lng: data.location?.lon ?? null },
      resolved_location: data.location?.name || null,
    },
    country: data.location?.country,
    temp,
    feels_like,
    humidity,
    wind_speed,
    condition,
    condition_icon,
    description: condition,
    rain_mm,
    daily_rain_mm: today.totalprecip_mm ?? 0,
    rain_chance: `${rain_chance}%`,
    rain_probability: `${rain_chance}%`,
    hourly_rain_chance: rain_chance,
    uv_index,
    last_updated: current.last_updated,
    provider_updated_at: current.last_updated,
    provider_updated_epoch: current.last_updated_epoch,
    fetched_at: fetchedAt.toISOString(),
    data_age_minutes: freshness.age_minutes,
    forecast,
    alerts: alerts.map((a) => ({ headline: a.headline, severity: a.severity })),
    rooftop_tip: generateRooftopTip(temp, humidity, condition),
  };
}

// ── GET /api/external/weather ───────────────────────────────────────────────
const getWeather = async (req, res) => {
  const { area, lat, lng } = req.query;

  const latitude = parseFloat(lat) || 23.8103;
  const longitude = parseFloat(lng) || 90.4125;
  const areaName = area || "Dhaka";

  // 1. WeatherAPI is the configured primary provider.
  try {
    const result = await fetchFromWeatherAPI(latitude, longitude, areaName);
    return res.status(200).json(result);
  } catch (err1) {
    console.warn("WeatherAPI notice:", err1.message);
  }

  // 2. Open-Meteo fallback (no key required).
  try {
    const result = await fetchFromOpenMeteo(latitude, longitude, areaName);
    return res.status(200).json(result);
  } catch (err2) {
    console.warn("Open-Meteo API notice:", err2.message);
  }

  // 3. OpenWeatherMap fallback (optional key).
  try {
    const result = await fetchFromOpenWeather(latitude, longitude, areaName);
    return res.status(200).json(result);
  } catch (err3) {
    console.warn("OpenWeather notice:", err3.message);
  }

  // 4. Fallback if offline/in sandbox
  return res.status(200).json({
    success: true,
    source: "fallback",
    is_realtime: false,
    weather_status: "Offline",
    area: areaName,
    city: areaName,
    temp: 30,
    feels_like: 32,
    humidity: 55,
    wind_speed: 8,
    condition: "Partly Cloudy",
    condition_icon: "https://openweathermap.org/img/wn/02d@2x.png",
    description: "Partly Cloudy",
    rain_chance: "15%",
    rain_probability: "15%",
    rain_mm: 0,
    daily_rain_mm: 0,
    fetched_at: new Date().toISOString(),
    forecast: [],
    alerts: generateWeatherAlerts(30, 55, 8, 0, "Partly Cloudy"),
    rooftop_tip: "Water rooftop containers early morning to prevent evaporation.",
  });
};

// ── GET /api/external/geolocation (Free IP Geolocation API) ─────────────────
const getGeolocation = async (req, res) => {
  try {
    // Get client IP or use provided ip query
    let clientIp = req.query.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "";
    if (clientIp.includes(",")) clientIp = clientIp.split(",")[0].trim();
    if (clientIp === "::1" || clientIp === "127.0.0.1" || clientIp.startsWith("192.168.") || clientIp.startsWith("10.")) {
      clientIp = ""; // Localhost -> let IP API detect public IP automatically
    }

    const apiUrl = clientIp ? `http://ip-api.com/json/${clientIp}` : "http://ip-api.com/json/";
    const { data } = await axios.get(apiUrl, { timeout: 5000 });

    if (data.status === "success" || data.lat) {
      return res.status(200).json({
        success: true,
        source: "ip-api (free geolocation api)",
        latitude: data.lat,
        longitude: data.lon,
        city: data.city || "Dhaka",
        region: data.regionName || "Dhaka Division",
        country: data.country || "Bangladesh",
        timezone: data.timezone,
        ip: data.query,
      });
    }

    // Default to Dhaka coordinates
    return res.status(200).json({
      success: true,
      source: "default",
      latitude: 23.8103,
      longitude: 90.4125,
      city: "Dhaka",
      country: "Bangladesh",
    });
  } catch (err) {
    console.error("Free Geolocation API error:", err.message);
    return res.status(200).json({
      success: true,
      source: "fallback",
      latitude: 23.8103,
      longitude: 90.4125,
      city: "Dhaka",
      country: "Bangladesh",
    });
  }
};

// ── GET /api/external/distance (Free Distance Measure via OSRM / Geodesic) ──
const getDistance = async (req, res) => {
  try {
    const origin_lat = Number(req.query.origin_lat ?? req.body?.origin_lat ?? req.query.user_lat);
    const origin_lng = Number(req.query.origin_lng ?? req.body?.origin_lng ?? req.query.user_lng);
    const dest_lat = Number(req.query.dest_lat ?? req.body?.dest_lat ?? req.query.gardener_lat);
    const dest_lng = Number(req.query.dest_lng ?? req.body?.dest_lng ?? req.query.gardener_lng);

    if (
      !Number.isFinite(origin_lat) || !Number.isFinite(origin_lng) ||
      !Number.isFinite(dest_lat) || !Number.isFinite(dest_lng) ||
      origin_lat < -90 || origin_lat > 90 || dest_lat < -90 || dest_lat > 90 ||
      origin_lng < -180 || origin_lng > 180 || dest_lng < -180 || dest_lng > 180
    ) {
      return res.status(400).json({
        success: false,
        message: "Origin and destination coordinates must be valid latitude and longitude values.",
      });
    }

    // Always calculate Haversine geodesic distance as baseline
    const haversineDistKm = calculateHaversineDistance(origin_lat, origin_lng, dest_lat, dest_lng);

    // Try OSRM (Open Source Routing Machine, free public routing distance API)
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin_lng},${origin_lat};${dest_lng},${dest_lat}?overview=false`;
      const { data } = await axios.get(osrmUrl, { timeout: 5000 });

      if (data.code === "Ok" && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const distKm = Number((route.distance / 1000).toFixed(2));
        const durationMins = Math.round(route.duration / 60);
        const walkingMins = Math.round((distKm / 4.5) * 60);
        const cyclingMins = Math.round((distKm / 15) * 60);

        return res.status(200).json({
          success: true,
          source: "osrm-free-routing-api",
          distance_km: distKm,
          distance_meters: Math.round(route.distance),
          duration_mins: durationMins,
          walking_mins: walkingMins,
          cycling_mins: cyclingMins,
          formatted: `${distKm} km (~${walkingMins} min walk / ${cyclingMins} min cycle)`,
          origin: { lat: origin_lat, lng: origin_lng },
          destination: { lat: dest_lat, lng: dest_lng },
        });
      }
    } catch (osrmErr) {
      console.warn("OSRM routing distance API notice:", osrmErr.message);
    }

    // Geodesic Haversine fallback
    const roundedDistKm = Number(haversineDistKm.toFixed(2));
    const walkingMins = Math.round((roundedDistKm / 4.5) * 60);
    const cyclingMins = Math.round((roundedDistKm / 15) * 60);
    const drivingMins = Math.round((roundedDistKm / 25) * 60);

    return res.status(200).json({
      success: true,
      source: "haversine-geodesic-free-api",
      distance_km: roundedDistKm,
      distance_meters: Math.round(roundedDistKm * 1000),
      duration_mins: drivingMins,
      walking_mins: walkingMins,
      cycling_mins: cyclingMins,
      formatted: `${roundedDistKm} km (~${walkingMins} min walk / ${cyclingMins} min cycle)`,
      origin: { lat: origin_lat, lng: origin_lng },
      destination: { lat: dest_lat, lng: dest_lng },
    });
  } catch (err) {
    console.error("Distance measurement error:", err.message);
    return res.status(500).json({ success: false, message: "Could not calculate distance." });
  }
};

// ── GET /api/external/reverse-geocode (OpenStreetMap Nominatim Free API) ───
const reverseGeocode = async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ success: false, message: "Latitude and longitude are required." });
    }

    const latitude = Number(lat);
    const longitude = Number(lng);

    if (
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
    ) {
      return res.status(400).json({ success: false, message: "Invalid coordinates." });
    }

    const response = await axios.get("https://nominatim.openstreetmap.org/reverse", {
      params: { lat: latitude, lon: longitude, format: "json" },
      headers: { "User-Agent": "AgriLink/1.0 (rooftop-agri-platform)" },
      timeout: 5000,
    });

    return res.status(200).json({
      success: true,
      source: "nominatim-openstreetmap-free-api",
      address: response.data.address || {},
      display_name: response.data.display_name || "",
    });
  } catch (error) {
    console.error("Reverse Geocoding Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not detect the location." });
  }
};

module.exports = {
  getWeather,
  getWeatherForArea: getWeather,
  getDistance,
  getGeolocation,
  reverseGeocode,
  calculateHaversineDistance,
};
