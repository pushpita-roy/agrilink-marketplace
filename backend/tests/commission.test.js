const assert = require("node:assert/strict");
const test = require("node:test");
const calculateOrderCommission = require("../services/orderCommission");

test("commission uses the saved rate against the final order amount", () => {
  assert.deepEqual(calculateOrderCommission(100, 5), { commissionAmount: 5, gardenerEarnings: 95 });
  assert.deepEqual(calculateOrderCommission(90, 6.25), { commissionAmount: 5.63, gardenerEarnings: 84.37 });
});

test("commission rounding is deterministic to BDT paisa", () => {
  assert.deepEqual(calculateOrderCommission(10.1, 5), { commissionAmount: 0.51, gardenerEarnings: 9.59 });
  assert.deepEqual(calculateOrderCommission(0, 100), { commissionAmount: 0, gardenerEarnings: 0 });
});

test("commission rejects invalid totals and rates", () => {
  assert.throws(() => calculateOrderCommission(-1, 5), RangeError);
  assert.throws(() => calculateOrderCommission(100, 100.01), RangeError);
  assert.throws(() => calculateOrderCommission(Number.NaN, 5), RangeError);
});
