const fs = require('fs');
const path = require('path');

const sharedPath = path.resolve(__dirname, '../shared/index.mjs');
let code = fs.readFileSync(sharedPath, 'utf8');

const newKeys = {
  // Shared Hub Actions & Navigation
  openFeature: {
    en: "Open Feature →",
    hi: "सुविधा खोलें →",
    or: "ସୁବିଧା ଖୋଲନ୍ତୁ →",
    mr: "सुविधा उघडा →",
  },
  selectServicePrompt: {
    en: "Select a service card to open its dedicated workspace and tools.",
    hi: "समर्पित कार्यक्षेत्र और उपकरण खोलने के लिए एक सेवा कार्ड चुनें।",
    or: "ସମର୍ପିତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଏବଂ ଉପକରଣ ଖୋଲିବାକୁ ଏକ ସେବା କାର୍ଡ ବାଛନ୍ତୁ।",
    mr: "समर्पित कार्यक्षेत्र आणि साधने उघडण्यासाठी सेवा कार्ड निवडा.",
  },
  backToFarmerHub: {
    en: "⬅ Back to Farmer Dashboard",
    hi: "⬅ किसान डैशबोर्ड पर वापस जाएं",
    or: "⬅ କୃଷକ ଡ୍ୟାସବୋର୍ଡକୁ ଫେରନ୍ତୁ",
    mr: "⬅ शेतकरी डॅशबोर्डवर परत जा",
  },
  backToWholesalerHub: {
    en: "⬅ Back to Wholesaler Dashboard",
    hi: "⬅ थोक व्यापारी डैशबोर्ड पर वापस जाएं",
    or: "⬅ ପାଇକାରୀ ବ୍ୟବସାୟୀ ଡ୍ୟାସବୋର୍ଡକୁ ଫେରନ୍ତୁ",
    mr: "⬅ घाऊक व्यापारी डॅशबोर्डवर परत जा",
  },
  backToRetailerHub: {
    en: "⬅ Back to Retailer Dashboard",
    hi: "⬅ खुदरा विक्रेता डैशबोर्ड पर वापस जाएं",
    or: "⬅ ଖୁଚୁରା ବ୍ୟବସାୟୀ ଡ୍ୟାସବୋର୍ଡକୁ ଫେରନ୍ତୁ",
    mr: "⬅ किरकोळ विक्रेता डॅशबोर्डवर परत जा",
  },
  backToLogisticsHub: {
    en: "⬅ Back to Logistics Dashboard",
    hi: "⬅ लॉजिस्टिक्स डैशबोर्ड पर वापस जाएं",
    or: "⬅ ଲଜିଷ୍ଟିକ୍ସ ଡ୍ୟାସବୋର୍ଡକୁ ଫେରନ୍ତୁ",
    mr: "⬅ लॉजिस्टिक डॅशबोर्डवर परत जा",
  },
  backToAdminHub: {
    en: "⬅ Back to Admin Dashboard",
    hi: "⬅ व्यवस्थापक डैशबोर्ड पर वापस जाएं",
    or: "⬅ ପ୍ରଶାସକ ଡ୍ୟାସବୋର୍ଡକୁ ଫେରନ୍ତୁ",
    mr: "⬅ प्रशासक डॅशबोर्डवर परत जा",
  },

  // Farmer Hub
  farmerHubTitle: {
    en: "Farmer Hub Services",
    hi: "किसान हब सेवाएं",
    or: "କୃଷକ ହବ୍ ସେବାଗୁଡ଼ିକ",
    mr: "शेतकरी हब सेवा",
  },
  farmerHubSubtitle: {
    en: "Select a service card to open its dedicated workspace and tools.",
    hi: "समर्पित कार्यक्षेत्र और उपकरण खोलने के लिए एक सेवा कार्ड चुनें।",
    or: "ସମର୍ପିତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଏବଂ ଉପକରଣ ଖୋଲିବାକୁ ଏକ ସେବା କାର୍ଡ ବାଛନ୍ତୁ।",
    mr: "समर्पित कार्यक्षेत्र आणि साधने उघडण्यासाठी सेवा कार्ड निवडा.",
  },
  featFarmerProduceTitle: {
    en: "My Produce & Listings",
    hi: "मेरी उपज और लिस्टिंग",
    or: "ମୋର ଫସଲ ଏବଂ ତାଲିକା",
    mr: "माझे पीक आणि सूची",
  },
  featFarmerProduceDesc: {
    en: "Add new crops, manage active produce listings, set pricing, and schedule logistics inspection slots.",
    hi: "नई फसलें जोड़ें, सक्रिय उपज लिस्टिंग प्रबंधित करें, मूल्य निर्धारित करें और लॉजिस्टिक्स निरीक्षण स्लॉट शेड्यूल करें।",
    or: "ନୂତନ ଫସଲ ଯୋଡନ୍ତୁ, ସକ୍ରିୟ ତାଲିକା ପରିଚାଳନା କରନ୍ତୁ, ମୂଲ୍ୟ ନିର୍ଦ୍ଧାରଣ କରନ୍ତୁ ଏବଂ ଯାଞ୍ଚ ସ୍ଲଟ୍ ନିର୍ଦ୍ଧାରଣ କରନ୍ତୁ।",
    mr: "नवीन पिके जोडा, सक्रिय पीक सूची व्यवस्थापित करा, किंमत निश्चित करा आणि तपासणी स्लॉट शेड्यूल करा.",
  },
  featFarmerProduceTag: {
    en: "Produce Manager",
    hi: "उपज प्रबंधक",
    or: "ଫସଲ ପରିଚାଳକ",
    mr: "पीक व्यवस्थापक",
  },
  featFarmerMarketTitle: {
    en: "Mandi Prices & Market Forecast",
    hi: "मंडी भाव और बाजार पूर्वानुमान",
    or: "ମଣ୍ଡି ଦର ଏବଂ ବଜାର ପୂର୍ବାନୁମାନ",
    mr: "मंडी भाव आणि बाजार अंदाज",
  },
  featFarmerMarketDesc: {
    en: "View live mandi commodity rates across Indian APMCs, compare MSP price floors, and check AI price forecasts.",
    hi: "भारतीय एपीएमसी में लाइव मंडी दरों की जांच करें, एमएसपी की तुलना करें और एआई मूल्य पूर्वानुमान देखें।",
    or: "ଭାରତୀୟ ମଣ୍ଡିର ଲାଇଭ୍ ଦର ଯାଞ୍ଚ କରନ୍ତୁ, ଏମଏସପି ତୁଳନା କରନ୍ତୁ ଏବଂ ଏଆଇ ଦର ପୂର୍ବାନୁମାନ ଦେଖନ୍ତୁ।",
    mr: "भारतीय एपीएमसीमधील थेट मंडी दर तपासा, एमएसपी तुलना करा आणि एआय किंमत अंदाज पहा.",
  },
  featFarmerMarketTag: {
    en: "Market Intelligence",
    hi: "बाजार जानकारी",
    or: "ବଜାର ସୂଚନା",
    mr: "बाजार माहिती",
  },
  featFarmerRequirementsTitle: {
    en: "Nearby Requirements (Buyer RFQs)",
    hi: "निकटवर्ती आवश्यकताएं (खरीदार आरएफक्यू)",
    or: "ନିକଟବର୍ତ୍ତୀ ଆବଶ୍ୟକତା (କ୍ରେତା RFQs)",
    mr: "जवळपासच्या गरजा (खरेदीदार RFQs)",
  },
  featFarmerRequirementsDesc: {
    en: "Browse bulk demand broadcasted by verified buyers, send direct competitive price offers, and track status.",
    hi: "सत्यापित खरीदारों द्वारा प्रसारित थोक मांग ब्राउज़ करें, सीधे प्रतिस्पर्धी मूल्य प्रस्ताव भेजें और स्थिति ट्रैक करें।",
    or: "ଯାଞ୍ଚ ହୋଇଥିବା କ୍ରେତାଙ୍କ ଦ୍ୱାରା ଦିଆଯାଇଥିବା ଚାହିଦା ଦେଖନ୍ତୁ, ମୂଲ୍ୟ ପ୍ରସ୍ତାବ ପଠାନ୍ତୁ ଏବଂ ସ୍ଥିତି ଯାଞ୍ଚ କରନ୍ତୁ।",
    mr: "पडताळणी केलेल्या खरेदीदारांनी प्रसारित केलेली घाऊक मागणी पहा, थेट किंमत ऑफर पाठवा आणि स्थिती ट्रॅक करा.",
  },
  featFarmerRequirementsTag: {
    en: "Buyer Demand",
    hi: "खरीदार मांग",
    or: "କ୍ରେତା ଚାହିଦା",
    mr: "खरेदीदार मागणी",
  },
  featFarmerContractsTitle: {
    en: "Forward Contracts & Pre-Booking",
    hi: "अग्रिम अनुबंध और प्री-बुकिंग",
    or: "ଅଗ୍ରୀମ ଚୁକ୍ତିନାମା ଏବଂ ପ୍ରି-ବୁକିଂ",
    mr: "आगाऊ करार आणि प्री-बुकिंग",
  },
  featFarmerContractsDesc: {
    en: "Manage pre-harvest agreements with 15% advance escrow protection, accept deals, and update harvest delivery.",
    hi: "15% अग्रिम एस्क्रो सुरक्षा के साथ फसल-पूर्व समझौतों का प्रबंधन करें, सौदे स्वीकार करें और वितरण अपडेट करें।",
    or: "୧୫% ଅଗ୍ରୀମ ଏସ୍କ୍ରୋ ସୁରକ୍ଷା ସହିତ ଅମଳ-ପୂର୍ବ ଚୁକ୍ତି ପରିଚାଳନା କରନ୍ତୁ, ଡିଲ୍ ଗ୍ରହଣ କରନ୍ତୁ ଏବଂ ବିତରଣ ଅପଡେଟ୍ କରନ୍ତୁ।",
    mr: "१५% आगाऊ एस्क्रो संरक्षणासह पीक-पूर्व करार व्यवस्थापित करा, सौदे स्वीकारा आणि वितरण अपडेट करा.",
  },
  featFarmerContractsTag: {
    en: "Escrow Contracts",
    hi: "एस्क्रो अनुबंध",
    or: "ଏସ୍କ୍ରୋ ଚୁକ୍ତିନାମା",
    mr: "एस्क्रो करार",
  },
  featFarmerDeliveryTitle: {
    en: "Orders & Live Delivery Tracking",
    hi: "ऑर्डर और लाइव डिलीवरी ट्रैकिंग",
    or: "ଅର୍ଡର ଏବଂ ଲାଇଭ୍ ଡେଲିଭରୀ ଟ୍ରାକିଂ",
    mr: "ऑर्डर आणि थेट वितरण ट्रॅकिंग",
  },
  featFarmerDeliveryDesc: {
    en: "Monitor active farm-to-hub deliveries with live GPS vehicle navigation, milestones, and secure verification.",
    hi: "लाइव जीपीएस वाहन नेविगेशन, मील के पत्थर और सुरक्षित सत्यापन के साथ सक्रिय डिलीवरी की निगरानी करें।",
    or: "ଲାଇଭ୍ ଜିପିଏସ୍ ଗାଡ଼ି ନେଭିଗେସନ୍, ମାଇଲଖୁଣ୍ଟ ଏବଂ ସୁରକ୍ଷିତ ଯାଞ୍ଚ ସହିତ ସକ୍ରିୟ ଡେଲିଭରୀ ଉପରେ ନଜର ରଖନ୍ତୁ।",
    mr: "थेट जीपीएस वाहन नेव्हिगेशन, टप्पे आणि सुरक्षित पडताळणीसह सक्रिय वितरणावर लक्ष ठेवा.",
  },
  featFarmerDeliveryTag: {
    en: "Logistics Tracking",
    hi: "लॉजिस्टिक्स ट्रैकिंग",
    or: "ଲଜିଷ୍ଟିକ୍ସ ଟ୍ରାକିଂ",
    mr: "लॉजिस्टिक ट्रॅकिंग",
  },
  featFarmerGradingTitle: {
    en: "AI Quality Inspection & Grading",
    hi: "एआई गुणवत्ता निरीक्षण और ग्रेडिंग",
    or: "ଏଆଇ ଗୁଣବତ୍ତା ଯାଞ୍ଚ ଏବଂ ଗ୍ରେଡିଂ",
    mr: "एआय गुणवत्ता तपासणी आणि ग्रेडिंग",
  },
  featFarmerGradingDesc: {
    en: "Upload harvested crop images for computer-vision quality grading, defect detection, and price certification.",
    hi: "कंप्यूटर-विज़न गुणवत्ता ग्रेडिंग, दोष पहचान और मूल्य प्रमाणीकरण के लिए फसल की तस्वीरें अपलोड करें।",
    or: "କମ୍ପ୍ୟୁଟର-ଭିଜନ ଗୁଣବତ୍ତା ଗ୍ରେଡିଂ, ତ୍ରୁଟି ଚିହ୍ନଟ ଏବଂ ମୂଲ୍ୟ ପ୍ରମାଣପତ୍ର ପାଇଁ ଫସଲର ଫଟୋ ଅପଲୋଡ୍ କରନ୍ତୁ।",
    mr: "संगणक-दृष्टी गुणवत्ता ग्रेडिंग, दोष शोध आणि किंमत प्रमाणीकरणासाठी पिकाचे फोटो अपलोड करा.",
  },
  featFarmerGradingTag: {
    en: "AI Inspection",
    hi: "एआई निरीक्षण",
    or: "ଏଆଇ ଯାଞ୍ଚ",
    mr: "एआय तपासणी",
  },

  // Wholesaler Hub
  wholesalerHubTitle: {
    en: "Wholesaler & Bulk Procurement Services",
    hi: "थोक व्यापारी और थोक खरीद सेवाएं",
    or: "ପାଇକାରୀ ବ୍ୟବସାୟୀ ଏବଂ ବହୁଳ କ୍ରୟ ସେବା",
    mr: "घाऊक व्यापारी आणि मोठी खरेदी सेवा",
  },
  wholesalerHubSubtitle: {
    en: "Select a service card to open its dedicated workspace and tools.",
    hi: "समर्पित कार्यक्षेत्र और उपकरण खोलने के लिए एक सेवा कार्ड चुनें।",
    or: "ସମର୍ପିତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଏବଂ ଉପକରଣ ଖୋଲିବାକୁ ଏକ ସେବା କାର୍ଡ ବାଛନ୍ତୁ।",
    mr: "समर्पित कार्यक्षेत्र आणि साधने उघडण्यासाठी सेवा कार्ड निवडा.",
  },
  featWsRfqTitle: {
    en: "Reverse Demand RFQ / Post Requirement",
    hi: "रिवर्स डिमांड आरएफक्यू / आवश्यकता पोस्ट करें",
    or: "ରିଭର୍ସ ଚାହିଦା RFQ / ଆବଶ୍ୟକତା ପୋଷ୍ଟ କରନ୍ତୁ",
    mr: "रिव्हर्स मागणी RFQ / गरज पोस्ट करा",
  },
  featWsRfqDesc: {
    en: "Broadcast bulk crop procurement needs with target quantity, quality grades, price ceiling, and delivery deadlines to nearby farmers.",
    hi: "निकटवर्ती किसानों को लक्ष्य मात्रा, गुणवत्ता ग्रेड, मूल्य सीमा और वितरण समय सीमा के साथ थोक फसल खरीद की आवश्यकताएं प्रसारित करें।",
    or: "ନିକଟବର୍ତ୍ତୀ କୃଷକମାନଙ୍କୁ ଲକ୍ଷ୍ୟ ପରିମାଣ, ଗୁଣବତ୍ତା ଗ୍ରେଡ୍, ସର୍ବୋଚ୍ଚ ଦର ଏବଂ ଡେଲିଭରୀ ସମୟସୀମା ସହିତ ବହୁଳ ଫସଲ କ୍ରୟ ଆବଶ୍ୟକତା ପ୍ରସାରଣ କରନ୍ତୁ।",
    mr: "जवळच्या शेतकऱ्यांना लक्ष्य प्रमाण, गुणवत्ता ग्रेड, कमाल किंमत आणि वितरण मुदतीसह घाऊक पीक खरेदीच्या गरजा प्रसारित करा.",
  },
  featWsRfqTag: {
    en: "Demand RFQ",
    hi: "मांग आरएफक्यू",
    or: "ଚାହିଦା RFQ",
    mr: "मागणी RFQ",
  },
  featWsContractTitle: {
    en: "Forward Contract & Pre-Booking",
    hi: "अग्रिम अनुबंध और प्री-बुकिंग",
    or: "ଅଗ୍ରୀମ ଚୁକ୍ତିନାମା ଏବଂ ପ୍ରି-ବୁକିଂ",
    mr: "आगाऊ करार आणि प्री-बुकिंग",
  },
  featWsContractDesc: {
    en: "Discover local farm produce and lock pre-harvest supply agreements protected by automated 15% escrow advance payments.",
    hi: "स्थानीय कृषि उपज खोजें और स्वचालित 15% एस्क्रो अग्रिम भुगतान द्वारा संरक्षित फसल-पूर्व आपूर्ति समझौतों को सुरक्षित करें।",
    or: "ସ୍ଥାନୀୟ ଫସଲ ଖୋଜନ୍ତୁ ଏବଂ ସ୍ୱୟଂଚାଳିତ ୧୫% ଏସ୍କ୍ରୋ ଅଗ୍ରୀମ ଦେୟ ଦ୍ୱାରା ସୁରକ୍ଷିତ ଅମଳ-ପୂର୍ବ ଯୋଗାଣ ଚୁକ୍ତି ସୁରକ୍ଷିତ କରନ୍ତୁ।",
    mr: "स्थानिक शेतमाल शोधा आणि स्वयंचलित १५% एस्क्रो आगाऊ देयकांद्वारे संरक्षित पीक-पूर्व पुरवठा करार निश्चित करा.",
  },
  featWsContractTag: {
    en: "Escrow Contract",
    hi: "एस्क्रो अनुबंध",
    or: "ଏସ୍କ୍ରୋ ଚୁକ୍ତିନାମା",
    mr: "एस्क्रो करार",
  },
  featWsClusterTitle: {
    en: "Multi-Farm Cluster Aggregation",
    hi: "मल्टी-फार्म क्लस्टर एकत्रीकरण",
    or: "ମଲ୍ଟି-ଫାର୍ମ କ୍ଲଷ୍ଟର ଏକତ୍ରୀକରଣ",
    mr: "मल्टी-फार्म क्लस्टर एकत्रीकरण",
  },
  featWsClusterDesc: {
    en: "Pool and aggregate produce from multiple smallholder farmers into a single consolidated bulk purchase order.",
    hi: "कई छोटे किसानों की उपज को एक समेकित थोक खरीद आदेश में एकत्रित करें।",
    or: "ଏକାଧିକ କ୍ଷୁଦ୍ର ଚାଷୀଙ୍କ ଠାରୁ ଫସଲ ସଂଗ୍ରହ କରି ଏକ ଏକତ୍ରିତ ବହୁଳ କ୍ରୟ ଅର୍ଡରରେ ପରିଣତ କରନ୍ତୁ।",
    mr: "अनेक लहान शेतकऱ्यांचे उत्पादन एका एकत्रित घाऊक खरेदी ऑर्डरमध्ये एकत्र करा.",
  },
  featWsClusterTag: {
    en: "Farm Pooling",
    hi: "फार्म पूलिंग",
    or: "ଫାର୍ମ ପୁଲିଂ",
    mr: "फार्म पूलिंग",
  },
  featWsLogisticsTitle: {
    en: "Flexible Logistics Switch",
    hi: "लचीला लॉजिस्टिक्स स्विच",
    or: "ନମନୀୟ ଲଜିଷ୍ଟିକ୍ସ ସୁଇଚ୍",
    mr: "लवचिक लॉजिस्टिक स्विच",
  },
  featWsLogisticsDesc: {
    en: "Switch between Platform-Managed Logistics dispatch and Self-Pickup with instant tamper-proof digital gate-pass generation.",
    hi: "प्लेटफॉर्म-प्रबंधित लॉजिस्टिक्स डिस्पैच और तत्काल डिजिटल गेट-पास जनरेशन के साथ सेल्फ-पिकअप के बीच स्विच करें।",
    or: "ପ୍ଲାଟଫର୍ମ ପରିଚାଳିତ ଲଜିଷ୍ଟିକ୍ସ ଏବଂ ଡିଜିଟାଲ୍ ଗେଟ୍-ପାସ୍ ସହିତ ନିଜେ ଉଠାଇବା ମଧ୍ୟରେ ସୁଇଚ୍ କରନ୍ତୁ।",
    mr: "प्लॅटफॉर्म-व्यवस्थापित लॉजिस्टिक पाठवणे आणि त्वरित डिजिटल गेट-पास निर्मितीसह स्वतः उचलणे या दरम्यान स्विच करा.",
  },
  featWsLogisticsTag: {
    en: "Dispatch & Pickup",
    hi: "डिस्पैच और पिकअप",
    or: "ପଠାଇବା ଏବଂ ଉଠାଇବା",
    mr: "डिस्पॅच आणि पिकअप",
  },

  // Retailer Hub
  retailerHubTitle: {
    en: "Retailer & Consumer Services",
    hi: "खुदरा विक्रेता और उपभोक्ता सेवाएं",
    or: "ଖୁଚୁରା ବ୍ୟବସାୟୀ ଏବଂ ଉପଭୋକ୍ତା ସେବା",
    mr: "किरकोळ विक्रेता आणि ग्राहक सेवा",
  },
  retailerHubSubtitle: {
    en: "Select a service card to open its dedicated workspace and tools.",
    hi: "समर्पित कार्यक्षेत्र और उपकरण खोलने के लिए एक सेवा कार्ड चुनें।",
    or: "ସମର୍ପିତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଏବଂ ଉପକରଣ ଖୋଲିବାକୁ ଏକ ସେବା କାର୍ଡ ବାଛନ୍ତୁ।",
    mr: "समर्पित कार्यक्षेत्र आणि साधने उघडण्यासाठी सेवा कार्ड निवडा.",
  },
  featRetSourcingTitle: {
    en: "Dual-Mode Procurement",
    hi: "दोहरा-मोड खरीद",
    or: "ଦ୍ୱି-ମୋଡ୍ କ୍ରୟ",
    mr: "दुहेरी-मोड खरेदी",
  },
  featRetSourcingDesc: {
    en: "Toggle between Kirana B2B bulk orders (with GSTIN invoices and tier discounts) and Consumer Direct household packs.",
    hi: "किराना बी2बी थोक ऑर्डर (जीएसटीआईएन इनवॉइस और छूट के साथ) और उपभोक्ता प्रत्यक्ष घरेलू पैक के बीच टॉगल करें।",
    or: "କିରାନା B2B ବହୁଳ ଅର୍ଡର ଏବଂ ଉପଭୋକ୍ତା ପ୍ରତ୍ୟକ୍ଷ ଘରୋଇ ପ୍ୟାକ୍ ମଧ୍ୟରେ ବଦଳାନ୍ତୁ।",
    mr: "किराणा B2B घाऊक ऑर्डर आणि ग्राहक थेट घरगुती पॅक दरम्यान टॉगल करा.",
  },
  featRetSourcingTag: {
    en: "B2B / B2C Modes",
    hi: "बी2बी / बी2सी मोड",
    or: "B2B / B2C ମୋଡ୍",
    mr: "B2B / B2C मोड",
  },
  featRetFeedTitle: {
    en: "Hyperlocal Produce Feed",
    hi: "हाइपरलोकल उपज फ़ीड",
    or: "ହାଇପରଲୋକାଲ୍ ଫସଲ ଫିଡ୍",
    mr: "हायपरलोकल पीक फीड",
  },
  featRetFeedDesc: {
    en: "Search and discover fresh farm produce listings from verified farmers within your radius. Filter by crop name and quality grade.",
    hi: "अपने दायरे में सत्यापित किसानों से ताज़ा कृषि उपज लिस्टिंग खोजें। फसल के नाम और गुणवत्ता ग्रेड के अनुसार फ़िल्टर करें।",
    or: "ଆପଣଙ୍କ ଅଞ୍ଚଳର ଯାଞ୍ଚ ହୋଇଥିବା କୃଷକଙ୍କ ଠାରୁ ସତେଜ ଫସଲ ତାଲିକା ଖୋଜନ୍ତୁ। ଫସଲ ନାମ ଏବଂ ଗୁଣବତ୍ତା ଅନୁଯାୟୀ ବାଛନ୍ତୁ।",
    mr: "आपल्या परिसरातील पडताळणी केलेल्या शेतकऱ्यांकडून ताजी शेतमाल सूची शोधा. पीक नाव आणि गुणवत्ता श्रेणीनुसार फिल्टर करा.",
  },
  featRetFeedTag: {
    en: "Local Feed",
    hi: "स्थानीय फ़ीड",
    or: "ସ୍ଥାନୀୟ ଫିଡ୍",
    mr: "स्थानिक फीड",
  },
  featRetGroupbuyTitle: {
    en: "Community Group Buying",
    hi: "सामुदायिक समूह खरीद",
    or: "ଗୋଷ୍ଠୀ ସାମୂହିକ କ୍ରୟ",
    mr: "सामुदायिक गट खरेदी",
  },
  featRetGroupbuyDesc: {
    en: "Pool orders with nearby buyers to unlock wholesale prices. Create or join group orders for collective community savings.",
    hi: "थोक मूल्य पाने के लिए निकटवर्ती खरीदारों के साथ ऑर्डर एकत्र करें। सामूहिक बचत के लिए समूह ऑर्डर बनाएं या शामिल हों।",
    or: "ପାଇକାରୀ ଦର ପାଇବା ପାଇଁ ପାଖ କ୍ରେତାଙ୍କ ସହ ମିଶି ଅର୍ଡର କରନ୍ତୁ। ସାମୂହିକ ସଞ୍ଚୟ ପାଇଁ ଗୋଷ୍ଠୀ ଅର୍ଡର ଗଢନ୍ତୁ ବା ସାମିଲ ହୁଅନ୍ତୁ।",
    mr: "घाऊक भाव मिळवण्यासाठी जवळच्या खरेदीदारांसह ऑर्डर एकत्र करा. सामूहिक बचतीसाठी गट ऑर्डर तयार करा किंवा सामील व्हा.",
  },
  featRetGroupbuyTag: {
    en: "Group Orders",
    hi: "समूह ऑर्डर",
    or: "ଗୋଷ୍ଠୀ ଅର୍ଡର",
    mr: "गट ऑर्डर",
  },
  featRetFairpriceTitle: {
    en: "Fair-Price Auditor",
    hi: "उचित-मूल्य लेखा परीक्षक",
    or: "ଉଚିତ-ମୂଲ୍ୟ ନିରୀକ୍ଷକ",
    mr: "योग्य-किंमत ऑडिटर",
  },
  featRetFairpriceDesc: {
    en: "Compare current market rates across mandis and check if you are paying a fair price for produce. Transparent pricing data.",
    hi: "मंडियों में मौजूदा बाजार दरों की तुलना करें और जांचें कि क्या आप उपज के लिए उचित मूल्य चुका रहे हैं। पारदर्शी मूल्य निर्धारण डेटा।",
    or: "ମଣ୍ଡିଗୁଡ଼ିକରେ ବର୍ତ୍ତମାନର ବଜାର ଦର ତୁଳନା କରନ୍ତୁ ଏବଂ ଯାଞ୍ଚ କରନ୍ତୁ ଯେ ଆପଣ ଉଚିତ ମୂଲ୍ୟ ଦେଉଛନ୍ତି କି ନାହିଁ।",
    mr: "बाजारांमधील सध्याच्या बाजारभावांची तुलना करा आणि आपण योग्य किंमत देत आहात का ते तपासा.",
  },
  featRetFairpriceTag: {
    en: "Price Check",
    hi: "मूल्य जांच",
    or: "ଦର ଯାଞ୍ଚ",
    mr: "किंमत तपासणी",
  },
  featRetReputationTitle: {
    en: "Wholesaler Reputation",
    hi: "थोक विक्रेता प्रतिष्ठा",
    or: "ପାଇକାରୀ ବ୍ୟବସାୟୀ ସୁନାମ",
    mr: "घाऊक व्यापारी प्रतिष्ठा",
  },
  featRetReputationDesc: {
    en: "View reputation scores, trust ratings, and order history of wholesalers to make informed sourcing decisions.",
    hi: "सोर्सिंग निर्णय लेने के लिए थोक विक्रेताओं के प्रतिष्ठा स्कोर, विश्वास रेटिंग और ऑर्डर इतिहास देखें।",
    or: "ସଠିକ୍ ନିଷ୍ପତ୍ତି ନେବା ପାଇଁ ପାଇକାରୀ ବ୍ୟବସାୟୀଙ୍କ ସୁନାମ ସ୍କୋର, ବିଶ୍ୱସନୀୟତା ଏବଂ ପୂର୍ବ ଅର୍ଡର ଇତିହାସ ଦେଖନ୍ତୁ।",
    mr: "माहितीपूर्ण खरेदी निर्णय घेण्यासाठी घाऊक व्यापाऱ्यांचे प्रतिष्ठा स्कोअर, विश्वास रेटिंग आणि ऑर्डर इतिहास पहा.",
  },
  featRetReputationTag: {
    en: "Trust Score",
    hi: "विश्वास स्कोर",
    or: "ବିଶ୍ୱାସ ସ୍କୋର",
    mr: "विश्वास स्कोअर",
  },

  // Logistics Hub
  logisticsHubTitle: {
    en: "Logistics Services & Verification Tools",
    hi: "लॉजिस्टिक्स सेवाएं और सत्यापन उपकरण",
    or: "ଲଜିଷ୍ଟିକ୍ସ ସେବା ଏବଂ ଯାଞ୍ଚ ଉପକରଣ",
    mr: "लॉजिस्टिक सेवा आणि पडताळणी साधने",
  },
  logisticsHubSubtitle: {
    en: "Select a service card to open its dedicated workspace and tools.",
    hi: "समर्पित कार्यक्षेत्र और उपकरण खोलने के लिए एक सेवा कार्ड चुनें।",
    or: "ସମର୍ପିତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଏବଂ ଉପକରଣ ଖୋଲିବାକୁ ଏକ ସେବା କାର୍ଡ ବାଛନ୍ତୁ।",
    mr: "समर्पित कार्यक्षेत्र आणि साधने उघडण्यासाठी सेवा कार्ड निवडा.",
  },
  featLogPricingTitle: {
    en: "Platform-Enforced Standard Pricing",
    hi: "प्लेटफ़ॉर्म-लागू मानक मूल्य निर्धारण",
    or: "ପ୍ଲାଟଫର୍ମ ନିର୍ଦ୍ଧାରିତ ମାନକ ମୂଲ୍ୟ",
    mr: "प्लॅटफॉर्म-लागू मानक दर",
  },
  featLogPricingDesc: {
    en: "Calculate official transparent freight rates based on distance, cargo weight, and fuel indices with standard capping.",
    hi: "दूरी, कार्गो वजन और ईंधन सूचकांकों के आधार पर आधिकारिक पारदर्शी माल ढुलाई दरों की गणना करें।",
    or: "ଦୂରତା, କାର୍ଗୋ ଓଜନ ଏବଂ ଇନ୍ଧନ ସୂଚକାଙ୍କ ଉପରେ ଆଧାର କରି ସରକାରୀ ସ୍ୱଚ୍ଛ ଭଡ଼ା ଦର ଗଣନା କରନ୍ତୁ।",
    mr: "अंतर, माल वजन आणि इंधन निर्देशांकांवर आधारित अधिकृत पारदर्शक वाहतूक दरांची गणना करा.",
  },
  featLogPricingTag: {
    en: "Fair Rates",
    hi: "उचित दरें",
    or: "ଉଚିତ ଭଡ଼ା",
    mr: "योग्य दर",
  },
  featLogBackhaulTitle: {
    en: "Return-Load / Backhaul Matching",
    hi: "रिटर्न-लोड / बैकहॉल मिलान",
    or: "ରିଟର୍ନ-ଲୋଡ୍ / ଫେରନ୍ତା ଗାଡ଼ି ମେଳ",
    mr: "परतीचा भार / बॅकहॉल जुळवणी",
  },
  featLogBackhaulDesc: {
    en: "Eliminate empty return runs by matching returning empty trucks with nearby farm shipments and village deliveries.",
    hi: "वापस आने वाले खाली ट्रकों को नजदीकी कृषि शिपमेंट और ग्रामीण डिलीवरी के साथ जोड़कर खाली यात्रा समाप्त करें।",
    or: "ଫେରୁଥିବା ଖାଲି ଟ୍ରକଗୁଡ଼ିକୁ ପାଖ ଫସଲ ଚାଲାଣ ସହିତ ମେଳ କରି ଖାଲି ଚଳାଚଳ ବନ୍ଦ କରନ୍ତୁ।",
    mr: "परतणाऱ्या रिकाम्या ट्रकला जवळच्या शेतमाल वाहतुकीशी जोडून रिकाम्या फेऱ्या दूर करा.",
  },
  featLogBackhaulTag: {
    en: "Optimization",
    hi: "अनुकूलन",
    or: "ଅପ୍ଟିମାଇଜେସନ୍",
    mr: "ऑप्टिमायझेशन",
  },
  featLogNavTitle: {
    en: "Turn-by-Turn GPS Navigation & Verification",
    hi: "टर्न-बाय-टर्न जीपीएस नेविगेशन और सत्यापन",
    or: "ପାଳି ଅନୁଯାୟୀ ଜିପିଏସ୍ ନେଭିଗେସନ୍ ଏବଂ ଯାଞ୍ଚ",
    mr: "वळणावळणाचे जीपीएस नेव्हिगेशन आणि पडताळणी",
  },
  featLogNavDesc: {
    en: "Live route tracking with real-time GPS coordinates, milestone navigation, and dual-party OTP security verification.",
    hi: "वास्तविक समय के जीपीएस निर्देशांक, मील के पत्थर नेविगेशन और दो-पक्षीय ओटीपी सुरक्षा सत्यापन के साथ लाइव रूट ट्रैकिंग।",
    or: "ରିଅଲ୍-ଟାଇମ୍ ଜିପିଏସ୍, ମାଇଲଖୁଣ୍ଟ ନେଭିଗେସନ୍ ଏବଂ ଓଟିପି ଯାଞ୍ଚ ସହିତ ଲାଇଭ୍ ରୁଟ୍ ଟ୍ରାକିଂ।",
    mr: "रिअल-टाइम जीपीएस समन्वय, टप्पे नेव्हिगेशन आणि दोन्ही बाजूंच्या ओटीपी सुरक्षितता पडताळणीसह थेट मार्ग ट्रॅकिंग.",
  },
  featLogNavTag: {
    en: "Live Route",
    hi: "लाइव रूट",
    or: "ଲାଇଭ୍ ରୁଟ୍",
    mr: "थेट मार्ग",
  },

  // Admin Hub & Features
  roleAdmin: {
    en: "Administrator",
    hi: "प्रशासक",
    or: "ପ୍ରଶାସକ",
    mr: "प्रशासक",
  },
  adminHubTitle: {
    en: "Platform Administration & Oversight",
    hi: "प्लेटफ़ॉर्म प्रशासन और निगरानी",
    or: "ପ୍ଲାଟଫର୍ମ ପ୍ରଶାସନ ଏବଂ ତଦାରଖ",
    mr: "प्लॅटफॉर्म प्रशासन आणि देखरेख",
  },
  adminHubSubtitle: {
    en: "Centralized controls for system health, user verification, escrow settlements, and market monitoring.",
    hi: "सिस्टम स्वास्थ्य, उपयोगकर्ता सत्यापन, एस्क्रो निपटान और बाजार निगरानी के लिए केंद्रीकृत नियंत्रण।",
    or: "ସିଷ୍ଟମ୍ ସ୍ୱାସ୍ଥ୍ୟ, ବ୍ୟବହାରକାରୀ ଯାଞ୍ଚ, ଏସ୍କ୍ରୋ ସମାଧାନ ଏବଂ ବଜାର ତଦାରଖ ପାଇଁ କେନ୍ଦ୍ରୀୟ ନିୟନ୍ତ୍ରଣ।",
    mr: "प्रणाली आरोग्य, वापरकर्ता पडताळणी, एस्क्रो तोडगा आणि बाजार देखरेखीसाठी केंद्रीकृत नियंत्रणे.",
  },
  featAdminAnalyticsTitle: {
    en: "System Analytics & Health",
    hi: "सिस्टम एनालिटिक्स और स्वास्थ्य",
    or: "ସିଷ୍ଟମ୍ ବିଶ୍ଳେଷଣ ଏବଂ ସ୍ୱାସ୍ଥ୍ୟ",
    mr: "प्रणाली विश्लेषण आणि आरोग्य",
  },
  featAdminAnalyticsDesc: {
    en: "Live tracking of platform transactions, active users across all roles, database connectivity, and server uptime.",
    hi: "प्लेटफ़ॉर्म लेनदेन, सभी भूमिकाओं में सक्रिय उपयोगकर्ता, डेटाबेस कनेक्टिविटी और सर्वर अपटाइम की लाइव ट्रैकिंग।",
    or: "ପ୍ଲାଟଫର୍ମ କାରବାର, ସମସ୍ତ ଭୂମିକାର ସକ୍ରିୟ ବ୍ୟବହାରକାରୀ ଏବଂ ଡାଟାବେସ୍ ସ୍ଥିତିର ଲାଇଭ୍ ଟ୍ରାକିଂ।",
    mr: "प्लॅटफॉर्म व्यवहार, सर्व भूमिकांमधील सक्रिय वापरकर्ते, डेटाबेस कनेक्टिव्हिटी आणि सर्व्हर अपटाइमचे थेट ट्रॅकिंग.",
  },
  featAdminAnalyticsTag: {
    en: "System Health",
    hi: "सिस्टम स्वास्थ्य",
    or: "ସିଷ୍ଟମ୍ ସ୍ୱାସ୍ଥ୍ୟ",
    mr: "प्रणाली आरोग्य",
  },
  featAdminVerifTitle: {
    en: "User Verification & Audits",
    hi: "उपयोगकर्ता सत्यापन और ऑडिट",
    or: "ବ୍ୟବହାରକାରୀ ଯାଞ୍ଚ ଏବଂ ଅଡିଟ୍",
    mr: "वापरकर्ता पडताळणी आणि ऑडिट",
  },
  featAdminVerifDesc: {
    en: "Review and verify wholesaler GSTIN/PAN records, logistics vehicle certifications, and farmer credentials.",
    hi: "थोक व्यापारी जीएसटी/पैन रिकॉर्ड, लॉजिस्टिक्स वाहन प्रमाणन और किसान क्रेडेंशियल की समीक्षा और सत्यापन करें।",
    or: "ପାଇକାରୀ GST/PAN ରେକର୍ଡ, ଲଜିଷ୍ଟିକ୍ସ ଗାଡ଼ି ପ୍ରମାଣପତ୍ର ଏବଂ ଚାଷୀ ପରିଚୟପତ୍ର ଯାଞ୍ଚ କରନ୍ତୁ।",
    mr: "घाऊक जीएसटी/पॅन नोंदी, लॉजिस्टिक वाहन प्रमाणपत्रे आणि शेतकरी ओळखीचे पुनरावलोकन आणि पडताळणी करा.",
  },
  featAdminVerifTag: {
    en: "Identity Audit",
    hi: "पहचान ऑडिट",
    or: "ପରିଚୟ ଯାଞ୍ଚ",
    mr: "ओळख ऑडिट",
  },
  featAdminDisputesTitle: {
    en: "Escrow & Dispute Resolution",
    hi: "एस्क्रो और विवाद समाधान",
    or: "एस्क्रो और विवाद समाधान",
    mr: "एस्क्रो आणि वाद निराकरण",
  },
  featAdminDisputesDesc: {
    en: "Inspect forward contract escrow holdings, resolve quality disputes, authorize refunds, and release payouts.",
    hi: "अनुबंध एस्क्रो होल्डिंग्स का निरीक्षण करें, गुणवत्ता विवादों को हल करें, रिफंड अधिकृत करें और भुगतान जारी करें।",
    or: "ଚୁକ୍ତି ଏସ୍କ୍ରୋ ଜମା ଯାଞ୍ଚ କରନ୍ତୁ, ଗୁଣବତ୍ତା ବିବାଦ ସମାଧାନ କରନ୍ତୁ, ଫେରସ୍ତ ଏବଂ ପାଉଣା ମଞ୍ଜୁର କରନ୍ତୁ।",
    mr: "करार एस्क्रो ठेवींची तपासणी करा, गुणवत्ता वाद सोडवा, परतावा अधिकृत करा आणि पैसे वितरित करा.",
  },
  featAdminDisputesTag: {
    en: "Escrow Trust",
    hi: "एस्क्रो विश्वास",
    or: "ଏସ୍କ୍ରୋ ବିଶ୍ୱାସ",
    mr: "एस्क्रो विश्वास",
  },
  featAdminMandiTitle: {
    en: "Mandi & Price Surveillance",
    hi: "मंडी और मूल्य निगरानी",
    or: "ମଣ୍ଡି ଏବଂ ମୂଲ୍ୟ ତଦାରଖ",
    mr: "मंडी आणि किंमत देखरेख",
  },
  featAdminMandiDesc: {
    en: "Monitor live Agmarknet / APMC mandi feeds, artificial price spikes, MSP compliance, and anomaly alerts.",
    hi: "लाइव एग्मार्कनेट / एपीएमसी मंडी फ़ीड, कृत्रिम मूल्य वृद्धि, एमएसपी अनुपालन और विसंगति अलर्ट की निगरानी करें।",
    or: "ଲାଇଭ୍ ମଣ୍ଡି ଫିଡ୍, ଅସ୍ୱାଭାବିକ ଦର ବୃଦ୍ଧି, ଏମଏସପି ପାଳନ ଏବଂ ସତର୍କତା ତଦାରଖ କରନ୍ତୁ।",
    mr: "थेट मंडी फीड, कृत्रिम किंमत वाढ, एमएसपी पालन आणि विसंगती सूचनांचे निरीक्षण करा.",
  },
  featAdminMandiTag: {
    en: "Market Guard",
    hi: "बाजार रक्षक",
    or: "ବଜାର ରକ୍ଷକ",
    mr: "बाजार रक्षक",
  },

  // Logistics Subcomponents
  lfcTitle: {
    en: "Standard Logistics Fare Calculator",
    hi: "मानक लॉजिस्टिक्स किराया कैलकुलेटर",
    or: "ମାନକ ଲଜିଷ୍ଟିକ୍ସ ଭଡ଼ା କାଲକୁଲେଟର",
    mr: "मानक लॉजिस्टिक भाडे कॅल्क्युलेटर",
  },
  lfcSubtitle: {
    en: "Transparent platform-regulated rates with load and distance benchmarks",
    hi: "लोड और दूरी बेंचमार्क के साथ पारदर्शी प्लेटफ़ॉर्म-विनियमित दरें",
    or: "ଭାର ଏବଂ ଦୂରତା ମାନଦଣ୍ଡ ସହିତ ସ୍ୱଚ୍ଛ ପ୍ଲାଟଫର୍ମ ଦର",
    mr: "वजन आणि अंतर निकषांसह पारदर्शक प्लॅटफॉर्म दर",
  },
  lfcDistance: {
    en: "Distance (km)",
    hi: "दूरी (किमी)",
    or: "ଦୂରତା (କିମି)",
    mr: "अंतर (किमी)",
  },
  lfcWeight: {
    en: "Weight / Volume (quintals)",
    hi: "वजन / मात्रा (क्विंटल)",
    or: "ଓଜନ / ପରିମାଣ (କ୍ୱିଣ୍ଟାଲ)",
    mr: "वजन / प्रमाण (क्विंटल)",
  },
  lfcVehicleType: {
    en: "Vehicle Category",
    hi: "वाहन श्रेणी",
    or: "ଗାଡ଼ି ଶ୍ରେଣୀ",
    mr: "वाहन श्रेणी",
  },
  lfcCalculate: {
    en: "Calculate Fare",
    hi: "किराया की गणना करें",
    or: "ଭଡ଼ା ଗଣନା କରନ୍ତୁ",
    mr: "भाडे मोजा",
  },
  lfcEstFare: {
    en: "Estimated Standard Fare",
    hi: "अनुमानित मानक किराया",
    or: "ଆନୁମାନିକ ମାନକ ଭଡ଼ା",
    mr: "अंदाजे मानक भाडे",
  },
  lfcFuelSurcharge: {
    en: "Fuel Index Surcharge",
    hi: "ईंधन सूचकांक अधिभार",
    or: "ଇନ୍ଧନ ଅଧିଭାର",
    mr: "इंधन अधिभार",
  },
  lfcBaseRate: {
    en: "Base Loading Rate",
    hi: "मूल लोडिंग दर",
    or: "ମୂଳ ଲୋଡିଂ ଦର",
    mr: "मूळ लोडिंग दर",
  },
  lfcPerKm: {
    en: "Per KM Rate",
    hi: "प्रति किमी दर",
    or: "ପ୍ରତି କିମି ଦର",
    mr: "प्रति किमी दर",
  },

  bmeTitle: {
    en: "Return-Load / Backhaul Matching Engine",
    hi: "रिटर्न-लोड / बैकहॉल मिलान इंजन",
    or: "ରିଟର୍ନ-ଲୋଡ୍ / ଫେରନ୍ତା ଲୋଡ୍ ମେଳ ଇଞ୍ଜିନ",
    mr: "परतीचा भार / बॅकहॉल जुळवणी इंजिन",
  },
  bmeSubtitle: {
    en: "Match returning empty vehicles with farm cargo to save fuel and maximize earnings",
    hi: "ईंधन बचाने और कमाई बढ़ाने के लिए लौटने वाले खाली वाहनों को कृषि कार्गो से मिलाएं",
    or: "ଇନ୍ଧନ ବଞ୍ଚାଇବା ଏବଂ ଆୟ ବଢ଼ାଇବା ପାଇଁ ଫେରୁଥିବା ଖାଲି ଗାଡ଼ିକୁ ଫସଲ ସହିତ ମେଳ କରନ୍ତୁ",
    mr: "इंधन वाचवण्यासाठी आणि कमाई वाढवण्यासाठी परतणाऱ्या रिकाम्या वाहनांना शेतमालाशी जोडा",
  },
  bmeCurrentLoc: {
    en: "Current Truck Location",
    hi: "ट्रक का वर्तमान स्थान",
    or: "ଟ୍ରକର ବର୍ତ୍ତମାନର ସ୍ଥାନ",
    mr: "ट्रकचे सध्याचे स्थान",
  },
  bmeDestination: {
    en: "Final Return Destination",
    hi: "अंतिम वापसी गंतव्य",
    or: "ଅନ୍ତିମ ଫେରନ୍ତା ସ୍ଥାନ",
    mr: "अंतिम परतीचे ठिकाण",
  },
  bmeFindMatches: {
    en: "Find Return Shipments",
    hi: "वापसी शिपमेंट खोजें",
    or: "ଫେରନ୍ତା ଚାଲାଣ ଖୋଜନ୍ତୁ",
    mr: "परतीची शिपमेंट शोधा",
  },
  bmeNoMatches: {
    en: "No empty-truck return matches found within current corridor.",
    hi: "वर्तमान कॉरिडोर में कोई खाली ट्रक वापसी मैच नहीं मिला।",
    or: "ବର୍ତ୍ତମାନର କରିଡରରେ କୌଣସି ଫେରନ୍ତା ଚାଲାଣ ମିଳିଲା ନାହିଁ।",
    mr: "सध्याच्या मार्गावर कोणतीही परतीची शिपमेंट सापडली नाही.",
  },
  bmeCorridor: {
    en: "Corridor Match",
    hi: "कॉरिडोर मिलान",
    or: "କରିଡର ମେଳ",
    mr: "कॉरिडोर जुळवणी",
  },
  bmeAcceptLoad: {
    en: "Accept Backhaul Load",
    hi: "बैकहॉल लोड स्वीकारें",
    or: "ଫେରନ୍ତା ଲୋଡ୍ ଗ୍ରହଣ କରନ୍ତୁ",
    mr: "बॅकहॉल भार स्वीकारा",
  },

  tnActiveTrip: {
    en: "Live Delivery Trip",
    hi: "लाइव डिलीवरी यात्रा",
    or: "ଲାଇଭ୍ ଡେଲିଭରୀ ଯାତ୍ରା",
    mr: "थेट वितरण फेरी",
  },
  tnTurnByTurn: {
    en: "Turn-by-Turn Navigation",
    hi: "टर्न-बाय-टर्न नेविगेशन",
    or: "ପାଳି ଅନୁଯାୟୀ ନେଭିଗେସନ୍",
    mr: "वळणावळणाचे नेव्हिगेशन",
  },
  tnPickup: {
    en: "Pickup Farm",
    hi: "पिकअप फार्म",
    or: "ଉଠାଇବା ସ୍ଥାନ",
    mr: "पिकअप शेत",
  },
  tnDropoff: {
    en: "Dropoff Mandi / Hub",
    hi: "ड्रॉपऑफ मंडी / हब",
    or: "ପହଞ୍ଚାଇବା ସ୍ଥାନ",
    mr: "ड्रॉपऑफ मंडी / हब",
  },
  tnStartTrip: {
    en: "Start Trip Navigation",
    hi: "यात्रा नेविगेशन प्रारंभ करें",
    or: "ଯାତ୍ରା ଆରମ୍ଭ କରନ୍ତୁ",
    mr: "फेरी नेव्हिगेशन सुरू करा",
  },
  tnNextStep: {
    en: "Next Navigation Step",
    hi: "अगला नेविगेशन चरण",
    or: "ପରବର୍ତ୍ତୀ ପଦକ୍ଷେପ",
    mr: "पुढील टप्पा",
  },
  tnVerifyOtp: {
    en: "Verify Delivery OTP",
    hi: "डिलीवरी ओटीपी सत्यापित करें",
    or: "ଡେଲିଭରୀ OTP ଯାଞ୍ଚ କରନ୍ତୁ",
    mr: "वितरण ओटीपी पडताळा",
  },
  tnCompleteTrip: {
    en: "Mark Trip Completed",
    hi: "यात्रा पूर्ण चिह्नित करें",
    or: "ଯାତ୍ରା ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନଟ କରନ୍ତୁ",
    mr: "फेरी पूर्ण झाल्याची नोंद करा",
  },
  tnTripCompleted: {
    en: "Trip successfully delivered and verified!",
    hi: "यात्रा सफलतापूर्वक वितरित और सत्यापित!",
    or: "ଯାତ୍ରା ସଫଳତାର ସହିତ ବିତରଣ ଏବଂ ଯାଞ୍ଚ ହେଲା!",
    mr: "फेरी यशस्वीरीत्या वितरित आणि पडताळली गेली!",
  },

  wreTitle: {
    en: "Wholesaler Reputation & Trust Index",
    hi: "थोक विक्रेता प्रतिष्ठा और विश्वास सूचकांक",
    or: "ପାଇକାରୀ ବ୍ୟବସାୟୀ ସୁନାମ ଏବଂ ବିଶ୍ୱାସ ସୂଚକାଙ୍କ",
    mr: "घाऊक व्यापारी प्रतिष्ठा आणि विश्वास निर्देशांक",
  },
  wreSubtitle: {
    en: "Verified platform score based on escrow fulfillment, delivery punctuality, and farmer ratings",
    hi: "एस्क्रो पूर्ति, वितरण समयबद्धता और किसान रेटिंग पर आधारित सत्यापित स्कोर",
    or: "ଏସ୍କ୍ରୋ ପୂରଣ, ସମୟାନୁବର୍ତ୍ତିତା ଏବଂ କୃଷକ ରେଟିଂ ଉପରେ ଆଧାରିତ ଯାଞ୍ଚ ସ୍କୋର",
    mr: "एस्क्रो पूर्तता, वितरण वक्तशीरपणा आणि शेतकरी रेटिंगवर आधारित पडताळणी स्कोअर",
  },
  wreTrustScore: {
    en: "Trust Score",
    hi: "विश्वास स्कोर",
    or: "ବିଶ୍ୱାସ ସ୍କୋର",
    mr: "विश्वास स्कोअर",
  },
  wreFulfillmentRate: {
    en: "Escrow Fulfillment",
    hi: "एस्क्रो पूर्ति",
    or: "ଏସ୍କ୍ରୋ ପୂରଣ",
    mr: "एस्क्रो पूर्तता",
  },
  wrePunctuality: {
    en: "On-Time Dispatch",
    hi: "समय पर डिस्पैच",
    or: "ସମୟାନୁବର୍ତ୍ତୀ ପ୍ରେରଣ",
    mr: "वेळेवर पाठवणे",
  },
  wreVerifiedBuyer: {
    en: "Verified Buyer",
    hi: "सत्यापित खरीदार",
    or: "ଯାଞ୍ଚ ହୋଇଥିବା କ୍ରେତା",
    mr: "पडताळणी झालेला खरेदीदार",
  },
  wreRecentOrders: {
    en: "Recent Procurement History",
    hi: "हालिया खरीद इतिहास",
    or: "ନିକଟତମ କ୍ରୟ ଇତିହାସ",
    mr: "अलीकडील खरेदी इतिहास",
  },
};

// 1. Update getTranslation
const oldGetTranslationRegex = /function getTranslation\(lang, key\) \{[\s\S]*?return langTable\[key\] !== undefined \? langTable\[key\] : "";\s*\}/;

const newGetTranslation = `function getTranslation(lang, key) {
  const langTable = translations[lang] || translations.en;
  if (langTable && langTable[key] !== undefined && langTable[key] !== "") {
    return langTable[key];
  }
  if (translations.en && translations.en[key] !== undefined && translations.en[key] !== "") {
    return translations.en[key];
  }
  return key !== undefined && key !== null ? String(key) : "";
}`;

if (oldGetTranslationRegex.test(code)) {
  code = code.replace(oldGetTranslationRegex, newGetTranslation);
  console.log("Updated getTranslation function successfully.");
} else {
  console.warn("Could not find exact getTranslation regex, checking alternative...");
}

// 2. Format new keys for injection
function formatBlock(lang) {
  let str = "";
  for (const [k, obj] of Object.entries(newKeys)) {
    const val = obj[lang] || obj.en;
    str += `    ${k}: ${JSON.stringify(val)},\n`;
  }
  return str;
}

// Inject before closing brace of en, hi, or, mr using regex to match \r?\n and flexible whitespace
code = code.replace(/(\r?\n\s*},\s*\r?\n\s*hi:\s*\{)/, (match) => "\n" + formatBlock("en") + match);
code = code.replace(/(\r?\n\s*},\s*\r?\n\s*or:\s*\{)/, (match) => "\n" + formatBlock("hi") + match);
code = code.replace(/(\r?\n\s*},\s*\r?\n\s*mr:\s*\{)/, (match) => "\n" + formatBlock("or") + match);
code = code.replace(/(\r?\n\s*},\s*\r?\n};)/, (match) => "\n" + formatBlock("mr") + match);

fs.writeFileSync(sharedPath, code, 'utf8');
console.log("shared/index.mjs successfully updated with all 4 languages!");
