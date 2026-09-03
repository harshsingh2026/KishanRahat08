/**
 * Pure parsing utilities for Voice-based User Registration.
 * Extracts and cleans name, mobile number, and location from spoken transcripts
 * in multiple languages (English, Hindi, Odia, Marathi).
 */

export const RECOGNITION_LANGS = {
  en: "en-IN",
  hi: "hi-IN",
  or: "or-IN",
  mr: "mr-IN"
};

// Word to digit mappings for English and Indian languages / Hindi / Marathi / Odia
const DIGIT_WORDS = {
  // English
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  to: "2",
  too: "2",
  three: "3",
  four: "4",
  for: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  
  // Hindi & Marathi words (transliterated & Devanagari)
  शून्य: "0",
  shunya: "0",
  एक: "1",
  ek: "1",
  दो: "2",
  do: "2",
  दोन: "2",
  don: "2",
  तीन: "3",
  teen: "3",
  tin: "3",
  चार: "4",
  char: "4",
  पाँच: "5",
  पांच: "5",
  पाच: "5",
  panch: "5",
  pach: "5",
  छह: "6",
  छ: "6",
  सहा: "6",
  chhah: "6",
  chhe: "6",
  saha: "6",
  सात: "7",
  sat: "7",
  saat: "7",
  आठ: "8",
  aath: "8",
  ath: "8",
  नौ: "9",
  नऊ: "9",
  nau: "9",
  nauu: "9",

  // Regional digit symbols
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
  "୦": "0",
  "୧": "1",
  "୨": "2",
  "୩": "3",
  "୪": "4",
  "୫": "5",
  "୬": "6",
  "୭": "7",
  "୮": "8",
  "୯": "9"
};

/**
 * Normalizes words and numerals in transcript into a continuous digit string.
 * E.g., "my mobile is nine eight seven six five four three two one zero" -> "9876543210"
 */
export function digitsFromTranscript(transcript) {
  if (!transcript || typeof transcript !== "string") return "";
  
  // Replace words with digits
  const tokens = transcript.toLowerCase().split(/[\s,.-]+/);
  let result = "";
  
  for (const token of tokens) {
    if (DIGIT_WORDS[token]) {
      result += DIGIT_WORDS[token];
    } else {
      // Check if token contains digits or regional symbols
      for (const char of token) {
        if (DIGIT_WORDS[char]) {
          result += DIGIT_WORDS[char];
        } else if (/\d/.test(char)) {
          result += char;
        }
      }
    }
  }
  
  return result;
}

/**
 * Extracts a valid 10-digit Indian mobile number from a transcript.
 * Normalizes 91 / +91 / 0 prefixes if present.
 * Rejects if ambiguous (multiple candidate 10-digit numbers) or not starting with 6-9.
 */
export function extractMobileStrict(transcript) {
  if (!transcript || typeof transcript !== "string") return null;

  const digits = digitsFromTranscript(transcript);
  if (!digits) return null;

  // Check if multiple potential 10-digit numbers are present in transcript
  const all10DigitMatches = digits.match(/[6-9]\d{9}/g) || [];
  if (all10DigitMatches.length > 1) {
    return null; // Ambiguous
  }

  // Handle +91 or 91 or 0 prefix on a 10-digit number
  // 12 digits starting with 91 followed by 6-9
  if (digits.length === 12 && digits.startsWith("91")) {
    const candidate = digits.slice(2);
    if (/^[6-9]\d{9}$/.test(candidate)) return candidate;
  }

  // 11 digits starting with 0 followed by 6-9
  if (digits.length === 11 && digits.startsWith("0")) {
    const candidate = digits.slice(1);
    if (/^[6-9]\d{9}$/.test(candidate)) return candidate;
  }

  // Exact 10 digits starting with 6-9
  if (/^[6-9]\d{9}$/.test(digits)) {
    return digits;
  }

  // Substring match for 10 digits starting with 6-9
  const match = digits.match(/[6-9]\d{9}/);
  if (match) {
    return match[0];
  }

  return null;
}

/**
 * Extracts person's name from spoken input.
 * Strips common prefixes ("my name is", "mera naam", "call me", "I am") and trailing fillers.
 */
export function extractName(transcript) {
  if (!transcript || typeof transcript !== "string") return null;
  const raw = transcript.trim().replace(/[.,!?;:]+$/, "");
  if (!raw) return null;

  // Filter out questions/commands
  const lower = raw.toLowerCase();
  const invalidPhrases = [
    "what is your name",
    "please tell me",
    "tell me",
    "what is",
    "kya hai",
    "who are you",
    "registration"
  ];
  for (const inv of invalidPhrases) {
    if (lower.includes(inv)) return null;
  }

  // Patterns for intro phrases
  const introPatterns = [
    /^(?:my name is|my name's|myself|i am|this is|i'm|call me)\s+(.+)$/i,
    /^(?:मेरा नाम|मेरा नाम है|मेरा नाम)\s+(.+?)(?:\s+है)?$/i,
    /^(?:माझे नाव|माझ नाव)\s+(.+?)(?:\s+आहे)?$/i,
    /^(?:ମୋ ନାମ|ମୋ ନାଁ)\s+(.+?)(?:\s+ଅଟେ)?$/i
  ];

  let candidate = raw;
  for (const pattern of introPatterns) {
    const match = raw.match(pattern);
    if (match && match[1]) {
      candidate = match[1].trim();
      break;
    }
  }

  // Stop at connector words or subsequent sentences
  // e.g. "Rahul and my mobile is...", "Rahul Sharma, living in..."
  const connectorPattern = /\s+(?:and|my mobile|mobile|phone|from|living in|रहने वाला|और|आणि|ଏବଂ)\b.*/i;
  candidate = candidate.replace(connectorPattern, "").trim();

  // Strip trailing "hai", "ahe", etc.
  candidate = candidate.replace(/\s+(?:hai|ahe|hote|hota|hoon|hu)$/i, "").trim();

  // If candidate is too long (more than 4 words) or empty or has digits, be cautious
  const words = candidate.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) {
    return null;
  }

  // Check if candidate contains obvious non-name words
  const nonNameWords = ["crop", "price", "market", "wheat", "rice", "khet", "kisaan", "farmer", "weather"];
  for (const w of words) {
    if (nonNameWords.includes(w.toLowerCase())) return null;
  }

  // Capitalize each word properly
  return words
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Extracts location from a transcript.
 * Strips phrases like "I live in...", "I am from...", "Jaipur se..."
 */
export function extractLocation(transcript) {
  if (!transcript || typeof transcript !== "string") return null;
  const raw = transcript.trim().replace(/[.,!?;:]+$/, "");
  if (!raw) return null;

  const patterns = [
    /^(?:i live in|i am from|from|location is|city is|village is|in)\s+(.+)$/i,
    /^(?:मैं|मी)\s+(.+?)\s+(?:से हूँ|चा आहे|चा रहिवासी आहे|se hu|se hoon)$/i,
    /^(?:ମୁଁ)\s+(.+?)\s+(?:ରୁ|ର)$/i,
    /(.+?)\s+(?:se hu|se hoon|se|चा|चा आहे)$/i
  ];

  let candidate = raw;
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (match && match[1]) {
      candidate = match[1].trim();
      break;
    }
  }

  // Filter out command / generic words
  const words = candidate.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) {
    // If it's a simple 1-3 word place name (e.g. "Pune", "Nashik", "Sambalpur", "Baripada Village")
    if (words.length > 4) return null;
  }

  return words
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Extracts registration fields from single utterance or transcript.
 */
export function extractRegistrationFields(transcript) {
  const name = extractName(transcript);
  const mobile = extractMobileStrict(transcript);
  const loc = extractLocation(transcript);
  
  const result = {
    name,
    mobile
  };
  if (loc) {
    result.location = loc;
  }
  return result;
}
