const assert = require("node:assert/strict");
const test = require("node:test");
const { rateLimit, securityHeaders } = require("../middleware/security");
const requireRole = require("../middleware/requireRole");
const { isMarketplaceChatPair } = require("../services/chatAccess");

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("security headers disable framing and content sniffing", () => {
  const res = responseRecorder();
  let called = false;
  securityHeaders({}, res, () => { called = true; });

  assert.equal(called, true);
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(res.headers["X-Frame-Options"], "DENY");
  assert.match(res.headers["Content-Security-Policy"], /frame-ancestors 'none'/);
});

test("rate limiter allows the configured number of requests then returns 429", () => {
  const limit = rateLimit({ windowMs: 60_000, max: 2, message: "Slow down." });
  const req = { ip: `test-${Date.now()}-${Math.random()}` };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let nextCalled = false;
    limit(req, responseRecorder(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  }

  const res = responseRecorder();
  let nextCalled = false;
  limit(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.message, "Slow down.");
  assert.ok(Number(res.headers["Retry-After"]) > 0);
});

test("role guard denies unrelated roles and permits configured roles", () => {
  const guard = requireRole("admin", "gardener");
  const denied = responseRecorder();
  let deniedNext = false;
  guard({ user: { role: "buyer" } }, denied, () => { deniedNext = true; });
  assert.equal(deniedNext, false);
  assert.equal(denied.statusCode, 403);

  let allowedNext = false;
  guard({ user: { role: "gardener" } }, responseRecorder(), () => { allowedNext = true; });
  assert.equal(allowedNext, true);
});

test("marketplace chat only permits buyer-to-gardener conversations", () => {
  assert.equal(isMarketplaceChatPair("buyer", "gardener"), true);
  assert.equal(isMarketplaceChatPair("gardener", "buyer"), true);
  assert.equal(isMarketplaceChatPair("admin", "buyer"), false);
  assert.equal(isMarketplaceChatPair("buyer", "buyer"), false);
});
