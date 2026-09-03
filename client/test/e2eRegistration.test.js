import { test } from "node:test";
import assert from "node:assert/strict";

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}/api`;

test("A. Valid farmer registration -> account created, no token returned", async () => {
  const testMobile = "9" + Math.floor(100000000 + Math.random() * 900000000);
  const payload = {
    role: "farmer",
    name: "Ramesh Test Patel",
    mobile: testMobile,
    location: "Nashik, Maharashtra",
    preferredLanguage: "hi",
    password: "password123",
  };

  const res = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  assert.equal(res.status, 201, "Expected 201 Created");
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.token, undefined, "Registration must NOT return a token");
  assert.equal(data.message, "Registration successful");

  // B. Duplicate registration test
  const dupRes = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(dupRes.status, 409, "Expected 409 Conflict on duplicate mobile");
  const dupData = await dupRes.json();
  assert.equal(dupData.error, "mobile_in_use");

  // C. Login after registration to get JWT
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: testMobile, password: "password123" }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  assert.equal(loginData.success, true);
  assert.ok(loginData.token, "Login must return a JWT token");
  assert.equal(loginData.user.name, "Ramesh Test Patel");
  assert.equal(loginData.user.role, "farmer");
  assert.equal(loginData.user.mobile, testMobile);
  assert.equal(loginData.user.location, "Nashik, Maharashtra");
  assert.equal(loginData.user.preferredLanguage, "hi");
  assert.equal(loginData.user.password, undefined, "Password must never be exposed");
  assert.equal(loginData.user.passwordHash, undefined, "PasswordHash must never be exposed");
  const token = loginData.token;

  // D. Authenticated /me endpoint check
  const meRes = await fetch(`${BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.success, true);
  assert.equal(meData.user.name, "Ramesh Test Patel");
  assert.equal(meData.user.role, "farmer");

  // E. Farmer dashboard endpoint access
  const dashRes = await fetch(`${BASE_URL}/farmer`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(dashRes.status, 200);
  const dashData = await dashRes.json();
  assert.equal(dashData.role, "farmer");
  assert.equal(dashData.user.name, "Ramesh Test Patel");

  // F & G. Unauthenticated / Logged out access is blocked
  const unauthRes = await fetch(`${BASE_URL}/farmer`, {
    headers: {},
  });
  assert.equal(unauthRes.status, 401, "Expected 401 Unauthorized without token");

  // Cross-role protection: Farmer cannot access buyer dashboard
  const crossRoleRes = await fetch(`${BASE_URL}/buyers`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(crossRoleRes.status, 403, "Expected 403 Forbidden for farmer accessing buyer routes");
});

test("B. Invalid registrations are rejected with validation errors", async () => {
  // Missing password
  const res1 = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "farmer",
      name: "Bad User",
      mobile: "9876543210",
      location: "Pune",
      preferredLanguage: "en",
    }),
  });
  assert.equal(res1.status, 400);
  const data1 = await res1.json();
  assert.equal(data1.error, "validation");

  // Short password (< 6 chars)
  const res2 = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "farmer",
      name: "Short Pwd",
      mobile: "9876543210",
      location: "Pune",
      preferredLanguage: "en",
      password: "123",
    }),
  });
  assert.equal(res2.status, 400);

  // Invalid mobile
  const res3 = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "farmer",
      name: "Invalid Phone",
      mobile: "12345",
      location: "Pune",
      preferredLanguage: "en",
      password: "password123",
    }),
  });
  assert.equal(res3.status, 400);
});
