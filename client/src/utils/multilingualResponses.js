/**
 * Multilingual Response Generator for KisanRahat.
 *
 * Provides short, natural responses in the user's detected language:
 * English ("en"), Hindi ("hi"), Hinglish ("hinglish"), Odia ("or"),
 * Bengali ("bn"), Marathi ("mr"), Tamil ("ta"), Telugu ("te"),
 * Gujarati ("gu"), Punjabi ("pa"), Kannada ("kn"), and Malayalam ("ml").
 *
 * Explicitly avoids repetitive chatbot prompts like "What do you want to do?".
 */

const SECTION_LABELS = {
  en: { logistics: "Logistics", marketplace: "Marketplace", crops: "My Crops", orders: "Orders", profile: "Profile", wallet: "Wallet", weather: "Weather & Forecast", quality_inspection: "AI Quality Grading", requirements: "Requirements", contracts: "Contracts", dashboard: "Dashboard" },
  hi: { logistics: "लॉजिस्टिक्स", marketplace: "मार्केटप्लेस", crops: "फसल सूची", orders: "ऑर्डर", profile: "प्रोफाइल", wallet: "वॉलेट", weather: "मौसम और पूर्वानुमान", quality_inspection: "क्वालिटी जांच", requirements: "जरूरतें", contracts: "अनुबंध", dashboard: "डैशबोर्ड" },
  hinglish: { logistics: "Logistics", marketplace: "Marketplace", crops: "Crops", orders: "Orders", profile: "Profile", wallet: "Wallet", weather: "Weather Forecast", quality_inspection: "Quality Check", requirements: "Requirements", contracts: "Contracts", dashboard: "Dashboard" },
  or: { logistics: "ଲଜିଷ୍ଟିକ୍ସ", marketplace: "ମାର୍କେଟପ୍ଲେସ", crops: "ମୋର ଫସଲ", orders: "ଅର୍ଡର", profile: "ପ୍ରୋଫାଇଲ", wallet: "ୱାଲେଟ", weather: "ପାଣିପାଗ", quality_inspection: "ଗୁଣବତ୍ତା ଯାଞ୍ଚ", requirements: "ଆବଶ୍ୟକତା", contracts: "ଚୁକ୍ତି", dashboard: "ଡ୍ୟାସବୋର୍ଡ" },
  bn: { logistics: "লজিস্টিক্স", marketplace: "মার্কেটপ্লেস", crops: "আমার ফসল", orders: "অর্ডার", profile: "প্রোফাইল", wallet: "ওয়ালেট", weather: "আবহাওয়া", quality_inspection: "গুণমান পরীক্ষা", requirements: "চাহিদা", contracts: "চুক্তি", dashboard: "ড্যাশবোর্ড" },
  mr: { logistics: "लॉजिस्टिक्स", marketplace: "बाजार", crops: "माझी पिके", orders: "ऑर्डर", profile: "प्रोफाइल", wallet: "वॉलेट", weather: "हवामान", quality_inspection: "गुणवत्ता तपासणी", requirements: "गरजा", contracts: "करार", dashboard: "डॅशबोर्ड" },
  ta: { logistics: "லாஜிஸ்டிக்ஸ்", marketplace: "சந்தை", crops: "என் பயிர்கள்", orders: "ஆர்டர்கள்", profile: "சுயவிவரம்", wallet: "வாலட்", weather: "வானிலை", quality_inspection: "தர சோதனை", requirements: "தேவைகள்", contracts: "ஒப்பந்தங்கள்", dashboard: "டாஷ்போர்டு" },
  te: { logistics: "లాజిస్టిక్స్", marketplace: "మార్కెట్", crops: "నా పంటలు", orders: "ఆర్డర్లు", profile: "ప్రొఫైల్", wallet: "వాలెట్", weather: "వాతావరణం", quality_inspection: "నాణ్యత తనిఖీ", requirements: "అవసరాలు", contracts: "ఒప్పందాలు", dashboard: "డాష్‌బోర్డ్" },
  gu: { logistics: "લોજિસ્ટિક્સ", marketplace: "માર્કેટપ્લેસ", crops: "મારા પાક", orders: "ઓર્ડર", profile: "પ્રોફાઇલ", wallet: "વોલેટ", weather: "હવામાન", quality_inspection: "ગુણવત્તા તપાસ", requirements: "જરૂરિયાતો", contracts: "કરારો", dashboard: "ડેશબોર્ડ" },
  pa: { logistics: "ਲੌਜਿਸਟਿਕਸ", marketplace: "ਮਾਰਕੀਟਪਲੇਸ", crops: "ਮੇਰੀਆਂ ਫ਼ਸਲਾਂ", orders: "ਆਰਡਰ", profile: "ਪ੍ਰੋਫਾਈਲ", wallet: "ਵਾਲਿਟ", weather: "ਮੌਸਮ", quality_inspection: "ਗੁਣਵੱਤਾ ਜਾਂਚ", requirements: "ਲੋੜਾਂ", contracts: "ਇਕਰਾਰਨਾਮੇ", dashboard: "ਡੈਸ਼ਬੋਰਡ" },
  kn: { logistics: "ಲಾಜಿಸ್ಟಿಕ್ಸ್", marketplace: "ಮಾರುಕಟ್ಟೆ", crops: "ನನ್ನ ಬೆಳೆಗಳು", orders: "ಆರ್ಡರ್‌ಗಳು", profile: "ಪ್ರೊಫೈಲ್", wallet: "ವಾಲೆಟ್", weather: "ಹವಾಮಾನ", quality_inspection: "ಗುಣಮಟ್ಟ ಪರೀಕ್ಷೆ", requirements: "ಅಗತ್ಯಗಳು", contracts: "ಒಪ್ಪಂದಗಳು", dashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್" },
  ml: { logistics: "ലോജിസ്റ്റിക്സ്", marketplace: "മാർക്കറ്റ്", crops: "എന്റെ വിളകൾ", orders: "ഓർഡറുകൾ", profile: "പ്രൊഫൈൽ", wallet: "വാലറ്റ്", weather: "കാലാവസ്ഥ", quality_inspection: "ഗുണനിലവാര പരിശോധന", requirements: "ആവശ്യങ്ങൾ", contracts: "കരാറുകൾ", dashboard: "ഡാഷ്‌ബോർഡ്" },
};

/**
 * Format navigation response in user's detected language.
 */
export function formatNavigationResponse(targetSection, lang = "en") {
  const code = SECTION_LABELS[lang] ? lang : (lang === "hinglish" ? "hinglish" : "en");
  const label = SECTION_LABELS[code]?.[targetSection] || SECTION_LABELS.en[targetSection] || targetSection;

  switch (code) {
    case "hi":
      return `${label} खोल रहा हूँ।`;
    case "hinglish":
      return `${label} खोल रहा हूँ.`;
    case "or":
      return `${label} ଖୋଲୁଛି।`;
    case "bn":
      return `${label} খুলছি।`;
    case "mr":
      return `${label} उघडत आहे.`;
    case "ta":
      return `${label} திறக்கப்படுகிறது.`;
    case "te":
      return `${label} తెరుస్తున్నాను.`;
    case "gu":
      return `${label} ખોલી રહ્યો છું.`;
    case "pa":
      return `${label} ਖੋਲ੍ਹ ਰਿਹਾ ਹਾਂ।`;
    case "kn":
      return `${label} ತೆರೆಯಲಾಗುತ್ತಿದೆ.`;
    case "ml":
      return `${label} തുറക്കുന്നു.`;
    case "en":
    default:
      return `Opening ${label}.`;
  }
}

/**
 * Format item selection response.
 */
export function formatSelectionResponse(itemName, lang = "en") {
  const item = typeof itemName === "object" && itemName ? (itemName.title || itemName.name || "item") : (itemName || "item");
  switch (lang) {
    case "hi":
      return `${item} चुन लिया गया है।`;
    case "hinglish":
      return `${item} select kar liya gaya hai.`;
    case "or":
      return `${item} ଚୟନ କରାଗଲା।`;
    case "bn":
      return `${item} নির্বাচন করা হয়েছে।`;
    case "mr":
      return `${item} निवडले गेले आहे.`;
    case "ta":
      return `${item} தேர்ந்தெடுக்கப்பட்டது.`;
    case "te":
      return `${item} ఎంచుకోబడింది.`;
    default:
      return `Selected ${item}.`;
  }
}

/**
 * Format booking initiation response.
 */
export function formatBookingResponse(targetName, lang = "en") {
  const target = typeof targetName === "object" && targetName ? (targetName.title || targetName.name || "item") : (targetName || "vehicle");
  switch (lang) {
    case "hi":
      return `${target} की बुकिंग शुरू की जा रही है।`;
    case "hinglish":
      return `${target} ki booking start kar rahe hain.`;
    case "or":
      return `${target} ବୁକିଂ ଆରମ୍ଭ ହେଉଛି।`;
    case "bn":
      return `${target} বুকিং শুরু হচ্ছে।`;
    case "mr":
      return `${target} चे बुकिंग सुरू केले जात आहे.`;
    case "ta":
      return `${target} முன்பதிவு தொடங்குகிறது.`;
    case "te":
      return `${target} బుకింగ్ ప్రారంభమవుతోంది.`;
    default:
      return `Booking ${target}...`;
  }
}

/**
 * Format filter/sort response.
 */
export function formatFilterSortResponse(type, value, lang = "en") {
  if (type === "sort" && value === "price_asc") {
    switch (lang) {
      case "hi":
        return "सबसे सस्ते विकल्प दिखाए जा रहे हैं।";
      case "hinglish":
        return "Sabse saste options dikha raha hoon.";
      case "or":
        return "ସବୁଠାରୁ ଶସ୍ତା ବିକଳ୍ପ ଦେଖାଯାଉଛି।";
      case "bn":
        return "সবচেয়ে সস্তা তালিকা দেখানো হচ্ছে।";
      case "mr":
        return "सर्वात स्वस्त पर्याय दाखवत आहे.";
      case "ta":
        return "மிகவும் மலிவான விருப்பங்கள் காட்டப்படுகின்றன.";
      case "te":
        return "అత్యంత చౌకైన ఎంపికలు చూపించబడుతున్నాయి.";
      default:
        return "Showing lowest price options.";
    }
  }

  if (type === "filter") {
    const val = value || "results";
    switch (lang) {
      case "hi":
        return `${val} दिखाए जा रहे हैं।`;
      case "hinglish":
        return `${val} dikha raha hoon.`;
      case "or":
        return `${val} ଦେଖାଉଛି।`;
      case "bn":
        return `${val} দেখানো হচ্ছে।`;
      case "mr":
        return `${val} दाखवले जात आहेत.`;
      default:
        return `Showing ${val}.`;
    }
  }

  return lang === "hi" ? "नतीजे अपडेट कर दिए गए हैं।" : "Results updated.";
}

/**
 * Confirmation prompt for sensitive actions.
 */
export function formatConfirmationPrompt(actionName, itemName, lang = "en") {
  const item = itemName ? ` "${itemName}" ` : " ";
  switch (lang) {
    case "hi":
      return `क्या आप निश्चित हैं कि आप इस${item}को ${actionName} करना चाहते हैं? पुष्टि के लिए हाँ या ना कहें।`;
    case "hinglish":
      return `Kya aap confirm karna chahte hain ki is${item}ko ${actionName} karein? Haan ya Na bole.`;
    case "or":
      return `ଆପଣ ନିଶ୍ଚିତ କି ଆପଣ ଏହାକୁ ${actionName} କରିବାକୁ ଚାହାଁନ୍ତି? ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ।`;
    case "bn":
      return `আপনি কি নিশ্চিত যে আপনি এটি ${actionName} করতে চান? হ্যাঁ অথবা না বলুন।`;
    case "mr":
      return `तुम्हाला खात्री आहे का की तुम्ही हे ${actionName} करू इच्छिता? होय किंवा नाही म्हणा.`;
    case "ta":
      return `நீங்கள் உறுதியாக தொடர விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.`;
    case "te":
      return `మీరు ఖచ్చితంగా కొనసాగించాలనుకుంటున్నారా? అవును లేదా కాదు అని చెప్పండి.`;
    default:
      return `Are you sure you want to ${actionName}${item}? Say Yes or No.`;
  }
}

/**
 * Clarification prompt when a parameter is missing.
 * Specific to what is needed instead of generic "What do you want to do?".
 */
export function formatClarificationPrompt(missingParameter, lang = "en") {
  if (missingParameter === "vehicleType") {
    switch (lang) {
      case "hi":
        return "कौन सा वाहन प्रकार चाहिए? जैसे ट्रक या पिकअप।";
      case "hinglish":
        return "Kaunsa vehicle type chahiye? Jaise truck ya pickup.";
      case "or":
        return "କେଉଁ ପ୍ରକାରର ଗାଡି ଦରକାର? ଯେପରି ଟ୍ରକ କିମ୍ବା ପିକଅପ।";
      case "bn":
        return "কোন ধরনের গাড়ি প্রয়োজন? যেমন ট্রাক বা পিকআপ।";
      case "mr":
        return "कोणता वाहन प्रकार हवा आहे? जसे ट्रक किंवा पिकअप.";
      default:
        return "Which vehicle type do you need? For example, truck or pickup.";
    }
  }

  if (missingParameter === "cropName") {
    switch (lang) {
      case "hi":
        return "किस फसल के बारे में जानना या जोड़ना चाहते हैं?";
      case "hinglish":
        return "Kis crop ke bare me check ya add karna chahte hain?";
      case "or":
        return "ଆପଣ କେଉଁ ଫସଲ ବିଷୟରେ ଜାଣିବାକୁ ଚାହାଁନ୍ତି?";
      case "bn":
        return "কোন ফসলের তথ্য দেখতে বা যোগ করতে চান?";
      case "mr":
        return "कोणत्या पिकाबद्दल माहिती हवी आहे किंवा जोडायचे आहे?";
      default:
        return "Which crop would you like to check or add?";
    }
  }

  if (missingParameter === "quantity") {
    switch (lang) {
      case "hi":
        return "मात्रा कितनी है? जैसे 500 किलो या 5 क्विंटल।";
      case "hinglish":
        return "Kitni quantity hai? Jaise 500 kg ya 5 quintal.";
      case "or":
        return "କେତେ ପରିମାଣ ଅଛି? ଯେପରି ୫୦୦ କେଜି କିମ୍ବା ୫ କ୍ୱିଣ୍ଟାଲ।";
      case "bn":
        return "পরিমাণ কত? যেমন ৫০০ কেজি বা ৫ কুইন্টাল।";
      default:
        return "What is the quantity? For example, 500 kg or 5 quintals.";
    }
  }

  if (missingParameter === "item_to_book" || missingParameter === "item") {
    switch (lang) {
      case "hi":
        return "कृपया बुक करने के लिए पहले कोई गाड़ी या फसल चुनें।";
      case "hinglish":
        return "Kripya book karne ke liye pehle koi vehicle ya crop select karein.";
      case "or":
        return "ବୁକ୍ କରିବା ପାଇଁ ପ୍ରଥମେ ଗାଡ଼ି କିମ୍ବା ଫସଲ ଚୟନ କରନ୍ତୁ।";
      case "bn":
        return "বুক করার জন্য অনুগ্রহ করে আগে একটি গাড়ি বা ফসল নির্বাচন করুন।";
      default:
        return "Please select a vehicle or crop before booking.";
    }
  }

  return lang === "hi"
    ? "कृपया अधिक विवरण दें।"
    : (lang === "hinglish" ? "Kripya aur details dein." : "Please provide more details.");
}

/**
 * Concise error or unrecognized prompt.
 */
export function formatUnrecognizedPrompt(lang = "en") {
  switch (lang) {
    case "hi":
      return "मैं यह निर्देश समझ नहीं पाया। आप नीचे दिए गए विकल्प चुन सकते हैं।";
    case "hinglish":
      return "Main ye command samajh nahi paya. Niche diye gaye options se try karein.";
    case "or":
      return "ମୁଁ ଏହି ନିର୍ଦ୍ଦେଶ ବୁଝିପାରିଲି ନାହିଁ। ଆପଣ ବିକଳ୍ପ ଚୟନ କରିପାରିବେ।";
    case "bn":
      return "আমি এই কমান্ডটি বুঝতে পারিনি। নিচের বিকল্পগুলো চেষ্টা করতে পারেন।";
    case "mr":
      return "मला ही आज्ञा समजली नाही. तुम्ही खालील पर्याय वापरू शकता.";
    case "ta":
      return "எனக்கு இந்த கட்டளை புரியவில்லை. கீழே உள்ள விருப்பங்களை முயற்சிக்கவும்.";
    case "te":
      return "నాకు ఈ ఆదేశం అర్థం కాలేదు. క్రింది ఎంపికలను ప్రయత్నించండి.";
    default:
      return "I didn't understand that command. You can try the quick actions below.";
  }
}

/**
 * Universal response router for all actions.
 */
export function formatUniversalResponse(intentObj, lang = "en") {
  if (!intentObj) return formatUnrecognizedPrompt(lang);
  switch (intentObj.action) {
    case "NAVIGATE":
    case "OPEN":
      return formatNavigationResponse(intentObj.target, lang);
    case "SELECT":
      return formatSelectionResponse(intentObj.params?.item || intentObj.params?.query || intentObj.target, lang);
    case "BOOK":
      return formatBookingResponse(intentObj.params?.item || intentObj.target, lang);
    case "FILTER":
    case "SORT":
    case "SHOW":
      return formatFilterSortResponse(intentObj.params?.filter || intentObj.params?.type, intentObj.params?.sort, lang);
    case "CONFIRM":
      return formatConfirmationPrompt(intentObj.target || intentObj.action, intentObj.params?.item || intentObj.params, lang);
    case "CLARIFY":
      return formatClarificationPrompt(intentObj.missing || intentObj.missingField, lang);
    default:
      return formatUnrecognizedPrompt(lang);
  }
}
