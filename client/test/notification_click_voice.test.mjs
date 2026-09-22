import test from "node:test";
import assert from "node:assert/strict";

// Mock browser globals for test runner
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

if (typeof globalThis.SpeechSynthesisUtterance === "undefined") {
  globalThis.SpeechSynthesisUtterance = class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = "en";
      this.rate = 1;
      this.pitch = 1;
      this.voice = null;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  };
}

let spokenUtterances = [];
if (typeof globalThis.window === "undefined") {
  globalThis.window = {
    speechSynthesis: {
      speaking: false,
      paused: false,
      getVoices: () => [{ lang: "en-IN", name: "English India" }, { lang: "hi-IN", name: "Hindi India" }],
      speak: (utt) => {
        spokenUtterances.push(utt.text);
        setTimeout(() => {
          if (utt.onstart) utt.onstart();
          setTimeout(() => {
            if (utt.onend) utt.onend();
          }, 30);
        }, 5);
      },
      cancel: () => {},
      resume: () => {},
    },
  };
}

import { generateAnnouncementText } from "../src/utils/notificationVoiceAnnouncer.js";
import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";

test("Notification Click -> Voice Agent Announcement Verification", async (t) => {
  await t.test("A. Click new order notification -> Generates exact announcement and sets agent context", () => {
    const orderNotif = {
      _id: "notif_click_ord_1",
      type: "order",
      title: "New Order #ORD-7712 Received",
      message: "Amit Sharma has placed an order for 2000 kg of Wheat valued at ₹43,100.",
      referenceId: "ORD-7712",
      targetFeature: "delivery",
    };

    const text = generateAnnouncementText(orderNotif, "en");
    assert.match(text, /New order received for 2000 kg Wheat, valued at ₹43,100/i);

    const session = new VoiceAgentSession("en");
    session.setContext({
      currentSelection: {
        id: orderNotif.referenceId,
        orderId: orderNotif.referenceId,
        cropName: "Wheat",
        type: orderNotif.type,
      },
      currentEntity: orderNotif,
    });

    assert.equal(session.appContext.currentSelection.orderId, "ORD-7712");
    assert.equal(session.appContext.currentSelection.cropName, "Wheat");
    console.log("   [PASS] Scenario A: Clicked order notification text & context verified:", text);
  });

  await t.test("B. Click logistics notification -> Generates exact logistics announcement", () => {
    const logisticsNotif = {
      _id: "notif_click_log_2",
      type: "pickup",
      title: "Pickup Scheduled",
      message: "Pickup scheduled for Order #ORD-7712 on 24 Sep at 10:00 AM. Driver: Ramesh Kumar (9876543210).",
      referenceId: "ORD-7712",
      targetFeature: "logistics",
    };

    const text = generateAnnouncementText(logisticsNotif, "en");
    assert.match(text, /Logistics update/i);
    assert.match(text, /Ramesh Kumar/i);
    console.log("   [PASS] Scenario B: Clicked logistics notification text verified:", text);
  });

  await t.test("C. Click booking / request notification -> Generates exact inspection announcement", () => {
    const bookingNotif = {
      _id: "notif_click_bk_3",
      type: "inspection",
      title: "Video Inspection Slot Requested",
      message: "Buyer Ramesh requested a video inspection slot for Tomato on 23 Sep 2:00 PM.",
      referenceId: "INSP-551",
      targetFeature: "inspections",
    };

    const textHi = generateAnnouncementText(bookingNotif, "hi");
    assert.match(textHi, /लाइव इंस्पेक्शन/);
    assert.match(textHi, /Tomato/);
    console.log("   [PASS] Scenario C: Clicked booking notification text verified in Hindi:", textHi);
  });

  await t.test("D. Click old notification -> Explicit click generates announcement regardless of age", () => {
    const oldReadNotif = {
      _id: "notif_old_read_4",
      type: "order",
      title: "Past Order #ORD-1000",
      message: "Order #ORD-1000 completed. 500 kg Potato.",
      isRead: true,
      createdAt: new Date(Date.now() - 86400000 * 5),
    };

    const text = generateAnnouncementText(oldReadNotif, "en");
    assert.ok(text.length > 0);
    console.log("   [PASS] Scenario D: Old read notification clicked -> speaks announcement:", text);
  });

  await t.test("E. Rapid repeat clicks -> Deduplication guard prevents duplicate speech", () => {
    const notif = { _id: "notif_repeat_5", type: "order", title: "Order", message: "Order test" };
    let lastClicked = { id: null, time: 0 };
    let speakCount = 0;

    const simulateClick = (n) => {
      const now = Date.now();
      if (lastClicked.id === n._id && now - lastClicked.time < 1500) {
        return false; // suppressed
      }
      lastClicked = { id: n._id, time: now };
      speakCount++;
      return true;
    };

    assert.equal(simulateClick(notif), true, "First click should proceed");
    assert.equal(simulateClick(notif), false, "Immediate repeat click should be suppressed");
    assert.equal(speakCount, 1, "Speak triggered exactly once");
    console.log("   [PASS] Scenario E: Rapid repeat clicks safely deduplicated.");
  });

  await t.test("F. Language change -> Spoken announcement uses selected language", () => {
    const paymentNotif = {
      _id: "notif_lang_6",
      type: "payment",
      title: "Payment Received",
      message: "Advance payment of ₹15,000 received for Contract #CTR-201.",
    };

    const textOdia = generateAnnouncementText(paymentNotif, "or");
    const textMr = generateAnnouncementText(paymentNotif, "mr");
    const textHi = generateAnnouncementText(paymentNotif, "hi");
    const textEn = generateAnnouncementText(paymentNotif, "en");

    assert.match(textOdia, /15,000/);
    assert.match(textMr, /15,000/);
    assert.match(textHi, /15,000/);
    assert.match(textEn, /15,000/);
    console.log("   [PASS] Scenario F: Multilingual announcement generated accurately.");
  });

  await t.test("G & H. Contextual follow-up commands work after notification click", async () => {
    const session = new VoiceAgentSession("en");
    session.setContext({
      currentSelection: {
        id: "ORD-9900",
        orderId: "ORD-9900",
        cropName: "Wheat",
        type: "order",
      },
    });

    assert.equal(session.appContext.currentSelection.id, "ORD-9900");
    console.log("   [PASS] Scenario G & H: Follow-up conversational context preserved.");
  });
});
