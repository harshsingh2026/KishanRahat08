import test from "node:test";
import assert from "node:assert/strict";
import { VoiceAgentSession } from "../src/utils/voiceAgentEngine.js";

test("Agent Navigation Gating Test Suite", async (t) => {
  await t.test("1. _shouldNavigate correctly identifies same-page vs different-page targets", () => {
    const session = new VoiceAgentSession("en");

    session.setContext({ currentRoute: "/farmer/dashboard" });
    assert.equal(session._shouldNavigate("/farmer/dashboard"), false);
    assert.equal(session._shouldNavigate("/farmer/dashboard#orders"), false);
    assert.equal(session._shouldNavigate("/farmer/dashboard?tab=1"), false);
    assert.equal(session._shouldNavigate("/logistics/dashboard"), true);
    assert.equal(session._shouldNavigate("/buyer/dashboard"), true);
    assert.equal(session._shouldNavigate("/farmer/crops"), true);

    session.setContext({ currentRoute: "/logistics/dashboard" });
    assert.equal(session._shouldNavigate("/logistics/dashboard"), false);
    assert.equal(session._shouldNavigate("/logistics/dashboard#fleet"), false);
    assert.equal(session._shouldNavigate("/farmer/dashboard"), true);

    session.setContext({ currentRoute: "/farmer/crops" });
    assert.equal(session._shouldNavigate("/farmer/crops"), false);
    assert.equal(session._shouldNavigate("/farmer/crops/"), false);
  });

  await t.test("2. buildUiAction suppresses navigate when already on the target section/page", () => {
    const session = new VoiceAgentSession("en");

    // Case A: User on /farmer/dashboard views orders
    session.setContext({ currentRoute: "/farmer/dashboard", currentSection: "farmer" });
    const actionA = session.buildUiAction("VIEW_ORDERS", "/farmer/dashboard#orders");
    assert.equal(actionA.scrollSection, "farmer-orders-section");
    assert.equal(actionA.navigate, undefined, "Must NOT navigate when already on /farmer/dashboard");

    // Case B: User on /logistics/dashboard books a vehicle
    session.setContext({ currentRoute: "/logistics/dashboard", currentSection: "logistics" });
    const actionB = session.buildUiAction("BOOK_VEHICLE", "/logistics/dashboard");
    assert.equal(actionB.action, "book");
    assert.equal(actionB.navigate, undefined, "Must NOT navigate when already on /logistics/dashboard");

    // Case C: User on /farmer/crops views/creates produce
    session.setContext({ currentRoute: "/farmer/crops", currentSection: "farmer" });
    const actionC = session.buildUiAction("VIEW_MY_PRODUCE", "/farmer/crops");
    assert.equal(actionC.scrollSection, "farmer-produce-section");
    assert.equal(actionC.navigate, undefined, "Must NOT navigate when already on /farmer/crops");

    // Case D: User on /farmer/dashboard asks to open Logistics (explicit navigation)
    session.setContext({ currentRoute: "/farmer/dashboard", currentSection: "farmer" });
    const actionD = session.buildUiAction("BOOK_VEHICLE", "/logistics/dashboard");
    assert.equal(actionD.navigate, "/logistics/dashboard", "SHOULD navigate when targeting another dashboard");
  });

  await t.test("3. In-section action execution in executeSingleTurn gates navigate", async () => {
    const session = new VoiceAgentSession("en");

    // User is on /farmer/dashboard and says "show my orders"
    session.setContext({
      currentRoute: "/farmer/dashboard",
      currentSection: "farmer",
      sectionActions: {
        orders: {
          onFilter: () => {},
        },
      },
    });

    const singleTurnRes = await session.executeSingleTurn(
      { intent: "VIEW_ORDERS", entities: { filter: "pending" } },
      "show pending orders"
    );

    assert.ok(singleTurnRes);
    assert.equal(singleTurnRes.uiAction?.scrollSection, "farmer-orders-section");
    assert.equal(singleTurnRes.uiAction?.navigate, undefined, "Must not set navigate when already on dashboard");

    // User is on /logistics/dashboard and books vehicle
    let booked = false;
    session.setContext({
      currentRoute: "/logistics/dashboard",
      currentSection: "logistics",
      sectionActions: {
        logistics: {
          onBook: () => { booked = true; },
        },
      },
    });

    const bookTurnRes = await session.executeSingleTurn(
      { intent: "BOOK_VEHICLE", entities: {} },
      "book a truck"
    );

    assert.ok(bookTurnRes);
    assert.equal(bookTurnRes.uiAction?.navigate, undefined, "Must not navigate when already on logistics");
    assert.equal(booked, true, "Active section onBook handler was called");
  });

  await t.test("4. Multi-action sequence gates navigation if target is already open", async () => {
    const session = new VoiceAgentSession("hi");

    let filtered = false;
    session.setContext({
      currentRoute: "/logistics/dashboard",
      currentSection: "logistics",
      sectionActions: {
        logistics: {
          onFilter: () => { filtered = true; },
        },
      },
    });

    // Say "उपलब्ध गाड़ियां दिखाओ" while on /logistics/dashboard
    const res = await session.processActionSequence(["उपलब्ध गाड़ियां दिखाओ"], "hi");
    assert.ok(res);
    assert.equal(res.uiAction?.navigate, undefined, "Must not navigate to /logistics/dashboard when already there");
  });
});
