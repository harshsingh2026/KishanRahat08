import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

test("1. Verify FarmerNotificationsDropdown component structure and elements", () => {
  const code = fs.readFileSync(
    path.join(rootDir, "src", "components", "FarmerNotificationsDropdown.jsx"),
    "utf-8"
  );

  // Trigger button & badge
  assert.ok(code.includes('id="btn-farmer-notifications"'), "Must have notification button");
  assert.ok(code.includes("kr-farmer-notif-badge"), "Must have unread count badge");
  assert.ok(code.includes("🔔"), "Must have bell icon");

  // Dropdown panel
  assert.ok(code.includes('id="farmer-notifications-dropdown"'), "Must have dropdown panel");
  assert.ok(code.includes('id="btn-mark-all-notifications-read"'), "Must have Mark all as read button");
  assert.ok(code.includes('id="btn-notif-filter-all"'), "Must have All filter tab");
  assert.ok(code.includes('id="btn-notif-filter-unread"'), "Must have Unread filter tab");
  assert.ok(code.includes('id="btn-view-all-notifications"'), "Must have View All button");

  // Full modal
  assert.ok(code.includes("kr-notif-full-modal"), "Must support full history modal");
  assert.ok(code.includes('id="btn-close-notif-modal"'), "Must have close button for full modal");

  // Actions
  assert.ok(code.includes("handleMarkAsRead"), "Must handle individual mark as read");
  assert.ok(code.includes("handleMarkAllRead"), "Must handle mark all as read");
  assert.ok(code.includes("onSelectFeature"), "Must support direct feature navigation");
  assert.ok(code.includes("e.key === \"Escape\""), "Must close on Escape key");
});

test("2. Verify Notification component is ONLY inside FarmerDashboard", () => {
  const farmerDash = fs.readFileSync(path.join(rootDir, "src", "pages", "FarmerDashboard.jsx"), "utf-8");
  const buyerDash = fs.readFileSync(path.join(rootDir, "src", "pages", "BuyerDashboard.jsx"), "utf-8");
  const retailerDash = fs.readFileSync(path.join(rootDir, "src", "pages", "RetailerDashboard.jsx"), "utf-8");
  const logisticsDash = fs.readFileSync(path.join(rootDir, "src", "pages", "LogisticsDashboard.jsx"), "utf-8");
  const homePage = fs.readFileSync(path.join(rootDir, "src", "pages", "Home.jsx"), "utf-8");
  const loginPage = fs.readFileSync(path.join(rootDir, "src", "pages", "LoginPage.jsx"), "utf-8");

  // Must be rendered in FarmerDashboard
  assert.ok(
    farmerDash.includes("<FarmerNotificationsDropdown"),
    "FarmerDashboard must mount <FarmerNotificationsDropdown />"
  );

  // Must NOT be rendered in other dashboards or public pages
  assert.ok(!buyerDash.includes("FarmerNotificationsDropdown"), "BuyerDashboard must not have FarmerNotificationsDropdown");
  assert.ok(!retailerDash.includes("FarmerNotificationsDropdown"), "RetailerDashboard must not have FarmerNotificationsDropdown");
  assert.ok(!logisticsDash.includes("FarmerNotificationsDropdown"), "LogisticsDashboard must not have FarmerNotificationsDropdown");
  assert.ok(!homePage.includes("FarmerNotificationsDropdown"), "Home must not have FarmerNotificationsDropdown");
  assert.ok(!loginPage.includes("FarmerNotificationsDropdown"), "LoginPage must not have FarmerNotificationsDropdown");
});

test("3. Verify Responsive CSS for Farmer Notifications in index.css", () => {
  const css = fs.readFileSync(path.join(rootDir, "src", "index.css"), "utf-8");

  assert.ok(css.includes(".kr-farmer-notif-btn"), "Must have .kr-farmer-notif-btn");
  assert.ok(css.includes(".kr-farmer-notif-badge"), "Must have .kr-farmer-notif-badge");
  assert.ok(css.includes(".kr-farmer-notif-dropdown"), "Must have .kr-farmer-notif-dropdown");
  assert.ok(css.includes(".kr-notif-item"), "Must have .kr-notif-item");
  assert.ok(css.includes(".kr-notif-dot"), "Must have .kr-notif-dot indicator");
  assert.ok(css.includes("@media (max-width: 768px)"), "Must have mobile responsive media queries");
});
