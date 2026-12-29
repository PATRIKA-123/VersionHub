import { test } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, rateLimitMiddleware } from "../src/lib/rateLimit.js";

test("rate limiter blocks requests after max within window and resets after expiry", () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 3 });
  try {
    assert.equal(limiter.consume("ip1", 100).allowed, true);
    assert.equal(limiter.consume("ip1", 200).allowed, true);
    const third = limiter.consume("ip1", 300);
    assert.equal(third.allowed, true);
    assert.equal(third.remaining, 0);

    const fourth = limiter.consume("ip1", 400);
    assert.equal(fourth.allowed, false);
    assert.equal(fourth.remaining, 0);
    assert.equal(fourth.retryAfterSeconds, 1);

    // Different key is unaffected
    assert.equal(limiter.consume("ip2", 400).allowed, true);

    // After window passes, key is allowed again
    assert.equal(limiter.consume("ip1", 1100).allowed, true);
  } finally {
    limiter.dispose();
  }
});

test("rate limiter check() does not increment and reset() clears failed attempts", () => {
  const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
  try {
    assert.equal(limiter.check("u1", 0).allowed, true);
    assert.equal(limiter.check("u1", 0).remaining, 2);

    limiter.consume("u1", 10);
    limiter.consume("u1", 20);
    assert.equal(limiter.check("u1", 30).allowed, false);

    limiter.reset("u1");
    assert.equal(limiter.check("u1", 40).allowed, true);
    assert.equal(limiter.check("u1", 40).remaining, 2);
  } finally {
    limiter.dispose();
  }
});

test("rate limiter bounds memory by evicting oldest entries at maxEntries", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 5, maxEntries: 3 });
  try {
    limiter.consume("a", 0);
    limiter.consume("b", 0);
    limiter.consume("c", 0);
    assert.equal(limiter.size(), 3);
    limiter.consume("d", 0);
    assert.equal(limiter.size(), 3);
    assert.equal(limiter.check("a", 0).remaining, 5);
    assert.equal(limiter.check("d", 0).remaining, 4);
  } finally {
    limiter.dispose();
  }
});

test("rateLimitMiddleware returns 429 with Retry-After header when exceeded", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
  try {
    const mw = rateLimitMiddleware({ limiter, message: "Too many logins" });
    const makeRes = () => {
      const headers = {};
      return {
        headers,
        statusCode: 200,
        body: null,
        setHeader(k, v) {
          headers[k] = v;
        },
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };
    };

    const req = { ip: "127.0.0.1" };
    let nextCalled = false;
    const res1 = makeRes();
    mw(req, res1, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(res1.headers["X-RateLimit-Remaining"], "0");

    const res2 = makeRes();
    let secondNext = false;
    mw(req, res2, () => {
      secondNext = true;
    });
    assert.equal(secondNext, false);
    assert.equal(res2.statusCode, 429);
    assert.ok(Number(res2.headers["Retry-After"]) >= 1);
    assert.match(res2.body.error, /Too many logins/);
  } finally {
    limiter.dispose();
  }
});
