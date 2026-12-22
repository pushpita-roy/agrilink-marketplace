const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");
const db = require("../config/db");

const uploadDir = process.env.UPLOADS_DIR || path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ── Storage config ─────────────────────────────────────────────────────────
const makeStorage = (prefix) =>
  multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, `${prefix}-${uniqueSuffix}${ext}`);
    },
  });

// Use opaque, unique filenames so one account cannot overwrite another user's image.
const avatarStorage = makeStorage("avatar");

const imageFilter = (req, file, cb) => {
  const allowed = {
    ".jpg": ["image/jpeg", "image/jpg", "image/pjpeg"],
    ".jpeg": ["image/jpeg", "image/jpg", "image/pjpeg"],
    ".png": ["image/png"],
    ".webp": ["image/webp"],
  };
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed[ext]?.includes(file.mimetype.toLowerCase())) return cb(null, true);
  const error = new Error("Only JPEG, PNG, and WebP images are allowed.");
  error.status = 400;
  cb(error);
};

async function hasValidImageSignature(file) {
  const handle = await fs.promises.open(file.path, "r");
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (["image/jpeg", "image/jpg", "image/pjpeg"].includes(file.mimetype.toLowerCase())) {
      return bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    }
    if (file.mimetype === "image/png") {
      return bytesRead >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    if (file.mimetype === "image/webp") {
      return bytesRead >= 12 && header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
    }
    return false;
  } finally {
    await handle.close();
  }
}

async function removeUploadedFile(filePath) {
  if (!filePath) return;
  try { await fs.promises.unlink(filePath); } catch { /* ignore cleanup failures */ }
}

const cropUpload = multer({
  storage: makeStorage("crop"),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter,
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: imageFilter,
});

// ── POST /api/upload/crop-image ────────────────────────────────────────────
router.post("/crop-image", authMiddleware, requireRole("gardener"), cropUpload.single("image"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: "No image file received." });
  }
  if (!(await hasValidImageSignature(req.file))) {
    await removeUploadedFile(req.file.path);
    return res.status(400).json({ success: false, message: "Image contents do not match the uploaded file type." });
  }
  const baseUrl = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`;
  const imageUrl = `${baseUrl.replace(/\/$/, "")}/uploads/${req.file.filename}`;
  return res.json({ success: true, imageUrl });
});

// ── POST /api/upload/avatar  (requires auth) ───────────────────────────────
// Saves the file and immediately updates the user's profile_image column.
router.post("/avatar", authMiddleware, avatarUpload.single("avatar"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: "No avatar file received." });
  }
  if (!(await hasValidImageSignature(req.file))) {
    await removeUploadedFile(req.file.path);
    return res.status(400).json({ success: false, message: "Image contents do not match the uploaded file type." });
  }

  // Remove old files with other extensions if this user changed format (e.g. .jpg to .png)
  const currentExt = path.extname(req.file.filename).toLowerCase();
  const baseName = path.basename(req.file.filename, currentExt);
  const commonExts = [".jpg", ".jpeg", ".png", ".webp"];
  for (const ext of commonExts) {
    if (ext !== currentExt) {
      const oldFilePath = path.join(uploadDir, `${baseName}${ext}`);
      if (fs.existsSync(oldFilePath)) {
        try { fs.unlinkSync(oldFilePath); } catch (e) { /* ignore */ }
      }
    }
  }

  const baseUrl = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host") || "localhost:5000"}`;
  const imageUrl = `${baseUrl.replace(/\/$/, "")}/uploads/${req.file.filename}?v=${Date.now()}`;
  const userId = req.user.userId || req.user.user_id || req.user.id;
  const role = req.user.role;

  try {
    if (role === "gardener") {
      // Upsert gardener_profiles.profile_image
      const [rows] = await db.query(
        "SELECT gardener_profile_id FROM gardener_profiles WHERE user_id = ?",
        [userId]
      );
      if (rows.length > 0) {
        await db.query(
          "UPDATE gardener_profiles SET profile_image = ? WHERE user_id = ?",
          [imageUrl, userId]
        );
      } else {
        await db.query(
          "INSERT INTO gardener_profiles (user_id, profile_image, general_area) VALUES (?, ?, 'Mirpur-2')",
          [userId, imageUrl]
        );
      }
    } else if (role === "buyer") {
      const [rows] = await db.query(
        "SELECT buyer_profile_id FROM buyer_profiles WHERE user_id = ?",
        [userId]
      );
      if (rows.length > 0) {
        await db.query(
          "UPDATE buyer_profiles SET profile_image = ? WHERE user_id = ?",
          [imageUrl, userId]
        );
      } else {
        await db.query(
          "INSERT INTO buyer_profiles (user_id, profile_image, general_area) VALUES (?, ?, 'Mirpur-2')",
          [userId, imageUrl]
        );
      }
    } else if (role === "admin") {
      await db.query(
        "UPDATE users SET profile_image = ? WHERE user_id = ? AND role = 'admin'",
        [imageUrl, userId],
      );
    }
    return res.json({ success: true, imageUrl });
  } catch (err) {
    await removeUploadedFile(req.file.path);
    console.error("Avatar DB update error:", err);
    return res.status(500).json({ success: false, message: "Could not save avatar to profile." });
  }
});

module.exports = router;
