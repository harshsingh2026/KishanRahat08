/**
 * End-to-end Action Execution Tests for KisanRahat Voice Agent.
 *
 * Tests the complete flow:
 * Voice Command -> Intent -> Action -> Server/API -> Database -> UI
 *
 * Specifically verifies the 5 user-requested flows:
 *  1. Open Logistics -> Book a vehicle
 *  2. Open Marketplace -> Search crops
 *  3. Open Orders -> Show pending orders
 *  4. Open Crop Listing -> Add a crop
 *  5. Open Profile -> Update profile
 *
 * Plus multilingual and cross-section executions.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";
import { setToken, clearToken } from "../src/api/auth.js";

// Setup mock server responding with real API contracts
const realDb = {
  user: {
    _id: "user-123",
    id: "user-123",
    name: "Ramesh Patel",
    role: "farmer",
    mobile: "9876543210",
    location: "Nashik, Maharashtra",
  },
  orders: [
    { id: "ORD-101", _id: "ORD-101", crop: "Tomato", status: "placed", price: 15000, farmerId: "user-123" },
    { id: "ORD-102", _id: "ORD-102", crop: "Onion", status: "assigned", price: 24000, farmerId: "user-123" },
    { id: "ORD-103", _id: "ORD-103", crop: "Wheat", status: "inTransit", price: 32000, farmerId: "user-123" },
    { id: "ORD-104", _id: "ORD-104", crop: "Potato", status: "delivered", price: 18000, farmerId: "user-123" },
    { id: "ORD-105", _id: "ORD-105", crop: "Soybean", status: "completed", price: 28000, farmerId: "user-123" },
  ],
  listings: [
    { _id: "list-1", cropName: "Tomato", variety: "Roma", quantity: 500, pricePerKg: 30 },
    { _id: "list-2", cropName: "Wheat", variety: "Sharbati", quantity: 1200, pricePerKg: 28 },
  ],
  trucks: [
    {
      _id: "truck-99",
      id: "truck-99",
      vehicleType: "Tata 407",
      vehicleNumber: "MH-15-AB-1234",
      capacityKg: 2500,
      remainingCapacityKg: 2500,
      status: "OPEN",
    },
  ],
  requests: [
    {
      _id: "req-88",
      id: "req-88",
      materialType: "Fertilizer",
      weightKg: 500,
      status: "OPEN",
    },
  ],
  produce: [],
};

const originalFetch = globalThis.fetch;
const originalLocalStorage = globalThis.localStorage;

before(() => {
  const store = {};
  globalThis.localStorage = {
    getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { Object.keys(store).forEach(k => delete store[k]); },
  };

  setToken("test-farmer-token");

  globalThis.fetch = async (url, opts = {}) => {
    const urlStr = String(url);
    const method = (opts.method || "GET").toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : {};

    // 1. /agent/dispatch or /api/agent/dispatch or /api/ai/agent dispatcher
    if (urlStr.includes("/agent/dispatch") || urlStr.includes("/api/ai/agent")) {
      const text = (body.text || "").toLowerCase();
      if ((text.includes("book") || text.includes("बुक") || text.includes("आरक्षित")) && (text.includes("vehicle") || text.includes("gadi") || text.includes("गाड़ी") || text.includes("गाड़ी") || text.includes("truck"))) {
        return new Response(JSON.stringify({
          success: true,
          recognized: true,
          intent: "BOOK_VEHICLE",
          route: "/logistics/dashboard",
          payload: { vehicleType: text.includes("407") ? "Tata 407" : "truck" },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (text.includes("search") || text.includes("खोज") || text.includes("ढूंढ")) {
        return new Response(JSON.stringify({
          success: true,
          recognized: true,
          intent: "SEARCH_CROPS",
          route: "/buyer/dashboard",
          payload: { cropName: text.includes("tomato") || text.includes("टमाटर") ? "Tomato" : "" },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (text.includes("pending") || text.includes("लंबित") || text.includes("ऑर्डर")) {
        return new Response(JSON.stringify({
          success: true,
          recognized: true,
          intent: "VIEW_ORDERS",
          route: "/farmer/dashboard#orders",
          payload: { filter: "pending" },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (text.includes("profile") || text.includes("प्रोफाइल")) {
        return new Response(JSON.stringify({
          success: true,
          recognized: true,
          intent: "UPDATE_PROFILE",
          route: "/farmer/dashboard#profile",
          payload: { location: "Pune, Maharashtra" },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({
        success: false,
        recognized: false,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // 2. /api/backhaul/trucks & assign
    if (urlStr.includes("/api/backhaul/trucks")) {
      return new Response(JSON.stringify({ success: true, trucks: realDb.trucks }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (urlStr.includes("/api/backhaul/my-requests")) {
      return new Response(JSON.stringify({ success: true, requests: realDb.requests }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (urlStr.includes("/api/backhaul/assign")) {
      return new Response(JSON.stringify({
        success: true,
        message: "Match successfully accepted and backhaul assignment saved in MongoDB!",
        assignment: { id: "asgn-1", status: "ACCEPTED", truckNumber: realDb.trucks[0].vehicleNumber },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // 3. /api/listings/search
    if (urlStr.includes("/api/listings/search")) {
      return new Response(JSON.stringify({
        success: true,
        count: realDb.listings.length,
        listings: realDb.listings,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // 4. /api/orders/farmer
    if (urlStr.includes("/api/orders/farmer")) {
      return new Response(JSON.stringify({
        orders: realDb.orders,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // 5. /api/farmer/produce
    if (urlStr.includes("/api/farmer/produce")) {
      if (method === "POST") {
        realDb.produce.push(body);
        return new Response(JSON.stringify({ ok: true, produce: body }), { status: 201, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true, produce: realDb.produce }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // 6. /api/auth/profile
    if (urlStr.includes("/api/auth/profile")) {
      if (method === "PATCH") {
        Object.assign(realDb.user, body);
        return new Response(JSON.stringify({ ok: true, success: true, user: realDb.user, message: "Profile updated successfully." }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true, user: realDb.user }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // Fallback
    return new Response(JSON.stringify({ ok: true, success: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
});

after(() => {
  clearToken();
  globalThis.fetch = originalFetch;
  globalThis.localStorage = originalLocalStorage;
});

test("Flow 1: Open Logistics -> Book a vehicle", async () => {
  const session = new VoiceAgentSession("en");
  
  // Step 1: User navigates to logistics
  const navStep = await session.processInput("Open Logistics", "en");
  assert.ok(navStep.uiAction?.navigate?.includes("logistics"));

  // Step 2: User inside logistics section asks to book a vehicle
  let onBookCalled = false;
  session.setContext({
    currentSection: "logistics",
    currentRoute: "/logistics/dashboard",
    sectionActions: {
      logistics: {
        onBook: async () => {
          onBookCalled = true;
          return { ok: true, booked: true };
        },
      },
    },
  });

  const actionStep = await session.processInput("Book a vehicle", "en");
  assert.ok(actionStep.actionResult?.ok, "Book vehicle API must succeed");
  assert.ok(onBookCalled, "Registered section onBook handler must be invoked");
  assert.ok(actionStep.prompt.toLowerCase().includes("vehicle") || actionStep.prompt.toLowerCase().includes("booked"));
});

test("Flow 1 (Multilingual): 'लॉजिस्टिक्स खोलो' -> 'गाड़ी बुक करो'", async () => {
  const session = new VoiceAgentSession("hi");
  
  const navStep = await session.processInput("लॉजिस्टिक्स खोलो", "hi");
  assert.ok(navStep.uiAction?.navigate?.includes("logistics"));

  let onBookCalled = false;
  session.setContext({
    currentSection: "logistics",
    currentRoute: "/logistics/dashboard",
    sectionActions: {
      logistics: {
        onBook: async () => {
          onBookCalled = true;
          return { ok: true, booked: true };
        },
      },
    },
  });

  const actionStep = await session.processInput("गाड़ी बुक करो", "hi");
  assert.ok(actionStep.actionResult?.ok, "Book vehicle API must succeed in Hindi");
  assert.ok(onBookCalled, "Section handler invoked in Hindi");
});

test("Flow 2: Open Marketplace -> Search crops", async () => {
  const session = new VoiceAgentSession("en");
  
  const navStep = await session.processInput("Open Marketplace", "en");
  assert.ok(navStep.uiAction?.navigate?.includes("buyer") || navStep.uiAction?.navigate?.includes("marketplace"));

  let onSearchCalled = false;
  session.setContext({
    currentSection: "marketplace",
    currentRoute: "/buyer/dashboard",
    sectionActions: {
      marketplace: {
        onSearch: (q) => {
          onSearchCalled = true;
          assert.equal(typeof q, "object");
        },
      },
    },
  });

  const actionStep = await session.processInput("Search crops", "en");
  assert.ok(actionStep.actionResult?.ok, "Search crops API must succeed");
  assert.equal(actionStep.actionResult.count, 2);
  assert.ok(onSearchCalled, "Marketplace onSearch handler invoked");
});

test("Flow 2 (Multilingual): 'मार्केटप्लेस खोलो' -> 'टमाटर खोजो'", async () => {
  const session = new VoiceAgentSession("hi");
  
  session.setContext({
    currentSection: "marketplace",
    currentRoute: "/buyer/dashboard",
  });

  const actionStep = await session.processInput("टमाटर खोजो", "hi");
  assert.ok(actionStep.actionResult?.ok);
  assert.equal(actionStep.actionResult.count, 2);
  assert.ok(actionStep.prompt.includes("टमाटर") || actionStep.prompt.includes("मार्केटप्लेस"));
});

test("Flow 3: Open Orders -> Show pending orders", async () => {
  const session = new VoiceAgentSession("en");
  
  const navStep = await session.processInput("Open Orders", "en");
  assert.ok(navStep.uiAction?.navigate?.includes("orders"));

  let filterCalled = false;
  session.setContext({
    currentSection: "orders",
    currentRoute: "/farmer/dashboard#orders",
    sectionActions: {
      orders: {
        onFilter: (params) => {
          filterCalled = true;
          assert.equal(params?.filter, "pending");
        },
      },
    },
  });

  const actionStep = await session.processInput("Show pending orders", "en");
  assert.ok(actionStep.actionResult?.ok);
  assert.equal(actionStep.actionResult.filter, "pending");
  // Out of 5 orders, 3 are pending (placed, assigned, inTransit)
  assert.equal(actionStep.actionResult.orders.length, 3);
  assert.ok(filterCalled, "Section onFilter invoked");
});

test("Flow 3 (Multilingual): 'लंबित ऑर्डर दिखाओ'", async () => {
  const session = new VoiceAgentSession("hi");
  
  const actionStep = await session.processInput("लंबित ऑर्डर दिखाओ", "hi");
  assert.ok(actionStep.actionResult?.ok);
  assert.equal(actionStep.actionResult.orders.length, 3);
  assert.ok(actionStep.prompt.includes("ऑर्डर"));
});

test("Flow 4: Open Crop Listing -> Add a crop", async () => {
  const session = new VoiceAgentSession("en");
  
  const navStep = await session.processInput("Open Crop Listing", "en");
  assert.ok(navStep.uiAction?.navigate?.includes("crops"));

  // Slot machine handles adding crop
  const addStep = await session.processInput("Add 500 kg tomato at 35 rupees", "en");
  assert.equal(session.state, "confirming");
  assert.equal(session.slots.quantity, 500);
  assert.equal(session.slots.expectedPrice, 35);

  const confirmStep = await session.processInput("yes", "en");
  assert.ok(confirmStep.isComplete);
  assert.ok(confirmStep.actionResult?.ok);
  assert.equal(realDb.produce.length, 1);
  assert.equal(realDb.produce[0].cropName, "tomato");
});

test("Flow 5: Open Profile -> Update profile", async () => {
  const session = new VoiceAgentSession("en");
  
  const navStep = await session.processInput("Open Profile", "en");
  assert.ok(navStep.uiAction?.navigate?.includes("profile"));

  let onUpdateCalled = false;
  session.setContext({
    currentSection: "profile",
    currentRoute: "/farmer/dashboard#profile",
    sectionActions: {
      profile: {
        onUpdate: async () => {
          onUpdateCalled = true;
          return { ok: true };
        },
      },
    },
  });

  const actionStep = await session.processInput("Update profile", "en");
  assert.ok(actionStep.actionResult?.ok);
  assert.equal(actionStep.actionResult.user.location, "Pune, Maharashtra");
  assert.ok(onUpdateCalled, "Profile onUpdate handler invoked");
});

test("Cross-section Action: Calling 'Book a vehicle' while on Home page navigates and books", async () => {
  const session = new VoiceAgentSession("en");
  session.setContext({
    currentSection: "home",
    currentRoute: "/",
  });

  const step = await session.processInput("Book a vehicle", "en");
  assert.ok(step.actionResult?.ok);
  assert.ok(step.uiAction?.navigate?.includes("logistics"));
});
