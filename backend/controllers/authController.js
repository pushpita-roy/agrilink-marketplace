const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const writeActivityLog = require("../services/activityLog");

// ── Validation Helpers ────────────────────────────────────────────────────────
const ALLOWED_EMAIL_DOMAINS = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com"];

function validatePassword(password) {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least 1 uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must contain at least 1 lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least 1 number.";
  }
  if (!/[#@!$%^&*()_+=\-[\]{};':"\\|,.<>/?~`]/.test(password)) {
    return "Password must contain at least 1 special character (e.g. #, @).";
  }
  return null;
}

function validateEmailDomain(email) {
  if (!email) return "Email address is required.";
  const clean = email.toLowerCase().trim();
  const domainMatch = clean.match(/^[^\s@]+@([^\s@]+)$/);
  if (!domainMatch) {
    return "Please enter a valid email address.";
  }
  const domain = domainMatch[1];
  if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) {
    return "Email domain must be @gmail.com, @yahoo.com, @hotmail.com, or @outlook.com.";
  }
  return null;
}

function validateContactNumber(phone) {
  if (!phone) return null; // optional
  const phoneRegex = /^\+880\s1[3-9]\d{8}$/;
  if (!phoneRegex.test(phone.trim())) {
    return "Contact Number must be in the format +880 1[3-9]XXXXXXXX (e.g. +880 1712345678).";
  }
  return null;
}

const register = async (req, res) => {
  try {
    const fullName = req.body.full_name || req.body.fullName;
    const { email, password, role, username, phone } = req.body;

    if (!fullName || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields (Full name, Email, Password).",
      });
    }

    // 1. Validate email domain
    const emailErr = validateEmailDomain(email);
    if (emailErr) {
      return res.status(400).json({ success: false, message: emailErr });
    }

    // 2. Validate strong password
    const passwordErr = validatePassword(password);
    if (passwordErr) {
      return res.status(400).json({ success: false, message: passwordErr });
    }

    // 3. Validate contact number if supplied
    if (phone) {
      const phoneErr = validateContactNumber(phone);
      if (phoneErr) {
        return res.status(400).json({ success: false, message: phoneErr });
      }
    }

    const assignedRole = role === "gardener" ? "gardener" : "buyer";
    const cleanEmail = email.toLowerCase().trim();
    const cleanUsername = username ? username.toLowerCase().trim() : cleanEmail.split("@")[0] + "_" + Math.floor(1000 + Math.random() * 9000);

    // Check if email already registered
    const [existingEmail] = await db.query(
      "SELECT user_id FROM users WHERE email = ?",
      [cleanEmail]
    );

    if (existingEmail.length > 0) {
      return res.status(400).json({
        success: false,
        message: "An account with this email already exists. Please log in.",
      });
    }

    // Check if username taken
    const [existingUsername] = await db.query(
      "SELECT user_id FROM users WHERE username = ?",
      [cleanUsername]
    );

    let finalUsername = cleanUsername;
    if (existingUsername.length > 0) {
      finalUsername = cleanUsername + "_" + Math.floor(1000 + Math.random() * 9000);
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Insert into users table
    const [result] = await db.query(
      `INSERT INTO users (full_name, username, email, password_hash, role, account_status)
       VALUES (?, ?, ?, ?, ?, 'active')`,
      [fullName.trim(), finalUsername, cleanEmail, passwordHash, assignedRole]
    );

    const newUserId = result.insertId;

    // Create role-specific profile
    if (assignedRole === "gardener") {
      await db.query(
        `INSERT INTO gardener_profiles (user_id, phone, general_area, pickup_information, latitude, longitude, gardening_bio)
         VALUES (?, ?, 'Mirpur-2', 'Direct pickup from rooftop garden', 23.8067, 90.3638, 'Urban rooftop gardener growing chemical-free organic vegetables and herbs.')`,
        [newUserId, phone?.trim() || null]
      );
    } else {
      await db.query(
        `INSERT INTO buyer_profiles (user_id, phone, general_area)
         VALUES (?, ?, 'Mirpur-2')`,
        [newUserId, phone?.trim() || null]
      );
      await db.query(
        `INSERT INTO buyer_preferences (buyer_user_id, preferred_categories, min_price, max_price, search_radius_km)
         VALUES (?, ?, 0, 500, 3.00)`,
        [newUserId, JSON.stringify(["vegetables", "herbs"])]
      );
    }

    // Create a welcome notification
    await db.query(
      `INSERT INTO notifications (user_id, title, message, notification_type)
       VALUES (?, 'Welcome to AgriLink!', 'Your account has been created successfully. Welcome to zero food-mile urban gardening!', 'account')`,
      [newUserId]
    );

    return res.status(201).json({
      success: true,
      message: "Account created successfully! Please sign in.",
      role: assignedRole,
    });
  } catch (error) {
    console.error("Register Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Registration failed. Please try again.",
    });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    const [rows] = await db.query("SELECT * FROM users WHERE email = ? OR username = ?", [
      cleanEmail,
      cleanEmail,
    ]);

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const user = rows[0];

    if (user.account_status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your account is not active. Please contact platform administration.",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        userId: user.user_id,
        user_id: user.user_id,
        email: user.email,
        role: user.role,
        fullName: user.full_name,
        username: user.username,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.status(200).json({
      success: true,
      message: "Logged in successfully!",
      token,
      user: {
        userId: user.user_id,
        fullName: user.full_name,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error, please try again later.",
    });
  }
};

// Forgot Password - Initiate Reset
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: "Please provide your email address." });
    }

    const emailErr = validateEmailDomain(email);
    if (emailErr) {
      return res.status(400).json({ success: false, message: emailErr });
    }

    const cleanEmail = email.toLowerCase().trim();
    const [users] = await db.query("SELECT user_id, full_name FROM users WHERE email = ?", [cleanEmail]);

    if (users.length === 0) {
      return res.status(200).json({
        success: true,
        message: "If an account exists for that email, reset instructions will be provided.",
      });
    }

    const user = users[0];
    // Generate secure random reset token
    const rawToken = crypto.randomBytes(24).toString("hex");

    // Invalidate old active tokens for this user
    await db.query("DELETE FROM password_reset_tokens WHERE user_id = ?", [user.user_id]);

    // Insert new token valid for 1 hour
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
      [user.user_id, crypto.createHash("sha256").update(rawToken).digest("hex")]
    );

    const response = {
      success: true,
      message: "If an account exists for that email, reset instructions will be provided.",
    };
    if (process.env.NODE_ENV !== "production") {
      response.resetToken = rawToken;
    }
    return res.status(200).json(response);
  } catch (error) {
    console.error("Forgot Password Error:", error);
    return res.status(500).json({ success: false, message: "Could not process password reset." });
  }
};

// Reset Password - Verify Token & Update Password
const resetPassword = async (req, res) => {
  const { token, new_password, confirm_password } = req.body || {};
  if (!token || typeof token !== "string" || !new_password) {
    return res.status(400).json({ success: false, message: "Reset token and new password are required." });
  }

  if (confirm_password && new_password !== confirm_password) {
    return res.status(400).json({ success: false, message: "Passwords do not match." });
  }

  const passErr = validatePassword(new_password);
  if (passErr) return res.status(400).json({ success: false, message: passErr });

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT reset_id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()
       FOR UPDATE`,
      [crypto.createHash("sha256").update(token).digest("hex")],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token. Please request a new one.",
      });
    }

    const record = rows[0];

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(new_password, salt);

    // Update user password
    await connection.query("UPDATE users SET password_hash = ? WHERE user_id = ?", [passwordHash, record.user_id]);

    // Mark token as used
    await connection.query("UPDATE password_reset_tokens SET used_at = NOW() WHERE reset_id = ?", [record.reset_id]);

    // Create notification
    await connection.query(
      `INSERT INTO notifications (user_id, title, message, notification_type)
       VALUES (?, 'Password Changed', 'Your password was successfully updated.', 'account')`,
      [record.user_id],
    );
    await writeActivityLog(connection, {
      actorUserId: record.user_id,
      action: "password.reset",
      entityType: "user",
      entityId: record.user_id,
      details: {},
    });
    await connection.commit();

    return res.status(200).json({
      success: true,
      message: "Password reset successful! You can now log in with your new password.",
    });
  } catch (error) {
    await connection.rollback();
    console.error("Reset Password Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not reset password." });
  } finally {
    connection.release();
  }
};

module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
};
