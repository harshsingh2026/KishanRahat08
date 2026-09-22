/**
 * Voice synthesis (Text-to-Speech) for KisanRahat.
 *
 * Wraps browser Web Speech Synthesis API (window.speechSynthesis) to speak
 * assistant responses and notifications aloud in the user's selected language.
 */

/**
 * @returns {boolean} true if the browser supports speech synthesis.
 */
export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Unlock and warm up speech synthesis after user interaction to satisfy browser autoplay policies.
 */
export function unlockSpeechSynthesis() {
  if (!isSpeechSupported()) return;
  try {
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }
    // Eagerly trigger voice loading
    synth.getVoices();
  } catch (_) {}
}

/**
 * Best-effort pick of a voice that matches the requested language code.
 *
 * @param {string} lang  e.g. "hi", "hi-IN", "en", "or-IN"
 * @returns {SpeechSynthesisVoice|null}
 */
export function pickVoice(lang) {
  if (!isSpeechSupported()) return null;
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  if (!voices || voices.length === 0) {
    return null;
  }
  const base = String(lang || "").toLowerCase().split("-")[0];
  const normalize = (str) => String(str || "").toLowerCase();

  let exact = null;
  let prefix = null;
  for (const v of voices) {
    const vLang = normalize(v.lang);
    if (lang && (vLang === normalize(lang) || vLang.replace("_", "-") === normalize(lang))) {
      exact = v;
      break;
    }
    if (base && vLang.startsWith(base) && !prefix) {
      prefix = v;
    }
  }
  return exact || prefix || voices[0];
}

/**
 * Speak `text` aloud in the given language.
 *
 * @param {string} text   The text to speak.
 * @param {string} lang   Optional language code ("hi", "en", "or-IN").
 * @returns {{supported: boolean, spoken: boolean}}
 */
export function speak(text, lang = "en") {
  if (!isSpeechSupported() || !text) {
    return { supported: false, spoken: false };
  }
  const synth = window.speechSynthesis;

  try {
    if (synth.paused) synth.resume();
  } catch (_) {}

  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(lang);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = lang;
  }
  utterance.rate = 1;
  utterance.pitch = 1;

  try {
    synth.speak(utterance);
    return { supported: true, spoken: true };
  } catch (err) {
    return { supported: false, spoken: false };
  }
}

/**
 * Stop any in-progress speech.
 */
export function stopSpeaking() {
  if (!isSpeechSupported()) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
  } catch (_) {}
}

/**
 * Speak `text` and invoke callbacks as utterance lifecycle events fire.
 *
 * @param {string} text      The text to speak.
 * @param {string} lang      Optional language code ("hi", "en", "or-IN").
 * @param {object} [callbacks] { onend, onstart, onerror }
 * @returns {{supported: boolean}}
 */
export function say(text, lang = "en", callbacks = {}) {
  if (!isSpeechSupported() || !text) {
    if (callbacks.onend) {
      try {
        callbacks.onend();
      } catch (_) {}
    }
    return { supported: false };
  }
  const synth = window.speechSynthesis;

  try {
    if (synth.paused) {
      synth.resume();
    }
  } catch (_) {}

  const utterance = new SpeechSynthesisUtterance(text);
  const base = String(lang || "").toLowerCase().split("-")[0];
  const voice = pickVoice(lang || base);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = lang || base;
  }
  utterance.rate = 1;
  utterance.pitch = 1;

  let hasEnded = false;
  const finish = (isError = false, errEvent = null) => {
    if (hasEnded) return;
    hasEnded = true;
    if (isError && callbacks.onerror) {
      try {
        callbacks.onerror(errEvent);
      } catch (_) {}
    }
    if (callbacks.onend) {
      try {
        callbacks.onend();
      } catch (_) {}
    }
  };

  if (callbacks.onstart) {
    utterance.onstart = () => {
      try {
        callbacks.onstart();
      } catch (_) {}
    };
  }

  utterance.onend = () => {
    finish(false);
  };

  utterance.onerror = (event) => {
    const isInterrupt = event && (event.error === "interrupted" || event.error === "canceled");
    finish(!isInterrupt, event);
  };

  try {
    synth.speak(utterance);
    // Extra safety: in case browser doesn't trigger onstart immediately
    if (synth.paused) {
      synth.resume();
    }
    return { supported: true };
  } catch (err) {
    finish(true, err);
    return { supported: false };
  }
}
