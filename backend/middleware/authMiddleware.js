require("dotenv").config();
const jwt = require("jsonwebtoken");
const db = require("../config/db");

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized! Please provide authorization token.",
    });
  }

  const token = authHeader.split(" ")[1];

  let decoded;
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT_SECRET is not configured");
    decoded = jwt.verify(token, secret);
  } catch {
    return res
      .status(401)
      .json({ success: false, message: "Token is invalid or expired." });
  }

  const userId = Number(decoded.userId || decoded.user_id || decoded.id);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return res.status(401).json({ success: false, message: "Token does not identify a valid user." });
  }

  try {
    const [users] = await db.query(
      "SELECT role, account_status FROM users WHERE user_id = ?",
      [userId],
    );
    if (!users.length) {
      return res.status(401).json({ success: false, message: "Account is no longer available." });
    }
    if (users[0].account_status !== "active") {
      return res.status(403).json({ success: false, message: "This account is not active." });
    }

    req.user = { ...decoded, userId, user_id: userId, role: users[0].role, account_status: users[0].account_status };
    return next();
  } catch (error) {
    console.error("Authentication account check failed:", error.message);
    return res.status(503).json({ success: false, message: "Could not verify account status." });
  }
};

module.exports = authMiddleware;
module.exports.verifyToken = authMiddleware;
module.exports.authMiddleware = authMiddleware;
