/**
 * Multi-turn Action-Driven Voice Agent Engine for KishanRahat.
 *
 * Universal farmer assistant: handles 14+ intent types, multilingual
 * slot-filling, follow-up context, confirmation steps, and real API execution.
 *
 * Architecture:
 *   User request → Server Dispatcher → Local Intent Parser → AI Chat (fallback)
 *   Each level returns recognized intent + payload → action executor → response.
 */

import { parseIntent, extractCrop, extractQuantity, extractPrice, extractDate, parseAffirmation, INTENTS } from "./intentParser.js";
import {
  executeCreateListing,
  executeViewProduce,
  executeViewOrders,
  executeCheckDeliveryStatus,
  executeViewProfile,
  executeAskHelp,
  executeCheckMandiPrice,
  executeAskAI,
  executeDeleteProduce,
  executeNearbyRequirements,
  executeMySentOffers,
  executeForwardContracts,
  executePayments,
  executeLogistics,
  executeSendOffer,
} from "./voiceActions.js";
import { dispatchAgent } from "../api/ai.js";

// ─── Localized prompts for missing slots across 4 languages ─────────────────
const SLOT_PROMPTS = {
  cropName: {
    en: "Which crop would you like to list or check?",
    hi: "आप किस फसल को जोड़ना या देखना चाहते हैं?",
    or: "ଆପଣ କେଉଁ ଫସଲ ଯୋଡ଼ିବାକୁ କିମ୍ବା ଦେଖିବାକୁ ଚାହାଁନ୍ତି?",
    mr: "तुम्हाला कोणते पीक जोडायचे किंवा पहायचे आहे?",
  },
  quantity: {
    en: "How much quantity do you have? For example, 50 kg or 2 quintals.",
    hi: "आपके पास कितनी मात्रा है? जैसे 50 किलो या 2 क्विंटल।",
    or: "ଆପଣଙ୍କ ପାଖରେ କେତେ ପରିମାଣ ଅଛି?",
    mr: "तुमच्याकडे किती प्रमाण आहे?",
  },
  unit: {
    en: "In what unit? Kilograms, quintals, tonnes, or pieces?",
    hi: "किस इकाई में? किलो, क्विंटल, टन या पीस?",
    or: "କେଉଁ ଏକକରେ?",
    mr: "कोणत्या युनिटमध्ये?",
  },
  expectedPrice: {
    en: "What is your expected price in rupees?",
    hi: "आपकी अपेक्षित कीमत कितनी रुपये है?",
    or: "ଆପଣଙ୍କର ଆଶା କରାଯାଉଥିବା ମୂଲ୍ୟ କେତେ ଟଙ୍କା?",
    mr: "तुमची अपेक्षित किंमत किती रुपये आहे?",
  },
  harvestDate: {
    en: "When is or was the harvest date? Say today, tomorrow, or a date like 15 August.",
    hi: "कटाई की तारीख क्या है? आप आज, कल या 15 अगस्त कह सकते हैं।",
    or: "ଅମଳ ତାରିଖ କେବେ?",
    mr: "काढणीची तारीख काय आहे?",
  },
};

const CONFIRMATION_PROMPTS = {
  CREATE_PRODUCE_LISTING: {
    en: (s) => `I will list ${s.quantity} ${s.unit} of ${s.cropName} at ₹${s.expectedPrice}${s.harvestDate ? `, harvested on ${s.harvestDate}` : ""}. Should I create this listing? Say Yes or No.`,
    hi: (s) => `मैं ₹${s.expectedPrice} में ${s.cropName} (${s.quantity} ${s.unit}) लिस्ट करने जा रहा हूँ। क्या मैं इसकी पुष्टि करूँ? हाँ या ना कहें।`,
    or: (s) => `ମୁଁ ₹${s.expectedPrice} ରେ ${s.quantity} ${s.unit} ${s.cropName} ଲିଷ୍ଟ କରିବାକୁ ଯାଉଛି। ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ।`,
    mr: (s) => `मी ₹${s.expectedPrice} मध्ये ${s.quantity} ${s.unit} ${s.cropName} लिस्ट करणार आहे. मी हे निश्चित करू का? होय किंवा नाही म्हणा.`,
  },
  DELETE_PRODUCE: {
    en: (s) => `Are you sure you want to delete your ${s.cropName} produce listing? Say Yes or No.`,
    hi: (s) => `क्या आप अपनी ${s.cropName} फसल की लिस्टिंग हटाना चाहते हैं? हाँ या ना कहें।`,
    or: (s) => `ଆପଣ ନିଶ୍ଚିତ କି? ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ।`,
    mr: (s) => `तुम्हाला तुमची ${s.cropName} पिकाची लिस्टिंग हटवायची आहे का? होय किंवा नाही म्हणा.`,
  },
};

const CANCEL_MESSAGES = {
  en: "Action cancelled. How else can I help you?",
  hi: "कार्रवाई रद्द कर दी गई। मैं आपकी और क्या मदद कर सकता हूँ?",
  or: "କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ବାତିଲ ହେଲା। ମୁଁ ଆପଣଙ୍କୁ ଆଉ କିପରି ସାହାଯ୍ୟ କରିପାରିବି?",
  mr: "कृती रद्द केली. मी तुम्हाला आणखी कशी मदत करू शकतो?",
};

// ─── Response builders for each intent ───────────────────────────────────────
function buildIntentResponse(lang, intent, result, payload) {
  const l = lang || "en";

  switch (intent) {
    case "CHECK_MANDI_PRICES":
    case INTENTS.CHECK_MANDI_PRICE:
      return result?.reply || (l === "hi" ? "मंडी भाव देख रहा हूँ..." : "Checking mandi prices...");

    case "VIEW_MY_PRODUCE":
    case INTENTS.VIEW_MY_PRODUCE: {
      if (result?.produce) {
        if (result.produce.length === 0) {
          return l === "hi" ? "आपकी कोई उपज लिस्टिंग नहीं है।" : "You have no produce listings yet.";
        }
        const list = result.produce.slice(0, 5).map((p) => `${p.cropName} (${p.quantity} ${p.unit})`).join(", ");
        return l === "hi"
          ? `आपकी ${result.produce.length} लिस्टिंग्स: ${list}${result.produce.length > 5 ? "..." : ""}`
          : `You have ${result.produce.length} listing(s): ${list}${result.produce.length > 5 ? "..." : ""}`;
      }
      return l === "hi" ? "उपज लोड हो रही है..." : "Loading produce...";
    }

    case "CREATE_PRODUCE_LISTING":
    case INTENTS.CREATE_PRODUCE_LISTING:
      if (result?.ok) {
        return l === "hi"
          ? `✅ ${payload?.cropName || "फसल"} (${payload?.quantity || ""} ${payload?.unit || ""}) ₹${payload?.expectedPrice || ""} में लिस्ट कर दिया गया!`
          : `✅ Listed ${payload?.quantity || ""} ${payload?.unit || ""} of ${payload?.cropName || "crop"} at ₹${payload?.expectedPrice || ""}!`;
      }
      return result?.error || (l === "hi" ? "लिस्टिंग नहीं बन सकी।" : "Could not create listing.");

    case "VIEW_ORDERS":
    case INTENTS.VIEW_ORDERS: {
      if (result?.orders) {
        if (result.orders.length === 0) {
          return l === "hi" ? "आपके पास कोई ऑर्डर नहीं है।" : "You have no orders yet.";
        }
        const summary = result.orders.slice(0, 5).map((o) => `${o.id || o._id}: ${o.crop} (${o.status})`).join("; ");
        return l === "hi"
          ? `आपके ${result.orders.length} ऑर्डर: ${summary}`
          : `You have ${result.orders.length} order(s): ${summary}`;
      }
      return l === "hi" ? "ऑर्डर लोड हो रहे हैं..." : "Loading orders...";
    }

    case "CHECK_DELIVERY_STATUS":
    case INTENTS.CHECK_DELIVERY_STATUS: {
      if (result?.delivery) {
        const d = result.delivery;
        return l === "hi"
          ? `📦 ${d.orderId || "ऑर्डर"}: ${d.crop || ""} — ${d.status}, ETA: ${d.eta || "N/A"}, Driver: ${d.driverName || "N/A"}, Location: ${d.currentLocation || "N/A"}`
          : `📦 ${d.orderId || "Order"}: ${d.crop || ""} — ${d.status}, ETA: ${d.eta || "N/A"}, Driver: ${d.driverName || "N/A"}, Location: ${d.currentLocation || "N/A"}`;
      }
      return l === "hi" ? "डिलीवरी ट्रैक हो रही है..." : "Tracking delivery...";
    }

    case "NEARBY_REQUIREMENTS":
    case INTENTS.NEARBY_REQUIREMENTS: {
      if (result?.rfqs) {
        if (result.rfqs.length === 0) {
          return l === "hi" ? "आपके पास कोई खुली जरूरत नहीं है।" : "No open buyer requirements found nearby.";
        }
        const summary = result.rfqs.slice(0, 3).map((r) => `${r.cropName} — ${r.targetQuantity} ${r.unit}, ₹${r.maxPricePerUnit}/unit${r.distanceKm ? ` (${r.distanceKm}km)` : ""}`).join("; ");
        return l === "hi"
          ? `${result.rfqs.length} जरूरतें मिलीं: ${summary}`
          : `${result.rfqs.length} requirement(s) found: ${summary}`;
      }
      return l === "hi" ? "जरूरतें खोज रहा हूँ..." : "Searching nearby requirements...";
    }

    case "MY_SENT_OFFERS":
    case INTENTS.MY_SENT_OFFERS: {
      if (result?.offers) {
        if (result.offers.length === 0) {
          return l === "hi" ? "आपने अभी तक कोई ऑफर नहीं भेजा है।" : "You haven't sent any offers yet.";
        }
        const summary = result.offers.slice(0, 3).map((o) => `${o.crop || o.cropName || "N/A"} — ₹${o.offeredPrice || "N/A"} (${o.status})`).join("; ");
        return l === "hi"
          ? `आपके ${result.offers.length} ऑफर: ${summary}`
          : `Your ${result.offers.length} offer(s): ${summary}`;
      }
      return l === "hi" ? "ऑफर लोड हो रहे हैं..." : "Loading your offers...";
    }

    case "FORWARD_CONTRACTS":
    case INTENTS.FORWARD_CONTRACTS: {
      if (result?.contracts) {
        if (result.contracts.length === 0) {
          return l === "hi" ? "आपके पास कोई फॉरवर्ड कॉन्ट्रैक्ट नहीं है।" : "You have no forward contracts yet.";
        }
        const summary = result.contracts.slice(0, 3).map((c) => `${c.cropName} — ${c.quantity} ${c.unit}, Status: ${c.status}`).join("; ");
        return l === "hi"
          ? `आपके ${result.contracts.length} कॉन्ट्रैक्ट: ${summary}`
          : `Your ${result.contracts.length} contract(s): ${summary}`;
      }
      return l === "hi" ? "कॉन्ट्रैक्ट लोड हो रहे हैं..." : "Loading contracts...";
    }

    case "PAYMENTS":
    case INTENTS.PAYMENTS: {
      if (result?.payments) {
        const p = result.payments;
        if (p.totalOrders === 0) return p.message || (l === "hi" ? "कोई भुगतान डेटा नहीं।" : "No payment data available.");
        return l === "hi"
          ? `💰 ${p.totalOrders} ऑर्डर, कुल ₹${p.totalOrderValue}, ${p.deliveredCount} डिलीवर (${p.pendingCount} बाकी)`
          : `💰 ${p.totalOrders} orders, total ₹${p.totalOrderValue}, ${p.deliveredCount} delivered (${p.pendingCount} pending)`;
      }
      return l === "hi" ? "भुगतान जानकारी लोड हो रही है..." : "Loading payment info...";
    }

    case "VIEW_PROFILE":
    case INTENTS.VIEW_PROFILE: {
      if (result?.user) {
        const u = result.user;
        return l === "hi"
          ? `👤 ${u.name}, स्थान: ${u.location || "दर्ज नहीं"}, मोबाइल: ${u.mobile}`
          : `👤 ${u.name}, Location: ${u.location || "Not set"}, Mobile: ${u.mobile}`;
      }
      return l === "hi" ? "प्रोफाइल लोड हो रही है..." : "Loading profile...";
    }

    case "LOGISTICS":
    case INTENTS.LOGISTICS: {
      if (result?.logistics) {
        const lg = result.logistics;
        if (lg.activeShipments === 0) return lg.message || (l === "hi" ? "कोई सक्रिय शिपमेंट नहीं।" : "No active shipments.");
        const details = lg.details.map((d) => `${d.orderId}: ${d.crop}, ETA ${d.eta}, Driver ${d.driver}`).join("; ");
        return l === "hi"
          ? `🚛 ${lg.activeShipments} सक्रिय शिपमेंट: ${details}`
          : `🚛 ${lg.activeShipments} active shipment(s): ${details}`;
      }
      return l === "hi" ? "लॉजिस्टिक्स जानकारी लोड हो रही है..." : "Loading logistics...";
    }

    case "SEND_OFFER":
    case INTENTS.SEND_OFFER: {
      if (result?.needsRfqSelection) {
        return l === "hi" ? "पहले नज़दीकी जरूरतें दिखाता हूँ, फिर ऑफर चुनें।" : "Let me show nearby requirements first, then select one to offer on.";
      }
      if (result?.offer) {
        return l === "hi" ? "✅ ऑफर सफलतापूर्वक भेज दिया गया!" : "✅ Offer submitted successfully!";
      }
      return result?.message || (l === "hi" ? "ऑफर भेज रहा हूँ..." : "Submitting offer...");
    }

    case "RUN_QUALITY_INSPECTION":
    case INTENTS.RUN_QUALITY_INSPECTION:
      return l === "hi" ? "📸 AI गुणवत्ता जांच खोल रहा हूँ..." : "📸 Opening AI Quality Inspector...";

    case "MANDI_FORECAST":
    case INTENTS.MANDI_FORECAST:
      return l === "hi" ? "🔮 मंडी भविष्यवाणी खोल रहा हूँ..." : "🔮 Opening Mandi Forecast Advisor...";

    case "ASK_HELP":
    case INTENTS.ASK_HELP:
      return l === "hi"
        ? "मैं मंडी भाव, फसल लिस्टिंग, ऑर्डर, डिलीवरी, RFQ, कॉन्ट्रैक्ट, भुगतान, प्रोफाइल, लॉजिस्टिक्स, और गुणवत्ता जांच में मदद कर सकता हूँ। क्या करना है?"
        : "I can help with mandi prices, produce listings, orders, delivery, RFQs, contracts, payments, profile, logistics, and quality inspection. What would you like?";

    default:
      return result?.reply || (l === "hi" ? "कार्य पूरा हुआ।" : "Action completed.");
  }
}

export class VoiceAgentSession {
  constructor(lang = "hi") {
    this.lang = lang;
    this.lastIntent = null;
    this.lastEntities = {};
    this.lastResult = null;
    this.reset();
  }

  setLanguage(lang) {
    this.lang = lang || "hi";
  }

  reset() {
    this.state = "idle";
    this.intent = null;
    this.slots = {};
    this.currentSlot = null;
    this.transcriptHistory = [];
    this.lastIntent = null;
    this.lastEntities = {};
    this.lastResult = null;
  }

  /**
   * Process incoming transcript & state transitions.
   * Returns: { prompt, shouldListen, isComplete, actionResult, uiAction }
   */
  async processInput(text, lang) {
    if (lang) this.lang = lang;
    const cleanText = (text || "").trim();
    if (!cleanText) {
      return { prompt: null, shouldListen: false };
    }

    this.transcriptHistory.push({ sender: "user", text: cleanText });

    // Check for explicit cancellation
    const parsedAffirmation = parseAffirmation(cleanText, this.lang);
    if (this.state !== "idle" && (cleanText.toLowerCase().includes("cancel") || cleanText.includes("रद्द") || cleanText.includes("रुको") || cleanText.includes("बातिल") || (this.state === "confirming" && parsedAffirmation === "no"))) {
      const cancelMsg = CANCEL_MESSAGES[this.lang] || CANCEL_MESSAGES.en;
      this.reset();
      this.transcriptHistory.push({ sender: "agent", text: cancelMsg });
      return { prompt: cancelMsg, shouldListen: false, isCancelled: true };
    }

    // ── 0. Follow-up context handling ──
    if (this.state === "idle" && this.lastIntent) {
      const followUpResult = this.handleFollowUp(cleanText);
      if (followUpResult) {
        return followUpResult;
      }
    }

    // ── 1. Try AI Agent Dispatcher for immediate action execution ──
    try {
      const agentRes = await dispatchAgent(cleanText, { lang: this.lang });
      if (agentRes.ok && agentRes.data?.recognized && agentRes.data?.intent) {
        const intent = agentRes.data.intent;
        const payload = agentRes.data.payload || {};
        const uiNav = agentRes.data.route;

        // Route server-recognized intents to executors
        const serverResult = await this.executeServerIntent(intent, payload);
        if (serverResult) {
          const promptMsg = buildIntentResponse(this.lang, intent, serverResult.result, payload);
          this.transcriptHistory.push({ sender: "agent", text: promptMsg });
          this.lastIntent = intent;
          this.lastEntities = payload;
          this.lastResult = serverResult.result;
          this.reset();

          const uiAction = this.buildUiAction(intent, uiNav, serverResult);
          return { prompt: promptMsg, shouldListen: false, actionResult: serverResult.result, uiAction, isComplete: true };
        }
      }
    } catch (e) {
      // Silently fall through to local parser
    }

    // ── 2. Local State Machine Fallback ──
    if (this.state === "idle") {
      const parsed = parseIntent(cleanText, this.lang);
      this.intent = parsed.intent;
      this.slots = { ...parsed.entities };

      // Multi-turn slot-filling intents
      if (this.intent === INTENTS.CREATE_PRODUCE_LISTING) {
        return this.advanceSlotFilling();
      }

      if (this.intent === INTENTS.DELETE_PRODUCE) {
        if (!this.slots.cropName) {
          const crop = extractCrop(cleanText);
          if (crop) this.slots.cropName = crop;
        }
        if (!this.slots.cropName) {
          this.state = "collecting";
          this.currentSlot = "cropName";
          const prompt = SLOT_PROMPTS.cropName[this.lang] || SLOT_PROMPTS.cropName.en;
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
        this.state = "confirming";
        const confirmFn = CONFIRMATION_PROMPTS.DELETE_PRODUCE[this.lang] || CONFIRMATION_PROMPTS.DELETE_PRODUCE.en;
        const prompt = confirmFn(this.slots);
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }

      // Single-turn action intents
      return await this.executeSingleTurn(parsed, cleanText);
    }

    if (this.state === "collecting") {
      this.extractSlotValue(cleanText);
      return this.advanceSlotFilling();
    }

    if (this.state === "confirming") {
      if (parsedAffirmation === "yes") {
        this.state = "executing";
        return await this.executeAction();
      } else {
        const cancelMsg = CANCEL_MESSAGES[this.lang] || CANCEL_MESSAGES.en;
        this.reset();
        this.transcriptHistory.push({ sender: "agent", text: cancelMsg });
        return { prompt: cancelMsg, shouldListen: false, isCancelled: true };
      }
    }

    return { prompt: null, shouldListen: false };
  }

  /**
   * Handle follow-up context (e.g., "for onion" after "show mandi prices").
   */
  handleFollowUp(text) {
    const prev = this.lastIntent;
    if (!prev) return null;

    // Follow-up: user gives a crop name after CHECK_MANDI_PRICE
    if (prev === "CHECK_MANDI_PRICES" || prev === INTENTS.CHECK_MANDI_PRICE) {
      const crop = extractCrop(text);
      if (crop) {
        this.lastIntent = null;
        return this.executeSingleTurn(
          { intent: INTENTS.CHECK_MANDI_PRICE, entities: { cropName: crop }, lang: this.lang, confidence: "high" },
          text
        );
      }
    }

    // Follow-up: "near me" or "nearby" after NEARBY_REQUIREMENTS
    if (prev === "NEARBY_REQUIREMENTS" || prev === INTENTS.NEARBY_REQUIREMENTS) {
      if (text.includes("near") || text.includes("पास") || text.includes("ପାଖ") || text.includes("जवळ")) {
        this.lastIntent = null;
        return this.executeSingleTurn(
          { intent: INTENTS.NEARBY_REQUIREMENTS, entities: {}, lang: this.lang, confidence: "high" },
          text
        );
      }
    }

    return null;
  }

  /**
   * Execute intents recognized by the server dispatcher.
   */
  async executeServerIntent(intent, payload) {
    switch (intent) {
      case "CHECK_MANDI_PRICES":
        return { result: await executeCheckMandiPrice(payload.cropName) };

      case "VIEW_MY_PRODUCE":
        return { result: await executeViewProduce() };

      case "CREATE_PRODUCE_LISTING":
        return { result: await executeCreateListing(payload, payload) };

      case "VIEW_ORDERS":
        return { result: await executeViewOrders() };

      case "CHECK_DELIVERY_STATUS":
        return { result: await executeCheckDeliveryStatus(payload.orderId) };

      case "NEARBY_REQUIREMENTS":
        return { result: await executeNearbyRequirements() };

      case "SEND_OFFER":
        return { result: await executeSendOffer(payload) };

      case "MY_SENT_OFFERS":
        return { result: await executeMySentOffers() };

      case "FORWARD_CONTRACTS":
        return { result: await executeForwardContracts() };

      case "PAYMENTS":
        return { result: await executePayments() };

      case "VIEW_PROFILE":
        return { result: await executeViewProfile() };

      case "LOGISTICS":
        return { result: await executeLogistics() };

      case "RUN_QUALITY_INSPECTION":
        return { result: { ok: true } };

      case "MANDI_FORECAST":
        return { result: { ok: true } };

      case "ASK_HELP":
        return { result: await executeAskHelp() };

      default:
        return null;
    }
  }

  /**
   * Build UI navigation/scroll action for an intent.
   */
  buildUiAction(intent, route, serverResult) {
    const scrollMap = {
      "CHECK_MANDI_PRICES": { scrollSection: "farmer-market-prices-section", navigate: "/farmer/check-prices" },
      "VIEW_MY_PRODUCE": { scrollSection: "farmer-produce-section" },
      "CREATE_PRODUCE_LISTING": { scrollSection: "farmer-produce-section", navigate: "/farmer/crops" },
      "VIEW_ORDERS": { scrollSection: "farmer-orders-section" },
      "CHECK_DELIVERY_STATUS": { scrollSection: "farmer-orders-section" },
      "NEARBY_REQUIREMENTS": { scrollSection: "farmer-requirements-section", navigate: "/farmer/dashboard#requirements" },
      "SEND_OFFER": { scrollSection: "farmer-offers-section" },
      "MY_SENT_OFFERS": { scrollSection: "farmer-offers-section" },
      "FORWARD_CONTRACTS": { scrollSection: "farmer-contracts-section", navigate: "/farmer/dashboard#contracts" },
      "PAYMENTS": { scrollSection: "farmer-payments-section", navigate: "/farmer/dashboard#payments" },
      "VIEW_PROFILE": { scrollSection: "farmer-profile-section" },
      "LOGISTICS": { scrollSection: "farmer-logistics-section", navigate: "/farmer/dashboard#logistics" },
      "RUN_QUALITY_INSPECTION": { navigate: "/farmer/ai-grading" },
      "MANDI_FORECAST": { navigate: "/farmer/mandi-forecast" },
      "ASK_HELP": { scrollSection: "farmer-quick-actions-section" },
    };
    return scrollMap[intent] || (route ? { navigate: route } : {});
  }

  extractSlotValue(text) {
    if (this.currentSlot === "cropName") {
      const crop = extractCrop(text);
      if (crop) this.slots.cropName = crop;
    } else if (this.currentSlot === "quantity" || this.currentSlot === "unit") {
      const qtyObj = extractQuantity(text);
      if (qtyObj) {
        if (qtyObj.quantity) this.slots.quantity = qtyObj.quantity;
        if (qtyObj.unit) this.slots.unit = qtyObj.unit;
      }
    } else if (this.currentSlot === "expectedPrice") {
      const price = extractPrice(text);
      if (price !== null) this.slots.expectedPrice = price;
    } else if (this.currentSlot === "harvestDate") {
      const date = extractDate(text);
      if (date) this.slots.harvestDate = date;
    }
  }

  advanceSlotFilling() {
    const required = ["cropName", "quantity", "unit", "expectedPrice"];

    if (!this.slots.harvestDate) {
      const dateVal = extractDate(this.transcriptHistory[this.transcriptHistory.length - 1]?.text || "");
      if (dateVal) this.slots.harvestDate = dateVal;
    }

    for (const slot of required) {
      if (!this.slots[slot]) {
        this.state = "collecting";
        this.currentSlot = slot;
        const prompt = SLOT_PROMPTS[slot][this.lang] || SLOT_PROMPTS[slot].en;
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true, slotMissing: slot };
      }
    }

    this.state = "confirming";
    this.currentSlot = null;

    if (!this.slots.harvestDate) {
      this.slots.harvestDate = new Date().toISOString().split("T")[0];
    }

    const confirmFn = CONFIRMATION_PROMPTS.CREATE_PRODUCE_LISTING[this.lang] || CONFIRMATION_PROMPTS.CREATE_PRODUCE_LISTING.en;
    const prompt = confirmFn(this.slots);
    this.transcriptHistory.push({ sender: "agent", text: prompt });
    return { prompt, shouldListen: true, isConfirming: true, slots: { ...this.slots } };
  }

  async executeSingleTurn(parsed, cleanText) {
    this.state = "executing";
    let res = null;
    let uiAction = null;

    switch (parsed.intent) {
      case INTENTS.CHECK_MANDI_PRICE:
        if (!parsed.entities?.cropName) {
          this.state = "collecting";
          this.currentSlot = "cropName";
          const prompt = SLOT_PROMPTS.cropName[this.lang] || SLOT_PROMPTS.cropName.en;
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
        res = await executeCheckMandiPrice(parsed.entities.cropName);
        this.lastIntent = "CHECK_MANDI_PRICES";
        this.lastEntities = parsed.entities;
        uiAction = { scrollSection: "farmer-market-prices-section", navigate: "/farmer/check-prices" };
        break;

      case INTENTS.VIEW_MY_PRODUCE:
        res = await executeViewProduce();
        uiAction = { scrollSection: "farmer-produce-section" };
        break;

      case INTENTS.VIEW_ORDERS:
        res = await executeViewOrders();
        uiAction = { scrollSection: "farmer-orders-section" };
        break;

      case INTENTS.CHECK_DELIVERY_STATUS:
        res = await executeCheckDeliveryStatus(parsed.entities?.orderId);
        uiAction = { scrollSection: "farmer-orders-section" };
        break;

      case INTENTS.VIEW_PROFILE:
        res = await executeViewProfile();
        uiAction = { scrollSection: "farmer-profile-section" };
        break;

      case INTENTS.ASK_HELP:
        res = await executeAskHelp();
        uiAction = { scrollSection: "farmer-quick-actions-section" };
        break;

      case INTENTS.NEARBY_REQUIREMENTS:
        res = await executeNearbyRequirements(parsed.entities);
        this.lastIntent = "NEARBY_REQUIREMENTS";
        uiAction = { scrollSection: "farmer-requirements-section", navigate: "/farmer/dashboard#requirements" };
        break;

      case INTENTS.SEND_OFFER:
        res = await executeSendOffer(parsed.entities);
        uiAction = { scrollSection: "farmer-offers-section" };
        break;

      case INTENTS.MY_SENT_OFFERS:
        res = await executeMySentOffers();
        uiAction = { scrollSection: "farmer-offers-section" };
        break;

      case INTENTS.FORWARD_CONTRACTS:
        res = await executeForwardContracts();
        uiAction = { scrollSection: "farmer-contracts-section", navigate: "/farmer/dashboard#contracts" };
        break;

      case INTENTS.PAYMENTS:
        res = await executePayments();
        uiAction = { scrollSection: "farmer-payments-section", navigate: "/farmer/dashboard#payments" };
        break;

      case INTENTS.LOGISTICS:
        res = await executeLogistics();
        uiAction = { scrollSection: "farmer-logistics-section", navigate: "/farmer/dashboard#logistics" };
        break;

      case INTENTS.GET_OTP:
        {
          const ordersRes = await executeViewOrders();
          if (ordersRes.ok && Array.isArray(ordersRes.orders)) {
            const transit = ordersRes.orders.find((o) => o.status === "inTransit");
            if (transit) {
              res = {
                ok: true,
                message: this.lang === "hi"
                  ? `आपके ऑर्डर ${transit.id} का डिलीवरी OTP ऑर्डर विवरण में देखें।`
                  : `Your delivery OTP for order ${transit.id} is available in the order details.`,
              };
            } else {
              res = { ok: true, message: this.lang === "hi" ? "कोई इन-ट्रांज़िट ऑर्डर नहीं।" : "No in-transit orders found." };
            }
          } else {
            res = { ok: true, message: this.lang === "hi" ? "ऑर्डर लोड नहीं हो सके।" : "Could not load orders." };
          }
        }
        uiAction = { scrollSection: "farmer-orders-section" };
        break;

      case INTENTS.RUN_QUALITY_INSPECTION:
        res = { ok: true, message: "Opening AI Visual Quality Grading Inspector." };
        uiAction = { navigate: "/farmer/ai-grading" };
        break;

      case INTENTS.MANDI_FORECAST:
        res = { ok: true, message: "Opening AI Mandi Forecast & Selling Advisor." };
        uiAction = { navigate: "/farmer/mandi-forecast" };
        break;

      default:
        res = await executeAskAI(cleanText);
        break;
    }

    const promptText = res?.reply || res?.message || (res?.ok ? "Task completed." : "Action performed.");
    this.transcriptHistory.push({ sender: "agent", text: promptText });
    this.lastIntent = parsed.intent;
    this.lastEntities = parsed.entities || {};
    this.lastResult = res;
    const finalResult = { prompt: promptText, shouldListen: false, actionResult: res, uiAction, isComplete: true };
    this.reset();
    return finalResult;
  }

  async executeAction() {
    let res = null;
    let uiAction = null;

    if (this.intent === INTENTS.CREATE_PRODUCE_LISTING) {
      res = await executeCreateListing(this.slots, {
        expectedPrice: Number(this.slots.expectedPrice),
        harvestDate: this.slots.harvestDate,
        variety: this.slots.variety || "",
        location: this.slots.location || "",
        slotDate: this.slots.slotDate || new Date().toISOString().split("T")[0],
        slotTime: this.slots.slotTime || "Morning (08:00 - 12:00)",
        slotType: this.slots.slotType || "Logistics Pickup",
      });
      uiAction = { scrollSection: "farmer-produce-section", refreshProduce: true };
    } else if (this.intent === INTENTS.DELETE_PRODUCE) {
      res = await executeDeleteProduce(this.slots.cropName);
      uiAction = { scrollSection: "farmer-produce-section", refreshProduce: true };
    }

    const responseMsg = res?.ok
      ? (this.lang === "hi" ? "आपकी फसल सफलतापूर्वक लिस्ट कर दी गई है!" : "Your produce listing was created successfully!")
      : (this.lang === "hi" ? "क्षमा करें, लिस्टिंग नहीं बन सकी।" : "Sorry, could not complete the listing.");

    this.transcriptHistory.push({ sender: "agent", text: responseMsg });
    const finalResult = { prompt: responseMsg, shouldListen: false, actionResult: res, uiAction, isComplete: true };
    this.reset();
    return finalResult;
  }
}
