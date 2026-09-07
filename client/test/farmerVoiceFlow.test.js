import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";
import { parseIntent, INTENTS, extractCrop } from "../src/utils/intentParser.js";

test("Intent Parsing - 'Show my produce' resolves to VIEW_MY_PRODUCE", () => {
  const r1 = parseIntent("Show my produce", "en");
  assert.equal(r1.intent, INTENTS.VIEW_MY_PRODUCE);

  const r2 = parseIntent("Show my crops", "en");
  assert.equal(r2.intent, INTENTS.VIEW_MY_PRODUCE);

  const r3 = parseIntent("मेरी फसल दिखाओ", "hi");
  assert.equal(r3.intent, INTENTS.VIEW_MY_PRODUCE);

  const r4 = parseIntent("माझे उत्पादन दाखवा", "mr");
  assert.equal(r4.intent, INTENTS.VIEW_MY_PRODUCE);
});

test("Intent Parsing - 'List/Add my crop' resolves to CREATE_PRODUCE_LISTING", () => {
  const r1 = parseIntent("List my crop", "en");
  assert.equal(r1.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const r2 = parseIntent("Add produce", "en");
  assert.equal(r2.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const r3 = parseIntent("List my wheat", "en");
  assert.equal(r3.intent, INTENTS.CREATE_PRODUCE_LISTING);
  assert.equal(r3.entities.cropName, "wheat");

  const r4 = parseIntent("फसल जोड़ें", "hi");
  assert.equal(r4.intent, INTENTS.CREATE_PRODUCE_LISTING);

  const r5 = parseIntent("पीक जोडा", "mr");
  assert.equal(r5.intent, INTENTS.CREATE_PRODUCE_LISTING);
});

test("VoiceAgentSession - 'Show my produce' navigates directly without asking crop questions", async () => {
  const session = new VoiceAgentSession("en");

  // Intercept executeServerIntent or single turn execution
  const res = await session.processInput("Show my produce", "en");

  // 1. Must complete or execute without entering slot-collecting state
  assert.notEqual(session.state, "collecting");
  assert.notEqual(session.state, "confirming");
  assert.equal(session.currentSlot, null);

  // 2. Must return UI action to navigate to /farmer/crops with feature 'produce'
  assert.ok(res.uiAction, "Must return uiAction");
  assert.equal(res.uiAction.navigate, "/farmer/crops");
  assert.equal(res.uiAction.feature, "produce");
});

test("VoiceAgentSession - 'List my crop' opens feature FIRST, then asks missing fields sequentially without repeating", async () => {
  const session = new VoiceAgentSession("en");

  // Step 1: User says "List my crop"
  const step1 = await session.processInput("List my crop", "en");

  // 1. Feature must open FIRST
  assert.ok(step1.uiAction, "Must return uiAction to open feature FIRST");
  assert.equal(step1.uiAction.navigate, "/farmer/crops");
  assert.equal(step1.uiAction.feature, "produce");

  // 2. Must be in collecting state for cropName
  assert.equal(session.state, "collecting");
  assert.equal(session.currentSlot, "cropName");
  assert.equal(step1.slotMissing, "cropName");
  assert.ok(step1.prompt.includes("crop"), `Prompt asks crop: ${step1.prompt}`);

  // Step 2: Farmer answers with crop "Wheat"
  const step2 = await session.processInput("Wheat", "en");

  // Must remember cropName and NEVER ask cropName again
  assert.equal(session.slots.cropName, "wheat");
  assert.notEqual(session.currentSlot, "cropName");
  assert.equal(session.currentSlot, "quantity");
  assert.equal(step2.slotMissing, "quantity");
  assert.ok(step2.prompt.includes("quantity"), `Prompt asks quantity: ${step2.prompt}`);

  // Step 3: Farmer provides quantity "100 quintal"
  const step3 = await session.processInput("100 quintal", "en");

  // Must remember quantity & unit and ask expectedPrice next
  assert.equal(session.slots.cropName, "wheat");
  assert.equal(session.slots.quantity, 100);
  assert.equal(session.slots.unit, "quintal");
  assert.equal(session.currentSlot, "expectedPrice");
  assert.equal(step3.slotMissing, "expectedPrice");
  assert.ok(step3.prompt.includes("expected price"), `Prompt asks expectedPrice: ${step3.prompt}`);

  // Step 4: Farmer provides price "2500"
  const step4 = await session.processInput("2500", "en");

  // All slots filled -> must transition to confirming state without asking old questions
  assert.equal(session.slots.cropName, "wheat");
  assert.equal(session.slots.quantity, 100);
  assert.equal(session.slots.expectedPrice, 2500);
  assert.equal(session.state, "confirming");
  assert.ok(step4.isConfirming);
  assert.ok(step4.prompt.includes("100 quintal") && step4.prompt.includes("wheat") && step4.prompt.includes("2500"));

  // Step 5: Farmer confirms "Yes"
  const step5 = await session.processInput("yes", "en");
  assert.ok(step5.isComplete);
  assert.equal(session.state, "idle");
  assert.equal(step5.uiAction.navigate, "/farmer/crops");
  assert.equal(step5.uiAction.feature, "produce");
});

test("VoiceAgentSession - 'List my wheat 50 kg for 2000' fills all slots at once with UI action", async () => {
  const session = new VoiceAgentSession("en");

  const res = await session.processInput("Add 50 kg wheat for 2000 rupees", "en");

  assert.equal(session.slots.cropName, "wheat");
  assert.equal(session.slots.quantity, 50);
  assert.equal(session.slots.unit, "kg");
  assert.equal(session.slots.expectedPrice, 2000);
  assert.equal(session.state, "confirming");
  assert.ok(res.uiAction);
  assert.equal(res.uiAction.navigate, "/farmer/crops");
  assert.equal(res.uiAction.feature, "produce");
});

test("VoiceAgentSession - Hindi flow: 'मेरी फसल दिखाओ' and 'फसल जोड़ें' work seamlessly", async () => {
  const session = new VoiceAgentSession("hi");

  // 1. Show my produce
  const resShow = await session.processInput("मेरी फसल दिखाओ", "hi");
  assert.notEqual(session.state, "collecting");
  assert.equal(resShow.uiAction.navigate, "/farmer/crops");
  assert.equal(resShow.uiAction.feature, "produce");

  // 2. Add produce
  const step1 = await session.processInput("फसल जोड़ें", "hi");
  assert.equal(session.state, "collecting");
  assert.equal(session.currentSlot, "cropName");
  assert.equal(step1.uiAction.navigate, "/farmer/crops");
  assert.equal(step1.uiAction.feature, "produce");

  // 3. Provide crop name
  const step2 = await session.processInput("गेहूं", "hi");
  assert.equal(session.slots.cropName, "wheat");
  assert.equal(session.currentSlot, "quantity");

  // 4. Provide quantity
  const step3 = await session.processInput("50 क्विंटल", "hi");
  assert.equal(session.slots.quantity, 50);
  assert.equal(session.slots.unit, "quintal");
  assert.equal(session.currentSlot, "expectedPrice");

  // 5. Provide price
  const step4 = await session.processInput("2200", "hi");
  assert.equal(session.slots.expectedPrice, 2200);
  assert.equal(session.state, "confirming");
  assert.ok(step4.isConfirming);
});
