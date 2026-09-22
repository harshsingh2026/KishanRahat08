import { say, stopSpeaking, isSpeechSupported, unlockSpeechSynthesis } from "./voiceSynthesis.js";
import { getSpeechLocale } from "./languageDetector.js";

/**
 * Storage key for user voice notification preference (ON/OFF)
 */
const VOICE_NOTIF_PREF_KEY = "kr_voice_notifications_enabled";

export function isVoiceNotificationEnabled() {
  try {
    const val = localStorage.getItem(VOICE_NOTIF_PREF_KEY);
    return val === null ? true : val === "true";
  } catch (_) {
    return true;
  }
}

export function setVoiceNotificationEnabled(enabled) {
  try {
    localStorage.setItem(VOICE_NOTIF_PREF_KEY, String(Boolean(enabled)));
  } catch (_) {}
}

/**
 * Clean technical identifiers, hashes, markdown, and raw symbols for clean text-to-speech.
 */
function cleanForSpeech(text, lang = "hi") {
  if (!text) return "";
  let clean = String(text)
    // Replace markdown bold/italics
    .replace(/\*+/g, "")
    // Replace raw order code prefixes like #ORD-12345 or #KR-2026-AB12 -> Order AB12
    .replace(/#([A-Za-z0-9_-]+)/g, (match, code) => {
      const parts = code.split("-");
      return parts[parts.length - 1];
    })
    // Replace ₹ with words if needed
    .replace(/₹\s*([\d,]+)/g, (match, amt) => {
      if (lang === "en") return `${amt} rupees`;
      if (lang === "mr") return `${amt} रुपये`;
      if (lang === "or") return `${amt} ଟଙ୍କା`;
      return `${amt} रुपये`;
    })
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[\[\]\(\)\{\}<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return clean;
}

/**
 * Generate natural spoken announcements in the user's selected language.
 * Clean, professional, and directly derived from the REAL notification data.
 */
export function generateAnnouncementText(notif, language = "hi") {
  if (!notif) return "";
  const lang = String(language || "hi").toLowerCase();
  const type = String(notif.type || "general").toLowerCase();
  const title = String(notif.title || "").trim();
  const msg = String(notif.message || "").trim();

  // Extract amount if payment or order value
  const amountMatch = msg.match(/₹\s*([\d,]+)/) || title.match(/₹\s*([\d,]+)/);
  const amountStr = amountMatch ? amountMatch[1] : "";

  // Extract quantity & crop if order/contract/produce
  const qtyMatch = msg.match(/(\d+(?:\.\d+)?)\s*(quintal|quintals|kg|kgs|tonnes|tonne|टन|क्विंटल|किलो)/i);
  const qtyStr = qtyMatch ? `${qtyMatch[1]} ${qtyMatch[2]}` : "";

  const cropMatch = msg.match(/(Wheat|Tomato|Potato|Onion|Rice|Paddy|Soybean|Mustard|Mango|Cotton|Maize|Chana|Gram|Sugarcane|Apple|Banana|Ginger|Garlic|गेहूं|गेहूँ|टमाटर|आलू|प्याज|धान|चावल|सरसों|सोयाबीन|आम|कपास|मक्का|चना|गन्ना|केला|अदरक|लहसुन)/i);
  const cropStr = cropMatch ? cropMatch[1] : "";

  switch (type) {
    case "payment": {
      if (lang === "en") {
        return amountStr
          ? `Payment received. ₹${amountStr} has been successfully credited for your order.`
          : `Payment update: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "hinglish") {
        return amountStr
          ? `Payment receive ho gaya. ₹${amountStr} aapke account mein credit ho gaye hain.`
          : `Payment update: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "or") {
        return amountStr
          ? `ପେମେଣ୍ଟ ମିଳିଗଲା। ଆପଣଙ୍କ ଅର୍ଡର ପାଇଁ ₹${amountStr} ଜମା ହୋଇଛି।`
          : `ପେମେଣ୍ଟ ଅପଡେଟ: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "mr") {
        return amountStr
          ? `पेमेंट मिळाले. तुमच्या ऑर्डरसाठी ₹${amountStr} यशस्वीरित्या जमा झाले आहेत.`
          : `पेमेंट अपडेट: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "bn") {
        return amountStr
          ? `পেমেন্ট পাওয়া গেছে। আপনার অর্ডারের জন্য ₹${amountStr} জমা হয়েছে।`
          : `পেমেন্ট আপডেট: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "ta") {
        return amountStr
          ? `பணம் பெறப்பட்டது. உங்கள் ஆர்டருக்காக ₹${amountStr} வரவு வைக்கப்பட்டுள்ளது.`
          : `பணம் பெறுதல் தகவல்: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "te") {
        return amountStr
          ? `చెల్లింపు అందింది. మీ ఆర్డర్ కోసం ₹${amountStr} ఖాతాలో జమ చేయబడింది.`
          : `చెల్లింపు అప్‌డేట్: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "gu") {
        return amountStr
          ? `ચુકવણી મળી. તમારા ઓર્ડર માટે ₹${amountStr} ખાતામાં જમા થયા છે.`
          : `ચુકવણી અપડેટ: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "pa") {
        return amountStr
          ? `ਭੁਗਤਾਨ ਪ੍ਰਾਪਤ ਹੋਇਆ। ਤੁਹਾਡੇ ਆਰਡਰ ਲਈ ₹${amountStr} ਜਮ੍ਹਾ ਹੋ ਗਿਆ ਹੈ।`
          : `ਭੁਗਤਾਨ ਅੱਪਡੇਟ: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "kn") {
        return amountStr
          ? `ಪಾವತಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಾಗಿ ₹${amountStr} ಜಮೆಯಾಗಿದೆ.`
          : `ಪಾವತಿ ಅಪ್‌ಡೇಟ್: ${cleanForSpeech(msg || title, lang)}`;
      }
      if (lang === "ml") {
        return amountStr
          ? `പേയ്‌മെന്റ് ലഭിച്ചു. നിങ്ങളുടെ ഓർഡറിനായി ₹${amountStr} അക്കൗണ്ടിൽ ക്രെഡിറ്റ് ചെയ്തു.`
          : `പേയ്‌മെന്റ് അപ്ഡേറ്റ്: ${cleanForSpeech(msg || title, lang)}`;
      }
      // Hindi / default
      return amountStr
        ? `भुगतान प्राप्त हुआ। आपके ऑर्डर के लिए ₹${amountStr} सफलतापूर्वक क्रेडिट कर दिया गया है।`
        : `भुगतान अपडेट: ${cleanForSpeech(msg || title, lang)}`;
    }

    case "order": {
      // Check if cancelled
      if (title.toLowerCase().includes("cancel") || msg.toLowerCase().includes("cancel")) {
        if (lang === "en") return `An order has been cancelled. ${cleanForSpeech(msg, lang)}`;
        if (lang === "hinglish") return `Ek order cancel ho gaya hai. ${cleanForSpeech(msg, lang)}`;
        if (lang === "mr") return `एक ऑर्डर रद्द केली गेली आहे. ${cleanForSpeech(msg, lang)}`;
        if (lang === "or") return `ଗୋଟିଏ ଅର୍ଡର ବାତିଲ ହୋଇଛି। ${cleanForSpeech(msg, lang)}`;
        if (lang === "bn") return `একটি অর্ডার বাতিল করা হয়েছে। ${cleanForSpeech(msg, lang)}`;
        if (lang === "ta") return "ஒரு ஆர்டர் ரத்து செய்யப்பட்டுள்ளது.";
        if (lang === "te") return "ఒక ఆర్డర్ రద్దు చేయబడింది.";
        if (lang === "gu") return "એક ઓર્ડર રદ કરવામાં આવ્યો છે.";
        if (lang === "pa") return "ਇੱਕ ਆਰਡਰ ਰੱਦ ਕਰ ਦਿੱਤਾ ਗਿਆ ਹੈ।";
        if (lang === "kn") return "ಒಂದು ಆರ್ಡರ್ ರದ್ದುಗೊಂಡಿದೆ.";
        if (lang === "ml") return "ഒരു ഓർഡർ റദ്ദാക്കി.";
        return `एक ऑर्डर रद्द कर दिया गया है। ${cleanForSpeech(msg, lang)}`;
      }

      // Check if order status updated
      if (title.toLowerCase().includes("status:") || title.toLowerCase().includes("in transit") || title.toLowerCase().includes("delivered")) {
        if (lang === "en") return `Order update: ${cleanForSpeech(msg || title, lang)}.`;
        if (lang === "hinglish") return `Order update: ${cleanForSpeech(msg || title, lang)}.`;
        if (lang === "mr") return `ऑर्डर अपडेट: ${cleanForSpeech(msg || title, lang)}.`;
        if (lang === "or") return `ଅର୍ଡର ଅପଡେଟ: ${cleanForSpeech(msg || title, lang)}.`;
        return `ऑर्डर अपडेट: ${cleanForSpeech(msg || title, lang)}।`;
      }

      // New Order Received
      if (lang === "en") {
        if (qtyStr && cropStr && amountStr) {
          return `New order received for ${qtyStr} ${cropStr}, valued at ₹${amountStr}.`;
        }
        if (qtyStr && cropStr) {
          return `New order received. A buyer has placed an order for ${qtyStr} of ${cropStr}.`;
        }
        if (amountStr) {
          return `New order received, valued at ₹${amountStr}.`;
        }
        return `New order received. ${cleanForSpeech(msg || title, lang)}.`;
      }

      if (lang === "hinglish") {
        if (qtyStr && cropStr && amountStr) {
          return `Naya order mila hai. ${qtyStr} ${cropStr} ka order, value ₹${amountStr}.`;
        }
        return `Naya order mila hai. ${cleanForSpeech(msg || title, lang)}.`;
      }

      if (lang === "or") {
        if (qtyStr && cropStr && amountStr) {
          return `ନୂଆ ଅର୍ଡର ମିଳିଛି। ${qtyStr} ${cropStr} ପାଇଁ ₹${amountStr} ର ଅର୍ଡର ଆସିଛି।`;
        }
        return "ନୂଆ ଅର୍ଡର ମିଳିଛି। ଜଣେ କ୍ରେତା ଆପଣଙ୍କ ଫସଲ ପାଇଁ ଅର୍ଡର ଦେଇଛନ୍ତି।";
      }

      if (lang === "mr") {
        if (qtyStr && cropStr && amountStr) {
          return `नवीन ऑर्डर मिळाली. ${qtyStr} ${cropStr} साठी ₹${amountStr} ची ऑर्डर मिळाली आहे.`;
        }
        return "नवीन ऑर्डर मिळाली. खरेदीदाराने तुमच्या पिकासाठी ऑर्डर दिली आहे.";
      }

      if (lang === "bn") {
        if (qtyStr && cropStr && amountStr) {
          return `নতুন অর্ডার পাওয়া গেছে। ${qtyStr} ${cropStr} এর জন্য ₹${amountStr} মূল্যের অর্ডার এসেছে।`;
        }
        return "নতুন অর্ডার পাওয়া গেছে। ক্রেতা আপনার ফসলের অর্ডার দিয়েছেন।";
      }

      if (lang === "ta") {
        if (qtyStr && cropStr && amountStr) {
          return `புதிய ஆர்டர் பெறப்பட்டது. ₹${amountStr} மதிப்புள்ள ${qtyStr} ${cropStr} ஆர்டர் வந்துள்ளது.`;
        }
        return "புதிய ஆர்டர் பெறப்பட்டது. உங்கள் விளைபொருளுக்கு வாங்குபவர் ஆர்டர் செய்துள்ளார்.";
      }

      if (lang === "te") {
        if (qtyStr && cropStr && amountStr) {
          return `కొత్త ఆర్డర్ వచ్చింది. ₹${amountStr} విలువైన ${qtyStr} ${cropStr} ఆర్డర్ వచ్చింది.`;
        }
        return "కొత్త ఆర్డర్ వచ్చింది. మీ పంట కోసం కొనుగోలుదారు ఆర్డర్ చేశారు.";
      }

      if (lang === "gu") {
        if (qtyStr && cropStr && amountStr) {
          return `નવો ઓર્ડર મળ્યો. ₹${amountStr} ની કિંમતનો ${qtyStr} ${cropStr} નો ઓર્ડર મળ્યો છે.`;
        }
        return "નવો ઓર્ડર મળ્યો. તમારા પાક માટે ખરીદદારે ઓર્ડર આપ્યો છે.";
      }

      if (lang === "pa") {
        if (qtyStr && cropStr && amountStr) {
          return `ਨਵਾਂ ਆਰਡਰ ਪ੍ਰਾਪਤ ਹੋਇਆ। ₹${amountStr} ਮੁੱਲ ਦਾ ${qtyStr} ${cropStr} ਦਾ ਆਰਡਰ ਆਇਆ ਹੈ।`;
        }
        return "ਨਵਾਂ ਆਰਡਰ ਪ੍ਰਾਪਤ ਹੋਇਆ। ਖਰੀਦਦਾਰ ਨੇ ਤੁਹਾਡੀ ਫਸਲ ਦਾ ਆਰਡਰ ਦਿੱਤਾ ਹੈ।";
      }

      if (lang === "kn") {
        if (qtyStr && cropStr && amountStr) {
          return `ಹೊಸ ಆರ್ಡರ್ ಬಂದಿದೆ. ₹${amountStr} ಮೌಲ್ಯದ ${qtyStr} ${cropStr} ಆರ್ಡರ್ ಬಂದಿದೆ.`;
        }
        return "ಹೊಸ ಆರ್ಡರ್ ಬಂದಿದೆ. ಖರೀದಿದಾರರು ನಿಮ್ಮ ಬೆಳೆಗಾಗಿ ಆರ್ಡರ್ ಮಾಡಿದ್ದಾರೆ.";
      }

      if (lang === "ml") {
        if (qtyStr && cropStr && amountStr) {
          return `പുതിയ ഓർഡർ ലഭിച്ചു. ₹${amountStr} മൂല്യമുള്ള ${qtyStr} ${cropStr} ഓർഡർ ലഭിച്ചു.`;
        }
        return "പുതിയ ഓർഡർ ലഭിച്ചു. നിങ്ങളുടെ വിളയ്ക്കായി ഓർഡർ ലഭിച്ചു.";
      }

      // Hindi / default
      if (qtyStr && cropStr && amountStr) {
        return `नया ऑर्डर प्राप्त हुआ। ${qtyStr} ${cropStr} का ऑर्डर मिला है, कुल मूल्य ₹${amountStr}।`;
      }
      if (qtyStr && cropStr) {
        return `नया ऑर्डर प्राप्त हुआ। एक खरीदार ने ${qtyStr} ${cropStr} का ऑर्डर दिया है।`;
      }
      return `नया ऑर्डर प्राप्त हुआ। ${cleanForSpeech(msg || title, lang)}।`;
    }

    case "contract": {
      if (lang === "en") {
        return `Pre-booking update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "hinglish") {
        return `Pre-booking request: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "or") {
        return `ନୂଆ ପ୍ରି-ବୁକିଂ ଅନୁରୋଧ ମିଳିଛି: ${cleanForSpeech(msg || title, lang)}।`;
      }
      if (lang === "mr") {
        return `नवीन प्री-बुकिंग विनंती मिळाली: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "bn") {
        return `নতুন প্রি-বুকিং অনুরোধ এসেছে: ${cleanForSpeech(msg || title, lang)}।`;
      }
      // Hindi / default
      return `नया प्री-बुकिंग अनुरोध प्राप्त हुआ। ${cleanForSpeech(msg || title, lang)}।`;
    }

    case "pickup":
    case "logistics": {
      // Check if produce was picked up
      if (title.toLowerCase().includes("picked up") || msg.toLowerCase().includes("picked up") || msg.toLowerCase().includes("loaded")) {
        if (lang === "en") return "Your produce has been picked up by the logistics driver.";
        if (lang === "hinglish") return "Aapki fasal logistics driver ne pickup kar li hai.";
        if (lang === "mr") return "तुमचे पीक वाहतूक चालकाने पिकअप केले आहे.";
        if (lang === "or") return "ଆପଣଙ୍କ ଫସଲ ଡ୍ରାଇଭର ଦ୍ୱାରା ଉଠାଯାଇଛି।";
        if (lang === "bn") return "আপনার ফসল লজিস্টিক ড্রাইভার দ্বারা পিকআপ করা হয়েছে।";
        return "आपकी फसल लॉजिस्टिक्स ड्राइवर द्वारा पिकअप कर ली गई है।";
      }

      if (lang === "en") {
        return `Logistics update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "hinglish") {
        return `Logistics update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "mr") {
        return `वाहतूक अपडेट: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "or") {
        return `ଲଜିଷ୍ଟିକ୍ସ ଅପଡେଟ: ${cleanForSpeech(msg || title, lang)}।`;
      }
      if (lang === "bn") {
        return `লজিস্টিক আপডেট: ${cleanForSpeech(msg || title, lang)}।`;
      }
      // Hindi / default
      return `लॉजिस्टिक्स अपडेट: ${cleanForSpeech(msg || title, lang)}।`;
    }

    case "delivery": {
      if (title.toLowerCase().includes("delivered") || msg.toLowerCase().includes("delivered")) {
        if (lang === "en") return "Your order has been delivered successfully. Payment released.";
        if (lang === "hinglish") return "Order successfully deliver ho gaya hai. Payment release ho chuki hai.";
        if (lang === "mr") return "तुमची ऑर्डर यशस्वीरित्या वितरित केली गेली आहे.";
        if (lang === "or") return "ଆପଣଙ୍କ ଅର୍ଡର ସଫଳତାର ସହ ବିତରଣ ହୋଇଛି।";
        if (lang === "bn") return "আপনার অর্ডার সফলভাবে ডেলিভারি করা হয়েছে।";
        return "आपका ऑर्डर सफलतापूर्वक डिलीवर हो गया है।";
      }

      if (lang === "en") {
        return "Delivery update: Your order is now in transit.";
      }
      if (lang === "hinglish") {
        return "Delivery update: Aapka order ab transit mein hai.";
      }
      if (lang === "or") {
        return "ଡେଲିଭରୀ ଅପଡେଟ: ଆପଣଙ୍କ ଅର୍ଡର ଏବେ ଟ୍ରାଞ୍ଜିଟରେ ଅଛି।";
      }
      if (lang === "mr") {
        return "डिलिव्हरी अपडेट: तुमची ऑर्डर आता मार्गावर आहे.";
      }
      if (lang === "bn") {
        return "ডেলিভারি আপডেট: আপনার অর্ডার এখন ট্রানজিটে আছে।";
      }
      // Hindi / default
      return "डिलीवरी अपडेट: आपका ऑर्डर अब ट्रांजिट में है।";
    }

    case "inspection": {
      if (lang === "en") {
        return `Inspection update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "hinglish") {
        return `Inspection request: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "or") {
        return `ଲାଇଭ ଫସଲ ଯାଞ୍ଚ ଅପଡେଟ: ${cleanForSpeech(msg || title, lang)}।`;
      }
      if (lang === "mr") {
        return `थेट पीक तपासणी अपडेट: ${cleanForSpeech(msg || title, lang)}.`;
      }
      // Hindi / default
      return `लाइव इंस्पेक्शन अपडेट: ${cleanForSpeech(msg || title, lang)}।`;
    }

    case "complaint": {
      if (lang === "en") {
        return `Support request update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "hinglish") {
        return `Complaint status update: ${cleanForSpeech(msg || title, lang)}.`;
      }
      if (lang === "or") {
        return `ଅଭିଯୋଗ ଅପଡେଟ: ${cleanForSpeech(msg || title, lang)}।`;
      }
      if (lang === "mr") {
        return `तक्रार अपडेट: ${cleanForSpeech(msg || title, lang)}.`;
      }
      // Hindi / default
      return `शिकायत सहायता अपडेट: ${cleanForSpeech(msg || title, lang)}।`;
    }

    default:
      if (lang === "en") return `Notification: ${cleanForSpeech(title ? `${title}. ${msg}` : msg, lang)}`;
      if (lang === "hinglish") return `Notification: ${cleanForSpeech(title ? `${title}. ${msg}` : msg, lang)}`;
      if (lang === "mr") return `सूचना: ${cleanForSpeech(title ? `${title}. ${msg}` : msg, lang)}`;
      if (lang === "or") return `ସୂଚନା: ${cleanForSpeech(title ? `${title}. ${msg}` : msg, lang)}`;
      if (lang === "bn") return `বিজ্ঞপ্তি: ${cleanForSpeech(title ? `${title}. ${msg}` : msg, lang)}`;
      return `सूचना: ${cleanForSpeech(title ? `${title}। ${msg}` : msg, lang)}`;
  }
}

/**
 * Sequential Queue Manager for Real-Time Voice Announcements
 */
class NotificationVoiceQueue {
  constructor() {
    this.queue = [];
    this.isSpeaking = false;
    this.speechStartTime = 0;
    this.announcedIds = new Set();
    this.currentUserId = null;
    this.isSeeded = false;
  }

  setUserId(userId) {
    if (!userId) return;
    const uStr = String(userId);
    if (this.currentUserId !== uStr) {
      this.currentUserId = uStr;
      this.announcedIds.clear();
      this.isSeeded = false;
      this.isSpeaking = false;
      this.queue = [];
      this.loadAnnouncedFromStorage(uStr);
    }
  }

  loadAnnouncedFromStorage(userId) {
    try {
      const raw = localStorage.getItem(`kr_announced_notifs_${userId}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          this.announcedIds = new Set(arr.map(String));
        }
      }
    } catch (_) {}
  }

  persistAnnouncedToStorage() {
    if (!this.currentUserId) return;
    try {
      const arr = Array.from(this.announcedIds).slice(-300);
      localStorage.setItem(`kr_announced_notifs_${this.currentUserId}`, JSON.stringify(arr));
    } catch (_) {}
  }

  /**
   * Seed existing notification IDs on initial mount / login.
   * Prevents speaking old historical notifications upon page load/refresh.
   * Runs strictly once per session.
   */
  seedInitialNotifications(notifications = [], userId = null) {
    if (userId) this.setUserId(userId);
    if (this.isSeeded) return; // Prevent overwriting newly incoming unread notifications

    for (const notif of notifications) {
      const id = String(notif._id || notif.id || "");
      if (id) {
        this.announcedIds.add(id);
      }
    }
    this.isSeeded = true;
    this.persistAnnouncedToStorage();
  }

  /**
   * Announce a single incoming REALTIME notification.
   * Triggered immediately when backend emits a live SSE event or new item detected.
   */
  announceRealtimeNotification(notif, language = "hi") {
    if (!notif) return;

    const id = String(notif._id || notif.id || "");
    if (id && this.announcedIds.has(id)) {
      // Already announced or seeded
      return;
    }

    if (id) {
      this.announcedIds.add(id);
      this.persistAnnouncedToStorage();
    }

    // If Voice is OFF or speech is not supported in browser, do not speak automatically
    if (!isVoiceNotificationEnabled() || !isSpeechSupported()) {
      return;
    }

    const text = generateAnnouncementText(notif, language);
    if (!text) return;

    this.queue.push({
      text,
      language,
      id,
      timestamp: Date.now(),
    });

    unlockSpeechSynthesis();
    this.processNext();
  }

  /**
   * Batch helper: announces only unannounced & unread items from a fetched list
   */
  enqueueNewNotifications(notifications = [], language = "hi") {
    if (!notifications || notifications.length === 0) return;

    // If never seeded, seed initial historical records first
    if (!this.isSeeded) {
      this.seedInitialNotifications(notifications);
      return;
    }

    for (const notif of notifications) {
      const id = String(notif._id || notif.id || "");
      if (id && !this.announcedIds.has(id) && !notif.isRead) {
        this.announceRealtimeNotification(notif, language);
      }
    }
  }

  processNext() {
    if (this.queue.length === 0) {
      this.isSpeaking = false;
      return;
    }

    const now = Date.now();

    // Check if voice synthesis is already speaking in browser
    if (typeof window !== "undefined" && window.speechSynthesis) {
      const synth = window.speechSynthesis;

      // Resume if paused
      if (synth.paused) {
        synth.resume();
      }

      // Safe Watchdog: if flagged speaking for over 6 seconds without completion, force reset
      if (this.isSpeaking) {
        if (now - this.speechStartTime > 6000) {
          console.warn("[notificationVoiceAnnouncer] Speech watchdog triggered: resetting stuck speaking state.");
          this.isSpeaking = false;
          if (synth.paused) synth.resume();
        } else {
          setTimeout(() => this.processNext(), 300);
          return;
        }
      }
    } else if (this.isSpeaking) {
      return;
    }

    const item = this.queue.shift();
    if (!item) return;

    this.isSpeaking = true;
    this.speechStartTime = Date.now();
    const locale = getSpeechLocale(item.language || "hi");

    const onFinish = () => {
      this.isSpeaking = false;
      setTimeout(() => this.processNext(), 250);
    };

    say(item.text, locale, {
      onstart: () => {
        this.isSpeaking = true;
        this.speechStartTime = Date.now();
      },
      onend: onFinish,
      onerror: onFinish,
    });
  }

  stop() {
    this.queue = [];
    this.isSpeaking = false;
    stopSpeaking();
  }
}

export const notificationVoiceAnnouncer = new NotificationVoiceQueue();
export default notificationVoiceAnnouncer;
