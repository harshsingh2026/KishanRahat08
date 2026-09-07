/**
 * Voice Agent tests for the two previously-missing farmer actions:
 *
 *  1. EDIT PRODUCE  (UPDATE_PRODUCE)  — "edit my wheat listing", "update wheat price to 2600"
 *     -> finds the farmer's real listing and calls PATCH /api/farmer/produce/:id
 *     -> never misrouted to a marketplace search.
 *  2. ORDER DETAILS (ORDER_DETAILS)   — "show order details"
 *     -> lists the farmer's real orders + live tracking from /api/orders/farmer
 *        and /api/orders/:orderId/tracking.
 *
 * Also asserts the full 18-action coverage table (each farmer action phrase maps
 * to its intended intent, never UNKNOWN except the general farming question which
 * deliberately routes into the AI chat).
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";
import { parseIntent, INTENTS } from "../src/utils/intentParser.js";
import { setToken, clearToken } from "../src/api/auth.js";

const realDb = {
  produce: [
    { _id: "PL-1", id: "PL-1", cropName: "Wheat", variety: "Sharbati", quantity: 50, unit: "kg", expectedPrice: 2000, status: "available" },
    { _id: "PL-2", id: "PL-2", cropName: "Onion", variety: "Nasik Red", quantity: 500, unit: "kg", expectedPrice: 1200, status: "available" },
  ],
  orders: [
    { id: "ORD-103", _id: "ORD-103", orderNumber: "ORD-103", crop: "Wheat", quantity: 1000, unit: "kg", price: 32000, status: "in_transit", farmerId: "user-123" },
    { id: "ORD-102", _id: "ORD-102", orderNumber: "ORD-102", crop: "Onion", quantity: 500, unit: "kg", price: 24000, status: "assigned", farmerId: "user-123" },
  ],
  tracking: {
    "ORD-103": { status: "in_transit", currentLocation: "Nashik", eta: "2 days", driverName: "Vikram Singh" },
    "ORD-102": { status: "assigned", currentLocation: "Onion mandi, Pune", eta: "3 days", driverName: "Rajesh" },
  },
};

const patchCalls = [];

const originalFetch = globalThis.fetch;
const originalLocalStorage = globalThis.localStorage;

before(() => {
  const store = {};
  globalThis.localStorage = {
    getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
  };

  setToken("test-farmer-token");

  globalThis.fetch = async (url, opts = {}) => {
    const urlStr = String(url);
    const method = (opts.method || "GET").toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : {};

    // Force the local intent parser so these tests exercise the real local
    // UPDATE_PRODUCE / ORDER_DETAILS paths end to end.
    if (urlStr.includes("/agent/dispatch") || urlStr.includes("/api/ai/agent")) {
      return new Response(
        JSON.stringify({ success: true, recognized: false }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // GET /api/farmer/produce — real listing list.
    if (urlStr.includes("/api/farmer/produce") && method === "GET") {
      return new Response(
        JSON.stringify({ success: true, produce: realDb.produce }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // PATCH /api/farmer/produce/:id — record the real payload and return the
    // server's poster (success:true + updated produce document).
    if (urlStr.includes("/api/farmer/produce") && method === "PATCH") {
      const id = urlStr.split("/api/farmer/produce/")[1];
      const listing = realDb.produce.find((p) => p._id === id);
      patchCalls.push({ id, body });
      const updated = { ...(listing || {}), ...body };
      return new Response(
        JSON.stringify({ success: true, message: "Produce updated", produce: updated }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // GET /api/orders/farmer
    if (urlStr.includes("/api/orders/farmer")) {
      return new Response(
        JSON.stringify({ orders: realDb.orders }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // GET /api/orders/:orderId/tracking
    const trackingMatch = urlStr.match(/\/api\/orders\/([^/]+)\/tracking$/);
    if (trackingMatch) {
      const tracking = realDb.tracking[trackingMatch[1]] || null;
      return new Response(
        JSON.stringify({ success: true, tracking }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ success: false, error: `unhandled: ${method} ${urlStr}` }),
      { status: 404, headers: { "Content-Type": "application/json" } }
    );
  };
});

after(() => {
  globalThis.fetch = originalFetch;
  globalThis.localStorage = originalLocalStorage;
  clearToken();
});

// ── Intent resolution ─────────────────────────────────────────────────────────

test("parseIntent resolves EDIT PRODUCE in all four languages", () => {
  const cases = [
    ["edit my wheat listing", "en", { cropName: "wheat" }],
    ["update my onion listing to 2000", "en", { cropName: "onion", expectedPrice: 2000 }],
    ["update wheat price to 2600", "en", { cropName: "wheat", expectedPrice: 2600 }],
    ["change quantity to 5 quintals", "en", { quantity: 5, unit: "quintal" }],
    ["गेहूं की लिस्टिंग बदलो", "hi", { cropName: "wheat" }],
    ["मेरी फसल बदलो", "hi", {}],
    ["ଫସଲ ଅପଡେଟ କର", "or", {}],
    ["पीक अपडेट करा", "mr", {}],
  ];
  for (const [text, lang, expectEntities] of cases) {
    const r = parseIntent(text, lang);
    assert.equal(r.intent, INTENTS.UPDATE_PRODUCE, `${text} -> ${r.intent}`);
    for (const [k, v] of Object.entries(expectEntities)) {
      assert.equal(r.entities[k], v, `${text} entity ${k}`);
    }
  }
});

test("parseIntent resolves ORDER DETAILS with optional order references", () => {
  assert.equal(parseIntent("show order details", "en").intent, INTENTS.ORDER_DETAILS);
  assert.equal(parseIntent("order details for order 2", "en").intent, INTENTS.ORDER_DETAILS);
  const withId = parseIntent("ORD-103 details", "en");
  assert.equal(withId.intent, INTENTS.ORDER_DETAILS);
  const withIdx = parseIntent("order details for order 2", "en");
  assert.equal(withIdx.entities.orderIndex, 1);
  assert.equal(parseIntent("ऑर्डर विवरण दिखाओ", "hi").intent, INTENTS.ORDER_DETAILS);
  assert.equal(parseIntent("ଅର୍ଡର ବିବରଣୀ", "or").intent, INTENTS.ORDER_DETAILS);
  assert.equal(parseIntent("ऑर्डर तपशील", "mr").intent, INTENTS.ORDER_DETAILS);
});

test("18-action coverage: every farmer action phrase maps to its intended intent", () => {
  // Intent -> phrase that a farmer would actually say. GENERAL_FARMING_QUESTION
  // intentionally resolves to UNKNOWN which routes into the real AI chat.
  const coverage = [
    [INTENTS.CHECK_MANDI_PRICE, "what is the price of wheat", "en"],
    [INTENTS.VIEW_MY_PRODUCE, "show my produce", "en"],
    [INTENTS.CREATE_PRODUCE_LISTING, "list wheat", "en"],
    [INTENTS.VIEW_ORDERS, "show my orders", "en"],
    [INTENTS.ORDER_DETAILS, "show order details", "en"],
    [INTENTS.CHECK_DELIVERY_STATUS, "track my order", "en"],
    [INTENTS.NEARBY_REQUIREMENTS, "show nearby buyer requirements", "en"],
    [INTENTS.SEND_OFFER, "send offer", "en"],
    [INTENTS.MY_SENT_OFFERS, "my sent offers", "en"],
    [INTENTS.FORWARD_CONTRACTS, "my pre-bookings", "en"],
    [INTENTS.PAYMENTS, "my payment", "en"],
    [INTENTS.VIEW_PROFILE, "my profile", "en"],
    [INTENTS.LOGISTICS, "logistics", "en"],
    [INTENTS.BOOK_VEHICLE, "book a vehicle", "en"],
    [INTENTS.RUN_QUALITY_INSPECTION, "run quality inspection", "en"],
    [INTENTS.MANDI_FORECAST, "mandi forecast", "en"],
    [INTENTS.ASK_HELP, "what can you do", "en"],
    [INTENTS.UPDATE_PRODUCE, "edit my wheat listing", "en"],
    [INTENTS.UNKNOWN, "what fertilizer should i use", "en"],
  ];
  for (const [intent, phrase, lang] of coverage) {
    const r = parseIntent(phrase, lang);
    assert.equal(r.intent, intent, `${phrase} -> ${r.intent}`);
  }
});

// ── EDIT PRODUCE flows ────────────────────────────────────────────────────────

test("EDIT PRODUCE: clarifying turn edits the real listing via PATCH", async () => {
  patchCalls.length = 0;
  const session = new VoiceAgentSession("en");

  const turn1 = await session.processInput("edit my wheat listing");
  assert.equal(turn1.shouldListen, true);
  assert.match(turn1.prompt, /change about the listing/i);

  const turn2 = await session.processInput("price 2600");
  assert.equal(turn2.shouldListen, true);
  assert.match(turn2.prompt, /2600/i);

  const turn3 = await session.processInput("yes");
  assert.equal(turn3.isComplete, true);
  assert.equal(patchCalls.length, 1);
  assert.deepEqual(patchCalls[0], { id: "PL-1", body: { expectedPrice: 2600 } });
  assert.match(turn3.prompt, /wheat/i);
  assert.match(turn3.prompt, /2600/i);
  assert.equal(turn3.uiAction.refreshProduce, true);
  assert.equal(turn3.uiAction.feature, "produce");
});

test("EDIT PRODUCE: single-shot price edits straight to confirmation", async () => {
  patchCalls.length = 0;
  const session = new VoiceAgentSession("en");

  const turn1 = await session.processInput("update wheat price to 2600");
  assert.equal(turn1.shouldListen, true);
  assert.match(turn1.prompt, /price to ₹2600/i);

  await session.processInput("yes");
  assert.deepEqual(patchCalls, [{ id: "PL-1", body: { expectedPrice: 2600 } }]);
});

test("EDIT PRODUCE: quantity change via clarification turn", async () => {
  patchCalls.length = 0;
  const session = new VoiceAgentSession("en");

  await session.processInput("edit my wheat listing");
  const turn2 = await session.processInput("quantity 5 quintals");
  assert.match(turn2.prompt, /quantity to 5 quintal/i);

  await session.processInput("yes");
  assert.deepEqual(patchCalls, [{ id: "PL-1", body: { quantity: 5, unit: "quintal" } }]);
});

test("EDIT PRODUCE: price and quantity can be changed together", async () => {
  patchCalls.length = 0;
  const session = new VoiceAgentSession("en");

  await session.processInput("edit my wheat listing");
  const turn2 = await session.processInput("price 2600 and quantity 100 kg");
  assert.match(turn2.prompt, /quantity to 100 kg/i);
  assert.match(turn2.prompt, /2600/i);

  await session.processInput("yes");
  // Listing PL-1 is already in `kg`, so the unit is intentionally not re-sent —
  // only fields that actually change go to PATCH /api/farmer/produce/:id.
  assert.deepEqual(patchCalls, [{ id: "PL-1", body: { quantity: 100, expectedPrice: 2600 } }]);
});

test("EDIT PRODUCE: Hindi 'कीमत 2600' changes the price, never the quantity", async () => {
  patchCalls.length = 0;
  const session = new VoiceAgentSession("hi");

  await session.processInput("गेहूं की लिस्टिंग बदलो");
  const turn2 = await session.processInput("कीमत 2600");
  assert.match(turn2.prompt, /₹2600/i);

  await session.processInput("हाँ");
  assert.deepEqual(patchCalls, [{ id: "PL-1", body: { expectedPrice: 2600 } }]);
});

test("EDIT PRODUCE: listing not found is reported as a real error, not a fake success", async () => {
  const session = new VoiceAgentSession("en");
  await session.processInput("edit my potato listing");
  const turn2 = await session.processInput("price 1500");
  const turn3 = await session.processInput("yes");
  assert.equal(turn3.actionResult.ok, false);
  assert.equal(turn3.actionResult.status, "not_available");
});

// ── ORDER DETAILS flows ───────────────────────────────────────────────────────

test("ORDER DETAILS: shows the latest real order with live tracking", async () => {
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show order details");
  assert.equal(res.isComplete, true);
  assert.equal(res.actionResult.ok, true);
  assert.match(res.prompt, /ORD-103/i);
  assert.match(res.prompt, /in_transit/i);
  assert.match(res.prompt, /Vikram/i);
  assert.equal(res.uiAction.feature, "orders");
  assert.equal(res.uiAction.detail, true);
});

test("ORDER DETAILS: an explicit order position picks that order", async () => {
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("order details for order 2");
  assert.equal(res.actionResult.ok, true);
  assert.equal(res.actionResult.order.id, "ORD-102");
  assert.match(res.prompt, /ORD-102/i);
});

test("ORDER DETAILS: no orders is reported truthfully", async () => {
  const emptyOrders = realDb.orders;
  realDb.orders = [];
  try {
    const session = new VoiceAgentSession("en");
    const res = await session.processInput("show order details");
    assert.equal(res.actionResult.ok, false);
    assert.equal(res.actionResult.error, "no_orders");
  } finally {
    realDb.orders = emptyOrders;
  }
});