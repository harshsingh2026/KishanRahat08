import { test } from "node:test";
import assert from "node:assert/strict";

import { parseIntent, INTENTS, extractCrop } from "../src/utils/intentParser.js";
import { buildResponse } from "../src/utils/voiceResponse.js";

test("1. MANDI / MARKET PRICE Intent parsing", () => {
  // A. "What is today's wheat price?"
  const res1 = parseIntent("What is today's wheat price?", "en");
  assert.equal(res1.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res1.entities.cropName, "wheat");

  // B. "Show mandi price" (crop missing -> should still be CHECK_MANDI_PRICE)
  const res2 = parseIntent("Show mandi price", "en");
  assert.equal(res2.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res2.entities.cropName, undefined);

  // C. "What is the tomato rate?"
  const res3 = parseIntent("What is the tomato rate?", "en");
  assert.equal(res3.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res3.entities.cropName, "tomato");

  // D. Hindi: "आज गेहूं का भाव क्या है?"
  const res4 = parseIntent("आज गेहूं का भाव क्या है?", "hi");
  assert.equal(res4.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res4.entities.cropName, "wheat");

  // E. Odia: "ଟମାଟୋର ଆଜିର ଦର କେତେ?"
  const res5 = parseIntent("ଟମାଟୋର ଆଜିର ଦର କେତେ?", "or");
  assert.equal(res5.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res5.entities.cropName, "tomato");

  // F. Marathi: "आज टोमॅटोचा बाजार भाव काय आहे?"
  const res6 = parseIntent("आज टोमॅटोचा बाजार भाव काय आहे?", "mr");
  assert.equal(res6.intent, INTENTS.CHECK_MANDI_PRICE);
  assert.equal(res6.entities.cropName, "tomato");
});

test("2. MY PRODUCE Intent parsing", () => {
  assert.equal(parseIntent("Show my crops", "en").intent, INTENTS.VIEW_MY_PRODUCE);
  assert.equal(parseIntent("Show my produce", "en").intent, INTENTS.VIEW_MY_PRODUCE);
  assert.equal(parseIntent("What crops have I listed?", "en").intent, INTENTS.VIEW_MY_PRODUCE);
  assert.equal(parseIntent("मेरी फसल दिखाओ", "hi").intent, INTENTS.VIEW_MY_PRODUCE);
  assert.equal(parseIntent("ମୋର ଉତ୍ପାଦ ଦେଖାଅ", "or").intent, INTENTS.VIEW_MY_PRODUCE);
  assert.equal(parseIntent("माझे उत्पादन दाखवा", "mr").intent, INTENTS.VIEW_MY_PRODUCE);
});

test("3. ADD PRODUCE Intent parsing", () => {
  const p1 = parseIntent("I want to add produce", "en");
  assert.equal(p1.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const p2 = parseIntent("List my wheat", "en");
  assert.equal(p2.intent, INTENTS.CREATE_PRODUCE_LISTING);
  assert.equal(p2.entities.cropName, "wheat");

  const p3 = parseIntent("I want to sell my crop", "en");
  assert.equal(p3.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const p4 = parseIntent("फसल जोड़ें", "hi");
  assert.equal(p4.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const p5 = parseIntent("पीक जोडा", "mr");
  assert.equal(p5.intent, INTENTS.CREATE_PRODUCE_LISTING);
});

test("4. ORDERS Intent parsing", () => {
  assert.equal(parseIntent("Show my orders", "en").intent, INTENTS.VIEW_ORDERS);
  assert.equal(parseIntent("Do I have any orders?", "en").intent, INTENTS.VIEW_ORDERS);
  assert.equal(parseIntent("What is my order status?", "en").intent, INTENTS.VIEW_ORDERS);
  assert.equal(parseIntent("मेरे ऑर्डर दिखाओ", "hi").intent, INTENTS.VIEW_ORDERS);
  assert.equal(parseIntent("ଅର୍ଡର ଦେଖାଅ", "or").intent, INTENTS.VIEW_ORDERS);
  assert.equal(parseIntent("ऑर्डर दाखवा", "mr").intent, INTENTS.VIEW_ORDERS);
});

test("5. DELIVERY / LOGISTICS Intent parsing", () => {
  assert.equal(parseIntent("Where is my delivery?", "en").intent, INTENTS.CHECK_DELIVERY_STATUS);
  assert.equal(parseIntent("Track my order", "en").intent, INTENTS.CHECK_DELIVERY_STATUS);
  assert.equal(parseIntent("When will my crop be picked up?", "en").intent, INTENTS.CHECK_DELIVERY_STATUS);
  assert.equal(parseIntent("डिलीवरी कहाँ है", "hi").intent, INTENTS.CHECK_DELIVERY_STATUS);
  assert.equal(parseIntent("ଡେଲିଭରି କେଉଁଠି ଅଛି", "or").intent, INTENTS.CHECK_DELIVERY_STATUS);
  assert.equal(parseIntent("डिलिव्हरी कुठे आहे", "mr").intent, INTENTS.CHECK_DELIVERY_STATUS);
});

test("6. PROFILE Intent parsing", () => {
  assert.equal(parseIntent("Show my profile", "en").intent, INTENTS.VIEW_PROFILE);
  assert.equal(parseIntent("Edit my profile", "en").intent, INTENTS.VIEW_PROFILE);
  assert.equal(parseIntent("मेरी प्रोफाइल दिखाओ", "hi").intent, INTENTS.VIEW_PROFILE);
  assert.equal(parseIntent("ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "or").intent, INTENTS.VIEW_PROFILE);
  assert.equal(parseIntent("माझे प्रोफाइल दाखवा", "mr").intent, INTENTS.VIEW_PROFILE);
});

test("7. HELP Intent parsing", () => {
  assert.equal(parseIntent("What can you do?", "en").intent, INTENTS.ASK_HELP);
  assert.equal(parseIntent("Help me", "en").intent, INTENTS.ASK_HELP);
  assert.equal(parseIntent("तुम क्या कर सकते हो", "hi").intent, INTENTS.ASK_HELP);
  assert.equal(parseIntent("ଆପଣ କଣ କରିପାରିବେ", "or").intent, INTENTS.ASK_HELP);
  assert.equal(parseIntent("तुम्ही काय करू शकता", "mr").intent, INTENTS.ASK_HELP);
});

test("8. GENERAL FARMER QUESTIONS routed to UNKNOWN (AI backend)", () => {
  assert.equal(parseIntent("How to protect crops from unseasonal rain?", "en").intent, INTENTS.UNKNOWN);
  assert.equal(parseIntent("Which pesticide is best for stem borers?", "en").intent, INTENTS.UNKNOWN);
});

test("9. Conversational follow-up: Standalone crop resolution", () => {
  assert.equal(extractCrop("Wheat"), "wheat");
  assert.equal(extractCrop("Tomato"), "tomato");
  assert.equal(extractCrop("आलू"), "potato");
  assert.equal(extractCrop("कांदा"), "onion");
});

test("10. Multilingual Response Builder for all intents & follow-ups", () => {
  const dummyTr = (k, p) => k;

  // Ask Crop follow-up
  const askEn = buildResponse({ missingCrop: true }, { askCrop: true }, dummyTr, "en");
  assert.equal(askEn, "Which crop's mandi price would you like to check?");

  const askHi = buildResponse({ missingCrop: true }, { askCrop: true }, dummyTr, "hi");
  assert.equal(askHi, "आप किस फसल का मंडी भाव देखना चाहते हैं?");

  // Help response
  const helpEn = buildResponse({}, { intent: INTENTS.ASK_HELP }, dummyTr, "en");
  assert.ok(helpEn.includes("I can help you check mandi prices"));

  // Orders response
  const ordersEn = buildResponse({ orders: [] }, { intent: INTENTS.VIEW_ORDERS }, dummyTr, "en");
  assert.ok(ordersEn.includes("current orders"));

  // Delivery response
  const delEn = buildResponse({ delivery: {} }, { intent: INTENTS.CHECK_DELIVERY_STATUS }, dummyTr, "en");
  assert.ok(delEn.includes("ORD-1038"));

  // Profile response
  const profEn = buildResponse({ user: { name: "Ramesh", location: "Pune", mobile: "9876543210" } }, { intent: INTENTS.VIEW_PROFILE }, dummyTr, "en");
  assert.ok(profEn.includes("Ramesh") && profEn.includes("Pune"));
});
