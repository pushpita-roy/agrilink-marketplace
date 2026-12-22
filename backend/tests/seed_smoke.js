const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const testDatabase = `agrilink_seed_check_${process.pid}_${Date.now()}`;
const databaseOptions = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3307,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};
const localSeedPassword = "Seed-Smoke-Local-2026!";

function runSeed() {
  const result = spawnSync(process.execPath, [path.join(__dirname, "..", "seed_local.js")], {
    encoding: "utf8",
    env: {
      ...process.env,
      DB_NAME: testDatabase,
      NODE_ENV: "test",
      ALLOW_LOCAL_SEED: "true",
      LOCAL_SEED_PASSWORD: localSeedPassword,
    },
    maxBuffer: 2 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`Local seed failed (${result.status}): ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

async function readCounts(connection) {
  const [[orders]] = await connection.query("SELECT COUNT(*) AS count FROM orders");
  const [[items]] = await connection.query("SELECT COUNT(*) AS count FROM order_items");
  const [[settlements]] = await connection.query("SELECT COUNT(*) AS count FROM commission_settlements");
  const [[expenses]] = await connection.query("SELECT COUNT(*) AS count FROM operating_expenses");
  const [[negotiations]] = await connection.query("SELECT COUNT(*) AS count FROM negotiations");
  return Object.fromEntries(Object.entries({ orders, items, settlements, expenses, negotiations }).map(([key, row]) => [key, Number(row.count)]));
}

async function main() {
  const admin = await mysql.createConnection({ ...databaseOptions, multipleStatements: true });
  let databaseCreated = false;
  try {
    await admin.query(`CREATE DATABASE \`${testDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    databaseCreated = true;
    const schemaPath = path.join(__dirname, "..", "..", "agrilink_database_schema.sql");
    const schema = fs.readFileSync(schemaPath, "utf8")
      .replace("CREATE DATABASE IF NOT EXISTS agrilink_db", `CREATE DATABASE IF NOT EXISTS \`${testDatabase}\``)
      .replace("USE agrilink_db;", `USE \`${testDatabase}\`;`);
    await admin.query(schema);

    const output = runSeed();
    assert.match(output, /monthly historical sales records/);
    const connection = await mysql.createConnection({ ...databaseOptions, database: testDatabase });
    try {
      const [[summary]] = await connection.query(
        `SELECT COUNT(*) AS total_orders,
                SUM(order_status = 'completed') AS completed_orders,
                COUNT(DISTINCT DATE_FORMAT(completed_at, '%Y-%m')) AS active_sales_months,
                MIN(YEAR(completed_at)) AS first_sales_year,
                MAX(YEAR(completed_at)) AS latest_sales_year
         FROM orders WHERE commission_calculated_at IS NOT NULL`,
      );
      assert.ok(Number(summary.total_orders) >= 24);
      assert.ok(Number(summary.completed_orders) >= 24);
      assert.ok(Number(summary.active_sales_months) >= 20);
      assert.ok(Number(summary.first_sales_year) <= 2025);
      assert.ok(Number(summary.latest_sales_year) >= new Date().getFullYear());
      const [workflowRows] = await connection.query("SELECT DISTINCT order_status FROM orders");
      const workflowStatuses = new Set(workflowRows.map((row) => row.order_status));
      for (const status of ["pending", "accepted", "preparing", "preparing_harvest", "ready_for_pickup", "completed", "cancelled", "declined", "no_show", "disputed", "refunded"]) {
        assert.equal(workflowStatuses.has(status), true, `Seed should include ${status} workflow coverage.`);
      }

      const [[negotiated]] = await connection.query(
        `SELECT o.order_id, o.subtotal, o.platform_commission_rate, o.platform_commission_amount,
                n.status AS negotiation_status, n.converted_order_id,
                oi.unit_price_snapshot, oi.quantity
         FROM orders o JOIN negotiations n ON n.negotiation_id = o.negotiation_id
         JOIN order_items oi ON oi.order_id = o.order_id
         WHERE o.order_number = 'AGL-NEG-LOCAL-0001'`,
      );
      assert.equal(Number(negotiated.subtotal), 46);
      assert.equal(Number(negotiated.unit_price_snapshot), 23);
      assert.equal(Number(negotiated.quantity), 2);
      assert.equal(negotiated.negotiation_status, "converted_to_order");
      assert.equal(Number(negotiated.converted_order_id), Number(negotiated.order_id));
      assert.ok(Number(negotiated.platform_commission_amount) > 0);

      const [[settlementCoverage]] = await connection.query(
        `SELECT SUM(settlement_status = 'confirmed') AS confirmed,
                SUM(settlement_status = 'submitted') AS submitted,
                SUM(settlement_status = 'rejected') AS rejected
         FROM commission_settlements`,
      );
      assert.ok(Number(settlementCoverage.confirmed) >= 10);
      assert.ok(Number(settlementCoverage.submitted) >= 2);
      assert.ok(Number(settlementCoverage.rejected) >= 1);
      const [[expenseCoverage]] = await connection.query(
        "SELECT COUNT(DISTINCT category) AS categories, COUNT(*) AS expense_count FROM operating_expenses",
      );
      assert.ok(Number(expenseCoverage.categories) >= 4);
      assert.ok(Number(expenseCoverage.expense_count) >= 50);

      const firstCounts = await readCounts(connection);
      runSeed();
      const secondCounts = await readCounts(connection);
      assert.deepEqual(secondCounts, firstCounts, "Re-seeding must update fixtures without duplicating them.");
      process.stdout.write(`Seed smoke check passed: ${firstCounts.orders} orders, ${firstCounts.settlements} settlements, ${firstCounts.expenses} expenses; second seed was idempotent.\n`);
    } finally {
      await connection.end();
    }
  } finally {
    if (databaseCreated) {
      await admin.query(`DROP DATABASE \`${testDatabase}\``);
    }
    await admin.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
