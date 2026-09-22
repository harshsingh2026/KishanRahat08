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
  BOOK_VEHICLE: "BOOK_VEHICLE",
  SEARCH_CROPS: "SEARCH_CROPS",
  UPDATE_PROFILE: "UPDATE_PROFILE",
  ORDER_DETAILS: "ORDER_DETAILS",
  UNKNOWN: "UNKNOWN",
};

// Canonical English crop name -> aliases in each language.
const CROPS = {
  apple: { hi: ["सेब", "seb", "apple", "apples"], or: ["ସେଓ", "ଆପଲ"], mr: ["सफरचंद"], en: ["apple", "apples"] },
  wheat: { hi: ["गेहूँ", "गेहूं", "gehun", "gehu", "wheat"], or: ["ଗହମ", "ଗହୁଁ"], mr: ["गहू", "गव्हाचा"], en: ["wheat"] },
  rice: { hi: ["चावल", "धान", "chawal", "dhan", "rice", "paddy"], or: ["ଚାଉଳ", "ଧାନ"], mr: ["तांदूळ", "भात"], en: ["rice", "paddy"] },
  tomato: { hi: ["टमाटर", "tamatar", "tomato", "tomatoes"], or: ["ଟମାଟର", "ଟମାଟୋ", "ଟମାଟୋର", "ଟମାଟରର"], mr: ["टोमॅटो", "टोमॅटोचा"], en: ["tomato", "tomatoes"] },
  onion: { hi: ["प्याज", "प्याज़", "कांदा", "pyaz", "pyaaz", "kanda", "onion", "onions"], or: ["ପିଆଜ"], mr: ["कांदा"], en: ["onion", "onions"] },
  potato: { hi: ["आलू", "आलु", "बटाटा", "aalu", "aaloo", "potato", "potatoes"], or: ["ଆଳୁ"], mr: ["बटाटा"], en: ["potato", "potatoes"] },
  milk: { hi: ["दूध", "dudh", "doodh", "milk"], or: ["ଦୁଧ"], mr: ["दूध"], en: ["milk"] },
  sugarcane: { hi: ["गन्ना", "ganna", "sugarcane", "cane"], or: ["ଆଖୁ"], mr: ["ऊस"], en: ["sugarcane", "cane"] },
  cotton: { hi: ["कपास", "रूई", "kapas", "cotton"], or: ["କପା"], mr: ["कापूस"], en: ["cotton"] },
  soybean: { hi: ["सोयाबीन", "soya", "soyabean", "soybean"], or: ["ସୋୟାବିନ୍"], mr: ["सोयाबीन"], en: ["soybean", "soya"] },
  gram: { hi: ["चना", "chana", "gram", "chickpea"], or: ["ଚଣା"], mr: ["हरभरा", "चना"], en: ["gram", "chana", "chickpea"] },
  maize: { hi: ["मक्का", "भुट्टा", "makka", "bhutta", "corn", "maize"], or: ["ମକା"], mr: ["मका"], en: ["maize", "corn"] },
  mango: { hi: ["आम", "aam", "mango", "mangoes"], or: ["ଆମ୍ବ"], mr: ["आंबा"], en: ["mango", "mangoes"] },
  banana: { hi: ["केला", "kela", "banana", "bananas"], or: ["କଦଳୀ"], mr: ["केळी"], en: ["banana", "bananas"] },
  garlic: { hi: ["लहसुन", "lahsun", "garlic"], or: ["ରସୁଣ"], mr: ["लसूण"], en: ["garlic"] },
  ginger: { hi: ["अदरक", "adrak", "ginger"], or: ["ଅଦା"], mr: ["आले"], en: ["ginger"] },
  turmeric: { hi: ["हल्दी", "haldi", "turmeric"], or: ["ହଳଦୀ"], mr: ["ହळद"], en: ["turmeric"] },
  chilli: { hi: ["मिर्च", "मिरची", "mirch", "mirchi", "chilli", "chili", "peppers"], or: ["ଲଙ୍କା"], mr: ["मिरची"], en: ["chilli", "chili", "peppers"] },
  mustard: { hi: ["सरसों", "sarson", "sarso", "mustard"], or: ["ସୋରିଷ"], mr: ["मोहरी"], en: ["mustard"] },
  groundnut: { hi: ["मूंगफली", "mungfali", "moongfali", "groundnut", "peanut"], or: ["ଚିନାବାଦାମ"], mr: ["भुईमूग"], en: ["groundnut", "peanut"] },
  jowar: { hi: ["ज्वार", "jowar", "sorghum"], or: ["ଜୁଆର"], mr: ["ज्वारी"], en: ["jowar", "sorghum"] },
  bajra: { hi: ["बाजरा", "bajra", "millet"], or: ["ବାଜରା"], mr: ["बाजरी"], en: ["bajra", "millet"] },
};

// Unit aliases -> canonical unit.
const UNITS = {
  kg: { hi: ["किलो", "किग्रा", "किलोग्राम", "kg"], or: ["କିଲୋ", "କେଜି"], mr: ["किलो", "किग्रॅ"], en: ["kg", "kgs", "kilogram", "kilograms", "kilo", "kilos"] },
  quintal: { hi: ["क्विंटल"], or: ["କ୍ୱିଣ୍ଟାଲ"], mr: ["क्विंटल"], en: ["quintal", "quintals", "qtl"] },
  tonne: { hi: ["टन"], or: ["ଟନ"], mr: ["टन"], en: ["tonne", "tonnes", "ton", "tons"] },
  litre: { hi: ["लीटर", "लिटर"], or: ["ଲିଟର"], mr: ["लिटर", "लीटर"], en: ["litre", "litres", "litter", "liter", "liters"] },
  dozen: { hi: ["दर्जन"], or: ["ଡଜନ"], mr: ["डझन", "दर्जन"], en: ["dozen", "dozens"] },
  piece: { hi: ["पीस", "गिनती"], or: ["ପିସ"], mr: ["नग", "पीस"], en: ["piece", "pieces"] },
};

// ─── Multilingual keyword triggers per intent ────────────────────────────────
const TRIGGERS = {
  CHECK_MANDI_PRICE: {
    en: ["price", "mandi price", "mandi prices", "rate", "cost", "market price", "market prices", "today's market price", "today's price", "what is the price", "market rate", "mandi rate", "mandi", "mandi bhav", "bhav batao", "mandi rate batao", "mandi ka bhav batao", "tamatar ka bhav batao", "aalu ka mandi bhav batao", "pyaz ka bhav batao"],
    hi: [
      "मंडी का भाव दिखाओ", "मंडी का भाव बताओ", "मंडी का भाव", "मंडी भाव दिखाओ", "मंडी भाव बताओ", "मंडी भाव", "मंडी का रेट", "मंडी रेट",
      "आज का भाव", "आज का मंडी भाव", "बाजार भाव", "बाजार का भाव", "मंडी दर", "भाव क्या है", "भाव बताओ", "भाव दिखाओ", "रेट बताओ", "रेट दिखाओ",
      "दाम बताओ", "दाम दिखाओ", "कीमत बताओ", "कीमत दिखाओ", "भाव कितना है", "रेट कितना है", "भाव", "दाम", "रेट", "कीमत", "मंडी",
      "mandi bhav", "mandi rate", "bhav batao", "mandi rate batao", "mandi ka bhav batao", "mandi ka bhav", "bhav", "daam", "rate", "keemat", "aalu ka mandi bhav batao", "tamatar ka bhav batao", "pyaz ka bhav batao"
    ],
    or: ["ଭାଉ", "ମେନ୍ଦି", "ମୂଲ୍ୟ", "ଦର", "ଦାମ", "ରେଟ", "ଆଜିର ଦର", "ମଣ୍ଡି ଦର", "ମଣ୍ଡି"],
    mr: ["भाव", "बाजार भाव", "मंडी भाव", "दर", "किंमत", "मार्केट भाव", "आजचा भाव", "मार्केट दर", "मंडी"],
  },
  CREATE_PRODUCE_LISTING: {
    en: ["add produce", "list produce", "create listing", "add my crop", "list my crop", "list crop", "add crop", "sell my crop", "sell crop", "new produce", "create a listing", "add a listing", "add a crop", "list my wheat", "list my tomato", "list my onion", "list my potato", "list wheat", "list tomato", "list onion", "add wheat", "add tomato", "sell", "fasal jodo", "fasal jodna hai", "nayi fasal jodo", "meri fasal jodo", "fasal add karo", "fasal bechni hai", "fasal becho"],
    hi: [
      "फसल जोड़ो", "मेरी फसल जोड़ो", "फसल जोड़ना है", "नई फसल जोड़नी है", "नई फसल जोड़ना है", "नई फसल जोड़ो", "नई फसल जोड़ें",
      "मैं अपनी फसल जोड़ना चाहता हूँ", "मैं अपनी फसल जोड़ना चाहता हूं", "अपनी फसल जोड़ना", "फसल जोड़ना चाहता", "फसल जोड़ना चाहती",
      "मुझे फसल ऐड करनी है", "फसल ऐड करनी है", "फसल ऐड करना है", "फसल ऐड करो", "फसल ऐड करें", "फसल ऐड",
      "फसल add करो", "फसल add करें", "फसल add करनी है", "फसल add करना है", "फसल add", "मेरी फसल ऐड करो", "मेरी फसल add करो",
      "फसल जोड़ें", "फसल जोड़ना", "फसल जोड़नी", "उपज जोड़ो", "उपज जोड़ें", "उपज जोड़ना है",
      "फसल बेचनी है", "फसल बेचना है", "बेचना है", "मेरी फसल बेचो", "फसल बेचो", "फसल बेचें",
      "उत्पाद जोड़ें", "उत्पाद जोड़ो", "नई लिस्टिंग", "लिस्टिंग बनाओ", "लिस्टिंग बनाएं", "सूचीबद्ध",
      "fasal jodo", "fasal jodna hai", "nayi fasal jodo", "nayi fasal jodna hai", "meri fasal jodo", "fasal add karo", "fasal add", "meri fasal add karo", "fasal bechni hai", "fasal becho"
    ],
    or: ["ଫସଲ ଯୋଡ଼", "ଉତ୍ପାଦ ଯୋଡ଼", "ନୂଆ ଲିଷ୍ଟିଂ", "ଫସଲ ବିକ୍ରି", "ଲିଷ୍ଟିଂ ବନାଅ", "ଯୋଡ଼"],
    mr: ["पीक जोडा", "नवीन पीक", "उत्पादन जोडा", "पीक विकायचे", "नवीन लिस्टिंग", "लिस्टिंग करा", "पीक विक्री", "जोडा"],
  },
  DELETE_PRODUCE: {
    en: ["delete produce", "delete listing", "remove crop", "remove produce", "delete my produce", "delete crop", "delete my crop", "delete", "remove", "fasal hatao", "listing hatao", "fasal delete karo"],
    hi: ["फसल हटाओ", "लिस्टिंग हटाओ", "फसल डिलीट करो", "लिस्टिंग डिलीट करो", "मेरी फसल हटाओ", "फसल हटाएं", "हटाओ", "डिलीट", "हटाना", "हटा दो", "fasal hatao", "listing hatao", "fasal delete karo"],
    or: ["ହଟାଅ", "ଡିଲିଟ"],
    mr: ["हटवा", "डीलीट करा", "पीक हटवा"],
  },
  VIEW_MY_PRODUCE: {
    en: ["show my produce", "my produce", "show my crops", "my crops", "see my produce", "view produce", "show produce", "my listings", "what crops have i listed", "view my produce", "check my produce", "open my produce", "my crop listings", "meri fasal dikhao", "meri fasal batao", "meri upaj dikhao"],
    hi: [
      "मेरी फसल दिखाओ", "मेरी फसलें दिखाओ", "मैंने कौन सी फसल जोड़ी है", "मेरी उपज दिखाओ", "मेरी फसल बताओ", "मेरी फसलें बताओ",
      "मेरी उपज बताओ", "मेरी उपज दिखा", "मेरी फसल दिखा", "मेरी कौन सी फसल है", "मेरी फसलें क्या हैं",
      "मैंने क्या फसल जोड़ी है", "मेरी जोड़ी गई फसलें", "मेरी जोड़ी हुई फसलें",
      "मेरी लिस्टिंग", "मेरी लिस्टिंग दिखाओ", "मेरी लिस्टिंग बताओ",
      "उपज दिखाओ", "उपज बताओ", "उपज देखें", "फसल दिखाओ", "फसलें दिखाओ", "फसल देखें", "फसलें देखें",
      "meri fasal dikhao", "meri fasal batao", "meri upaj dikhao", "meri faslen dikhao", "meri fasal", "meri upaj"
    ],
    or: ["ଉତ୍ପାଦ ଦେଖାଅ", "ମୋର ଉତ୍ପାଦ", "ମୋର ଫସଲ", "ଫସଲ ଦେଖାଅ", "ମୋର ତାଲିକା", "ମୋର ଉତ୍ପାଦ ଦେଖାଅ"],
    mr: ["माझे उत्पादन", "माझी पिके", "उत्पादन दाखवा", "पीक दाखवा", "माझी लिस्टिंग", "माझी पिके दाखवा", "माझे उत्पादन दाखवा"],
  },
  VIEW_ORDERS: {
    en: ["show my orders", "do i have any orders", "what is my order status", "my orders", "orders", "show orders", "view orders", "what orders do i have", "order status", "pending orders", "show pending orders", "show my pending orders", "mere order dikhao", "mere order batao", "mere kitne order hain"],
    hi: [
      "मेरे ऑर्डर दिखाओ", "मेरे ऑर्डर बताओ", "मेरे कितने ऑर्डर हैं", "मेरे ऑर्डर क्या हैं", "मेरे पास कितने ऑर्डर हैं",
      "ऑर्डर दिखाओ", "ऑर्डर बताओ", "ऑर्डर की स्थिति", "मेरे आदेश", "मेरे आदेश दिखाओ",
      "लंबित ऑर्डर", "लंबित ऑर्डर दिखाओ", "लंबित ऑर्डर बताओ", "पेंडिंग ऑर्डर", "पेंडिंग ऑर्डर दिखाओ", "पेंडिंग ऑर्डर बताओ", "बाकी ऑर्डर", "बाकी ऑर्डर दिखाओ",
      "mere order dikhao", "mere order batao", "mere kitne order hain", "mere order", "order dikhao", "pending order dikhao"
    ],
    or: ["ଅର୍ଡର ଦେଖାଅ", "ମୋର ଅର୍ଡର", "ଅର୍ଡର ସ୍ଥିତି", "ମୋର ଅର୍ଡର ଦେଖାଅ", "ବାକି ଅର୍ଡର"],
    mr: ["ऑर्डर दाखवा", "माझ्या ऑर्डर्स", "माझे ऑर्डर्स", "ऑर्डर काय आहेत", "प्रलंबित ऑर्डर्स"],
  },
  CHECK_DELIVERY_STATUS: {
    en: ["where is my delivery", "track my order", "delivery status", "track delivery", "track", "shipping", "delivered", "logistics status", "track shipment", "when will my crop be picked up", "meri delivery kahan hai", "delivery kahan pahunchi"],
    hi: [
      "मेरी डिलीवरी कहाँ है", "मेरी डिलीवरी कहा है", "मेरी डिलीवरी दिखाओ", "मेरी डिलीवरी बताओ",
      "मेरी फसल की डिलीवरी कहाँ पहुँची", "मेरी फसल की डिलीवरी कहाँ है", "मेरी डिलीवरी कहाँ तक पहुँची", "मेरी डिलीवरी कहाँ पहुँची",
      "डिलीवरी कहाँ है", "डिलीवरी कहा है", "डिलीवरी कहाँ पहुँची", "डिलीवरी कहाँ तक पहुँची", "डिलीवरी की स्थिति", "डिलीवरी की स्थिति दिखाओ",
      "डिलीवरी ट्रैक करो", "ऑर्डर ट्रैक करो", "ट्रैक करो", "शिपिंग कहाँ पहुँची", "गाड़ी कहाँ पहुँची", "ड्राइवर कहाँ पहुँचा", "फसल कब पहुँचेगी",
      "meri delivery kahan hai", "delivery kahan pahunchi", "meri fasal ki delivery kahan pahunchi", "delivery status", "meri delivery"
    ],
    or: ["ଡେଲିଭରି କେଉଁଠି ଅଛି", "ଟ୍ରାକ", "ଡେଲିଭରି", "କେବେ ନିଆଯିବ", "ଡେଲିଭରି ସ୍ଥିତି"],
    mr: ["डिलिव्हरी कुठे आहे", "ट्रॅक करा", "डिलिव्हरी", "ट्रॅक", "पिकअप कधी", "डिलिव्हरी स्थिती"],
  },
  NEARBY_REQUIREMENTS: {
    en: ["nearby requirements", "nearby rfqs", "buyer requirements", "open requirements", "nearby demands", "what do buyers need", "rfq", "requirements near me", "buyer demands", "show nearby buyer requirements", "buyer needs", "available buyers", "show buyers", "list buyers", "paas me kise fasal chahiye", "aas paas ki maang dikhao"],
    hi: [
      "पास में किसे फसल चाहिए", "किसे फसल चाहिए", "मेरे पास कौन फसल खरीदना चाहता है", "कौन फसल खरीदना चाहता है",
      "आस पास की मांग दिखाओ", "आसपास की मांग दिखाओ", "आसपास की मांग", "आस पास की मांग", "पास की मांग दिखाओ", "पास की मांग",
      "पास की जरूरतें", "नजदीकी जरूरतें", "नजदीकी मांग", "पास के खरीदार", "पास में क्या मांग है", "खरीदार क्या चाहते हैं",
      "मांग दिखाओ", "मांग बताओ", "पास के rfq", "खुली जरूरतें", "खरीदार जरूरतें", "खरीदार ढूंढो", "क्या आसपास कोई खरीदार हैं", "आसपास कोई खरीदार", "कोई खरीदार हैं", "पास कोई खरीदार",
      "paas me kise fasal chahiye", "aas paas ki maang dikhao", "paas ki maang dikhao", "paas ki maang", "paas ki jaruratein"
    ],
    or: ["ପାଖର ଆବଶ୍ୟକତା", "ପାଖ RFQ", "କ୍ରେତା ଆବଶ୍ୟକତା", "ଖୋଲା ଆବଶ୍ୟକତା", "ଚାହିଦା", "ପାଖରେ ଆବଶ୍ୟକତା", "ନିକଟସ୍ଥ ଆବଶ୍ୟକତା", "କ୍ରେତାଙ୍କ ଚାହିଦା"],
    mr: ["जवळच्या गरजा", "जवळचे RFQ", "खरेदीदार गरजा", "उघड्या गरजा", "मागणी", "खरेदीदारांना काय हवे", "जवळील खरेदी", "जवळच्या खरेदी", "खरेदीदारांची मागणी"],
  },
  SEND_OFFER: {
    en: ["send offer", "send an offer", "submit offer", "make an offer", "give offer", "offer to sell", "place offer", "place a bid", "bid on rfq", "respond to rfq", "offer price", "send bid", "make a bid", "make an offer", "submit a bid", "offer"],
    hi: ["ऑफर भेजो", "ऑफर दो", "कीमत भेजो", "ऑफर करो", "बेचने का ऑफर", "जवाब दो", "ऑफर बनाओ", "ऑफर पाठवा", "offer bhejo", "offer do", "send offer"],
    or: ["ଅଫର ପଠାଅ", "ଅଫର ଦିଅ", "ମୂଲ୍ୟ ପଠାଅ", "ଅଫର କର", "ବିକ୍ରି ଅଫର", "ବିଡ ଦିଅ", "ବିଡ ପଠାଅ"],
    mr: ["ऑफर पाठवा", "अफर पाठवा", "ऑफर द्या", "किंमत पाठवा", "ऑफर करा", "विक्री ऑफर", "बोली लावा", "बोली पाठवा"],
  },
  MY_SENT_OFFERS: {
    en: ["my sent offers", "my offers", "offers i sent", "offers submitted", "show my offers", "view my offers", "my bids", "sent offers", "show my sent offers"],
    hi: ["मेरे ऑफर", "मेरे भेजे ऑफर", "ऑफर दिखाओ", "मेरे बोल", "मेरे ऑफर दिखाओ", "क्या ऑफर भेजे", "मेरे भेजे गए ऑफर", "mere offer", "mere offers", "mere bheje offer"],
    or: ["ମୋର ଅଫର", "ମୋର ପଠାଇଥିବା ଅଫର", "ଅଫର ଦେଖାଅ", "ମୋର ପଠାଯାଇଥିବା ଅଫର"],
    mr: ["माझे ऑफर", "माझे पाठवलेले ऑफर", "ऑफर दाखवा", "माझे ऑफर दाखवा", "माझ्या पाठवलेल्या अफर"],
  },
  FORWARD_CONTRACTS: {
    en: ["forward contracts", "my contracts", "show contracts", "view contracts", "contract status", "pre-booking", "my pre-bookings", "mere forward contract dikhao", "mere pre booking dikhao"],
    hi: [
      "मेरे फॉरवर्ड कॉन्ट्रैक्ट दिखाओ", "मेरे फॉरवर्ड कॉन्ट्रैक्ट बताओ", "मेरे प्री बुकिंग दिखाओ", "मेरे प्री-बुकिंग दिखाओ", "मेरे कॉन्ट्रैक्ट दिखाओ",
      "फॉरवर्ड कॉन्ट्रैक्ट दिखाओ", "फॉरवर्ड कॉन्ट्रैक्ट बताओ", "कॉन्ट्रैक्ट दिखाओ", "कॉन्ट्रैक्ट बताओ", "मेरे अनुबंध दिखाओ", "मेरे अनुबंध बताओ",
      "अग्रिम समझौता दिखाओ", "मेरे समझौते दिखाओ", "प्री बुकिंग दिखाओ", "प्री-बुकिंग दिखाओ", "प्री बुकिंग", "प्री-बुकिंग", "अग्रिम अनुबंध", "कॉन्ट्रैक्ट",
      "mere forward contract dikhao", "mere pre booking dikhao", "mere contract dikhao", "forward contract dikhao"
    ],
    or: ["କନ୍ଟ୍ରାକ୍ଟ", "ମୋର କନ୍ଟ୍ରାକ୍ଟ", "ଚୁକ୍ତି", "ମୋର ଚୁକ୍ତି", "ଚୁକ୍ତି ସ୍ଥିତି"],
    mr: ["करार", "माझे करार", "पुढील करार", "करार दाखवा", "माझे करार दाखवा", "प्री-बुकिंग", "आमचे अग्रिम करार"],
  },
  PAYMENTS: {
    en: ["payment", "payments", "payment status", "my payment", "money", "paid", "payment info", "show payments", "view payments"],
    hi: ["भुगतान", "भुगतान की स्थिति", "पैसे", "मेरा भुगतान", "पेमेंट", "पैसा मिला", "भुगतान दिखाओ", "मेरा पैसा", "वॉलेट", "payment", "mera payment", "bhugtan dikhao"],
    or: ["ଭୁକ୍ତାନ", "ଭୁକ୍ତାନ ସ୍ଥିତି", "ଟଙ୍କା", "ମୋର ଭୁକ୍ତାନ", "ପେମେଣ୍ଟ"],
    mr: ["पेमेंट", "पेमेंट स्थिती", "पैसे", "माझे पेमेंट", "पेमेंट दाखवा"],
  },
  VIEW_PROFILE: {
    en: ["show my profile", "edit my profile", "my profile", "profile", "my account", "farmer profile", "account details", "meri profile dikhao", "meri jankari batao"],
    hi: [
      "मेरी प्रोफाइल दिखाओ", "मेरी प्रोफाइल बताओ", "मेरी जानकारी बताओ", "मेरी जानकारी दिखाओ", "मेरा खाता दिखाओ", "मेरा खाता बताओ",
      "मेरा प्रोफाइल दिखाओ", "मेरा प्रोफाइल बताओ", "प्रोफाइल दिखाओ", "प्रोफाइल बताओ", "मेरी जानकारी", "मेरा खाता", "खाता विवरण दिखाओ", "प्रोफाइल",
      "meri profile dikhao", "meri profile batao", "meri jankari batao", "meri jankari dikhao", "mera khata dikhao"
    ],
    or: ["ପ୍ରୋଫାଇଲ୍ ଦେଖାଅ", "ମୋର ପ୍ରୋଫାଇଲ୍", "ଖାତା", "ମୋର ବିବରଣୀ"],
    mr: ["प्रोफाइल दाखवा", "माझे प्रोफाइल", "माझे खाते", "प्रोफाइल", "माझी माहिती"],
  },
  LOGISTICS: {
    en: ["logistics", "shipment", "shipping cost", "fare calculator", "delivery cost", "transport", "logistics fare", "calculate fare", "how much for shipping"],
    hi: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग कॉस्ट", "किराया", "डिलीवरी कॉस्ट", "ट्रांसपोर्ट", "लॉजिस्टिक्स किराया", "किराया बताओ", "परिवहन", "logistics", "gadi dikhao", "truck dikhao"],
    or: ["ଲଜିଷ୍ଟିକ୍ସ", "ଶିପମେଣ୍ଟ", "ଶିପିଂଗ ଖର୍ଚ୍ଚ", "ଭାଡା", "ଡେଲିଭରି ଖର୍ଚ୍ଚ", "ପରିବହନ"],
    mr: ["लॉजिस्टिक्स", "शिपमेंट", "शिपिंग खर्च", "भाडे", "डिलिव्हरी खर्च", "वाहतूक"],
  },
  RUN_QUALITY_INSPECTION: {
    en: ["run quality inspection", "ai quality check", "ai grading", "quality inspection", "inspect crop", "grade produce", "quality check", "check freshness", "visual grading"],
    hi: ["गुणवत्ता जांच", "क्वालिटी चेक", "ग्रेडिंग", "फसल जांच", "गुणवत्ता निरीक्षण", "quality check", "grading", "fasal janch"],
    or: ["ଗୁଣବତ୍ତା ଯାଞ୍ଚ", "ଗ୍ରେଡିଂ", "କ୍ୱାଲିଟି ଚେକ"],
    mr: ["गुणवत्ता तपासणी", "क्वालिटी चेक", "ग्रेडिंग", "फसल तपासणी"],
  },
  MANDI_FORECAST: {
    en: ["mandi forecast", "price forecast", "price prediction", "will prices rise", "mandi advisor", "selling advice", "price trend", "forecast"],
    hi: ["मंडी पूर्वानुमान", "भाव पूर्वानुमान", "मूल्य भविष्यवाणी", "क्या भाव बढ़ेंगे", "बेचने की सलाह", "भाव बढ़ेगा", "mandi forecast", "bhav bhavishyavani"],
    or: ["ମଣ୍ଡି ପୂର୍ବାନୁମାନ", "ଦର ପୂର୍ବାନୁମାନ", "ଦର ବଢ଼ିବ"],
    mr: ["मंडी अंदाज", "भाव अंदाज", "किंमत अंदाज", "भाव वाढतील का"],
  },
  ASK_HELP: {
    en: ["what can you do", "help me", "help", "features", "what features are available", "how to use", "assistant help", "capabilities", "tum kya kar sakte ho", "meri madad karo"],
    hi: [
      "तुम क्या कर सकते हो", "तुम क्या कर सकती हो", "मेरी मदद करो", "मैं क्या कर सकता हूँ", "मैं क्या कर सकता हूं",
      "क्या क्या कर सकते हो", "सहायता करो", "सहायता चाहिए", "मदद चाहिए", "मदद करो", "सहायता", "मदद",
      "क्या सुविधाएं हैं", "आप क्या कर सकते हैं", "क्या मदद कर सकते हो", "कैसे इस्तेमाल करें",
      "tum kya kar sakte ho", "meri madad karo", "main kya kar sakta hun", "main kya kar sakti hun", "madad karo", "madad chahiye"
    ],
    or: ["ଆପଣ କଣ କରିପାରିବେ", "ସାହାଯ୍ୟ କରନ୍ତୁ", "ସାହାଯ୍ୟ", "କଣ କରିପାରିବେ"],
    mr: ["तुम्ही काय करू शकता", "मदत करा", "मदत", "काय सुविधा आहेत"],
  },
  GET_OTP: {
    en: ["otp", "my otp", "delivery otp", "pickup otp", "what is my otp", "give my otp", "show otp", "get otp"],
    hi: ["ओटीपी", "मेरा ओटीपी", "डिलीवरी ओटीपी", "पिकअप ओटीपी", "ओटीपी क्या है", "ओटीपी बताओ"],
    or: ["ଓଟିପି", "ମୋର ଓଟିପି", "ଡେଲିଭରି ଓଟିପି"],
    mr: ["ओटीपी", "माझा ओटीपी", "डिलिव्हरी ओटीपी", "ओटीपी सांगा"],
  },
  BOOK_VEHICLE: {
    en: ["book a vehicle", "book vehicle", "vehicle book", "book truck", "reserve truck", "hire vehicle", "gadi book karo", "truck book karo", "book tempo"],
    hi: ["गाड़ी बुक करो", "गाड़ी बुक", "ट्रक बुक करो", "वाहन बुक करो", "गाड़ी बुक करें"],
    or: ["ଗାଡି ବୁକ କର", "ଟ୍ରକ ବୁକ କର"],
    mr: ["गाडी बुक करा", "ट्रक बुक करा", "वाहन बुक करा"],
  },
  SEARCH_CROPS: {
    en: ["search crops", "find crops", "search produce", "search marketplace", "crops search", "search crop"],
    hi: ["फसलें खोजो", "फसल खोजो", "फसल ढूंढो", "बाजार में खोजो", "फसल तलाश करो"],
    or: ["ଫସଲ ଖୋଜ", "ପଣ୍ୟ ଖୋଜ"],
    mr: ["पिके शोधा", "पीक शोधा"],
  },
  UPDATE_PROFILE: {
    en: ["update profile", "edit profile", "change profile", "update my profile", "edit my profile", "update account"],
    hi: ["प्रोफाइल अपडेट करो", "मेरी प्रोफाइल बदलो", "प्रोफाइल बदलो", "प्रोफाइल अपडेट"],
    or: ["ପ୍ରୋଫାଇଲ ଅପଡେଟ କର"],
    mr: ["प्रोफाइल अपडेट करा", "प्रोफाइल संपादित करा"],
  },
  UPDATE_PRODUCE: {
    en: [
      "edit produce", "edit crop", "edit listing", "edit my crop", "edit my produce",
      "edit my listing", "edit my wheat", "edit my onion", "edit produce listing",
      "update produce", "update crop", "update listing", "update my crop",
      "update my produce", "update my listing", "update my wheat", "update my onion",
      "modify listing", "modify crop", "modify produce", "change crop",
      "change listing", "change produce", "change my crop", "change my produce",
      "change quantity", "change price", "change the quantity", "change the price",
    ],
    hi: [
      "फसल एडिट करो", "फसल बदलो", "लिस्टिंग बदलो", "उपज बदलो", "मेरी फसल बदलो",
      "फसल अपडेट करो", "लिस्टिंग अपडेट करो", "उपज अपडेट करो", "मेरी फसल संपादित करो",
      "मात्रा बदलो", "कीमत बदलो", "मात्रा अपडेट करो", "कीमत अपडेट करो",
    ],
    or: [
      "ଫସଲ ବଦଳାଅ", "ଲିଷ୍ଟିଂ ବଦଳାଅ", "ଫସଲ ଅପଡେଟ କର", "ଲିଷ୍ଟିଂ ଅପଡେଟ କର",
      "ଫସଲ ସଂଶୋଧନ କର", "ଲିଷ୍ଟିଂ ସଂଶୋଧନ କର", "ପରିମାଣ ବଦଳାଅ", "ଦର ବଦଳାଅ",
    ],
    mr: [
      "पीक संपादित करा", "पीक बदला", "लिस्टिंग बदला", "पीक अपडेट करा",
      "लिस्टिंग अपडेट करा", "उत्पादन बदला", "प्रमाण बदला", "किंमत बदला",
    ],
  },
  ORDER_DETAILS: {
    en: [
      "order details", "my order details", "details of my order", "details of my latest order",
      "show order details", "view order details", "order info", "show my order details",
      "order detail", "details for order", "details about my order",
    ],
    hi: [
      "ऑर्डर विवरण", "मेरे ऑर्डर का विवरण", "ऑर्डर की जानकारी", "ऑर्डर विवरण दिखाओ",
      "ऑर्डर की जानकारी दिखाओ", "ऑर्डर डिटेल", "ऑर्डर का ब्यौरा",
    ],
    or: ["ଅର୍ଡର ବିବରଣୀ", "ଅର୍ଡର ସବିଶେଷ", "ମୋର ଅର୍ଡର ବିବରଣୀ", "ଅର୍ଡର ବିବରଣୀ ଦେଖାଅ"],
    mr: ["ऑर्डर तपशील", "माझ्या ऑर्डरची माहिती", "ऑर्डर डिटेल", "ऑर्डर तपशील दाखवा"],
  },
};

/**
 * Normalize text for matching, handling Devanagari nuktas, dandas, and punctuation.
 */
export function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\u093C/g, "") // strip nukta sign
    .replace(/फ़/g, "फ")
    .replace(/ज़/g, "ज")
    .replace(/क़/g, "क")
    .replace(/ख़/g, "ख")
    .replace(/ग़/g, "ग")
    .replace(/ड़/g, "ड")
    .replace(/ढ़/g, "ढ")
    .replace(/(\d),(\d)/g, "$1$2") // preserve numbers with thousands separators like 1,200 -> 1200
    .replace(/[.!?;:"'()\[\]{}।॥,\-_/\\|]/g, " ")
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

  // Fallback: extract candidate crop from natural mandi price phrasings
  const patterns = [
    /(?:mandi\s+price|price|rate|mandi\s+rate|cost|market\s+price|market\s+rate)\s+(?:of|for)\s+([a-z]+)/i,
    /(?:check|show|tell|what\s+is|get)\s+(?:the\s+)?(?:today'?s\s+)?([a-z]+)\s+(?:mandi\s+)?(?:price|rate|prices|rates)/i,
    /([a-z]+)\s+(?:mandi\s+price|market\s+price|mandi\s+rate|market\s+rate|mandi|price|rate)/i,
    /(?:भाव|दाम|कीमत|दर)\s+([^\s]+)\s+(?:का|की|के)/i,
    /([^\s]+)\s+(?:का|की|चे|च्या|ର)\s+(?:भाव|दाम|कीमत|दर|मंडी|दरा)/i,
  ];

  const stopWords = new Set([
    "the", "a", "an", "is", "of", "for", "in", "to", "my", "today", "todays", "current", "live", "check", "show", "tell", "what", "mandi", "market", "price", "rate", "prices", "rates", "cost", "all",
    "मंडी", "बाजार", "बाज़ार", "दाम", "भाव", "रेट", "कीमत", "दर", "दरा", "आज", "का", "की", "के", "को", "में", "से", "पर", "लिए", "बताओ", "दिखाओ", "बताइए", "दिखाइए", "बता", "दिखा", "क्या", "है", "हैं", "मेरी", "मेरे", "मेरा", "मुझे", "अपनी", "अपने", "अपना", "पास", "फसल", "फसलें", "उपज", "ऑर्डर", "डिटेल", "जानकारी", "प्रोफाइल", "डिलीवरी", "चाहिए", "नया", "नई", "जोड़ो", "जोड़ना", "ऐड", "करो", "करना", "करनी", "दीजिए", "दीजिये", "मदद", "सहायता", "कॉन्ट्रैक्ट", "अनुबंध", "समझौता", "बुकिंग", "rfq", "order", "delivery", "profile", "contract", "produce", "crop", "crops",
    "ଭାଉ", "ଦର", "ମଣ୍ଡି", "ଦାମ", "ମୂଲ୍ୟ", "ଫସଲ", "ମୋର", "ଆଜିର", "କଣ", "ଅଛି", "ଦେଖାଅ", "କହନ୍ତୁ",
    "भाव", "दर", "किंमत", "बाजार", "पीक", "माझे", "माझी", "आजचा", "काय", "आहे", "दाखवा", "सांगा"
  ]);

  for (const pat of patterns) {
    const match = normalized.match(pat);
    if (match && match[1]) {
      const candidate = match[1].toLowerCase().trim();
      if (candidate && !stopWords.has(candidate) && candidate.length >= 2) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Extract price from text (e.g. "2500 rupees", "₹3000", "2000 रुपये", "rate 2500", "for 2500")
 */
export function extractPrice(text) {
  const normalized = normalizeText(text);

  // All explicit-price matches across both directions ("at 2000", "₹3000",
  // "दर 2500", "2000 rupees", "30 per kg"). Word boundaries keep "at" from
  // matching inside "wheat"; the LEFTMOST match wins so "30 rupees per kg for
  // 500 kg" is 30 (rupees) and never 500 (the later quantity).
  const explicitPattern =
    /(?:₹|\b(?:rupees?|inr|price|rate|for|at)\b|\brs\.?|रुपये|रुपया|टଙ୍କာ|दर|भाव|कीमत|किंमत)\s*(\d[\d,]*)/i;
  const reversePattern = /(\d[\d,]*)\s*(?:₹|rs\.?|rupees?|inr|रुपये|रुपया|टଙ୍କା|प्रति|per|\/)/i;

  let bestIndex = Infinity;
  let bestValue = null;
  for (const re of [explicitPattern, reversePattern]) {
    const m = re.exec(normalized);
    if (m) {
      const val = parseFloat(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0 && m.index < bestIndex) {
        bestIndex = m.index;
        bestValue = val;
      }
    }
  }
  if (bestValue !== null) return bestValue;

  // Pure number utterance (e.g. "2500" or "₹ 2500")
  const pureNumber = normalized.match(/^\s*₹?\s*(\d[\d,]*)\s*$/);
  if (pureNumber) {
    const val = parseFloat(pureNumber[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) return val;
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

  // No date was mentioned — return null so callers never fabricate one.
  return null;
}

/**
 * Affirmation parser (yes/no)
 */
export function parseAffirmation(text, lang = "hi") {
  const raw = String(text || "").trim();
  if (!raw) return "unknown";

  const normalized = normalizeText(raw)
    .replace(/\u0901/g, "\u0902"); // normalize chandrabindu to anusvara so हाँ and हां match identically

  const yesPhrases = [
    "हाँ", "हां", "जी हाँ", "जी हां", "हाँ जी", "हां जी",
    "हाँ कर दो", "हां कर दो", "कर दो", "कर दीजिए", "कर दो जी",
    "ठीक है", "बिल्कुल", "सही है", "पुष्टि करें", "पुष्टि करो",
    "haan", "ha", "ji haan", "ji ha", "haan ji", "haan kar do", "kar do", "theek hai", "bilkul", "sahi hai", "pakka",
    "yes", "yeah", "yep", "sure", "correct", "confirm", "proceed", "ok", "okay", "do it",
    "ହଁ", "ହଁ ଆଜ୍ଞା", "ଠିକ ଅଛି",
    "हो", "होय", "बरोबर", "करा"
  ];

  const noPhrases = [
    "नहीं", "नही", "ना", "मत करो", "मत कीजिए", "रद्द करो", "रद्द करें", "रद्द",
    "कैंसल करो", "कैंसल करें", "कैंसल", "कैंसिल करो", "कैंसिल", "रोक दो", "रुको", "मना",
    "nahi", "nah", "mat karo", "radd karo", "cancel karo", "roko",
    "no", "nope", "wrong", "incorrect", "cancel", "stop", "abort",
    "ନାହିଁ", "ନା", "ବାତିଲ", "ଭୁଲ",
    "नाही", "नको", "रद्द करा", "चूक"
  ];

  // Helper for whole-word / exact boundary matching
  function hasPhrase(target, phrase) {
    const normPhrase = normalizeText(phrase).replace(/\u0901/g, "\u0902");
    if (target === normPhrase) return true;
    const re = new RegExp(`(?:^|\\s)${escapeRegex(normPhrase)}(?:$|\\s)`, "i");
    return re.test(target);
  }

  // Check negative phrases first so "नहीं हाँ" or "ना" aren't false-affirmed
  for (const phrase of noPhrases) {
    if (hasPhrase(normalized, phrase)) return "no";
  }

  for (const phrase of yesPhrases) {
    if (hasPhrase(normalized, phrase)) return "yes";
  }

  return "unknown";
}

/**
 * Extract a quantity + unit pair from text.
 *
 * Only a number directly attached to a unit ("500 kg", "2 quintals") is trusted
 * as quantity, so a price like "30 rupees per kg" is never mistaken for 30 kg.
 * A bare number that is not part of a currency/price expression is used only
 * as a fallback (e.g. a pure "50" answer to the quantity question).
 */
export function extractQuantity(text) {
  const normalized = normalizeText(text);

  // 1. Number immediately adjacent to a unit alias — highest confidence.
  const unitPatterns = [];
  for (const [canonical, langs] of Object.entries(UNITS)) {
    for (const aliases of Object.values(langs)) {
      for (const alias of aliases) {
        const normAlias = normalizeText(alias);
        unitPatterns.push({ canonical, normAlias });
      }
    }
  }
  unitPatterns.sort((a, b) => b.normAlias.length - a.normAlias.length);
  for (const { canonical, normAlias } of unitPatterns) {
    const re = new RegExp(`(\\d[\\d,]*)\\s*(?:${escapeRegex(normAlias)})`, "i");
    const m = normalized.match(re);
    if (m) {
      const qty = parseFloat(m[1].replace(/,/g, ""));
      if (Number.isFinite(qty) && qty > 0) return { quantity: qty, unit: canonical };
    }
  }

  // 2. Bare number that is NOT part of a price/currency expression.
  // A number glued to a price marker on either side ("at 30", "₹30",
  // "30 rupees", "30 per kg") is a price, never a quantity.
  const numRe = /\d[\d,]*/g;
  let m;
  let bareQty = null;
  while ((m = numRe.exec(normalized)) !== null) {
    const idx = m.index;
    const end = idx + m[0].length;
    const before = normalized.slice(0, idx);
    const after = normalized.slice(end);
    const priceBefore = /(?:₹|rs\.?|rupees?|inr|रुपये|रुपया|टଙ୍କା|price|rate|for|at|दाम|दर|भाव|कीमत|किंमत)\s*$/.test(before);
    const priceAfter = /^\s*(?:₹|rs\.?|rupees?|inr|रुपये|रुपया|टଙ୍କା|प्रति|per|\/)/.test(after);
    if (!priceBefore && !priceAfter) {
      bareQty = m[0];
      break;
    }
  }
  if (bareQty) {
    const qty = parseFloat(bareQty.replace(/,/g, ""));
    if (Number.isFinite(qty) && qty > 0) return { quantity: qty, unit: null };
  }

  // 3. Devanagari digits (e.g. "५० किलो").
  const map = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
  const dn = normalized.match(/[०-९]{1,6}/);
  if (dn) {
    const qty = parseInt(dn[0].split("").map((c) => map[c]).join(""), 10);
    if (Number.isFinite(qty)) return { quantity: qty, unit: null };
  }

  return null;
}

/**
 * Score an intent by counting how many trigger keywords appear in the text.
 */
const EDIT_ACTION_RE =
  /(?:edit|update|modify|change)\b|एडिट|बदलो|बदल|अपडेट|संपादित|ସଂଶୋଧନ|ବଦଳ|सुधारणा|संशोधन/;

function scoreIntent(intent, normalized, language) {
  const triggers = TRIGGERS[intent] || {};
  const langTable = (language && triggers[language]) ? triggers[language] : (triggers.hi || triggers.en || []);
  let score = 0;
  for (const kw of langTable) {
    const normKw = normalizeText(kw);
    if (matchesPhrase(normalized, normKw)) {
      score += 2;
    } else if (normalized.includes(normKw)) {
      score += 1;
    }
  }
  // Also check English/Hinglish triggers if language is Hindi and text has ASCII
  if ((language === "hi" || language === "hinglish") && /[a-z]/i.test(normalized) && triggers.en) {
    for (const kw of triggers.en) {
      const normKw = normalizeText(kw);
      if (matchesPhrase(normalized, normKw)) {
        score += 2;
      } else if (normalized.includes(normKw)) {
        score += 1;
      }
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

  // Score all intents, taking the best. Iteration order is a deliberate
  // priority so a tie can never hijack an intent: DELETE is checked before
  // CREATE (so "delete listing" is never swallowed by CREATE's "list" family)
  // and CHECK_MANDI before CREATE (so "tomato price" stays a market lookup).
  const PRIORITY = [
    INTENTS.DELETE_PRODUCE,
    INTENTS.CHECK_MANDI_PRICE,
    INTENTS.CREATE_PRODUCE_LISTING,
    INTENTS.VIEW_MY_PRODUCE,
    INTENTS.VIEW_ORDERS,
    INTENTS.ORDER_DETAILS,
    INTENTS.BOOK_VEHICLE,
    INTENTS.SEARCH_CROPS,
    INTENTS.UPDATE_PRODUCE,
    INTENTS.UPDATE_PROFILE,
    INTENTS.CHECK_DELIVERY_STATUS,
    INTENTS.NEARBY_REQUIREMENTS,
    INTENTS.SEND_OFFER,
    INTENTS.MY_SENT_OFFERS,
    INTENTS.FORWARD_CONTRACTS,
    INTENTS.PAYMENTS,
    INTENTS.VIEW_PROFILE,
    INTENTS.LOGISTICS,
    INTENTS.RUN_QUALITY_INSPECTION,
    INTENTS.MANDI_FORECAST,
    INTENTS.ASK_HELP,
    INTENTS.GET_OTP,
  ];
  let bestIntent = INTENTS.UNKNOWN;
  let bestScore = 0;
  for (const intent of PRIORITY) {
    const score = scoreIntent(intent, normalized, language);
    if (score > bestScore) {
      bestScore = score;
      bestIntent = intent;
    }
  }

  // Edit-context override: an explicit edit keyword must win over the bare
  // mandi keywords ("price", "rate"), so "update wheat price to 2600" edits
  // the listing instead of being read as a market lookup.
  if (
    bestScore > 0 &&
    bestIntent === INTENTS.CHECK_MANDI_PRICE &&
    EDIT_ACTION_RE.test(normalized)
  ) {
    bestIntent = INTENTS.UPDATE_PRODUCE;
  }

  if (bestScore === 0) {
    // No trigger keyword matched. Use real-entitity heuristics before giving up:
    const crop = extractCrop(normalized);
    const qtyObj = extractQuantity(normalized);
    const words = normalized.split(/\s+/).filter(Boolean);

    // "edit/update/change + crop" -> UPDATE_PRODUCE (edit an existing listing),
    // so the universal parser can never misroute it as a marketplace search.
    if (crop && EDIT_ACTION_RE.test(normalized)) {
      return {
        intent: INTENTS.UPDATE_PRODUCE,
        entities: { cropName: crop },
        lang: language,
        confidence: "medium",
      };
    }

    // "order details" style phrases that use synonyms not in the trigger table.
    if (/(?:details|info|विवरण|डिटेल|जानकारी|ବିବରଣୀ|तपशील|माहिती)/.test(normalized) && /(?:order|ord[\s-]?\d|ऑर्डर|ଅର୍ଡର)/.test(normalized)) {
      const he = {};
      const idMatch = normalized.match(/\b(?:ord[\s-]*\d+[a-z0-9-]*|order[\s-]*(?:no\.?|#)?[\s-]*\d+)\b/i);
      if (idMatch) {
        const raw = idMatch[0].replace(/[\s:]/g, "-");
        he.orderId = /^ord\b/i.test(raw) ? raw.toUpperCase() : `ORDER-${raw.replace(/^order[\s-]*(?:no\.?|#)?[\s-]*/i, "")}`;
      }
      const idxMatch = normalized.match(/\border\s*(?:number|no\.?|#)?\s*(\d+)\b/i);
      if (idxMatch) he.orderIndex = parseInt(idxMatch[1], 10) - 1;
      return {
        intent: INTENTS.ORDER_DETAILS,
        entities: he,
        lang: language,
        confidence: "medium",
      };
    }

    // "500 kg onion" / "I have 5 quintals of wheat" -> listing intent.
    // A spoken quantity always signals intent to list/sell, never a market lookup.
    if (crop && qtyObj && qtyObj.quantity) {
      bestIntent = INTENTS.CREATE_PRODUCE_LISTING;
    } else if (qtyObj && qtyObj.quantity && words.length <= 6 && !crop) {
      bestIntent = INTENTS.CREATE_PRODUCE_LISTING;
    } else if (crop && words.length <= 3) {
      // A short bare crop name ("Wheat", "प्याज") is a mandi price query.
      return {
        intent: INTENTS.CHECK_MANDI_PRICE,
        entities: { cropName: crop },
        lang: language,
        confidence: "medium",
      };
    }
    bestIntent = bestIntent || INTENTS.UNKNOWN;
  }

  // Extract entities
  const entities = {};
  if (bestIntent === INTENTS.CHECK_MANDI_PRICE || bestIntent === INTENTS.CREATE_PRODUCE_LISTING) {
    const crop = extractCrop(normalized);
    if (crop) entities.cropName = crop;
  }

  if (bestIntent === INTENTS.VIEW_ORDERS) {
    if (
      normalized.includes("pending") ||
      normalized.includes("लंबित") ||
      normalized.includes("पेंडिंग") ||
      normalized.includes("बाकी")
    ) {
      entities.filter = "pending";
      entities.status = "pending";
    }
  }

  if (bestIntent === INTENTS.SEARCH_CROPS) {
    const crop = extractCrop(normalized);
    if (crop) entities.crop = crop;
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

  if (bestIntent === INTENTS.DELETE_PRODUCE) {
    const crop = extractCrop(normalized);
    if (crop) entities.cropName = crop;
  }

  if (bestIntent === INTENTS.UPDATE_PRODUCE) {
    const crop = extractCrop(normalized);
    if (crop) entities.cropName = crop;

    const qty = extractQuantity(normalized);
    const hasUnitWord = Boolean(qty && qty.unit);
    const hasQuantityWord = /(?:quantity|मात्रा|परिमाण|प्रमाण)/i.test(normalized);
    const price = extractPrice(normalized);

    if (qty && qty.quantity) {
      if (hasUnitWord || hasQuantityWord) {
        // "100 kg", "quantity 3000" -> the quantity is changing.
        entities.quantity = qty.quantity;
        if (qty.unit) entities.unit = qty.unit;
      } else if (price === null) {
        // Bare number in an edit context with no unit and no price marker
        // ("update the listing to 3000") almost always means the new price.
        entities.expectedPrice = qty.quantity;
      }
    }
    const extractedPrice = extractPrice(normalized);
    if (extractedPrice !== null) entities.expectedPrice = extractedPrice;
  }

  if (bestIntent === INTENTS.ORDER_DETAILS) {
    // Optional explicit order reference ("ORD-102", "ord 102", "order no 2").
    // A token must contain a digit so the frame phrase "order details" itself
    // is never misread as an id.
    const idMatch = normalized.match(/\b(?:ord[\s-]*\d+[a-z0-9-]*|order[\s-]*(?:no\.?|#)?[\s-]*\d+)\b/i);
    if (idMatch) {
      const raw = idMatch[0].replace(/[\s:]/g, "-");
      entities.orderId = /^ord\b/i.test(raw) ? raw.toUpperCase() : `ORDER-${raw.replace(/^order[\s-]*(?:no\.?|#)?[\s-]*/i, "")}`;
    }
    const idxMatch = normalized.match(/\border\s*(?:number|no\.?|#)?\s*(\d+)\b/i);
    if (idxMatch) entities.orderIndex = parseInt(idxMatch[1], 10) - 1;
  }

  return {
    intent: bestIntent,
    entities,
    lang: language,
    confidence: bestScore >= 2 ? "high" : bestScore === 1 ? "medium" : "low",
  };
}
