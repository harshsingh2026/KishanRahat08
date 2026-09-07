import { test } from "node:test";
import assert from "node:assert/strict";

import { parseIntent, INTENTS, extractCrop, extractQuantity, extractPrice } from "../src/utils/intentParser.js";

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

test("10. DELETE PRODUCE Intent parsing", () => {
  assert.equal(parseIntent("delete tomato listing", "en").intent, INTENTS.DELETE_PRODUCE);
  assert.equal(parseIntent("remove my onion listing", "en").intent, INTENTS.DELETE_PRODUCE);
  assert.equal(parseIntent("delete", "en").intent, INTENTS.DELETE_PRODUCE);
  assert.equal(parseIntent("remove", "en").intent, INTENTS.DELETE_PRODUCE);
  const hi = parseIntent("मेरी टमाटर की लिस्टिंग हटाओ", "hi");
  assert.equal(hi.intent, INTENTS.DELETE_PRODUCE);
  assert.equal(hi.entities.cropName, "tomato");
});

test("11. NEARBY REQUIREMENTS / available buyers parsing", () => {
  assert.equal(parseIntent("Show available buyers", "en").intent, INTENTS.NEARBY_REQUIREMENTS);
  assert.equal(parseIntent("List buyers near me", "en").intent, INTENTS.NEARBY_REQUIREMENTS);
  assert.equal(parseIntent("क्या आसपास कोई खरीदार हैं", "hi").intent, INTENTS.NEARBY_REQUIREMENTS);
});

test("12. extractQuantity: unit-adjacent numbers only, price never misread as quantity", () => {
  assert.deepEqual(extractQuantity("sell 500 kg wheat"), { quantity: 500, unit: "kg" });
  assert.deepEqual(extractQuantity("2 quintals of rice"), { quantity: 2, unit: "quintal" });
  assert.deepEqual(extractQuantity("3 tonnes tomatoes"), { quantity: 3, unit: "tonne" });
  // A price expression must NOT be picked up as quantity.
  assert.equal(extractQuantity("30 rupees per kg"), null);
  assert.equal(extractQuantity("wheat price is 2500 rupees per quintal"), null);
  // Numbers without a unit remain quantity (API default kg applies downstream).
  assert.equal(extractQuantity("offer 40").quantity, 40);
});

test("13. extractPrice: rupee amounts only", () => {
  assert.equal(extractPrice("at 2500 rupees"), 2500);
  assert.equal(extractPrice("₹1,200 per quintal"), 1200);
  assert.equal(extractPrice("तो 20 रुपये किलो"), 20);
  assert.equal(extractPrice("2500"), 2500);
  assert.equal(extractPrice("no price mentioned"), null);
});
