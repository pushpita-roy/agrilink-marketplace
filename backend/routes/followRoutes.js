const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");
const followController = require("../controllers/followController");

const router = express.Router();
router.use(authMiddleware, requireRole("buyer"));
router.get("/", followController.listFollows);
router.post("/:gardenerId", followController.followGardener);
router.delete("/:gardenerId", followController.unfollowGardener);

module.exports = router;
