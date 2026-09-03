import {
  extractName,
  extractMobileStrict,
  digitsFromTranscript,
  RECOGNITION_LANGS,
} from "./voiceRegistration.js";

export const SPEECH_CODES = {
  en: "en-IN",
  hi: "hi-IN",
  or: "or-IN",
  mr: "mr-IN",
};

export const TTS_CODES = {
  en: "en-IN",
  hi: "hi-IN",
  or: "or-IN",
  mr: "mr-IN",
};

export const CONVERSATION_STATES = [
  "idle",
  "asking_name",
  "listening_name",
  "name_received",
  "asking_mobile",
  "listening_mobile",
  "mobile_received",
  "confirming_mobile",
  "password_entry",
  "final_confirmation",
  "submitting",
  "success",
  "error",
];

const AFFIRMATION_YES = {
  en: ["yes", "yeah", "yep", "correct", "right", "sure", "haan", "ha"],
  hi: ["हाँ", "जी हाँ", "हाँजी", "सही", "ठीक", "haan", "sahi", "theek"],
  or: ["ହଁ", "ହଁ ଆଜ୍ଞା", "ଠିକ", "ho", "thik"],
  mr: ["होय", "हो", "बरोबर", "ठीक", "hoy", "barobar"],
};

const AFFIRMATION_NO = {
  en: ["no", "nope", "wrong", "incorrect", "nah", "not correct"],
  hi: ["नहीं", "ना", "गलत", "nahi", "galat"],
  or: ["ନାଁ", "ନାହିଁ", "ଭୁଲ", "na", "bhul"],
  mr: ["नाही", "ना", "चूक", "nahi", "chuk"],
};

export function parseAffirmation(transcript, lang = "en") {
  if (!transcript || typeof transcript !== "string") return "unknown";
  const lower = transcript.toLowerCase().trim();
  if (!lower) return "unknown";

  const yesList = [
    ...(AFFIRMATION_YES[lang] || []),
    ...(AFFIRMATION_YES.en || []),
    ...(AFFIRMATION_YES.hi || []),
  ];
  const noList = [
    ...(AFFIRMATION_NO[lang] || []),
    ...(AFFIRMATION_NO.en || []),
    ...(AFFIRMATION_NO.hi || []),
  ];

  // Tokenize transcript words
  const words = lower.split(/[\s,.-?!]+/).filter(Boolean);

  for (const n of noList) {
    if (words.includes(n.toLowerCase()) || lower === n.toLowerCase()) return "no";
  }

  for (const y of yesList) {
    if (words.includes(y.toLowerCase()) || lower === y.toLowerCase()) return "yes";
  }

  return "unknown";
}

export function isValidMobile(val) {
  if (!val || typeof val !== "string") return false;
  return /^[6-9]\d{9}$/.test(val.trim());
}

export function isListeningState(state) {
  const listening = [
    "asking_name",
    "listening_name",
    "asking_mobile",
    "listening_mobile",
    "confirming_mobile",
  ];
  return listening.includes(state);
}

export function transitionFromAnswer(state, transcript, lang = "en", context = {}) {
  const normalizedState =
    state === "asking_name"
      ? "listening_name"
      : state === "asking_mobile"
      ? "listening_mobile"
      : state;

  if (normalizedState === "listening_name") {
    const name = extractName(transcript);
    if (name) {
      return {
        action: "proceed",
        nextState: "name_received",
        name,
      };
    }
    return {
      action: "unclear",
      nextState: "listening_name",
      messageKey: "voiceRegUnclearName",
      name: "",
    };
  }

  if (normalizedState === "name_received") {
    return {
      action: "proceed",
      nextState: "asking_mobile",
      messageKey: "voiceRegAskMobile",
    };
  }

  if (normalizedState === "listening_mobile") {
    const mobile =
      extractMobileStrict(transcript) || digitsFromTranscript(transcript);
    if (isValidMobile(mobile)) {
      return {
        action: "proceed",
        nextState: "mobile_received",
        mobile,
      };
    }
    if (mobile && mobile.length > 0) {
      return {
        action: "unclear",
        nextState: "listening_mobile",
        messageKey: "voiceRegInvalidMobile",
        mobile: "",
      };
    }
    return {
      action: "unclear",
      nextState: "listening_mobile",
      messageKey: "voiceRegUnclearMobile",
      mobile: "",
    };
  }

  if (normalizedState === "mobile_received") {
    return {
      action: "proceed",
      nextState: "confirming_mobile",
      messageKey: "voiceRegConfirmMobile",
    };
  }

  if (normalizedState === "confirming_mobile") {
    const aff = parseAffirmation(transcript, lang);
    if (aff === "yes") {
      return {
        action: "proceed",
        nextState: "password_entry",
        messageKey: "voiceRegAskPassword",
      };
    }
    if (aff === "no") {
      return {
        action: "retry",
        nextState: "listening_mobile",
      };
    }
    return {
      action: "unclear",
      nextState: "confirming_mobile",
    };
  }

  return {
    action: "unknown",
    nextState: state,
  };
}

export function promptForState(state, lang = "en", tr = (k) => k, params = {}) {
  switch (state) {
    case "asking_name":
    case "listening_name":
      return tr("voiceRegAskName", params);
    case "name_received":
      return tr("voiceRegNameReceived", params);
    case "asking_mobile":
    case "listening_mobile":
      return tr("voiceRegAskMobile", params);
    case "mobile_received":
      return tr("voiceRegMobileReceived", params);
    case "confirming_mobile":
      return tr("voiceRegConfirmMobile", params);
    case "final_confirmation":
      return tr("voiceRegAskFinalConfirm", params);
    default:
      return "";
  }
}
