/**
 * Unit tests for the Voice Registration extraction logic.
 *
 * These are pure, dependency-free functions, so they are tested with Node's
 * built-in runner (`node --test`) and do NOT require a browser, microphone,
 * backend, or MongoDB.
 *
 * Run:  cd client && node --test test/
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  digitsFromTranscript,
  extractMobileStrict,
  extractName,
  extractRegistrationFields,
  RECOGNITION_LANGS,
} from "../src/utils/voiceRegistration.js";

test("digit-word and plain-digit transcripts convert to digits", () => {
  assert.equal(digitsFromTranscript("nine eight seven six five four three two one zero"), "9876543210");
  assert.equal(digitsFromTranscript("my mobile is 9876543210"), "9876543210");
  assert.equal(digitsFromTranscript("none here"), "");
  assert.equal(digitsFromTranscript(""), "");
});

test("extracts a plain 10-digit Indian mobile", () => {
  assert.equal(extractMobileStrict("my number is 9876543210"), "9876543210");
});

test("extracts a mobile spoken as digit words", () => {
  assert.equal(
    extractMobileStrict("mobile nine eight seven six five four three two one zero"),
    "9876543210"
  );
});

test("extracts a 91-prefixed mobile and normalizes it", () => {
  assert.equal(extractMobileStrict("number 919876543210"), "9876543210");
});

test("rejects a mobile that does not start 6-9", () => {
  assert.equal(extractMobileStrict("phone 1234567890"), null);
});

test("rejects ambiguous input with multiple mobiles", () => {
  assert.equal(extractMobileStrict("two mobiles 9876543210 and 9123456789"), null);
});

test("returns null for missing/uncertain mobiles (no guessing)", () => {
  assert.equal(extractMobileStrict("nothing useful"), null);
  assert.equal(extractMobileStrict(""), null);
});

test("extracts a name from 'my name is'", () => {
  assert.equal(extractName("My name is Rahul Sharma"), "Rahul Sharma");
});

test("extracts a name and stops at a connector word", () => {
  assert.equal(extractName("my name is rahul and my mobile number is 9876543210"), "Rahul");
});

test("extracts a name after 'I am'", () => {
  assert.equal(extractName("I am Priya and I am a farmer"), "Priya");
});

test("extracts a name after 'call me'", () => {
  assert.equal(extractName("call me Dev"), "Dev");
});

test("extracts a name from the possessive 'my name's' form", () => {
  assert.equal(extractName("My name's Chandan Kumar"), "Chandan Kumar");
  assert.equal(extractName("my name's chandan kumar"), "Chandan Kumar");
});

test("extracts a short bare name with no command words", () => {
  assert.equal(extractName("Chandan Kumar"), "Chandan Kumar");
  assert.equal(extractName("Sita"), "Sita");
});

test("rejects a bare phrase containing question/command words", () => {
  assert.equal(extractName("what is your name"), null);
  assert.equal(extractName("please tell me the number"), null);
});

test("returns null for a transcript with no recognizable name (no guessing)", () => {
  assert.equal(extractName("my crop is wheat and price is good"), null);
  assert.equal(extractName(""), null);
});

test("full extraction fills name and mobile together", () => {
  const res = extractRegistrationFields(
    "my name is Ramesh my mobile number is 9876543210"
  );
  assert.deepEqual(res, { name: "Ramesh", mobile: "9876543210" });
});

test("full extraction leaves blank what is not confident", () => {
  const res = extractRegistrationFields(
    "hello good morning the weather is nice today"
  );
  assert.deepEqual(res, { name: null, mobile: null });
});

test("recognition language map covers en, hi, or", () => {
  assert.equal(RECOGNITION_LANGS.en, "en-IN");
  assert.equal(RECOGNITION_LANGS.hi, "hi-IN");
  assert.equal(RECOGNITION_LANGS.or, "or-IN");
});
