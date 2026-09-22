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
import { detectLanguage } from "./languageDetector.js";
import {
  parseUniversalIntent,
  splitMultiActionCommands,
  UNIVERSAL_ACTIONS,
  SECTION_ROUTES,
} from "./universalIntentParser.js";
import {
  formatNavigationResponse,
  formatSelectionResponse,
  formatBookingResponse,
  formatFilterSortResponse,
  formatConfirmationPrompt,
  formatClarificationPrompt,
  formatUnrecognizedPrompt,
} from "./multilingualResponses.js";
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
  executeUpdateProduce,
  executeOrderDetails,
  executeNearbyRequirements,
  executeMySentOffers,
  executeForwardContracts,
  executePayments,
  executeLogistics,
  executeSendOffer,
  executeBookVehicle,
  executeSearchCrops,
  executeUpdateProfile,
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
  mandiCrop: {
    en: "Which crop would you like to check the mandi price for?",
    hi: "किस फसल का मंडी भाव जानना चाहते हैं?",
    or: "କେଉଁ ଫସଲର ମଣ୍ଡି ଦର ଜାଣିବାକୁ ଚାହାଁନ୍ତି?",
    mr: "कोणत्या पिकाचा मंडी भाव जाणून घ्यायचा आहे?",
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
  offerDetails: {
    en: "What price and quantity? Say something like: 30 rupees per kg for 500 kg.",
    hi: "कीमत और मात्रा बताइए? जैसे: 30 रुपये प्रति किलो, 500 किलो।",
    or: "ମୂଲ୍ୟ ଏବଂ ପରିମାଣ କୁହନ୍ତୁ?",
    mr: "किंमत आणि प्रमाण सांगा?",
  },
  updateFields: {
    en: "What would you like to change about the listing? For example: quantity 100 kg, or price 2500.",
    hi: "लिस्टिंग में क्या बदलना चाहेंगे? जैसे: मात्रा 100 किलो, या कीमत 2500।",
    or: "ଲିଷ୍ଟିଂରେ କଣ ବଦଳାଇବାକୁ ଚାହାଁନ୍ତି? ଉଦାହରଣ: ପରିମାଣ 100 କେଜି, କିମ୍ବା ଦର 2500।",
    mr: "लिस्टिंगमध्ये काय बदलायचे आहे? उदाहरण: प्रमाण 100 किलो, किंवा किंमत 2500.",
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
  SEND_OFFER: {
    en: (s) => `Shall I submit an offer of ₹${s.offeredPrice} per ${s.unit || "kg"} for ${s.quantity} ${s.unit || "kg"} on RFQ ${s.rfqId}? Say Yes or No.`,
    hi: (s) => `क्या मैं RFQ ${s.rfqId} पर ${s.quantity} ${s.unit || "किलो"} के लिए ₹${s.offeredPrice} प्रति ${s.unit || "किलो"} का ऑफर भेज दूं? हाँ या ना कहें।`,
    or: (s) => `ମୁଁ RFQ ${s.rfqId} ରେ ₹${s.offeredPrice} ପ୍ରତି ${s.unit || "kg"} for ${s.quantity} ${s.unit || "kg"} ଅଫର ପଠାଇବି? ହଁ କିମ୍ବା ନା।`,
    mr: (s) => `मी RFQ ${s.rfqId} वर ₹${s.offeredPrice} प्रति ${s.unit || "किलो"} या दराने ${s.quantity} ${s.unit || "किलो"} चा ऑफर पाठवू का? होय किंवा नाही म्हणा.`,
  },
  UPDATE_PRODUCE: {
    en: (s) => {
      const parts = [];
      if (s.quantity != null && Number(s.quantity) > 0) parts.push(`quantity to ${s.quantity} ${s.unit || "kg"}`);
      if (s.expectedPrice != null && Number(s.expectedPrice) > 0) parts.push(`price to ₹${s.expectedPrice}`);
      return `I'll update your ${s.cropName} listing — ${parts.join(" and ") || "listing"}. Should I save this? Say Yes or No.`;
    },
    hi: (s) => {
      const parts = [];
      if (s.quantity != null && Number(s.quantity) > 0) parts.push(`मात्रा ${s.quantity} ${s.unit || "किलो"}`);
      if (s.expectedPrice != null && Number(s.expectedPrice) > 0) parts.push(`कीमत ₹${s.expectedPrice}`);
      return `क्या मैं आपकी ${s.cropName} लिस्टिंग — ${parts.join(", ")} — अपडेट कर दूं? हाँ या ना कहें।`;
    },
    or: (s) => `ମୁଁ ଆପଣଙ୍କ ଲିଷ୍ଟିଂ ${s.cropName} ଅପଡେଟ କରିବି (${s.quantity ? `ପରିମାଣ ${s.quantity} ${s.unit || "kg"}` : ""}${s.quantity && s.expectedPrice ? ", " : ""}${s.expectedPrice ? `ଦର ₹${s.expectedPrice}` : ""})। ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ।`,
    mr: (s) => `मी तुमची ${s.cropName} लिस्टिंग अपडेट करतो (${s.quantity ? `प्रमाण ${s.quantity} ${s.unit || "किलो"}` : ""}${s.quantity && s.expectedPrice ? ", " : ""}${s.expectedPrice ? `किंमत ₹${s.expectedPrice}` : ""})। होय किंवा नाही म्हणा.`,
  },
};

const CANCEL_MESSAGES = {
  en: "Action cancelled. How else can I help you?",
  hi: "कार्रवाई रद्द कर दी गई। मैं आपकी और क्या मदद कर सकता हूँ?",
  or: "କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ବାତିଲ ହେଲା। ମୁଁ ଆପଣଙ୍କୁ ଆଉ କିପରି ସାହାଯ୍ୟ କରିପାରିବି?",
  mr: "कृती रद्द केली. मी तुम्हाला आणखी कशी मदत करू शकतो?",
};

// ─── Honest failure messages ─────────────────────────────────────────────────
// The agent says what actually went wrong instead of canned texts like
// "Action performed." that hide API/AI failures. Unknown real error sentences
// from the backend are passed through; known error codes are localized.
const FAILURE_SENTENCES = {
  en: {
    network: "Your device couldn't reach the server.",
    timeout: "The request took too long.",
    server_error: "The server reported an error.",
    ai_error: "The AI service could not be reached right now.",
    ai_not_configured: "The AI helper isn't connected, but I can still check mandi prices, list crops, show your orders, and more.",
    quota_exhausted: "The AI service is out of available usage right now.",
    rate_limit: "The AI service is busy right now.",
    no_orders: "There are no orders to track yet.",
    not_found: "That item was not found.",
    forbidden: "You don't have permission to do that.",
  },
  hi: {
    network: "आपका डिवाइस सर्वर से नहीं जुड़ सका।",
    timeout: "अनुरोध में बहुत समय लग गया।",
    server_error: "सर्वर में समस्या आई।",
    ai_error: "AI सेवा अभी उपलब्ध नहीं है।",
    ai_not_configured: "AI सहायक अभी कनेक्ट नहीं है, लेकिन मैं फिर भी मंडी भाव, फसल लिस्टिंग, आपके ऑर्डर आदि में मदद कर सकता हूँ।",
    quota_exhausted: "AI सेवा का उपयोग अभी समाप्त हो गया है।",
    rate_limit: "AI सेवा अभी व्यस्त है।",
    no_orders: "अभी ट्रैक करने के लिए कोई ऑर्डर नहीं है।",
    not_found: "वह आइटम नहीं मिला।",
    forbidden: "आपके पास ऐसा करने की अनुमति नहीं है।",
  },
  or: {
    network: "ଆପଣଙ୍କ ଡିଭାଇସ୍ ସର୍ଭରରେ ପହଞ୍ଚିପାରିଲା ନାହିଁ।",
    timeout: "ଅନୁରୋଧରେ ଅଧିକ ସମୟ ଲାଗିଲା।",
    server_error: "ସର୍ଭରରେ ସମସ୍ୟା ହେଲା।",
    ai_error: "AI ସେବା ବର୍ତ୍ତମାନ ଉପଲବ୍ଧ ନାହିଁ।",
    ai_not_configured: "AI ସାହାଯ୍ୟକାରୀ କନେକ୍ଟ ହୋଇନାହିଁ, କିନ୍ତୁ ମୁଁ ମଣ୍ଡି ଦର, ଫସଲ ଲିଷ୍ଟିଂ, ଅର୍ଡର ଇତ୍ୟାଦିରେ ସାହାଯ୍ୟ କରିପାରିବି।",
    quota_exhausted: "AI ସେବା ବ୍ୟବହାର ସମାପ୍ତ ହୋଇଯାଇଛି।",
    rate_limit: "AI ସେବା ବ୍ୟସ୍ତ ଅଛି।",
    no_orders: "ଟ୍ରାକ୍ କରିବାକୁ କୌଣସି ଅର୍ଡର ନାହିଁ।",
    not_found: "ଏହି ଆଇଟମ୍ ମିଳିଲା ନାହିଁ।",
    forbidden: "ତୁମର ଅନୁମତି ନାହିଁ।",
  },
  mr: {
    network: "तुमचे डिव्हाइस सर्व्हरशी जोडू शकले नाही.",
    timeout: "विनंतीला खूप वेळ लागला.",
    server_error: "सर्व्हरमध्ये समस्या आली.",
    ai_error: "AI सेवा सध्या उपलब्ध नाही.",
    ai_not_configured: "AI सहायक कनेक्ट नाही, पण मी अजूनही मंडी भाव, पीक लिस्टिंग, तुमचे ऑर्डर इत्यादीत मदत करू शकतो.",
    quota_exhausted: "AI सेवेचा वापर सध्या संपला आहे.",
    rate_limit: "AI सेवा सध्या व्यस्त आहे.",
    no_orders: "ट्रॅक करण्यासाठी सध्या ऑर्डर नाहीत.",
    not_found: "तो आयटम सापडला नाही.",
    forbidden: "तुम्हाला परवानगी नाही.",
  },
};

const FAILURE_GENERIC = {
  en: "Sorry, I couldn't complete that. ",
  hi: "क्षमा करें, मैं यह पूरा नहीं कर सका। ",
  or: "ଦୁଃଖିତ, ମୁଁ ଏହା ସମ୍ପୂର୍ଣ୍ଣ କରିପାରିଲି ନାହିଁ। ",
  mr: "क्षमस्व, मी हे पूर्ण करू शकलो नाही. ",
};

const FAILURE_RETRY = {
  en: "Please check your connection and try again.",
  hi: "कृपया अपना कनेक्शन जाँचकर दोबारा प्रयास करें।",
  or: "ଦୟାକରି ଆପଣଙ୍କ ସଂଯୋଗ ଯାଞ୍ଚ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।",
  mr: "कृपया कनेक्शन तपासून पुन्हा प्रयत्न करा.",
};

const KNOWN_FAILURE_CODES = new Set([
  "network", "timeout", "server_error", "ai_error", "ai_not_configured",
  "quota_exhausted", "rate_limit", "no_orders", "not_found", "forbidden",
]);

function failureText(lang, result) {
  const l = (lang === "hi" || lang === "or" || lang === "mr") ? lang : "en";
  const code = result && result.error;
  if (KNOWN_FAILURE_CODES.has(code) && FAILURE_SENTENCES[l][code]) {
    return FAILURE_SENTENCES[l][code];
  }
  if (result && result.message && typeof result.message === "string" && result.message.trim().length > 2) {
    return result.message.trim();
  }
  if (typeof code === "string" && code.trim().length > 2) {
    return code.trim();
  }
  return `${FAILURE_GENERIC[l]}${FAILURE_RETRY[l]}`;
}

/**
 * True only for rapid duplicate VOICE callbacks. Manual/typed messages are
 * never deduplicated so repeat submissions always get a response.
 */
export function shouldDropUtterance({ fromVoice, text, lastText, time, now }) {
  if (!fromVoice || !text || !lastText) return false;
  if (text !== lastText) return false;
  return now - time < 1800;
}

// ─── Response builders for each intent ───────────────────────────────────────
function buildIntentResponse(lang, intent, result, payload) {
  const l = lang || "en";

  switch (intent) {
    case "CHECK_MANDI_PRICES":
    case INTENTS.CHECK_MANDI_PRICE:
      return result?.reply || failureText(l, result);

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
      return failureText(l, result);
    }

    case "CREATE_PRODUCE_LISTING":
    case INTENTS.CREATE_PRODUCE_LISTING:
      if (result?.ok) {
        return l === "hi"
          ? `✅ ${payload?.cropName || "फसल"} (${payload?.quantity || ""} ${payload?.unit || ""}) ₹${payload?.expectedPrice || ""} में लिस्ट कर दिया गया!`
          : `✅ Listed ${payload?.quantity || ""} ${payload?.unit || ""} of ${payload?.cropName || "crop"} at ₹${payload?.expectedPrice || ""}!`;
      }
      return failureText(l, result);

    case "DELETE_PRODUCE":
    case INTENTS.DELETE_PRODUCE:
      if (result?.ok) {
        return l === "hi"
          ? `✅ ${payload?.cropName || "फसल"} की लिस्टिंग हटा दी गई।`
          : `✅ Your ${payload?.cropName || "crop"} listing was removed.`;
      }
      return failureText(l, result);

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
      return failureText(l, result);
    }

    case "CHECK_DELIVERY_STATUS":
    case INTENTS.CHECK_DELIVERY_STATUS: {
      if (result?.delivery) {
        const d = result.delivery;
        return l === "hi"
          ? `📦 ${d.orderId || "ऑर्डर"}: ${d.crop || ""} — ${d.status}, ETA: ${d.eta || "N/A"}, Driver: ${d.driverName || "N/A"}, Location: ${d.currentLocation || "N/A"}`
          : `📦 ${d.orderId || "Order"}: ${d.crop || ""} — ${d.status}, ETA: ${d.eta || "N/A"}, Driver: ${d.driverName || "N/A"}, Location: ${d.currentLocation || "N/A"}`;
      }
      return failureText(l, result);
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
      return failureText(l, result);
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
      return failureText(l, result);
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
      return failureText(l, result);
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
      return failureText(l, result);
    }

    case "VIEW_PROFILE":
    case INTENTS.VIEW_PROFILE: {
      if (result?.user) {
        const u = result.user;
        return l === "hi"
          ? `👤 ${u.name}, स्थान: ${u.location || "दर्ज नहीं"}, मोबाइल: ${u.mobile}`
          : `👤 ${u.name}, Location: ${u.location || "Not set"}, Mobile: ${u.mobile}`;
      }
      return failureText(l, result);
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
      return failureText(l, result);
    }

    case "SEND_OFFER":
    case INTENTS.SEND_OFFER: {
      if (result?.needsRfqSelection) {
        const rfqs = Array.isArray(result.rfqs) ? result.rfqs : [];
        if (rfqs.length === 0) {
          return l === "hi"
            ? "आपके पास ऑफर के लिए कोई नज़दीकी जरूरत नहीं है।"
            : "No nearby buyer requirements found to offer on.";
        }
        const list = rfqs.slice(0, 3).map((r, i) => `RFQ ${i + 1}: ${r.cropName} — ${r.targetQuantity} ${r.unit}, ₹${r.maxPricePerUnit}/${r.unit}`).join("; ");
        return l === "hi"
          ? `नज़दीकी जरूरतें: ${list}. “RFQ 1, 2 या 3” कहकर चुनें।`
          : `Nearby requirements: ${list}. Say "RFQ 1, 2 or 3" to choose one.`;
      }
      if (result?.offer) {
        const o = result.offer;
        return l === "hi"
          ? `✅ ऑफर भेज दिया गया: ₹${o.offeredPrice || ""}/${o.unit || "kg"} ${o.offeredQuantity || ""} ${o.unit || "kg"} — स्थिति ${o.status || "submitted"}`
          : `✅ Offer submitted: ₹${o.offeredPrice || ""}/${o.unit || "kg"} for ${o.offeredQuantity || ""} ${o.unit || "kg"} — status ${o.status || "submitted"}`;
      }
      return result?.message || failureText(l, result);
    }

    case "RUN_QUALITY_INSPECTION":
    case INTENTS.RUN_QUALITY_INSPECTION:
      return l === "hi" ? "📸 AI गुणवत्ता जांच खोल रहा हूँ..." : "📸 Opening AI Quality Inspector...";

    case "MANDI_FORECAST":
    case INTENTS.MANDI_FORECAST:
      return l === "hi" ? "🔮 मंडी भविष्यवाणी खोल रहा हूँ..." : "🔮 Opening Mandi Forecast Advisor...";

    case "BOOK_VEHICLE":
    case INTENTS.BOOK_VEHICLE: {
      if (result?.ok) {
        return l === "hi"
          ? (result.message || "🚛 वाहन बुकिंग सफल रही।")
          : (result.message || "🚛 Vehicle booked successfully.");
      }
      return failureText(l, result);
    }

    case "SEARCH_CROPS":
    case INTENTS.SEARCH_CROPS: {
      if (result?.ok) {
        const count = result.count ?? (result.listings?.length || 0);
        const crop = result.crop || payload?.cropName || "";
        return l === "hi"
          ? `🌾 मार्केटप्लेस में ${crop ? `${crop} की ` : ""}${count} लिस्टिंग मिलीं।`
          : `🌾 Found ${count} listing(s) ${crop ? `for ${crop} ` : ""}in marketplace.`;
      }
      return failureText(l, result);
    }

    case "UPDATE_PROFILE":
    case INTENTS.UPDATE_PROFILE: {
      if (result?.ok) {
        return l === "hi"
          ? (result.message || "✅ प्रोफाइल सफलतापूर्वक अपडेट की गई।")
          : (result.message || "✅ Profile updated successfully.");
      }
      return failureText(l, result);
    }

    case "UPDATE_PRODUCE":
    case INTENTS.UPDATE_PRODUCE: {
      if (result?.ok && result?.produce) {
        const p = result.produce;
        return l === "hi"
          ? `✅ ${result.updated?.quantity ? `${result.updated.quantity} ${result.updated.unit || "किलो"} ` : ""}${result.updated?.expectedPrice ? `₹${result.updated.expectedPrice} ` : ""}${p.cropName || payload?.cropName || "फसल"} लिस्टिंग अपडेट हो गई।`
          : `✅ Your ${p.cropName || payload?.cropName || "crop"} listing was updated${result.updated?.quantity ? ` to ${result.updated.quantity} ${result.updated.unit || "kg"}` : ""}${result.updated?.expectedPrice ? ` at ₹${result.updated.expectedPrice}` : ""}.`;
      }
      if (result?.status === "confirmation_required") {
        return result.message || (l === "hi" ? "आप क्या बदलना चाहेंगे? मात्रा या कीमत?" : "What would you like to change? Quantity or price?");
      }
      return failureText(l, result);
    }

    case "ORDER_DETAILS":
    case INTENTS.ORDER_DETAILS: {
      if (result?.ok && result?.order) {
        const o = result.order;
        const t = result.tracking;
        const orderRef = o.orderNumber || o.id || o._id || "Order";
        let text = l === "hi" ? `📋 ${orderRef}: ${o.crop || "फसल"} — ${o.quantity || ""} ${o.unit || ""}${o.price != null ? `, ₹${o.price}` : ""}, स्थिति ${o.status || "unknown"}` : `📋 ${orderRef}: ${o.crop || ""} — ${o.quantity || ""} ${o.unit || ""}${o.price != null ? `, ₹${o.price}` : ""}, status ${o.status || "unknown"}`;
        if (t) {
          const eta = t.eta || t.estimatedArrival || o.eta;
          const driver = t.driverName || o.driverName;
          const loc = t.currentLocation || o.currentLocation;
          if (l === "hi") {
            if (eta) text += `, ETA ${eta}`;
            if (driver) text += `, ड्राइवर ${driver}`;
            if (loc) text += `, वर्तमान स्थान ${loc}`;
          } else {
            if (eta) text += `, ETA ${eta}`;
            if (driver) text += `, Driver: ${driver}`;
            if (loc) text += `, Location: ${loc}`;
          }
        }
        if (result.count > 1 && l !== "hi") text += ` (${result.count} orders total)`;
        return text;
      }
      return failureText(l, result);
    }

    case "ASK_HELP":
    case INTENTS.ASK_HELP:
      return l === "hi"
        ? "मैं मंडी भाव, फसल लिस्टिंग, ऑर्डर, डिलीवरी, RFQ, कॉन्ट्रैक्ट, भुगतान, प्रोफाइल, लॉजिस्टिक्स, और गुणवत्ता जांच में मदद कर सकता हूँ। क्या करना है?"
        : "I can help with mandi prices, produce listings, orders, delivery, RFQs, contracts, payments, profile, logistics, and quality inspection. What would you like?";

    default:
      return result?.reply || failureText(l, result);
  }
}

export class VoiceAgentSession {
  constructor(lang = "hi") {
    this.lang = lang;
    this.reset();
  }

  setLanguage(lang) {
    this.lang = lang || "hi";
  }

  /**
   * Inject application state context (currentRoute, currentSection, currentSelection, currentFilters)
   */
  setContext(appContext) {
    this.appContext = appContext || {};
  }

  /**
   * Determine whether the agent should trigger a client-side navigation.
   * Returns true only when the target route is a DIFFERENT page from the one
   * the user is currently viewing.  Hash-only differences (e.g. the user is on
   * /farmer/dashboard and the target is /farmer/dashboard#orders) are handled
   * via scrolling, not a full navigate().
   */
  _shouldNavigate(targetRoute) {
    if (!targetRoute) return false;
    const current = (this.appContext?.currentRoute || "/").split("#")[0].split("?")[0].replace(/\/+$/, "") || "/";
    const target = targetRoute.split("#")[0].split("?")[0].replace(/\/+$/, "") || "/";
    return current !== target;
  }

  /**
   * Clear the current flow state but PRESERVE the conversation history and the
   * last recognized intent/entities so the user can follow up ("onion" after
   * "show mandi prices", "RFQ 1" after a list of requirements) and so the chat
   * UI keeps showing the full exchange.
   */
  resetState() {
    this.state = "idle";
    this.intent = null;
    this.slots = {};
    this.currentSlot = null;
  }

  /**
   * Full reset (Reset Conversation button): wipes the flow state, the
   * conversation history, and any follow-up context.
   */
  reset() {
    this.resetState();
    this.transcriptHistory = [];
    this.lastIntent = null;
    this.lastEntities = {};
    this.lastResult = null;
  }

  /**
   * Process a sequence of chained commands.
   * e.g. "Logistics kholo aur available trucks dikhao"
   */
  async processActionSequence(actionSequence, activeLang) {
    const prompts = [];
    const uiActions = [];
    let lastAction = UNIVERSAL_ACTIONS.SHOW;

    for (const part of actionSequence) {
      const uni = typeof part === "object" && part !== null && part.action
        ? part
        : parseUniversalIntent(part, this.appContext || {}, activeLang);

      lastAction = uni.action;
      const targetSection = uni.target || this.appContext?.currentSection;
      const sectionHandlers = (targetSection && this.appContext?.sectionActions?.[targetSection]) ||
        (this.appContext?.currentSection && this.appContext?.sectionActions?.[this.appContext.currentSection]);

      if (uni.action === UNIVERSAL_ACTIONS.NAVIGATE || uni.action === UNIVERSAL_ACTIONS.OPEN) {
        const dest = uni.route || SECTION_ROUTES[uni.target] || `/${uni.target}`;
        const needsNav = this._shouldNavigate(dest);
        if (needsNav && this.appContext?.navigate) {
          this.appContext.navigate(dest);
        }
        prompts.push(formatNavigationResponse(uni.target, activeLang));
        uiActions.push({
          ...(needsNav ? { navigate: dest } : {}),
          section: uni.target,
          universalAction: uni,
        });
      } else if (uni.action === UNIVERSAL_ACTIONS.FILTER || uni.action === UNIVERSAL_ACTIONS.SHOW) {
        const filterCriteria = uni.params || uni.parameters || {};
        if (sectionHandlers?.onFilter) {
          sectionHandlers.onFilter(filterCriteria);
        }
        prompts.push(
          formatFilterSortResponse("filter", filterCriteria.filter || filterCriteria.type || filterCriteria.vehicleType, activeLang)
        );
        uiActions.push({ universalAction: uni, filterParameters: filterCriteria });
      } else if (uni.action === UNIVERSAL_ACTIONS.SORT) {
        const sortCriteria = uni.params?.sort || uni.parameters?.criteria || uni.params?.criteria;
        if (sectionHandlers?.onSort) {
          sectionHandlers.onSort(sortCriteria);
        }
        prompts.push(formatFilterSortResponse("sort", sortCriteria, activeLang));
        uiActions.push({ universalAction: uni, sortCriteria });
      } else if (uni.action === UNIVERSAL_ACTIONS.SELECT) {
        const itemToSelect = uni.params?.item || uni.params?.query || uni.target;
        if (sectionHandlers?.onSelect) {
          sectionHandlers.onSelect(itemToSelect);
        }
        prompts.push(formatSelectionResponse(itemToSelect, activeLang));
        uiActions.push({ universalAction: uni });
      } else if (uni.action === UNIVERSAL_ACTIONS.BOOK) {
        const itemToBook = uni.params?.item || this.appContext?.currentSelection;
        if (sectionHandlers?.onBook) {
          sectionHandlers.onBook(itemToBook);
        }
        prompts.push(formatBookingResponse(itemToBook || uni.target, activeLang));
        uiActions.push({ universalAction: uni, isBooking: true });
      }
    }

    const combinedPrompt = prompts.filter(Boolean).join(" ");
    this.transcriptHistory.push({ sender: "agent", text: combinedPrompt });
    const primaryNav = uiActions.find((a) => a.navigate)?.navigate;
    const mergedUiAction = {
      ...(primaryNav ? { navigate: primaryNav } : {}),
      actions: uiActions,
      multiAction: true,
    };
    this.resetState();
    return {
      action: lastAction,
      message: combinedPrompt,
      prompt: combinedPrompt,
      shouldListen: false,
      uiAction: mergedUiAction,
      isComplete: true,
    };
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
      this.resetState();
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

    // Automatic language detection
    const detectedLang = detectLanguage(cleanText, this.lang || "en");
    const activeLang = detectedLang || this.lang || "en";

    // ── 1. Try AI Agent Dispatcher for immediate action execution. ──
    // Only consulted for brand-new commands (idle). Mid-flow answers ("onion",
    // "500 kg", "yes") are handled by the local state machine so the server can
    // never hijack an in-progress slot-filling or confirmation.
    if (this.state === "idle") {
      try {
        const agentRes = await dispatchAgent(cleanText, { lang: this.lang });
        if (agentRes.ok && agentRes.data?.recognized && agentRes.data?.intent) {
          const intent = agentRes.data.intent;
          const payload = agentRes.data.payload || {};
          const missingFields = Array.isArray(agentRes.data.missingFields) ? agentRes.data.missingFields : [];
          const isActionOnly = Boolean(agentRes?.data?.isActionOnly);
          const uiNav = isActionOnly ? null : agentRes.data?.route;

          // Multi-turn slot filling for produce creation
          if (intent === "CREATE_PRODUCE_LISTING" || intent === INTENTS.CREATE_PRODUCE_LISTING) {
            this.intent = INTENTS.CREATE_PRODUCE_LISTING;
            this.lastIntent = intent;
            this.lastEntities = payload;
            this.slots = { ...payload };
            const uiAction = {
              ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
              scrollSection: "farmer-produce-section",
              feature: "produce",
            };
            return this.advanceSlotFilling(uiAction);
          }

          // Server-issued delete flow -> local confirmation
          if (intent === "DELETE_PRODUCE" || intent === INTENTS.DELETE_PRODUCE) {
            this.intent = INTENTS.DELETE_PRODUCE;
            this.lastIntent = intent;
            this.lastEntities = payload;
            this.slots = { ...payload };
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
            const delFn = CONFIRMATION_PROMPTS.DELETE_PRODUCE[this.lang] || CONFIRMATION_PROMPTS.DELETE_PRODUCE.en;
            const prompt = delFn(this.slots);
            this.transcriptHistory.push({ sender: "agent", text: prompt });
            return { prompt, shouldListen: true };
          }

          // Mandi lookup without a crop -> ask which crop (clarification)
          if ((intent === "CHECK_MANDI_PRICES" || intent === INTENTS.CHECK_MANDI_PRICE) && !payload.cropName) {
            this.intent = INTENTS.CHECK_MANDI_PRICE;
            this.lastIntent = intent;
            this.lastEntities = payload;
            this.slots = { ...payload };
            this.state = "collecting";
            this.currentSlot = "cropName";
            const prompt = (this.lang === "hi" ? "किस फसल का मंडी भाव जानना चाहते हैं?" : (agentRes.data?.message || SLOT_PROMPTS.mandiCrop[this.lang] || SLOT_PROMPTS.mandiCrop.en));
            this.transcriptHistory.push({ sender: "agent", text: prompt });
            return { prompt, shouldListen: true };
          }

          // Route server-recognized intents to executors
          const serverResult = await this.executeServerIntent(intent, payload);
          if (serverResult) {
            const promptMsg = buildIntentResponse(this.lang, intent, serverResult.result, payload);
            this.transcriptHistory.push({ sender: "agent", text: promptMsg });
            this.lastIntent = intent;
            this.lastEntities = payload;
            this.lastResult = serverResult.result;
            this.resetState();

            const uiAction = this.buildUiAction(intent, uiNav, serverResult, payload);

            // Invoke active section handlers if present
            const currentSec = this.appContext?.currentSection;
            const activeHandlers =
              (this.appContext?.sectionActions?.[intent.toLowerCase()]) ||
              (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
              {};

            if (intent === "BOOK_VEHICLE" && typeof activeHandlers.onBook === "function") {
              try { await activeHandlers.onBook(payload); } catch (_) {}
            } else if (intent === "SEARCH_CROPS" && typeof activeHandlers.onSearch === "function") {
              try { await activeHandlers.onSearch(payload); } catch (_) {}
            } else if (intent === "VIEW_ORDERS" && typeof activeHandlers.onFilter === "function") {
              try { await activeHandlers.onFilter(payload); } catch (_) {}
            } else if (intent === "UPDATE_PROFILE" && typeof activeHandlers.onUpdate === "function") {
              try { await activeHandlers.onUpdate(payload); } catch (_) {}
            }

            return { prompt: promptMsg, shouldListen: false, actionResult: serverResult.result, uiAction, isComplete: true };
          }
        }
      } catch (e) {
        // Silently fall through to local parser
      }
    }

    // ── 2. Local State Machine Fallback ──
    if (this.state === "idle") {
      // Check for multi-action sequences (e.g. "Logistics kholo aur gadi book karo")
      const multiParts = splitMultiActionCommands(cleanText);
      if (multiParts.length > 1) {
        return await this.processActionSequence(multiParts, activeLang);
      }

      const parsed = parseIntent(cleanText, this.lang);
      if (parsed && parsed.intent !== INTENTS.UNKNOWN) {
        this.intent = parsed.intent;
        this.slots = { ...parsed.entities };

        // Multi-turn slot-filling intents
        if (this.intent === INTENTS.CREATE_PRODUCE_LISTING) {
          const uiAction = {
            ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
            scrollSection: "farmer-produce-section",
            feature: "produce",
          };
          return this.advanceSlotFilling(uiAction);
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

      // Check universal multilingual intent parser for cross-section and action commands
      const uni = parseUniversalIntent(cleanText, this.appContext || {}, activeLang);
      if (uni && uni.action !== UNIVERSAL_ACTIONS.UNKNOWN) {
        const currentSec = this.appContext?.currentSection;
        const targetSec = uni.target || currentSec;
        const activeHandlers =
          (targetSec && this.appContext?.sectionActions?.[targetSec]) ||
          (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
          {};

        if (uni.action === UNIVERSAL_ACTIONS.NAVIGATE || uni.action === UNIVERSAL_ACTIONS.OPEN) {
          const dest = uni.route || SECTION_ROUTES[uni.target] || `/${uni.target}`;
          const needsNav = this._shouldNavigate(dest);
          if (needsNav && this.appContext?.navigate) {
            this.appContext.navigate(dest);
          }
          const prompt = formatNavigationResponse(uni.target, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return {
            prompt,
            shouldListen: false,
            uiAction: { ...(needsNav ? { navigate: dest } : {}), section: uni.target, universalAction: uni },
            isComplete: true,
          };
        }

        if (uni.action === UNIVERSAL_ACTIONS.BOOK) {
          const res = await executeBookVehicle(uni.parameters || uni.params);
          if (typeof activeHandlers.onBook === "function") {
            try { await activeHandlers.onBook(uni.parameters); } catch (_) {}
          }
          const prompt = buildIntentResponse(activeLang, "BOOK_VEHICLE", res, uni.parameters);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          const bookNav = this._shouldNavigate("/logistics/dashboard") ? "/logistics/dashboard" : undefined;
          return {
            prompt,
            shouldListen: false,
            actionResult: res,
            uiAction: { ...(bookNav ? { navigate: bookNav } : {}), feature: "backhaul", action: "book", universalAction: uni },
            isComplete: true,
          };
        }

        if (uni.action === UNIVERSAL_ACTIONS.SEARCH) {
          const res = await executeSearchCrops(uni.parameters || uni.params);
          if (typeof activeHandlers.onSearch === "function") {
            try { await activeHandlers.onSearch(uni.parameters); } catch (_) {}
          }
          const prompt = buildIntentResponse(activeLang, "SEARCH_CROPS", res, uni.parameters);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          const searchNav = this._shouldNavigate("/buyer/dashboard") ? "/buyer/dashboard" : undefined;
          return {
            prompt,
            shouldListen: false,
            actionResult: res,
            uiAction: { ...(searchNav ? { navigate: searchNav } : {}), feature: "marketplace", search: uni.parameters?.crop || uni.parameters?.query, universalAction: uni },
            isComplete: true,
          };
        }

        if (uni.action === UNIVERSAL_ACTIONS.SHOW && (uni.target === "orders" || uni.params?.filter || uni.parameters?.filter)) {
          const res = await executeViewOrders(uni.parameters || uni.params);
          if (typeof activeHandlers.onFilter === "function") {
            try { await activeHandlers.onFilter(uni.parameters); } catch (_) {}
          }
          const prompt = buildIntentResponse(activeLang, "VIEW_ORDERS", res, uni.parameters);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          const ordersNav = this._shouldNavigate("/farmer/dashboard") ? "/farmer/dashboard#orders" : undefined;
          return {
            prompt,
            shouldListen: false,
            actionResult: res,
            uiAction: { ...(ordersNav ? { navigate: ordersNav } : {}), scrollSection: "farmer-orders-section", feature: "delivery", filter: uni.parameters?.filter, universalAction: uni },
            isComplete: true,
          };
        }

        if (uni.action === UNIVERSAL_ACTIONS.UPDATE && (uni.target === "profile" || uni.params?.action === "update")) {
          const res = await executeUpdateProfile(uni.parameters || uni.params);
          if (typeof activeHandlers.onUpdate === "function") {
            try { await activeHandlers.onUpdate(uni.parameters); } catch (_) {}
          }
          const prompt = buildIntentResponse(activeLang, "UPDATE_PROFILE", res, uni.parameters);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          const profileNav = this._shouldNavigate("/farmer/dashboard") ? "/farmer/dashboard#profile" : undefined;
          return {
            prompt,
            shouldListen: false,
            actionResult: res,
            uiAction: { ...(profileNav ? { navigate: profileNav } : {}), scrollSection: "farmer-profile-section", feature: "profile", action: "update", universalAction: uni },
            isComplete: true,
          };
        }

        if (uni.action === UNIVERSAL_ACTIONS.CREATE && uni.target === "crop") {
          this.intent = INTENTS.CREATE_PRODUCE_LISTING;
          this.lastIntent = INTENTS.CREATE_PRODUCE_LISTING;
          this.slots = { ...uni.parameters };
          const uiAction = { navigate: "/farmer/crops", scrollSection: "farmer-produce-section", feature: "produce" };
          return this.advanceSlotFilling(uiAction);
        }

        if (uni.action === UNIVERSAL_ACTIONS.FILTER && typeof activeHandlers.onFilter === "function") {
          try { await activeHandlers.onFilter(uni.parameters); } catch (_) {}
          const prompt = formatFilterSortResponse("filter", uni.parameters?.filter, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: false, uiAction: { universalAction: uni }, isComplete: true };
        }

        if (uni.action === UNIVERSAL_ACTIONS.SORT && typeof activeHandlers.onSort === "function") {
          try { await activeHandlers.onSort(uni.parameters?.sort || uni.parameters?.criteria); } catch (_) {}
          const prompt = formatFilterSortResponse("sort", uni.parameters?.sort || uni.parameters?.criteria, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: false, uiAction: { universalAction: uni }, isComplete: true };
        }

        if (uni.action === UNIVERSAL_ACTIONS.SELECT && typeof activeHandlers.onSelect === "function") {
          try { await activeHandlers.onSelect(uni.parameters); } catch (_) {}
          const prompt = formatSelectionResponse(uni.parameters?.query || "item", activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: false, uiAction: { universalAction: uni }, isComplete: true };
        }
      }

      // If still unrecognized, fall through to UNKNOWN execution
      return await this.executeSingleTurn({ intent: INTENTS.UNKNOWN, entities: {} }, cleanText);
    }

    if (this.state === "collecting") {
      this.extractSlotValue(cleanText);
      return this.handleCollecting(cleanText);
    }

    if (this.state === "confirming") {
      if (parsedAffirmation === "yes") {
        this.state = "executing";
        return await this.executeAction();
      } else if (parsedAffirmation === "no") {
        const cancelMsg = CANCEL_MESSAGES[this.lang] || CANCEL_MESSAGES.en;
        this.resetState();
        this.transcriptHistory.push({ sender: "agent", text: cancelMsg });
        return { prompt: cancelMsg, shouldListen: false, isCancelled: true };
      } else {
        const clarifyMsg = this.lang === "hi"
          ? "कृपया हाँ या ना कहें। क्या आप इसकी पुष्टि करना चाहते हैं?"
          : (this.lang === "or"
            ? "ଦୟାକରି ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ। ଆପଣ ନିଶ୍ଚିତ କରିବାକୁ ଚାହାଁନ୍ତି କି?"
            : (this.lang === "mr"
              ? "कृपया होय किंवा नाही म्हणा. आपण हे निश्चित करू इच्छिता?"
              : "Please say Yes or No. Would you like to confirm this action?"));
        this.transcriptHistory.push({ sender: "agent", text: clarifyMsg });
        return { prompt: clarifyMsg, shouldListen: true, isConfirming: true, slots: { ...this.slots } };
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

    // Follow-up: "RFQ 1"/"RFQ 2"/"RFQ 3" after the nearby-requirements/offer flow
    if (prev === "SEND_OFFER" || prev === INTENTS.SEND_OFFER) {
      const rfqs = Array.isArray(this.lastResult?.rfqs) ? this.lastResult.rfqs : [];
      if (rfqs.length > 0) {
        const ordered = ["one", "two", "three"];
        let index = null;
        const num = text.match(/\brfq\s*[#:]?\s*(\d{1,3})\b/i);
        const word = text.match(/\brfq\s+(one|two|three|first|second|third)\b/i);
        if (num) index = parseInt(num[1], 10) - 1;
        else if (word) {
          const w = word[1].toLowerCase();
          index = ["one", "first"].includes(w) ? 0 : ["two", "second"].includes(w) ? 1 : 2;
        }
        if (index !== null && rfqs[index]) {
          const rfq = rfqs[index];
          this.lastIntent = null;
          this.intent = INTENTS.SEND_OFFER;
          this.slots = { rfqId: rfq.id || rfq._id, cropName: rfq.cropName };
          this.state = "collecting";
          this.currentSlot = null;
          const prompt = SLOT_PROMPTS.offerDetails[this.lang] || SLOT_PROMPTS.offerDetails.en;
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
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
        return { result: await executeCheckMandiPrice(payload.cropName, this.lang) };

      case "VIEW_MY_PRODUCE":
        return { result: await executeViewProduce() };

      case "VIEW_ORDERS":
        return { result: await executeViewOrders(payload) };

      case "BOOK_VEHICLE":
        return { result: await executeBookVehicle(payload) };

      case "SEARCH_CROPS":
        return { result: await executeSearchCrops(payload) };

      case "UPDATE_PROFILE":
        return { result: await executeUpdateProfile(payload) };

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
   *
   * CONTEXT-AWARE: the `navigate` field is only included when the user is NOT
   * already on the target page. This prevents unwanted redirects when the user
   * issues an action command within the current dashboard/section.
   */
  buildUiAction(intent, route, serverResult, payload = {}) {
    const scrollMap = {
      "CHECK_MANDI_PRICES": { scrollSection: "farmer-market-prices-section", _route: "/farmer/check-prices", feature: "market" },
      "CHECK_MANDI_PRICE": { scrollSection: "farmer-market-prices-section", _route: "/farmer/check-prices", feature: "market" },
      "VIEW_MY_PRODUCE": { scrollSection: "farmer-produce-section", _route: "/farmer/crops", feature: "produce" },
      "CREATE_PRODUCE_LISTING": { scrollSection: "farmer-produce-section", _route: "/farmer/crops", feature: "produce" },
      "DELETE_PRODUCE": { scrollSection: "farmer-produce-section", _route: "/farmer/crops", feature: "produce" },
      "VIEW_ORDERS": { scrollSection: "farmer-orders-section", _route: "/farmer/dashboard#orders", feature: "delivery", filter: payload?.filter },
      "BOOK_VEHICLE": { _route: "/logistics/dashboard", feature: "backhaul", action: "book" },
      "SEARCH_CROPS": { _route: "/buyer/dashboard", feature: "marketplace", search: payload?.cropName || payload?.crop || payload?.query },
      "UPDATE_PROFILE": { scrollSection: "farmer-profile-section", _route: "/farmer/dashboard#profile", feature: "profile", action: "update" },
      "CHECK_DELIVERY_STATUS": { scrollSection: "farmer-orders-section", feature: "delivery" },
      "NEARBY_REQUIREMENTS": { scrollSection: "farmer-requirements-section", _route: "/farmer/dashboard#requirements", feature: "requirements" },
      "SEND_OFFER": { scrollSection: "farmer-offers-section", feature: "requirements" },
      "MY_SENT_OFFERS": { scrollSection: "farmer-offers-section", feature: "requirements" },
      "FORWARD_CONTRACTS": { scrollSection: "farmer-contracts-section", _route: "/farmer/dashboard#contracts", feature: "contracts" },
      "PAYMENTS": { scrollSection: "farmer-payments-section", _route: "/farmer/dashboard#payments" },
      "VIEW_PROFILE": { scrollSection: "farmer-profile-section" },
      "LOGISTICS": { scrollSection: "farmer-logistics-section", _route: "/farmer/dashboard#logistics", feature: "delivery" },
      "RUN_QUALITY_INSPECTION": { _route: "/farmer/ai-grading", feature: "grading" },
      "MANDI_FORECAST": { _route: "/farmer/mandi-forecast", feature: "market" },
      "ASK_HELP": { scrollSection: "farmer-quick-actions-section" },
    };
    const entry = scrollMap[intent] || (route ? { _route: route, feature: route.includes("crops") ? "produce" : undefined } : {});

    // Only navigate if the target is a different page from the current one
    const result = { ...entry };
    const targetRoute = result._route;
    delete result._route;
    if (targetRoute && this._shouldNavigate(targetRoute)) {
      result.navigate = targetRoute;
    }
    return result;
  }

  extractSlotValue(text) {
    const raw = String(text || "").trim();
    if (!raw) return;

    // 1. Target specific current slot if defined
    if (this.currentSlot === "cropName") {
      const detectedCrop = extractCrop(raw);
      const cleanCrop = raw.replace(/^(?:i want to list|i want to add|list|add|sell|my|crop|produce|फसल|मेरी|जोड़ो|जोड़ें)\s+/gi, "").trim();
      this.slots.cropName = detectedCrop || cleanCrop || raw;
      return;
    }

    if (this.currentSlot === "quantity" || this.currentSlot === "unit") {
      const qtyObj = extractQuantity(raw);
      if (qtyObj) {
        if (qtyObj.quantity) this.slots.quantity = qtyObj.quantity;
        if (qtyObj.unit) this.slots.unit = qtyObj.unit;
      }
      if (!this.slots.quantity) {
        const numMatch = raw.match(/\d[\d,]*/);
        if (numMatch) {
          this.slots.quantity = parseFloat(numMatch[0].replace(/,/g, ""));
        }
      }
      if (!this.slots.unit) {
        const rawLower = raw.toLowerCase();
        if (rawLower.includes("quintal") || rawLower.includes("क्विंटल")) this.slots.unit = "quintal";
        else if (rawLower.includes("tonne") || rawLower.includes("ton") || rawLower.includes("टन")) this.slots.unit = "tonne";
        else if (rawLower.includes("kg") || rawLower.includes("kilo") || rawLower.includes("किलो")) this.slots.unit = "kg";
        else this.slots.unit = "kg";
      }
      return;
    }

    if (this.currentSlot === "expectedPrice") {
      const detectedPrice = extractPrice(raw);
      if (detectedPrice !== null) {
        this.slots.expectedPrice = detectedPrice;
      } else {
        const numMatch = raw.match(/\d[\d,]*/);
        if (numMatch) {
          this.slots.expectedPrice = parseFloat(numMatch[0].replace(/,/g, ""));
        }
      }
      return;
    }

    if (this.currentSlot === "harvestDate") {
      const date = extractDate(raw);
      if (date) this.slots.harvestDate = date;
      return;
    }

    // 2. Generic extraction if slot not isolated
    const detectedCrop = extractCrop(raw);
    if (detectedCrop && !this.slots.cropName) {
      this.slots.cropName = detectedCrop;
    }

    const qtyObj = extractQuantity(raw);
    if (qtyObj) {
      if (qtyObj.quantity && !this.slots.quantity) this.slots.quantity = qtyObj.quantity;
      if (qtyObj.unit && !this.slots.unit) this.slots.unit = qtyObj.unit;
    }

    const detectedPrice = extractPrice(raw);
    if (detectedPrice !== null && !this.slots.expectedPrice) {
      this.slots.expectedPrice = detectedPrice;
    }
  }

  advanceSlotFilling(initialUiAction = null) {
    const required = ["cropName", "quantity", "unit", "expectedPrice"];
    const uiAction = initialUiAction || { navigate: "/farmer/crops", scrollSection: "farmer-produce-section", feature: "produce" };

    if (!this.slots.harvestDate) {
      const dateVal = extractDate(this.transcriptHistory[this.transcriptHistory.length - 1]?.text || "");
      if (dateVal) this.slots.harvestDate = dateVal;
    }

    // Default unit to kg if quantity exists and unit is missing
    if (this.slots.quantity && !this.slots.unit) {
      this.slots.unit = "kg";
    }

    for (const slot of required) {
      const val = this.slots[slot];
      const isFilled = val !== undefined && val !== null && val !== "" && (slot !== "quantity" && slot !== "expectedPrice" ? true : Number(val) > 0);
      if (!isFilled) {
        this.state = "collecting";
        this.currentSlot = slot;
        const prompt = SLOT_PROMPTS[slot][this.lang] || SLOT_PROMPTS[slot].en;
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true, slotMissing: slot, uiAction, activeSlots: { ...this.slots } };
      }
    }

    this.state = "confirming";
    this.currentSlot = null;

    const confirmFn = CONFIRMATION_PROMPTS.CREATE_PRODUCE_LISTING[this.lang] || CONFIRMATION_PROMPTS.CREATE_PRODUCE_LISTING.en;
    const prompt = confirmFn(this.slots);
    this.transcriptHistory.push({ sender: "agent", text: prompt });
    return { prompt, shouldListen: true, isConfirming: true, slots: { ...this.slots }, uiAction };
  }

  /**
   * Route a collected slot answer to the right intent flow. The collecting
   * state is intent-aware so a crop answer to a mandi/delete question never
   * gets funneled into the produce-listing slot machine by mistake.
   */
  async handleCollecting(text) {
    const intent = this.intent;

    // CHECK_MANDI_PRICE: only the crop is needed; run the lookup right away.
    if (intent === INTENTS.CHECK_MANDI_PRICE) {
      if (this.slots.cropName) {
        const crop = this.slots.cropName;
        this.resetState();
        return this.executeSingleTurn(
          { intent: INTENTS.CHECK_MANDI_PRICE, entities: { cropName: crop }, lang: this.lang, confidence: "high" },
          text
        );
      }
      this.state = "collecting";
      this.currentSlot = "cropName";
      const prompt = SLOT_PROMPTS.mandiCrop[this.lang] || SLOT_PROMPTS.mandiCrop.en;
      this.transcriptHistory.push({ sender: "agent", text: prompt });
      return { prompt, shouldListen: true };
    }

    // DELETE_PRODUCE: crop collected -> confirm deletion.
    if (intent === INTENTS.DELETE_PRODUCE) {
      if (this.slots.cropName) {
        this.state = "confirming";
        this.currentSlot = null;
        const delFn = CONFIRMATION_PROMPTS.DELETE_PRODUCE[this.lang] || CONFIRMATION_PROMPTS.DELETE_PRODUCE.en;
        const prompt = delFn(this.slots);
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }
      this.state = "collecting";
      this.currentSlot = "cropName";
      const prompt = SLOT_PROMPTS.cropName[this.lang] || SLOT_PROMPTS.cropName.en;
      this.transcriptHistory.push({ sender: "agent", text: prompt });
      return { prompt, shouldListen: true };
    }

    // SEND_OFFER: collect offered price and quantity, then confirm.
    if (intent === INTENTS.SEND_OFFER) {
      if (this.slots.expectedPrice !== undefined && this.slots.offeredPrice === undefined) {
        this.slots.offeredPrice = this.slots.expectedPrice;
      }
      const price = extractPrice(text);
      if (this.slots.offeredPrice === undefined && price !== null) this.slots.offeredPrice = price;
      const qtyObj = extractQuantity(text);
      if (qtyObj && qtyObj.quantity && this.slots.quantity === undefined) {
        this.slots.quantity = qtyObj.quantity;
        if (qtyObj.unit) this.slots.unit = qtyObj.unit;
      }
      if (
        this.slots.offeredPrice !== undefined && Number(this.slots.offeredPrice) > 0 &&
        this.slots.quantity !== undefined && Number(this.slots.quantity) > 0
      ) {
        this.state = "confirming";
        this.currentSlot = null;
        const fn = CONFIRMATION_PROMPTS.SEND_OFFER[this.lang] || CONFIRMATION_PROMPTS.SEND_OFFER.en;
        const prompt = fn(this.slots);
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }
      this.state = "collecting";
      this.currentSlot = null;
      const prompt = SLOT_PROMPTS.offerDetails[this.lang] || SLOT_PROMPTS.offerDetails.en;
      this.transcriptHistory.push({ sender: "agent", text: prompt });
      return { prompt, shouldListen: true };
    }

    // UPDATE_PRODUCE: collect crop, then the field(s) to change, then confirm.
    if (intent === INTENTS.UPDATE_PRODUCE) {
      if (!this.slots.cropName && this.currentSlot === "cropName") {
        const crop = extractCrop(text);
        if (crop) this.slots.cropName = crop;
      } else if (this.currentSlot === "updateFields") {
        const qtyObj = extractQuantity(text);
        const hasUnitWord = Boolean(qtyObj && qtyObj.unit);
        const hasQuantityWord = /(?:quantity|मात्रा|परिमाण|प्रमाण)/i.test(text);
        const parsedPrice = extractPrice(text);
        if (qtyObj && qtyObj.quantity) {
          if (hasUnitWord || hasQuantityWord) {
            this.slots.quantity = qtyObj.quantity;
            if (qtyObj.unit) this.slots.unit = qtyObj.unit;
          } else if (parsedPrice === null) {
            // Bare number in an edit reply ("2600") -> the new price.
            this.slots.expectedPrice = qtyObj.quantity;
          }
        }
        if (parsedPrice !== null) this.slots.expectedPrice = parsedPrice;
      } else {
        this.extractSlotValue(text);
      }
      if (this.slots.cropName && (Number(this.slots.quantity) > 0 || Number(this.slots.expectedPrice) > 0)) {
        this.state = "confirming";
        this.currentSlot = null;
        const fn = CONFIRMATION_PROMPTS.UPDATE_PRODUCE[this.lang] || CONFIRMATION_PROMPTS.UPDATE_PRODUCE.en;
        const prompt = fn(this.slots);
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }
      if (!this.slots.cropName) {
        this.state = "collecting";
        this.currentSlot = "cropName";
        const prompt = SLOT_PROMPTS.cropName[this.lang] || SLOT_PROMPTS.cropName.en;
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }
      this.state = "collecting";
      this.currentSlot = "updateFields";
      const prompt = SLOT_PROMPTS.updateFields[this.lang] || SLOT_PROMPTS.updateFields.en;
      this.transcriptHistory.push({ sender: "agent", text: prompt });
      return { prompt, shouldListen: true };
    }

    // CREATE_PRODUCE_LISTING (and anything else): slot machine.
    return this.advanceSlotFilling();
  }

  async executeSingleTurn(parsed, cleanText) {
    this.state = "executing";
    this.lastIntent = parsed.intent;
    this.lastEntities = parsed.entities || {};
    let res = null;
    let uiAction = null;

    switch (parsed.intent) {
      case INTENTS.CHECK_MANDI_PRICE:
        if (!parsed.entities?.cropName) {
          this.intent = INTENTS.CHECK_MANDI_PRICE;
          this.lastIntent = INTENTS.CHECK_MANDI_PRICE;
          this.state = "collecting";
          this.currentSlot = "cropName";
          const prompt = SLOT_PROMPTS.mandiCrop[this.lang] || SLOT_PROMPTS.mandiCrop.en;
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
        res = await executeCheckMandiPrice(parsed.entities.cropName, this.lang);
        uiAction = {
          scrollSection: "farmer-market-prices-section",
          ...(this._shouldNavigate("/farmer/check-prices") ? { navigate: "/farmer/check-prices" } : {}),
        };
        break;

      case INTENTS.VIEW_MY_PRODUCE:
        res = await executeViewProduce();
        uiAction = {
          scrollSection: "farmer-produce-section",
          ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
          feature: "produce",
        };
        break;

      case INTENTS.VIEW_ORDERS: {
        res = await executeViewOrders(parsed.entities);
        const currentSec = this.appContext?.currentSection;
        const activeHandlers =
          (this.appContext?.sectionActions?.orders) ||
          (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
          {};
        if (typeof activeHandlers.onFilter === "function") {
          try { await activeHandlers.onFilter(parsed.entities); } catch (_) {}
        }
        uiAction = {
          scrollSection: "farmer-orders-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#orders" } : {}),
          feature: "delivery",
          filter: parsed.entities?.filter,
        };
        break;
      }

      case INTENTS.ORDER_DETAILS:
        res = await executeOrderDetails(parsed.entities?.orderId, parsed.entities?.orderIndex);
        uiAction = {
          scrollSection: "farmer-orders-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#orders" } : {}),
          feature: "orders",
          detail: true,
        };
        break;

      case INTENTS.UPDATE_PRODUCE: {
        const cropName = parsed.entities?.cropName;
        this.intent = INTENTS.UPDATE_PRODUCE;
        this.slots = {
          cropName,
          quantity: parsed.entities?.quantity,
          unit: parsed.entities?.unit,
          expectedPrice: parsed.entities?.expectedPrice,
        };
        if (!cropName) {
          this.state = "collecting";
          this.currentSlot = "cropName";
          const prompt = SLOT_PROMPTS.cropName[this.lang] || SLOT_PROMPTS.cropName.en;
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
        const hasChange = Number(this.slots.quantity) > 0 || Number(this.slots.expectedPrice) > 0;
        if (hasChange) {
          this.state = "confirming";
          this.currentSlot = null;
          const fn = CONFIRMATION_PROMPTS.UPDATE_PRODUCE[this.lang] || CONFIRMATION_PROMPTS.UPDATE_PRODUCE.en;
          const prompt = fn(this.slots);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          return { prompt, shouldListen: true };
        }
        this.state = "collecting";
        this.currentSlot = "updateFields";
        const prompt = SLOT_PROMPTS.updateFields[this.lang] || SLOT_PROMPTS.updateFields.en;
        this.transcriptHistory.push({ sender: "agent", text: prompt });
        return { prompt, shouldListen: true };
      }

      case INTENTS.BOOK_VEHICLE: {
        res = await executeBookVehicle(parsed.entities);
        const currentSec = this.appContext?.currentSection;
        const activeHandlers =
          (this.appContext?.sectionActions?.logistics) ||
          (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
          {};
        if (typeof activeHandlers.onBook === "function") {
          try { await activeHandlers.onBook(parsed.entities); } catch (_) {}
        }
        uiAction = {
          ...(this._shouldNavigate("/logistics/dashboard") ? { navigate: "/logistics/dashboard" } : {}),
          feature: "backhaul",
          action: "book",
        };
        break;
      }

      case INTENTS.SEARCH_CROPS: {
        res = await executeSearchCrops(parsed.entities);
        const currentSec = this.appContext?.currentSection;
        const activeHandlers =
          (this.appContext?.sectionActions?.marketplace) ||
          (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
          {};
        if (typeof activeHandlers.onSearch === "function") {
          try { await activeHandlers.onSearch(parsed.entities); } catch (_) {}
        }
        uiAction = {
          ...(this._shouldNavigate("/buyer/dashboard") ? { navigate: "/buyer/dashboard" } : {}),
          feature: "marketplace",
          search: parsed.entities?.crop || parsed.entities?.query,
        };
        break;
      }

      case INTENTS.UPDATE_PROFILE: {
        res = await executeUpdateProfile(parsed.entities);
        const currentSec = this.appContext?.currentSection;
        const activeHandlers =
          (this.appContext?.sectionActions?.profile) ||
          (currentSec && this.appContext?.sectionActions?.[currentSec]) ||
          {};
        if (typeof activeHandlers.onUpdate === "function") {
          try { await activeHandlers.onUpdate(parsed.entities); } catch (_) {}
        }
        uiAction = {
          scrollSection: "farmer-profile-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#profile" } : {}),
          feature: "profile",
          action: "update",
        };
        break;
      }

      case INTENTS.CHECK_DELIVERY_STATUS:
        res = await executeCheckDeliveryStatus(parsed.entities?.orderId);
        uiAction = { scrollSection: "farmer-orders-section", feature: "delivery" };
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
        uiAction = {
          scrollSection: "farmer-requirements-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#requirements" } : {}),
          feature: "requirements",
        };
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
        uiAction = {
          scrollSection: "farmer-contracts-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#contracts" } : {}),
          feature: "contracts",
        };
        break;

      case INTENTS.PAYMENTS:
        res = await executePayments();
        uiAction = {
          scrollSection: "farmer-payments-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#payments" } : {}),
        };
        break;

      case INTENTS.LOGISTICS:
        res = await executeLogistics();
        uiAction = {
          scrollSection: "farmer-logistics-section",
          ...(this._shouldNavigate("/farmer/dashboard") ? { navigate: "/farmer/dashboard#logistics" } : {}),
        };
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
        uiAction = { ...(this._shouldNavigate("/farmer/ai-grading") ? { navigate: "/farmer/ai-grading" } : {}) };
        break;

      case INTENTS.MANDI_FORECAST:
        res = { ok: true, message: "Opening AI Mandi Forecast & Selling Advisor." };
        uiAction = { ...(this._shouldNavigate("/farmer/mandi-forecast") ? { navigate: "/farmer/mandi-forecast" } : {}) };
        break;

      default: {
        const detectedLang = detectLanguage(cleanText, this.lang || "en");
        const activeLang = detectedLang || this.lang || "en";

        // Multi-action chained command detection (e.g. "Logistics kholo aur available trucks dikhao")
        const multiCommands = splitMultiActionCommands(cleanText);
        if (multiCommands.length > 1) {
          return await this.processActionSequence(multiCommands, activeLang);
        }

        const universal = parseUniversalIntent(cleanText, this.appContext || {}, activeLang);

        if (universal.action === UNIVERSAL_ACTIONS.NAVIGATE) {
          const targetSection = universal.target;
          const prompt = formatNavigationResponse(targetSection, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          const navRoute = SECTION_ROUTES[targetSection] || `/${targetSection}`;
          const isDashboardHash = navRoute.includes("#");
          const hashPart = isDashboardHash ? navRoute.split("#")[1] : null;
          const pageRoute = isDashboardHash ? navRoute.split("#")[0] : navRoute;
          const needsNav = this._shouldNavigate(pageRoute);
          uiAction = {
            ...(needsNav ? { navigate: pageRoute } : {}),
            scrollSection: hashPart ? `farmer-${hashPart}-section` : undefined,
            section: targetSection,
            universalAction: universal,
          };
          this.lastIntent = "NAVIGATE";
          this.lastEntities = { section: targetSection };
          this.resetState();
          return { prompt, shouldListen: false, uiAction, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.SELECT) {
          const prompt = formatSelectionResponse(universal.target, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          uiAction = {
            universalAction: universal,
            selectionIndex: universal.parameters?.selectionIndex ?? 0,
            target: universal.target,
          };
          this.resetState();
          return { prompt, shouldListen: false, uiAction, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.BOOK) {
          const prompt = formatBookingResponse(universal.target, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          uiAction = {
            universalAction: universal,
            isBooking: true,
            target: universal.target,
            parameters: universal.parameters,
          };
          this.resetState();
          return { prompt, shouldListen: false, uiAction, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.SORT) {
          const prompt = formatFilterSortResponse("sort", universal.parameters?.criteria, activeLang);
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          uiAction = {
            universalAction: universal,
            sortCriteria: universal.parameters?.criteria,
          };
          this.resetState();
          return { prompt, shouldListen: false, uiAction, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.FILTER) {
          const prompt = formatFilterSortResponse(
            "filter",
            universal.parameters?.vehicleType || universal.parameters?.status || "results",
            activeLang
          );
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          uiAction = {
            universalAction: universal,
            filterParameters: universal.parameters,
          };
          this.resetState();
          return { prompt, shouldListen: false, uiAction, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.GO_BACK) {
          const prompt = activeLang === "hi" ? "पीछे जा रहे हैं।" : "Going back.";
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          this.resetState();
          return { prompt, shouldListen: false, uiAction: { goBack: true }, isComplete: true };
        }

        if (universal.action === UNIVERSAL_ACTIONS.GO_HOME) {
          const prompt = activeLang === "hi" ? "होम पेज खोल रहा हूँ।" : "Opening home.";
          this.transcriptHistory.push({ sender: "agent", text: prompt });
          this.resetState();
          return {
            prompt,
            shouldListen: false,
            uiAction: { ...(this._shouldNavigate("/") ? { navigate: "/" } : {}) },
            isComplete: true,
          };
        }

        res = await executeAskAI(cleanText);
        break;
      }
    }

    // Render structured results through the localized builder so the user hears
    // the real data (RFQ lists, produce, orders, payments), never a canned text.
    const structuredIntents = [
      INTENTS.VIEW_MY_PRODUCE,
      INTENTS.VIEW_ORDERS,
      INTENTS.ORDER_DETAILS,
      INTENTS.CHECK_DELIVERY_STATUS,
      INTENTS.NEARBY_REQUIREMENTS,
      INTENTS.SEND_OFFER,
      INTENTS.MY_SENT_OFFERS,
      INTENTS.FORWARD_CONTRACTS,
      INTENTS.PAYMENTS,
      INTENTS.VIEW_PROFILE,
      INTENTS.LOGISTICS,
      INTENTS.BOOK_VEHICLE,
      INTENTS.SEARCH_CROPS,
      INTENTS.UPDATE_PROFILE,
      INTENTS.UPDATE_PRODUCE,
    ];
    let promptText = null;
    if (structuredIntents.includes(parsed.intent)) {
      promptText = buildIntentResponse(this.lang, parsed.intent, res, parsed.entities || {});
    }
    if (!promptText) {
      if (this.lang === "hi" && (!res || !res.reply || !res.ok)) {
        promptText = "मैं आपकी मदद कर सकता हूँ। क्या आप फसल जोड़ना, अपनी फसल देखना, मंडी भाव देखना, ऑर्डर या डिलीवरी की जानकारी चाहते हैं?";
      } else {
        promptText = res?.reply || res?.message || failureText(this.lang, res);
      }
    }
    this.transcriptHistory.push({ sender: "agent", text: promptText });
    this.lastResult = res;
    const finalResult = { prompt: promptText, shouldListen: false, actionResult: res, uiAction, isComplete: true };
    this.resetState();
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
      });
      uiAction = {
        scrollSection: "farmer-produce-section",
        ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
        feature: "produce",
        refreshProduce: true,
      };
    } else if (this.intent === INTENTS.DELETE_PRODUCE) {
      res = await executeDeleteProduce(this.slots.cropName);
      uiAction = {
        scrollSection: "farmer-produce-section",
        ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
        feature: "produce",
        refreshProduce: true,
      };
    } else if (this.intent === INTENTS.SEND_OFFER) {
      res = await executeSendOffer({
        rfqId: this.slots.rfqId,
        offeredPrice: Number(this.slots.offeredPrice),
        quantity: Number(this.slots.quantity),
        unit: this.slots.unit || "kg",
      });
      uiAction = { scrollSection: "farmer-offers-section", feature: "requirements", refreshOffers: true };
    } else if (this.intent === INTENTS.UPDATE_PRODUCE) {
      res = await executeUpdateProduce(this.slots.cropName, {
        quantity: this.slots.quantity != null ? Number(this.slots.quantity) : undefined,
        unit: this.slots.unit,
        expectedPrice: this.slots.expectedPrice != null ? Number(this.slots.expectedPrice) : undefined,
      });
      uiAction = {
        scrollSection: "farmer-produce-section",
        ...(this._shouldNavigate("/farmer/crops") ? { navigate: "/farmer/crops" } : {}),
        feature: "produce",
        refreshProduce: true,
      };
    }

    const responseMsg = buildIntentResponse(this.lang, this.intent, res, this.slots) ||
      (res?.ok
        ? (this.lang === "hi" ? "आपकी फसल सफलतापूर्वक लिस्ट कर दी गई है!" : "Your produce listing was created successfully!")
        : (this.lang === "hi" ? "क्षमा करें, लिस्टिंग नहीं बन सकी।" : "Sorry, could not complete the listing."));

    this.transcriptHistory.push({ sender: "agent", text: responseMsg });
    const finalResult = { prompt: responseMsg, shouldListen: false, actionResult: res, uiAction, isComplete: true };
    this.resetState();
    return finalResult;
  }
}

export { VoiceAgentSession as VoiceAgentEngine };
export default VoiceAgentSession;
