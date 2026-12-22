// Backward-compatible entry point for the isolated integration suite.
// The suite creates a uniquely named temporary database and drops only that database.
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const integrationTest = path.join(__dirname, "integration.api.js");
const result = spawnSync(process.execPath, ["--test", integrationTest], {
  cwd: path.join(__dirname, ".."),
  env: process.env,
  stdio: "inherit",
});

if (result.error) {
  console.error("Could not start the isolated integration suite:", result.error.message);
  process.exitCode = 1;
} else {
  process.exitCode = result.status === null ? 1 : result.status;
}
