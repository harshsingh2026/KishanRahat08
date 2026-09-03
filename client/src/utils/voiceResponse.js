/**
 * Voice Assistant response message builder.
 *
 * Maps an action result to a clear, human-readable response text in the
 * farmer's selected language.
 */

import { ACTION_STATUS } from "./voiceActions.js";

const HELP_TEXTS = {
  en: "I can help you check mandi prices, manage produce listings, track orders and deliveries, view your profile, or answer farming questions. What would you like to do?",
  hi: "मैं मंडी भाव देखने, फसल लिस्टिंग करने, ऑर्डर व डिलीवरी ट्रैक करने, प्रोफाइल देखने और खेती से जुड़े सवालों के जवाब देने में आपकी मदद कर सकता हूँ। आप क्या करना चाहते हैं?",
  or: "ମୁଁ ମଣ୍ଡି ଦର ଦେଖିବା, ଫସଲ ଲିଷ୍ଟିଂ କରିବା, ଅର୍ଡର ଓ ଡେଲିଭରି ଟ୍ରାକ କରିବା, ପ୍ରୋଫାଇଲ୍ ଦେଖିବା ଏବଂ କୃଷି ପ୍ରଶ୍ନର ଉତ୍ତର ଦେବାରେ ସାହାଯ୍ୟ କରିପାରିବି। ଆପଣ କଣ କରିବାକୁ ଚାହାଁନ୍ତି?",
  mr: "मी बाजार भाव तपासणे, पीक नोंदणी करणे, ऑर्डर आणि डिलिव्हरी ट्रॅक करणे, प्रोफाइल पाहणे आणि शेतीविषयक प्रश्नांची उत्तरे देण्यात मदत करू शकतो. तुम्हाला काय करायचे आहे?",
};

const ORDERS_TEXTS = {
  en: "Here are your current orders. You have 3 active orders in progress.",
  hi: "यहाँ आपके वर्तमान ऑर्डर हैं। आपके 3 ऑर्डर प्रगति पर हैं।",
  or: "ଏଠାରେ ଆପଣଙ୍କର ବର୍ତ୍ତମାନର ଅର୍ଡରଗୁଡିକ ଅଛି। ଆପଣଙ୍କର ୩ଟି ଅର୍ଡର ଚାଲୁଅଛି।",
  mr: "येथे तुमच्या सध्याच्या ऑर्डर्स आहेत. तुमच्या ३ ऑर्डर्स प्रगतीपथावर आहेत.",
};

const DELIVERY_TEXTS = {
  en: "Your delivery for order ORD-1038 (Tomato) is in transit. Estimated delivery is tomorrow.",
  hi: "आपके ऑर्डर ORD-1038 (टमाटर) की डिलीवरी रास्ते में है। अनुमानित डिलीवरी कल होगी।",
  or: "ଆପଣଙ୍କ ଅର୍ଡର ORD-1038 (ଟମାଟୋ) ଡେଲିଭରି ରାସ୍ତାରେ ଅଛି। ଆସନ୍ତାକାଲି ପହଞ୍ଚିବ।",
  mr: "तुमच्या ऑर्डर ORD-1038 (टोमॅटो) ची डिलिव्हरी मार्गावर आहे. उद्या डिलिव्हर होण्याची अपेक्षा आहे.",
};

const PROFILE_TEXTS = {
  en: "Here is your profile information.",
  hi: "यहाँ आपकी प्रोफाइल की जानकारी है।",
  or: "ଏଠାରେ ଆପଣଙ୍କର ପ୍ରୋଫାଇଲ୍ ବିବରଣୀ ଅଛି।",
  mr: "येथे तुमची प्रोफाइल माहिती आहे.",
};

const ASK_CROP_TEXTS = {
  en: "Which crop's mandi price would you like to check?",
  hi: "आप किस फसल का मंडी भाव देखना चाहते हैं?",
  or: "ଆପଣ କେଉଁ ଫସଲର ମଣ୍ଡି ଦର ଜାଣିବାକୁ ଚାହୁଁଛନ୍ତି?",
  mr: "तुम्हाला कोणत्या पिकाचा बाजार भाव पहायचा आहे?",
};

/**
 * Build a human-readable response for an action result.
 */
export function buildResponse(result, meta = {}, tr, lang = "en") {
  if (!result) {
    return null;
  }

  if (meta.askCrop || result.missingCrop) {
    return ASK_CROP_TEXTS[lang] || ASK_CROP_TEXTS.en;
  }

  if (meta.intent === "ASK_HELP" || result.isHelp) {
    return HELP_TEXTS[lang] || HELP_TEXTS.en;
  }

  if (meta.intent === "VIEW_ORDERS" || result.orders) {
    return ORDERS_TEXTS[lang] || ORDERS_TEXTS.en;
  }

  if (meta.intent === "CHECK_DELIVERY_STATUS" || result.delivery) {
    return DELIVERY_TEXTS[lang] || DELIVERY_TEXTS.en;
  }

  if (meta.intent === "VIEW_PROFILE") {
    if (result.user) {
      const u = result.user;
      if (lang === "hi") return `आपकी प्रोफाइल: ${u.name}, स्थान: ${u.location || "दर्ज नहीं"}, मोबाइल: ${u.mobile}।`;
      if (lang === "or") return `ଆପଣଙ୍କ ପ୍ରୋଫାଇଲ୍: ${u.name}, ସ୍ଥାନ: ${u.location || "ଦିଆଯାଇନାହିଁ"}, ମୋବାଇଲ୍: ${u.mobile}।`;
      if (lang === "mr") return `तुमची प्रोफाइल: ${u.name}, ठिकाण: ${u.location || "नोंदवलेले नाही"}, मोबाईल: ${u.mobile}.`;
      return `Your profile: ${u.name}, Location: ${u.location || "Not set"}, Mobile: ${u.mobile}.`;
    }
    return PROFILE_TEXTS[lang] || PROFILE_TEXTS.en;
  }

  switch (result.kind) {
    case "success":
      if (result.reply) {
        return result.reply;
      }
      if (meta.intent === "CREATE_PRODUCE_LISTING") {
        return tr("voiceCreateSuccessMsg", {
          cropName: meta.cropName || "",
          quantity: meta.quantity ?? "",
          unit: meta.unit || "",
        });
      }
      if (Array.isArray(result.produce)) {
        if (result.produce.length === 0) {
          return tr("voiceViewProduceEmpty");
        }
        return tr("voiceViewProduceCount", { count: String(result.produce.length) });
      }
      return tr("voiceCreateSuccess");

    case "not_available":
      if (result.error === "ai_not_configured") {
        return tr("voiceAiNotConfigured");
      }
      return meta.intent === "CHECK_DELIVERY_STATUS"
        ? tr("voiceDeliveryNotAvailable")
        : tr("voiceMandiNotConnected");

    case "unauthorized":
      return tr("voiceAuthRequired");

    case "incomplete":
      return tr("voiceCreateIncomplete");

    case "error":
      return tr("voiceAiError");

    default:
      return null;
  }
}

export { ACTION_STATUS };
