/**
 * Agent Dispatcher (/api/agent/dispatch) tests.
 *
 * Covers auth gating, deterministic multilingual keyword routing, the
 * no-keyword heuristics, real-value extraction (crop/quantity/price/order/RFQ),
 * missing-field responses, and LLM intents:
 *   - sanitizeLLMIntent must never trust the model's numbers over the spoken
 *     text and must drop unknown payload keys.
 *   - classifyWithLLM is tested with an injected reply function so no real
 *     LLM/network call happens in tests.
 *
 * The dispatch route's keyword + heuristic paths are deterministic and are
 * exercised against the real HTTP layer via supertest. Texts that would fall
 * through to the real LLM classification are intentionally not sent here.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import { createDevUser } from "../src/models/DevUserStore.js";
import { JWT_SECRET } from "../src/config/env.js";
import {
  extractCropFromText,
  extractQuantityFromText,
  extractPriceFromText,
  extractOrderIdFromText,
  extractRfqIdFromText,
  sanitizeLLMIntent,
  classifyWithLLM,
  AGENT_INTENTS,
} from "../src/routes/agent.js";

let token;
let langHiToken;

before(() => {
  // Pin the mongoose connection to a fabricated "ready" state and stub the User
  // model so the auth middleware never attempts a real Atlas connection during
  // these network-boundary tests (authenticate resolves users from the
  // in-memory DevUserStore after User.findById returns null).
  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    value: 1,
  });
  User.findById = async () => null;

  // Seed in-memory dev users (falls back when MongoDB is not connected).
  const farmer = createDevUser({
    id: "6655aabbccddeeff00112233",
    name: "Ramesh Kisan",
    mobile: "7000000007",
    preferredLanguage: "en",
    primaryRole: "farmer",
  });
  const farmerHi = createDevUser({
    id: "6655aabbccddeeff00112244",
    name: "Suresh Kisan",
    mobile: "7000000008",
    preferredLanguage: "hi",
    primaryRole: "farmer",
  });
  token = jwt.sign({ sub: farmer.id }, JWT_SECRET, { expiresIn: "1h" });
  langHiToken = jwt.sign({ sub: farmerHi.id }, JWT_SECRET, { expiresIn: "1h" });
});

after(() => {
  token = null;
  langHiToken = null;
  delete mongoose.connection.readyState;
});

function postDispatch(body, authToken = token) {
  let req = request(app).post("/api/agent/dispatch").send(body);
  if (authToken !== null) req = req.set("Authorization", `Bearer ${authToken}`);
  return req;
}

// ── Auth gating ──────────────────────────────────────────────────────────────

test("dispatch returns 401 without a token", async () => {
  const res = await postDispatch({ text: "show my produce" }, null);
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "auth_required");
});

test("dispatch returns 401 for an invalid token", async () => {
  const res = await postDispatch({ text: "show my produce" }, "garbage.token.here");
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "invalid_token");
});

test("tools endpoint is gated behind auth too", async () => {
  const unauth = await request(app).get("/api/agent/tools");
  assert.equal(unauth.status, 401);

  const authed = await request(app)
    .get("/api/agent/tools")
    .set("Authorization", `Bearer ${token}`);
  assert.equal(authed.status, 200);
  assert.equal(authed.body.success, true);
  assert.ok(Array.isArray(authed.body.tools) && authed.body.tools.length >= 15, "tools list present");
});

test("empty text -> UNKNOWN with quick actions (not an error)", async () => {
  const res = await postDispatch({ text: "   " });
  assert.equal(res.status, 200);
  assert.equal(res.body.recognized, false);
  assert.equal(res.body.intent, AGENT_INTENTS.UNKNOWN);
  assert.ok(Array.isArray(res.body.actionChips) && res.body.actionChips.length > 0);
});

// ── Deterministic multilingual keyword routing ───────────────────────────────

test("keyword: 'show my produce' -> VIEW_MY_PRODUCE with route and tool", async () => {
  const res = await postDispatch({ text: "show my produce" });
  assert.equal(res.status, 200);
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "VIEW_MY_PRODUCE");
  assert.equal(res.body.toolCalled, "viewMyProduce");
  assert.equal(res.body.route, "/farmer/crops");
  assert.deepEqual(res.body.missingFields, []);
});

test("keyword: Hindi 'मेरी फसल दिखाओ' -> VIEW_MY_PRODUCE", async () => {
  const res = await postDispatch({ text: "मेरी फसल दिखाओ" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "VIEW_MY_PRODUCE");
});

test("keyword: Odia 'ମୋର ଫସଲ ଦେଖାଅ' -> VIEW_MY_PRODUCE", async () => {
  const res = await postDispatch({ text: "ମୋର ଫସଲ ଦେଖାଅ" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "VIEW_MY_PRODUCE");
});

test("keyword: 'delete wheat' -> DELETE_PRODUCE with the real crop extracted", async () => {
  const res = await postDispatch({ text: "delete wheat" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "DELETE_PRODUCE");
  assert.equal(res.body.payload.cropName, "Wheat");
  assert.deepEqual(res.body.missingFields, []);
});

test("keyword: 'check prices' -> CHECK_MANDI_PRICES asks which crop (bilingual)", async () => {
  const res = await postDispatch({ text: "check prices" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "CHECK_MANDI_PRICES");
  assert.ok(res.body.missingFields.includes("cropName"), "must ask for the crop");
  assert.ok(res.body.message.includes("प्याज"), "Hindi hint present");
  assert.ok(/onion/i.test(res.body.message), "English hint present");
});

test("keyword: 'market price of onion' -> crop extracted, no missing fields", async () => {
  const res = await postDispatch({ text: "market price of onion" });
  assert.equal(res.body.intent, "CHECK_MANDI_PRICES");
  assert.equal(res.body.payload.cropName, "Onion");
  assert.deepEqual(res.body.missingFields, []);
});

test("keyword: 'send offer' -> SEND_OFFER asks for the RFQ", async () => {
  const res = await postDispatch({ text: "send offer" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "SEND_OFFER");
  assert.ok(res.body.missingFields.includes("rfqId"));
});

test("keyword: 'track order ORD-5002' -> CHECK_DELIVERY_STATUS", async () => {
  const res = await postDispatch({ text: "track order ORD-5002" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "CHECK_DELIVERY_STATUS");
  assert.equal(res.body.route, "/farmer/dashboard#orders");
});

test("keyword: 'run quality inspection' without image -> requiresImage prompt", async () => {
  const res = await postDispatch({ text: "run quality inspection" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "RUN_QUALITY_INSPECTION");
  assert.equal(res.body.requiresImage, true);
  assert.equal(res.body.payload.hasImage, false);
});

// ── No-keyword heuristics (still no LLM) ─────────────────────────────────────

test("heuristic: bare crop name 'wheat' -> CHECK_MANDI_PRICES lookup", async () => {
  const res = await postDispatch({ text: "wheat" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "CHECK_MANDI_PRICES");
  assert.equal(res.body.payload.cropName, "Wheat");
  assert.equal(res.body.contextHint, "crop_mandi_lookup");
});

test("heuristic: '50 kg onion' -> CREATE_PRODUCE_LISTING with real qty/unit", async () => {
  const res = await postDispatch({ text: "50 kg onion" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "CREATE_PRODUCE_LISTING");
  assert.deepEqual(
    { crop: res.body.payload.cropName, qty: res.body.payload.quantity, unit: res.body.payload.unit },
    { crop: "Onion", qty: 50, unit: "kg" }
  );
});

test("full phrase: 'list 500 kg wheat at 2000' extractor fills every field", async () => {
  const res = await postDispatch({ text: "list 500 kg wheat at 2000" });
  assert.equal(res.body.recognized, true);
  assert.equal(res.body.intent, "CREATE_PRODUCE_LISTING");
  assert.deepEqual(res.body.payload, {
    cropName: "Wheat",
    quantity: 500,
    unit: "kg",
    expectedPrice: 2000,
  });
});

test("unicode digits/units do not break extraction ('2 tonnes rice')", async () => {
  const res = await postDispatch({ text: "add 2 tonnes rice at 2200" });
  assert.equal(res.body.intent, "CREATE_PRODUCE_LISTING");
  assert.equal(res.body.payload.cropName, "Rice");
  assert.equal(res.body.payload.quantity, 2);
  assert.equal(res.body.payload.unit, "tonne");
  assert.equal(res.body.payload.expectedPrice, 2200);
});

// ── Pure extractor unit tests ────────────────────────────────────────────────

test("extractCropFromText handles en/hi/or/mr aliases", () => {
  assert.equal(extractCropFromText("onion"), "Onion");
  assert.equal(extractCropFromText("प्याज"), "Onion");
  assert.equal(extractCropFromText("ପିଆଜ"), "Onion");
  assert.equal(extractCropFromText("कांदा"), "Onion");
  assert.equal(extractCropFromText("wheat"), "Wheat");
  assert.equal(extractCropFromText("no crop here"), null);
});

test("extractCropFromText requires whole words (no 'rice' in 'prices')", () => {
  assert.equal(extractCropFromText("check prices"), null);
  assert.equal(extractCropFromText("market price"), null);
  assert.equal(extractCropFromText("show the program"), null);
  assert.equal(extractCropFromText("prices rice"), "Rice");
  assert.equal(extractCropFromText("buy onions"), "Onion");
});

test("extractQuantityFromText only trusts unit-adjacent numbers", () => {
  assert.deepEqual(extractQuantityFromText("500 kg wheat"), { quantity: 500, unit: "kg" });
  assert.deepEqual(extractQuantityFromText("2 tonnes rice"), { quantity: 2, unit: "tonne" });
  // A price must never be misread as a quantity.
  assert.deepEqual(extractQuantityFromText("30 rupees per kg"), { quantity: null, unit: null });
  assert.deepEqual(extractQuantityFromText("offer at 2000"), { quantity: null, unit: null });
});

test("extractPriceFromText handles rupee symbol, 'at', and reverse forms", () => {
  assert.equal(extractPriceFromText("₹1,200 per quintal"), 1200);
  assert.equal(extractPriceFromText("list wheat at 2000"), 2000);
  assert.equal(extractPriceFromText("2000 rupees"), 2000);
});

test("extractOrderIdFromText and extractRfqIdFromText", () => {
  assert.equal(extractRfqIdFromText("rfq 2"), 2);
  assert.equal(extractRfqIdFromText("send offer on rfq #5"), 5);
  assert.equal(extractOrderIdFromText("where is ORD-5002"), "5002");
  assert.equal(extractOrderIdFromText("track delivery"), null);
});

// ── sanitizeLLMIntent: never trust the model over reality ────────────────────

test("sanitizeLLMIntent: fenced JSON is parsed, extras dropped, spoken values win", () => {
  const raw =
    '```json\n{"intent":"CREATE_PRODUCE_LISTING","payload":{"cropName":"Banana","quantity":999,"unit":"tonne","expectedPrice":999,"secret":"x","hasImage":true}}\n```';
  const cleaned = sanitizeLLMIntent(raw, "list 500 kg wheat at 2000");
  assert.deepEqual(cleaned, {
    intent: "CREATE_PRODUCE_LISTING",
    payload: { cropName: "Wheat", quantity: 500, unit: "kg", expectedPrice: 2000 },
  });
});

test("sanitizeLLMIntent: rejects unknown intent and non-JSON", () => {
  assert.equal(sanitizeLLMIntent('{"intent":"DELETE_EVERYTHING","payload":{}}', "x"), null);
  assert.equal(sanitizeLLMIntent("not json at all", "x"), null);
  assert.equal(sanitizeLLMIntent(null, "x"), null);
});

test("sanitizeLLMIntent: a spoken price is never adopted as a quantity", () => {
  const cleaned = sanitizeLLMIntent(
    '{"intent":"SEND_OFFER","payload":{"quantity":30,"offeredPrice":30}}',
    "offer 30 rupees per kg"
  );
  assert.equal(cleaned.intent, "SEND_OFFER");
  // The model's unfounded numbers are dropped; only the re-derived price stays.
  assert.equal(cleaned.payload.quantity, undefined, "no extractable spoken quantity");
  assert.equal(cleaned.payload.offeredPrice, undefined, "model number not trusted");
  assert.equal(cleaned.payload.expectedPrice, 30, "price re-derived from the utterance");
});

// ── classifyWithLLM glue (injected reply, no network) ────────────────────────

test("classifyWithLLM uses the injected classifier and sanitizes its output", async () => {
  const fake = async () =>
    '{"intent":"CHECK_MANDI_PRICES","payload":{"cropName":"wheat","state":"Maharashtra","quantity":900,"expectedPrice":999}}';
  const cls = await classifyWithLLM("what is the price of wheat", "en", fake);
  assert.equal(cls.intent, "CHECK_MANDI_PRICES");
  // Crop re-derived from the utterance; unverifiable model numbers dropped.
  assert.equal(cls.payload.cropName, "Wheat");
  assert.equal(cls.payload.state, "Maharashtra");
  assert.equal(cls.payload.quantity, undefined, "no spoken quantity");
  assert.equal(cls.payload.expectedPrice, undefined, "no spoken price — model number dropped");
});

test("classifyWithLLM returns null when the LLM reply is garbage", async () => {
  const fake = async () => "I am sorry, I cannot help with that.";
  const cls = await classifyWithLLM("some random text", "en", fake);
  assert.equal(cls, null);
});