import assert from "node:assert";
import { AGENT_INTENTS, extractCropFromText, extractQuantityFromText, extractPriceFromText } from "../src/routes/agent.js";

async function runServerTests() {
  console.log("==================================================");
  console.log("STARTING SERVER DISPATCH HINDI EXTRACTOR TESTS");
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

  test("Crop extractor: 'आलू का मंडी भाव बताओ' -> Potato", () => {
    const crop = extractCropFromText("आलू का मंडी भाव बताओ");
    assert.strictEqual(crop, "Potato");
  });

  test("Crop extractor: 'प्याज का भाव' -> Onion", () => {
    const crop = extractCropFromText("प्याज का भाव");
    assert.strictEqual(crop, "Onion");
  });

  test("Crop extractor: 'tamatar ka bhav' -> Tomato", () => {
    const crop = extractCropFromText("tamatar ka bhav");
    assert.strictEqual(crop, "Tomato");
  });

  test("Crop extractor: 'मंडी का भाव बताओ' -> null (not extracting मंडी as crop)", () => {
    const crop = extractCropFromText("मंडी का भाव बताओ");
    assert.strictEqual(crop, null);
  });

  test("Quantity & unit extractor: '50 किलो' -> { quantity: 50, unit: 'kg' }", () => {
    const q = extractQuantityFromText("50 किलो");
    assert.strictEqual(q.quantity, 50);
    assert.strictEqual(q.unit, "kg");
  });

  test("Quantity & unit extractor: '2 क्विंटल' -> { quantity: 2, unit: 'quintal' }", () => {
    const q = extractQuantityFromText("2 क्विंटल");
    assert.strictEqual(q.quantity, 2);
    assert.strictEqual(q.unit, "quintal");
  });

  test("Price extractor: '2500 रुपये' -> 2500", () => {
    const p = extractPriceFromText("2500 रुपये");
    assert.strictEqual(p, 2500);
  });

  console.log("==================================================");
  console.log(`SERVER TESTS SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================");
  if (failed > 0) process.exit(1);
}

runServerTests();
