const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { after, before, test } = require("node:test");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { io: createSocketClient } = require("socket.io-client");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const testDatabase = "agrilink_audit_test_" + process.pid + "_" + Date.now();
const testSecret = "integration-test-secret-agrilink-only-2026";
const databaseOptions = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3307,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};

let adminConnection;
let appDatabase;
let server;
let socketServer;
const socketClients = [];
const uploadedTestFiles = [];
let baseUrl;
let buyerId;
let secondBuyerId;
let gardenerId;
let secondGardenerId;
let adminId;
let resetUserId;
let resetUserEmail;
let productId;
let orderId;
let pickupOtp;

function tokenFor(userId, role) {
  return jwt.sign({ userId, role, fullName: "Integration " + role }, testSecret, { expiresIn: "1h" });
}

async function request(method, endpoint, token, body) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(baseUrl + endpoint, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const responseBody = await response.json();
  return { status: response.status, body: responseBody };
}

async function requestText(endpoint, token) {
  const response = await fetch(baseUrl + endpoint, {
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  return { status: response.status, contentType: response.headers.get("content-type"), body: await response.text() };
}

async function uploadRequest(endpoint, token, fieldName, filename, buffer, mimeType) {
  const form = new FormData();
  form.append(fieldName, new Blob([buffer], { type: mimeType }), filename);
  const response = await fetch(baseUrl + endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: form,
  });
  return { status: response.status, body: await response.json() };
}

async function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const client = createSocketClient(baseUrl, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
      timeout: 3000,
    });
    socketClients.push(client);
    const timeout = setTimeout(() => {
      client.disconnect();
      reject(new Error("Socket connection timed out."));
    }, 4000);
    client.once("connect_error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    client.once("connect", () => {
      client.once("presence:update", () => {
        clearTimeout(timeout);
        resolve(client);
      });
      client.emit("user:join");
    });
  });
}

function waitForSocketEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for socket event ${eventName}.`)), timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timeout);
      resolve(payload);
    });
  });
}

async function insertUser(role, suffix) {
  const [result] = await appDatabase.query(
    "INSERT INTO users (full_name, username, email, password_hash, role, account_status) VALUES (?, ?, ?, ?, ?, 'active')",
    ["Integration " + role, "audit_" + suffix, "audit_" + suffix + "@example.test", "not-used-in-token-tests", role],
  );
  return result.insertId;
}

before(async () => {
  adminConnection = await mysql.createConnection({ ...databaseOptions, multipleStatements: true });
  await adminConnection.query("CREATE DATABASE " + testDatabase + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

  const schemaPath = path.join(__dirname, "..", "..", "agrilink_database_schema.sql");
  const schema = fs.readFileSync(schemaPath, "utf8")
    .replace("CREATE DATABASE IF NOT EXISTS agrilink_db", "CREATE DATABASE IF NOT EXISTS " + testDatabase)
    .replace("USE agrilink_db;", "USE " + testDatabase + ";");
  await adminConnection.query(schema);

  process.env.DB_NAME = testDatabase;
  process.env.JWT_SECRET = testSecret;
  process.env.NODE_ENV = "test";
  appDatabase = require("../config/db");

  const migrationBuyerId = await insertUser("buyer", "migration_buyer");
  const migrationGardenerId = await insertUser("gardener", "migration_gardener");
  const [migrationCompleted] = await appDatabase.query(
    `INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount,
       order_status, delivery_type, payment_method, payment_status,
       platform_commission_rate, platform_commission_amount, gardener_earnings)
     VALUES (?, ?, 'MIGRATION-COMPLETED', 100, 100, 'completed', 'self_pickup', 'cash_on_pickup', 'confirmed', 6.25, 6.25, 93.75)`,
    [migrationBuyerId, migrationGardenerId],
  );
  const [migrationPending] = await appDatabase.query(
    `INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount,
       order_status, delivery_type, payment_method, payment_status,
       platform_commission_rate, platform_commission_amount, gardener_earnings)
     VALUES (?, ?, 'MIGRATION-PENDING', 100, 100, 'pending', 'self_pickup', 'cash_on_pickup', 'pending', 5, 5, 95)`,
    [migrationBuyerId, migrationGardenerId],
  );
  const [migrationRefunded] = await appDatabase.query(
    `INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount,
       order_status, delivery_type, payment_method, payment_status,
       platform_commission_rate, platform_commission_amount, gardener_earnings)
     VALUES (?, ?, 'MIGRATION-REFUNDED', 100, 100, 'refunded', 'self_pickup', 'cash_on_pickup', 'refunded', 6.25, 6.25, 93.75)`,
    [migrationBuyerId, migrationGardenerId],
  );
  const migrationFiles = [
    "005_financial_commission_analytics.sql",
    "006_reverse_refunded_commission.sql",
    "008_followed_product_notifications.sql",
  ];
  const migrationConnection = await appDatabase.getConnection();
  try {
    for (let run = 0; run < 2; run += 1) {
      for (const file of migrationFiles) {
        const migrationSql = fs.readFileSync(path.join(__dirname, "..", "migrations", file), "utf8");
        const migrationStatements = migrationSql.split(";").map((statement) => statement.trim()).filter(Boolean);
        for (const statement of migrationStatements) await migrationConnection.query(statement);
      }
    }
  } finally {
    migrationConnection.release();
  }
  const [backfilledRows] = await appDatabase.query(
    "SELECT order_id, order_status, platform_commission_rate, platform_commission_amount, gardener_earnings, commission_calculated_at, completed_at FROM orders WHERE order_id IN (?, ?, ?) ORDER BY order_id",
    [migrationCompleted.insertId, migrationPending.insertId, migrationRefunded.insertId],
  );
  assert.equal(Number(backfilledRows[0].platform_commission_rate), 6.25);
  assert.equal(Number(backfilledRows[0].platform_commission_amount), 6.25);
  assert.equal(Number(backfilledRows[0].gardener_earnings), 93.75);
  assert.ok(backfilledRows[0].commission_calculated_at);
  assert.ok(backfilledRows[0].completed_at);
  assert.equal(Number(backfilledRows[1].platform_commission_amount), 0);
  assert.equal(Number(backfilledRows[1].gardener_earnings), 0);
  assert.equal(backfilledRows[1].commission_calculated_at, null);
  assert.equal(Number(backfilledRows[2].platform_commission_amount), 0);
  assert.equal(Number(backfilledRows[2].gardener_earnings), 0);
  assert.equal(backfilledRows[2].commission_calculated_at, null);
  await appDatabase.query("DELETE FROM orders WHERE order_id IN (?, ?, ?)", [migrationCompleted.insertId, migrationPending.insertId, migrationRefunded.insertId]);
  await appDatabase.query("DELETE FROM users WHERE user_id IN (?, ?)", [migrationBuyerId, migrationGardenerId]);

  const appModule = require("../server");
  server = http.createServer(appModule.app);
  socketServer = require("../services/socketService").initSocket(server);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = "http://127.0.0.1:" + server.address().port;

  buyerId = await insertUser("buyer", "buyer_one");
  secondBuyerId = await insertUser("buyer", "buyer_two");
  gardenerId = await insertUser("gardener", "gardener_one");
  secondGardenerId = await insertUser("gardener", "gardener_two");
  adminId = await insertUser("admin", "admin_one");
  resetUserEmail = `audit_reset_${process.pid}_${Date.now()}@gmail.com`;
  const [resetUser] = await appDatabase.query(
    "INSERT INTO users (full_name, username, email, password_hash, role, account_status) VALUES ('Reset Test User', ?, ?, ?, 'buyer', 'active')",
    ["audit_reset_" + process.pid, resetUserEmail, await bcrypt.hash("OldPass!123", 4)],
  );
  resetUserId = resetUser.insertId;
  await appDatabase.query(
    "INSERT INTO gardener_profiles (user_id, general_area, pickup_information, latitude, longitude, location_visibility) VALUES (?, 'Dhaka', 'Test rooftop pickup', 23.7808875, 90.2792375, 'area_only')",
    [gardenerId],
  );
  await appDatabase.query(
    "INSERT INTO gardener_profiles (user_id, general_area) VALUES (?, 'Dhaka')",
    [secondGardenerId],
  );
  await appDatabase.query("INSERT INTO buyer_profiles (user_id, general_area) VALUES (?, 'Dhaka')", [buyerId]);
  await appDatabase.query(
    "INSERT INTO products (gardener_user_id, product_name, category, price, quantity_available, quantity_reserved, unit, availability, allow_negotiation, minimum_acceptable_price) VALUES (?, 'Audit Tomato', 'vegetables', 100, 10, 0, 'kg', 'available', 1, 50)",
    [gardenerId],
  );
  const [products] = await appDatabase.query("SELECT product_id FROM products WHERE gardener_user_id = ?", [gardenerId]);
  productId = products[0].product_id;

  const [orders] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status, pickup_preference, platform_commission_rate, platform_commission_amount, gardener_earnings) VALUES (?, ?, ?, 200, 200, 'ready_for_pickup', 'self_pickup', 'bkash_manual', 'pending', 'Afternoon', 5, 10, 190)",
    [buyerId, gardenerId, "AUDIT-" + Date.now()],
  );
  orderId = orders.insertId;
  await appDatabase.query(
    "INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, line_total, unit_snapshot) VALUES (?, ?, 'Audit Tomato', 100, 2, 200, 'kg')",
    [orderId, productId],
  );
  await appDatabase.query("UPDATE products SET quantity_reserved = 2 WHERE product_id = ?", [productId]);
  const pickupOtpService = require("../services/pickupOtpService");
  pickupOtp = pickupOtpService.createPickupOtp();
  await appDatabase.query(
    "UPDATE orders SET pickup_otp_hash = ?, pickup_otp_expires_at = DATE_ADD(NOW(), INTERVAL 30 MINUTE) WHERE order_id = ?",
    [pickupOtp.hash, orderId],
  );
});

after(async () => {
  for (const client of socketClients) client.disconnect();
  for (const uploadedFile of uploadedTestFiles) {
    try { fs.unlinkSync(uploadedFile); } catch { /* the isolated test file may already be gone */ }
  }
  if (socketServer) await new Promise((resolve) => socketServer.close(resolve));
  if (server) {
    server.closeAllConnections?.();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  }
  if (appDatabase) await appDatabase.end();
  if (adminConnection) {
    await adminConnection.query("DROP DATABASE IF EXISTS " + testDatabase);
    await adminConnection.end();
  }
});

test("role-scoped buyer, gardener, admin, payment, pickup, and review workflows persist correctly", async () => {
  const buyerToken = tokenFor(buyerId, "buyer");
  const secondBuyerToken = tokenFor(secondBuyerId, "buyer");
  const gardenerToken = tokenFor(gardenerId, "gardener");
  const secondGardenerToken = tokenFor(secondGardenerId, "gardener");
  const adminToken = tokenFor(adminId, "admin");
  let response;

  response = await request("POST", "/api/auth/forgot-password", null, { email: "missing_audit@gmail.com" });
  assert.equal(response.status, 200);
  assert.equal(Object.hasOwn(response.body, "resetToken"), false);
  response = await request("POST", "/api/auth/forgot-password", null, { email: resetUserEmail });
  assert.equal(response.status, 200);
  assert.match(response.body.resetToken, /^[a-f0-9]{48}$/);
  const resetToken = response.body.resetToken;
  const [storedResetToken] = await appDatabase.query("SELECT token_hash FROM password_reset_tokens WHERE user_id = ?", [resetUserId]);
  assert.notEqual(storedResetToken[0].token_hash, resetToken);
  response = await request("POST", "/api/auth/reset-password", null, { token: resetToken, new_password: "weak" });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/auth/reset-password", null, {
    token: resetToken,
    new_password: "NewPass!456",
    confirm_password: "DifferentPass!456",
  });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/auth/reset-password", null, {
    token: resetToken,
    new_password: "NewPass!456",
    confirm_password: "NewPass!456",
  });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/auth/reset-password", null, {
    token: resetToken,
    new_password: "NewPass!456",
    confirm_password: "NewPass!456",
  });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/auth/login", null, { email: resetUserEmail, password: "NewPass!456" });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/auth/login", null, { email: resetUserEmail, password: "OldPass!123" });
  assert.equal(response.status, 401);

  response = await request("POST", "/api/auth/register", null, {
    full_name: "Integration New Buyer",
    email: `audit_register_${process.pid}_${Date.now()}@gmail.com`,
    username: `audit_register_${process.pid}`,
    password: "weak",
  });
  assert.equal(response.status, 400);
  const registeredEmail = `audit_register_${process.pid}_${Date.now()}@gmail.com`;
  response = await request("POST", "/api/auth/register", null, {
    full_name: "Integration New Gardener",
    email: registeredEmail,
    username: `audit_register_${process.pid}`,
    password: "GardenPass!456",
    role: "gardener",
    phone: "+880 1712345678",
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.role, "gardener");
  const [registeredUsers] = await appDatabase.query(
    "SELECT user_id, role, account_status FROM users WHERE username = ?",
    [`audit_register_${process.pid}`],
  );
  assert.equal(registeredUsers.length, 1);
  assert.equal(registeredUsers[0].role, "gardener");
  assert.equal(registeredUsers[0].account_status, "active");
  const registeredUserId = registeredUsers[0].user_id;
  const [registeredProfiles] = await appDatabase.query(
    "SELECT phone FROM gardener_profiles WHERE user_id = ?",
    [registeredUserId],
  );
  assert.equal(registeredProfiles[0].phone, "+880 1712345678");
  const [welcomeNotifications] = await appDatabase.query(
    "SELECT notification_id FROM notifications WHERE user_id = ? AND title = 'Welcome to AgriLink!'",
    [registeredUserId],
  );
  assert.equal(welcomeNotifications.length, 1);
  response = await request("POST", "/api/auth/login", null, {
    email: registeredEmail,
    password: "GardenPass!456",
  });
  assert.equal(response.status, 200);
  const registeredBuyerEmail = `audit_register_buyer_${process.pid}_${Date.now()}@gmail.com`;
  response = await request("POST", "/api/auth/register", null, {
    full_name: "Integration New Buyer",
    email: registeredBuyerEmail,
    username: `audit_register_buyer_${process.pid}`,
    password: "BuyerPass!456",
    role: "buyer",
    phone: "+880 1812345678",
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.role, "buyer");
  const [registeredBuyerRows] = await appDatabase.query(
    "SELECT user_id, role FROM users WHERE email = ?",
    [registeredBuyerEmail],
  );
  assert.equal(registeredBuyerRows.length, 1);
  assert.equal(registeredBuyerRows[0].role, "buyer");
  const registeredBuyerId = registeredBuyerRows[0].user_id;
  const [registeredBuyerProfiles] = await appDatabase.query(
    "SELECT phone FROM buyer_profiles WHERE user_id = ?",
    [registeredBuyerId],
  );
  assert.equal(registeredBuyerProfiles[0].phone, "+880 1812345678");
  const [registeredBuyerPreferences] = await appDatabase.query(
    "SELECT buyer_user_id FROM buyer_preferences WHERE buyer_user_id = ?",
    [registeredBuyerId],
  );
  assert.equal(registeredBuyerPreferences.length, 1);
  response = await request("POST", "/api/auth/login", null, {
    email: registeredBuyerEmail,
    password: "BuyerPass!456",
  });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/auth/register", null, {
    full_name: "Duplicate Email",
    email: registeredBuyerEmail,
    username: `audit_duplicate_${process.pid}`,
    password: "BuyerPass!456",
    role: "buyer",
  });
  assert.equal(response.status, 400);

  response = await request("POST", "/api/auth/forgot-password", null, { email: resetUserEmail });
  assert.equal(response.status, 200);
  const expiredResetToken = response.body.resetToken;
  await appDatabase.query(
    "UPDATE password_reset_tokens SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE user_id = ?",
    [resetUserId],
  );
  response = await request("POST", "/api/auth/reset-password", null, {
    token: expiredResetToken,
    new_password: "ExpiredPass!789",
  });
  assert.equal(response.status, 400);

  const [notificationIds] = await appDatabase.query(
    "INSERT INTO notifications (user_id, title, message, notification_type) VALUES (?, 'Audit notification one', 'Private to buyer one.', 'audit'), (?, 'Audit notification two', 'Private to buyer two.', 'audit')",
    [buyerId, secondBuyerId],
  );
  const buyerNotificationId = notificationIds.insertId;
  const secondBuyerNotificationId = buyerNotificationId + 1;
  response = await request("GET", "/api/notifications", buyerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((item) => item.title === "Audit notification one"), true);
  assert.equal(response.body.data.some((item) => item.title === "Audit notification two"), false);
  response = await request("PUT", `/api/notifications/${secondBuyerNotificationId}/read`, buyerToken);
  assert.equal(response.status, 200);
  const [foreignNotificationRows] = await appDatabase.query(
    "SELECT is_read FROM notifications WHERE notification_id = ?",
    [secondBuyerNotificationId],
  );
  assert.equal(Number(foreignNotificationRows[0].is_read), 0);
  response = await request("PUT", `/api/notifications/${buyerNotificationId}/read`, buyerToken);
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/notifications/read-all", buyerToken);
  assert.equal(response.status, 200);
  const [notificationReadStates] = await appDatabase.query(
    "SELECT user_id, is_read FROM notifications WHERE notification_id IN (?, ?)",
    [buyerNotificationId, secondBuyerNotificationId],
  );
  assert.equal(Number(notificationReadStates.find((item) => Number(item.user_id) === buyerId).is_read), 1);
  assert.equal(Number(notificationReadStates.find((item) => Number(item.user_id) === secondBuyerId).is_read), 0);

  const buyerSocket = await connectSocket(buyerToken);
  const gardenerSocket = await connectSocket(gardenerToken);
  let receivedChat = waitForSocketEvent(gardenerSocket, "chat:received");
  let sentChat = waitForSocketEvent(buyerSocket, "chat:sent");
  let incomingMessageNotification = waitForSocketEvent(gardenerSocket, "notification:new");
  buyerSocket.emit("chat:send", { receiver_id: gardenerId, message_text: "Socket integration message" });
  const [receivedSocketMessage, sentSocketMessage, socketMessageNotification] = await Promise.all([
    receivedChat,
    sentChat,
    incomingMessageNotification,
  ]);
  assert.equal(receivedSocketMessage.message_text, "Socket integration message");
  assert.equal(sentSocketMessage.message_text, "Socket integration message");
  assert.equal(socketMessageNotification.notification_type, "chat");
  assert.equal(socketMessageNotification.sender_name, "Integration buyer");
  assert.equal(Number(socketMessageNotification.message_id), Number(receivedSocketMessage.message_id));
  let [socketMessages] = await appDatabase.query(
    "SELECT COUNT(*) AS count FROM messages WHERE sender_id = ? AND receiver_id = ? AND message_text = ?",
    [buyerId, gardenerId, "Socket integration message"],
  );
  assert.equal(Number(socketMessages[0].count), 1);

  let buyerContacts = await request("GET", "/api/chat/contacts", buyerToken);
  assert.equal(buyerContacts.status, 200);
  assert.equal(buyerContacts.body.contacts.some((contact) => Number(contact.user_id) === gardenerId), true);
  response = await request("GET", "/api/chat/contacts", adminToken);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.contacts, []);
  response = await request("GET", "/api/chat/messages/" + adminId, buyerToken);
  assert.equal(response.status, 404);
  const httpChatReceived = waitForSocketEvent(gardenerSocket, "chat:received");
  const httpMessageNotification = waitForSocketEvent(gardenerSocket, "notification:new");
  response = await request("POST", "/api/chat/send", buyerToken, {
    receiver_id: gardenerId,
    message_text: "HTTP chat fallback message",
  });
  assert.equal(response.status, 201);
  assert.equal((await httpChatReceived).message_text, "HTTP chat fallback message");
  const httpMessageNotice = await httpMessageNotification;
  assert.equal(httpMessageNotice.notification_type, "chat");
  assert.equal(httpMessageNotice.sender_name, "Integration buyer");

  await appDatabase.query("UPDATE gardener_profiles SET location_visibility = 'hidden' WHERE user_id = ?", [gardenerId]);
  buyerContacts = await request("GET", "/api/chat/contacts", buyerToken);
  const hiddenGardenerContact = buyerContacts.body.contacts.find((contact) => Number(contact.user_id) === gardenerId);
  assert.equal(hiddenGardenerContact.general_area, null);
  await appDatabase.query("UPDATE gardener_profiles SET location_visibility = 'area_only' WHERE user_id = ?", [gardenerId]);

  response = await request("GET", "/api/users/gardeners/" + gardenerId);
  assert.equal(response.status, 200);
  assert.equal(response.body.gardener.general_area, "Dhaka");
  assert.equal(Object.hasOwn(response.body.gardener, "latitude"), false);
  assert.equal(Object.hasOwn(response.body.gardener, "pickup_information"), false);
  await appDatabase.query("UPDATE gardener_profiles SET location_visibility = 'approximate' WHERE user_id = ?", [gardenerId]);
  response = await request("GET", "/api/users/gardeners/" + gardenerId);
  assert.equal(response.body.gardener.latitude, 23.78);
  assert.equal(response.body.gardener.longitude, 90.28);
  await appDatabase.query("UPDATE gardener_profiles SET location_visibility = 'hidden' WHERE user_id = ?", [gardenerId]);
  response = await request("GET", "/api/users/gardeners/" + gardenerId);
  assert.equal(response.body.gardener.general_area, null);
  assert.equal(Object.hasOwn(response.body.gardener, "latitude"), false);
  await appDatabase.query("UPDATE gardener_profiles SET location_visibility = 'area_only' WHERE user_id = ?", [gardenerId]);

  response = await request("PUT", "/api/users/gardener-profile", gardenerToken, { general_area: "Uttara" });
  assert.equal(response.status, 200);
  let [gardenerProfileRows] = await appDatabase.query(
    "SELECT general_area, pickup_information, latitude, longitude, location_visibility FROM gardener_profiles WHERE user_id = ?",
    [gardenerId],
  );
  assert.equal(gardenerProfileRows[0].general_area, "Uttara");
  assert.equal(gardenerProfileRows[0].pickup_information, "Test rooftop pickup");
  assert.equal(Number(gardenerProfileRows[0].latitude), 23.7808875);
  assert.equal(gardenerProfileRows[0].location_visibility, "area_only");
  response = await request("PUT", "/api/users/gardener-profile", gardenerToken, { location_visibility: "exact" });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/users/gardener-profile", gardenerToken, { general_area: "Dhaka" });
  assert.equal(response.status, 200);

  response = await request("GET", "/api/users/buyer-profile", buyerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.preferences.min_price, 0);
  response = await request("PUT", "/api/users/buyer-profile", buyerToken, {
    full_name: "Integration Buyer Updated",
    user_id: secondBuyerId,
  });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/users/buyer-profile", buyerToken);
  assert.equal(response.body.profile.full_name, "Integration Buyer Updated");
  assert.equal(response.body.preferences.max_price, 500);
  response = await request("PUT", "/api/users/buyer-profile", buyerToken, {
    min_price: 0,
    max_price: 0,
    search_radius_km: 0,
  });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/users/buyer-profile", buyerToken);
  assert.equal(response.body.preferences.max_price, 0);
  assert.equal(response.body.preferences.search_radius_km, 0);
  response = await request("PUT", "/api/users/buyer-profile", buyerToken, { min_price: 101, max_price: 100 });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/users/buyer-profile", buyerToken, { preferred_categories: "vegetables" });
  assert.equal(response.status, 400);

  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", adminToken, { status: "suspended" });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/wishlist", secondBuyerToken);
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", adminToken, { status: "active" });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/wishlist", secondBuyerToken);
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", adminToken, { status: "pending" });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/wishlist", secondBuyerToken);
  assert.equal(response.status, 403);
  await assert.rejects(connectSocket(secondBuyerToken), /Unauthorized socket connection/);
  response = await request("POST", "/api/auth/login", null, { email: "audit_buyer_two@example.test", password: "unknown" });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", adminToken, { status: "active" });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/wishlist", secondBuyerToken);
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", buyerToken, { status: "suspended" });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/users/admin/" + secondBuyerId + "/status", adminToken, { status: "invalid" });
  assert.equal(response.status, 400);

  response = await request("POST", "/api/verifications/submit", gardenerToken, {
    verification_type: "phone",
    document_path: "https://example.test/verification/phone.pdf",
    notes: "Initial test submission",
  });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/verifications/my", gardenerToken);
  assert.equal(response.status, 200);
  const verificationId = response.body.data[0].verification_id;
  response = await request("POST", "/api/verifications/submit", gardenerToken, { verification_type: "unsupported" });
  assert.equal(response.status, 400);
  response = await request("GET", "/api/verifications/admin/all", buyerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/verifications/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((entry) => entry.verification_id === verificationId), true);
  response = await request("PUT", "/api/verifications/" + verificationId + "/review", gardenerToken, { status: "verified" });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/verifications/" + verificationId + "/review", adminToken, { status: "invalid" });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/verifications/" + verificationId + "/review", adminToken, { status: "verified", notes: "Verified for integration test." });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/verifications/gardener/" + gardenerId + "/badges");
  assert.deepEqual(response.body.badges, ["phone"]);
  response = await request("POST", "/api/verifications/submit", gardenerToken, {
    verification_type: "phone",
    notes: "Resubmitted for another check",
  });
  assert.equal(response.status, 200);
  let [verificationRows] = await appDatabase.query(
    "SELECT status, reviewed_at, reviewed_by_admin_id, document_path FROM user_verifications WHERE verification_id = ?",
    [verificationId],
  );
  assert.equal(verificationRows[0].status, "pending");
  assert.equal(verificationRows[0].reviewed_at, null);
  assert.equal(verificationRows[0].reviewed_by_admin_id, null);
  assert.ok(verificationRows[0].document_path);

  const samplePng = fs.readFileSync(path.join(__dirname, "..", "..", "frontend", "public", "agrilink-mark.png"));
  response = await uploadRequest("/api/upload/crop-image", gardenerToken, "image", "audit-crop.png", Buffer.from("not a PNG"), "image/png");
  assert.equal(response.status, 400);
  response = await uploadRequest("/api/upload/crop-image", buyerToken, "image", "audit-denied.png", samplePng, "image/png");
  assert.equal(response.status, 403);
  response = await uploadRequest("/api/upload/crop-image", gardenerToken, "image", "audit-crop.png", samplePng, "image/png");
  assert.equal(response.status, 200);
  const cropFile = path.join(__dirname, "..", "uploads", path.basename(new URL(response.body.imageUrl).pathname));
  uploadedTestFiles.push(cropFile);
  assert.deepEqual(fs.readFileSync(cropFile), samplePng);
  response = await uploadRequest("/api/upload/avatar", buyerToken, "avatar", "audit-avatar.png", samplePng, "image/png");
  assert.equal(response.status, 200);
  const avatarFile = path.join(__dirname, "..", "uploads", path.basename(new URL(response.body.imageUrl).pathname.split("?")[0]));
  uploadedTestFiles.push(avatarFile);
  let [avatarRows] = await appDatabase.query("SELECT profile_image FROM buyer_profiles WHERE user_id = ?", [buyerId]);
  assert.equal(avatarRows[0].profile_image, response.body.imageUrl);
  const uploadDirectory = path.join(__dirname, "..", "uploads");
  const uploadsBeforeSpoof = new Set(fs.readdirSync(uploadDirectory));
  response = await uploadRequest("/api/upload/avatar", buyerToken, "avatar", "audit-spoof.jpg", Buffer.from("<svg/>", "utf8"), "image/jpeg");
  assert.equal(response.status, 400);
  assert.deepEqual(
    fs.readdirSync(uploadDirectory).filter((filename) => !uploadsBeforeSpoof.has(filename)),
    [],
    "signature-rejected avatar files should be removed from disk",
  );

  assert.equal((await request("GET", "/api/wishlist", null)).status, 401);
  response = await request("POST", "/api/wishlist", buyerToken, { product_id: productId });
  assert.equal(response.status, 201);
  response = await request("GET", "/api/wishlist", buyerToken);
  assert.equal(response.body.data.length, 1);
  response = await request("GET", "/api/wishlist", secondBuyerToken);
  assert.equal(response.body.data.length, 0);
  response = await request("DELETE", "/api/wishlist/" + productId, secondBuyerToken);
  assert.equal(response.status, 404);

  response = await request("POST", "/api/follows/" + gardenerId, buyerToken);
  assert.equal(response.status, 200);
  response = await request("GET", "/api/follows", buyerToken);
  assert.equal(response.body.data[0].gardener_user_id, gardenerId);
  response = await request("GET", "/api/follows", secondBuyerToken);
  assert.equal(response.body.data.length, 0);
  response = await request("POST", "/api/follows/" + gardenerId, gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/external/distance?origin_lat=91&origin_lng=90&dest_lat=23.8&dest_lng=90.3");
  assert.equal(response.status, 400);

  const followedBuyerProductNotice = waitForSocketEvent(buyerSocket, "notification:new");
  response = await request("POST", "/api/products", gardenerToken, {
    product_name: "Followed Gardener New Tomato Harvest",
    category: "vegetables",
    description: "Fresh integration test harvest.",
    price: 75,
    quantity_available: 5,
    unit: "kg",
  });
  assert.equal(response.status, 201);
  const followedProductId = Number(response.body.productId);
  const liveProductNotice = await followedBuyerProductNotice;
  assert.equal(liveProductNotice.notification_type, "new_product");
  assert.equal(Number(liveProductNotice.user_id), Number(buyerId));
  assert.equal(Number(liveProductNotice.related_product_id), followedProductId);
  const [followedProductNotices] = await appDatabase.query(
    "SELECT notification_id, related_product_id FROM notifications WHERE user_id = ? AND notification_type = 'new_product' AND related_product_id = ?",
    [buyerId, followedProductId],
  );
  assert.equal(followedProductNotices.length, 1);
  response = await request("GET", "/api/notifications", buyerToken);
  assert.equal(response.body.data.some((notification) => Number(notification.related_product_id) === followedProductId), true);
  response = await request("GET", "/api/notifications", secondBuyerToken);
  assert.equal(response.body.data.some((notification) => Number(notification.related_product_id) === followedProductId), false);
  response = await request("DELETE", "/api/products/" + followedProductId, gardenerToken);
  assert.equal(response.status, 200);

  response = await request("POST", "/api/negotiations/create", buyerToken, {
    product_id: productId,
    offered_price: 90,
    quantity: 1,
    message: "Integration offer",
  });
  assert.equal(response.status, 201);
  const negotiationId = response.body.negotiation_id;
  response = await request("GET", "/api/negotiations/" + negotiationId, buyerToken);
  assert.equal(response.status, 200);
  response = await request("GET", "/api/negotiations/" + negotiationId, secondBuyerToken);
  assert.equal(response.status, 403);
  response = await request("POST", "/api/negotiations/" + negotiationId + "/respond", gardenerToken, { action: "accept" });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/negotiations/" + negotiationId + "/convert-order", secondBuyerToken, {
    payment_method: "cash_on_pickup",
    accepted_unit_price: 1,
  });
  assert.equal(response.status, 404);
  response = await request("POST", "/api/negotiations/" + negotiationId + "/convert-order", buyerToken, {
    payment_method: "cash_on_pickup",
    accepted_unit_price: 1,
    total_amount: 1,
  });
  assert.equal(response.status, 201);
  const convertedNegotiationOrderId = response.body.order_id;
  let [convertedOrderRows] = await appDatabase.query(
    "SELECT total_amount, order_status FROM orders WHERE order_id = ?",
    [convertedNegotiationOrderId],
  );
  assert.equal(Number(convertedOrderRows[0].total_amount), 90);
  assert.equal(convertedOrderRows[0].order_status, "pending");
  const [negotiatedPriceRows] = await appDatabase.query(
    "SELECT unit_price_snapshot, line_total FROM order_items WHERE order_id = ?",
    [convertedNegotiationOrderId],
  );
  assert.equal(Number(negotiatedPriceRows[0].unit_price_snapshot), 90);
  assert.equal(Number(negotiatedPriceRows[0].line_total), 90);
  response = await request("POST", "/api/negotiations/" + negotiationId + "/convert-order", buyerToken, {});
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/orders/" + convertedNegotiationOrderId + "/status", buyerToken, { order_status: "cancelled" });
  assert.equal(response.status, 200);
  const [reservedAfterNegotiationCancellation] = await appDatabase.query("SELECT quantity_reserved FROM products WHERE product_id = ?", [productId]);
  assert.equal(Number(reservedAfterNegotiationCancellation[0].quantity_reserved), 2);
  response = await request("GET", "/api/negotiations/admin", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((item) => item.negotiation_id === negotiationId), true);
  assert.equal(Object.hasOwn(response.body.data[0] || {}, "messages"), false);

  response = await request("GET", "/api/analytics/gardener-stats", gardenerToken);
  assert.equal(response.status, 200);
  // Gardener totals include historical orders, including the cancelled negotiated order.
  assert.equal(Number(response.body.data.total_orders), 2);
  response = await request("GET", "/api/analytics/gardener-stats", buyerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/analytics/metrics?range=30days", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  response = await request("GET", "/api/analytics/charts?range=30days", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal((await request("GET", "/api/analytics/metrics?range=30days", gardenerToken)).status, 403);
  const csvExport = await requestText("/api/analytics/export/csv?range=30days", adminToken);
  assert.equal(csvExport.status, 200);
  assert.match(csvExport.contentType, /text\/csv/);
  assert.match(csvExport.body, /Order Number/);
  assert.equal((await requestText("/api/analytics/export/csv?range=30days", gardenerToken)).status, 403);
  response = await request("GET", "/api/users/admin/all", buyerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/users/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((item) => item.user_id === gardenerId && !Object.hasOwn(item, "password_hash")), true);
  response = await request("GET", "/api/users/admin/stats", adminToken);
  assert.equal(response.status, 200);
  assert.equal(Number(response.body.stats.totalGardeners), 3);
  response = await request("GET", "/api/products/admin/all", buyerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/products/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((item) => item.product_id === productId), true);
  response = await request("GET", "/api/orders/admin/all", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/orders/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((item) => item.order_id === orderId), true);
  response = await request("GET", "/api/inventory/gardener", gardenerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.products[0].product_id, productId);
  response = await request("GET", "/api/inventory/admin/all", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/inventory/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.products[0].product_id, productId);

  response = await request("PUT", "/api/products/" + productId, secondGardenerToken, { price: 101 });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/products/" + productId, gardenerToken, { quantity_available: 1 });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/products/" + productId, gardenerToken, { price: 101 });
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/products/" + productId, gardenerToken, { price: 100 });
  assert.equal(response.status, 200);
  const [updatedProductRows] = await appDatabase.query(
    "SELECT price, quantity_reserved FROM products WHERE product_id = ?",
    [productId],
  );
  assert.equal(Number(updatedProductRows[0].price), 100);
  assert.equal(Number(updatedProductRows[0].quantity_reserved), 2);

  response = await request("GET", "/api/platform-settings", buyerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/platform-settings", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 6);
  response = await request("PUT", "/api/platform-settings", adminToken, {
    settings: {
      platform_commission_rate: "6.25",
      max_negotiation_rounds: "1",
      offer_expiration_hours: "2",
      low_stock_threshold: "8",
      pickup_otp_max_attempts: "1",
    },
  });
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/platform-settings", adminToken, {
    settings: { platform_commission_rate: "101" },
  });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/platform-settings", adminToken, {
    settings: { unknown_setting: "1" },
  });
  assert.equal(response.status, 400);
  response = await request("GET", "/api/platform-settings", adminToken);
  assert.equal(response.body.data.find((setting) => setting.setting_key === "platform_commission_rate").setting_value, "6.25");
  response = await request("GET", "/api/inventory/gardener", gardenerToken);
  assert.equal(response.body.stats.lowStockListings, 1);
  response = await request("GET", "/api/inventory/admin/all", adminToken);
  assert.equal(response.body.stats.lowStockListings, 1);
  response = await request("POST", "/api/negotiations/create", buyerToken, {
    product_id: productId,
    offered_price: 90,
    quantity: 1,
    message: "Integration configurable round limit",
  });
  assert.equal(response.status, 201);
  const limitedNegotiationId = response.body.negotiation_id;
  response = await request("POST", "/api/negotiations/" + limitedNegotiationId + "/respond", gardenerToken, {
    action: "counter",
    counter_price: 95,
  });
  assert.equal(response.status, 200);
  const [limitedNegotiationRows] = await appDatabase.query(
    "SELECT counter_rounds_used, expires_at FROM negotiations WHERE negotiation_id = ?",
    [limitedNegotiationId],
  );
  assert.equal(Number(limitedNegotiationRows[0].counter_rounds_used), 1);
  assert.equal(new Date(limitedNegotiationRows[0].expires_at).getTime() - Date.now() <= 2 * 60 * 60 * 1000, true);
  response = await request("POST", "/api/negotiations/" + limitedNegotiationId + "/respond", buyerToken, {
    action: "counter",
    counter_price: 90,
  });
  assert.equal(response.status, 400);

  response = await request("GET", "/api/coupons/active");
  assert.equal(response.status, 200);
  response = await request("POST", "/api/coupons/create", buyerToken, {
    coupon_code: "BUYERCOUPON",
    discount_value: 10,
  });
  assert.equal(response.status, 403);
  response = await request("POST", "/api/coupons/create", adminToken, {
    coupon_code: "BADPERCENT",
    discount_type: "percentage",
    discount_value: 101,
  });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/coupons/create", adminToken, {
    coupon_code: "AUDITMIN",
    discount_type: "percentage",
    discount_value: 10,
    min_purchase_amount: 500,
    usage_limit: 1,
  });
  assert.equal(response.status, 201);
  response = await request("POST", "/api/coupons/create", adminToken, {
    coupon_code: "AUDITVALID",
    discount_type: "percentage",
    discount_value: 10,
    min_purchase_amount: 100,
    max_discount_amount: 50,
    usage_limit: 1,
  });
  assert.equal(response.status, 201);
  response = await request("POST", "/api/coupons/create", adminToken, {
    coupon_code: "AUDITVALID",
    discount_type: "percentage",
    discount_value: 5,
  });
  assert.equal(response.status, 409);
  response = await request("POST", "/api/orders/cart/add", buyerToken, { product_id: productId, quantity: 1 });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/coupons/validate", buyerToken, { code: "AUDITMIN", cart_total: 1000000 });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/coupons/validate", buyerToken, { code: "AUDITVALID", cart_total: 0 });
  assert.equal(response.status, 200);
  assert.equal(response.body.coupon.cart_total, 100);
  assert.equal(response.body.coupon.calculated_discount, 10);
  response = await request("POST", "/api/coupons/validate", buyerToken, { code: 1234, cart_total: 1000 });
  assert.equal(response.status, 400);

  const [scarceProductInsert] = await appDatabase.query(
    "INSERT INTO products (gardener_user_id, product_name, category, price, quantity_available, quantity_reserved, unit, availability) VALUES (?, 'Concurrency Lettuce', 'vegetables', 30, 3, 0, 'kg', 'available')",
    [gardenerId],
  );
  const scarceProductId = scarceProductInsert.insertId;
  response = await request("POST", "/api/orders/cart/add", buyerToken, { product_id: scarceProductId, quantity: 2 });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/orders/cart/add", secondBuyerToken, { product_id: scarceProductId, quantity: 2 });
  assert.equal(response.status, 200);
  const concurrentCheckouts = await Promise.all([
    request("POST", "/api/orders/checkout", buyerToken, { payment_method: "cash_on_pickup" }),
    request("POST", "/api/orders/checkout", secondBuyerToken, { payment_method: "cash_on_pickup" }),
  ]);
  assert.deepEqual(concurrentCheckouts.map((result) => result.status).sort(), [201, 400]);
  const winningCheckoutIndex = concurrentCheckouts.findIndex((result) => result.status === 201);
  const winningToken = winningCheckoutIndex === 0 ? buyerToken : secondBuyerToken;
  const winningCheckout = concurrentCheckouts[winningCheckoutIndex].body;
  const concurrentOrderId = winningCheckout.orderDetails[0].order_id;
  let [scarceStock] = await appDatabase.query("SELECT quantity_available, quantity_reserved FROM products WHERE product_id = ?", [scarceProductId]);
  assert.equal(Number(scarceStock[0].quantity_reserved), 2);
  let [scarceOrderCount] = await appDatabase.query(
    "SELECT COUNT(DISTINCT oi.order_id) AS count FROM order_items oi WHERE oi.product_id = ?",
    [scarceProductId],
  );
  assert.equal(Number(scarceOrderCount[0].count), 1);
  response = await request("PUT", "/api/orders/" + concurrentOrderId + "/status", winningToken, {
    order_status: "cancelled",
    cancellation_reason: "Integration cancellation restoration.",
  });
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/orders/" + concurrentOrderId + "/status", winningToken, {
    order_status: "cancelled",
  });
  assert.equal(response.status, 400);
  [scarceStock] = await appDatabase.query("SELECT quantity_reserved FROM products WHERE product_id = ?", [scarceProductId]);
  assert.equal(Number(scarceStock[0].quantity_reserved), 0);
  const [restorationLogs] = await appDatabase.query(
    "SELECT COUNT(*) AS count FROM inventory_logs WHERE product_id = ? AND reference_order_id = ? AND change_type = 'restored'",
    [scarceProductId, concurrentOrderId],
  );
  assert.equal(Number(restorationLogs[0].count), 1);

  const slotStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  const slotEnd = new Date(slotStart.getTime() + 60 * 60 * 1000);
  response = await request("POST", "/api/pickup-slots", buyerToken, { starts_at: slotStart.toISOString(), ends_at: slotEnd.toISOString(), capacity: 1 });
  assert.equal(response.status, 403);
  response = await request("POST", "/api/pickup-slots", gardenerToken, { starts_at: slotStart.toISOString(), ends_at: slotEnd.toISOString(), capacity: 1 });
  assert.equal(response.status, 201);
  const pickupSlotId = response.body.pickup_slot_id;
  response = await request("POST", "/api/pickup-slots", gardenerToken, { starts_at: slotStart.toISOString(), ends_at: slotEnd.toISOString(), capacity: 1 });
  assert.equal(response.status, 409);
  response = await request("GET", "/api/pickup-slots/mine", gardenerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((slot) => slot.pickup_slot_id === pickupSlotId), true);
  response = await request("GET", "/api/pickup-slots/gardener/" + gardenerId + "/available", buyerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((slot) => slot.pickup_slot_id === pickupSlotId), true);
  const [slotOrderOne] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status) VALUES (?, ?, ?, 100, 100, 'accepted', 'self_pickup', 'cash_on_pickup', 'pending')",
    [buyerId, gardenerId, "AUDIT-SLOT-ONE-" + Date.now()],
  );
  const [slotOrderTwo] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status) VALUES (?, ?, ?, 100, 100, 'accepted', 'self_pickup', 'cash_on_pickup', 'pending')",
    [secondBuyerId, gardenerId, "AUDIT-SLOT-TWO-" + Date.now()],
  );
  const slotReservations = await Promise.all([
    request("POST", "/api/pickup-slots/" + pickupSlotId + "/reserve", buyerToken, { order_id: slotOrderOne.insertId }),
    request("POST", "/api/pickup-slots/" + pickupSlotId + "/reserve", secondBuyerToken, { order_id: slotOrderTwo.insertId }),
  ]);
  assert.deepEqual(slotReservations.map((result) => result.status).sort(), [200, 409]);
  const reservationWinnerIndex = slotReservations.findIndex((result) => result.status === 200);
  const reservationOrderId = reservationWinnerIndex === 0 ? slotOrderOne.insertId : slotOrderTwo.insertId;
  const reservationToken = reservationWinnerIndex === 0 ? buyerToken : secondBuyerToken;
  let [slotRows] = await appDatabase.query("SELECT capacity, reserved_count FROM pickup_slots WHERE pickup_slot_id = ?", [pickupSlotId]);
  assert.equal(Number(slotRows[0].reserved_count), 1);
  response = await request("POST", "/api/pickup-slots/" + pickupSlotId + "/close", gardenerToken);
  assert.equal(response.status, 409);
  response = await request("PUT", "/api/orders/" + reservationOrderId + "/status", reservationToken, { order_status: "cancelled" });
  assert.equal(response.status, 200);
  [slotRows] = await appDatabase.query("SELECT reserved_count FROM pickup_slots WHERE pickup_slot_id = ?", [pickupSlotId]);
  assert.equal(Number(slotRows[0].reserved_count), 0);
  const nextOrderId = reservationOrderId === slotOrderOne.insertId ? slotOrderTwo.insertId : slotOrderOne.insertId;
  const nextOrderToken = nextOrderId === slotOrderOne.insertId ? buyerToken : secondBuyerToken;
  response = await request("POST", "/api/pickup-slots/" + pickupSlotId + "/reserve", nextOrderToken, { order_id: nextOrderId });
  assert.equal(response.status, 200);
  response = await request("PUT", "/api/orders/" + nextOrderId + "/status", nextOrderToken, { order_status: "cancelled" });
  assert.equal(response.status, 200);
  [slotRows] = await appDatabase.query("SELECT reserved_count FROM pickup_slots WHERE pickup_slot_id = ?", [pickupSlotId]);
  assert.equal(Number(slotRows[0].reserved_count), 0);
  await assert.rejects(
    appDatabase.query("UPDATE pickup_slots SET reserved_count = 2 WHERE pickup_slot_id = ?", [pickupSlotId]),
    (error) => error.message.includes("chk_pickup_slot_capacity"),
  );
  response = await request("POST", "/api/pickup-slots/" + pickupSlotId + "/close", gardenerToken);
  assert.equal(response.status, 200);

  response = await request("PATCH", "/api/products/" + scarceProductId + "/status", gardenerToken, { availability: "available" });
  assert.equal(response.status, 200);
  response = await request("PATCH", "/api/products/" + scarceProductId + "/status", adminToken, { availability: "paused" });
  assert.equal(response.status, 200);
  response = await request("PATCH", "/api/products/" + scarceProductId + "/stock", adminToken, { quantity_available: 2 });
  assert.equal(response.status, 200);
  response = await request("DELETE", "/api/products/" + scarceProductId, secondGardenerToken);
  assert.equal(response.status, 403);
  response = await request("DELETE", "/api/products/" + scarceProductId, adminToken);
  assert.equal(response.status, 200);
  response = await request("GET", "/api/products/" + scarceProductId);
  assert.equal(response.status, 404);

  response = await request("POST", "/api/payments/record", buyerToken, {
    order_id: orderId,
    transaction_id: "AUDIT-TAMPERED-AMOUNT",
    amount: 1,
  });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/payments/record", secondBuyerToken, {
    order_id: orderId,
    transaction_id: "AUDIT-WRONG-OWNER",
  });
  assert.equal(response.status, 403);
  response = await request("POST", "/api/payments/record", buyerToken, {
    order_id: orderId,
    transaction_id: "AUDIT-REFERENCE-1",
    amount: 200,
  });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/payments/record", buyerToken, {
    order_id: orderId,
    transaction_id: "AUDIT-OTHER-REFERENCE",
  });
  assert.equal(response.status, 409);
  response = await request("POST", "/api/payments/record", buyerToken, {
    order_id: orderId,
    transaction_id: "AUDIT-REFERENCE-1",
  });
  assert.equal(response.status, 200);
  let [orders] = await appDatabase.query("SELECT payment_status FROM orders WHERE order_id = ?", [orderId]);
  assert.equal(orders[0].payment_status, "submitted");
  response = await request("POST", "/api/payments/" + orderId + "/confirm", secondGardenerToken);
  assert.equal(response.status, 403);
  response = await request("POST", "/api/payments/" + orderId + "/confirm", gardenerToken);
  assert.equal(response.status, 200);
  response = await request("POST", "/api/payments/" + orderId + "/confirm", gardenerToken);
  assert.equal(response.status, 409);
  response = await request("GET", "/api/payments/report", adminToken);
  assert.equal(response.status, 200);
  assert.equal(Number(response.body.summary.completed_volume), 200);
  assert.equal(response.body.payments.find((payment) => Number(payment.order_id) === Number(orderId)).history.some((entry) => entry.new_status === "confirmed"), true);

  response = await request("PUT", "/api/orders/" + orderId + "/status", secondGardenerToken, {
    order_status: "completed",
    pickup_otp: pickupOtp.otp,
  });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/orders/" + orderId + "/status", gardenerToken, {
    order_status: "completed",
    pickup_otp: pickupOtp.otp,
  });
  assert.equal(response.status, 200);
  [orders] = await appDatabase.query("SELECT order_status, payment_status FROM orders WHERE order_id = ?", [orderId]);
  assert.equal(orders[0].order_status, "completed");
  assert.equal(orders[0].payment_status, "confirmed");
  let [commissionRows] = await appDatabase.query(
    "SELECT platform_commission_rate, platform_commission_amount, gardener_earnings, commission_calculated_at, completed_at FROM orders WHERE order_id = ?",
    [orderId],
  );
  assert.equal(Number(commissionRows[0].platform_commission_rate), 5);
  assert.equal(Number(commissionRows[0].platform_commission_amount), 10);
  assert.equal(Number(commissionRows[0].gardener_earnings), 190);
  assert.ok(commissionRows[0].commission_calculated_at);
  assert.ok(commissionRows[0].completed_at);

  response = await request("GET", "/api/finance/admin/dashboard?range=30days", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/finance/gardener/statement", gardenerToken);
  assert.equal(response.status, 200);
  assert.equal(Number(response.body.data.platform_fees), 10);
  response = await request("POST", "/api/finance/gardener/settlements", gardenerToken, {
    amount: "5.00",
    payment_method: "bkash",
    transaction_reference: "AUDIT-COMMISSION-PARTIAL",
  });
  assert.equal(response.status, 201);
  response = await request("POST", "/api/finance/gardener/settlements", gardenerToken, {
    amount: "5.00",
    payment_method: "bkash",
    transaction_reference: "AUDIT-COMMISSION-PARTIAL",
  });
  assert.equal(response.status, 409);
  response = await request("POST", "/api/finance/gardener/settlements", gardenerToken, {
    amount: "5.01",
    payment_method: "nagad",
    transaction_reference: "AUDIT-COMMISSION-OVERPAY",
  });
  assert.equal(response.status, 400);
  response = await request("PATCH", "/api/finance/admin/settlements/1", buyerToken, { status: "confirmed" });
  assert.equal(response.status, 403);
  response = await request("GET", "/api/finance/admin/settlements?status=submitted", adminToken);
  assert.equal(response.status, 200);
  const partialSettlement = response.body.data.find((entry) => entry.transaction_reference === "AUDIT-COMMISSION-PARTIAL");
  assert.ok(partialSettlement);
  response = await request("PATCH", `/api/finance/admin/settlements/${partialSettlement.settlement_id}`, adminToken, { status: "confirmed" });
  assert.equal(response.status, 200);
  response = await request("PATCH", `/api/finance/admin/settlements/${partialSettlement.settlement_id}`, adminToken, { status: "confirmed" });
  assert.equal(response.status, 409);
  response = await request("GET", "/api/finance/gardener/statement", gardenerToken);
  assert.equal(Number(response.body.data.paid_commission), 5);
  assert.equal(Number(response.body.data.outstanding_commission), 5);
  response = await request("POST", "/api/finance/gardener/settlements", gardenerToken, {
    amount: "5.00",
    payment_method: "cash",
    transaction_reference: "CASH-RECEIPT-AUDIT-2",
  });
  assert.equal(response.status, 201);
  const secondSettlementResponse = await request("GET", "/api/finance/admin/settlements?status=submitted", adminToken);
  const secondSettlement = secondSettlementResponse.body.data.find((entry) => entry.transaction_reference === "CASH-RECEIPT-AUDIT-2");
  response = await request("PATCH", `/api/finance/admin/settlements/${secondSettlement.settlement_id}`, adminToken, { status: "confirmed" });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/finance/admin/expenses", buyerToken, {
    category: "hosting", amount: "32.50", description: "Unauthorized fixture", expense_date: new Date().toISOString().slice(0, 10),
  });
  assert.equal(response.status, 403);
  response = await request("POST", "/api/finance/admin/expenses", adminToken, {
    category: "hosting", amount: "32.50", description: "Integration hosting bill", expense_date: new Date().toISOString().slice(0, 10),
  });
  assert.equal(response.status, 201);
  response = await request("GET", "/api/finance/admin/dashboard?range=30days", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.summary.totalSales >= 200, true);
  assert.equal(response.body.data.summary.commissionEarned >= 10, true);
  assert.equal(response.body.data.summary.commissionCollected >= 10, true);
  assert.equal(response.body.data.summary.outstandingCommission >= 0, true);
  assert.equal(response.body.data.summary.operatingExpenses >= 32.5, true);
  assert.ok(Array.isArray(response.body.data.charts.revenueTimeline));
  response = await request("GET", "/api/finance/admin/dashboard?range=this_year&bucket=monthly", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.charts.monthlyYearComparison.length, new Date().getMonth() + 1);
  assert.equal(response.body.data.charts.yearLabels.current, new Date().getFullYear());
  assert.equal(Number.isFinite(response.body.data.summary.yearComparison.growth.sales), true);
  response = await request("GET", "/api/finance/admin/dashboard?range=custom&startDate=bad&endDate=bad", adminToken);
  assert.equal(response.status, 400);
  const financeCsv = await requestText("/api/finance/admin/export.csv?range=30days", adminToken);
  assert.equal(financeCsv.status, 200);
  assert.match(financeCsv.contentType, /text\/csv/);
  assert.match(financeCsv.body, /commission_settlement/);
  assert.equal((await request("GET", "/api/finance/admin/dashboard?range=30days", buyerToken)).status, 403);

  const [products] = await appDatabase.query(
    "SELECT quantity_available, quantity_reserved, quantity_sold FROM products WHERE product_id = ?",
    [productId],
  );
  assert.equal(Number(products[0].quantity_available), 8);
  assert.equal(Number(products[0].quantity_reserved), 0);
  assert.equal(Number(products[0].quantity_sold), 2);
  response = await request("PUT", "/api/orders/" + orderId + "/status", gardenerToken, {
    order_status: "completed",
    pickup_otp: pickupOtp.otp,
  });
  assert.equal(response.status, 400);
  [orders] = await appDatabase.query("SELECT order_status FROM orders WHERE order_id = ?", [orderId]);
  assert.equal(orders[0].order_status, "completed");

  response = await request("GET", "/api/reviews/eligible/" + gardenerId, buyerToken);
  assert.equal(response.body.data.length, 1);
  assert.deepEqual(response.body.meta, { completedOrderCount: 1, reviewedOrderCount: 0, eligibleOrderCount: 1 });
  response = await request("POST", "/api/reviews/add", buyerToken, {
    order_id: orderId,
    product_id: productId,
    rating: 5,
    review_text: "Fresh harvest and easy pickup.",
    gardener_user_id: secondGardenerId,
  });
  assert.equal(response.status, 400);
  response = await request("POST", "/api/reviews/add", buyerToken, {
    order_id: orderId,
    product_id: productId,
    rating: 5,
    review_text: "Fresh harvest and easy pickup.",
  });
  assert.equal(response.status, 201);
  response = await request("GET", "/api/reviews/eligible/" + gardenerId, buyerToken);
  assert.equal(response.body.data.length, 0);
  assert.deepEqual(response.body.meta, { completedOrderCount: 1, reviewedOrderCount: 1, eligibleOrderCount: 0 });
  response = await request("GET", "/api/users/gardeners/" + gardenerId);
  assert.equal(response.status, 200);
  assert.equal(Number(response.body.gardener.avgRating), 5);
  assert.equal(Number(response.body.gardener.totalReviews), 1);
  const [unratedProductInsert] = await appDatabase.query(
    "INSERT INTO products (gardener_user_id, product_name, category, price, quantity_available, quantity_reserved, unit, availability, allow_negotiation, minimum_acceptable_price) VALUES (?, 'Unrated Audit Cucumber', 'vegetables', 80, 4, 0, 'kg', 'available', 0, NULL)",
    [secondGardenerId],
  );
  const unratedProductId = Number(unratedProductInsert.insertId);
  response = await request("GET", "/api/products?availability=all&sortBy=rating-high");
  assert.equal(response.status, 200);
  const ratedProductIndex = response.body.data.findIndex((product) => Number(product.product_id) === Number(productId));
  const unratedProductIndex = response.body.data.findIndex((product) => Number(product.product_id) === unratedProductId);
  const ratedProduct = response.body.data[ratedProductIndex];
  assert.equal(Number(ratedProduct.gardener_rating), 5);
  assert.equal(Number(ratedProduct.gardener_review_count), 1);
  assert.ok(ratedProductIndex < unratedProductIndex, "rated gardeners should sort ahead of unrated gardeners");
  response = await request("GET", "/api/products?availability=all&sortBy=rating-low");
  assert.equal(response.status, 200);
  assert.ok(
    response.body.data.findIndex((product) => Number(product.product_id) === Number(productId)) <
      response.body.data.findIndex((product) => Number(product.product_id) === unratedProductId),
    "unrated gardeners should remain after rated gardeners in the lowest-rating sort",
  );
  await appDatabase.query("DELETE FROM products WHERE product_id = ?", [unratedProductId]);
  response = await request("GET", "/api/users/admin/all", adminToken);
  assert.equal(response.status, 200);
  const ratedAdminUser = response.body.data.find((entry) => Number(entry.user_id) === Number(gardenerId));
  assert.equal(Number(ratedAdminUser.gardener_rating), 5);
  assert.equal(Number(ratedAdminUser.gardener_review_count), 1);
  response = await request("GET", "/api/orders/buyer", buyerToken);
  const completedBuyerOrder = response.body.data.find((entry) => Number(entry.order_id) === Number(orderId));
  assert.equal(Number(completedBuyerOrder.buyer_reviewed_gardener), 1);
  response = await request("POST", "/api/reviews/add", buyerToken, { order_id: orderId, rating: 4 });
  assert.equal(response.status, 409);
  response = await request("GET", "/api/reviews/eligible-buyers", gardenerToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 1);
  response = await request("POST", "/api/reviews/add", gardenerToken, {
    order_id: orderId,
    rating: 5,
    review_text: "Easy pickup coordination.",
  });
  assert.equal(response.status, 201);
  response = await request("GET", "/api/reviews/eligible-buyers", gardenerToken);
  assert.equal(response.body.data.length, 0);
  response = await request("GET", "/api/reviews/mine", gardenerToken);
  assert.equal(response.status, 200);
  const reviewId = response.body.data[0].review_id;
  response = await request("PUT", "/api/reviews/" + reviewId + "/reply", gardenerToken, { reply_text: "Thank you for the feedback." });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/reviews/gardener/" + gardenerId);
  assert.equal(response.status, 200);
  assert.equal(response.body.data[0].reply_text, "Thank you for the feedback.");
  response = await request("GET", "/api/reviews/admin/all", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/reviews/admin/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((review) => review.review_id === reviewId && review.moderation_status === "visible"), true);
  response = await request("PUT", "/api/reviews/admin/" + reviewId + "/moderate", buyerToken, { status: "hidden", reason: "Wrong role" });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/reviews/admin/" + reviewId + "/moderate", adminToken, { status: "hidden", reason: "Integration moderation check." });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/reviews/gardener/" + gardenerId);
  assert.equal(response.body.data.length, 0);
  response = await request("GET", "/api/users/gardeners/" + gardenerId);
  assert.equal(response.body.gardener.avgRating, null);
  assert.equal(Number(response.body.gardener.totalReviews), 0);
  response = await request("GET", "/api/users/admin/all", adminToken);
  const hiddenReviewAdminUser = response.body.data.find((entry) => Number(entry.user_id) === Number(gardenerId));
  assert.equal(Number(hiddenReviewAdminUser.gardener_review_count), 0);
  response = await request("GET", "/api/reviews/mine", gardenerToken);
  assert.equal(response.body.data[0].moderation_status, "hidden");
  response = await request("PUT", "/api/reviews/admin/" + reviewId + "/moderate", adminToken, { status: "visible" });
  assert.equal(response.status, 200);
  response = await request("GET", "/api/reviews/gardener/" + gardenerId);
  assert.equal(response.body.data.length, 1);

  response = await request("GET", "/api/orders/cart", buyerToken);
  for (const cartItem of response.body.data || []) {
    await request("DELETE", "/api/orders/cart/" + cartItem.cart_item_id, buyerToken);
  }
  response = await request("POST", "/api/orders/cart/add", buyerToken, { product_id: productId, quantity: 1 });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/orders/checkout", buyerToken, {
    payment_method: "cash_on_pickup",
    pickup_preference: "Integration pickup window",
    coupon_code: "AUDITVALID",
  });
  assert.equal(response.status, 201);
  const discountedOrderId = response.body.orderDetails[0].order_id;
  let [discountedOrders] = await appDatabase.query(
    "SELECT subtotal, total_amount, discount_amount, platform_commission_rate, platform_commission_amount, coupon_code FROM orders WHERE order_id = ?",
    [discountedOrderId],
  );
  assert.equal(Number(discountedOrders[0].subtotal), 100);
  assert.equal(Number(discountedOrders[0].total_amount), 90);
  assert.equal(Number(discountedOrders[0].discount_amount), 10);
  assert.equal(Number(discountedOrders[0].platform_commission_rate), 6.25);
  assert.equal(Number(discountedOrders[0].platform_commission_amount), 0);
  assert.equal(discountedOrders[0].coupon_code, "AUDITVALID");
  let [couponRows] = await appDatabase.query("SELECT times_used FROM coupons WHERE coupon_code = 'AUDITVALID'");
  assert.equal(Number(couponRows[0].times_used), 1);
  response = await request("POST", "/api/orders/cart/add", buyerToken, { product_id: productId, quantity: 1 });
  assert.equal(response.status, 200);
  response = await request("POST", "/api/orders/checkout", buyerToken, {
    payment_method: "cash_on_pickup",
    coupon_code: "AUDITVALID",
  });
  assert.equal(response.status, 400);
  response = await request("GET", "/api/orders/cart", buyerToken);
  assert.equal(response.body.data.length, 1);

  response = await request("POST", "/api/reports", buyerToken, {
    product_id: productId,
    reason: "quality concern",
    description: "Integration report details.",
  });
  assert.equal(response.status, 201);
  const reportId = response.body.report_id;
  response = await request("POST", "/api/reports", buyerToken, {
    reported_user_id: gardenerId,
    reason: "account_concern",
  });
  assert.equal(response.status, 201);
  const reportedUserReportId = response.body.report_id;
  response = await request("POST", "/api/reports", buyerToken, {
    reported_user_id: buyerId,
    reason: "self_report",
  });
  assert.equal(response.status, 400);
  response = await request("GET", "/api/reports", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/reports", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((report) => report.report_id === reportId && report.product_name === "Audit Tomato"), true);
  assert.equal(response.body.data.some((report) => report.report_id === reportedUserReportId && report.reported_user_name === "Integration gardener"), true);
  response = await request("PUT", "/api/reports/not-a-number/status", adminToken, { status: "resolved" });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/reports/999999/status", adminToken, { status: "resolved" });
  assert.equal(response.status, 404);
  response = await request("PUT", "/api/reports/" + reportId + "/status", adminToken, { status: "invalid" });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/reports/" + reportId + "/status", adminToken, { status: "resolved" });
  assert.equal(response.status, 200);
  let [reportRows] = await appDatabase.query("SELECT report_status, reviewed_by_admin_id FROM reports WHERE report_id = ?", [reportId]);
  assert.equal(reportRows[0].report_status, "resolved");
  assert.equal(Number(reportRows[0].reviewed_by_admin_id), adminId);
  response = await request("POST", "/api/reports", buyerToken, { reason: "missing target" });
  assert.equal(response.status, 400);

  response = await request("GET", "/api/orders/" + orderId + "/details", secondBuyerToken);
  assert.equal(response.status, 403);

  response = await request("POST", "/api/disputes/raise", secondBuyerToken, {
    order_id: orderId,
    reason: "quality_issue",
    details: "Foreign buyer should not raise a dispute.",
  });
  assert.equal(response.status, 403);
  response = await request("POST", "/api/disputes/raise", buyerToken, {
    order_id: orderId,
    reason: "quality_issue",
    details: "Integration dispute for schema and ownership checks.",
  });
  assert.equal(response.status, 201);
  const disputeId = response.body.dispute_id;
  response = await request("GET", "/api/disputes/all", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((dispute) => dispute.dispute_id === disputeId), true);
  response = await request("PUT", "/api/disputes/" + disputeId + "/resolve", gardenerToken, { status: "rejected", resolution: "Wrong role" });
  assert.equal(response.status, 403);
  response = await request("PUT", "/api/disputes/" + disputeId + "/resolve", adminToken, {
    status: "resolved",
    resolution: "Only a full confirmed payment may be refunded.",
    refund_amount: 100,
  });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/disputes/" + disputeId + "/resolve", adminToken, {
    status: "rejected",
    resolution: "Integration dispute rejected without refund.",
  });
  assert.equal(response.status, 200);
  let [disputes] = await appDatabase.query("SELECT status, admin_notes FROM disputes WHERE dispute_id = ?", [disputeId]);
  assert.equal(disputes[0].status, "rejected");
  assert.equal(disputes[0].admin_notes, "Integration dispute rejected without refund.");
  [orders] = await appDatabase.query("SELECT order_status, payment_status FROM orders WHERE order_id = ?", [orderId]);
  assert.equal(orders[0].order_status, "completed");
  assert.equal(orders[0].payment_status, "confirmed");

  response = await request("POST", "/api/payments/refund", adminToken, {
    order_id: orderId,
    refund_amount: 200,
    reason: "Integration refund",
  });
  assert.equal(response.status, 200);
  [orders] = await appDatabase.query("SELECT order_status, payment_status FROM orders WHERE order_id = ?", [orderId]);
  assert.equal(orders[0].order_status, "refunded");
  assert.equal(orders[0].payment_status, "refunded");
  response = await request("POST", "/api/payments/refund", adminToken, {
    order_id: orderId,
    refund_amount: 200,
    reason: "Duplicate refund",
  });
  assert.equal(response.status, 400);
  const [disputedOrderResult] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status, platform_commission_rate, platform_commission_amount, gardener_earnings) VALUES (?, ?, ?, 100, 100, 'completed', 'self_pickup', 'bkash_manual', 'confirmed', 5, 5, 95)",
    [buyerId, gardenerId, "AUDIT-DISPUTE-" + Date.now()],
  );
  const disputedOrderId = disputedOrderResult.insertId;
  const [confirmedPaymentResult] = await appDatabase.query(
    "INSERT INTO payments (order_id, buyer_user_id, gardener_user_id, amount, payment_method, payment_status, transaction_id, confirmed_by_user_id, verified_at) VALUES (?, ?, ?, 100, 'bkash_manual', 'confirmed', 'AUDIT-DISPUTE-PAID', ?, NOW())",
    [disputedOrderId, buyerId, gardenerId, gardenerId],
  );
  await appDatabase.query(
    "INSERT INTO payment_history (payment_id, changed_by_user_id, old_status, new_status, transaction_id, note) VALUES (?, ?, 'submitted', 'confirmed', 'AUDIT-DISPUTE-PAID', 'Integration seed payment')",
    [confirmedPaymentResult.insertId, gardenerId],
  );
  response = await request("POST", "/api/disputes/raise", buyerToken, {
    order_id: disputedOrderId,
    reason: "quality_issue",
    details: "Integration full-refund dispute.",
  });
  assert.equal(response.status, 201);
  response = await request("PUT", "/api/disputes/" + response.body.dispute_id + "/resolve", adminToken, {
    status: "resolved",
    resolution: "Integration full dispute refund.",
    refund_amount: 100,
  });
  assert.equal(response.status, 200);
  [orders] = await appDatabase.query("SELECT order_status, payment_status FROM orders WHERE order_id = ?", [disputedOrderId]);
  assert.equal(orders[0].order_status, "refunded");
  assert.equal(orders[0].payment_status, "refunded");
  [disputes] = await appDatabase.query("SELECT status FROM disputes WHERE order_id = ?", [disputedOrderId]);
  assert.equal(disputes[0].status, "resolved");
  response = await request("GET", "/api/activity-logs", gardenerToken);
  assert.equal(response.status, 403);
  response = await request("GET", "/api/activity-logs?limit=200", adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.some((entry) => entry.action === "verification.submitted"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "verification.reviewed"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "coupon.created"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "report.created"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "report.status_changed"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "order.status_changed"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "product.admin_status_changed"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "product.admin_stock_changed"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "product.admin_deleted"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "pickup_slot.reserved"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "payment.refunded"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "dispute.updated"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "dispute.refunded"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "review.hidden"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "review.restored"), true);
  assert.equal(response.body.data.some((entry) => entry.action === "platform_setting.updated"), true);
  assert.equal((await request("GET", "/api/activity-logs?before_id=not-a-number", adminToken)).status, 400);
  const newestActivityId = response.body.data[0].activity_id;
  response = await request("GET", "/api/activity-logs?limit=100&before_id=" + newestActivityId, adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.every((entry) => Number(entry.activity_id) < Number(newestActivityId)), true);

  const [otpLimitOrderResult] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status, platform_commission_rate, platform_commission_amount, gardener_earnings) VALUES (?, ?, ?, 100, 100, 'ready_for_pickup', 'self_pickup', 'bkash_manual', 'confirmed', 5, 5, 95)",
    [buyerId, gardenerId, "AUDIT-OTP-LIMIT-" + Date.now()],
  );
  const otpLimitOrderId = otpLimitOrderResult.insertId;
  const otpLimitSecret = require("../services/pickupOtpService").createPickupOtp();
  await appDatabase.query(
    "UPDATE orders SET pickup_otp_hash = ?, pickup_otp_expires_at = DATE_ADD(NOW(), INTERVAL 30 MINUTE) WHERE order_id = ?",
    [otpLimitSecret.hash, otpLimitOrderId],
  );
  response = await request("PUT", "/api/orders/" + otpLimitOrderId + "/status", gardenerToken, {
    order_status: "completed",
    pickup_otp: "not-a-valid-code",
  });
  assert.equal(response.status, 400);
  response = await request("PUT", "/api/orders/" + otpLimitOrderId + "/status", gardenerToken, {
    order_status: "completed",
    pickup_otp: otpLimitSecret.otp,
  });
  assert.equal(response.status, 400);
  const [otpAttempts] = await appDatabase.query(
    "SELECT pickup_otp_attempts FROM orders WHERE order_id = ?",
    [otpLimitOrderId],
  );
  assert.equal(Number(otpAttempts[0].pickup_otp_attempts), 1);

  const [expiredOtpOrderResult] = await appDatabase.query(
    "INSERT INTO orders (buyer_user_id, gardener_user_id, order_number, subtotal, total_amount, order_status, delivery_type, payment_method, payment_status, platform_commission_rate, platform_commission_amount, gardener_earnings) VALUES (?, ?, ?, 100, 100, 'ready_for_pickup', 'self_pickup', 'bkash_manual', 'confirmed', 5, 5, 95)",
    [buyerId, gardenerId, "AUDIT-OTP-EXPIRED-" + Date.now()],
  );
  const expiredOtpOrderId = expiredOtpOrderResult.insertId;
  const expiredOtpSecret = require("../services/pickupOtpService").createPickupOtp();
  await appDatabase.query(
    "UPDATE orders SET pickup_otp_hash = ?, pickup_otp_expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE order_id = ?",
    [expiredOtpSecret.hash, expiredOtpOrderId],
  );
  response = await request("PUT", "/api/orders/" + expiredOtpOrderId + "/status", gardenerToken, {
    order_status: "completed",
    pickup_otp: expiredOtpSecret.otp,
  });
  assert.equal(response.status, 400);
  const [expiredOtpOrderRows] = await appDatabase.query(
    "SELECT order_status, pickup_otp_attempts FROM orders WHERE order_id = ?",
    [expiredOtpOrderId],
  );
  assert.equal(expiredOtpOrderRows[0].order_status, "ready_for_pickup");
  assert.equal(Number(expiredOtpOrderRows[0].pickup_otp_attempts), 0);
});
