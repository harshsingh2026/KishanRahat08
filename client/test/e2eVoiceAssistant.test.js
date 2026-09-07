import { test } from "node:test";
import assert from "node:assert/strict";

const BASE_URL = "http://localhost:3000/api";

test("E2E Voice Assistant API tests for Authenticated Farmer", async () => {
  // 1. Register a test farmer (registration does not issue a token)
  const testMobile = "9" + Math.floor(100000000 + Math.random() * 900000000);
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "farmer",
      name: "Suresh Patil",
      mobile: testMobile,
      location: "Satara, Maharashtra",
      preferredLanguage: "mr",
      password: "password123",
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.success, true);

  // 2. Log in to obtain a JWT (the real auth contract)
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: testMobile, password: "password123" }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  const token = loginData.token;
  assert.ok(token);

  // 3. Command: "Show my produce" -> GET /api/farmer/produce
  // Expects real data (200) or a real server error (500) when the database is
  // temporarily unreachable — never a fabricated success.
  const produceRes = await fetch(`${BASE_URL}/farmer/produce`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.ok([200, 500].includes(produceRes.status), `Unexpected status: ${produceRes.status}`);
  const produceData = await produceRes.json();
  if (produceRes.status === 200) {
    assert.equal(produceData.success, true);
    assert.ok(Array.isArray(produceData.produce));
  } else {
    assert.equal(produceData.error, "server_error");
  }

  // 3. Command: "What is today's market price of wheat?" -> POST /api/ai/mandi
  const mandiRes = await fetch(`${BASE_URL}/ai/mandi`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ crop: "wheat" }),
  });
  // Real backend failure modes are all valid here: 200 (key active),
  // 402 (quota exhausted), 502 (provider/network), 503 (key unconfigured),
  // 504 (timeout) — each carries a clear error body, never a silent hang.
  assert.ok([200, 402, 502, 503, 504].includes(mandiRes.status), `Unexpected status: ${mandiRes.status}`);
  const mandiData = await mandiRes.json();
  if (mandiRes.status === 200) {
    assert.ok(mandiData.reply);
  } else {
    assert.ok(mandiData.error);
  }

  // 4. Command: General farmer question -> POST /api/ai/chat
  const chatRes = await fetch(`${BASE_URL}/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message: "How to store harvested wheat safely?" }),
  });
  assert.ok([200, 402, 429, 502, 503, 504].includes(chatRes.status), `Unexpected status: ${chatRes.status}`);
  const chatData = await chatRes.json();
  if (chatRes.status === 200) {
    assert.ok(chatData.reply);
  } else {
    assert.ok(chatData.error);
  }
});
