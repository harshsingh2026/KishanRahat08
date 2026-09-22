import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { OPENAI_API_KEY } from "../config/env.js";
import { callLLM } from "./ai.js";

const router = Router();

// All agent routes require a valid JWT so dispatch/tools are never callable
// unauthenticated (the client still falls back to its local parser offline).
router.use(authenticate);

// ─── Intent Constants ────────────────────────────────────────────────────────
export const AGENT_INTENTS = {
  CHECK_MANDI_PRICES: "CHECK_MANDI_PRICES",
  VIEW_MY_PRODUCE: "VIEW_MY_PRODUCE",
  CREATE_PRODUCE_LISTING: "CREATE_PRODUCE_LISTING",
  DELETE_PRODUCE: "DELETE_PRODUCE",
  VIEW_ORDERS: "VIEW_ORDERS",
  CHECK_DELIVERY_STATUS: "CHECK_DELIVERY_STATUS",
  NEARBY_REQUIREMENTS: "NEARBY_REQUIREMENTS",
  SEND_OFFER: "SEND_OFFER",
  MY_SENT_OFFERS: "MY_SENT_OFFERS",
  FORWARD_CONTRACTS: "FORWARD_CONTRACTS",
  PAYMENTS: "PAYMENTS",
  VIEW_PROFILE: "VIEW_PROFILE",
  UPDATE_PROFILE: "UPDATE_PROFILE",
  LOGISTICS: "LOGISTICS",
  BOOK_VEHICLE: "BOOK_VEHICLE",
  SEARCH_CROPS: "SEARCH_CROPS",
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
  { label: "Pending Orders", action: "VIEW_ORDERS", route: "/farmer/dashboard#orders" },
  { label: "Delivery Tracking", action: "CHECK_DELIVERY_STATUS", route: "/farmer/dashboard#orders" },
  { label: "Nearby Requirements", action: "NEARBY_REQUIREMENTS", route: "/farmer/dashboard#requirements" },
  { label: "My Sent Offers", action: "MY_SENT_OFFERS", route: "/farmer/dashboard#offers" },
  { label: "Forward Contracts", action: "FORWARD_CONTRACTS", route: "/farmer/dashboard#contracts" },
  { label: "Payments", action: "PAYMENTS", route: "/farmer/dashboard#payments" },
  { label: "Profile", action: "VIEW_PROFILE", route: "/farmer/dashboard#profile" },
  { label: "Update Profile", action: "UPDATE_PROFILE", route: "/farmer/dashboard#profile" },
  { label: "Logistics", action: "LOGISTICS", route: "/farmer/dashboard#logistics" },
  { label: "Book Vehicle", action: "BOOK_VEHICLE", route: "/logistics/dashboard" },
  { label: "Search Crops", action: "SEARCH_CROPS", route: "/buyer/dashboard" },
  { label: "AI Quality Check", action: "RUN_QUALITY_INSPECTION", route: "/farmer/ai-grading" },
  { label: "Mandi Forecast", action: "MANDI_FORECAST", route: "/farmer/mandi-forecast" },
  { label: "Help", action: "ASK_HELP", route: "/farmer/dashboard" },
];

// ─── Tool declarations for LLM tool-calling ─────────────────────────────────
export const AGENT_TOOLS = [
  { name: "checkMandiPrices", description: "Look up APMC mandi wholesale rates across districts.", parameters: { cropName: { type: "string" }, state: { type: "string" } } },
  { name: "viewMyProduce", description: "View the farmer's active produce listings.", parameters: {} },
  { name: "createProduceListing", description: "Create a new crop produce listing.", parameters: { cropName: { type: "string" }, quantity: { type: "number" }, unit: { type: "string" }, expectedPrice: { type: "number" } } },
  { name: "deleteProduce", description: "Delete an existing produce listing for a crop.", parameters: { cropName: { type: "string" } } },
  { name: "viewOrders", description: "View the farmer's orders or pending orders.", parameters: { filter: { type: "string" } } },
  { name: "checkDeliveryStatus", description: "Track delivery/shipment for an order.", parameters: { orderId: { type: "string" } } },
  { name: "nearbyRequirements", description: "Find open RFQs (buyer requirements) near the farmer.", parameters: {} },
  { name: "sendOffer", description: "Submit an offer on a buyer RFQ.", parameters: { rfqId: { type: "string" }, price: { type: "number" }, quantity: { type: "number" } } },
  { name: "mySentOffers", description: "List offers the farmer has submitted.", parameters: {} },
  { name: "forwardContracts", description: "View forward contracts where the farmer is seller.", parameters: {} },
  { name: "payments", description: "Show payment information.", parameters: {} },
  { name: "viewProfile", description: "Show farmer profile details.", parameters: {} },
  { name: "updateProfile", description: "Update profile information such as name or location.", parameters: { name: { type: "string" }, location: { type: "string" } } },
  { name: "logistics", description: "Show logistics fare calculator or shipment info.", parameters: {} },
  { name: "bookVehicle", description: "Book or reserve a logistics transport vehicle or truck.", parameters: { vehicleType: { type: "string" } } },
  { name: "searchCrops", description: "Search available marketplace crop produce.", parameters: { cropName: { type: "string" } } },
  { name: "runQualityInspection", description: "Run AI visual grading on a crop photo.", parameters: { cropName: { type: "string" }, hasImage: { type: "boolean" } } },
  { name: "mandiForecast", description: "Get 7-day price forecast and selling advice.", parameters: { cropName: { type: "string" } } },
  { name: "askHelp", description: "Answer general farming questions or show capabilities.", parameters: {} },
];

// ─── Intent -> tool name + UI route ──────────────────────────────────────────
const INTENT_MOVE = {
  CHECK_MANDI_PRICES: { tool: "checkMandiPrices", route: "/farmer/check-prices", isActionOnly: true },
  VIEW_MY_PRODUCE: { tool: "viewMyProduce", route: "/farmer/crops", isActionOnly: true },
  CREATE_PRODUCE_LISTING: { tool: "createProduceListing", route: "/farmer/crops", isActionOnly: false },
  DELETE_PRODUCE: { tool: "deleteProduce", route: "/farmer/crops", isActionOnly: true },
  VIEW_ORDERS: { tool: "viewOrders", route: "/farmer/dashboard#orders", isActionOnly: true },
  CHECK_DELIVERY_STATUS: { tool: "checkDeliveryStatus", route: "/farmer/dashboard#orders", isActionOnly: true },
  NEARBY_REQUIREMENTS: { tool: "nearbyRequirements", route: "/farmer/dashboard#requirements", isActionOnly: true },
  SEND_OFFER: { tool: "sendOffer", route: "/farmer/dashboard#requirements", isActionOnly: true },
  MY_SENT_OFFERS: { tool: "mySentOffers", route: "/farmer/dashboard#offers", isActionOnly: true },
  FORWARD_CONTRACTS: { tool: "forwardContracts", route: "/farmer/dashboard#contracts", isActionOnly: true },
  PAYMENTS: { tool: "payments", route: "/farmer/dashboard#payments", isActionOnly: true },
  VIEW_PROFILE: { tool: "viewProfile", route: "/farmer/dashboard#profile", isActionOnly: true },
  UPDATE_PROFILE: { tool: "updateProfile", route: "/farmer/dashboard#profile", isActionOnly: true },
  LOGISTICS: { tool: "logistics", route: "/farmer/dashboard#logistics", isActionOnly: true },
  BOOK_VEHICLE: { tool: "bookVehicle", route: "/logistics/dashboard", isActionOnly: true },
  SEARCH_CROPS: { tool: "searchCrops", route: "/buyer/dashboard", isActionOnly: true },
  RUN_QUALITY_INSPECTION: { tool: "runQualityInspection", route: "/farmer/ai-grading", isActionOnly: false },
  MANDI_FORECAST: { tool: "mandiForecast", route: "/farmer/mandi-forecast", isActionOnly: false },
  ASK_HELP: { tool: "askHelp", route: "/farmer/dashboard", isActionOnly: true },
};

// ─── Multilingual keyword triggers per intent ────────────────────────────────
const INTENT_TRIGGERS = [
  {
    intent: AGENT_INTENTS.CHECK_MANDI_PRICES,
    keywords: [
      "check prices", "check mandi prices", "mandi rates", "market prices", "today's price", "mandi rate", "price lookup", "market rate", "apmc rate", "what is the price", "rate", "price", "prices", "mandi", "bhau", "mandi bhav", "mandi rate batao", "bhav batao", "mandi ka bhav batao", "aalu ka mandi bhav batao",
      "मंडी का भाव दिखाओ", "मंडी का भाव बताओ", "मंडी का भाव", "मंडी भाव दिखाओ", "मंडी भाव बताओ", "मंडी भाव", "मंडी का रेट", "मंडी रेट",
      "आज का भाव", "आज का मंडी भाव", "बाजार भाव", "बाजार का भाव", "मंडी दर", "भाव क्या है", "भाव बताओ", "भाव दिखाओ", "रेट बताओ", "रेट दिखाओ",
      "दाम बताओ", "दाम दिखाओ", "कीमत बताओ", "कीमत दिखाओ", "भाव कितना है", "रेट कितना है", "भाव", "दाम", "रेट", "कीमत", "मंडी",
      "ଭାଉ", "ମେନ୍ଦି", "ମୂଲ୍ୟ", "ଦର", "ଦାମ", "ରେଟ", "ଆଜିର ଦର", "ମଣ୍ଡି ଦର", "ମଣ୍ଡି ଭାଉ", "दर", "किंमत", "मार्केट भाव", "आजचा भाव", "मार्केट दर",
    ],
  },
  {
    intent: AGENT_INTENTS.VIEW_MY_PRODUCE,
    keywords: [
      "show my produce", "my produce", "show my crops", "my crops", "see my produce", "view produce", "show produce", "my listings", "what crops have i listed", "view my produce", "check my produce", "open my produce", "my crop listings", "meri fasal dikhao", "meri fasal batao", "meri upaj dikhao",
      "मेरी फसल दिखाओ", "मेरी फसलें दिखाओ", "मैंने कौन सी फसल जोड़ी है", "मेरी उपज दिखाओ", "मेरी फसल बताओ", "मेरी फसलें बताओ",
      "मेरी उपज बताओ", "मेरी उपज दिखा", "मेरी फसल दिखा", "मेरी कौन सी फसल है", "मेरी फसलें क्या हैं",
      "मैंने क्या फसल जोड़ी है", "मेरी जोड़ी गई फसलें", "मेरी जोड़ी हुई फसलें",
      "मेरी लिस्टिंग", "मेरी लिस्टिंग दिखाओ", "मेरी लिस्टिंग बताओ",
      "उपज दिखाओ", "उपज बताओ", "उपज देखें", "फसल दिखाओ", "फसलें दिखाओ", "फसल देखें", "फसलें देखें",
      "ଉତ୍ପାଦ ଦେଖାଅ", "ମୋର ଉତ୍ପାଦ", "ମୋର ଫସଲ", "ଫସଲ ଦେଖାଅ", "ମୋର ତାଲିକା", "ମୋର ଉତ୍ପାଦ ଦେଖାଅ", "माझे उत्पादन", "माझी पिके", "उत्पादन दाखवा", "पीक दाखवा", "माझी लिस्टिंग", "माझी पिके दाखवा", "माझे उत्पादन दाखवा",
    ],
  },
  {
    intent: AGENT_INTENTS.CREATE_PRODUCE_LISTING,
    keywords: [
      "add produce", "list produce", "create listing", "add my crop", "list my crop", "list crop", "add crop", "sell my crop", "sell crop", "new produce", "create a listing", "add a listing", "list my wheat", "list my tomato", "list my onion", "list my potato", "list wheat", "list tomato", "list onion", "add wheat", "add tomato", "add", "list", "sell", "listing", "fasal jodo", "fasal jodna hai", "nayi fasal jodo", "meri fasal jodo", "fasal add karo", "fasal bechni hai", "fasal becho",
      "फसल जोड़ो", "मेरी फसल जोड़ो", "फसल जोड़ना है", "नई फसल जोड़नी है", "नई फसल जोड़ना है", "नई फसल जोड़ो", "नई फसल जोड़ें",
      "मैं अपनी फसल जोड़ना चाहता हूँ", "मैं अपनी फसल जोड़ना चाहता हूं", "अपनी फसल जोड़ना", "फसल जोड़ना चाहता", "फसल जोड़ना चाहती",
      "मुझे फसल ऐड करनी है", "फसल ऐड करनी है", "फसल ऐड करना है", "फसल ऐड करो", "फसल ऐड करें", "फसल ऐड",
      "फसल add करो", "फसल add करें", "फसल add करनी है", "फसल add करना है", "फसल add", "मेरी फसल ऐड करो", "मेरी फसल add करो",
      "फसल जोड़ें", "फसल जोड़ना", "फसल जोड़नी", "उपज जोड़ो", "उपज जोड़ें", "उपज जोड़ना है",
      "फसल बेचनी है", "फसल बेचना है", "बेचना है", "मेरी फसल बेचो", "फसल बेचो", "फसल बेचें",
      "उत्पाद जोड़ें", "उत्पाद जोड़ो", "नई लिस्टिंग", "लिस्टिंग बनाओ", "लिस्टिंग बनाएं", "सूचीबद्ध",
      "ଫସଲ ଯୋଡ଼", "ଉତ୍ପାଦ ଯୋଡ଼", "ନୂଆ ଲିଷ୍ଟିଂ", "ଫସଲ ବିକ୍ରି", "ଲିଷ୍ଟିଂ ବନାଅ", "ଯୋଡ଼", "पीक जोडा", "नवीन पीक", "उत्पादन जोडा", "पीक विकायचे", "नवीन लिस्टिंग", "लिस्टिंग करा", "पीक विक्री", "जोडा",
    ],
  },
  {
    intent: AGENT_INTENTS.DELETE_PRODUCE,
    keywords: [
      "delete produce", "delete listing", "remove crop", "remove produce", "delete my produce", "delete crop", "delete my crop", "delete", "remove", "fasal hatao", "listing hatao", "fasal delete karo",
      "हटाओ", "डिलीट", "फसल हटाओ", "लिस्टिंग हटाओ", "डिलीट करो", "हटाना", "हटा दो", "मेरी फसल हटाओ", "फसल हटाएं",
      "ହଟାଅ", "ଡିଲିଟ", "ଲିଷ୍ଟିଂ ହଟାଅ", "हटवा", "डीलीट करा", "पीक हटवा",
    ],
  },
  {
    intent: AGENT_INTENTS.VIEW_ORDERS,
    keywords: [
      "show my orders", "my orders", "do i have any orders", "what is my order status", "orders", "show orders", "view orders", "what orders do i have", "order status", "show pending orders", "pending orders", "pending order", "mere order dikhao", "mere order batao", "mere kitne order hain",
      "लंबित ऑर्डर", "लंबित ऑर्डर दिखाओ", "पेंडिंग ऑर्डर", "पेंडिंग ऑर्डर दिखाओ", "बाकी ऑर्डर", "बाकी ऑर्डर दिखाओ", "माझे प्रलंबित ऑर्डर्स", "open orders",
      "मेरे ऑर्डर दिखाओ", "मेरे ऑर्डर बताओ", "मेरे कितने ऑर्डर हैं", "मेरे ऑर्डर क्या हैं", "मेरे पास कितने ऑर्डर हैं",
      "ऑर्डर दिखाओ", "ऑर्डर बताओ", "ऑर्डर की स्थिति", "मेरे आदेश", "मेरे आदेश दिखाओ", "ऑर्डर दिखा",
      "ଅର୍ଡର ଦେଖାଅ", "ମୋର ଅର୍ଡର", "ଅର୍ଡର ସ୍ଥିତି", "ମୋର ଅର୍ଡର ଦେଖାଅ", "ऑर्डर दाखवा", "माझ्या ऑर्डर्स", "माझे ऑर्डर्स", "ऑर्डर काय आहेत", "माझे ऑर्डर दाखवा",
    ],
  },
  {
    intent: AGENT_INTENTS.CHECK_DELIVERY_STATUS,
    keywords: [
      "where is my delivery", "track my order", "delivery status", "track delivery", "when will my crop be picked up", "track", "shipping", "delivered", "logistics status", "track shipment", "meri delivery kahan hai", "delivery kahan pahunchi",
      "मेरी डिलीवरी कहाँ है", "मेरी डिलीवरी कहा है", "मेरी डिलीवरी दिखाओ", "मेरी डिलीवरी बताओ",
      "मेरी फसल की डिलीवरी कहाँ पहुँची", "मेरी फसल की डिलीवरी कहाँ है", "मेरी डिलीवरी कहाँ तक पहुँची", "मेरी डिलीवरी कहाँ पहुँची",
      "डिलीवरी कहाँ है", "डिलीवरी कहा है", "डिलीवरी कहाँ पहुँची", "डिलीवरी कहाँ तक पहुँची", "डिलीवरी की स्थिति", "डिलीवरी की स्थिति दिखाओ",
      "डिलीवरी ट्रैक करो", "ऑर्डर ट्रैक करो", "ट्रैक करो", "पहुँची", "डिलीवरी", "कब उठाया जाएगा", "शिपिंग", "कहाँ है मेरी डिलीवरी",
      "ଡେଲିଭରି କେଉଁଠି ଅଛି", "ଟ୍ରାକ", "ଡେଲିଭରି", "କେବେ ନିଆଯିବ", "ଡେଲିଭରି ସ୍ଥିତି", "ଅର୍ଡର ଟ୍ରାକ", "डिलिव्हरी कुठे आहे", "ट्रॅक करा", "ट्रॅक", "पिकअप कधी", "डिलिव्हरी स्थिती", "ऑर्डर कुठे आहे",
    ],
  },
  {
    intent: AGENT_INTENTS.NEARBY_REQUIREMENTS,
    keywords: [
      "nearby requirements", "nearby rfqs", "buyer requirements", "open requirements", "nearby demands", "what do buyers need", "rfq", "requirements near me", "buyer demands", "show nearby buyer requirements", "buyer needs", "available buyers", "show buyers", "list buyers", "paas me kise fasal chahiye", "aas paas ki maang dikhao",
      "पास में किसे फसल चाहिए", "किसे फसल चाहिए", "मेरे पास कौन फसल खरीदना चाहता है", "कौन फसल खरीदना चाहता है",
      "आस पास की मांग दिखाओ", "आसपास की मांग दिखाओ", "आसपास की मांग", "आस पास की मांग", "पास की मांग दिखाओ", "पास की मांग",
      "पास की जरूरतें", "पास के RFQ", "खरीदार जरूरतें", "खुली जरूरतें", "मांग", "क्या चाहिए खरीदारों को", "जरूरतें", "पास में क्या मांग है", "नजदीकी खरीददार", "नजदीकी जरूरतें", "पास के खरीदार",
      "ପାଖର ଆବଶ୍ୟକତା", "ପାଖ RFQ", "କ୍ରେତା ଆବଶ୍ୟକତା", "ଖୋଲା ଆବଶ୍ୟକତା", "ଚାହିଦା", "ପାଖରେ ଆବଶ୍ୟକତା", "ନିକଟସ୍ଥ ଆବଶ୍ୟକତା", "କ୍ରେତାଙ୍କ ଚାହିଦା", "जवळच्या गरजा", "जवळचे RFQ", "खरेदीदार गरजा", "उघड्या गरजा", "मागणी", "खरेदीदारांना काय हवे", "जवळील खरेदी", "जवळच्या खरेदी", "खरेदीदारांची मागणी", "उपलब्ध खरेदीदार", "खरेदीदार दाखवा",
    ],
  },
  {
    intent: AGENT_INTENTS.SEND_OFFER,
    keywords: [
      "send offer", "submit offer", "make an offer", "give offer", "offer to sell", "place offer", "bid on rfq", "respond to rfq", "offer price", "send bid", "offer", "ऑफर भेजो", "ऑफर दो", "कीमत भेजो", "ऑफर करो", "बेचने का ऑफर", "जवाब दो", "ऑफर बनाओ", "ऑफर पाठवा", "ଅଫର ପଠାଅ", "ଅଫର ଦିଅ", "ମୂଲ୍ୟ ପଠାଅ", "ଅଫର କର", "ବିକ୍ରି ଅଫର", "ବିଡ ଦିଅ", "ବିଡ ପଠାଅ", "ऑफर पाठवा", "अफर पाठवा", "ऑफर द्या", "किंमत पाठवा", "ऑफर करा", "विक्री ऑफर", "बोली लावा", "बोली पाठवा",
    ],
  },
  {
    intent: AGENT_INTENTS.MY_SENT_OFFERS,
    keywords: [
      "my sent offers", "my offers", "offers i sent", "offers submitted", "show my offers", "view my offers", "my bids", "sent offers", "show my sent offers", "मेरे ऑफर", "मेरे भेजे ऑफर", "ऑफर दिखाओ", "मेरे बोल", "मेरे ऑफर दिखाओ", "क्या ऑफर भेजे", "मेरे भेजे गए ऑफर", "ମୋର ଅଫର", "ମୋର ପଠାଇଥିବା ଅଫର", "ଅଫର ଦେଖାଅ", "ମୋର ପଠାଯାଇଥିବା ଅଫର", "माझे ऑफर", "माझे पाठवलेले ऑफर", "ऑफर दाखवा", "माझे ऑफर दाखवा", "माझ्या पाठवलेल्या अफर",
    ],
  },
  {
    intent: AGENT_INTENTS.FORWARD_CONTRACTS,
    keywords: [
      "forward contracts", "my contracts", "show contracts", "view contracts", "contract status", "pre-booking", "my pre-bookings", "mere forward contract dikhao", "mere pre booking dikhao",
      "मेरे फॉरवर्ड कॉन्ट्रैक्ट दिखाओ", "मेरे फॉरवर्ड कॉन्ट्रैक्ट बताओ", "मेरे प्री बुकिंग दिखाओ", "मेरे प्री-बुकिंग दिखाओ", "मेरे कॉन्ट्रैक्ट दिखाओ",
      "फॉरवर्ड कॉन्ट्रैक्ट दिखाओ", "फॉरवर्ड कॉन्ट्रैक्ट बताओ", "कॉन्ट्रैक्ट दिखाओ", "कॉन्ट्रैक्ट बताओ", "मेरे अनुबंध दिखाओ", "मेरे अनुबंध बताओ",
      "कॉन्ट्रैक्ट", "मेरे कॉन्ट्रैक्ट", "अग्रिम समझौता", "समझौते दिखाओ", "मेरे समझौते", "प्री-बुकिंग", "मेरे अग्रिम अनुबंध", "अग्रिम अनुबंध",
      "କନ୍ଟ୍ରାକ୍ଟ", "ମୋର କନ୍ଟ୍ରାକ୍ଟ", "ଚୁକ୍ତି", "ମୋର ଚୁକ୍ତି", "ଚୁକ୍ତି ସ୍ଥିତି", "करार", "माझे करार", "पुढील करार", "करार दाखवा", "माझे करार दाखवा", "प्री-बुकिंग", "आमचे अग्रिम करार",
    ],
  },
  {
    intent: AGENT_INTENTS.PAYMENTS,
    keywords: [
      "payment", "payments", "payment status", "my payment", "money", "paid", "payment info", "show payments", "view payments", "भुगतान", "भुगतान की स्थिति", "पैसे", "मेरा भुगतान", "पेमेंट", "पैसा मिला", "भुगतान दिखाओ", "मेरा पैसा", "वॉलेट", "ଭୁକ୍ତାନ", "ଭୁକ୍ତାନ ସ୍ଥିତି", "ଟଙ୍କା", "ମୋର ଭୁକ୍ତାନ", "ପେମେଣ୍ଟ", "पेमेंट", "पेमेंट स्थिती", "माझे पेमेंट", "पेमेंट दाखवा", "पैसे मिळाले",
    ],
  },
  {
    intent: AGENT_INTENTS.VIEW_PROFILE,
    keywords: [
      "show my profile", "my profile", "profile", "my account", "farmer profile", "account details", "meri profile dikhao", "meri jankari batao",
      "मेरी प्रोफाइल दिखाओ", "मेरी प्रोफाइल बताओ", "मेरी जानकारी बताओ", "मेरी जानकारी दिखाओ", "मेरा खाता दिखाओ", "मेरा खाता बताओ",
      "मेरा प्रोफाइल दिखाओ", "मेरा प्रोफाइल बताओ", "प्रोफाइल दिखाओ", "प्रोफाइल बताओ", "मेरी जानकारी", "मेरा खाता", "खाता विवरण दिखाओ",
      "प्रोफाइल", "मेरी प्रोफाइल", "मेरा खाता", "ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "ମୋର ପ୍ରୋଫାଇଲ୍", "ଖାତା", "ମୋର ବିବରଣୀ", "ମୋର ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "प्रोफाइल दाखवा", "माझे प्रोफाइल", "माझे खाते", "प्रोफाइल", "माझी माहिती", "माझे प्रोफाइल दाखवा",
    ],
  },
  {
    intent: AGENT_INTENTS.UPDATE_PROFILE,
    keywords: [
      "update profile", "update my profile", "edit profile", "edit my profile", "change profile", "change name", "update name", "update location", "change location", "प्रोफाइल अपडेट करो", "मेरी प्रोफाइल बदलो", "नाम बदलो", "स्थान बदलो", "प्रोफाइल संपादित करा", "ପ୍ରୋଫାଇଲ୍ ଅପଡେଟ୍", "update account", "edit account",
    ],
  },
  {
    intent: AGENT_INTENTS.LOGISTICS,
    keywords: [
      "logistics", "open logistics", "logistics kholo", "लॉजिस्टिक्स खोलो", "लॉजिस्टिक्स", "गाड़ियां दिखाओ", "गाड़ी दिखाओ", "ट्रक दिखाओ", "shipment", "shipping cost", "fare calculator", "delivery cost", "transport", "logistics fare", "calculate fare", "how much for shipping", "लॉजिस्टिक्स", "शिपमेंट", "शिपिंग कॉस्ट", "किराया", "डिलीवरी कॉस्ट", "ट्रांसपोर्ट", "लॉजिस्टिक्स किराया", "किराया बताओ", "परिवहन", "ଲଜିଷ୍ଟିକ୍ସ", "ଶିପମେଣ୍ଟ", "ଶିପିଂଗ ଖର୍ଚ୍ଚ", "ଭାଡା", "ଡେଲିଭରି ଖର୍ଚ୍ଚ", "ପରିବହନ", "लॉजिस्टिक्स", "शिपमेंट", "शिपिंग खर्च", "डिलिव्हरी खर्च", "वाहतूक", "लॉजिस्टिक्स भाडे", "भाडे सांगा",
    ],
  },
  {
    intent: AGENT_INTENTS.BOOK_VEHICLE,
    keywords: [
      "book a vehicle", "book vehicle", "vehicle book", "gadi book karo", "गाड़ी बुक करो", "गाड़ी बुक", "book truck", "truck book karo", "tata 407 book karo", "tata 407 book", "book a truck", "reserve truck", "reserve vehicle", "ट्रक बुक करो", "वाहन बुक करा", "गाडी बुक करा", "hire truck", "hire vehicle", "book tempo", "tempo book karo", "गाड़ी बुक करें", "गाड़ी चाहिए", "ट्रक चाहिए",
    ],
  },
  {
    intent: AGENT_INTENTS.SEARCH_CROPS,
    keywords: [
      "search crops", "search crop", "find crops", "search produce", "crop search", "crops search", "search marketplace", "marketplace search", "फसलें खोजो", "फसल खोजो", "फसल ढूंढो", "फसल तलाश करो", "बाजार में खोजो", "পণ্য অনুসন্ধান", "ଫସଲ ଖୋଜ", "पिके शोधा", "फसलें दिखाओ", "show crops", "बाजार में फसल",
    ],
  },
  {
    intent: AGENT_INTENTS.RUN_QUALITY_INSPECTION,
    keywords: [
      "run quality inspection", "ai quality check", "ai grading", "quality inspection", "inspect crop", "grade produce", "quality check", "check freshness", "visual grading", "गुणवत्ता जांच", "क्वालिटी चेक", "ग्रेडिंग", "फसल जांच", "गुणवत्ता निरीक्षण", "ଗୁଣବତ୍ତା ଯାଞ୍ଚ", "ଗ୍ରେଡିଂ", "କ୍ୱାଲିଟି ଚେକ", "गुणवत्ता तपासणी", "क्वालिटी चेक", "ग्रेडिंग", "फसल तपासणी",
    ],
  },
  {
    intent: AGENT_INTENTS.MANDI_FORECAST,
    keywords: [
      "mandi forecast", "price forecast", "price prediction", "will prices rise", "mandi advisor", "selling advice", "price trend", "forecast", "मंडी पूर्वानुमान", "भाव पूर्वानुमान", "मूल्य भविष्यवाणी", "क्या भाव बढ़ेंगे", "बेचने की सलाह", "भाव बढ़ेगा", "ମଣ୍ଡି ପୂର୍ବାନୁମାନ", "ଦର ପୂର୍ବାନୁମାନ", "ଦର ବଢ଼ିବ", "ବିକ୍ରି ପରାମର୍ଶ", "मंडी अंदाज", "भाव अंदाज", "किंमत अंदाज", "भाव वाढतील का", "विक्री सल्ला",
    ],
  },
  {
    intent: AGENT_INTENTS.ASK_HELP,
    keywords: [
      "what can you do", "help me", "help", "features", "what features are available", "how to use", "assistant help", "capabilities", "tum kya kar sakte ho", "meri madad karo",
      "तुम क्या कर सकते हो", "तुम क्या कर सकती हो", "मेरी मदद करो", "मैं क्या कर सकता हूँ", "मैं क्या कर सकता हूं",
      "क्या क्या कर सकते हो", "सहायता करो", "सहायता चाहिए", "मदद चाहिए", "मदद करो", "सहायता", "मदद", "क्या कर सकते हो",
      "क्या सुविधाएं हैं", "आप क्या कर सकते हैं", "क्या मदद कर सकते हो", "कैसे इस्तेमाल करें", "सुविधाएं",
      "ଆପଣ କଣ କରିପାରିବେ", "ସାହାଯ୍ୟ କରନ୍ତୁ", "ସାହାଯ୍ୟ", "କଣ କରିପାରିବେ", "ସୁବିଧା", "तुम्ही काय करू शकता", "मदत करा", "मदत", "काय सुविधा आहेत", "कशी मदत करू शकता", "सुविधा",
    ],
  },
];

// ─── Crop extraction from text (multilingual) ────────────────────────────────
const CROP_ALIASES = {
  wheat: ["wheat", "गेहूं", "गेहूँ", "gehun", "gehu", "ଗହମ", "गहू"],
  rice: ["rice", "paddy", "चावल", "धान", "chawal", "dhan", "ଚାଉଳ", "तांदूळ"],
  tomato: ["tomato", "टमाटर", "tamatar", "ଟମାଟର", "टोमॅटो"],
  onion: ["onion", "प्याज", "प्याज़", "कांदा", "pyaz", "pyaaz", "kanda", "ପିଆଜ"],
  potato: ["potato", "आलू", "आलु", "बटाटा", "aalu", "aaloo", "ଆଳୁ"],
  apple: ["apple", "सेब", "seb", "ସେଓ", "सफरचंद"],
  mango: ["mango", "आम", "aam", "ଆମ୍ବ", "आंबा"],
  banana: ["banana", "केला", "kela", "କଦଳୀ", "केळी"],
  soybean: ["soybean", "soya", "soyabean", "सोयाबीन", "ସୋୟାବିନ୍"],
  gram: ["gram", "chana", "chickpea", "चना", "ଚଣା", "हरभरा"],
  maize: ["maize", "corn", "मक्का", "भुट्टा", "makka", "bhutta", "ମକା", "मका"],
  cotton: ["cotton", "कपास", "रूई", "kapas", "କପା", "कापूस"],
  garlic: ["garlic", "लहसुन", "lahsun", "ରସୁଣ", "लसूण"],
  ginger: ["ginger", "अदरक", "adrak", "ଅଦା", "आले"],
  turmeric: ["turmeric", "हल्दी", "haldi", "ହଳଦୀ", "हळद"],
  chilli: ["chilli", "chili", "peppers", "मिर्च", "मिरची", "mirch", "mirchi", "ଲଙ୍କା"],
  mustard: ["mustard", "सरसों", "sarson", "sarso", "ସୋରିଷ", "मोहरी"],
  groundnut: ["groundnut", "peanut", "मूंगफली", "mungfali", "moongfali", "ଚିନାବାଦାମ", "भुईमूग"],
  jowar: ["jowar", "sorghum", "ज्वार", "jowar", "ଜୁଆର", "ज्वारी"],
  bajra: ["bajra", "millet", "बाजरा", "bajra", "ବାଜରା", "बाजरी"],
  sugarcane: ["sugarcane", "cane", "गन्ना", "ganna", "ଆଖୁ", "ऊस"],
};

export function extractCropFromText(text) {
  const lower = String(text || "")
    .toLowerCase()
    .replace(/\u093C/g, "")
    .replace(/फ़/g, "फ")
    .replace(/ज़/g, "ज")
    .replace(/क़/g, "क")
    .replace(/ख़/g, "ख")
    .replace(/ग़/g, "ग")
    .replace(/ड़/g, "ड")
    .replace(/ढ़/g, "ढ");
  for (const [canonical, aliases] of Object.entries(CROP_ALIASES)) {
    for (const alias of aliases) {
      const a = alias.toLowerCase().replace(/\u093C/g, "");
      if (/^[a-z0-9]+$/.test(a)) {
        // Whole-word match (with optional plural "s") so "check prices" never
        // reads as the crop "rice" and "gram" never matches "program".
        if (new RegExp(`(?:^|\\s)${escapeRegex(a)}s?(?:\\s|$)`).test(lower)) {
          return canonical.charAt(0).toUpperCase() + canonical.slice(1);
        }
      } else if (lower.includes(a)) {
        return canonical.charAt(0).toUpperCase() + canonical.slice(1);
      }
    }
  }
  return null;
}

// ─── Real-value extractors (only what is actually spoken; never fabricated) ──
const UNIT_ALIASES = {
  kg: ["kg", "kilo", "kilogram", "kilograms", "किलो", "किग्रा", "କେଜି", "କିଲୋ"],
  quintal: ["quintal", "quintals", "qtl", "क्विंटल", "କ୍ୱିଣ୍ଟାଲ"],
  tonne: ["tonne", "tonnes", "ton", "tons", "टन", "ଟନ"],
  litre: ["litre", "litres", "liter", "liters", "लीटर", "लिटर", "ଲିଟର"],
  dozen: ["dozen", "dozens", "दर्जन", "ଡଜନ"],
  piece: ["piece", "pieces", "पीस", "ପିସ", "नग"],
};

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extract quantity (with unit when spoken) from text. Only unit-adjacent
 * numbers are used so a price like "30 rupees" is never mistaken for a qty.
 */
export function extractQuantityFromText(text) {
  const lower = String(text || "").toLowerCase();
  for (const [unit, aliases] of Object.entries(UNIT_ALIASES)) {
    for (const alias of aliases) {
      const re = new RegExp(`(\\d[\\d,]*)\\s*(?:${escapeRegex(alias)})`, "i");
      const m = lower.match(re);
      if (m) {
        const quantity = Number(m[1].replace(/[, ]/g, ""));
        if (Number.isFinite(quantity) && quantity > 0) return { quantity, unit };
      }
    }
  }
  return { quantity: null, unit: null };
}

export function extractPriceFromText(text) {
  const lower = String(text || "").toLowerCase();
  const patterns = [
    /(?:₹|rs\.?|rupees?|inr|रुपये|रुपया|टଙ୍କା|दर|भाव|price|rate|for|at)\s*(\d[\d,]*)/i,
    /(\d[\d,]*)\s*(?:₹|rs\.?|rupees?|inr|रुपये|रुपया|प्रति|per|\/)/i,
  ];
  for (const re of patterns) {
    const m = lower.match(re);
    if (m) {
      const price = Number(m[1].replace(/[, ]/g, ""));
      if (Number.isFinite(price) && price > 0) return price;
    }
  }
  return null;
}

export function extractOrderIdFromText(text) {
  const m = String(text || "").match(/\b(?:ord|order)[-_\s]*([a-z0-9]{3,})/i);
  if (m) return m[1].toUpperCase().replace(/^ORD[-_\s]*/, "");
  const num = String(text || "").match(/\bORD[-_]?\d{2,}\b/i);
  return num ? num[0].toUpperCase() : null;
}

export function extractRfqIdFromText(text) {
  const m = String(text || "").match(/\brfq[a-z_\- ]*[#: ]*(\d{1,3})\b/i);
  return m ? Number(m[1]) : null;
}

// ─── Score an intent against the text using multilingual keyword triggers ───
function scoreIntent(text, intentDef) {
  let bestScore = 0;
  for (const kw of intentDef.keywords) {
    const kwLower = kw.toLowerCase();
    if (text === kwLower) {
      bestScore = Math.max(bestScore, 10);
    } else if (text.includes(kwLower)) {
      bestScore = Math.max(bestScore, kwLower.length > 6 ? 3 : 2);
    }
  }
  return bestScore;
}

// ─── LLM structured intent classification (not keyword-only) ─────────────────
const ALLOWED_LLM_INTENTS = new Set(
  Object.keys(AGENT_INTENTS).map((k) => AGENT_INTENTS[k]).filter((v) => v !== AGENT_INTENTS.UNKNOWN)
);
const ALLOWED_PAYLOAD_KEYS = new Set([
  "cropName", "quantity", "unit", "expectedPrice", "state", "district",
  "orderId", "rfqId", "offeredPrice", "price", "qualityGrade", "variety", "location",
  "filter", "vehicleType", "name", "item", "query",
]);

/**
 * Strictly sanitize the LLM's structured output. Rejects any intent outside the
 * whitelist, strips unknown payload keys, coerces value types, and clamps sizes.
 * Never trusts the model's numbers over spoken text: numeric payload fields are
 * re-derived from the actual utterance where a real extractor can match.
 */
export function sanitizeLLMIntent(raw, text) {
  if (!raw) return null;
  let cleaned = String(raw).trim();
  cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  if (!cleaned.startsWith("{")) {
    const block = cleaned.match(/\{[\s\S]*\}/);
    if (!block) return null;
    cleaned = block[0];
  }
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }
  const intent = parsed?.intent;
  if (!ALLOWED_LLM_INTENTS.has(intent)) return null;

  const payload = {};
  const incoming = parsed?.payload && typeof parsed.payload === "object" ? parsed.payload : {};
  for (const [key, value] of Object.entries(incoming)) {
    if (!ALLOWED_PAYLOAD_KEYS.has(key)) continue;
    if (typeof value === "string") {
      const trimmed = value.trim().slice(0, 80);
      if (trimmed) payload[key] = trimmed;
    } else if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      payload[key] = value;
    }
  }

  // Numeric fields are never trusted from the model: keep them only when a real
  // extractor on the actual utterance confirms the value below.
  for (const key of ["quantity", "expectedPrice", "offeredPrice", "price"]) {
    delete payload[key];
  }

  // Authoritative re-derivation from the actual utterance. The model may only
  // fill a field when the user genuinely spoke it (matching real extraction).
  const crop = extractCropFromText(text);
  if (crop) payload.cropName = crop;
  const qty = extractQuantityFromText(text);
  if (qty.quantity) {
    payload.quantity = qty.quantity;
    if (qty.unit) payload.unit = qty.unit;
  }
  const price = extractPriceFromText(text);
  if (price !== null) payload.expectedPrice = price;
  const orderId = extractOrderIdFromText(text);
  if (orderId) payload.orderId = orderId;
  const rfqId = extractRfqIdFromText(text);
  if (rfqId) payload.rfqId = rfqId;

  return { intent, payload };
}

function languageInstruction(preferredLanguage) {
  const lang = String(preferredLanguage || "en").toLowerCase();
  if (lang === "hi") return "The farmer will speak Hindi. Understand intent in Hindi terms (भाव, फसल, मंडी, ऑर्डर, डिलीवरी, कॉन्ट्रैक्ट).";
  if (lang === "or") return "The farmer will speak Odia. Understand intent in Odia terms (ଭାଉ, ଫସଲ, ଅର୍ଡର, ଡେଲିଭରି).";
  if (lang === "mr") return "The farmer will speak Marathi. Understand intent in Marathi terms (भाव, पीक, ऑर्डर, डिलिव्हरी).";
  return "The farmer will speak English or Hinglish.";
}

/**
 * Classify a farmer utterance using the real LLM. Returns {intent, payload} or
 * null on any failure (unconfigured key, timeout, invalid shape).
 */
export async function classifyWithLLM(text, language, callLLMFn = callLLM) {
  if (!OPENAI_API_KEY) return null;
  const intentsList = [...ALLOWED_LLM_INTENTS].join(", ");
  const system = `You are the intent router for an Indian farmer voice assistant (KishanRahat).
${languageInstruction(language || "en")}

Classify the farmer's request into EXACTLY ONE of these intents:
${intentsList}

Extract the data the farmer actually mentioned into the payload, using these keys only:
cropName (e.g. "Onion"), quantity (number), unit ("kg"/"quintal"/"tonne"/...), expectedPrice (number), state, district, orderId, rfqId (number), offeredPrice, qualityGrade ("A"/"B"/"C"), variety, location.

Rules:
- Never invent a value the farmer did NOT mention. Omit missing fields.
- A request that just names a crop (e.g. "onion") is CHECK_MANDI_PRICES.
- A request to remove/delete a listing is DELETE_PRODUCE.
- A general farming question (fertilizer, weather, scheme) is ASK_HELP.
- Only output one JSON object, nothing else: {"intent":"...","payload":{...}}`;
  const reply = await callLLMFn(
    [
      { role: "system", content: system },
      { role: "user", content: String(text || "").slice(0, 500) },
    ],
    { temperature: 0, maxTokens: 160, timeoutMs: 12000, maxRetries: 1 }
  );
  return sanitizeLLMIntent(reply, text);
}

const ACTION_WORDS = new Set([
  "show", "check", "add", "list", "sell", "delete", "remove", "track", "send",
  "help", "find", "view", "open", "place", "submit", "how", "what", "where", "when",
  "show me", "give me",
]);

function hasActionVerb(text) {
  const lower = String(text || "").toLowerCase();
  for (const word of ACTION_WORDS) {
    if (lower.includes(word)) return true;
  }
  return false;
}

// ─── Dispatch response builder ───────────────────────────────────────────────
function finalizeIntentResponse(req, res, intent, payload, { text, hasImage, contextHint } = {}) {
  const move = INTENT_MOVE[intent];
  const missingFields = [];
  let message = "";

  switch (intent) {
    case AGENT_INTENTS.CHECK_MANDI_PRICES: {
      const crop = extractCropFromText(text);
      if (crop && !payload.cropName) payload.cropName = crop;
      if (!payload.cropName) {
        missingFields.push("cropName");
        message = "जिस फसल का मंडी भाव चाहिए वह बताइए (उदा. प्याज)।\nPlease tell me the crop name to check mandi prices for (e.g. onion).";
      }
      break;
    }
    case AGENT_INTENTS.DELETE_PRODUCE: {
      const crop = extractCropFromText(text);
      if (crop && !payload.cropName) payload.cropName = crop;
      if (!payload.cropName) {
        missingFields.push("cropName");
        message = "कौन सी फसल की लिस्टिंग हटानी है? / Which crop listing should I delete?";
      }
      break;
    }
    case AGENT_INTENTS.CHECK_DELIVERY_STATUS: {
      const orderId = extractOrderIdFromText(text);
      if (orderId && !payload.orderId) payload.orderId = orderId;
      break;
    }
    case AGENT_INTENTS.SEND_OFFER: {
      const rfqId = extractRfqIdFromText(text);
      if (rfqId && !payload.rfqId) payload.rfqId = rfqId;
      const price = extractPriceFromText(text);
      if (price !== null && !payload.offeredPrice && !payload.price) payload.price = price;
      const qty = extractQuantityFromText(text);
      if (qty.quantity && !payload.quantity) {
        payload.quantity = qty.quantity;
        if (qty.unit && !payload.unit) payload.unit = qty.unit;
      }
      if (!payload.rfqId) {
        missingFields.push("rfqId");
        message =
          "किस खरीदार जरूरत (RFQ) पर ऑफर भेजना है? पहले नज़दीकी जरूरतें दिखाता हूँ। / Which requirement should I offer on? Let me show nearby requirements.";
      }
      break;
    }
    case AGENT_INTENTS.CREATE_PRODUCE_LISTING: {
      const crop = extractCropFromText(text);
      if (crop && !payload.cropName) payload.cropName = crop;
      const qty = extractQuantityFromText(text);
      if (qty.quantity && !payload.quantity) {
        payload.quantity = qty.quantity;
        if (qty.unit && !payload.unit) payload.unit = qty.unit;
      }
      const price = extractPriceFromText(text);
      if (price !== null && !payload.expectedPrice) payload.expectedPrice = price;
      message = "ठीक है, फसल लिस्ट करते हैं। / Let's list your crop.";
      break;
    }
    case AGENT_INTENTS.VIEW_ORDERS: {
      const lowerText = String(text || "").toLowerCase();
      if (
        lowerText.includes("pending") ||
        lowerText.includes("लंबित") ||
        lowerText.includes("पेंडिंग") ||
        lowerText.includes("बाकी") ||
        lowerText.includes("प्रलंबित")
      ) {
        payload.filter = "pending";
        message = "लंबित ऑर्डर दिखाए जा रहे हैं। / Showing your pending orders.";
      } else {
        message = "आपके ऑर्डर दिखाए जा रहे हैं। / Showing your orders.";
      }
      break;
    }
    case AGENT_INTENTS.BOOK_VEHICLE: {
      const lowerText = String(text || "").toLowerCase();
      if (lowerText.includes("tata 407") || lowerText.includes("407")) payload.vehicleType = "Tata 407";
      else if (lowerText.includes("tempo") || lowerText.includes("टेंपो")) payload.vehicleType = "tempo";
      else payload.vehicleType = payload.vehicleType || "truck";
      message = "गाड़ी बुकिंग की प्रक्रिया शुरू की जा रही है। / Opening vehicle booking and searching return trips.";
      break;
    }
    case AGENT_INTENTS.SEARCH_CROPS: {
      const crop = extractCropFromText(text);
      if (crop && !payload.cropName) payload.cropName = crop;
      message = payload.cropName
        ? `मार्केटप्लेस में ${payload.cropName} खोज रहे हैं। / Searching for ${payload.cropName} in marketplace.`
        : "मार्केटप्लेस में उपलब्ध फसलें खोज रहे हैं। / Searching available crops in marketplace.";
      break;
    }
    case AGENT_INTENTS.UPDATE_PROFILE: {
      message = "प्रोफाइल अपडेट सेक्शन खोला जा रहा है। / Opening profile update.";
      break;
    }
    default:
      message = "";
  }

  if (intent === AGENT_INTENTS.RUN_QUALITY_INSPECTION) {
    if (!hasImage) {
      return res.json({
        success: true,
        recognized: true,
        intent,
        toolCalled: move.tool,
        requiresImage: true,
        route: move.route,
        payload: { ...payload, hasImage: false },
        message: "फसल की फोटो अपलोड करें। / Please upload or attach a crop sample photo for the AI Vision Quality Inspector.",
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }
    return res.json({
      success: true,
      recognized: true,
      intent,
      toolCalled: move.tool,
      requiresImage: false,
      route: move.route,
      isActionOnly: Boolean(move.isActionOnly),
      payload: { ...payload, hasImage: true },
      message: `फसल ${payload.cropName || ""} की AI गुणवत्ता जांच चल रही है... / Running Vision AI Quality Inspection${payload.cropName ? ` for ${payload.cropName}` : ""}...`,
      actionChips: DEFAULT_ACTION_CHIPS,
    });
  }

  if (!message) {
    message = `Executing ${intent.replace(/_/g, " ").toLowerCase()}...`;
  }

  return res.json({
    success: true,
    recognized: true,
    intent,
    toolCalled: move.tool,
    route: move.route,
    isActionOnly: Boolean(move.isActionOnly),
    payload,
    missingFields,
    message,
    actionChips: DEFAULT_ACTION_CHIPS,
    ...(contextHint ? { contextHint } : {}),
  });
}

// ─── GET /api/agent/tools ────────────────────────────────────────────────────
router.get("/tools", (req, res) => {
  res.json({ success: true, tools: AGENT_TOOLS });
});

// ─── POST /api/agent/dispatch ────────────────────────────────────────────────
router.post("/dispatch", async (req, res) => {
  try {
    const text = String(req.body?.text || req.body?.prompt || "").trim();
    const payload = (req.body?.payload && typeof req.body.payload === "object") ? req.body.payload : {};
    const hasImage = Boolean(req.body?.hasImage || payload.hasImage || payload.imageFile || req.file);
    const language = req.user?.preferredLanguage || "en";

    if (!text) {
      return res.json({
        success: true,
        intent: AGENT_INTENTS.UNKNOWN,
        recognized: false,
        message: "Please enter a valid command or question.",
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }

    const lower = text.toLowerCase();

    // ── 1. Multilingual keyword scoring (cheap, deterministic) ──
    let bestIntent = null;
    let bestScore = 0;
    let bestTrigger = null;
    for (const trigger of INTENT_TRIGGERS) {
      const score = scoreIntent(lower, trigger);
      if (score > bestScore) {
        bestScore = score;
        bestIntent = trigger.intent;
        bestTrigger = trigger;
      }
    }

    // ── 2. Deterministic heuristics only when keywords are silent ──
    if (!bestIntent || bestScore === 0) {
      const crop = extractCropFromText(text);
      const qty = extractQuantityFromText(text);
      const wordCount = lower.split(/\s+/).filter(Boolean).length;

      // "50 kg onion" / "I have 5 quintals of wheat" -> listing intent
      if (crop && qty.quantity) {
        return finalizeIntentResponse(req, res, AGENT_INTENTS.CREATE_PRODUCE_LISTING, { ...payload }, { text, hasImage });
      }

      // A short bare crop name ("wheat", "प्याज") -> mandi lookup
      if (crop && wordCount <= 3 && !hasActionVerb(text)) {
        return finalizeIntentResponse(req, res, AGENT_INTENTS.CHECK_MANDI_PRICES, {
          cropName: crop,
          ...payload,
        }, { text, hasImage, contextHint: "crop_mandi_lookup" });
      }

      // ── 3. Real LLM structured classification (not keyword-only) ──
      try {
        const cls = await classifyWithLLM(text, language);
        if (cls && ALLOWED_LLM_INTENTS.has(cls.intent)) {
          return finalizeIntentResponse(req, res, cls.intent, { ...payload, ...cls.payload }, { text, hasImage });
        }
      } catch (llmErr) {
        // LLM unavailable/timeout; fall through to UNKNOWN with action chips.
      }

      const isHindi = language === "hi" || /[\u0900-\u097F]/.test(text);
      return res.json({
        success: true,
        intent: AGENT_INTENTS.UNKNOWN,
        recognized: false,
        message: isHindi
          ? "मैं आपकी मदद कर सकता हूँ। क्या आप फसल जोड़ना, अपनी फसल देखना, मंडी भाव देखना, ऑर्डर या डिलीवरी की जानकारी चाहते हैं?"
          : `I couldn't understand "${text}". Here are quick actions you can try:`,
        actionChips: DEFAULT_ACTION_CHIPS,
      });
    }

    // ── 4. Strong keyword match → use it directly ──
    return finalizeIntentResponse(req, res, bestIntent, { ...payload }, { text, hasImage });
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