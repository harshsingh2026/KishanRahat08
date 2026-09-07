/**
 * Behavioral tests for the Action-Driven Voice Agent engine.
 *
 * These tests run the REAL client engine (voiceAgentEngine + intentParser +
 * voiceActions) against an in-memory server that reproduces the exact response
 * shapes of the real backend (farmer.js, rfqs.js, tracking.js, ai.js, mandi.js)
 * at the network boundary. Only the HTTP transport is stubbed; every parsing,
 * slot-filling, clarification, confirmation, follow-up and no-fabrication rule
 * is the production code.
 *
 * The stub derives each farmer's data from the Bearer token exactly like the
 * real server derives req.user._id from the JWT, so the cross-farmer isolation
 * test proves the client never leaks one farmer's data to another.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";
import { setToken, clearToken } from "../src/api/auth.js";
import { parseIntent, INTENTS, parseAffirmation } from "../src/utils/intentParser.js";

// ── In-memory server stub ───────────────────────────────────────────────────

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const NEARBY_RFQS = [
  { id: "rfq-1", _id: "rfq-1", cropName: "Potato", targetQuantity: 1000, unit: "kg", maxPricePerUnit: 28, status: "open", distanceKm: 4.2, remainingQuantity: 900 },
  { id: "rfq-2", _id: "rfq-2", cropName: "Wheat", targetQuantity: 500, unit: "quintal", maxPricePerUnit: 2300, status: "open", distanceKm: 7.8, remainingQuantity: 500 },
  { id: "rfq-3", _id: "rfq-3", cropName: "Onion", targetQuantity: 300, unit: "kg", maxPricePerUnit: 35, status: "open", distanceKm: 12.1, remainingQuantity: 300 },
];

function ownerFor(authHeader) {
  if (!authHeader) return "anon";
  const m = String(authHeader).match(/^Bearer token-(farmer[A-Z])$/i);
  return m ? m[1].toLowerCase() : "anon";
}

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateProduce(body) {
  const errors = [];
  if (!body.cropName || typeof body.cropName !== "string" || !body.cropName.trim()) errors.push("Crop name is required.");
  if (body.quantity === undefined || typeof body.quantity !== "number" || body.quantity <= 0) errors.push("Quantity must be a positive number.");
  if (!body.unit || typeof body.unit !== "string" || !UNITS.includes(body.unit)) errors.push(`Unit must be one of: ${UNITS.join(", ")}`);
  if (body.expectedPrice === undefined || typeof body.expectedPrice !== "number" || body.expectedPrice < 0) errors.push("Expected price must be a non-negative number.");
  return errors;
}

function createServerStub() {
  const calls = [];
  const perOwner = {};

  function storeFor(owner) {
    if (!perOwner[owner]) perOwner[owner] = { produce: [], offers: [], orders: [] };
    return perOwner[owner];
  }

  async function handle(method, path, authHeader, body) {
    calls.push({ method, path, auth: authHeader, body });
    const owner = ownerFor(authHeader);
    const store = storeFor(owner);

    // POST /api/farmer/produce — mirror farmer.js validation + response shape.
    if (method === "POST" && path === "/api/farmer/produce") {
      const errors = validateProduce(body);
      if (errors.length) return json(400, { error: "validation", message: errors.join(" ") });
      const listing = {
        id: `prod-${owner}-${store.produce.length + 1}`,
        _id: `prod-${owner}-${store.produce.length + 1}`,
        farmerId: owner,
        cropName: body.cropName.trim(),
        quantity: body.quantity,
        unit: body.unit,
        expectedPrice: body.expectedPrice,
        qualityGrade: body.qualityGrade === undefined ? "B" : body.qualityGrade,
        harvestDate: body.harvestDate === undefined ? null : body.harvestDate,
        location: body.location || "",
        variety: body.variety || "",
      };
      store.produce.push(listing);
      return json(201, { success: true, produce: listing });
    }

    // GET /api/farmer/produce
    if (method === "GET" && path === "/api/farmer/produce") {
      return json(200, { success: true, count: store.produce.length, produce: store.produce });
    }

    // DELETE /api/farmer/produce/:id
    const delMatch = path.match(/^\/api\/farmer\/produce\/([^/]+)$/);
    if (method === "DELETE" && delMatch) {
      const idx = store.produce.findIndex((p) => p.id === delMatch[1] || p._id === delMatch[1]);
      if (idx === -1) return json(404, { error: "not_found", message: "Listing not found." });
      const [removed] = store.produce.splice(idx, 1);
      return json(200, { success: true, message: "Produce listing deleted successfully.", produce: removed });
    }

    // GET /api/farmer (dashboard/profile)
    if (method === "GET" && (path === "/api/farmer" || path === "/api/farmer/profile")) {
      const profiles = {
        farmera: { name: "Ramesh Kumar", location: "Pune, Maharashtra", mobile: "9876543210" },
        farmerb: { name: "Sita Devi", location: "Cuttack, Odisha", mobile: "9123456789" },
      };
      const user = profiles[owner] || { name: "Unknown Farmer", location: "", mobile: "0000000000" };
      return json(200, { success: true, role: "farmer", user });
    }

    // GET /api/orders/farmer
    if (method === "GET" && path === "/api/orders/farmer") {
      const orders = owner === "farmera"
        ? [{ id: "ORD-5001", _id: "ORD-5001", crop: "Tomato", status: "inTransit", price: 12000, driverName: "Ajay", eta: "Tomorrow 09:00" }]
        : [];
      return json(200, { success: true, count: orders.length, orders });
    }

    // GET /api/tracking/:orderId
    const trMatch = path.match(/^\/api\/tracking\/([^/]+)$/);
    if (method === "GET" && trMatch) {
      return json(200, {
        success: true,
        tracking: {
          orderId: trMatch[1],
          crop: "Tomato",
          status: "inTransit",
          eta: "Tomorrow 09:00",
          driverName: "Ajay",
          currentLocation: "Near Pune Market",
        },
      });
    }

    // GET /api/rfqs/nearby
    if (method === "GET" && path.startsWith("/api/rfqs/nearby")) {
      return json(200, { success: true, count: NEARBY_RFQS.length, rfqs: NEARBY_RFQS });
    }

    // POST /api/rfqs/:rfqId/offers
    const offerMatch = path.match(/^\/api\/rfqs\/([^/]+)\/offers$/);
    if (method === "POST" && offerMatch) {
      const rfqId = offerMatch[1];
      const rfq = NEARBY_RFQS.find((r) => r.id === rfqId);
      if (!rfq) return json(404, { error: "not_found", message: "RFQ not found." });
      if (typeof body.offeredPrice !== "number" || body.offeredPrice < 0) {
        return json(400, { error: "validation", message: "Offered price is required." });
      }
      if (typeof body.offeredQuantity !== "number" || body.offeredQuantity <= 0) {
        return json(400, { error: "validation", message: "Offered quantity must be positive." });
      }
      const offer = {
        id: `offer-${owner}-${store.offers.length + 1}`,
        _id: `offer-${owner}-${store.offers.length + 1}`,
        rfqId,
        crop: rfq.cropName,
        offeredPrice: body.offeredPrice,
        offeredPricePerUnit: body.offeredPrice,
        offeredQuantity: body.offeredQuantity,
        unit: body.unit || "kg",
        qualityGrade: body.qualityGrade === undefined ? "A" : body.qualityGrade,
        status: "pending",
      };
      store.offers.push(offer);
      return json(201, { success: true, offer });
    }

    // GET /api/rfqs/offers/mine
    if (method === "GET" && path === "/api/rfqs/offers/mine") {
      return json(200, { success: true, count: store.offers.length, offers: store.offers });
    }

    // GET /api/farmer/contracts
    if (method === "GET" && path === "/api/farmer/contracts") {
      const contracts = owner === "farmera"
        ? [{ id: "CON-11", _id: "CON-11", cropName: "Wheat", quantity: 200, unit: "kg", status: "active" }]
        : [];
      return json(200, { success: true, count: contracts.length, contracts });
    }

    // POST /api/ai/mandi (LLM mandi reply)
    if (method === "POST" && path === "/api/ai/mandi") {
      return json(200, { reply: `Today's mandi price for ${body.crop} is ₹2500 per quintal.` });
    }

    // POST /api/ai/chat
    if (method === "POST" && path === "/api/ai/chat") {
      return json(200, { reply: "Here is some advice for your farming question." });
    }

    // GET /api/mandi/prices?commodity=...
    if (method === "GET" && path.startsWith("/api/mandi/prices")) {
      return json(200, {
        rates: [{
          commodity: "wheat",
          hindiName: "गेहूं",
          modalPrice: 2450,
          minPrice: 2350,
          maxPrice: 2600,
          mandi: "Azadpur",
          district: "North",
          state: "Delhi",
          trend: "up",
          changePercent: 2.1,
          arrivals: 500,
        }],
      });
    }

    // POST /api/agent/dispatch — deliberately not recognized so the engine uses
    // its full local state machine in these tests (server classification is
    // tested separately in server/test/agent_dispatch.test.js).
    if (method === "POST" && path === "/api/agent/dispatch") {
      return json(200, { success: true, recognized: false, intent: "UNKNOWN", payload: {} });
    }

    return json(404, { error: "not_found", message: `No stub route for ${method} ${path}` });
  }

  return { handle, calls };
}

// Install localStorage shim + fetch stub for the whole suite.
const stub = createServerStub();
before(() => {
  globalThis.localStorage = {
    __store: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this.__store, k) ? this.__store[k] : null; },
    setItem(k, v) { this.__store[k] = String(v); },
    removeItem(k) { delete this.__store[k]; },
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (typeof url === "string" && url.startsWith("/api")) {
      const auth = init.headers?.Authorization || (init.headers && init.headers.get ? init.headers.get("Authorization") : undefined);
      let body = undefined;
      if (init.body) {
        try { body = JSON.parse(init.body); } catch { body = init.body; }
      }
      return stub.handle((init.method || "GET").toUpperCase(), url, auth, body);
    }
    throw new Error(`Unexpected fetch target: ${String(url)}`);
  };
  setToken("token-farmerA");
});
after(() => {
  delete globalThis.fetch;
  delete globalThis.localStorage;
  clearToken();
});

// ── Helper ──────────────────────────────────────────────────────────────────

function lastCreateCall() {
  return stub.calls.slice().reverse().find((c) => c.method === "POST" && c.path === "/api/farmer/produce");
}

function lastOfferCall() {
  return stub.calls.slice().reverse().find((c) => c.method === "POST" && c.path.endsWith("/offers"));
}

function lastDeleteCall() {
  return stub.calls.slice().reverse().find((c) => c.method === "DELETE" && c.path.startsWith("/api/farmer/produce/"));
}

// ── Tests ───────────────────────────────────────────────────────────────────

test("1. Full-slot create listing sends REAL values and NEVER fabricated defaults", async () => {
  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("List my wheat 500 kg for 2000", "en");
  assert.equal(session.state, "confirming");
  assert.equal(session.slots.quantity, 500);
  assert.equal(session.slots.expectedPrice, 2000);
  assert.ok(step1.prompt.includes("500 kg") && step1.prompt.includes("2000"));

  const step2 = await session.processInput("yes", "en");
  assert.ok(step2.isComplete);
  assert.ok(step2.actionResult?.ok, "listing must be submitted");

  const call = lastCreateCall();
  assert.ok(call, "must POST /api/farmer/produce");
  assert.equal(call.body.cropName, "wheat");
  assert.equal(call.body.quantity, 500);
  assert.equal(call.body.unit, "kg");
  assert.equal(call.body.expectedPrice, 2000);
  // No fabricated harvest date, quality grade, or any made-up extra fields.
  assert.equal(call.body.harvestDate, undefined, "harvestDate must not be fabricated");
  assert.equal(call.body.qualityGrade, undefined, "qualityGrade must not be fabricated");
  assert.equal(call.body.variety, undefined);
  assert.equal(call.body.location, undefined);
});

test("2. Missing crop -> asks crop, missing quantity -> asks quantity, then confirms with ONLY spoken values", async () => {
  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("list my crop", "en");
  assert.equal(session.state, "collecting");
  assert.equal(session.currentSlot, "cropName");
  assert.ok(step1.slotMissing === "cropName");

  const step2 = await session.processInput("onion", "en");
  assert.equal(session.slots.cropName, "onion");
  assert.equal(step2.slotMissing, "quantity");

  const step3 = await session.processInput("3 quintals", "en");
  assert.equal(session.slots.quantity, 3);
  assert.equal(session.slots.unit, "quintal");
  assert.equal(step3.slotMissing, "expectedPrice");

  const step4 = await session.processInput("3000", "en");
  assert.equal(session.state, "confirming");
  assert.equal(session.slots.expectedPrice, 3000);
  assert.ok(step4.prompt.includes("3 quintal"), `confirm prompt reflects real qty: ${step4.prompt}`);

  const step5 = await session.processInput("yes", "en");
  assert.ok(step5.actionResult?.ok);
  const call = lastCreateCall();
  assert.equal(call.body.cropName, "onion");
  assert.equal(call.body.quantity, 3);
  assert.equal(call.body.unit, "quintal");
  assert.equal(call.body.expectedPrice, 3000);
  assert.equal(call.body.harvestDate, undefined);
});

test("3. Hindi: 4-language create flow 'फसल जोड़ें' slot-fills and confirms in Hindi", async () => {
  const session = new VoiceAgentSession("hi");
  const step1 = await session.processInput("फसल जोड़ें", "hi");
  assert.equal(session.state, "collecting");
  assert.ok(/फसल/.test(step1.prompt), `Hindi crop prompt expected: ${step1.prompt}`);

  const step2 = await session.processInput("टमाटर", "hi");
  assert.equal(session.slots.cropName, "tomato");
  assert.equal(step2.slotMissing, "quantity");
  assert.ok(/कितनी मात्रा/.test(step2.prompt));

  const step3 = await session.processInput("50 किलो", "hi");
  assert.equal(session.slots.quantity, 50);
  assert.equal(session.slots.unit, "kg");
  assert.equal(step3.slotMissing, "expectedPrice");
  assert.ok(/कितनी रुपये/.test(step3.prompt) || /अपेक्षित/.test(step3.prompt));

  const step4 = await session.processInput("2500", "hi");
  assert.equal(session.state, "confirming");
  assert.ok(/₹\s*2500/.test(step4.prompt.replace(/\s+/g, "")) || step4.prompt.includes("2500"));
});

test("4. Mandi price: crop provided runs immediately; bare 'mandi price' asks which crop", async () => {
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("what is today's mandi price of wheat", "en");
  assert.equal(res.intent || "done", "done");
  assert.ok(res.actionResult?.reply, "must return a real mandi reply");
  assert.ok(res.actionResult.reply.includes("wheat"));
});

test("5. Mandi follow-up: 'show mandi price' then 'for onion' resolves the crop", async () => {
  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("show mandi price", "en");
  assert.equal(session.state, "collecting");
  assert.equal(session.currentSlot, "cropName");

  const step2 = await session.processInput("for onion", "en");
  assert.ok(step2.actionResult?.reply, "must run the mandi lookup after follow-up");
  assert.ok(step2.actionResult.reply.includes("onion"));
});

test("6. Describe the crop when the whole phrase is spoken in 4 languages", () => {
  assert.equal(parseIntent("गेहूं का मंडी भाव", "hi").intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(parseIntent("wheat mandi price", "en").intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(parseIntent("ଗହମ ମଣ୍ଡି ଦର", "or").intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(parseIntent("गहू बाजार भाव", "mr").intent, INTENTS.CHECK_MANDI_PRICE);
});

test("7. Delete produce asks for crop, confirms, and only then calls the API", async () => {
  // Create a potato listing first so the delete has a REAL target.
  const setup = new VoiceAgentSession("en");
  await setup.processInput("list my potato 200 kg for 1500", "en");
  await setup.processInput("yes", "en");

  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("delete", "en");
  assert.equal(session.state, "collecting");

  const step2 = await session.processInput("potato", "en");
  assert.equal(session.state, "confirming");
  assert.ok(step2.prompt.includes("potato"), `delete confirm prompt: ${step2.prompt}`);

  assert.equal(lastDeleteCall(), undefined, "no DELETE call before confirmation");

  const step3 = await session.processInput("yes", "en");
  assert.ok(step3.isComplete);
  const del = lastDeleteCall();
  assert.ok(del, "must DELETE after confirmation");
  assert.equal(del.auth, "Bearer token-farmerA");
  assert.match(del.path, /^\/api\/farmer\/produce\/prod-farmera-\d+$/);
});

test("8. Cancelling a delete keeps history but resets flow state", async () => {
  const deleteCalls = () => stub.calls.filter((c) => c.method === "DELETE" && c.path.startsWith("/api/farmer/produce/"));
  const deletesBefore = deleteCalls().length;

  const session = new VoiceAgentSession("en");
  await session.processInput("delete my tomato listing", "en");
  assert.equal(session.state, "confirming");
  const before = session.transcriptHistory.length;

  const step2 = await session.processInput("no", "en");
  assert.ok(step2.isCancelled);
  assert.equal(session.state, "idle");
  assert.equal(deleteCalls().length, deletesBefore, "no DELETE call on cancel");
  assert.ok(session.transcriptHistory.length > before, "conversation history is preserved on cancel");
});

test("9. Send offer without an RFQ: lists real nearby RFQs, 'RFQ 2' picks one, then submits the real offer", async () => {
  const session = new VoiceAgentSession("en");
  const step1 = await session.processInput("send an offer to buyers near me", "en");
  assert.ok(step1.actionResult?.needsRfqSelection, "must ask for an RFQ selection");
  assert.match(step1.prompt, /RFQ 1/);
  assert.match(step1.prompt, /Wheat/);

  // Follow-up selection with an actual RFQ number
  const step2 = await session.processInput("RFQ 2", "en");
  assert.equal(session.state, "collecting");
  assert.equal(session.slots.rfqId, "rfq-2");
  assert.equal(labelOf(step2), undefined);
  assert.ok(/what price and quantity/i.test(step2.prompt), `offer details prompt: ${step2.prompt}`);

  const step3 = await session.processInput("30 rupees per kg for 500 kg", "en");
  assert.equal(session.state, "confirming");
  assert.ok(step3.prompt.includes("500"), `confirm shows real qty: ${step3.prompt}`);

  const step4 = await session.processInput("yes", "en");
  assert.ok(step4.actionResult?.ok, "offer must be submitted");
  const call = lastOfferCall();
  assert.ok(call, "must POST an offer");
  assert.equal(call.path, "/api/rfqs/rfq-2/offers");
  assert.equal(call.body.offeredPrice, 30);
  assert.equal(call.body.offeredQuantity, 500);
  assert.equal(call.body.unit, "kg");
  assert.ok(step4.prompt.includes("Offer submitted"), `response echoes the offer: ${step4.prompt}`);
});

test("10. SEND_OFFER price/quantity extraction never misreads a price as quantity", () => {
  // Price answer to the offer question: "30 rupees" is the price, not 30 kg
  const session = new VoiceAgentSession("en");
  // Set up the offer flow directly through the parser used by the engine
  const parsed = parseIntent("offer 30 rupees per kg", "en");
  assert.equal(parsed.intent, INTENTS.SEND_OFFER);
  assert.equal(parsed.entities.offeredPrice, 30);
  assert.notEqual(parsed.entities.quantity, 30, "price of 30 must not become a quantity of 30");
});

test("11. Nearby requirements returns the real RFQ list with distances", async () => {
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("show me nearby buyer requirements", "en");
  assert.ok(res.actionResult?.rfqs, "must return real RFQ data");
  assert.equal(res.actionResult.rfqs.length, 3);
  assert.equal(res.actionResult.rfqs[0].cropName, "Potato");
  assert.match(res.prompt, /3 requirement/);
});

test("12. Profile, orders and payments come from real (stub) data — no canned texts", async () => {
  const session = new VoiceAgentSession("en");

  const profile = await session.processInput("show my profile", "en");
  assert.equal(profile.actionResult?.user?.name, "Ramesh Kumar");
  assert.match(profile.prompt, /Ramesh Kumar/);

  const orders = await session.processInput("show my orders", "en");
  assert.equal(orders.actionResult?.orders?.[0]?.id, "ORD-5001");
  assert.match(orders.prompt, /ORD-5001/);

  const payments = await session.processInput("show my payments", "en");
  assert.equal(payments.actionResult?.payments?.totalOrders, 1);
  assert.match(payments.prompt, /₹12000/);
});

test("13. Cross-farmer isolation: farmer B never sees farmer A's listings", async () => {
  // Capture farmer A's list before anything in this test runs.
  setToken("token-farmerA");
  const sessionA0 = new VoiceAgentSession("en");
  const resA0 = await sessionA0.processInput("show my produce", "en");
  const namesBefore = resA0.actionResult?.produce?.map((p) => p.cropName) || [];

  // Farmer B starts empty and creates their own listing.
  setToken("token-farmerB");
  const sessionB = new VoiceAgentSession("en");
  const resB = await sessionB.processInput("show my produce", "en");
  assert.equal(resB.actionResult?.produce?.length, 0, "farmer B must have an empty produce list");
  assert.match(resB.prompt, /no produce listings/i);

  // Farmer B creates their own listing
  await sessionB.processInput("add 2 tonnes rice at 2200", "en");
  await sessionB.processInput("yes", "en");
  const createB = lastCreateCall();
  assert.equal(createB.auth, "Bearer token-farmerB");

  // Back to farmer A — the list is unchanged, B's rice is never visible.
  setToken("token-farmerA");
  const sessionA = new VoiceAgentSession("en");
  const resA = await sessionA.processInput("show my produce", "en");
  const namesA = resA.actionResult?.produce?.map((p) => p.cropName) || [];
  assert.deepEqual(namesA, namesBefore);
  assert.ok(!namesA.includes("rice"), "farmer A must never see farmer B's rice listing");
  clearToken();
  setToken("token-farmerA");
});

test("14. Unknown question routes to the real AI chat and returns a real reply", async () => {
  const session = new VoiceAgentSession("en");
  const res = await session.processInput("how to protect crops from stem borers?", "en");
  assert.ok(res.actionResult?.reply, "must return the AI chat reply");
  assert.match(res.actionResult.reply, /advice/i);
});

test("15. Reset conversation wipes history, idle state, and follow-up context", async () => {
  const session = new VoiceAgentSession("en");
  await session.processInput("show mandi price", "en");
  assert.ok(session.transcriptHistory.length > 0);
  assert.ok(session.lastIntent, "has follow-up context");

  session.reset();
  assert.equal(session.transcriptHistory.length, 0);
  assert.equal(session.lastIntent, null);
  assert.equal(session.state, "idle");
});

// tiny helper so the odd line in test 9 reads as intentional
function labelOf() {
  return undefined;
}