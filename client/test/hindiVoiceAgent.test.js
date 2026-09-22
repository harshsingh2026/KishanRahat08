import assert from "node:assert";
import { parseIntent, extractCrop, extractQuantity, extractPrice, parseAffirmation, INTENTS } from "../src/utils/intentParser.js";
import { parseUniversalIntent, UNIVERSAL_ACTIONS } from "../src/utils/universalIntentParser.js";
import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";

async function runTests() {
  console.log("==================================================");
  console.log("STARTING HINDI ACTION-DRIVEN VOICE AGENT TESTS");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}: ${err.message}`);
      failed++;
    }
  }

  async function asyncTest(name, fn) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}: ${err.message}`);
      failed++;
    }
  }

  // ─── 1. ADD_PRODUCE Variations ────────────────────────────
  const addProducePhrases = [
    "फसल जोड़ो",
    "मेरी फसल जोड़ो",
    "फसल जोड़ना है",
    "नई फसल जोड़नी है",
    "नई फसल जोड़ना है",
    "मैं अपनी फसल जोड़ना चाहता हूँ",
    "मुझे फसल ऐड करनी है",
    "फसल add करो",
    "मेरी फसल ऐड करो",
    "मेरी फसल add करो",
    "fasal jodo",
    "fasal jodna hai",
    "nayi fasal jodo",
  ];

  for (const phrase of addProducePhrases) {
    test(`ADD_PRODUCE: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.CREATE_PRODUCE_LISTING, `Expected CREATE_PRODUCE_LISTING for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 2. MY_PRODUCE Variations ─────────────────────────────
  const myProducePhrases = [
    "मेरी फसल दिखाओ",
    "मेरी फसलें दिखाओ",
    "मैंने कौन सी फसल जोड़ी है",
    "मेरी उपज दिखाओ",
    "मेरी फसल बताओ",
    "meri fasal dikhao",
    "meri upaj dikhao",
  ];

  for (const phrase of myProducePhrases) {
    test(`MY_PRODUCE: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.VIEW_MY_PRODUCE, `Expected VIEW_MY_PRODUCE for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 3. MANDI_PRICES Variations ───────────────────────────
  const mandiPricesPhrases = [
    { text: "मंडी का भाव दिखाओ", crop: null },
    { text: "आज आलू का मंडी भाव क्या है", crop: "potato" },
    { text: "प्याज का भाव बताओ", crop: "onion" },
    { text: "टमाटर का मंडी रेट बताओ", crop: "tomato" },
    { text: "आलू का मंडी भाव बताओ", crop: "potato" },
    { text: "tamatar ka bhav batao", crop: "tomato" },
    { text: "aalu ka mandi bhav batao", crop: "potato" },
  ];

  for (const item of mandiPricesPhrases) {
    test(`MANDI_PRICES: "${item.text}"`, () => {
      const parsed = parseIntent(item.text, "hi");
      assert.strictEqual(parsed.intent, INTENTS.CHECK_MANDI_PRICE, `Expected CHECK_MANDI_PRICE for "${item.text}", got ${parsed.intent}`);
      if (item.crop) {
        assert.strictEqual(parsed.entities?.cropName, item.crop, `Expected crop ${item.crop} for "${item.text}", got ${parsed.entities?.cropName}`);
      } else {
        assert.ok(!parsed.entities?.cropName, `Expected no crop for "${item.text}", got ${parsed.entities?.cropName}`);
      }
    });
  }

  // ─── 4. ORDERS Variations ─────────────────────────────────
  const ordersPhrases = [
    "मेरे ऑर्डर दिखाओ",
    "मेरे ऑर्डर बताओ",
    "मेरे कितने ऑर्डर हैं",
    "mere order dikhao",
    "mere kitne order hain",
  ];

  for (const phrase of ordersPhrases) {
    test(`ORDERS: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.VIEW_ORDERS, `Expected VIEW_ORDERS for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 5. LIVE_DELIVERY Variations ──────────────────────────
  const deliveryPhrases = [
    "मेरी डिलीवरी कहाँ है",
    "मेरी डिलीवरी दिखाओ",
    "मेरी फसल की डिलीवरी कहाँ पहुँची",
    "मेरी डिलीवरी कहाँ तक पहुँची",
    "meri delivery kahan hai",
  ];

  for (const phrase of deliveryPhrases) {
    test(`LIVE_DELIVERY: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.CHECK_DELIVERY_STATUS, `Expected CHECK_DELIVERY_STATUS for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 6. NEARBY_REQUIREMENTS Variations ────────────────────
  const nearbyPhrases = [
    "पास में किसे फसल चाहिए",
    "मेरे पास कौन फसल खरीदना चाहता है",
    "आस पास की मांग दिखाओ",
    "पास की मांग दिखाओ",
    "paas me kise fasal chahiye",
    "aas paas ki maang dikhao",
  ];

  for (const phrase of nearbyPhrases) {
    test(`NEARBY_REQUIREMENTS: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.NEARBY_REQUIREMENTS, `Expected NEARBY_REQUIREMENTS for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 7. FORWARD_CONTRACTS Variations ──────────────────────
  const contractPhrases = [
    "मेरे फॉरवर्ड कॉन्ट्रैक्ट दिखाओ",
    "मेरे प्री बुकिंग दिखाओ",
    "मेरे कॉन्ट्रैक्ट दिखाओ",
    "फॉरवर्ड कॉन्ट्रैक्ट दिखाओ",
    "mere forward contract dikhao",
  ];

  for (const phrase of contractPhrases) {
    test(`FORWARD_CONTRACTS: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.FORWARD_CONTRACTS, `Expected FORWARD_CONTRACTS for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 8. PROFILE Variations ────────────────────────────────
  const profilePhrases = [
    "मेरी प्रोफाइल दिखाओ",
    "मेरी जानकारी बताओ",
    "मेरा खाता दिखाओ",
    "meri profile dikhao",
    "meri jankari batao",
  ];

  for (const phrase of profilePhrases) {
    test(`PROFILE: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.VIEW_PROFILE, `Expected VIEW_PROFILE for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 9. HELP Variations ───────────────────────────────────
  const helpPhrases = [
    "तुम क्या कर सकते हो",
    "मेरी मदद करो",
    "मैं क्या कर सकता हूँ",
    "tum kya kar sakte ho",
    "meri madad karo",
  ];

  for (const phrase of helpPhrases) {
    test(`HELP: "${phrase}"`, () => {
      const parsed = parseIntent(phrase, "hi");
      assert.strictEqual(parsed.intent, INTENTS.ASK_HELP, `Expected ASK_HELP for "${phrase}", got ${parsed.intent}`);
    });
  }

  // ─── 10. Multi-Turn Context: Mandi Prices ─────────────────
  await asyncTest("Multi-Turn Mandi Price: 'मंडी का भाव बताओ' -> asks crop -> 'आलू' -> executes mandi lookup", async () => {
    const session = new VoiceAgentSession("hi");
    const turn1 = await session.processInput("मंडी का भाव बताओ", "hi");
    assert.strictEqual(turn1.shouldListen, true, "Turn 1 should listen for crop");
    assert.strictEqual(session.state, "collecting", "Session state should be collecting");
    assert.strictEqual(session.currentSlot, "cropName", "Current slot should be cropName");
    assert.ok(turn1.prompt.includes("किस फसल का मंडी भाव जानना चाहते हैं"), `Prompt was: ${turn1.prompt}`);

    const turn2 = await session.processInput("आलू", "hi");
    assert.strictEqual(session.lastIntent, INTENTS.CHECK_MANDI_PRICE, "Last intent should be CHECK_MANDI_PRICE");
    assert.strictEqual(session.lastEntities?.cropName, "potato", "Crop name entity should be potato");
    assert.strictEqual(turn2.isComplete, true, "Turn 2 should be complete");
    assert.ok(turn2.uiAction?.scrollSection === "farmer-market-prices-section", "UI Action should target market prices section");
  });

  // ─── 11. Multi-Turn Slot Filling: Add Produce & Affirmation Tests ──
  const affirmationTests = [
    { text: "हाँ", expected: "yes" },
    { text: "हां", expected: "yes" },
    { text: "जी हाँ", expected: "yes" },
    { text: "जी हां", expected: "yes" },
    { text: "हाँ कर दो", expected: "yes" },
    { text: "कर दो", expected: "yes" },
    { text: "ठीक है", expected: "yes" },
    { text: "बिल्कुल", expected: "yes" },
    { text: "नहीं", expected: "no" },
    { text: "ना", expected: "no" },
    { text: "मत करो", expected: "no" },
    { text: "रद्द करो", expected: "no" },
    { text: "कैंसल करो", expected: "no" },
  ];

  for (const { text, expected } of affirmationTests) {
    test(`parseAffirmation('${text}') -> ${expected}`, () => {
      const res = parseAffirmation(text, "hi");
      assert.strictEqual(res, expected, `parseAffirmation('${text}') returned '${res}', expected '${expected}'`);
    });
  }

  // Test full flow with "हाँ" -> executes action
  await asyncTest("Pending confirmation + 'हाँ' -> executes action", async () => {
    const session = new VoiceAgentSession("hi");
    await session.processInput("फसल जोड़ो", "hi");
    await session.processInput("गेहूँ", "hi");
    await session.processInput("50 किलो", "hi");
    const tConfirm = await session.processInput("2500", "hi");
    assert.strictEqual(session.state, "confirming");

    const tFinal = await session.processInput("हाँ", "hi");
    assert.strictEqual(tFinal.isComplete, true, "Should complete action on 'हाँ'");
    assert.strictEqual(tFinal.isCancelled, undefined, "Should not be cancelled");
    assert.ok(tFinal.prompt, "Should have response prompt");
  });

  // Test full flow with "हां" -> executes action
  await asyncTest("Pending confirmation + 'हां' -> executes action", async () => {
    const session = new VoiceAgentSession("hi");
    await session.processInput("फसल जोड़ो", "hi");
    await session.processInput("गेहूँ", "hi");
    await session.processInput("50 किलो", "hi");
    await session.processInput("2500", "hi");
    assert.strictEqual(session.state, "confirming");

    const tFinal = await session.processInput("हां", "hi");
    assert.strictEqual(tFinal.isComplete, true, "Should complete action on 'हां'");
    assert.strictEqual(tFinal.isCancelled, undefined, "Should not be cancelled");
  });

  // Test full flow with "जी हाँ" -> executes action
  await asyncTest("Pending confirmation + 'जी हाँ' -> executes action", async () => {
    const session = new VoiceAgentSession("hi");
    await session.processInput("फसल जोड़ो", "hi");
    await session.processInput("गेहूँ", "hi");
    await session.processInput("50 किलो", "hi");
    await session.processInput("2500", "hi");
    assert.strictEqual(session.state, "confirming");

    const tFinal = await session.processInput("जी हाँ", "hi");
    assert.strictEqual(tFinal.isComplete, true, "Should complete action on 'जी हाँ'");
    assert.strictEqual(tFinal.isCancelled, undefined, "Should not be cancelled");
  });

  // Test full flow with "कर दो" -> executes action only when pending confirmation
  await asyncTest("Pending confirmation + 'कर दो' -> executes action", async () => {
    const session = new VoiceAgentSession("hi");
    await session.processInput("फसल जोड़ो", "hi");
    await session.processInput("गेहूँ", "hi");
    await session.processInput("50 किलो", "hi");
    await session.processInput("2500", "hi");
    assert.strictEqual(session.state, "confirming");

    const tFinal = await session.processInput("कर दो", "hi");
    assert.strictEqual(tFinal.isComplete, true, "Should complete action on 'कर दो'");
    assert.strictEqual(tFinal.isCancelled, undefined, "Should not be cancelled");
  });

  // Test full flow with "नहीं" / "ना" / "मत करो" / "रद्द करो" / "कैंसल करो" -> cancels
  const cancelPhrases = ["नहीं", "ना", "मत करो", "रद्द करो", "कैंसल करो"];
  for (const cPhrase of cancelPhrases) {
    await asyncTest(`Pending confirmation + '${cPhrase}' -> cancels cleanly`, async () => {
      const session = new VoiceAgentSession("hi");
      await session.processInput("फसल जोड़ो", "hi");
      await session.processInput("गेहूँ", "hi");
      await session.processInput("50 किलो", "hi");
      await session.processInput("2500", "hi");
      assert.strictEqual(session.state, "confirming");

      const tCancel = await session.processInput(cPhrase, "hi");
      assert.strictEqual(tCancel.isCancelled, true, `Should be cancelled on '${cPhrase}'`);
      assert.ok(tCancel.prompt.includes("रद्द"), `Cancel prompt expected, got: ${tCancel.prompt}`);
      assert.strictEqual(session.state, "idle");
    });
  }

  // ─── 12. Unrecognized Hindi Input Clarification ───────────
  await asyncTest("Unrecognized Hindi query returns helpful Hindi clarification", async () => {
    const session = new VoiceAgentSession("hi");
    const res = await session.processInput("कुछ अजीब सा सवाल जिसका कोई मतलब नहीं है xyz123", "hi");
    assert.strictEqual(res.isComplete, true);
    assert.ok(
      res.prompt.includes("मैं आपकी मदद कर सकता हूँ") || res.prompt.includes("फसल जोड़ना"),
      `Prompt was: ${res.prompt}`
    );
  });

  // ─── 13. Regression Tests for English, Odia, Marathi ──────
  test("Regression English: 'add produce'", () => {
    const parsed = parseIntent("add produce", "en");
    assert.strictEqual(parsed.intent, INTENTS.CREATE_PRODUCE_LISTING);
  });

  test("Regression English: 'show my orders'", () => {
    const parsed = parseIntent("show my orders", "en");
    assert.strictEqual(parsed.intent, INTENTS.VIEW_ORDERS);
  });

  test("Regression English: 'mandi prices for onion'", () => {
    const parsed = parseIntent("mandi prices for onion", "en");
    assert.strictEqual(parsed.intent, INTENTS.CHECK_MANDI_PRICE);
    assert.strictEqual(parsed.entities?.cropName, "onion");
  });

  test("Regression Odia: 'ମୋର ଫସଲ ଦେଖାଅ'", () => {
    const parsed = parseIntent("ମୋର ଫସଲ ଦେଖାଅ", "or");
    assert.strictEqual(parsed.intent, INTENTS.VIEW_MY_PRODUCE);
  });

  test("Regression Odia: 'ଫସଲ ଯୋଡ଼'", () => {
    const parsed = parseIntent("ଫସଲ ଯୋଡ଼", "or");
    assert.strictEqual(parsed.intent, INTENTS.CREATE_PRODUCE_LISTING);
  });

  test("Regression Marathi: 'माझे उत्पादन दाखवा'", () => {
    const parsed = parseIntent("माझे उत्पादन दाखवा", "mr");
    assert.strictEqual(parsed.intent, INTENTS.VIEW_MY_PRODUCE);
  });

  test("Regression Marathi: 'पीक जोडा'", () => {
    const parsed = parseIntent("पीक जोडा", "mr");
    assert.strictEqual(parsed.intent, INTENTS.CREATE_PRODUCE_LISTING);
  });

  console.log("==================================================");
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================");
  if (failed > 0) process.exit(1);
}

runTests();
