const test = require("node:test");
const assert = require("node:assert/strict");
const { comparableProductName } = require("../services/productIdentity");

test("treats common eggplant names as the same product", () => {
  const names = [
    "Begun (Purple Eggplant)",
    "Deshi Long Begun",
    "White Eggplant (Dhakai Shada Begun)",
    "Brinjal",
    "Aubergine",
  ];

  assert.deepEqual(names.map(comparableProductName), [
    "eggplant",
    "eggplant",
    "eggplant",
    "eggplant",
    "eggplant",
  ]);
});
