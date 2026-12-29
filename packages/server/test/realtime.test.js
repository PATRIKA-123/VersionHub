import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseCookies,
  safePayload,
  safeAck,
  isNonEmptyString,
  normalizeReviewId,
  wrapSocketHandler,
} from "../src/lib/realtime.js";

test("parseCookies skips malformed percent-encoded cookies and keeps valid ones", () => {
  const cookies = parseCookies("bad=%E0%A4%A; vh_session=abc.def.ghi; =ignored; flag");
  assert.equal(cookies.vh_session, "abc.def.ghi");
  assert.equal(cookies.bad, undefined);
  assert.deepEqual(parseCookies(null), {});
});

test("safePayload and safeAck guard null, primitives, and non-function callbacks", () => {
  assert.deepEqual(safePayload(null), {});
  assert.deepEqual(safePayload(undefined), {});
  assert.deepEqual(safePayload("hello"), {});
  assert.deepEqual(safePayload([1, 2]), {});
  assert.deepEqual(safePayload({ owner: "alice" }), { owner: "alice" });

  assert.doesNotThrow(() => safeAck("not-a-fn")({ ok: true }));
  let called = null;
  safeAck((v) => {
    called = v;
  })({ ok: true });
  assert.deepEqual(called, { ok: true });
});

test("isNonEmptyString and normalizeReviewId reject invalid payload types", () => {
  assert.equal(isNonEmptyString("repo"), true);
  assert.equal(isNonEmptyString("   "), false);
  assert.equal(isNonEmptyString({}), false);
  assert.equal(normalizeReviewId(42), "42");
  assert.equal(normalizeReviewId(" 7 "), "7");
  assert.equal(normalizeReviewId(NaN), null);
  assert.equal(normalizeReviewId({}), null);
});

test("wrapSocketHandler catches sync throws and async rejections without crashing", async () => {
  const errors = [];
  const log = (...args) => errors.push(args);

  const syncWrapped = wrapSocketHandler("sync-test", () => {
    throw new Error("boom-sync");
  }, log);
  assert.doesNotThrow(() => syncWrapped());

  const asyncWrapped = wrapSocketHandler("async-test", async () => {
    throw new Error("boom-async");
  }, log);
  asyncWrapped();
  await new Promise((r) => setImmediate(r));

  assert.equal(errors.length, 2);
  assert.equal(errors[0][0], "[socket:sync-test]");
  assert.equal(errors[0][1], "boom-sync");
  assert.equal(errors[1][0], "[socket:async-test]");
  assert.equal(errors[1][1], "boom-async");
});
