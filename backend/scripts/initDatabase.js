const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const schemaPath = path.resolve(__dirname, "../../agrilink_database_schema.sql");
const schemaText = fs.readFileSync(schemaPath, "utf8");
const schemaHash = crypto.createHash("sha256").update(schemaText).digest("hex");
const baselineMigrationId = "agrilink_database_schema.sql";
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function getConnectionOptions() {
  return {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3307,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "agrilink_db",
    multipleStatements: true,
  };
}

async function connectWithRetry(options) {
  let lastError;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      return await mysql.createConnection(options);
    } catch (error) {
      lastError = error;
      if (attempt < 30) await delay(2000);
    }
  }
  throw lastError;
}

async function hasBaselineMarker(connection) {
  const [tables] = await connection.query(
    "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'schema_migrations'",
  );
  if (!tables.length) return false;
  const [markers] = await connection.query(
    "SELECT migration_id FROM schema_migrations WHERE migration_id = ? LIMIT 1",
    [baselineMigrationId],
  );
  return markers.length > 0;
}

async function initializeDatabase() {
  const connection = await connectWithRetry(getConnectionOptions());
  try {
    if (await hasBaselineMarker(connection)) {
      console.log("AgriLink database schema is already initialized.");
      return;
    }

    const schema = schemaText
      .replace(/^CREATE DATABASE IF NOT EXISTS agrilink_db\s+CHARACTER SET utf8mb4\s+COLLATE utf8mb4_unicode_ci;\s*/im, "")
      .replace(/^USE agrilink_db;\s*/im, "")
      .replace(/ALTER TABLE negotiations\s+ADD CONSTRAINT fk_negotiations_converted_order[\s\S]*?;\s*/i, "");
    await connection.query(schema);

    const [constraints] = await connection.query(
      "SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'negotiations' AND CONSTRAINT_NAME = 'fk_negotiations_converted_order'",
    );
    if (!constraints.length) {
      await connection.query(
        "ALTER TABLE negotiations ADD CONSTRAINT fk_negotiations_converted_order FOREIGN KEY (converted_order_id) REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE",
      );
    }

    await connection.query(
      "INSERT INTO schema_migrations (migration_id, checksum) VALUES (?, ?) ON DUPLICATE KEY UPDATE checksum = VALUES(checksum), applied_at = CURRENT_TIMESTAMP",
      [baselineMigrationId, schemaHash],
    );
    console.log("AgriLink database schema initialized.");
  } finally {
    await connection.end();
  }
}

initializeDatabase().catch((error) => {
  console.error("AgriLink database initialization failed:", error.message);
  process.exitCode = 1;
});
