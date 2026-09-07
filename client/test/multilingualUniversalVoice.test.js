import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { detectLanguage, getSpeechLocale } from "../src/utils/languageDetector.js";
import {
  parseUniversalIntent,
  splitMultiActionCommands,
  UNIVERSAL_ACTIONS,
  SECTION_ROUTES,
  ROUTE_SECTION_MAP,
} from "../src/utils/universalIntentParser.js";
import { formatUniversalResponse } from "../src/utils/multilingualResponses.js";
import { VoiceAgentEngine } from "../src/utils/voiceAgentEngine.js";

describe("Multilingual Voice Agent System", () => {
  describe("1. Language Detection & Speech Locales", () => {
    it("detects English correctly", () => {
      const res = detectLanguage("Open logistics and show available trucks");
      assert.equal(res.lang, "en");
      assert.equal(getSpeechLocale("en"), "en-IN");
    });

    it("detects Hindi (Devanagari script)", () => {
      const res = detectLanguage("लॉजिस्टिक्स खोलो और गाड़ियां दिखाओ");
      assert.equal(res.lang, "hi");
      assert.equal(getSpeechLocale("hi"), "hi-IN");
    });

    it("detects Hinglish (Latin script with Hindi markers)", () => {
      const res1 = detectLanguage("logistics kholo aur available trucks dikhao");
      assert.equal(res1.lang, "hi");
      assert.equal(res1.isHinglish, true);

      const res2 = detectLanguage("isko book karo");
      assert.equal(res2.lang, "hi");
      assert.equal(res2.isHinglish, true);
    });

    it("detects Odia script", () => {
      const res = detectLanguage("ଲଜିଷ୍ଟିକ୍ସ ଖୋଲନ୍ତୁ");
      assert.equal(res.lang, "or");
      assert.equal(getSpeechLocale("or"), "or-IN");
    });

    it("detects Bengali script", () => {
      const res = detectLanguage("লজিস্টিক খুলুন");
      assert.equal(res.lang, "bn");
      assert.equal(getSpeechLocale("bn"), "bn-IN");
    });

    it("detects Marathi (Devanagari with Marathi markers)", () => {
      const res = detectLanguage("लॉजिस्टिक्स उघडा आणि ट्रक दाखवा");
      assert.equal(res.lang, "mr");
      assert.equal(getSpeechLocale("mr"), "mr-IN");
    });

    it("detects Tamil script", () => {
      const res = detectLanguage("லாஜிஸ்டிக்ஸ் திறக்கவும்");
      assert.equal(res.lang, "ta");
      assert.equal(getSpeechLocale("ta"), "ta-IN");
    });

    it("detects Telugu script", () => {
      const res = detectLanguage("లాజిస్టిక్స్ తెరవండి");
      assert.equal(res.lang, "te");
      assert.equal(getSpeechLocale("te"), "te-IN");
    });

    it("detects Gujarati script", () => {
      const res = detectLanguage("લોજિસ્ટિક્સ ખોલો");
      assert.equal(res.lang, "gu");
      assert.equal(getSpeechLocale("gu"), "gu-IN");
    });

    it("detects Punjabi (Gurmukhi script)", () => {
      const res = detectLanguage("ਲੌਜਿਸਟਿਕਸ ਖੋਲ੍ਹੋ");
      assert.equal(res.lang, "pa");
      assert.equal(getSpeechLocale("pa"), "pa-IN");
    });

    it("detects Kannada script", () => {
      const res = detectLanguage("ಲಾಜಿಸ್ಟಿಕ್ಸ್ ತೆರೆಯಿರಿ");
      assert.equal(res.lang, "kn");
      assert.equal(getSpeechLocale("kn"), "kn-IN");
    });

    it("detects Malayalam script", () => {
      const res = detectLanguage("ലോജിസ്റ്റിക്സ് തുറക്കുക");
      assert.equal(res.lang, "ml");
      assert.equal(getSpeechLocale("ml"), "ml-IN");
    });
  });

  describe("2. Universal Intent Parsing Across Languages", () => {
    it("maps 'Open logistics' to NAVIGATE action with target logistics", () => {
      const parsed = parseUniversalIntent("Open logistics", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "logistics");
      assert.equal(parsed.route, SECTION_ROUTES.logistics);
    });

    it("maps Hindi 'लॉजिस्टिक्स खोलो' to the exact same action and target", () => {
      const parsed = parseUniversalIntent("लॉजिस्टिक्स खोलो", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "logistics");
      assert.equal(parsed.route, SECTION_ROUTES.logistics);
    });

    it("maps Hinglish 'logistics kholo' to the exact same action and target", () => {
      const parsed = parseUniversalIntent("logistics kholo", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "logistics");
      assert.equal(parsed.route, SECTION_ROUTES.logistics);
    });

    it("maps Odia 'ଲଜିଷ୍ଟିକ୍ସ ଖୋଲନ୍ତୁ' to the exact same action and target", () => {
      const parsed = parseUniversalIntent("ଲଜିଷ୍ଟିକ୍ସ ଖୋଲନ୍ତୁ", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "logistics");
      assert.equal(parsed.route, SECTION_ROUTES.logistics);
    });

    it("maps Bengali 'মার্কেটপ্লেস খুলুন' to marketplace navigation", () => {
      const parsed = parseUniversalIntent("মার্কেটপ্লেস খুলুন", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "marketplace");
      assert.equal(parsed.route, SECTION_ROUTES.marketplace);
    });

    it("maps Marathi 'माझे ऑर्डर्स उघडा' to orders navigation", () => {
      const parsed = parseUniversalIntent("माझे ऑर्डर्स उघडा", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "orders");
      assert.equal(parsed.route, SECTION_ROUTES.orders);
    });

    it("maps Tamil 'சுயவிவரத்தைத் திறக்கவும்' to profile navigation", () => {
      const parsed = parseUniversalIntent("சுயவிவரத்தைத் திறக்கவும்", { currentRoute: "/" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.NAVIGATE);
      assert.equal(parsed.target, "profile");
      assert.equal(parsed.route, SECTION_ROUTES.profile);
    });
  });

  describe("3. In-Section Actions & Filtering", () => {
    it("parses vehicle/truck filtering in logistics", () => {
      const parsed = parseUniversalIntent("available trucks dikhao", { currentSection: "logistics" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.SHOW);
      assert.equal(parsed.params.filter, "available");
      assert.equal(parsed.params.type, "truck");
    });

    it("parses Hindi 'उपलब्ध गाड़ियां दिखाओ' in logistics", () => {
      const parsed = parseUniversalIntent("उपलब्ध गाड़ियां दिखाओ", { currentSection: "logistics" });
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.SHOW);
      assert.equal(parsed.params.filter, "available");
    });

    it("parses sorting by price/cheapest in marketplace", () => {
      const parsed1 = parseUniversalIntent("sabse saste fasal dikhao", { currentSection: "marketplace" });
      assert.equal(parsed1.action, UNIVERSAL_ACTIONS.SORT);
      assert.equal(parsed1.params.sort, "cheapest");

      const parsed2 = parseUniversalIntent("show cheapest produce", { currentSection: "marketplace" });
      assert.equal(parsed2.action, UNIVERSAL_ACTIONS.SORT);
      assert.equal(parsed2.params.sort, "cheapest");
    });
  });

  describe("4. Context Awareness & Pointer Resolution ('isko / this')", () => {
    it("resolves 'isko book karo' to the currently selected vehicle", () => {
      const context = {
        currentSection: "logistics",
        currentSelection: { type: "vehicle", id: "veh-42", title: "Tata 407 (5 Ton)" },
      };
      const parsed = parseUniversalIntent("isko book karo", context);
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.BOOK);
      assert.equal(parsed.isContextual, true);
      assert.equal(parsed.params.item.id, "veh-42");
      assert.equal(parsed.params.item.title, "Tata 407 (5 Ton)");
    });

    it("resolves English 'book this' to active selection", () => {
      const context = {
        currentSection: "marketplace",
        currentSelection: { type: "produce", id: "prod-99", title: "Wheat Grade A" },
      };
      const parsed = parseUniversalIntent("book this", context);
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.BOOK);
      assert.equal(parsed.isContextual, true);
      assert.equal(parsed.params.item.id, "prod-99");
    });

    it("selects specific item: 'Tata 407 select karo'", () => {
      const context = { currentSection: "logistics" };
      const parsed = parseUniversalIntent("Tata 407 select karo", context);
      assert.equal(parsed.action, UNIVERSAL_ACTIONS.SELECT);
      assert.equal(parsed.params.query, "Tata 407");
    });
  });

  describe("5. Multi-Action Command Splitting & Chained Execution", () => {
    it("splits 'Logistics kholo aur available trucks dikhao' into 2 sequential commands", () => {
      const parts = splitMultiActionCommands("Logistics kholo aur available trucks dikhao");
      assert.equal(parts.length, 2);
      assert.equal(parts[0], "Logistics kholo");
      assert.equal(parts[1], "available trucks dikhao");
    });

    it("splits English 'Open logistics and show available vehicles'", () => {
      const parts = splitMultiActionCommands("Open logistics and show available vehicles");
      assert.equal(parts.length, 2);
      assert.equal(parts[0], "Open logistics");
      assert.equal(parts[1], "show available vehicles");
    });

    it("processes sequence via VoiceAgentEngine with registered section actions", async () => {
      const engine = new VoiceAgentEngine();
      let navigatedTo = null;
      let filterCalledWith = null;

      engine.setContext({
        currentRoute: "/",
        currentSection: "home",
        currentSelection: null,
        navigate: (path) => {
          navigatedTo = path;
        },
        sectionActions: {
          logistics: {
            onFilter: (crit) => {
              filterCalledWith = crit;
            },
            onOpen: () => {},
          },
        },
      });

      const res = await engine.processActionSequence([
        {
          action: UNIVERSAL_ACTIONS.NAVIGATE,
          target: "logistics",
          route: "/farmer/logistics",
          params: {},
        },
        {
          action: UNIVERSAL_ACTIONS.SHOW,
          target: "logistics",
          params: { filter: "available", type: "truck" },
        },
      ], "hi");

      assert.equal(navigatedTo, "/farmer/logistics");
      assert.ok(filterCalledWith);
      assert.equal(filterCalledWith.type, "truck");
      assert.ok(res.message);
      assert.equal(res.action, UNIVERSAL_ACTIONS.SHOW);
    });
  });

  describe("6. Multilingual Concise Responses (No 'What do you want to do?' loop)", () => {
    it("generates concise navigation response in Hindi", () => {
      const msg = formatUniversalResponse(
        { action: UNIVERSAL_ACTIONS.NAVIGATE, target: "logistics" },
        "hi"
      );
      assert.ok(msg.includes("लॉजिस्टिक्स") || msg.includes("खोल"));
      assert.equal(msg.includes("What do you want to do?"), false);
    });

    it("generates concise selection response in Odia", () => {
      const msg = formatUniversalResponse(
        { action: UNIVERSAL_ACTIONS.SELECT, params: { item: { title: "ଟ୍ରକ" } } },
        "or"
      );
      assert.ok(msg.includes("ଚୟନ"));
      assert.equal(msg.includes("What do you want to do?"), false);
    });

    it("generates concise booking response in English", () => {
      const msg = formatUniversalResponse(
        { action: UNIVERSAL_ACTIONS.BOOK, params: { item: { title: "Tata 407" } } },
        "en"
      );
      assert.ok(msg.includes("Booking") || msg.includes("booked"));
      assert.equal(msg.includes("What do you want to do?"), false);
    });

    it("returns specific clarification without asking generic questions", () => {
      const msg = formatUniversalResponse(
        { action: UNIVERSAL_ACTIONS.CLARIFY, missing: "item_to_book" },
        "hi"
      );
      assert.ok(msg.includes("बुक") || msg.includes("चुनें"));
      assert.equal(msg.includes("What do you want to do?"), false);
    });
  });
});
