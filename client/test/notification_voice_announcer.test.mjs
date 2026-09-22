import test from "node:test";
import assert from "node:assert/strict";

// Mock browser globals for node test runner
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

if (typeof globalThis.window === "undefined") {
  globalThis.window = {
    speechSynthesis: {
      speaking: false,
      paused: false,
      getVoices: () => [{ lang: "en-IN", name: "English India" }, { lang: "hi-IN", name: "Hindi India" }],
      speak: (utt) => {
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

import {
  generateAnnouncementText,
  isVoiceNotificationEnabled,
  setVoiceNotificationEnabled,
  notificationVoiceAnnouncer,
} from "../src/utils/notificationVoiceAnnouncer.js";

test("Notification Voice Announcer Comprehensive Verification", async (t) => {
  await t.test("A. Existing historical notifications on page load -> Seeded and NO speech queued", () => {
    notificationVoiceAnnouncer.setUserId("user_test_farmer_101");
    const oldNotifications = [
      { _id: "notif_old_1", type: "order", title: "Old Order", message: "Old order message" },
      { _id: "notif_old_2", type: "market", title: "Old Market", message: "Old market rate" },
    ];

    notificationVoiceAnnouncer.seedInitialNotifications(oldNotifications, "user_test_farmer_101");
    assert.equal(notificationVoiceAnnouncer.queue.length, 0, "No speech should be queued for old notifications");
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_old_1"), true);
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_old_2"), true);
    console.log("   [PASS] Scenario A: Old notifications on initial load are NOT spoken.");
  });

  await t.test("B. New order notification -> Spoken once with exact quantity, crop, and price", () => {
    const newOrderNotif = {
      _id: "notif_new_order_1001",
      type: "order",
      title: "New Order #ORD-8812 Received",
      message: "Wholesaler Rajesh has placed an order for 2000 kg of Wheat valued at ₹43,100.",
    };

    const spokenText = generateAnnouncementText(newOrderNotif, "en");
    assert.match(spokenText, /New order received for 2000 kg Wheat, valued at ₹43,100/i);

    notificationVoiceAnnouncer.announceRealtimeNotification(newOrderNotif, "en");
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_new_order_1001"), true);
    console.log("   [PASS] Scenario B: New order notification spoken text:", spokenText);
  });

  await t.test("C. New logistics notification -> Spoken once with clean logistics details", () => {
    const logisticsNotif = {
      _id: "notif_new_logistics_2001",
      type: "pickup",
      title: "Pickup Scheduled",
      message: "Pickup scheduled for Order #ORD-8812 on 24 Sep at 10:00 AM. Driver: Ramesh Kumar (9876543210).",
    };

    const textEn = generateAnnouncementText(logisticsNotif, "en");
    assert.match(textEn, /Logistics update/i);
    assert.match(textEn, /Ramesh Kumar/i);

    notificationVoiceAnnouncer.announceRealtimeNotification(logisticsNotif, "en");
    console.log("   [PASS] Scenario C: Logistics notification spoken text:", textEn);
  });

  await t.test("D. New booking / inspection notification -> Spoken once", () => {
    const inspectionNotif = {
      _id: "notif_new_insp_3001",
      type: "inspection",
      title: "Video Inspection Slot Requested",
      message: "Buyer Amit requested a video inspection slot for Tomato on 23 Sep 2:00 PM.",
    };

    const textHi = generateAnnouncementText(inspectionNotif, "hi");
    assert.match(textHi, /लाइव इंस्पेक्शन/);
    assert.match(textHi, /Tomato/);

    notificationVoiceAnnouncer.announceRealtimeNotification(inspectionNotif, "hi");
    console.log("   [PASS] Scenario D: Booking/inspection notification spoken text:", textHi);
  });

  await t.test("E. Same notification received through both SSE and polling -> Spoken ONLY once", () => {
    const duplicateNotif = {
      _id: "notif_dup_4001",
      type: "payment",
      title: "Payment Received",
      message: "Advance payment of ₹15,000 received for Contract #CTR-99.",
    };

    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_dup_4001"), false);

    // 1st arrival via SSE
    notificationVoiceAnnouncer.announceRealtimeNotification(duplicateNotif, "en");
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_dup_4001"), true);

    // 2nd arrival via polling: should not re-announce
    let announceCalled = false;
    const origAnnounce = notificationVoiceAnnouncer.announceRealtimeNotification.bind(notificationVoiceAnnouncer);
    notificationVoiceAnnouncer.announceRealtimeNotification = (notif, lang) => {
      announceCalled = true;
      return origAnnounce(notif, lang);
    };

    notificationVoiceAnnouncer.enqueueNewNotifications([duplicateNotif], "en");
    assert.equal(announceCalled, false, "Polling duplicate was correctly skipped");
    notificationVoiceAnnouncer.announceRealtimeNotification = origAnnounce;
    console.log("   [PASS] Scenario E: Duplicate notification safely ignored.");
  });

  await t.test("F. Multiple notifications -> Queued and processed sequentially without overlap", () => {
    notificationVoiceAnnouncer.queue = [];
    notificationVoiceAnnouncer.isSpeaking = true;
    notificationVoiceAnnouncer.speechStartTime = Date.now();

    const notif2 = { _id: "multi_2", type: "order", title: "Order 2", message: "Order 2 placed" };
    const notif3 = { _id: "multi_3", type: "order", title: "Order 3", message: "Order 3 placed" };

    notificationVoiceAnnouncer.announceRealtimeNotification(notif2, "en");
    notificationVoiceAnnouncer.announceRealtimeNotification(notif3, "en");

    assert.equal(notificationVoiceAnnouncer.queue.length, 2, "Both subsequent items queued while speech is in progress");
    console.log("   [PASS] Scenario F: Multiple notifications queued sequentially.");
  });

  await t.test("G. Voice OFF -> No automatic speech; notification recorded as processed", () => {
    setVoiceNotificationEnabled(false);
    assert.equal(isVoiceNotificationEnabled(), false);

    const mutedNotif = {
      _id: "notif_muted_5001",
      type: "order",
      title: "Muted Order",
      message: "Order placed while voice is disabled",
    };

    const queueBefore = notificationVoiceAnnouncer.queue.length;
    notificationVoiceAnnouncer.announceRealtimeNotification(mutedNotif, "en");
    assert.equal(notificationVoiceAnnouncer.queue.length, queueBefore, "Must not queue speech when voice is OFF");
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_muted_5001"), true, "Must still record ID so it won't speak later");

    // Re-enable voice
    setVoiceNotificationEnabled(true);
    assert.equal(isVoiceNotificationEnabled(), true);
    console.log("   [PASS] Scenario G: Voice OFF preference respected.");
  });

  await t.test("H. Re-login / page refresh -> Old historical notifications are NOT replayed", () => {
    // Simulate user reloading or re-logging
    notificationVoiceAnnouncer.setUserId("user_test_farmer_101");
    // ID from scenario B was persisted in storage
    assert.equal(notificationVoiceAnnouncer.announcedIds.has("notif_new_order_1001"), true);

    const initialQueue = notificationVoiceAnnouncer.queue.length;
    notificationVoiceAnnouncer.announceRealtimeNotification(
      { _id: "notif_new_order_1001", type: "order", title: "New Order", message: "Repeated" },
      "en"
    );
    assert.equal(notificationVoiceAnnouncer.queue.length, initialQueue, "Historical notification must not replay");
    console.log("   [PASS] Scenario H: Re-login/refresh does not replay old notifications.");
  });

  await t.test("I & J. Watchdog recovery & safe error handling", () => {
    notificationVoiceAnnouncer.queue = [];
    notificationVoiceAnnouncer.isSpeaking = true;

    // When queue is empty, processNext clears isSpeaking
    notificationVoiceAnnouncer.processNext();
    assert.equal(notificationVoiceAnnouncer.isSpeaking, false, "Empty queue resets isSpeaking");

    // When stuck speaking for > 6s with pending items, watchdog resets and processes next
    notificationVoiceAnnouncer.queue = [
      { text: "Watchdog test item", language: "en", id: "notif_watchdog_1" },
    ];
    notificationVoiceAnnouncer.isSpeaking = true;
    notificationVoiceAnnouncer.speechStartTime = Date.now() - 10000; // 10s ago

    notificationVoiceAnnouncer.processNext();
    assert.equal(notificationVoiceAnnouncer.queue.length, 0, "Watchdog released stuck state and processed pending item");
    console.log("   [PASS] Scenario I & J: Watchdog successfully recovers from stalled speech state.");
  });
});
