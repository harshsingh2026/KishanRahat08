/**
 * Intent parser for the KishanRahat universal farmer assistant.
 *
 * Supported Intents (14 core actions + fallback):
 *  - CHECK_MANDI_PRICE
 *  - VIEW_MY_PRODUCE
 *  - CREATE_PRODUCE_LISTING
 *  - VIEW_ORDERS
 *  - CHECK_DELIVERY_STATUS
 *  - NEARBY_REQUIREMENTS
 *  - SEND_OFFER
 *  - MY_SENT_OFFERS
 *  - FORWARD_CONTRACTS
 *  - PAYMENTS
 *  - VIEW_PROFILE
 *  - LOGISTICS
 *  - RUN_QUALITY_INSPECTION
 *  - MANDI_FORECAST
 *  - ASK_HELP
 *  - DELETE_PRODUCE / UPDATE_PRODUCE / GET_OTP
 *  - UNKNOWN (routed to backend general AI)
 */

export const INTENTS = {
  CHECK_MANDI_PRICE: "CHECK_MANDI_PRICE",
  VIEW_MY_PRODUCE: "VIEW_MY_PRODUCE",
  CREATE_PRODUCE_LISTING: "CREATE_PRODUCE_LISTING",
  VIEW_ORDERS: "VIEW_ORDERS",
  CHECK_DELIVERY_STATUS: "CHECK_DELIVERY_STATUS",
  NEARBY_REQUIREMENTS: "NEARBY_REQUIREMENTS",
  SEND_OFFER: "SEND_OFFER",
  MY_SENT_OFFERS: "MY_SENT_OFFERS",
  FORWARD_CONTRACTS: "FORWARD_CONTRACTS",
  PAYMENTS: "PAYMENTS",
  VIEW_PROFILE: "VIEW_PROFILE",
  LOGISTICS: "LOGISTICS",
  RUN_QUALITY_INSPECTION: "RUN_QUALITY_INSPECTION",
  MANDI_FORECAST: "MANDI_FORECAST",
  ASK_HELP: "ASK_HELP",
  DELETE_PRODUCE: "DELETE_PRODUCE",
  UPDATE_PRODUCE: "UPDATE_PRODUCE",
  GET_OTP: "GET_OTP",
  UNKNOWN: "UNKNOWN",
};

// Canonical English crop name -> aliases in each language.
const CROPS = {
  apple: { hi: ["सेब"], or: ["ସେଓ", "ଆପଲ"], mr: ["सफरचंद"], en: ["apple", "apples"] },
  wheat: { hi: ["गेहूँ", "गेहूं"], or: ["ଗହମ", "ଗହୁଁ"], mr: ["गहू", "गव्हाचा"], en: ["wheat"] },
  rice: { hi: ["चावल", "धान"], or: ["ଚାଉଳ", "ଧାନ"], mr: ["तांदूळ", "भात"], en: ["rice", "paddy"] },
  tomato: { hi: ["टमाटर"], or: ["ଟମାଟର", "ଟମାଟୋ", "ଟମାଟୋର", "ଟମାଟରର"], mr: ["टोमॅटो", "टोमॅटोचा"], en: ["tomato", "tomatoes"] },
  onion: { hi: ["प्याज", "कांदा"], or: ["ପିଆଜ"], mr: ["कांदा"], en: ["onion", "onions"] },
  potato: { hi: ["आलू"], or: ["ଆଳୁ"], mr: ["बटाटा"], en: ["potato", "potatoes"] },
  milk: { hi: ["दूध"], or: ["ଦୁଧ"], mr: ["दूध"], en: ["milk"] },
  sugarcane: { hi: ["गन्ना"], or: ["ଆଖୁ"], mr: ["ऊस"], en: ["sugarcane", "cane"] },
  cotton: { hi: ["कपास", "रूई"], or: ["କପା"], mr: ["कापूस"], en: ["cotton"] },
  soybean: { hi: ["सोयाबीन"], or: ["ସୋୟାବିନ୍"], mr: ["सोयाबीन"], en: ["soybean", "soya"] },
  gram: { hi: ["चना"], or: ["ଚଣା"], mr: ["हरभरा", "चना"], en: ["gram", "chana", "chickpea"] },
  maize: { hi: ["मक्का", "भुट्टा"], or: ["ମକା"], mr: ["मका"], en: ["maize", "corn"] },
  mango: { hi: ["आम"], or: ["ଆମ୍ବ"], mr: ["आंबा"], en: ["mango", "mangoes"] },
  banana: { hi: ["केला"], or: ["କଦଳୀ"], mr: ["केळी"], en: ["banana", "bananas"] },
  garlic: { hi: ["लहसुन"], or: ["ରସୁଣ"], mr: ["लसूण"], en: ["garlic"] },
  ginger: { hi: ["अदरक"], or: ["ଅଦା"], mr: ["आले"], en: ["ginger"] },
  turmeric: { hi: ["हल्दी"], or: ["ହଳଦୀ"], mr: ["हळद"], en: ["turmeric"] },
  chilli: { hi: ["मिर्च", "मिरची"], or: ["ଲଙ୍କା"], mr: ["मिरची"], en: ["chilli", "chili", "peppers"] },
  mustard: { hi: ["सरसों"], or: ["ସୋରିଷ"], mr: ["मोहरी"], en: ["mustard"] },
  groundnut: { hi: ["मूंगफली"], or: ["ଚିନାବାଦାମ"], mr: ["भुईमूग"], en: ["groundnut", "peanut"] },
  jowar: { hi: ["ज्वार"], or: ["ଜୁଆର"], mr: ["ज्वारी"], en: ["jowar", "sorghum"] },
  bajra: { hi: ["बाजरा"], or: ["ବାଜରା"], mr: ["बाजरी"], en: ["bajra", "millet"] },
};

// Unit aliases -> canonical unit.
const UNITS = {
  kg: { hi: ["किलो", "किग्रा"], or: ["କେଜି", "କିଲୋ"], mr: ["किलो", "किग्रा"], en: ["kg", "kilo", "kilogram", "kilograms"] },
  quintal: { hi: ["क्विंटल"], or: ["କ୍ୱିଣ୍ଟାଲ"], mr: ["क्विंटल"], en: ["quintal", "quintals", "qtl"] },
  tonne: { hi: ["टन"], or: ["ଟନ"], mr: ["टन"], en: ["tonne", "tonnes", "ton", "tons"] },
  litre: { hi: ["लीटर", "लिटर"], or: ["ଲିଟର"], mr: ["लिटर", "लीटर"], en: ["litre", "litres", "litter", "liter", "liters"] },
  dozen: { hi: ["दर्जन"], or: ["ଡଜନ"], mr: ["डझन", "दर्जन"], en: ["dozen", "dozens"] },
  piece: { hi: ["पीस", "गिनती"], or: ["ପିସ"], mr: ["नग", "पीस"], en: ["piece", "pieces"] },
};

// ─── Multilingual keyword triggers per intent ────────────────────────────────
const TRIGGERS = {
  CHECK_MANDI_PRICE: {
    en: ["price", "mandi price", "mandi prices", "rate", "cost", "market price", "market prices", "today's market price", "today's price", "what is the price", "market rate", "mandi rate", "mandi"],
    hi: ["भाव", "मंडी भाव", "मंडी", "कीमत", "दाम", "रेट", "आज का भाव", "बाजार भाव", "मंडी दर", "भाव क्या है"],
    or: ["ଭାଉ", "ମେନ୍ଦି", "ମୂଲ୍ୟ", "ଦର", "ଦାମ", "ରେଟ", "ଆଜିର ଦର", "ମଣ୍ଡି ଦର", "ମଣ୍ଡି"],
    mr: ["भाव", "बाजार भाव", "मंडी भाव", "दर", "किंमत", "मार्केट भाव", "आजचा भाव", "मार्केट दर", "मंडी"],
  },
  CREATE_PRODUCE_LISTING: {
    en: ["add produce", "list produce", "create listing", "add my crop", "add crop", "sell my crop", "sell crop", "new produce", "create a listing", "add a listing", "sell", "list", "add", "list wheat", "list tomato", "list onion"],
    hi: ["लिस्टिंग", "बनाओ", "बेचना", "बेचना है", "सूचीबद्ध", "फसल जोड़ें", "उत्पाद जोड़ें", "मेरी फसल जोड़ो", "फसल बेचनी है", "नई लिस्टिंग"],
    or: ["ଲିଷ୍ଟିଂ", "ତାଲିକା", "ବିକ୍ରି", "ବନାଅ", "ଫସଲ ଯୋଡ଼", "ଉତ୍ପାଦ ଯୋଡ଼", "ନୂଆ ଲିଷ୍ଟିଂ"],
    mr: ["लिस्टिंग", "विकायचे आहे", "नोंदणी", "यादी", "तयार करा", "पीक जोडा", "नवीन पीक", "उत्पादन जोडा", "पीक विकायचे"],
  },
  DELETE_PRODUCE: {
    en: ["delete produce", "delete listing", "remove crop", "remove produce", "delete my produce"],
    hi: ["हटाओ", "डिलीट", "फसल हटाओ", "लिस्टिंग हटाओ", "डिलीट करो"],
    or: ["ହଟାଅ", "ଡିଲିଟ"],
    mr: ["हटवा", "डीलीट करा", "पीक हटवा"],
  },
  VIEW_MY_PRODUCE: {
    en: ["show my produce", "my produce", "show my crops", "my crops", "see my produce", "view produce", "show produce", "my listings", "what crops have i listed", "list my produce"],
    hi: ["उपज दिखाओ", "फसल दिखाओ", "मेरी उपज", "मेरी फसल", "उपज दिखा", "मेरी फसलें", "मेरी लिस्टिंग", "मेरी उपज दिखाओ"],
    or: ["ଉତ୍ପାଦ ଦେଖାଅ", "ମୋର ଉତ୍ପାଦ", "ମୋର ଫସଲ", "ଫସଲ ଦେଖାଅ", "ମୋର ତାଲିକା"],
    mr: ["माझे उत्पादन", "माझी पिके", "उत्पादन दाखवा", "पीक दाखवा", "माझी लिस्टिंग", "माझी पिके दाखवा"],
  },
  VIEW_ORDERS: {
    en: ["show my orders", "do i have any orders", "what is my order status", "my orders", "orders", "show orders", "view orders", "what orders do i have", "order status"],
    hi: ["ऑर्डर दिखाओ", "मेरे ऑर्डर", "क्या ऑर्डर हैं", "ऑर्डर की स्थिति", "मेरे आदेश", "मेरे ऑर्डर दिखाओ"],
    or: ["ଅର୍ଡର ଦେଖାଅ", "ମୋର ଅର୍ଡର", "ଅର୍ଡର ସ୍ଥିତି", "ମୋର ଅର୍ଡର ଦେଖାଅ"],
    mr: ["ऑर्डर दाखवा", "माझ्या ऑर्डर्स", "माझे ऑर्डर्स", "ऑर्डर काय आहेत"],
  },
  CHECK_DELIVERY_STATUS: {
    en: ["where is my delivery", "track my order", "delivery status", "track delivery", "track", "shipping", "delivered", "logistics status", "track shipment", "when will my crop be picked up"],
    hi: ["डिलीवरी कहाँ है", "ट्रैक", "पहुँची", "डिलीवरी", "कब उठाया जाएगा", "शिपिंग", "डिलीवरी की स्थिति", "ऑर्डर ट्रैक करो", "कहाँ है मेरी डिलीवरी"],
    or: ["ଡେଲିଭରି କେଉଁଠି ଅଛି", "ଟ୍ରାକ", "ଡେଲିଭରି", "କେବେ ନିଆଯିବ", "ଡେଲିଭରି ସ୍ଥିତି"],
    mr: ["डिलिव्हरी कुठे आहे", "ट्रॅक करा", "डिलिव्हरी", "ट्रॅक", "पिकअप कधी", "डिलिव्हरी स्थिती"],
  },
  NEARBY_REQUIREMENTS: {
    en: ["nearby requirements", "nearby rfqs", "buyer requirements", "open requirements", "nearby demands", "what do buyers need", "rfq", "requirements near me", "buyer demands", "show nearby buyer requirements", "buyer needs"],
    hi: ["पास की जरूरतें", "पास के RFQ", "खरीदार जरूरतें", "खुली जरूरतें", "मांग", "क्या चाहिए खरीदारों को", "जरूरतें", "पास में क्या मांग है", "नजदीकी खरीददार", "नजदीकी जरूरतें", "पास के खरीदार"],
    or: ["ପାଖର ଆବଶ୍ୟକତା", "ପାଖ RFQ", "କ୍ରେତା ଆବଶ୍ୟକତା", "ଖୋଲା ଆବଶ୍ୟକତା", "ଚାହିଦା", "ପାଖରେ ଆବଶ୍ୟକତା", "ନିକଟସ୍ଥ ଆବଶ୍ୟକତା", "କ୍ରେତାଙ୍କ ଚାହିଦା"],
    mr: ["जवळच्या गरजा", "जवळचे RFQ", "खरेदीदार गरजा", "उघड्या गरजा", "मागणी", "खरेदीदारांना काय हवे", "जवळील खरेदी", "जवळच्या खरेदी", "खरेदीदारांची मागणी"],
  },
  SEND_OFFER: {
    en: ["send offer", "send an offer", "submit offer", "make an offer", "give offer", "offer to sell", "place offer", "place a bid", "bid on rfq", "respond to rfq", "offer price", "send bid", "make a bid", "make an offer", "submit a bid"],
    hi: ["ऑफर भेजो", "ऑफर दो", "कीमत भेजो", "ऑफर करो", "बेचने का ऑफर", "जवाब दो", "ऑफर बनाओ", "ऑफर पाठवा"],
    or: ["ଅଫର ପଠାଅ", "ଅଫର ଦିଅ", "ମୂଲ୍ୟ ପଠାଅ", "ଅଫର କର", "ବିକ୍ରି ଅଫର", "ବିଡ ଦିଅ", "ବିଡ ପଠାଅ"],
    mr: ["ऑफर पाठवा", "अफर पाठवा", "ऑफर द्या", "किंमत पाठवा", "ऑफर करा", "विक्री ऑफर", "बोली लावा", "बोली पाठवा"],
  },
  MY_SENT_OFFERS: {
    en: ["my sent offers", "my offers", "offers i sent", "offers submitted", "show my offers", "view my offers", "my bids", "sent offers", "show my sent offers"],
    hi: ["मेरे ऑफर", "मेरे भेजे ऑफर", "ऑफर दिखाओ", "मेरे बोल", "मेरे ऑफर दिखाओ", "क्या ऑफर भेजे", "मेरे भेजे गए ऑफर"],
    or: ["ମୋର ଅଫର", "ମୋର ପଠାଇଥିବା ଅଫର", "ଅଫର ଦେଖାଅ", "ମୋର ପଠାଯାଇଥିବା ଅଫର"],
    mr: ["माझे ऑफर", "माझे पाठवलेले ऑफर", "ऑफर दाखवा", "माझे ऑफर दाखवा", "माझ्या पाठवलेल्या अफर"],
  },
  FORWARD_CONTRACTS: {
    en: ["forward contracts", "my contracts", "show contracts", "view contracts", "contract status", "pre-booking", "my pre-bookings"],
    hi: ["कॉन्ट्रैक्ट", "मेरे कॉन्ट्रैक्ट", "अग्रिम समझौता", "समझौते दिखाओ", "मेरे समझौते", "प्री-बुकिंग", "मेरे अग्रिम अनुबंध", "अग्रिम अनुबंध"],
    or: ["କନ୍ଟ୍ରାକ୍ଟ", "ମୋର କନ୍ଟ୍ରାକ୍ଟ", "ଚୁକ୍ତି", "ମୋର ଚୁକ୍ତି", "ଚୁକ୍ତି ସ୍ଥିତି"],
    mr: ["करार", "माझे करार", "पुढील करार", "करार दाखवा", "माझे करार दाखवा", "प्री-बुकिंग", "आमचे अग्रिम करार"],
  },
  PAYMENTS: {
    en: ["payment", "payments", "payment status", "my payment", "money", "paid", "payment info", "show payments", "view payments"],
    hi: ["भुगतान", "भुगतान की स्थिति", "पैसे", "मेरा भुगतान", "पेमेंट", "पैसा मिला", "भुगतान दिखाओ"],
    or: ["ଭୁକ୍ତାନ", "ଭୁକ୍ତାନ ସ୍ଥିତି", "ଟଙ୍କା", "ମୋର ଭୁକ୍ତାନ", "ପେମେଣ୍ଟ"],
    mr: ["पेमेंट", "पेमेंट स्थिती", "पैसे", "माझे पेमेंट", "पेमेंट दाखवा"],
  },
  VIEW_PROFILE: {
    en: ["show my profile", "edit my profile", "my profile", "profile", "my account", "farmer profile", "account details"],
    hi: ["प्रोफाइल दिखाओ", "मेरी प्रोफाइल", "मेरा खाता", "प्रोफाइल", "मेरी जानकारी", "मेरा प्रोफाइल"],
    or: ["ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "ମୋର ପ୍ରୋଫାଇଲ୍", "ଖାତା", "ମୋର ବିବରଣୀ"],
    mr: ["प्रोफाइल दाखवा", "माझे प्रोफाइल", "माझे खाते", "प्रोफाइल", "माझी माहिती"],
  },
  LOGISTICS: {
    en: ["logistics", "shipment", "shipping cost", "fare calculator", "delivery cost", "transport", "logistics fare", "calculate fare", "how much for shipping"],
    hi: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग कॉस्ट", "किराया", "डिलीवरी कॉस्ट", "ट्रांसपोर्ट", "लॉजिस्टिक्स किराया", "किराया बताओ"],
    or: ["ଲଜିଷ୍ଟିକ୍ସ", "ଶିପମେଣ୍ଟ", "ଶିପିଂଗ ଖର୍ଚ୍ଚ", "ଭାଡା", "ଡେଲିଭରି ଖର୍ଚ୍ଚ", "ପରିବହନ"],
    mr: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग खर्च", "भाडे", "डिलिव्हरी खर्च", "वाहतूक"],
  },
  RUN_QUALITY_INSPECTION: {
    en: ["run quality inspection", "ai quality check", "ai grading", "quality inspection", "inspect crop", "grade produce", "quality check", "check freshness", "visual grading"],
    hi: ["गुणवत्ता जांच", "क्वालिटी चेक", "ग्रेडिंग", "फसल जांच", "गुणवत्ता निरीक्षण"],
    or: ["ଗୁଣବତ୍ତା ଯାଞ୍ଚ", "ଗ୍ରେଡିଂ", "କ୍ୱାଲିଟି ଚେକ"],
    mr: ["गुणवत्ता तपासणी", "क्वालिटी चेक", "ग्रेडिंग", "फसल तपासणी"],
  },
  MANDI_FORECAST: {
    en: ["mandi forecast", "price forecast", "price prediction", "will prices rise", "mandi advisor", "selling advice", "price trend", "forecast"],
    hi: ["मंडी पूर्वानुमान", "भाव पूर्वानुमान", "मूल्य भविष्यवाणी", "क्या भाव बढ़ेंगे", "बेचने की सलाह", "भाव बढ़ेगा"],
    or: ["ମଣ୍ଡି ପୂର୍ବାନୁମାନ", "ଦର ପୂର୍ବାନୁମାନ", "ଦର ବଢ଼ିବ"],
    mr: ["मंडी अंदाज", "भाव अंदाज", "किंमत अंदाज", "भाव वाढतील का"],
  },
  ASK_HELP: {
    en: ["what can you do", "help me", "help", "features", "what features are available", "how to use", "assistant help", "capabilities"],
    hi: ["तुम क्या कर सकते हो", "मदद करो", "सहायता", "क्या कर सकते हो", "मदद", "क्या सुविधाएं हैं"],
    or: ["ଆପଣ କଣ କରିପାରିବେ", "ସାହାଯ୍ୟ କରନ୍ତୁ", "ସାହାଯ୍ୟ", "କଣ କରିପାରିବେ"],
    mr: ["तुम्ही काय करू शकता", "मदत करा", "मदत", "काय सुविधा आहेत"],
  },
  GET_OTP: {
    en: ["otp", "my otp", "delivery otp", "pickup otp", "what is my otp", "give my otp", "show otp", "get otp"],
    hi: ["ओटीपी", "मेरा ओटीपी", "डिलीवरी ओटीपी", "पिकअप ओटीपी", "ओटीपी क्या है", "ओटीपी बताओ"],
    or: ["ଓଟିପି", "ମୋର ଓଟିପି", "ଡେଲିଭରି ଓଟିପି"],
    mr: ["ओटीपी", "माझा ओटीपी", "डिलिव्हरी ओटीपी", "ओटीपी सांगा"],
  },
};

/**
 * Normalize text for matching.
 */
export function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[.,!?;:"'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildAliasMap() {
  const map = new Map();
  for (const [canonical, langs] of Object.entries(CROPS)) {
    for (const aliases of Object.values(langs)) {
      for (const alias of aliases) {
        map.set(normalizeText(alias), canonical);
      }
    }
  }
  return map;
}

const ALIAS_MAP = buildAliasMap();

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesPhrase(text, phrase) {
  const regex = new RegExp(`(?:^|\\s)${escapeRegex(phrase)}(?:\\s|$)`, "i");
  return regex.test(text);
}

/**
 * Extract a crop name from text -> canonical English.
 */
export function extractCrop(text) {
  const normalized = normalizeText(text);
  const entries = Array.from(ALIAS_MAP.entries()).sort((a, b) => b[0].length - a[0].length);

  for (const [alias, canonical] of entries) {
    const knownUnits = new Set(Object.values(UNITS).flatMap((u) => Object.values(u)).map(normalizeText));
    if (knownUnits.has(alias)) continue;
    if (matchesPhrase(normalized, alias) || normalized === alias) {
      return canonical;
    }
  }
  return null;
}

/**
 * Extract price from text (e.g. "2500 rupees", "₹3000", "2000 रुपये")
 */
export function extractPrice(text) {
  const normalized = normalizeText(text);
  const latinNumber = normalized.match(/₹?\s*(\d[\d,]*)/);
  if (latinNumber) {
    const cleaned = latinNumber[1].replace(/[,\s]/g, "");
    const parsed = parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

/**
 * Extract date from spoken text (e.g. "today", "tomorrow", "15 august")
 */
export function extractDate(text) {
  const normalized = normalizeText(text);
  const today = new Date();

  if (normalized.includes("today") || normalized.includes("आज") || normalized.includes("ଆଜି")) {
    return today.toISOString().split("T")[0];
  }
  if (normalized.includes("tomorrow") || normalized.includes("कल") || normalized.includes("काली") || normalized.includes("उद्या")) {
    const tom = new Date(today);
    tom.setDate(tom.getDate() + 1);
    return tom.toISOString().split("T")[0];
  }

  const dateMatch = normalized.match(/(\d{1,2})\s*([a-z]+)/i);
  if (dateMatch) {
    const day = parseInt(dateMatch[1], 10);
    const monthStr = dateMatch[2];
    const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
    const monthIdx = monthNames.findIndex((m) => m.startsWith(monthStr.toLowerCase()));
    if (monthIdx !== -1) {
      const year = today.getFullYear();
      const d = new Date(year, monthIdx, day);
      return d.toISOString().split("T")[0];
    }
  }

  return today.toISOString().split("T")[0];
}

/**
 * Affirmation parser (yes/no)
 */
export function parseAffirmation(text, lang = "hi") {
  const lower = normalizeText(text);
  const yesWords = ["yes", "yeah", "yep", "sure", "correct", "haan", "ha", "हाँ", "जी हाँ", "सही", "ठीक", "ହଁ", "ହଁ ଆଜ୍ଞା", "हो", "होय", "बरोबर"];
  const noWords = ["no", "nope", "wrong", "incorrect", "nahi", "nah", "नहीं", "ना", "गलत", "ନାହିଁ", "ଭୁଲ", "नाही", "चूक"];

  for (const w of noWords) {
    if (lower.includes(w)) return "no";
  }
  for (const w of yesWords) {
    if (lower.includes(w)) return "yes";
  }
  return "unknown";
}

/**
 * Extract a quantity + unit pair from text.
 */
export function extractQuantity(text) {
  const normalized = normalizeText(text);

  let matchedUnit = null;
  for (const [canonical, langs] of Object.entries(UNITS)) {
    if (matchedUnit) break;
    for (const aliases of Object.values(langs)) {
      for (const alias of aliases) {
        if (matchesPhrase(normalized, normalizeText(alias))) {
          matchedUnit = canonical;
          break;
        }
      }
      if (matchedUnit) break;
    }
  }

  let quantity = null;
  const latinNumber = normalized.match(/\d[\d,]*/);
  if (latinNumber) {
    const cleaned = latinNumber[0].replace(/[,\s]/g, "");
    const parsed = parseInt(cleaned, 10);
    if (Number.isFinite(parsed)) quantity = parsed;
  }

  if (quantity === null) {
    const map = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
    const dn = normalized.match(/[०-९]{1,6}/);
    if (dn) quantity = parseInt(dn[0].split("").map((c) => map[c]).join(""), 10);
  }

  if (quantity === null || !Number.isFinite(quantity)) {
    return null;
  }
  return { quantity, unit: matchedUnit };
}

/**
 * Score an intent by counting how many trigger keywords appear in the text.
 */
function scoreIntent(intent, normalized, language) {
  const triggers = TRIGGERS[intent] || {};
  const langTable = triggers[language] || triggers.en || [];
  let score = 0;
  for (const kw of langTable) {
    const normKw = normalizeText(kw);
    if (matchesPhrase(normalized, normKw)) {
      score += 2;
    } else if (normalized.includes(normKw)) {
      score += 1;
    }
  }
  return score;
}

/**
 * Parse recognized speech into a structured intent.
 */
export function parseIntent(text, lang) {
  const language =
    lang === "hi" || lang === "en" || lang === "or" || lang === "mr" ? lang : "en";
  const normalized = normalizeText(text);

  if (!normalized) {
    return { intent: INTENTS.UNKNOWN, entities: {}, lang: language, confidence: "low" };
  }

  // Score all intents; take the best.
  let bestIntent = INTENTS.UNKNOWN;
  let bestScore = 0;
  for (const intent of Object.values(INTENTS)) {
    if (intent === INTENTS.UNKNOWN) continue;
    const score = scoreIntent(intent, normalized, language);
    if (score > bestScore) {
      bestScore = score;
      bestIntent = intent;
    }
  }

  if (bestScore === 0) {
    // If only a crop name was spoken without trigger words (e.g. "Wheat" during a follow-up),
    // AND the utterance is short (essentially just the crop), treat it as a mandi price query.
    const words = normalized.split(/\s+/).filter(Boolean);
    const standaloneCrop = extractCrop(normalized);
    if (standaloneCrop && words.length <= 3) {
      return {
        intent: INTENTS.CHECK_MANDI_PRICE,
        entities: { cropName: standaloneCrop },
        lang: language,
        confidence: "medium",
      };
    }
    bestIntent = INTENTS.UNKNOWN;
  }

  // Extract entities
  const entities = {};
  if (bestIntent === INTENTS.CHECK_MANDI_PRICE || bestIntent === INTENTS.CREATE_PRODUCE_LISTING) {
    const crop = extractCrop(normalized);
    if (crop) entities.cropName = crop;
  }

  if (bestIntent === INTENTS.CREATE_PRODUCE_LISTING) {
    const qty = extractQuantity(normalized);
    if (qty) {
      entities.quantity = qty.quantity;
      if (qty.unit) entities.unit = qty.unit;
    }
    const price = extractPrice(normalized);
    if (price !== null) entities.expectedPrice = price;
  }

  if (bestIntent === INTENTS.SEND_OFFER) {
    const crop = extractCrop(normalized);
    if (crop) entities.cropName = crop;
    const price = extractPrice(normalized);
    if (price !== null) entities.offeredPrice = price;
    const qty = extractQuantity(normalized);
    if (qty) {
      entities.quantity = qty.quantity;
      if (qty.unit) entities.unit = qty.unit;
    }
  }

  return {
    intent: bestIntent,
    entities,
    lang: language,
    confidence: bestScore >= 2 ? "high" : bestScore === 1 ? "medium" : "low",
  };
}
