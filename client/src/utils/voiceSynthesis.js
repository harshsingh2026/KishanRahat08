/**
 * Phase 4 — Voice synthesis (Text-to-Speech) for the KisanRahat voice agent.
 *
 * Wraps the browser Web Speech Synthesis API (window.speechSynthesis) to speak
 * assistant responses aloud in the farmer's selected language.
 *
 * Modular and defensive:
 *  - Returns a status instead of throwing if speechSynthesis is unsupported.
 *  - Prefers a matching browser voice for the requested language code, but
 *    falls back to the default voice if none match — never crashes.
 *  - Cancels any in-progress utterance before starting a new one so multiple
 *    responses never overlap.
 */

/**
 * @returns {boolean} true if the browser supports speech synthesis.
 */
export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Best-effort pick of a voice that matches the requested language code.
 * Prefers an exact match (e.g. "hi-IN"), then any voice whose lang starts with
 * the base language ("hi"). Falls back to the first (default) voice.
 *
 * @param {string} lang  e.g. "hi", "hi-IN", "en", "or-IN"
 * @returns {SpeechSynthesisVoice|null}
 */
export function pickVoice(lang) {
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
    if (lang && vLang === normalize(lang)) {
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
 * @param {string} lang   Optional BCP-47-ish language code ("hi", "en", "or-IN").
 * @returns {{supported: boolean, spoken: boolean}} status of the attempt.
 */
export function speak(text, lang = "en") {
  if (!isSpeechSupported() || !text) {
    return { supported: false, spoken: false };
  }
  const synth = window.speechSynthesis;

  // Avoid overlapping utterances from a previous response.
  try {
    synth.cancel();
  } catch {
    /* ignore */
  }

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

  synth.speak(utterance);
  return { supported: true, spoken: true };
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
  } catch {
    /* ignore */
  }
}

/**
 * Speak `text` and invoke a callback once the utterance finishes.
 *
 * This is the sequence-aware variant used by the conversational registration
 * flow so the microphone only starts AFTER the assistant finishes speaking.
 *
 * @param {string} text      The text to speak.
 * @param {string} lang      Optional language code ("hi", "en", "or-IN").
 * @param {object} [callbacks] { onend, onstart, onerror } called at those points.
 * @returns {{supported: boolean}} whether synthesis is available.
 */
export function say(text, lang = "en", callbacks = {}) {
  if (!isSpeechSupported() || !text) {
    // Nothing to speak; treat as finished so the caller can continue.
    if (callbacks.onend) {
      try {
        callbacks.onend();
      } catch {
        /* ignore */
      }
    }
    return { supported: false };
  }
  const synth = window.speechSynthesis;

  // Avoid overlapping utterances from a previous response.
  try {
    synth.cancel();
  } catch {
    /* ignore */
  }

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

  if (callbacks.onstart) {
    utterance.onstart = () => {
      try {
        callbacks.onstart();
      } catch {
        /* ignore */
      }
    };
  }
  if (callbacks.onend) {
    utterance.onend = () => {
      try {
        callbacks.onend();
      } catch {
        /* ignore */
      }
    };
  }
  if (callbacks.onerror) {
    utterance.onerror = (event) => {
      try {
        const isInterrupt =
          event && (event.error === "interrupted" || event.error === "cancelled");
        // When speech is interrupted/cancelled by our own synth.cancel(), the
        // utterance will also deliver onend — call onerror only, never both,
        // so the caller's sequencing callback fires exactly once.
        if (isInterrupt) {
          if (callbacks.onend) {
            callbacks.onend();
          }
          return;
        }
        callbacks.onerror(event);
        if (callbacks.onend) {
          callbacks.onend();
        }
      } catch {
        /* ignore */
      }
    };
  }

  synth.speak(utterance);
  return { supported: true };
}
