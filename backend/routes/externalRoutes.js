const express = require("express");
const router = express.Router();
const {
  getWeather,
  reverseGeocode,
  getGeolocation,
  getDistance,
} = require("../controllers/externalApiController");

router.get("/weather", getWeather);
router.get("/reverse-geocode", reverseGeocode);
router.get("/geolocation", getGeolocation);
router.get("/distance", getDistance);
router.post("/distance", getDistance);

module.exports = router;
