/**
 * Basic farmer voice intent detection.
 *
 * Converts recognized speech text into one of a small set of farmer intents:
 *   check_price, list_produce, view_orders, track_order, payment_status, unknown
 *
 * Matching is intentionally simple and reliable: recognized text is normalized
 * (lowercased, punctuation removed, extra whitespace collapsed) and then
 * checked against a set of keywords for each intent and each supported
 * language (English, Hindi, Odia, Marathi).
 *
 * No external AI API is used yet.
 */

const INTENTS = [
  "check_price",
  "list_produce",
  "view_orders",
  "track_order",
  "payment_status",
  "unknown",
];

const KEYWORDS = {
  en: {
    check_price: ["price", "cost", "rate", "market price", "what is the price"],
    list_produce: ["my produce", "list produce", "what produce", "my crops", "my products"],
    view_orders: ["orders", "my order", "order status", "order list"],
    track_order: ["track order", "track my order", "where is my order", "delivery status", "track"],
    payment_status: ["payment", "payment status", "paid", "my payment", "money"],
  },
  hi: {
    check_price: ["भाव", "कीमत", "दाम", "भाव क्या", "रेट"],
    list_produce: ["मेरी उपज", "उपज की सूची", "मेरी फसलें", "क्या उपज"],
    view_orders: ["ऑर्डर", "मेरे ऑर्डर", "ऑर्डर की स्थिति", "ऑर्डर की सूची"],
    track_order: ["ऑर्डर ट्रैक", "मेरा ऑर्डर कहाँ", "डिलीवरी", "ट्रैक"],
    payment_status: ["भुगतान", "भुगतान की स्थिति", "पैसे", "मेरा भुगतान"],
  },
  or: {
    check_price: ["ମୂଲ୍ୟ", "ଭାଉ", "ଦର", "ରେଟ", "କେତେ ଦର"],
    list_produce: ["ମୋର ଉତ୍ପାଦ", "ଉତ୍ପାଦ ତାଲିକା", "ମୋର ଫସଲ", "ମୋର ଚାଷ"],
    view_orders: ["ଅର୍ଡର", "ମୋର ଅର୍ଡର", "ଅର୍ଡର ସ୍ଥିତି", "ଅର୍ଡର ତାଲିକା"],
    track_order: ["ଅର୍ଡର ଟ୍ରାକ", "ମୋର ଅର୍ଡର କେଉଁଠି", "ଡେଲିଭରି", "ଟ୍ରାକ"],
    payment_status: ["ଭୁକ୍ତାନ", "ଭୁକ୍ତାନ ସ୍ଥିତି", "ଟଙ୍କା", "ମୋର ଭୁକ୍ତାନ"],
  },
  mr: {
    check_price: ["भाव", "किंमत", "दर", "रेट", "भाव किती"],
    list_produce: ["माझे उत्पादन", "उत्पादन यादी", "माझी पिके", "माझ्या फसल"],
    view_orders: ["ऑर्डर", "माझे ऑर्डर", "ऑर्डर स्थिती", "ऑर्डर यादी"],
    track_order: ["ऑर्डर ट्रॅक", "माझा ऑर्डर कुठे", "डिलिव्हरी", "ट्रॅक"],
    payment_status: ["पेमेंट", "पेमेंट स्थिती", "पैसे", "माझे पेमेंट"],
  },
};

/**
 * Normalize recognized speech text before matching.
 * - lowercase (affects Latin script)
 * - remove punctuation
 * - collapse whitespace
 */
export function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[.,!?;:"'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detect the farmer intent from recognized text for the given language code.
 * Returns one of the INTENTS values. Falls back to "unknown".
 */
export function matchIntent(text, language) {
  const normalized = normalizeText(text);
  if (!normalized) {
    return "unknown";
  }

  const langTable = KEYWORDS[language] || KEYWORDS.en;
  let best = "unknown";
  let bestScore = 0;

  for (const intent of INTENTS) {
    if (intent === "unknown") continue;
    const keywords = langTable[intent] || [];
    let score = 0;
    for (const keyword of keywords) {
      if (normalized.includes(normalizeText(keyword))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }

  return best;
}

export { INTENTS };
