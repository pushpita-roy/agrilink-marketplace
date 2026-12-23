const express = require("express");
const http = require("http");
const cors = require("cors");
require("dotenv").config();
const db = require("./config/db");
const path = require("path");
const fs = require("fs");

const defaultUploadDir = path.join(__dirname, "uploads");
const uploadDir = process.env.UPLOADS_DIR || defaultUploadDir;
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const bundledProductImages = path.join(defaultUploadDir, "product-images");
const persistentProductImages = path.join(uploadDir, "product-images");
if (path.resolve(bundledProductImages) !== path.resolve(persistentProductImages) && fs.existsSync(bundledProductImages)) {
  fs.mkdirSync(persistentProductImages, { recursive: true });
  for (const filename of fs.readdirSync(bundledProductImages)) {
    const sourcePath = path.join(bundledProductImages, filename);
    const destinationPath = path.join(persistentProductImages, filename);
    if (fs.statSync(sourcePath).isFile() && !fs.existsSync(destinationPath)) {
      fs.copyFileSync(sourcePath, destinationPath);
    }
  }
}
const bundledPlaceholderImage = path.join(defaultUploadDir, "neighbourhood-harvest.svg");
const persistentPlaceholderImage = path.join(uploadDir, "neighbourhood-harvest.svg");
if (path.resolve(bundledPlaceholderImage) !== path.resolve(persistentPlaceholderImage) && fs.existsSync(bundledPlaceholderImage) && !fs.existsSync(persistentPlaceholderImage)) {
  fs.copyFileSync(bundledPlaceholderImage, persistentPlaceholderImage);
}

const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const orderRoutes = require("./routes/orderRoutes");
const userRoutes = require("./routes/userRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const externalRoutes = require("./routes/externalRoutes");
const chatbotRoutes = require("./routes/chatbotRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const reportRoutes = require("./routes/reportRoutes");
const chatRoutes = require("./routes/chatRoutes");
const negotiationRoutes = require("./routes/negotiationRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const inventoryRoutes = require("./routes/inventoryRoutes");
const deliveryRoutes = require("./routes/deliveryRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const disputeRoutes = require("./routes/disputeRoutes");
const couponRoutes = require("./routes/couponRoutes");
const verificationRoutes = require("./routes/verificationRoutes");
const activityLogRoutes = require("./routes/activityLogRoutes");
const wishlistRoutes = require("./routes/wishlistRoutes");
const followRoutes = require("./routes/followRoutes");
const platformSettingsRoutes = require("./routes/platformSettingsRoutes");
const pickupSlotRoutes = require("./routes/pickupSlotRoutes");
const financialRoutes = require("./routes/financialRoutes");
const reverseAuctionRoutes = require("./routes/reverseAuctionRoutes");
const { ensureReverseAuctionTables } = require("./services/reverseAuctionService");

const { initSocket } = require("./services/socketService");
const { securityHeaders, rateLimit } = require("./middleware/security");

async function ensureNotificationLinkColumns() {
  const [columns] = await db.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME IN ('related_negotiation_id', 'related_auction_id')",
  );
  const names = new Set(columns.map((column) => column.COLUMN_NAME));
  if (!names.has("related_negotiation_id")) await db.query("ALTER TABLE notifications ADD COLUMN related_negotiation_id INT UNSIGNED NULL, ADD KEY idx_notifications_negotiation (related_negotiation_id)");
  if (!names.has("related_auction_id")) await db.query("ALTER TABLE notifications ADD COLUMN related_auction_id INT UNSIGNED NULL, ADD KEY idx_notifications_auction (related_auction_id)");
}

async function ensureCartPriceColumn() {
  const [columns] = await db.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cart_items' AND COLUMN_NAME = 'unit_price'",
  );
  if (!columns.length) await db.query("ALTER TABLE cart_items ADD COLUMN unit_price DECIMAL(10,2) NULL AFTER quantity");
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(securityHeaders);

const clientOrigins = (process.env.CLIENT_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || clientOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin is not allowed by CORS."));
    },
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use("/uploads", express.static(uploadDir));
app.get("/healthz", (req, res) => res.json({ success: true }));
app.get("/sitemap.xml", async (req, res, next) => {
  try {
    const [products] = await db.query(
      "SELECT product_id, updated_at, created_at FROM products WHERE deleted_at IS NULL AND availability <> 'paused' ORDER BY product_id",
    );
    const baseUrl = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const urls = [
      { path: "/", changefreq: "daily", priority: "1.0" },
      { path: "/explore", changefreq: "daily", priority: "0.9" },
      { path: "/about", changefreq: "monthly", priority: "0.7" },
      ...products.map((product) => ({
        path: `/products/${encodeURIComponent(product.product_id)}`,
        lastmod: product.updated_at || product.created_at,
        changefreq: "daily",
        priority: "0.8",
      })),
    ];
    const xml = urls.map((url) => [
      "  <url>",
      `    <loc>${baseUrl}${url.path}</loc>`,
      url.lastmod ? `    <lastmod>${new Date(url.lastmod).toISOString()}</lastmod>` : "",
      `    <changefreq>${url.changefreq}</changefreq>`,
      `    <priority>${url.priority}</priority>`,
      "  </url>",
    ].filter(Boolean).join("\n")).join("\n");
    res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>`);
  } catch (error) {
    return next(error);
  }
});

app.use("/api/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication requests. Please try again later.",
}), authRoutes);
app.use("/api/products", productRoutes);
app.use(
  "/api/orders",
  orderRoutes,
);
app.use("/api/users", userRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/external", externalRoutes);
app.use("/api/chatbot", chatbotRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/chat", chatRoutes);

app.use("/api/negotiations", negotiationRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/disputes", disputeRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/verifications", verificationRoutes);
app.use("/api/activity-logs", activityLogRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/follows", followRoutes);
app.use("/api/platform-settings", platformSettingsRoutes);
app.use("/api/pickup-slots", pickupSlotRoutes);
app.use("/api/finance", financialRoutes);
app.use("/api/reverse-auctions", reverseAuctionRoutes);

const frontendDistDir = path.resolve(__dirname, "../frontend/dist");
if (fs.existsSync(frontendDistDir)) {
  app.use((req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' ws: wss: stun:; media-src 'self' blob:",
    );
    next();
  });
  app.use(express.static(frontendDistDir));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/") || req.path.startsWith("/uploads/") || !req.accepts("html")) {
      return next();
    }
    return res.sendFile(path.join(frontendDistDir, "index.html"));
  });
} else {
  app.get("/", (req, res) => {
    res.send("AgriLink Hyperlocal Marketplace API is running!");
  });
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  let status = error.statusCode || error.status || 500;
  if (error.message === "Origin is not allowed by CORS.") status = 403;
  if (error.code === "LIMIT_FILE_SIZE") status = 413;
  if (error.code?.startsWith("LIMIT_")) status = 400;
  if (error.type === "entity.too.large") status = 413;
  if (status >= 500) console.error("Request failed:", error.message);
  return res.status(status).json({
    success: false,
    message: status >= 500 ? "An unexpected server error occurred." : error.message,
  });
});

async function startServer() {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must be configured with at least 32 characters.");
    }
    const connection = await db.getConnection();
    console.log(
      "✅ AgriLink Database Connected Successfully to port " +
        (process.env.DB_PORT || 3307),
    );
    connection.release();
    await ensureNotificationLinkColumns();
    await ensureCartPriceColumn();
    await ensureReverseAuctionTables();

    const PORT = Number(process.env.PORT) || 5000;

    const server = http.createServer(app);
    initSocket(server);
    server.listen(PORT, "0.0.0.0", () => {
      console.log("SERVER IS ACTUALLY LISTENING:", server.address());
    });

    server.on("error", (error) => {
      console.error("SERVER START ERROR:", error);
    });
  } catch (error) {
    console.error("❌ Database Connection Failed:", error.message);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
