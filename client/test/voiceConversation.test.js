/**
 * Unit tests for the conversational Voice Registration logic (state machine,
 * yes/no detection, mobile validation, language mapping).
 *
 * Pure, dependency-free functions tested with Node's built-in runner.
 *
 * Run: cd client && node --test test/
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  parseAffirmation,
  isValidMobile,
  isListeningState,
  transitionFromAnswer,
  promptForState,
  SPEECH_CODES,
  TTS_CODES,
  CONVERSATION_STATES,
} from "../src/utils/voiceConversation.js";

// ----- yes / no detection ------------------------------------------------

test("parseAffirmation detects yes in English", () => {
  assert.equal(parseAffirmation("yes", "en"), "yes");
  assert.equal(parseAffirmation("yeah that is correct", "en"), "yes");
  assert.equal(parseAffirmation("haan", "en"), "yes");
});

test("parseAffirmation detects no in English", () => {
  assert.equal(parseAffirmation("no", "en"), "no");
  assert.equal(parseAffirmation("that is wrong", "en"), "no");
});

test("parseAffirmation detects yes/no in Hindi", () => {
  assert.equal(parseAffirmation("हाँ", "hi"), "yes");
  assert.equal(parseAffirmation("जी हाँ", "hi"), "yes");
  assert.equal(parseAffirmation("नहीं", "hi"), "no");
});

test("parseAffirmation detects yes/no in Odia", () => {
  assert.equal(parseAffirmation("ହଁ", "or"), "yes");
  assert.equal(parseAffirmation("ନାଁ", "or"), "no");
});

test("parseAffirmation detects yes/no in Marathi", () => {
  assert.equal(parseAffirmation("होय", "mr"), "yes");
  assert.equal(parseAffirmation("नाही", "mr"), "no");
});

test("parseAffirmation returns unknown for unclear speech", () => {
  assert.equal(parseAffirmation("", "en"), "unknown");
  assert.equal(parseAffirmation("just a random sentence", "en"), "unknown");
  assert.equal(parseAffirmation("please repeat that", "en"), "unknown");
});

// ----- mobile validation --------------------------------------------------

test("isValidMobile accepts a clean 10-digit Indian mobile", () => {
  assert.equal(isValidMobile("9876543210"), true);
  assert.equal(isValidMobile("6123456789"), true);
});

test("isValidMobile rejects invalid values (no guessing)", () => {
  assert.equal(isValidMobile(null), false);
  assert.equal(isValidMobile(""), false);
  assert.equal(isValidMobile("1234567890"), false); // must start 6-9
  assert.equal(isValidMobile("98765"), false);
  assert.equal(isValidMobile("98765432101"), false);
});

// ----- listening states ---------------------------------------------------

test("isListeningState is true only for mic-open states", () => {
  assert.equal(isListeningState("asking_name"), true);
  assert.equal(isListeningState("listening_name"), true);
  assert.equal(isListeningState("name_received"), false); // transient ack
  assert.equal(isListeningState("asking_mobile"), true);
  assert.equal(isListeningState("listening_mobile"), true);
  assert.equal(isListeningState("mobile_received"), false); // transient ack
  assert.equal(isListeningState("confirming_mobile"), true);
  assert.equal(isListeningState("password_entry"), false);
  assert.equal(isListeningState("idle"), false);
});

// ----- conversation transitions -------------------------------------------

test("name answer with a recognized name -> name_received (asks mobile next)", () => {
  const r = transitionFromAnswer("listening_name", "my name is Rahul Sharma", "en");
  assert.equal(r.action, "proceed");
  assert.equal(r.nextState, "name_received");
  assert.equal(r.name, "Rahul Sharma");
});

test("unclear name answer -> re-ask name (no garbage written)", () => {
  const r = transitionFromAnswer("listening_name", "the weather is nice today", "en");
  assert.equal(r.action, "unclear");
  assert.equal(r.nextState, "listening_name");
  assert.equal(r.messageKey, "voiceRegUnclearName");
  assert.equal(r.name, "");
});

test("name_received transient state funnels into asking_mobile", () => {
  const r = transitionFromAnswer("name_received", "", "en", { name: "Rahul" });
  assert.equal(r.nextState, "asking_mobile");
  assert.equal(r.messageKey, "voiceRegAskMobile");
});

test("mobile answer with a valid 10-digit mobile -> mobile_received (asks confirm next)", () => {
  const r = transitionFromAnswer("listening_mobile", "nine eight seven six five four three two one zero", "en");
  assert.equal(r.action, "proceed");
  assert.equal(r.nextState, "mobile_received");
  assert.equal(r.mobile, "9876543210");
});

test("mobile answer that is invalid -> re-ask with invalid message (not written)", () => {
  const r = transitionFromAnswer("listening_mobile", "one two three four five", "en");
  assert.equal(r.action, "unclear");
  assert.equal(r.nextState, "listening_mobile");
  assert.equal(r.messageKey, "voiceRegInvalidMobile");
  assert.equal(r.mobile, "");
});

test("mobile answer with no number -> re-ask with unclear message", () => {
  const r = transitionFromAnswer("listening_mobile", "i dont know", "en");
  assert.equal(r.action, "unclear");
  assert.equal(r.nextState, "listening_mobile");
  assert.equal(r.messageKey, "voiceRegUnclearMobile");
});

test("mobile_received transient state funnels into confirming_mobile", () => {
  const r = transitionFromAnswer("mobile_received", "", "en", { mobile: "9876543210" });
  assert.equal(r.nextState, "confirming_mobile");
  assert.equal(r.messageKey, "voiceRegConfirmMobile");
});

test("confirming mobile with yes -> password entry", () => {
  const r = transitionFromAnswer("confirming_mobile", "yes", "en", { mobile: "9876543210" });
  assert.equal(r.action, "proceed");
  assert.equal(r.nextState, "password_entry");
  assert.equal(r.messageKey, "voiceRegAskPassword");
});

test("confirming mobile with no -> re-ask mobile", () => {
  const r = transitionFromAnswer("confirming_mobile", "no", "en", { mobile: "9876543210" });
  assert.equal(r.action, "retry");
  assert.equal(r.nextState, "listening_mobile");
});

test("confirming mobile with unclear -> repeat confirmation", () => {
  const r = transitionFromAnswer("confirming_mobile", "what?", "en", { mobile: "9876543210" });
  assert.equal(r.action, "unclear");
  assert.equal(r.nextState, "confirming_mobile");
});

test("asking_* states are normalized to listening_* for processing", () => {
  // Treat the transient "asking_name"/"asking_mobile" states exactly like
  // their listening counterparts when a spoken answer arrives.
  const r1 = transitionFromAnswer("asking_name", "my name is Rani", "en");
  assert.equal(r1.nextState, "name_received");
  assert.equal(r1.name, "Rani");
  const r2 = transitionFromAnswer("asking_mobile", "nine eight seven six five four three two one zero", "en");
  assert.equal(r2.nextState, "mobile_received");
  assert.equal(r2.mobile, "9876543210");
});

test("full recorded flow: name -> async -> confirm mobile -> password_entry", () => {
  // The success()/go() progression is driven by the component: each detected
  // value pauses in a transient received state, speaks the ack, then the
  // component funnels to the next listening state. Simulate that here.
  let state = "listening_name";
  let data = {};

  const st1 = transitionFromAnswer(state, "My name is Chandan Kumar", "en", data);
  assert.equal(st1.nextState, "name_received");
  assert.equal(st1.name, "Chandan Kumar");
  data = { name: st1.name, mobile: "" };

  // component speaks "Thank you, Chandan Kumar. What is your mobile?" then
  // funnels name_received -> asking_mobile (which is normalized to listening).
  state = st1.nextState;
  const funnelName = transitionFromAnswer(state, "", "en", data);
  assert.equal(funnelName.nextState, "asking_mobile");

  state = "listening_mobile";
  const st2 = transitionFromAnswer(state, "nine eight seven six five four three two one zero", "en", data);
  assert.equal(st2.nextState, "mobile_received");
  assert.equal(st2.mobile, "9876543210");
  data = { name: data.name, mobile: st2.mobile };

  // component speaks "I heard 9876543210. Is that correct?" then funnels
  // mobile_received -> confirming_mobile.
  state = st2.nextState;
  const funnelMobile = transitionFromAnswer(state, "", "en", data);
  assert.equal(funnelMobile.nextState, "confirming_mobile");

  state = "confirming_mobile";
  const st3 = transitionFromAnswer(state, "yes", "en", data);
  assert.equal(st3.action, "proceed");
  assert.equal(st3.nextState, "password_entry");
});

test("promptForState returns the right spoken prompt per state", () => {
  const tr = (k, p) => {
    if (k === "voiceRegAskName") return "What is your name?";
    if (k === "voiceRegNameReceived") return `Thank you ${p.name}, what is your mobile?`;
    if (k === "voiceRegMobileReceived") return `Heard mobile ${p.mobile}. Correct?`;
    if (k === "voiceRegAskFinalConfirm")
      return `${p.name}-${p.mobile} confirm?`;
    return k;
  };
  assert.match(promptForState("asking_name", "en", tr), /What is your name/);
  assert.equal(promptForState("name_received", "en", tr, { name: "Rahul" }), "Thank you Rahul, what is your mobile?");
  assert.equal(promptForState("mobile_received", "en", tr, { mobile: "9876543210" }), "Heard mobile 9876543210. Correct?");
  assert.equal(promptForState("final_confirmation", "en", tr, { name: "Rahul", mobile: "9876543210" }), "Rahul-9876543210 confirm?");
});

// ----- language mapping ---------------------------------------------------

test("speech codes map en/hi/or", () => {
  assert.equal(SPEECH_CODES.en, "en-IN");
  assert.equal(SPEECH_CODES.hi, "hi-IN");
  assert.equal(SPEECH_CODES.or, "or-IN");
});

test("tts codes map en/hi/or/mr", () => {
  assert.equal(TTS_CODES.en, "en-IN");
  assert.equal(TTS_CODES.hi, "hi-IN");
  assert.equal(TTS_CODES.or, "or-IN");
  assert.equal(TTS_CODES.mr, "mr-IN");
});

test("conversation states cover the required set", () => {
  for (const s of [
    "idle",
    "asking_name",
    "listening_name",
    "name_received",
    "asking_mobile",
    "listening_mobile",
    "mobile_received",
    "confirming_mobile",
    "password_entry",
    "final_confirmation",
    "submitting",
    "success",
    "error",
  ]) {
    assert.ok(CONVERSATION_STATES.includes(s), `missing state ${s}`);
  }
});
