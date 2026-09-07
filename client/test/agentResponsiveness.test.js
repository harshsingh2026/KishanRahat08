/**
 * Responsiveness guarantees for the Action Voice Agent.
 *
 * These tests pin down the audit scenarios:
 *   1. a simple valid command ALWAYS produces a response,
 *   2. missing information ALWAYS triggers a clarification question,
 *   3. an invalid command gets a HELPFUL reply (never "Action performed."),
 *   4. an AI / API failure surfaces a VISIBLE error message (never a canned
 *      "Action performed.", "Loading...", or a silent hang),
 *   5. multiple consecutive messages are responded to every time, and the
 *      voice-echo dedup guard never swallows typed messages.
 *
 * The engine is the real production code (voiceAgentEngine + intentParser +
 * voiceActions); only the HTTP transport is stubbed at the network boundary.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import { VoiceAgentSession, shouldDropUtterance } from "../src/utils/voiceAgentEngine.js";
import { setToken, clearToken } from "../src/api/auth.js";

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Happy-path stub: every endpoint returns real-shaped data; the dispatcher is
// recognized for VIEW_ORDERS so the frontend↔backend dispatch contract is
// exercised end to end through the client engine.
function createHappyStub(dispatchRecognized) {
  return async (method, path, _auth, body) => {
    if (method === "POST" && path === "/api/agent/dispatch") {
      if (dispatchRecognized) {
        return json(200, { success: true, recognized: true, intent: "VIEW_ORDERS", payload: {} });
      }
      return json(200, { success: true, recognized: false, intent: "UNKNOWN", payload: {} });
    }
    if (method === "POST" && path === "/api/ai/chat") {
      return json(200, { reply: "Real AI advice for the farming question." });
    }
    if (method === "POST" && path === "/api/ai/mandi") {
      return json(200, { reply: `Today's mandi price for ${body?.crop} is ₹2500 per quintal.` });
    }
    if (method === "GET" && path === "/api/farmer") {
      return json(200, { success: true, role: "farmer", user: { name: "Ramesh Kumar", location: "Pune", mobile: "9876543210" } });
    }
    if (method === "GET" && path === "/api/farmer/produce") {
      return json(200, { success: true, count: 1, produce: [{ cropName: "Wheat", quantity: 500, unit: "kg", expectedPrice: 2000 }] });
    }
    if (method === "GET" && path === "/api/orders/farmer") {
      return json(200, { success: true, count: 1, orders: [{ id: "ORD-5001", crop: "Tomato", status: "inTransit", price: 12000 }] });
    }
    if (method === "GET" && path.startsWith("/api/tracking/")) {
      return json(200, { success: true, tracking: { orderId: "ORD-5001", crop: "Tomato", status: "delivered", eta: "Delivered", driverName: "Ajay", currentLocation: "Pune" } });
    }
    if (method === "GET" && path.startsWith("/api/rfqs/")) {
      return json(200, { success: true, count: 0, rfqs: [], offers: [] });
    }
    if (method === "GET" && path === "/api/farmer/contracts") {
      return json(200, { success: true, count: 0, contracts: [] });
    }
    return json(404, { error: "not_found", message: `No stub route for ${method} ${path}` });
  };
}

// Failure stub: all AI / data endpoints fail the way the real backend does
// (503 ai_not_configured, 500 server_error) so we prove visible errors render.
function createFailureStub() {
  return async (method, path) => {
    if (method === "POST" && path === "/api/agent/dispatch") {
      return json(200, { success: true, recognized: false, intent: "UNKNOWN", payload: {} });
    }
    if (method === "POST" && path === "/api/ai/chat") {
      return json(503, { error: "ai_not_configured", message: "The AI assistant is not configured yet." });
    }
    if (method === "POST" && path === "/api/ai/mandi") {
      return json(503, { error: "ai_not_configured", message: "The AI assistant is not configured yet." });
    }
    if (method === "GET" && path === "/api/farmer/produce") {
      return json(500, { error: "server_error", message: "Could not fetch produce listings." });
    }
    if (method === "GET" && path === "/api/orders/farmer") {
      return json(500, { error: "server_error", message: "Could not fetch orders." });
    }
    if (method === "GET" && path === "/api/farmer") {
      return json(500, { error: "server_error", message: "Could not load profile." });
    }
    return json(500, { error: "server_error", message: "Server error." });
  };
}

let activeStub = null;
let activeThrows = false;

function installFetch() {
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (activeThrows) throw new TypeError("fetch failed (network down)");
    if (typeof url === "string" && url.startsWith("/api") && activeStub) {
      const auth = init.headers?.Authorization || (init.headers && init.headers.get ? init.headers.get("Authorization") : undefined);
      let body = undefined;
      if (init.body) {
        try { body = JSON.parse(init.body); } catch { body = init.body; }
      }
      return activeStub((init.method || "GET").toUpperCase(), url, auth, body);
    }
    throw new Error(`Unexpected fetch target: ${String(url)}`);
  };
}

function useHappyStub(dispatchRecognized = false) {
  activeStub = createHappyStub(dispatchRecognized);
  activeThrows = false;
}

function useFailureStub() {
  activeStub = createFailureStub();
  activeThrows = false;
}

function useNetworkDown() {
  activeStub = null;
  activeThrows = true;
}

before(() => {
  globalThis.localStorage = {
    __store: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this.__store, k) ? this.__store[k] : null; },
    setItem(k, v) { this.__store[k] = String(v); },
    removeItem(k) { delete this.__store[k]; },
  };
  setToken("token-farmerA");
  installFetch();
});

after(() => {
  delete globalThis.fetch;
  delete globalThis.localStorage;
  clearToken();
});

// ── 1. Simple valid command → response ───────────────────────────────────────

test("S1. Valid command always produces a response (local dispatch)", async () => {
  useHappyStub(false);
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show my orders", "en");
  assert.ok(res.prompt && res.prompt.trim().length > 0, `prompt must not be empty: ${res.prompt}`);
  assert.match(res.prompt, /ORD-5001/);
  assert.ok(res.actionResult?.orders?.length > 0);
});

test("S1b. Valid command responds through the RECOGNIZED server dispatch path", async () => {
  useHappyStub(true);
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show my orders", "en");
  assert.ok(res.prompt && res.prompt.trim().length > 0, `prompt must not be empty: ${res.prompt}`);
  assert.match(res.prompt, /ORD-5001/);
  assert.ok(res.actionResult?.orders?.length > 0);
});

// ── 2. Missing information → clarification question ──────────────────────────

test("S2. Missing crop for a mandi price check asks which crop", async () => {
  useHappyStub(false);
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("what is the price", "en");
  assert.equal(session.currentSlot, "cropName");
  assert.ok(res.shouldListen, "must keep listening for the crop answer");
  assert.ok(/crop/i.test(res.prompt), `clarification expected: ${res.prompt}`);
});

test("S2b. Missing produce details ask for each slot in order", async () => {
  useHappyStub(false);
  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("list my crop", "en");
  assert.equal(step1.slotMissing, "cropName");
  const step2 = await session.processInput("onion", "en");
  assert.equal(step2.slotMissing, "quantity");
});

// ── 3. Invalid command → helpful response (not "Action performed.") ──────────

test("S3. Invalid command with AI unconfigured gets a helpful capabilities message", async () => {
  useFailureStub();
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("walk nine kilometres to the moon", "en");
  assert.ok(res.prompt, "must produce a prompt");
  assert.ok(!/action performed/i.test(res.prompt), `never canned: ${res.prompt}`);
  assert.match(res.prompt, /AI helper/i);
});

// ── 4. AI / API failure → visible error ──────────────────────────────────────

test("S4. Mandi API failure shows a visible error, not 'Checking mandi prices...'", async () => {
  useFailureStub();
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("mandi price of wheat", "en");
  assert.ok(res.prompt, "must produce a prompt");
  assert.ok(!/checking mandi prices/i.test(res.prompt), `never canned: ${res.prompt}`);
  assert.match(res.prompt, /AI helper|could not reach|error|server/i);
});

test("S4b. Produce API failure shows a visible error, not 'Loading produce...'", async () => {
  useFailureStub();
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show my produce", "en");
  assert.ok(res.prompt, "must produce a prompt");
  assert.ok(!/loading produce/i.test(res.prompt), `never canned: ${res.prompt}`);
  assert.match(res.prompt, /server|error|couldn|reach/i);
});

test("S4c. Total network failure surfaces a visible connection error", async () => {
  useNetworkDown();
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show my produce", "en");
  assert.ok(res.prompt, "must produce a prompt even offline");
  assert.match(res.prompt, /reach|connect|server|network/i);
});

// ── 5. Consecutive messages are answered every time ──────────────────────────

test("S5. Five consecutive commands each get a response", async () => {
  useHappyStub(false);
  const session = new VoiceAgentSession("en");
  const inputs = [
    "show my produce",
    "show my orders",
    "what is the price",
    "show mandi price of wheat",
    "show my profile",
  ];
  for (const inp of inputs) {
    const res = await session.processInput(inp, "en");
    assert.ok(res.prompt && res.prompt.trim().length > 0, `no response to "${inp}"`);
  }
});

test("S5b. Voice-echo dedup only drops duplicate voice; typed repeats always pass", () => {
  const now = Date.now();
  assert.ok(
    shouldDropUtterance({ fromVoice: true, text: "onion", lastText: "onion", time: now - 100, now }),
    "duplicate voice echo within 1.8s is dropped"
  );
  assert.ok(
    !shouldDropUtterance({ fromVoice: false, text: "onion", lastText: "onion", time: now - 100, now }),
    "identical typed repeat is NEVER dropped"
  );
  assert.ok(
    !shouldDropUtterance({ fromVoice: true, text: "onion", lastText: "wheat", time: now - 100, now }),
    "different voice text is never dropped"
  );
  assert.ok(
    !shouldDropUtterance({ fromVoice: true, text: "onion", lastText: "onion", time: now - 5000, now }),
    "old (non-rapid) repeats are never dropped"
  );
});