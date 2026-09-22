/**
 * Multilingual FAQ Knowledge Base for KishanRahat
 * Covers all 10 required domains:
 * 1. Registration/Login
 * 2. Buying
 * 3. Selling
 * 4. Orders
 * 5. Payments
 * 6. Delivery
 * 7. Escrow
 * 8. Quality
 * 9. Account
 * 10. Complaints
 */

export const FAQ_CATEGORIES = [
  { id: "all", label: { en: "All Topics", hi: "सभी विषय", or: "ସମସ୍ତ ବିଷୟ", mr: "सर्व विषय" }, icon: "📚" },
  { id: "registration", label: { en: "Registration/Login", hi: "पंजीकरण / लॉगिन", or: "ପଞ୍ଜୀକରଣ / ଲଗଇନ୍", mr: "नोंदणी / लॉगिन" }, icon: "🔐" },
  { id: "buying", label: { en: "Buying", hi: "खरीदारी (Buying)", or: "କିଣିବା", mr: "खरेदी" }, icon: "🛒" },
  { id: "selling", label: { en: "Selling", hi: "बिक्री (Selling)", or: "ବିକ୍ରୟ", mr: "विक्री" }, icon: "🌾" },
  { id: "orders", label: { en: "Orders", hi: "ऑर्डर प्रबंधन", or: "ଅର୍ଡର", mr: "ऑर्डर्स" }, icon: "📦" },
  { id: "payments", label: { en: "Payments", hi: "भुगतान (Payments)", or: "ପେମେଣ୍ଟ", mr: "पेमेंट्स" }, icon: "💳" },
  { id: "delivery", label: { en: "Delivery", hi: "डिलीवरी व परिवहन", or: "ଡେଲିଭରୀ", mr: "डिलिव्हरी" }, icon: "🚚" },
  { id: "escrow", label: { en: "Escrow", hi: "एस्क्रो सुरक्षा (Escrow)", or: "ଏସ୍କ୍ରୋ ସୁରକ୍ଷା", mr: "एस्क्रो सुरक्षा" }, icon: "🛡️" },
  { id: "quality", label: { en: "Quality", hi: "गुणवत्ता व ग्रेडिंग", or: "ଗୁଣବତ୍ତା", mr: "गुणवत्ता" }, icon: "✨" },
  { id: "account", label: { en: "Account", hi: "खाता व प्रोफाइल", or: "ଖାତା / ପ୍ରୋଫାଇଲ୍", mr: "खाते" }, icon: "👤" },
  { id: "complaints", label: { en: "Complaints", hi: "शिकायत व सहायता", or: "ଅଭିଯୋଗ", mr: "तक्रार निवारण" }, icon: "📢" },
];

export const FAQ_ITEMS = [
  // 1. Registration / Login
  {
    id: "reg-1",
    category: "registration",
    question: {
      en: "How do I register as a Farmer, Wholesaler, or Transporter on KishanRahat?",
      hi: "किसानराहत पर किसान, थोक व्यापारी या ट्रांसपोर्टर के रूप में कैसे पंजीकरण करें?",
      or: "କିଷାନରାହତରେ କୃଷକ କିମ୍ବା ବ୍ୟବସାୟୀ ଭାବରେ କିପରି ପଞ୍ଜୀକରଣ କରିବେ?",
      mr: "किसानराहतवर शेतकरी किंवा व्यापारी म्हणून नोंदणी कशी करावी?",
    },
    answer: {
      en: "Click on 'Register' at the top of the homepage. Select your primary role (Farmer, Wholesaler Buyer, Retailer, or Logistics Provider), enter your Mobile Number, Name, State/District, and password. You can also use the Voice Registration feature to speak your details.",
      hi: "होमपेज के शीर्ष पर 'पंजीकरण' (Register) पर क्लिक करें। अपनी भूमिका (किसान, थोक खरीदार, खुदरा विक्रेता, या ट्रांसपोर्टर) चुनें, अपना मोबाइल नंबर, नाम, राज्य/जिला और पासवर्ड दर्ज करें। आप बोलकर भी पंजीकरण कर सकते हैं।",
      or: "ମୁଖ୍ୟ ପୃଷ୍ଠାରେ 'Register' ଉପରେ କ୍ଲିକ୍ କରନ୍ତୁ ଏବଂ ଆପଣଙ୍କ ଭୂମିକା ଚୟନ କରି ନାମ ଓ ମୋବାଇଲ୍ ନମ୍ବର ଦିଅନ୍ତୁ।",
      mr: "मुख्यपृष्ठावरील 'Register' वर क्लिक करा, आपली भूमिका निवडा आणि मोबाईल नंबर व नाव भरून नोंदणी पूर्ण करा.",
    },
  },
  {
    id: "reg-2",
    category: "registration",
    question: {
      en: "What should I do if I forget my password or cannot log in?",
      hi: "यदि मैं अपना पासवर्ड भूल जाऊं या लॉगिन न कर पाऊं तो क्या करूं?",
      or: "ଯଦି ପାସୱାର୍ଡ ଭୁଲିଯାଆନ୍ତି ତେବେ କଣ କରିବେ?",
      mr: "पासवर्ड विसरल्यास किंवा लॉगिन न झाल्यास काय करावे?",
    },
    answer: {
      en: "On the Login screen, click on 'Forgot Password' or choose OTP verification with your registered mobile number. If you still encounter issues, contact Customer Care or raise an 'Account/Login Problem' complaint.",
      hi: "लॉगिन स्क्रीन पर 'पासवर्ड भूल गए' पर क्लिक करें या अपने पंजीकृत मोबाइल नंबर पर ओटीपी के माध्यम से लॉगिन करें। समस्या जारी रहने पर कस्टमर केयर से संपर्क करें।",
      or: "ଲଗଇନ୍ ସ୍କ୍ରିନରେ OTP ମାଧ୍ୟମରେ ଲଗଇନ୍ କରନ୍ତୁ କିମ୍ବା ସହାୟତା ଟିମ୍ ସହିତ ଯୋଗାଯୋଗ କରନ୍ତୁ।",
      mr: "लॉगिन स्क्रीनवर OTP द्वारे लॉगिन करा किंवा मदत विभागाशी संपर्क साधा.",
    },
  },

  // 2. Buying
  {
    id: "buy-1",
    category: "buying",
    question: {
      en: "How can wholesalers and retailers discover and buy crops from farmers?",
      hi: "थोक और खुदरा खरीदार किसानों से फसल कैसे खोजें और खरीदें?",
      or: "ବ୍ୟବସାୟୀମାନେ କୃଷକଙ୍କ ଠାରୁ କିପରି ଫସଲ କିଣିପାରିବେ?",
      mr: "घाऊक व्यापारी शेतकऱ्यांकडून थेट माल कसा खरेदी करू शकतात?",
    },
    answer: {
      en: "Log in to your Buyer Dashboard to view verified listings with crop photo, 30-second crop short video, farmer location, AI quality grade, and expected price. Click 'Interested / Talk to Farmer' to book a scheduled slot or make an offer.",
      hi: "अपने खरीदार डैशबोर्ड (Buyer Dashboard) में लॉगिन करें। यहाँ फसलों की तस्वीरें, 30-सेकंड का वीडियो, लोकेशन, एआई क्वालिटी ग्रेड और मूल्य देखें। 'Interested / Talk to Farmer' पर क्लिक करके स्लॉट बुक करें।",
      or: "ବାୟର୍ ଡ୍ୟାସବୋର୍ଡରେ ଲାଇଭ୍ ଲିଷ୍ଟିଂ ଦେଖନ୍ତୁ ଏବଂ କୃଷକଙ୍କ ସହ ଯୋଗାଯୋଗ କରନ୍ତୁ।",
      mr: "बायर्स डॅशबोर्डवर थेट पिकांचे फोटो, व्हिडिओ व दर पाहून शेतकऱ्यांशी थेट संपर्क साधा.",
    },
  },
  {
    id: "buy-2",
    category: "buying",
    question: {
      en: "Can I inspect the produce via Live Video Call before purchasing?",
      hi: "क्या मैं फसल खरीदने से पहले लाइव वीडियो कॉल के जरिए निरीक्षण कर सकता हूँ?",
      or: "କିଣିବା ପୂର୍ବରୁ ଭିଡିଓ କଲ୍ ମାଧ୍ୟମରେ ଫସଲ ଦେଖିପାରିବେ କି?",
      mr: "खरेदी करण्यापूर्वी व्हिडिओ कॉलद्वारे मालाची तपासणी करता येते का?",
    },
    answer: {
      en: "Yes! Wholesalers can request an available inspection time slot. Once the farmer confirms the booking, both participants can join an authenticated high-definition WebRTC video/audio call during the scheduled time window.",
      hi: "हाँ! थोक खरीदार किसान के उपलब्ध टाइम स्लॉट पर निरीक्षण का अनुरोध कर सकते हैं। किसान द्वारा पुष्टि होने पर निर्धारित समय पर दोनों पक्ष सुरक्षित वीडियो/ऑडियो कॉल में जुड़ सकते हैं।",
      or: "ହଁ, ନିର୍ଦ୍ଧାରିତ ସମୟରେ କୃଷକଙ୍କ ସହ ଭିଡିଓ କଲ୍ ମାଧ୍ୟମରେ ଫସଲ ଯାଞ୍ଚ କରିପାରିବେ।",
      mr: "होय, बुक केलेल्या वेळेत शेतकरी आणि व्यापारी थेट व्हिडिओ कॉलद्वारे मालाची पाहणी करू शकतात.",
    },
  },

  // 3. Selling
  {
    id: "sell-1",
    category: "selling",
    question: {
      en: "How does a farmer list a new produce with short video and GPS location?",
      hi: "किसान अपनी नई फसल, 30-सेकंड वीडियो और जीपीएस लोकेशन के साथ कैसे लिस्ट करें?",
      or: "କୃଷକ କିପରି ନୂତନ ଫସଲ ଲିଷ୍ଟ କରିବେ?",
      mr: "शेतकरी नवीन पीक, व्हिडिओ व लोकेशनसह कसे लिस्ट करू शकतात?",
    },
    answer: {
      en: "Navigate to 'My Crops' in the Farmer Dashboard. Fill in Crop Name, Variety, Quantity, Expected Price, and tap 'Use My Current Location' to save GPS coordinates. You can record or upload a 30-second Crop Short Video and run instant AI Quality Grading.",
      hi: "किसान डैशबोर्ड में 'My Crops' पर जाएं। फसल का नाम, मात्रा, अपेक्षित मूल्य भरें और जीपीएस निर्देशांक जोड़ने के लिए 'Use My Current Location' दबाएं। 30-सेकंड का वीडियो और एआई ग्रेडिंग जोड़कर प्रकाशित करें।",
      or: "ଫାର୍ମର ଡ୍ୟାସବୋର୍ଡରେ 'My Crops' କୁ ଯାଇ ଫସଲ ବିବରଣୀ, ଭିଡିଓ ଏବଂ ଲୋକେସନ ଯୋଡନ୍ତୁ।",
      mr: "डॅशबोर्डवर जाऊन पिकाची माहिती, चालू लोकेशन व ३० सेकंदांचा व्हिडिओ जोडून माल विक्रीस ठेवा.",
    },
  },

  // 4. Orders
  {
    id: "ord-1",
    category: "orders",
    question: {
      en: "How do I track active and completed agricultural orders?",
      hi: "मैं अपने सक्रिय और पूर्ण हो चुके कृषि ऑर्डरों को कैसे ट्रैक करूं?",
      or: "ମୋର ଅର୍ଡର କିପରି ଟ୍ରାକ୍ କରିବି?",
      mr: "चालू आणि पूर्ण झालेल्या ऑर्डर्स कशा ट्रॅक कराव्यात?",
    },
    answer: {
      en: "Go to the Orders section in your dashboard. You can monitor the real-time order lifecycle: Pending Approval → Escrow Deposited → Pickup Scheduled → In-Transit → Delivered & Settled.",
      hi: "अपने डैशबोर्ड में 'Orders' सेक्शन में जाएं। यहाँ आप ऑर्डर की लाइव स्थिति देख सकते हैं: स्वीकृति की प्रतीक्षा → एस्क्रो सुरक्षित → पिकअप निर्धारित → रास्ते में (In-Transit) → डिलीवरी व भुगतान पूर्ण।",
      or: "ଅର୍ଡର ସେକ୍ସନରେ ଯାଇ ଲାଇଭ୍ ସ୍ଥିତି ଓ ଟ୍ରାକିଂ ଦେଖନ୍ତୁ।",
      mr: "ऑर्डर्स विभागात जाऊन थेट चालू स्थिती आणि डिलिव्हरी प्रगती तपासा.",
    },
  },

  // 5. Payments
  {
    id: "pay-1",
    category: "payments",
    question: {
      en: "What payment methods are supported on KishanRahat?",
      hi: "किसानराहत पर कौन-से भुगतान के तरीके उपलब्ध हैं?",
      or: "କେଉଁ ପେମେଣ୍ଟ ମାଧ୍ୟମ ସମର୍ଥିତ?",
      mr: "पेमेंट करण्यासाठी कोणते पर्याय उपलब्ध आहेत?",
    },
    answer: {
      en: "KishanRahat supports UPI (Google Pay, PhonePe, Paytm), Net Banking, NEFT/RTGS, Credit/Debit Cards, and direct Escrow Wallet transfers backed by secure bank gateways.",
      hi: "किसानराहत पर यूपीआई (GPay, PhonePe, Paytm), नेट बैंकिंग, एनईएफटी/आरटीजीएस, डेबिट/क्रेडिट कार्ड और सुरक्षित एस्क्रो बैंक ट्रांसफर समर्थित हैं।",
      or: "UPI, ନେଟ୍ ବ୍ୟାଙ୍କିଙ୍ଗ୍ ଏବଂ ଏସ୍କ୍ରୋ ବ୍ୟାଙ୍କ ଟ୍ରାନ୍ସଫର ସମର୍ଥିତ।",
      mr: "UPI, नेट बँकिंग, बँक ट्रान्सफर आणि सुरक्षित एस्क्रो खाते समर्थित आहे.",
    },
  },

  // 6. Delivery & Logistics
  {
    id: "del-1",
    category: "delivery",
    question: {
      en: "How does logistics pickup and delivery dispatch work?",
      hi: "लॉजिस्टिक्स पिकअप और डिलीवरी कैसे काम करती है?",
      or: "ଡେଲିଭରୀ ଏବଂ ପରିବହନ କିପରି କାମ କରେ?",
      mr: "वाहतूक आणि डिलिव्हरी कशी होते?",
    },
    answer: {
      en: "When an order is confirmed, verified transporters near the farm are matched. Real-time GPS tracking and OTP verification at both pickup and delivery ensure safe transport of agricultural produce.",
      hi: "ऑर्डर पक्का होने पर नजदीकी सत्यापित वाहन चालक को काम सौंपा जाता है। खेत से माल उठाते समय पिकअप ओटीपी और गंतव्य पर डिलीवरी ओटीपी से सुरक्षा सुनिश्चित की जाती है।",
      or: "OTP ଯାଞ୍ଚ ଏବଂ ଜିପିଏସ୍ ଟ୍ରାକିଂ ସହିତ ସୁରକ୍ଷିତ ପରିବହନ କରାଯାଏ।",
      mr: "ओटीपी पडताळणी व जीपीएस ट्रॅकिंगसह सुरक्षित वाहतूक केली जाते.",
    },
  },

  // 7. Escrow
  {
    id: "esc-1",
    category: "escrow",
    question: {
      en: "How does KishanRahat Escrow Protect Farmers and Buyers?",
      hi: "किसानराहत एस्क्रो सुरक्षा किसानों और खरीदारों की सुरक्षा कैसे करती है?",
      or: "ଏସ୍କ୍ରୋ ସୁରକ୍ଷା କିପରି କାମ କରେ?",
      mr: "एस्क्रो सुरक्षा पद्धत कशी काम करते?",
    },
    answer: {
      en: "The buyer deposits 100% payment into the secure Escrow account before harvest/dispatch. The funds are safely held and automatically released directly to the farmer's bank account once the produce is verified and delivered.",
      hi: "खरीदार माल लोड होने से पहले 100% राशि एस्क्रो बैंक खाते में जमा करता है। फसल की सुरक्षित डिलीवरी और गुणवत्ता सत्यापन के तुरंत बाद पैसे सीधे किसान के खाते में ट्रांसफर हो जाते हैं।",
      or: "ଖରିଦ୍ଦାରଙ୍କ ଟଙ୍କା ଏସ୍କ୍ରୋ ଖାତାରେ ସୁରକ୍ଷିତ ରହେ ଏବଂ ଡେଲିଭରୀ ପରେ କୃଷକଙ୍କୁ ମିଳେ।",
      mr: "खरेदीदाराचे पैसे एस्क्रो खात्यात सुरक्षित राहतात आणि माल पोहोचल्यावर तात्काळ शेतकऱ्याला मिळतात.",
    },
  },

  // 8. Quality & AI Grading
  {
    id: "qai-1",
    category: "quality",
    question: {
      en: "How does AI Quality Grading work on crop photos?",
      hi: "फसल की तस्वीरों पर एआई क्वालिटी ग्रेडिंग कैसे काम करती है?",
      or: "AI ଗୁଣବତ୍ତା ଯାଞ୍ଚ କିପରି ହୁଏ?",
      mr: "एआय क्वालिटी ग्रेडिंग कसे काम करते?",
    },
    answer: {
      en: "Our Gemini AI Vision and computer vision model analyzes real color pigmentation, uniformity, defect markers, and grain texture from uploaded crop photos. It provides an objective AI Grade (A, B, or C) alongside the farmer's self-declared grade.",
      hi: "हमारा एआई विज़न सिस्टम फसल की तस्वीर के रंग, एकरूपता और गुणवत्ता का विश्लेषण करके पारदर्शी ग्रेड (A, B, या C) प्रदान करता है, जिससे किसान और खरीदार दोनों को उचित भाव मिलता है।",
      or: "ଫଟୋ ଅପଲୋଡ୍ କରି ତୁରନ୍ତ AI ଗୁଣବତ୍ତା ଗ୍ରେଡ୍ (A, B, C) ପାଆନ୍ତୁ।",
      mr: "पिकाच्या फोटोवरून एआय द्वारे त्वरित अचूक ग्रेडिंग (A, B, C) दिली जाते.",
    },
  },

  // 9. Account & Farm Costs
  {
    id: "acc-1",
    category: "account",
    question: {
      en: "How can farmers track their expenses and break-even production cost?",
      hi: "किसान अपनी खेती की लागत (Expenses) और ब्रेक-इवन मूल्य कैसे ट्रैक करें?",
      or: "କୃଷକ ନିଜର ଖର୍ଚ୍ଚ ଏବଂ ଲାଭ କିପରି ହିସାବ କରିବେ?",
      mr: "शेतकरी आपला शेती खर्च व नफा-तोटा कसा नोंदवू शकतात?",
    },
    answer: {
      en: "Farmers can use the 'Farm Costs & Notes' tracker to record seed, fertilizer, pesticide, labor, irrigation, transport, and equipment expenses. The app calculates total cost, expected yield, and minimum break-even price per kg.",
      hi: "किसान 'Farm Costs & Notes' सेक्शन में बीज, खाद, कीटनाशक, मजदूरी और सिंचाई के खर्च दर्ज कर सकते हैं। ऐप कुल लागत और प्रति किलो न्यूनतम ब्रेक-इवन मूल्य की तुरंत गणना करता है।",
      or: "ଫାର୍ମ ଖର୍ଚ୍ଚ ଟ୍ରାକରରେ ସମସ୍ତ ଖର୍ଚ୍ଚ ଲେଖି ପ୍ରତି କିଲୋ ଉତ୍ପାଦନ ଖର୍ଚ୍ଚ ଜାଣନ୍ତୁ।",
      mr: "बियाणे, खते, मजुरीचा हिशोब ठेवून प्रति किलो उत्पादन खर्च त्वरित काढा.",
    },
  },

  // 10. Complaints
  {
    id: "cmp-1",
    category: "complaints",
    question: {
      en: "How do I raise a complaint and track its resolution status?",
      hi: "मैं अपनी शिकायत कैसे दर्ज करूँ और उसकी समाधान स्थिति कैसे ट्रैक करूँ?",
      or: "ଅଭିଯୋଗ କିପରି ଦାଖଲ କରିବେ ଏବଂ ଟ୍ରାକ୍ କରିବେ?",
      mr: "तक्रार कशी नोंदवावी आणि तिची स्थिती कशी तपासावी?",
    },
    answer: {
      en: "Tap the floating '🎧 Help' button at the bottom-right and select '📢 Raise Complaint'. Choose your issue category, enter description and optional Order ID or photo. You will receive a unique Complaint ID to track status: Submitted → Under Review → In Progress → Resolved.",
      hi: "स्क्रीन के नीचे दाईं ओर फ्लोटिंग '🎧 Help' बटन पर टैप करें और '📢 Raise Complaint' चुनें। श्रेणी और विवरण भरकर सबमिट करें। आपको एक यूनिक Complaint ID मिलेगी जिससे आप लाइव समाधान ट्रैक कर सकते हैं।",
      or: "ଫ୍ଲୋଟିଂ Help ବଟନ୍ ଦବାଇ ଅଭିଯୋଗ ଦାଖଲ କରନ୍ତୁ ଏବଂ ଲାଇଭ୍ ଟ୍ରାକ୍ କରନ୍ତୁ।",
      mr: "स्क्रीनवरील 'Help' बटणावर क्लिक करून तक्रार नोंदवा आणि थेट स्टेटस तपासा.",
    },
  },
];
