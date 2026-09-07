/**
 * Universal Multilingual Intent Parser for KisanRahat.
 *
 * Provides a language-independent action architecture:
 *   NAVIGATE, OPEN, SEARCH, FILTER, SORT, SELECT, SHOW,
 *   CREATE, UPDATE, DELETE, SUBMIT, BOOK, CANCEL, CONFIRM,
 *   GO_BACK, GO_HOME
 *
 * Supports English, Hindi, Hinglish, Odia, Bengali, Marathi,
 * Tamil, Telugu, Gujarati, Punjabi, Kannada, and Malayalam.
 */

import { detectLanguage } from "./languageDetector.js";
import { extractCrop, extractQuantity, extractPrice } from "./intentParser.js";

export const UNIVERSAL_ACTIONS = {
  NAVIGATE: "NAVIGATE",
  OPEN: "OPEN",
  SEARCH: "SEARCH",
  FILTER: "FILTER",
  SORT: "SORT",
  SELECT: "SELECT",
  SHOW: "SHOW",
  CREATE: "CREATE",
  UPDATE: "UPDATE",
  DELETE: "DELETE",
  SUBMIT: "SUBMIT",
  BOOK: "BOOK",
  CANCEL: "CANCEL",
  CONFIRM: "CONFIRM",
  CLARIFY: "CLARIFY",
  GO_BACK: "GO_BACK",
  GO_HOME: "GO_HOME",
  UNKNOWN: "UNKNOWN",
};

export const ROUTE_SECTION_MAP = {
  "/": "home",
  "/farmer": "farmer_dashboard",
  "/farmer/dashboard": "farmer_dashboard",
  "/farmer/crops": "crops",
  "/farmer/ai-grading": "quality_inspection",
  "/farmer/check-prices": "marketplace",
  "/farmer/mandi-forecast": "weather",
  "/buyer": "marketplace",
  "/buyer/dashboard": "marketplace",
  "/retailer": "retailer_dashboard",
  "/retailer/dashboard": "retailer_dashboard",
  "/logistics": "logistics",
  "/logistics/dashboard": "logistics",
  "/admin": "admin",
  "/admin/dashboard": "admin",
};

export const SECTION_ROUTES = {
  logistics: "/logistics/dashboard",
  marketplace: "/buyer/dashboard",
  crops: "/farmer/crops",
  orders: "/farmer/dashboard#orders",
  profile: "/farmer/dashboard#profile",
  wallet: "/farmer/dashboard#payments",
  weather: "/farmer/mandi-forecast",
  quality_inspection: "/farmer/ai-grading",
  requirements: "/farmer/dashboard#requirements",
  contracts: "/farmer/dashboard#contracts",
  dashboard: "/farmer/dashboard",
  home: "/",
};

// Section navigation targets and their known aliases across languages & Hinglish
const SECTION_TARGETS = {
  logistics: [
    "logistics", "transport", "transportation", "shipping", "delivery", "vehicle", "vehicles",
    "truck", "trucks", "लॉजिस्टिक्स", "ट्रांसपोर्ट", "परिवहन", "शिपिंग", "डिलीवरी", "गाड़ी",
    "लॉजिस्टिक्स खोलो", "logistics kholo", "ଲଜିଷ୍ଟିକ୍ସ", "পৰিবহন", "লজিস্টিক্স", "वाहतूक",
    "లాజిస్టిక్స్", "லாஜிஸ்டிக்ஸ்", "વાહનવ્યવહાર", "ਲੌਜਿਸਟਿਕਸ", "ಸಾರಿಗೆ", "ഗതാഗതം"
  ],
  marketplace: [
    "marketplace", "market", "bazaar", "bazar", "mandi", "wholesale", "buyer", "buyers",
    "मार्केटप्लेस", "बाजार", "बाज़ार", "मंडी", "दुकान", "खरीदार", "মার্কেটপ্লেস", "बाजार",
    "ମାର୍କେଟପ୍ଲେସ", "ମଣ୍ଡି", "ବଜାର", "சந்தை", "మార్కెట్", "બજાર", "ਮਾਰਕੀਟ", "ಮಾರುಕಟ್ಟೆ", "ചന്ത"
  ],
  crops: [
    "crop", "crops", "produce", "produce listing", "my crops", "my produce", "harvest",
    "फसल", "फसलें", "उपज", "मेरी फसल", "मेरी फसलें", "उत्पाद", "পণ্য", "ফসল", "ପ୍ରଡ୍ୟୁସ",
    "ଫସଲ", "ପିକ", "பயிர்கள்", "పంటలు", "પાક", "ਫ਼ਸਲ", "ಬೆಳೆಗಳು", "വിളകൾ"
  ],
  orders: [
    "order", "orders", "my orders", "order status", "shipment tracking",
    "ऑर्डर", "आदेश", "मेरे ऑर्डर", "ଅର୍ଡର", "অর্ডার", "ऑर्डर्स", "ஆர்டர்கள்", "ఆర్డర్లు",
    "ઓર્ડર", "ਆਰਡਰ", "ಆರ್ಡರ್ಗಳು", "ഓർഡറുകൾ"
  ],
  profile: [
    "profile", "my profile", "account", "settings", "my details",
    "प्रोफाइल", "मेरी प्रोफाइल", "खाता", "विवरण", "ପ୍ରୋଫାଇଲ", "প্রোফাইল", "खाते",
    "சுயவிவரம்", "சுயவிவரத்தை", "சுயவிவரத்தைத்", "ప్రొఫైల్", "પ્રોફાઇલ", "ਪ੍ਰੋਫਾਈਲ", "ಪ್ರೊಫೈಲ್", "പ്രൊഫൈൽ"
  ],
  wallet: [
    "wallet", "payment", "payments", "transactions", "money", "balance",
    "वॉलेट", "पेमेंट", "भुगतान", "पैसे", "लेनदेन", "ওয়ালেট", "ଟଙ୍କା", "ପେମେଣ୍ଟ",
    "वॉलेट", "பணம்", "వాలెట్", "વોલેટ", "ਵਾਲਿਟ", "ವಾಲೆಟ್", "വാലറ്റ്"
  ],
  weather: [
    "weather", "forecast", "mandi forecast", "climate", "rain",
    "मौसम", "पूर्वानुमान", "मंडी पूर्वानुमान", "मौसम की जानकारी", "আবহাওয়া",
    "ପାଣିପାଗ", "हवामान", "வானிலை", "వాతావరణం", "હવામાન", "ਮੌਸਮ", "ಹವಾಮಾನ", "കാലാവസ്ഥ"
  ],
  quality_inspection: [
    "quality", "grading", "ai grading", "inspection", "ai quality", "quality check",
    "क्वालिटी", "ग्रेडिंग", "गुणवत्ता", "जांच", "ফসল গ্রেডিং", "ଗୁଣବତ୍ତା", "तपासणी"
  ],
  requirements: [
    "rfq", "requirements", "demands", "buyer needs", "buyer requirements",
    "जरूरतें", "मांग", "खरीदार जरूरत", "চাহিদা", "ଆବଶ୍ୟକତା", "गरजा"
  ],
  contracts: [
    "contracts", "forward contracts", "agreements",
    "कॉन्ट्रैक्ट", "अनुबंध", "समझौता", "চুক্তি", "ଚୁକ୍ତି", "करार"
  ]
};

// Natural action verb triggers (multilingual & Hinglish)
const VERBS = {
  NAVIGATE: [
    "open", "go to", "navigate to", "take me to", "visit",
    "kholo", "khol", "kholiye", "chalo", "le chalo", "jao",
    "खोलो", "खोलें", "चलें", "ले चलो", "जाओ",
    "ଖୋଲ", "ଖୋଲନ୍ତୁ", "খুলুন", "খোলো", "उघडा",
    "திற", "திறக்கவும்", "తెరవండి", "ખોલો", "ਖੋਲ੍ਹੋ", "ತೆರೆ", "ತೆರೆಯಿರಿ", "തുറക്കുക"
  ],
  SHOW: [
    "show", "view", "display", "list", "see",
    "dikhao", "dekho", "batao", "dikhaye", "dikha do",
    "दिखाओ", "दिखाइए", "बताओ", "सूची", "ਦੇਖੋ", "দেখান", "ଦେଖାଅ", "दाखवा", "காட்டு", "చూపించు"
  ],
  SEARCH: [
    "search", "find", "look for",
    "dhundo", "search karo", "khojo", "dekho",
    "ढूंढो", "खोजो", "सर्च करो", "ଖୋଜ", "খুঁজুন", "शोधा", "தேடு", "వెతకండి"
  ],
  FILTER: [
    "filter", "only", "filter by",
    "chano", "filter karo", "sirf", "keval",
    "फ़िल्टर", "सिर्फ", "केवल", "ଫିଲ୍ଟର", "ফিল্টার", "फिल्टर", "வடிகட்டு", "ఫిల్టర్"
  ],
  SORT: [
    "sort", "sort by", "order by",
    "sort karo", "kram me", "saste se mehnga",
    "क्रमबद्ध", "सॉर्ट करो", "सॉर्ट", "வரிசைப்படுத்து", "క్రమబద్ధీకరించు"
  ],
  SELECT: [
    "select", "choose", "pick",
    "chuno", "select karo", "ye wala", "yeh wala", "isko", "use",
    "चुनो", "चुनें", "चुना", "সিলেক্ট", "ବାଛ", "निवडा", "தேர்ந்தெடு", "ఎంచుకోండి"
  ],
  BOOK: [
    "book", "reserve", "order", "hire",
    "book karo", "booking karo", "le lo", "gadi book karo", "book it",
    "बुक करो", "बुक करें", "आरक्षित", "বুক করো", "ବୁକ କର", "बुक करा", "புக் செய்", "బుక్ చేయండి"
  ],
  UPDATE: [
    "update", "edit", "change", "modify",
    "update karo", "badlo", "change karo", "edit karo",
    "अपडेट", "अपडेट करो", "बदलो", "संशोधन", "बदला", "सोजा", "ସୋଧ"
  ],
  CREATE: [
    "add", "create", "new", "insert", "sell",
    "jodo", "add karo", "naya", "nayi", "banao", "becho",
    "जोड़ो", "जोड़ें", "नया", "नई", "बनाओ", "बेचो", "ଯୋଡ଼", "যোগ করো", "जोडा"
  ],
  DELETE: [
    "delete", "remove", "cancel", "clear",
    "hatao", "delete karo", "hata do", "nikalo",
    "हटाओ", "हटाएं", "डिलीट", "हटा दो", "ହଟାଅ", "মুছে ফেলো", "हटवा", "நீக்கு", "తొలగించు"
  ],
  CONFIRM: [
    "confirm", "yes", "proceed", "continue", "okay", "ok",
    "haan", "theek hai", "sahi hai", "pakka",
    "हाँ", "पुष्टि", "ठीक है", "হাঁ", "ହଁ", "होय", "சரி", "అవును", "હા", "ਹਾਂ", "ಹೌದು", "അതെ"
  ],
  CANCEL: [
    "cancel", "no", "stop", "abort", "nevermind",
    "nahi", "mat karo", "roko", "ruko", "cancel karo",
    "नहीं", "रद्द", "रद्द करो", "रोको", "रुकिए", "ନା", "না", "नाही", "இல்லை", "వద్దు", "ના", "ਨਹੀਂ"
  ],
  GO_BACK: [
    "back", "go back", "previous", "return",
    "wapas", "peeche", "piche chalo", "back jao",
    "वापस", "पीछे", "পাছে", "ପଛକୁ", "मागे", "பின்னால்", "వెనుకకు"
  ],
  GO_HOME: [
    "home", "main page", "go home", "dashboard",
    "home pe chalo", "main screen",
    "होम", "मुख्य पृष्ठ", "ড্যাশবোর্ড", "ମୁଖ୍ୟ ପୃଷ୍ଠା"
  ]
};

// Multi-action conjunctions across Indian languages + English
const CONJUNCTIONS = [
  " and then ", " and ", " aur ", " or ", " aur fir ", " fir ", " then ",
  " और फिर ", " और ", " एवं ", " तथा ", " फिर ",
  " ଆଉ ", " ଏବଂ ", " ପରେ ",
  " এবং ", " আর ", " তারপর ",
  " आणि ", " मग ", " नंतर ",
  " மற்றும் ", " பிறகு ",
  " మరియు ", " తర్వాత ",
  " અને ", " પછી ",
  " ਅਤੇ ", " ਫਿਰ "
];

/**
 * Split a complex command into sequential action phrases.
 * e.g. "Logistics kholo aur available trucks dikhao" -> ["Logistics kholo", "available trucks dikhao"]
 */
export function splitMultiActionCommands(text) {
  if (!text || typeof text !== "string") return [];
  const raw = text.trim();
  if (!raw) return [];

  // Construct regex pattern of all conjunctions
  const escapedConjunctions = CONJUNCTIONS.map((c) =>
    c.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
  const regex = new RegExp(`\\b(?:${escapedConjunctions.join("|")})\\b`, "gi");

  const parts = raw.split(regex).map((p) => p.trim()).filter((p) => p.length > 0);
  return parts.length > 0 ? parts : [raw];
}

/**
 * Match a spoken target to a known section.
 */
function resolveSectionTarget(text) {
  const norm = text.toLowerCase();
  for (const [targetKey, aliases] of Object.entries(SECTION_TARGETS)) {
    for (const alias of aliases) {
      const escaped = alias.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(`(?:^|\\s|[^\u0000-\u007F])${escaped}(?:$|\\s|[^\u0000-\u007F])`, "i");
      if (pattern.test(norm) || norm.includes(alias.toLowerCase())) {
        return targetKey;
      }
    }
  }
  return null;
}

/**
 * Resolve whether the utterance is targeting a specific action verb.
 */
function resolveActionVerb(text) {
  const norm = text.toLowerCase();
  for (const [verbKey, triggerList] of Object.entries(VERBS)) {
    for (const trig of triggerList) {
      const escaped = trig.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(`(?:^|\\s|[^\u0000-\u007F])${escaped}(?:$|\\s|[^\u0000-\u007F])`, "i");
      if (pattern.test(norm)) {
        return verbKey;
      }
    }
  }
  return null;
}

/**
 * Extract vehicle type if spoken.
 */
function extractVehicleType(text) {
  const norm = text.toLowerCase();
  if (/\b(?:truck|trucks|ट्रक|ᱴᱨᱟᱠ|ଟ୍ରକ|লরি|लॉरी)\b/i.test(norm) || norm.includes("ट्रक")) return "truck";
  if (/\b(?:mini truck|pickup|पिकअप|छोटा हाथी|chhota hathi)\b/i.test(norm) || norm.includes("पिकअप")) return "pickup";
  if (/\b(?:tempo|टेंपो|टेंपू)\b/i.test(norm) || norm.includes("टेंपो")) return "tempo";
  if (/\b(?:tractor|ट्रैक्टर|ଟ୍ରାକ୍ଟର)\b/i.test(norm) || norm.includes("ट्रैक्टर")) return "tractor";
  if (/\b(?:van|van|वैन)\b/i.test(norm)) return "van";
  if (/\b(?:gadi|gaadi|gadya|vehicle|vehicles|गाड़ी|गाड़ी|गाड़ियां|गाड़ियां|गाड्या|वाहन|ବାହନ|ଗାଡ଼ି)\b/i.test(norm) || norm.includes("गाड़ियां") || norm.includes("गाड़ियां") || norm.includes("गाड़ी") || norm.includes("गाड़ी")) return "vehicle";
  return null;
}

/**
 * Extract sorting criteria (e.g. cheapest, lowest price, highest, nearest).
 */
function extractSortCriteria(text) {
  const norm = text.toLowerCase();
  if (
    /\b(?:cheapest|lowest price|cheap|saste|sasta|sabse saste|kam daam|कम दाम|सस्ते|सबसे सस्ते|सब से सस्ता|ଶସ୍ତା|সস্তা|स्वस्त|மிகவும் மலிவான|చౌకైన)\b/i.test(norm) ||
    norm.includes("saste") || norm.includes("सस्ते") || norm.includes("cheapest")
  ) {
    return "price_asc";
  }
  if (
    /\b(?:expensive|highest price|best quality|mehnga|mehanga|महंगा|সবচেয়ে দামি|ଦାମୀ|महाग)\b/i.test(norm) ||
    norm.includes("mehnga") || norm.includes("महंगा")
  ) {
    return "price_desc";
  }
  if (
    /\b(?:nearest|near|closest|paas|nazdeek|नजदीक|पास|ପାଖ|কাছে|जवळ|அருகில்|దగ్గర)\b/i.test(norm)
  ) {
    return "distance_asc";
  }
  return null;
}

/**
 * Extract selection index or contextual "this/it/isko".
 */
function extractSelection(text) {
  const norm = text.toLowerCase();

  // Contextual pointer ("isko", "use", "this", "it", "ye", "yeh", "eita", "idani")
  if (
    /\b(?:isko|ise|use|this|it|that|ye|yeh|ye wala|yeh wala|ईसको|इसको|इसे|यही|এটা|ଏହା|हे|ഇത്|ఇది|இது)\b/i.test(norm)
  ) {
    return { isContextual: true, index: 0 };
  }

  // Ordinals ("first", "second", "third", "pehla", "doosra", "teesra", etc.)
  if (/\b(?:first|1st|pehla|ek|one|पहला|প্রথম|ପ୍ରଥମ|पहिले|முதல்|మొదటి)\b/i.test(norm)) {
    return { index: 0, ordinal: "first" };
  }
  if (/\b(?:second|2nd|doosra|dusra|two|दूसरा|দ্বিতীয়|ଦ୍ୱିତୀୟ|दुसरे|இரண்டாவது|రెండవ)\b/i.test(norm)) {
    return { index: 1, ordinal: "second" };
  }
  if (/\b(?:third|3rd|teesra|tisra|three|तीसरा|তৃতীয়|ତୃତୀୟ|तिसरे|மூன்றாவது|మూడవ)\b/i.test(norm)) {
    return { index: 2, ordinal: "third" };
  }

  // Direct number ("#1", "#2", "item 2", "vehicle 3")
  const numMatch = norm.match(/(?:#|no\.?|number|item|vehicle|truck|crop)\s*(\d{1,3})/i);
  if (numMatch) {
    const parsed = parseInt(numMatch[1], 10);
    if (parsed > 0) return { index: parsed - 1, number: parsed };
  }

  return null;
}

/**
 * Parse a single natural utterance into a language-independent intent and parameters.
 *
 * @param {string} utterance - User voice or text utterance
 * @param {Object} [appContext={}] - Current application state: { currentRoute, currentSection, currentSelection, currentFilters }
 * @param {string} [preferredLang="en"] - Default language from app settings
 * @returns {Object} Structured intent: { action, target, parameters, detectedLang, isContextual }
 */
export function parseUniversalIntent(utterance, appContext = {}, preferredLang = "en") {
  if (!utterance || typeof utterance !== "string") {
    return { action: UNIVERSAL_ACTIONS.UNKNOWN, parameters: {}, detectedLang: preferredLang };
  }

  const raw = utterance.trim();
  const detectedLang = detectLanguage(raw, preferredLang);
  const norm = raw.toLowerCase();

  const sectionTarget = resolveSectionTarget(raw);
  const actionVerb = resolveActionVerb(raw);
  const crop = extractCrop(raw);
  const vehicle = extractVehicleType(raw);
  const sortCriteria = extractSortCriteria(raw);
  const selection = extractSelection(raw);
  const quantityObj = extractQuantity(raw);
  const price = extractPrice(raw);

  const words = norm.split(/\s+/).filter(Boolean);
  const isQuestion =
    /^(?:how|what|why|when|who|which|can|could|should|is|are|kya|kaise|kyun|kab|kon|kis|কি|কেমন|কেন|কী|କିପରି|କଣ|କାହିଁକି|कसे|काय|कधी)\b/i.test(norm) ||
    norm.includes("?");

  // 1. In-section filtering / showing (e.g. "Available vehicles dikhao", "available trucks dikhao", "उपलब्ध गाड़ियां दिखाओ")
  const hasAvailable =
    /\b(?:available|ready|free|उपलब्ध|উপলব্ধ|ଉପଲବ୍ଧ|ఖాలీ|இருப்பு)\b/i.test(norm) ||
    norm.includes("available") ||
    norm.includes("उपलब्ध");

  if (
    hasAvailable ||
    ((actionVerb === UNIVERSAL_ACTIONS.SHOW || actionVerb === UNIVERSAL_ACTIONS.FILTER) &&
      (vehicle || norm.includes("truck") || norm.includes("vehicle") || norm.includes("गाड़ी") || norm.includes("गाड़ी") || norm.includes("गाड़ियां") || norm.includes("गाड़ियां") || appContext.currentSection === "logistics"))
  ) {
    const status = hasAvailable ? "available" : norm.includes("pending") ? "pending" : norm.includes("delivered") ? "delivered" : null;
    const action = actionVerb === UNIVERSAL_ACTIONS.SHOW || hasAvailable ? UNIVERSAL_ACTIONS.SHOW : UNIVERSAL_ACTIONS.FILTER;
    const params = {
      filter: status || "available",
      type: vehicle || "truck",
      vehicleType: vehicle || "truck",
      status,
      crop,
    };
    return {
      action,
      target: vehicle ? "vehicles" : (appContext.currentSection || "logistics"),
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 2. Sort intent (e.g. "Show cheapest", "Sabse saste fasal dikhao", "Cheapest wala dikhao")
  if (sortCriteria) {
    const sort = sortCriteria === "price_asc" ? "cheapest" : sortCriteria === "price_desc" ? "highest" : "distance";
    const params = {
      sort,
      criteria: sortCriteria,
      crop,
      section: appContext.currentSection || "marketplace",
    };
    return {
      action: UNIVERSAL_ACTIONS.SORT,
      target: crop || appContext.currentSection || "marketplace",
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 3. Booking intent (e.g. "Book it", "Isko book karo", "Book vehicle", "गाड़ी बुक करो", "Gadi book karo")
  if (
    actionVerb === UNIVERSAL_ACTIONS.BOOK ||
    /\b(?:book|booking|बुक|आरक्षित|ବୁକ|পুক)\b/i.test(norm)
  ) {
    const isContextual = Boolean(selection?.isContextual || norm.includes("isko") || norm.includes("it") || norm.includes("this") || norm.includes("इसे") || norm.includes("इसको"));
    const selectedItem = (isContextual && appContext.currentSelection) ? appContext.currentSelection : null;
    const params = {
      isContextual,
      item: selectedItem,
      selectionIndex: selection?.index ?? 0,
      vehicleType: vehicle,
      crop,
      quantity: quantityObj?.quantity,
      unit: quantityObj?.unit,
    };
    return {
      action: UNIVERSAL_ACTIONS.BOOK,
      target: vehicle || (appContext.currentSection === "logistics" ? "vehicle" : "item"),
      isContextual,
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 4. Selection intent (e.g. "Select truck", "Tata 407 select karo", "First wala select karo", "Isko chuno")
  if (
    actionVerb === UNIVERSAL_ACTIONS.SELECT ||
    selection !== null ||
    /\b(?:select|chuno|चुनो|ବାଛ|সিলেক্ট|निवडा)\b/i.test(norm)
  ) {
    const isContextual = Boolean(selection?.isContextual || norm.includes("isko") || norm.includes("it") || norm.includes("this"));
    const selectedItem = (isContextual && appContext.currentSelection) ? appContext.currentSelection : null;
    const query = raw
      .replace(/\b(?:select|chuno|चुनो|ବାଛ|সিলেক্ট|निवडा|karo|kijiye|kar do|wala|wali)\b/gi, "")
      .trim();
    const params = {
      query: query || vehicle || crop || "item",
      item: selectedItem,
      selectionIndex: selection?.index ?? 0,
      ordinal: selection?.ordinal,
      isContextual,
      vehicleType: vehicle,
      crop,
    };
    return {
      action: UNIVERSAL_ACTIONS.SELECT,
      target: vehicle || (crop ? "crop" : "item"),
      isContextual,
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 4a. Orders view/filter (e.g. "Show pending orders", "Show orders", "लंबित ऑर्डर दिखाओ")
  const isPendingOrder =
    norm.includes("pending") ||
    norm.includes("लंबित") ||
    norm.includes("पेंडिंग") ||
    norm.includes("बाकी");
  if (
    (sectionTarget === "orders" || norm.includes("order") || norm.includes("ऑर्डर")) &&
    actionVerb !== UNIVERSAL_ACTIONS.NAVIGATE &&
    actionVerb !== UNIVERSAL_ACTIONS.OPEN &&
    (actionVerb === UNIVERSAL_ACTIONS.SHOW ||
      actionVerb === UNIVERSAL_ACTIONS.FILTER ||
      isPendingOrder ||
      norm.includes("dikhao") ||
      norm.includes("दिखाओ") ||
      norm.includes("status"))
  ) {
    const params = {
      filter: isPendingOrder ? "pending" : "all",
      status: isPendingOrder ? "pending" : "all",
    };
    return {
      action: UNIVERSAL_ACTIONS.SHOW,
      target: "orders",
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 4b. Profile update (e.g. "Update profile", "मेरी प्रोफाइल अपडेट करो", "Edit profile")
  if (
    (sectionTarget === "profile" || norm.includes("profile") || norm.includes("प्रोफाइल")) &&
    (actionVerb === UNIVERSAL_ACTIONS.UPDATE ||
      norm.includes("update") ||
      norm.includes("अपडेट") ||
      norm.includes("edit") ||
      norm.includes("badlo") ||
      norm.includes("बदलो"))
  ) {
    const params = {
      action: "update",
      target: "profile",
    };
    return {
      action: UNIVERSAL_ACTIONS.UPDATE,
      target: "profile",
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 5. Navigation intent (e.g. "Open logistics", "लॉजिस्टिक्स खोलो", "Logistics kholo", "Go to marketplace")
  if (
    sectionTarget &&
    !isQuestion &&
    (actionVerb === UNIVERSAL_ACTIONS.NAVIGATE ||
      actionVerb === UNIVERSAL_ACTIONS.OPEN ||
      (!actionVerb && words.length <= 4))
  ) {
    const route = SECTION_ROUTES[sectionTarget] || `/${sectionTarget}`;
    const params = { section: sectionTarget, crop, vehicle };
    return {
      action: UNIVERSAL_ACTIONS.NAVIGATE,
      target: sectionTarget,
      route,
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 6. Search / Show crops (e.g. "Search crops", "Show tomatoes", "Tamatar dikhao", "फसलें खोजो", "फसल ढूंढो")
  if (
    actionVerb === UNIVERSAL_ACTIONS.SEARCH ||
    norm.includes("search") ||
    norm.includes("khojo") ||
    norm.includes("खोजो") ||
    norm.includes("ढूंढो") ||
    norm.includes("खोज") ||
    ((actionVerb === UNIVERSAL_ACTIONS.SHOW || norm.includes("dikhao")) &&
      (crop || norm.includes("crop") || norm.includes("crops") || norm.includes("fasal") || norm.includes("फसल")))
  ) {
    const params = {
      crop: crop || "",
      query: crop || "crops",
    };
    return {
      action: UNIVERSAL_ACTIONS.SEARCH,
      target: "marketplace",
      params,
      parameters: params,
      detectedLang,
    };
  }

  // 7. Add / Create Crop Listing (e.g. "Add a new crop", "500 kilo tamatar add karo", "नई फसल जोड़ो")
  if (
    actionVerb === UNIVERSAL_ACTIONS.CREATE ||
    /\b(?:add|new|list|sell|जोड़ो|जोड़ें|becho|बेचो|naya|nayi)\b/i.test(norm)
  ) {
    return {
      action: UNIVERSAL_ACTIONS.CREATE,
      target: "crop",
      parameters: {
        cropName: crop,
        quantity: quantityObj?.quantity,
        unit: quantityObj?.unit,
        expectedPrice: price,
      },
      detectedLang,
    };
  }

  // 8. Delete Crop Listing (e.g. "Delete crop", "Delete tomatoes", "Fasal hatao", "मेरी फसल हटाओ")
  if (
    actionVerb === UNIVERSAL_ACTIONS.DELETE ||
    /\b(?:delete|remove|hatao|हटाओ|हटा दें|मुछे|ହଟାଅ)\b/i.test(norm)
  ) {
    return {
      action: UNIVERSAL_ACTIONS.DELETE,
      target: "crop",
      parameters: {
        cropName: crop,
        crop,
      },
      detectedLang,
    };
  }

  // 9. Confirmation & Cancellation
  if (actionVerb === UNIVERSAL_ACTIONS.CONFIRM) {
    return { action: UNIVERSAL_ACTIONS.CONFIRM, parameters: {}, detectedLang };
  }
  if (actionVerb === UNIVERSAL_ACTIONS.CANCEL) {
    return { action: UNIVERSAL_ACTIONS.CANCEL, parameters: {}, detectedLang };
  }

  // 10. Navigation controls: Back / Home
  if (actionVerb === UNIVERSAL_ACTIONS.GO_BACK) {
    return { action: UNIVERSAL_ACTIONS.GO_BACK, parameters: {}, detectedLang };
  }
  if (actionVerb === UNIVERSAL_ACTIONS.GO_HOME) {
    return { action: UNIVERSAL_ACTIONS.GO_HOME, parameters: {}, detectedLang };
  }

  // Fallback: If crop is mentioned, treat as search or mandi price
  if (crop) {
    return {
      action: UNIVERSAL_ACTIONS.SEARCH,
      target: "crop",
      parameters: { crop, cropName: crop },
      detectedLang,
    };
  }

  return {
    action: UNIVERSAL_ACTIONS.UNKNOWN,
    parameters: { rawText: raw },
    detectedLang,
  };
}

/**
 * Parse an utterance that may contain multiple sequential commands.
 * Returns an array of parsed universal intent objects.
 */
export function parseUniversalIntentSequence(utterance, appContext = {}, preferredLang = "en") {
  const parts = splitMultiActionCommands(utterance);
  if (parts.length <= 1) {
    return [parseUniversalIntent(utterance, appContext, preferredLang)];
  }

  return parts.map((part) => parseUniversalIntent(part, appContext, preferredLang));
}
