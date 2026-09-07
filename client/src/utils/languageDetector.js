/**
 * Language and Script Detector for KisanRahat.
 *
 * Automatically detects the language of voice commands and typed text across:
 * - English ("en")
 * - Hindi ("hi")
 * - Hinglish ("hinglish" / "hi")
 * - Odia ("or")
 * - Bengali ("bn")
 * - Marathi ("mr")
 * - Tamil ("ta")
 * - Telugu ("te")
 * - Gujarati ("gu")
 * - Punjabi ("pa")
 * - Kannada ("kn")
 * - Malayalam ("ml")
 */

// BCP-47 speech recognition locales for each supported language code
export const SPEECH_LOCALES = {
  en: "en-IN",
  hi: "hi-IN",
  hinglish: "hi-IN",
  or: "or-IN",
  bn: "bn-IN",
  mr: "mr-IN",
  ta: "ta-IN",
  te: "te-IN",
  gu: "gu-IN",
  pa: "pa-IN",
  kn: "kn-IN",
  ml: "ml-IN",
};

// Unicode ranges for Indian scripts
const SCRIPT_RANGES = [
  { script: "hi", range: /[\u0900-\u097F]/ }, // Devanagari (Hindi, Marathi, Sanskrit)
  { script: "bn", range: /[\u0980-\u09FF]/ }, // Bengali / Assamese
  { script: "pa", range: /[\u0A00-\u0A7F]/ }, // Gurmukhi (Punjabi)
  { script: "gu", range: /[\u0A80-\u0AFF]/ }, // Gujarati
  { script: "or", range: /[\u0B00-\u0B7F]/ }, // Odia
  { script: "ta", range: /[\u0B80-\u0BFF]/ }, // Tamil
  { script: "te", range: /[\u0C00-\u0C7F]/ }, // Telugu
  { script: "kn", range: /[\u0C80-\u0CFF]/ }, // Kannada
  { script: "ml", range: /[\u0D00-\u0D7F]/ }, // Malayalam
];

// Common Romanized Hinglish vocabulary markers
const HINGLISH_MARKERS = new Set([
  "kholo", "khol", "kholiye", "dikhao", "dikha", "dikhaye", "karo", "karein", "kar",
  "batao", "bataiye", "chahiye", "mera", "meri", "mere", "hamara", "hamari", "hum",
  "pe", "par", "le", "chalo", "jao", "jaana", "hai", "hain", "kya", "kaunsa", "kitna",
  "saste", "sasta", "accha", "jyada", "kam", "wala", "wali", "wale", "isko", "use",
  "abhi", "aaj", "kal", "bhejo", "bhej", "fasal", "kisan", "gadi", "gaadi", "daam",
  "bhav", "mandi", "kharido", "becho", "booking", "banao", "hatao", "roko", "madad",
  "aur", "bhi", "tha", "raha", "rahi", "rahe", "hoga", "hogi", "nahi", "mat", "haan",
  "namaste", "shukriya", "dhanyawad"
]);

// Marathi-specific Devanagari words to differentiate from Hindi
const MARATHI_MARKERS = new Set([
  "दाखवा", "उघडा", "करा", "पाहिजे", "माझे", "माझी", "माझ्या", "आहे", "आहेत",
  "विकायचे", "शेती", "भाडे", "वाहतूक", "किंमत", "बाजार", "सांगा", "घ्या", "द्या"
]);

// Bengali Romanized markers
const BENGALI_ROMAN_MARKERS = new Set([
  "kholo", "dekhao", "koro", "korun", "amar", "amader", "chai", "dami", "kom", "beshi",
  "ei", "eita", "shob", "bhalo", "gari", "dam", "kothay"
]);

function makeLangResult(code) {
  const str = new String(code);
  str.lang = code === "hinglish" ? "hi" : code;
  str.code = code;
  str.isHinglish = code === "hinglish";
  return str;
}

/**
 * Detect language of a given text string.
 * @param {string} text - Spoken transcript or user input.
 * @param {string} [fallbackLang="en"] - App-selected language to fall back on if ambiguous.
 * @returns {String} Language code: "en", "hi", "hinglish", "or", "bn", "mr", "ta", "te", "gu", "pa", "kn", "ml" with .lang and .isHinglish
 */
export function detectLanguage(text, fallbackLang = "en") {
  if (!text || typeof text !== "string") return makeLangResult(fallbackLang || "en");
  const trimmed = text.trim();
  if (!trimmed) return makeLangResult(fallbackLang || "en");

  // 1. Script-based detection
  for (const { script, range } of SCRIPT_RANGES) {
    if (range.test(trimmed)) {
      if (script === "hi") {
        // Distinguish Marathi from Hindi in Devanagari script
        const words = trimmed.split(/\s+/);
        for (const w of words) {
          if (MARATHI_MARKERS.has(w)) return makeLangResult("mr");
        }
        return makeLangResult("hi");
      }
      return makeLangResult(script);
    }
  }

  // 2. Romanized script detection (Latin alphabet)
  const cleanLatin = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = cleanLatin.split(/\s+/).filter(Boolean);

  if (words.length === 0) return makeLangResult(fallbackLang || "en");

  let hinglishScore = 0;
  let bengaliScore = 0;

  for (const word of words) {
    if (HINGLISH_MARKERS.has(word)) hinglishScore++;
    if (BENGALI_ROMAN_MARKERS.has(word)) bengaliScore++;
  }

  if (hinglishScore > 0 && hinglishScore >= bengaliScore) {
    return makeLangResult("hinglish");
  }
  if (bengaliScore > 0 && bengaliScore > hinglishScore) {
    return makeLangResult("bn");
  }

  // If purely English words or ambiguous, return "en" (or fallback if non-English fallback requested)
  const isAllAscii = /^[\x00-\x7F]*$/.test(trimmed);
  if (isAllAscii && hinglishScore === 0) {
    return makeLangResult("en");
  }

  return makeLangResult(fallbackLang || "en");
}

export function detectLanguageDetails(text, fallbackLang = "en") {
  const res = detectLanguage(text, fallbackLang);
  return {
    lang: res.lang,
    code: res.code,
    isHinglish: res.isHinglish,
  };
}

/**
 * Get the speech recognition locale for a given language code.
 */
export function getSpeechLocale(langCode) {
  return SPEECH_LOCALES[langCode] || "en-IN";
}
