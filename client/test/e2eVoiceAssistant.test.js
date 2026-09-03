import { test } from "node:test";
import assert from "node:assert/strict";

const BASE_URL = "http://localhost:5000/api";

test("E2E Voice Assistant API tests for Authenticated Farmer", async () => {
  // 1. Register a test farmer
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
  const token = regData.token;
  assert.ok(token);

  // 2. Command: "Show my produce" -> GET /api/farmer/produce
  const produceRes = await fetch(`${BASE_URL}/farmer/produce`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(produceRes.status, 200);
  const produceData = await produceRes.json();
  assert.equal(produceData.success, true);
  assert.ok(Array.isArray(produceData.produce));

  // 3. Command: "What is today's market price of wheat?" -> POST /api/ai/mandi
  const mandiRes = await fetch(`${BASE_URL}/ai/mandi`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ crop: "wheat" }),
  });
  // 200 (if key active), 502 (if provider quota/network), 503 (if key unconfigured)
  assert.ok([200, 502, 503].includes(mandiRes.status), `Unexpected status: ${mandiRes.status}`);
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
  assert.ok([200, 502, 503].includes(chatRes.status), `Unexpected status: ${chatRes.status}`);
  const chatData = await chatRes.json();
  if (chatRes.status === 200) {
    assert.ok(chatData.reply);
  } else {
    assert.ok(chatData.error);
  }
});
