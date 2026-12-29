import { test } from "node:test";
import assert from "node:assert/strict";
import { isOurGoogleToken, isSessionCurrent } from "../src/lib/authChecks.js";

test("a Google token made for another app is rejected", () => {
  assert.equal(isOurGoogleToken({ aud: "other-app" }, "my-app"), false);
  assert.equal(isOurGoogleToken({ aud: "my-app" }, "my-app"), true);
  assert.equal(isOurGoogleToken({}, undefined), false);
});

test("sessions older than the cut-off are rejected", () => {
  const cutoff = new Date("2026-12-29T10:00:00Z");
  const seconds = cutoff.getTime() / 1000;
  assert.equal(isSessionCurrent({ iat: seconds - 60 }, cutoff), false);
  assert.equal(isSessionCurrent({ iat: seconds + 1 }, cutoff), true);
  assert.equal(isSessionCurrent({ iat: 1 }, null), true);
});
