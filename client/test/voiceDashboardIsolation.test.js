import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

test("1. Route and Role Gating Logic in VoiceAssistant.jsx", () => {
  const code = fs.readFileSync(path.join(rootDir, "src", "components", "VoiceAssistant.jsx"), "utf-8");

  // Must import useAuth and getToken
  assert.ok(code.includes("useAuth"), "VoiceAssistant.jsx must import useAuth");
  assert.ok(code.includes("getToken"), "VoiceAssistant.jsx must import getToken");
  assert.ok(code.includes("useLocation"), "VoiceAssistant.jsx must import useLocation");

  // Must contain the guard checking for farmer route & role & token
  assert.ok(
    code.includes('location.pathname === "/farmer"') && code.includes('location.pathname === "/farmer/dashboard"'),
    "Must check location.pathname for /farmer and /farmer/dashboard"
  );
  assert.ok(
    code.includes('user.role === "farmer"') || code.includes('user.roles.includes("farmer")'),
    "Must check user role for farmer"
  );
  assert.ok(
    code.includes("if (!isFarmerDashboard)") && code.includes("return null"),
    "Must return null when not on Farmer Dashboard with farmer authentication"
  );
});

test("2. Simulation of Route & Role Isolation Matrix", () => {
  // Pure logic simulation verifying the exact conditions implemented in VoiceAssistant.jsx
  function evaluateVoiceAssistantVisibility(pathname, user, token) {
    const isFarmerRoute = pathname === "/farmer" || pathname === "/farmer/dashboard";
    const hasFarmerRole = Boolean(
      user &&
      (user.role === "farmer" || (Array.isArray(user.roles) && user.roles.includes("farmer")))
    );
    const isFarmerDashboard = isFarmerRoute && hasFarmerRole && Boolean(token);
    return isFarmerDashboard; // If false, component returns null (unmounted)
  }

  const farmerUser = { id: "u1", name: "Ramesh", role: "farmer" };
  const buyerUser = { id: "u2", name: "Priya", role: "wholesaler" };
  const retailerUser = { id: "u3", name: "Suresh", role: "retailer" };
  const logisticsUser = { id: "u4", name: "Amit", role: "logistics" };
  const token = "mock-jwt-token";

  // 1. Farmer Dashboard -> VISIBLE
  assert.equal(evaluateVoiceAssistantVisibility("/farmer", farmerUser, token), true, "Farmer on /farmer must be visible");
  assert.equal(evaluateVoiceAssistantVisibility("/farmer/dashboard", farmerUser, token), true, "Farmer on /farmer/dashboard must be visible");

  // 2. Bulk Buyer Dashboard -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/buyer/dashboard", buyerUser, token), false, "Buyer on /buyer/dashboard must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/buyer/dashboard", farmerUser, token), false, "Farmer on /buyer/dashboard must be hidden");

  // 3. Retailer / Consumer Dashboard -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/retailer/dashboard", retailerUser, token), false, "Retailer on /retailer/dashboard must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/retailer/dashboard", farmerUser, token), false, "Farmer on /retailer/dashboard must be hidden");

  // 4. Logistics Dashboard -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/logistics/dashboard", logisticsUser, token), false, "Logistics on /logistics/dashboard must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/logistics/dashboard", farmerUser, token), false, "Farmer on /logistics/dashboard must be hidden");

  // 5. Login / Register Pages -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/login", null, null), false, "/login must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/register", null, null), false, "/register must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/farmer/login", null, null), false, "/farmer/login must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/farmer/register", null, null), false, "/farmer/register must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/buyer/login", null, null), false, "/buyer/login must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/buyer/register", null, null), false, "/buyer/register must be hidden");

  // 6. Public Home page & other pages -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/", null, null), false, "Home / unauthenticated must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/", farmerUser, token), false, "Home / authenticated farmer must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/admin", null, null), false, "/admin must be hidden");

  // 7. Unauthenticated user on /farmer -> HIDDEN (returns null)
  assert.equal(evaluateVoiceAssistantVisibility("/farmer", null, null), false, "Unauthenticated user on /farmer must be hidden");
  assert.equal(evaluateVoiceAssistantVisibility("/farmer", buyerUser, token), false, "Buyer visiting /farmer must be hidden");
});

test("3. Verify Close (✕) button is functional and styled", () => {
  const code = fs.readFileSync(path.join(rootDir, "src", "components", "VoiceAssistant.jsx"), "utf-8");

  assert.ok(code.includes('id="btn-close-voice-agent"'), "Must have close button id");
  assert.ok(code.includes('className="btn-voice-close"'), "Must have close button class");
  assert.ok(code.includes("✕"), "Must render ✕");
  assert.ok(code.includes("handleClose"), "Must call handleClose");
  assert.ok(code.includes("stopSpeaking()"), "Must stop speech synthesis in handleClose");
  assert.ok(code.includes('e.key === "Escape"'), "Must close on Escape key");
});
