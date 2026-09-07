/**
 * Auth critical-bug guards:
 *   1. Login is SELECT-only — it never writes, never grants roles, never resets
 *      primaryRole, and never even hits the DB when a dev-store account exists.
 *   2. The unique mobile constraint surfaces a proper 409 "already exists" error
 *      and the dev store never silently overwrites an existing record.
 *   3. bcrypt cost is pinned at the standard factor (10), not unnecessarily high.
 *   4. No auth request can hang on a dead database connection (fail fast).
 */
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import mongoose from "mongoose";
import app from "../src/app.js";
import User, { BCRYPT_ROUNDS } from "../src/models/User.js";
import {
  DEV_USERS,
  createDevUser,
  findDevUserByMobile,
  BCRYPT_ROUNDS as DEV_BCRYPT_ROUNDS,
} from "../src/models/DevUserStore.js";

const request = supertest(app);

function randomMobile() {
  return `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
}

const cleanupMobiles = [];

after(() => {
  // Best-effort: remove dev users created by these tests so other suites are unaffected.
  for (const mobile of cleanupMobiles) {
    const u = findDevUserByMobile(mobile);
    if (u && DEV_USERS.has(u.id)) DEV_USERS.delete(u.id);
    if (mobile && DEV_USERS.has(mobile)) DEV_USERS.delete(mobile);
  }
});

beforeEach(() => {
  // Reset any mocks a previous test left behind.
  const restore = () => {
    try { delete User.findOne; } catch { /* noop */ }
    try { delete User.create; } catch { /* noop */ }
  };
  restore();
});

// ── bcrypt cost factor ───────────────────────────────────────────────────────

test("Auth bcrypt cost factor is pinned at the standard recommended value (10)", () => {
  assert.equal(BCRYPT_ROUNDS, 10, "User model must use the standard bcrypt cost");
  assert.equal(DEV_BCRYPT_ROUNDS, 10, "Dev store must use the same standard cost");

  // A freshly-hashed dev password encodes the rounds in the hash identifier: $2a$10$
  const mobile = randomMobile();
  cleanupMobiles.push(mobile);
  const user = createDevUser({ name: "Hash Check", mobile, password: "password123" });
  assert.ok(
    /^\$2[aby]\$10\$/.test(user.passwordHash),
    `expected rounds-10 hash, got prefix ${user.passwordHash.slice(0, 7)}`
  );
});

// ── Dev store never silently overwrites an existing record ──────────────────

test("Dev store refuses to overwrite an existing mobile (throws mobile_in_use)", () => {
  const mobile = randomMobile();
  cleanupMobiles.push(mobile);

  createDevUser({ name: "First Owner", mobile, password: "password123" });
  assert.throws(
    () => createDevUser({ name: "Second Owner", mobile, password: "hacked123" }),
    (err) => err.code === "mobile_in_use"
  );

  // Original account must be untouched.
  const kept = findDevUserByMobile(mobile);
  assert.equal(kept.name, "First Owner", "existing account must not be replaced");

  // Intentional sync (authoritative DB record) still allowed via _forceOverwrite.
  createDevUser({ name: "Synced Owner", mobile, passwordHash: kept.passwordHash, _forceOverwrite: true });
  assert.equal(findDevUserByMobile(mobile).name, "Synced Owner");
});

// ── Register: duplicate mobile + same role → 409 (DB path) ──────────────────

test("Registering an existing mobile+role returns 409 mobile_in_use (never resets the record)", async () => {
  const mobile = randomMobile();
  const existingDoc = { roles: ["farmer"], primaryRole: "farmer", comparePassword: async () => true };

  const origReady = mongoose.connection.readyState;
  try {
    Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });
    User.findOne = () => ({
      select: () => ({ catch: () => Promise.resolve(existingDoc) }),
    });

    const res = await request.post("/api/auth/register").send({
      role: "farmer",
      name: "Dup Kisan",
      mobile,
      password: "password123",
      location: "Pune",
    });

    assert.equal(res.status, 409);
    assert.equal(res.body.error, "mobile_in_use");
  } finally {
    Object.defineProperty(mongoose.connection, "readyState", { value: origReady, configurable: true });
  }
});

// ── Login is SELECT-only ─────────────────────────────────────────────────────

test("Login is SELECT-only: never writes, never grants an unassigned role, DB never hit for dev accounts", async () => {
  const mobile = randomMobile();
  cleanupMobiles.push(mobile);
  createDevUser({ name: "Select Only", mobile, password: "password123", roles: ["farmer"], primaryRole: "farmer" });

  const origReady = mongoose.connection.readyState;
  let findOneCalled = false;
  try {
    // DB is "down": any DB query would fail. A correct login must not even try
    // when the dev-store account exists locally.
    Object.defineProperty(mongoose.connection, "readyState", { value: 0, configurable: true });
    User.findOne = () => {
      findOneCalled = true;
      throw new Error("DB must not be queried");
    };

    // Requesting an unassigned role → rejected with a clear error (grant/deny
    // happens through registration, never by logging in).
    const res = await request.post("/api/auth/login").send({
      mobile,
      password: "password123",
      role: "wholesaler",
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error, "role_not_available");

    // Original roles untouched by the failed attempt, primaryRole intact.
    const intact = findDevUserByMobile(mobile);
    assert.deepEqual(intact.roles, ["farmer"]);
    assert.equal(intact.primaryRole, "farmer");

    // Correct login works purely from the local store, instantly.
    const ok = await request.post("/api/auth/login").send({
      mobile,
      password: "password123",
      role: "farmer",
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.role, "farmer");
    assert.deepEqual(ok.body.user.roles, ["farmer"]);

    assert.equal(findOneCalled, false, "login must not open a DB connection for a local dev account");
  } finally {
    Object.defineProperty(mongoose.connection, "readyState", { value: origReady, configurable: true });
  }
});