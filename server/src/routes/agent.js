import { Router } from "express";
import { authenticate } from "../middleware/auth.js";

const router = Router();

// ─── Intent Constants ────────────────────────────────────────────────────────
export const AGENT_INTENTS = {
  CHECK_MANDI_PRICES: "CHECK_MANDI_PRICES",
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
  UNKNOWN: "UNKNOWN",
};

// ─── Quick-action chips returned when input is unrecognized ──────────────────
export const DEFAULT_ACTION_CHIPS = [
  { label: "Check Prices", action: "CHECK_MANDI_PRICES", route: "/farmer/check-prices" },
  { label: "My Produce", action: "VIEW_MY_PRODUCE", route: "/farmer/dashboard#produce" },
  { label: "Add Produce", action: "CREATE_PRODUCE_LISTING", route: "/farmer/crops" },
  { label: "My Orders", action: "VIEW_ORDERS", route: "/farmer/dashboard#orders" },
  { label: "Delivery Tracking", action: "CHECK_DELIVERY_STATUS", route: "/farmer/dashboard#orders" },
  { label: "Nearby Requirements", action: "NEARBY_REQUIREMENTS", route: "/farmer/dashboard#requirements" },
  { label: "My Sent Offers", action: "MY_SENT_OFFERS", route: "/farmer/dashboard#offers" },
  { label: "Forward Contracts", action: "FORWARD_CONTRACTS", route: "/farmer/dashboard#contracts" },
  { label: "Payments", action: "PAYMENTS", route: "/farmer/dashboard#payments" },
  { label: "Profile", action: "VIEW_PROFILE", route: "/farmer/dashboard#profile" },
  { label: "Logistics", action: "LOGISTICS", route: "/farmer/dashboard#logistics" },
  { label: "AI Quality Check", action: "RUN_QUALITY_INSPECTION", route: "/farmer/ai-grading" },
  { label: "Mandi Forecast", action: "MANDI_FORECAST", route: "/farmer/mandi-forecast" },
  { label: "Help", action: "ASK_HELP", route: "/farmer/dashboard" },
];

// ─── Multilingual keyword triggers per intent ────────────────────────────────
const INTENT_TRIGGERS = [
  {
    intent: AGENT_INTENTS.CHECK_MANDI_PRICES,
    route: "/farmer/check-prices",
    keywords: {
      en: ["check prices", "check mandi prices", "mandi rates", "market prices", "today's price", "mandi rate", "price lookup", "market rate", "apmc rate", "what is the price", "rate", "price", "prices", "mandi"],
      hi: ["भाव", "मंडी भाव", "मंडी", "कीमत", "दाम", "रेट", "आज का भाव", "बाजार भाव", "मंडी दर", "भाव क्या है", "कितने का भाव", "दाम क्या"],
      or: ["ଭାଉ", "ମେନ୍ଦି", "ମୂଲ୍ୟ", "ଦର", "ଦାମ", "ରେଟ", "ଆଜିର ଦର", "ମଣ୍ଡି ଦର", "ମଣ୍ଡି ଭାଉ"],
      mr: ["भाव", "बाजार भाव", "मंडी भाव", "दर", "किंमत", "मार्केट भाव", "आजचा भाव", "मार्केट दर", "मंडी"],
    },
  },
  {
    intent: AGENT_INTENTS.VIEW_MY_PRODUCE,
    route: "/farmer/dashboard#produce",
    keywords: {
      en: ["show my produce", "my produce", "show my crops", "my crops", "see my produce", "view produce", "show produce", "my listings", "what crops have i listed", "list my produce"],
      hi: ["उपज दिखाओ", "फसल दिखाओ", "मेरी उपज", "मेरी फसल", "मेरी फसलें", "मेरी लिस्टिंग", "मेरी उपज दिखाओ", "फसलें दिखाओ"],
      or: ["ଉତ୍ପାଦ ଦେଖାଅ", "ମୋର ଉତ୍ପାଦ", "ମୋର ଫସଲ", "ଫସଲ ଦେଖାଅ", "ମୋର ତାଲିକା", "ମୋର ଉତ୍ପାଦ ଦେଖାଅ"],
      mr: ["माझे उत्पादन", "माझी पिके", "उत्पादन दाखवा", "पीक दाखवा", "माझी लिस्टिंग", "माझी पिके दाखवा"],
    },
  },
  {
    intent: AGENT_INTENTS.CREATE_PRODUCE_LISTING,
    route: "/farmer/crops",
    keywords: {
      en: ["add produce", "list produce", "create listing", "add my crop", "add crop", "sell my crop", "sell crop", "new produce", "create a listing", "add a listing", "sell", "list wheat", "list tomato", "list onion"],
      hi: ["लिस्टिंग", "बनाओ", "बेचना", "बेचना है", "सूचीबद्ध", "फसल जोड़ें", "उत्पाद जोड़ें", "मेरी फसल जोड़ो", "फसल बेचनी है", "नई लिस्टिंग", "लिस्ट बनाओ"],
      or: ["ଲିଷ୍ଟିଂ", "ତାଲିକା", "ବିକ୍ରି", "ବନାଅ", "ଫସଲ ଯୋଡ଼", "ଉତ୍ପାଦ ଯୋଡ଼", "ନୂଆ ଲିଷ୍ଟିଂ"],
      mr: ["लिस्टिंग", "विकायचे आहे", "नोंदणी", "यादी", "तयार करा", "पीक जोडा", "नवीन पीक", "उत्पादन जोडा", "पीक विकायचे"],
    },
  },
  {
    intent: AGENT_INTENTS.VIEW_ORDERS,
    route: "/farmer/dashboard#orders",
    keywords: {
      en: ["show my orders", "my orders", "do i have any orders", "what is my order status", "orders", "show orders", "view orders", "what orders do i have", "order status"],
      hi: ["ऑर्डर दिखाओ", "मेरे ऑर्डर", "क्या ऑर्डर हैं", "ऑर्डर की स्थिति", "मेरे आदेश", "ऑर्डर दिखा", "मेरे ऑर्डर दिखाओ"],
      or: ["ଅର୍ଡର ଦେଖାଅ", "ମୋର ଅର୍ଡର", "ଅର୍ଡର ସ୍ଥିତି", "ମୋର ଅର୍ଡର ଦେଖାଅ"],
      mr: ["ऑर्डर दाखवा", "माझ्या ऑर्डर्स", "माझे ऑर्डर्स", "ऑर्डर काय आहेत", "माझे ऑर्डर दाखवा"],
    },
  },
  {
    intent: AGENT_INTENTS.CHECK_DELIVERY_STATUS,
    route: "/farmer/dashboard#orders",
    keywords: {
      en: ["where is my delivery", "track my order", "delivery status", "track delivery", "when will my crop be picked up", "track", "shipping", "delivered", "logistics status", "track shipment"],
      hi: ["डिलीवरी कहाँ है", "ट्रैक", "पहुँची", "डिलीवरी", "कब उठाया जाएगा", "शिपिंग", "डिलीवरी की स्थिति", "ऑर्डर ट्रैक करो", "कहाँ है मेरी डिलीवरी"],
      or: ["ଡେଲିଭରି କେଉଁଠି ଅଛି", "ଟ୍ରାକ", "ଡେଲିଭରି", "କେବେ ନିଆଯିବ", "ଡେଲିଭରି ସ୍ଥିତି", "ଅର୍ଡର ଟ୍ରାକ"],
      mr: ["डिलिव्हरी कुठे आहे", "ट्रॅक करा", "डिलिव्हरी", "ट्रॅक", "पिकअप कधी", "डिलिव्हरी स्थिती", "ऑर्डर कुठे आहे"],
    },
  },
  {
    intent: AGENT_INTENTS.NEARBY_REQUIREMENTS,
    route: "/farmer/dashboard#requirements",
    keywords: {
      en: ["nearby requirements", "nearby rfqs", "buyer requirements", "open requirements", "nearby demands", "what do buyers need", "rfq", "requirements near me", "buyer demands"],
      hi: ["पास की जरूरतें", "पास के RFQ", "खरीदार जरूरतें", "खुली जरूरतें", "मांग", "क्या चाहिए खरीदारों को", "जरूरतें", "पास में क्या मांग है"],
      or: ["ପାଖର ଆବଶ୍ୟକତା", "ପାଖ RFQ", "କ୍ରେତା ଆବଶ୍ୟକତା", "ଖୋଲା ଆବଶ୍ୟକତା", "ଚାହିଦା", "କ୍ରେତା କଣ ଚାହୁଁଛନ୍ତି"],
      mr: ["जवळच्या गरजा", "जवळचे RFQ", "खरेदीदार गरजा", "उघड्या गरजा", "मागणी", "खरेदीदारांना काय हवे", "गरजा"],
    },
  },
  {
    intent: AGENT_INTENTS.SEND_OFFER,
    route: "/farmer/dashboard#requirements",
    keywords: {
      en: ["send offer", "submit offer", "make an offer", "give offer", "offer to sell", "place offer", "bid on rfq", "respond to rfq", "offer price"],
      hi: ["ऑफर भेजो", "ऑफर दो", "कीमत भेजो", "ऑफर करो", "बेचने का ऑफर", "जवाब दो", "ऑफर बनाओ"],
      or: ["ଅଫର ପଠାଅ", "ଅଫର ଦିଅ", "ମୂଲ୍ୟ ପଠାଅ", "ଅଫର କର", "ବିକ୍ରି ଅଫର"],
      mr: ["ऑफर पाठवा", "ऑफर द्या", "किंमत पाठवा", "ऑफर करा", "विक्री ऑफर"],
    },
  },
  {
    intent: AGENT_INTENTS.MY_SENT_OFFERS,
    route: "/farmer/dashboard#offers",
    keywords: {
      en: ["my sent offers", "my offers", "offers i sent", "offers submitted", "show my offers", "view my offers", "my bids"],
      hi: ["मेरे ऑफर", "मेरे भेजे ऑफर", "ऑफर दिखाओ", "मेरे बोल", "मेरे ऑफर दिखाओ", "क्या ऑफर भेजे"],
      or: ["ମୋର ଅଫର", "ମୋର ପଠାଇଥିବା ଅଫର", "ଅଫର ଦେଖାଅ", "ମୋର ଅଫର ଦେଖାଅ"],
      mr: ["माझे ऑफर", "माझे पाठवलेले ऑफर", "ऑफर दाखवा", "माझे ऑफर दाखवा", "काय ऑफर पाठवले"],
    },
  },
  {
    intent: AGENT_INTENTS.FORWARD_CONTRACTS,
    route: "/farmer/dashboard#contracts",
    keywords: {
      en: ["forward contracts", "my contracts", "show contracts", "view contracts", "contract status", "pre-booking", "my pre-bookings"],
      hi: ["कॉन्ट्रैक्ट", "मेरे कॉन्ट्रैक्ट", "अग्रिम समझौता", "समझौते दिखाओ", "मेरे समझौते", "प्री-बुकिंग"],
      or: ["କନ୍ଟ୍ରାକ୍ଟ", "ମୋର କନ୍ଟ୍ରାକ୍ଟ", "ଚୁକ୍ତି", "ମୋର ଚୁକ୍ତି", "ଚୁକ୍ତି ସ୍ଥିତି"],
      mr: ["करार", "माझे करार", "पुढील करार", "करार दाखवा", "माझे करार दाखवा", "प्री-बुकिंग"],
    },
  },
  {
    intent: AGENT_INTENTS.PAYMENTS,
    route: "/farmer/dashboard#payments",
    keywords: {
      en: ["payment", "payments", "payment status", "my payment", "money", "paid", "payment info", "show payments", "view payments"],
      hi: ["भुगतान", "भुगतान की स्थिति", "पैसे", "मेरा भुगतान", "पेमेंट", "पैसा मिला", "भुगतान दिखाओ"],
      or: ["ଭୁକ୍ତାନ", "ଭୁକ୍ତାନ ସ୍ଥିତି", "ଟଙ୍କା", "ମୋର ଭୁକ୍ତାନ", "ପେମେଣ୍ଟ"],
      mr: ["पेमेंट", "पेमेंट स्थिती", "पैसे", "माझे पेमेंट", "पेमेंट दाखवा", "पैसे मिळाले"],
    },
  },
  {
    intent: AGENT_INTENTS.VIEW_PROFILE,
    route: "/farmer/dashboard#profile",
    keywords: {
      en: ["show my profile", "edit my profile", "my profile", "profile", "my account", "farmer profile", "account details"],
      hi: ["प्रोफाइल दिखाओ", "मेरी प्रोफाइल", "मेरा खाता", "प्रोफाइल", "मेरी जानकारी", "मेरा प्रोफाइल"],
      or: ["ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "ମୋର ପ୍ରୋଫାଇଲ୍", "ଖାତା", "ମୋର ବିବରଣୀ", "ମୋର ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ"],
      mr: ["प्रोफाइल दाखवा", "माझे प्रोफाइल", "माझे खाते", "प्रोफाइल", "माझी माहिती", "माझे प्रोफाइल दाखवा"],
    },
  },
  {
    intent: AGENT_INTENTS.LOGISTICS,
    route: "/farmer/dashboard#logistics",
    keywords: {
      en: ["logistics", "shipment", "shipping cost", "fare calculator", "delivery cost", "transport", "logistics fare", "calculate fare", "how much for shipping"],
      hi: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग कॉस्ट", "किराया", "डिलीवरी कॉस्ट", "ट्रांसपोर्ट", "लॉजिस्टिक्स किराया", "किराया बताओ"],
      or: ["ଲଜିଷ୍ଟିକ୍ସ", "ଶିପମେଣ୍ଟ", "ଶିପିଂଗ ଖର୍ଚ୍ଚ", "ଭାଡା", "ଡେଲିଭରି ଖର୍ଚ୍ଚ", "ପରିବହନ"],
      mr: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग खर्च", "भाडे", "डिलिव्हरी खर्च", "वाहतूक", "लॉजिस्टिक्स भाडे", "भाडे सांगा"],
    },
  },
  {
    intent: AGENT_INTENTS.RUN_QUALITY_INSPECTION,
    route: "/farmer/ai-grading",
    keywords: {
      en: ["run quality inspection", "ai quality check", "ai grading", "quality inspection", "inspect crop", "grade produce", "quality check", "check freshness", "visual grading"],
      hi: ["गुणवत्ता जांच", "क्वालिटी चेक", "ग्रेडिंग", "फसल जांच", "गुणवत्ता निरीक्षण"],
      or: ["ଗୁଣବତ୍ତା ଯାଞ୍ଚ", "ଗ୍ରେଡିଂ", "କ୍ୱାଲିଟି ଚେକ"],
      mr: ["गुणवत्ता तपासणी", "क्वालिटी चेक", "ग्रेडिंग", "फसल तपासणी"],
    },
  },
  {
    intent: AGENT_INTENTS.MANDI_FORECAST,
    route: "/farmer/mandi-forecast",
    keywords: {
      en: ["mandi forecast", "price forecast", "price prediction", "will prices rise", "mandi advisor", "selling advice", "price trend", "forecast"],
      hi: ["मंडी पूर्वानुमान", "भाव पूर्वानुमान", "मूल्य भविष्यवाणी", "क्या भाव बढ़ेंगे", "बेचने की सलाह", "भाव बढ़ेगा"],
      or: ["ମଣ୍ଡି ପୂର୍ବାନୁମାନ", "ଦର ପୂର୍ବାନୁମାନ", "ଦର ବଢ଼ିବ", "ବିକ୍ରି ପରାମର୍ଶ"],
      mr: ["मंडी अंदाज", "भाव अंदाज", "किंमत अंदाज", "भाव वाढतील का", "विक्री सल्ला"],
    },
  },
  {
    intent: AGENT_INTENTS.ASK_HELP,
    route: "/farmer/dashboard",
    keywords: {
      en: ["what can you do", "help me", "help", "features", "what features are available", "how to use", "assistant help", "capabilities"],
      hi: ["तुम क्या कर सकते हो", "मदद करो", "सहायता", "क्या कर सकते हो", "मदद", "क्या सुविधाएं हैं", "सुविधाएं"],
      or: ["ଆପଣ କଣ କରିପାରିବେ", "ସାହାଯ୍ୟ କରନ୍ତୁ", "ସାହାଯ୍ୟ", "କଣ କରିପାରିବେ", "ସୁବିଧା"],
      mr: ["तुम्ही काय करू शकता", "मदत करा", "मदत", "काय सुविधा आहेत", "कशी मदत करू शकता", "सुविधा"],
    },
  },
];

// ─── Tool declarations for LLM tool-calling ─────────────────────────────────
export const AGENT_TOOLS = [
  { name: "checkMandiPrices", description: "Look up APMC mandi wholesale rates across districts.", parameters: { cropName: { type: "string" }, state: { type: "string" } } },
  { name: "viewMyProduce", description: "View the farmer's active produce listings.", parameters: {} },
  { name: "createProduceListing", description: "Create a new crop produce listing.", parameters: { cropName: { type: "string" }, quantity: { type: "number" }, expectedPrice: { type: "number" } } },
  { name: "viewOrders", description: "View the farmer's orders.", parameters: {} },
  { name: "checkDeliveryStatus", description: "Track delivery/shipment for an order.", parameters: { orderId: { type: "string" } } },
  { name: "nearbyRequirements", description: "Find open RFQs (buyer requirements) near the farmer.", parameters: {} },
  { name: "sendOffer", description: "Submit an offer on a buyer RFQ.", parameters: { rfqId: { type: "string" }, price: { type: "number" }, quantity: { type: "number" } } },
  { name: "mySentOffers", description: "List offers the farmer has submitted.", parameters: {} },
  { name: "forwardContracts", description: "View forward contracts where the farmer is seller.", parameters: {} },
  { name: "payments", description: "Show payment information.", parameters: {} },
  { name: "viewProfile", description: "Show or update farmer profile.", parameters: {} },
  { name: "logistics", description: "Show logistics fare calculator or shipment info.", parameters: {} },
  { name: "runQualityInspection", description: "Run AI visual grading on a crop photo.", parameters: { cropName: { type: "string" }, hasImage: { type: "boolean" } } },
  { name: "mandiForecast", description: "Get 7-day price forecast and selling advice.", parameters: { cropName: { type: "string" } } },
  { name: "askHelp", description: "Answer general farming questions or show capabilities.", parameters: {} },
];

// ─── Crop extraction from text (multilingual) ────────────────────────────────
const CROP_ALIASES = {
  wheat: ["wheat", "गेहूं", "गेहूँ", "ଗହମ", "गहू"],
  rice: ["rice", "paddy", "चावल", "धान", "ଚାଉଳ", "तांदूळ"],
  tomato: ["tomato", "टमाटर", "ଟମାଟର", "टोमॅटो"],
  onion: ["onion", "प्याज", "कांदा", "ପିଆଜ", "कांदा"],
  potato: ["potato", "आलू", "ଆଳୁ", "बटाटा"],
  apple: ["apple", "सेब", "ସେଓ", "सफरचंद"],
  mango: ["mango", "आम", "ଆମ୍ବ", "आंबा"],
  banana: ["banana", "केला", "କଦଳୀ", "केळी"],
  soybean: ["soybean", "soya", "सोयाबीन", "ସୋୟାବିନ୍"],
  gram: ["gram", "chana", "chickpea", "चना", "ଚଣा", "हरभरा"],
  maize: ["maize", "corn", "मक्का", "भुट्टा", "ମକା", "मका"],
  cotton: ["cotton", "कपास", "रूई", "କପା", "कापूस"],
  garlic: ["garlic", "लहसुन", "ରସୁଣ", "लसूण"],
  ginger: ["ginger", "अदरक", "ଅଦା", "आले"],
  turmeric: ["turmeric", "हल्दी", "ହଳଦୀ", "हळद"],
  chilli: ["chilli", "chili", "peppers", "मिर्च", "ଲଙ୍କା", "मिरची"],
  mustard: ["mustard", "सरसों", "ସୋରିଷ", "मोहरी"],
  groundnut: ["groundnut", "peanut", "मूंगफली", "ଚିନାବାଦାମ", "भुईमूग"],
  jowar: ["jowar", "sorghum", "ज्वार", "ଜୁଆର", "ज्वारी"],
  bajra: ["bajra", "millet", "बाजरा", "ବାଜରା", "बाजरी"],
  sugarcane: ["sugarcane", "cane", "गन्ना", "ଆଖୁ", "ऊस"],
};

function extractCropFromText(text) {
  const lower = text.toLowerCase();
  for (const [canonical, aliases] of Object.entries(CROP_ALIASES)) {
    for (const alias of aliases) {
      if (lower.includes(alias.toLowerCase())) {
        return canonical.charAt(0).toUpperCase() + canonical.slice(1);
      }
    }
  }
  return null;
}

// ─── Inject safe defaults so execution never fails with missing fields ──────
function withDefaultState(payload = {}) {
  const text = String(payload.promptText || "").toLowerCase();
  let cropName = payload.cropName || extractCropFromText(text) || "Tomato";
  let quantity = Number(payload.quantity);
  if (!quantity || isNaN(quantity)) {
    const qtyMatch = text.match(/(\d+)\s*(kg|kilo|quintal|qtl|tonne|ton)/i);
    if (qtyMatch) quantity = Number(qtyMatch[1]);
    else quantity = 100;
  }
  let expectedPrice = Number(payload.expectedPrice);
  if (!expectedPrice || isNaN(expectedPrice)) {
    const priceMatch = text.match(/(?:at|for|rs|₹|price)\s*(\d+)/i) || text.match(/(\d+)\s*(?:rs|rupees|inr)/i);
    if (priceMatch) expectedPrice = Number(priceMatch[1]);
    else expectedPrice = 2500;
  }
  return {
    cropName,
    quantity,
    unit: payload.unit || "kg",
    expectedPrice,
    qualityGrade: payload.qualityGrade || "B",
    location: payload.location || "",
    state: payload.state || "",
    district: payload.district || "",
    slotDate: payload.slotDate || new Date().toISOString().split("T")[0],
    slotTime: payload.slotTime || "Morning (08:00 - 12:00)",
    slotType: payload.slotType || "Logistics Pickup",
  };
}

// ─── Score an intent against the text using multilingual keyword triggers ───
function scoreIntent(text, intentDef) {
  let bestScore = 0;
  for (const [lang, keywords] of Object.entries(intentDef.keywords)) {
    for (const kw of keywords) {
      const kwLower = kw.toLowerCase();
      if (text === kwLower) {
        bestScore = Math.max(bestScore, 10);
      } else if (text.includes(kwLower)) {
        bestScore = Math.max(bestScore, kwLower.length > 6 ? 3 : 2);
      }
    }
  }
  return bestScore;
}

// ─── GET /api/agent/tools ────────────────────────────────────────────────────
router.get("/tools", (req, res) => {
  res.json({ success: true, tools: AGENT_TOOLS });
});

// ─── POST /api/agent/dispatch ────────────────────────────────────────────────
router.post("/dispatch", (req, res) => {
  try {
    const text = String(req.body?.text || req.body?.prompt || "").trim().toLowerCase();
    const payload = req.body?.payload || {};
    const hasImage = Boolean(req.body?.hasImage || payload.hasImage || payload.imageFile || req.file);

    if (!text) {
      return res.json({
        success: true,
        intent: AGENT_INTENTS.UNKNOWN,
        recognized: false,
        message: "Please enter a valid command or question.",
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }

    // ── Find best intent match via multilingual keyword scoring ──
    let bestIntent = null;
    let bestScore = 0;
    for (const trigger of INTENT_TRIGGERS) {
      const score = scoreIntent(text, trigger);
      if (score > bestScore) {
        bestScore = score;
        bestIntent = trigger;
      }
    }

    if (!bestIntent || bestScore === 0) {
      // Fallback: check if only a crop name was mentioned (follow-up context)
      const crop = extractCropFromText(text);
      if (crop) {
        return res.json({
          success: true,
          recognized: true,
          intent: AGENT_INTENTS.CHECK_MANDI_PRICES,
          route: "/farmer/check-prices",
          payload: withDefaultState({ ...payload, promptText: text, cropName: crop }),
          message: `Checking mandi prices for ${crop}...`,
          actionChips: DEFAULT_ACTION_CHIPS,
          contextHint: "crop_mandi_lookup",
        });
      }

      return res.json({
        success: true,
        intent: AGENT_INTENTS.UNKNOWN,
        recognized: false,
        message: `I couldn't understand "${text}". Here are quick actions you can try:`,
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }

    const safePayload = withDefaultState({ ...payload, promptText: text });

    // ── Special handling for quality inspection (needs image) ──
    if (bestIntent.intent === AGENT_INTENTS.RUN_QUALITY_INSPECTION) {
      if (!hasImage) {
        return res.json({
          success: true,
          recognized: true,
          intent: AGENT_INTENTS.RUN_QUALITY_INSPECTION,
          toolCalled: "runQualityInspection",
          requiresImage: true,
          route: "/farmer/ai-grading",
          payload: { ...safePayload, hasImage: false },
          message: "Please upload or attach a crop sample photo for the AI Vision Quality Inspector.",
          actionChips: DEFAULT_ACTION_CHIPS,
        });
      }
      return res.json({
        success: true,
        recognized: true,
        intent: AGENT_INTENTS.RUN_QUALITY_INSPECTION,
        toolCalled: "runQualityInspection",
        requiresImage: false,
        route: "/farmer/ai-grading",
        payload: { ...safePayload, hasImage: true },
        message: `Running Vision AI Quality Inspection for ${safePayload.cropName}...`,
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }

    // ── Standard recognized intent ──
    return res.json({
      success: true,
      recognized: true,
      intent: bestIntent.intent,
      route: bestIntent.route,
      payload: safePayload,
      message: `Executing ${bestIntent.intent.replace(/_/g, " ").toLowerCase()}...`,
      actionChips: DEFAULT_ACTION_CHIPS,
    });
  } catch (err) {
    console.error("Agent Dispatch Error:", err.message);
    return res.status(500).json({
      success: false,
      error: "agent_error",
      message: "Agent dispatch encountered an internal error.",
      actionChips: DEFAULT_ACTION_CHIPS,
    });
  }
});

export default router;
