import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenDenial } from "../src/lib/tokenScopes.js";

test("a read token can read but cannot write", () => {
  assert.equal(tokenDenial("GET", "/api/repos/a/b", ["repo:read"]), null);
  assert.ok(tokenDenial("DELETE", "/api/repos/a/b", ["repo:read"]));
  assert.ok(tokenDenial("POST", "/api/repos", ["repo:read"]));
});

test("a write token can read and write repositories", () => {
  assert.equal(tokenDenial("GET", "/api/repos/a/b", ["repo:write"]), null);
  assert.equal(tokenDenial("POST", "/api/repos/a/b/push", ["repo:write"]), null);
});

test("no token can manage tokens or account security", () => {
  const all = ["repo:read", "repo:write", "admin:org", "workflow"];
  assert.ok(tokenDenial("POST", "/api/tokens", all));
  assert.ok(tokenDenial("POST", "/API/Tokens/", all));
  assert.ok(tokenDenial("POST", "/api/auth/2fa/setup", all));
  assert.equal(tokenDenial("GET", "/api/auth/me", ["repo:read"]), null);
});

test("organisation changes need admin:org", () => {
  assert.ok(tokenDenial("POST", "/api/orgs", ["repo:write"]));
  assert.equal(tokenDenial("POST", "/api/orgs", ["admin:org"]), null);
});
