import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateAnnouncementText,
  isVoiceNotificationEnabled,
  setVoiceNotificationEnabled,
} from "../src/utils/notificationVoiceAnnouncer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

test("1. New order announcement generation in English, Hindi, Marathi, Odia", () => {
  const orderNotif = {
    id: "notif_order_101",
    type: "order",
    title: "New Order #ORD-9912",
    message: "A buyer has placed an order for 50 kg of Tomato.",
  };

  const enText = generateAnnouncementText(orderNotif, "en");
  assert.ok(enText.includes("New order received"), "EN order announcement should mention new order received");
  assert.ok(enText.includes("Tomato"), "EN order announcement should mention crop");

  const hiText = generateAnnouncementText(orderNotif, "hi");
  assert.ok(hiText.includes("नया ऑर्डर प्राप्त हुआ"), "HI order announcement should be natural and professional");

  const mrText = generateAnnouncementText(orderNotif, "mr");
  assert.ok(mrText.includes("नवीन ऑर्डर मिळाली"), "MR order announcement should be in Marathi");

  const orText = generateAnnouncementText(orderNotif, "or");
  assert.ok(orText.includes("ନୂଆ ଅର୍ଡର ମିଳିଛି"), "OR order announcement should be in Odia");
});

test("2. Payment announcement generation with clean amount formatting", () => {
  const paymentNotif = {
    id: "notif_pay_202",
    type: "payment",
    title: "Payment Received: ₹2,500",
    message: "₹2,500 has been credited to your account for order #ORD-1234.",
  };

  const enText = generateAnnouncementText(paymentNotif, "en");
  assert.strictEqual(
    enText,
    "Payment received. ₹2,500 has been successfully credited for your order."
  );

  const hiText = generateAnnouncementText(paymentNotif, "hi");
  assert.ok(hiText.includes("भुगतान प्राप्त हुआ"), "HI payment announcement should mention payment received");
  assert.ok(hiText.includes("₹2,500"), "HI payment announcement should include amount");
});

test("3. Pre-booking (contract) announcement generation", () => {
  const contractNotif = {
    id: "notif_contract_303",
    type: "contract",
    title: "New Pre-Booking Request",
    message: "Agro Foods has sent a pre-booking contract request for 100 quintals of Wheat.",
  };

  const enText = generateAnnouncementText(contractNotif, "en");
  assert.ok(
    enText.includes("pre-booking request"),
    "Must announce pre-booking request in English"
  );

  const hiText = generateAnnouncementText(contractNotif, "hi");
  assert.strictEqual(
    hiText,
    "नया प्री-बुकिंग अनुरोध प्राप्त हुआ। विवरण के लिए कृपया प्री-बुकिंग सेक्शन देखें।"
  );
});

test("4. Logistics announcement generation with schedule parsing", () => {
  const logisticsNotif = {
    id: "notif_logistics_404",
    type: "logistics",
    title: "Pickup Scheduled",
    message: "Pickup has been scheduled for tomorrow at 10 AM by FastAgri Logistics.",
  };

  const enText = generateAnnouncementText(logisticsNotif, "en");
  assert.ok(
    enText.includes("pickup has been scheduled") && enText.includes("tomorrow at 10 AM"),
    "Logistics announcement must parse schedule time"
  );

  const defaultLogistics = {
    id: "notif_logistics_405",
    type: "logistics",
    title: "Pickup Scheduled",
    message: "Logistics partner assigned.",
  };
  const enDefault = generateAnnouncementText(defaultLogistics, "en");
  assert.ok(enDefault.includes("pickup has been scheduled"), "Default logistics announcement must be professional");
});

test("5. Delivery announcement generation", () => {
  const deliveryNotif = {
    id: "notif_delivery_505",
    type: "delivery",
    title: "Order In Transit",
    message: "Order #ORD-7721 is on the way to the buyer destination hub.",
  };

  const enText = generateAnnouncementText(deliveryNotif, "en");
  assert.strictEqual(
    enText,
    "Your order is now in transit. You can track the delivery from your Orders section."
  );

  const hiText = generateAnnouncementText(deliveryNotif, "hi");
  assert.strictEqual(
    hiText,
    "आपका ऑर्डर अब ट्रांजिट में है। आप ऑर्डर्स सेक्शन से डिलीवरी ट्रैक कर सकते हैं।"
  );
});

test("6. Complaint / Support announcement generation", () => {
  const complaintNotif = {
    id: "notif_comp_606",
    type: "complaint",
    title: "Complaint #CMP-1029 Updated",
    message: "Support team has replied: Inspection verified.",
  };

  const enText = generateAnnouncementText(complaintNotif, "en");
  assert.strictEqual(
    enText,
    "Your support request has been updated. Please check your complaint section."
  );

  const hiText = generateAnnouncementText(complaintNotif, "hi");
  assert.strictEqual(
    hiText,
    "आपके सहायता अनुरोध का स्टेटस अपडेट किया गया है। कृपया शिकायत सेक्शन देखें।"
  );
});

test("7. Voice ON/OFF setting toggle", () => {
  const mockStorage = {};
  global.localStorage = {
    getItem: (key) => mockStorage[key] ?? null,
    setItem: (key, val) => {
      mockStorage[key] = String(val);
    },
  };

  // Default is enabled
  assert.strictEqual(isVoiceNotificationEnabled(), true);

  // Turn OFF
  setVoiceNotificationEnabled(false);
  assert.strictEqual(isVoiceNotificationEnabled(), false);

  // Turn ON
  setVoiceNotificationEnabled(true);
  assert.strictEqual(isVoiceNotificationEnabled(), true);
});

test("8. Integration check: FarmerNotificationsDropdown has voice toggle button and hooks", () => {
  const dropdownCode = fs.readFileSync(
    path.join(rootDir, "src", "components", "FarmerNotificationsDropdown.jsx"),
    "utf-8"
  );

  assert.ok(
    dropdownCode.includes('id="btn-toggle-voice-notifications"'),
    "Must have voice toggle button"
  );
  assert.ok(
    dropdownCode.includes("notificationVoiceAnnouncer"),
    "Must import and use notificationVoiceAnnouncer"
  );
  assert.ok(
    dropdownCode.includes("announceRealtimeNotification") || dropdownCode.includes("enqueueNewNotifications"),
    "Must announce incoming notifications"
  );
  assert.ok(
    dropdownCode.includes("isVoiceNotificationEnabled"),
    "Must check voice notification preference"
  );
});

test("9. Duplicate prevention and queue persistence logic verification", () => {
  const announcerCode = fs.readFileSync(
    path.join(rootDir, "src", "utils", "notificationVoiceAnnouncer.js"),
    "utf-8"
  );

  assert.ok(
    announcerCode.includes("seedInitialNotifications") || announcerCode.includes("markInitialBatchAsSeen"),
    "Must seed initial existing notifications on load to prevent spamming on refresh/navigation"
  );
  assert.ok(
    announcerCode.includes("kr_announced_notifs_"),
    "Must persist announced notification IDs per user in storage"
  );
  assert.ok(
    announcerCode.includes("announcedIds"),
    "Must track announced notification IDs in memory Set"
  );
});


test("10. Voice AI speaking collision prevention", () => {
  const announcerCode = fs.readFileSync(
    path.join(rootDir, "src", "utils", "notificationVoiceAnnouncer.js"),
    "utf-8"
  );

  assert.ok(
    announcerCode.includes("window.speechSynthesis.speaking"),
    "Must check if speech synthesis is currently active before speaking"
  );
  assert.ok(
    announcerCode.includes("processNext"),
    "Must sequentially process queue items one by one"
  );
});
