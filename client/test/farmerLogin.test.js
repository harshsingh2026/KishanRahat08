import { test } from "node:test";
import assert from "node:assert/strict";

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}/api`;

test("Farmer Login Feature - End to End Tests", async (t) => {
  const testMobile = "9" + Math.floor(100000000 + Math.random() * 900000000);
  const testPassword = "secureFarmerPassword123";
  const testName = "Balaram Kisan";

  // Pre-condition: Create a farmer account in the real MongoDB
  await t.test("1. Setup: Register farmer account in MongoDB", async () => {
    const regRes = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "farmer",
        name: testName,
        mobile: testMobile,
        location: "Bhubaneswar, Odisha",
        preferredLanguage: "or",
        password: testPassword,
      }),
    });
    assert.equal(regRes.status, 201);
    const data = await regRes.json();
    assert.equal(data.success, true);
  });

  // Test Case A: Successful Farmer Login with valid credentials
  await t.test("2. Successful login returns JWT token and safe user profile", async () => {
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: testMobile,
        password: testPassword,
      }),
    });

    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.success, true);
    assert.ok(loginData.token, "JWT token must be returned");
    assert.equal(loginData.user.name, testName);
    assert.equal(loginData.user.role, "farmer");
    assert.equal(loginData.user.mobile, testMobile);
    assert.equal(loginData.user.location, "Bhubaneswar, Odisha");
    assert.equal(loginData.user.preferredLanguage, "or");

    // Security check: passwordHash and raw password must NEVER be returned
    assert.equal(loginData.user.password, undefined);
    assert.equal(loginData.user.passwordHash, undefined);

    // Verify token can access protected farmer endpoint
    const meRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.user.name, testName);
    assert.equal(meData.user.role, "farmer");
  });

  // Test Case B: Login fails with wrong password
  await t.test("3. Login fails with incorrect password", async () => {
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: testMobile,
        password: "wrongPassword999",
      }),
    });

    assert.equal(loginRes.status, 401);
    const data = await loginRes.json();
    assert.equal(data.error, "invalid_credentials");
  });

  // Test Case C: Login fails with unregistered mobile
  await t.test("4. Login fails with non-existent mobile", async () => {
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: "9999999999",
        password: testPassword,
      }),
    });

    assert.equal(loginRes.status, 401);
    const data = await loginRes.json();
    assert.equal(data.error, "invalid_credentials");
  });

  // Test Case D: Login fails with missing fields
  await t.test("5. Login fails with empty fields", async () => {
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobile: "",
        password: "",
      }),
    });

    assert.equal(loginRes.status, 400);
    const data = await loginRes.json();
    assert.equal(data.error, "invalid_credentials");
  });
});
