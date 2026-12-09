import test from "node:test";
import assert from "node:assert/strict";
import { AuthApiError, isExpiredSessionError } from "../src/lib/auth-api.ts";

test("clears a stored session only for HTTP 401", () => {
  assert.equal(isExpiredSessionError(new AuthApiError("expired", 401)), true);
});

test("keeps a stored session for server errors", () => {
  assert.equal(isExpiredSessionError(new AuthApiError("server unavailable", 503)), false);
  assert.equal(isExpiredSessionError(new AuthApiError("server error", 500)), false);
});

test("keeps a stored session for network/configuration errors", () => {
  assert.equal(isExpiredSessionError(new AuthApiError("network error", 0)), false);
});

test("does not treat unrelated errors as an expired session", () => {
  assert.equal(isExpiredSessionError(new Error("unexpected")), false);
  assert.equal(isExpiredSessionError({ status: 401 }), false);
});
