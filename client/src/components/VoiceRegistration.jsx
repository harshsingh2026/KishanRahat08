import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  extractName,
  extractMobileStrict,
  extractLocation,
  extractRegistrationFields,
  digitsFromTranscript,
  RECOGNITION_LANGS
} from '../utils/voiceRegistration.js';
import { parseAffirmation } from '../utils/voiceConversation.js';
import { useLanguage } from '../context/LanguageContext.jsx';

/**
 * Voice-Guided Registration.
 *
 * Uses the centralized, free translation utility (@kishanrahat/shared `t()`)
 * driven by the app-wide LanguageContext. Changing the global language updates
 * this component's prompts, speech recognition code and text-to-speech in the
 * same selection (English / Hindi / Odia / Marathi), so the whole flow stays in
 * one language.
 *
 * The final confirmation loop reads back the captured name, mobile number and
 * location and asks the user to verify by voice ("Yes"/"No") before the form is
 * considered complete.
 */
export default function VoiceRegistration({ onExtracted, disabled }) {
  const { language, setLanguage, t } = useLanguage();

  const [status, setStatus] = useState(t("voiceRegTapStart"));
  const [currentStep, setCurrentStep] = useState(null); // 'name' | 'mobile' | 'location' | 'confirm' | 'confirmed'
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastTranscript, setLastTranscript] = useState("");
  const [capturedData, setCapturedData] = useState({ name: "", mobile: "", location: "" });

  const recognitionRef = useRef(null);
  const synthRef = useRef(typeof window !== 'undefined' ? window.speechSynthesis : null);
  const stepCallbackRef = useRef(null);
  const safetyTimeoutRef = useRef(null);

  const lang = language || "en";
  const p = { speechLang: RECOGNITION_LANGS[lang] || "en-IN" };

  // Initialize SpeechRecognition
  useEffect(() => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = RECOGNITION_LANGS[lang] || "en-IN";

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        console.log("[VoiceRegistration] Caught transcript:", transcript);
        setLastTranscript(transcript);
        setIsListening(false);

        if (stepCallbackRef.current) {
          const callback = stepCallbackRef.current;
          stepCallbackRef.current = null;
          callback(transcript);
        }
      };

      rec.onerror = (event) => {
        console.warn("[VoiceRegistration] Mic error:", event.error);
        setIsListening(false);
        if (event.error === 'no-speech') {
          setStatus(t("voiceRegMicErrorNoSpeech"));
        } else {
          setStatus(t("voiceRegMicError", { error: event.error }));
        }
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
    } else {
      setStatus(t("voiceRegUnsupportedBrowser"));
    }

    return () => {
      if (synthRef.current) synthRef.current.cancel();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (_) {}
      }
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update recognition language whenever the global language changes.
  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = RECOGNITION_LANGS[lang] || "en-IN";
    }
  }, [lang]);

  const startListeningWithCallback = useCallback((callback, customListeningText) => {
    if (!recognitionRef.current) return;
    stepCallbackRef.current = callback;
    setIsListening(true);
    setStatus(customListeningText || t("voiceRegListening"));
    try {
      recognitionRef.current.abort();
    } catch (_) {}

    try {
      recognitionRef.current.start();
    } catch (err) {
      console.log("Recognition start error:", err);
      setTimeout(() => {
        try {
          recognitionRef.current.start();
        } catch (e) {
          console.warn("Could not start recognition:", e);
        }
      }, 100);
    }
  }, [t, lang]);

  const speakAndListen = useCallback((text, nextStepCallback, customListeningText) => {
    if (!synthRef.current || !recognitionRef.current) {
      startListeningWithCallback(nextStepCallback, customListeningText);
      return;
    }

    setIsSpeaking(true);
    setIsListening(false);
    setStatus(t("voiceRegSpeaking"));
    synthRef.current.cancel();
    if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = p.speechLang;

    let hasStartedListening = false;
    const triggerListening = () => {
      if (hasStartedListening) return;
      hasStartedListening = true;
      setIsSpeaking(false);
      startListeningWithCallback(nextStepCallback, customListeningText);
    };

    utterance.onend = () => {
      triggerListening();
    };

    utterance.onerror = () => {
      triggerListening();
    };

    const estimatedDuration = Math.max(2500, text.length * 90);
    safetyTimeoutRef.current = setTimeout(() => {
      triggerListening();
    }, estimatedDuration);

    try {
      synthRef.current.speak(utterance);
    } catch (e) {
      console.warn("Speech synthesis error:", e);
      triggerListening();
    }
  }, [t, lang, p.speechLang, startListeningWithCallback]);

  // STEP 1: Ask Name
  const startConversation = () => {
    setCurrentStep('name');
    setLastTranscript("");
    const currentData = { name: "", mobile: "", location: "" };

    speakAndListen(t("voiceRegWowName"), (rawName) => {
      const multi = extractRegistrationFields(rawName);
      let parsedName = extractName(rawName) || rawName.trim();
      parsedName = parsedName.replace(/^(?:hello|hi|namaste|kem cho)\s+/i, '').trim();

      currentData.name = parsedName;
      if (multi.mobile) currentData.mobile = multi.mobile;
      if (multi.location) currentData.location = multi.location;

      setCapturedData({ ...currentData });

      // Immediately fill form field
      if (onExtracted) {
        onExtracted({
          name: parsedName,
          mobile: currentData.mobile || undefined,
          location: currentData.location || undefined,
          preferredLanguage: lang
        });
      }

      setStatus(`✅ ${t("voiceRegNameCaptured", { value: parsedName })}`);

      setTimeout(() => {
        if (currentData.mobile && currentData.location) {
          askConfirmation(currentData);
        } else if (currentData.mobile) {
          askLocation(currentData);
        } else {
          askMobile(currentData);
        }
      }, 900);
    });
  };

  // STEP 2: Ask Mobile
  const askMobile = (currentData) => {
    setCurrentStep('mobile');
    speakAndListen(t("voiceRegWowMobile"), (rawMobile) => {
      const parsedMobile = extractMobileStrict(rawMobile) || digitsFromTranscript(rawMobile) || rawMobile.replace(/\D/g, '');
      currentData.mobile = parsedMobile;
      setCapturedData({ ...currentData });

      // Immediately fill form field
      if (onExtracted) {
        onExtracted({
          name: currentData.name,
          mobile: parsedMobile,
          location: currentData.location || undefined,
          preferredLanguage: lang
        });
      }

      setStatus(`✅ ${t("voiceRegMobileCaptured", { value: parsedMobile || rawMobile })}`);

      setTimeout(() => {
        askLocation(currentData);
      }, 900);
    });
  };

  // STEP 3: Ask Location
  const askLocation = (currentData) => {
    setCurrentStep('location');
    speakAndListen(t("voiceRegWowLocation"), (rawLocation) => {
      const parsedLoc = extractLocation(rawLocation) || rawLocation.trim();
      currentData.location = parsedLoc;
      setCapturedData({ ...currentData });

      // Immediately fill form field
      if (onExtracted) {
        onExtracted({
          name: currentData.name,
          mobile: currentData.mobile,
          location: parsedLoc,
          preferredLanguage: lang
        });
      }

      setStatus(`✅ ${t("voiceRegLocationCaptured", { value: parsedLoc })}`);

      // Finally, read everything back for voice confirmation.
      setTimeout(() => {
        askConfirmation(currentData);
      }, 900);
    });
  };

  // STEP 4: Read back name + mobile + location and ask for voice confirmation.
  const askConfirmation = (currentData) => {
    setCurrentStep('confirm');

    const missing = [];
    if (!currentData.name) missing.push(t("nameLabel"));
    if (!currentData.mobile) missing.push(t("mobileLabel"));
    if (!currentData.location) missing.push(t("locationLabel"));

    let confirmSpeech;
    if (missing.length > 0) {
      confirmSpeech = t("voiceRegReadBackMissing", { label: missing.join(", ") });
    } else {
      confirmSpeech = t("voiceRegReadBack", {
        name: currentData.name,
        mobile: currentData.mobile,
        location: currentData.location,
      });
    }

    speakAndListen(
      confirmSpeech,
      (answerTranscript) => {
        const affirmation = parseAffirmation(answerTranscript, lang);
        console.log("[VoiceRegistration] Confirmation answer:", answerTranscript, "->", affirmation);

        if (affirmation === "yes") {
          handleConfirmYes();
        } else if (affirmation === "no") {
          handleConfirmNo();
        } else {
          // Unclear answer — stay in confirm mode and prompt to say Yes or No.
          setStatus(t("voiceRegReadBackUnclear", { heard: answerTranscript }));
          if (synthRef.current) {
            const askAgainUtterance = new SpeechSynthesisUtterance(t("voiceRegReadBackSayYesNo"));
            askAgainUtterance.lang = p.speechLang;
            synthRef.current.speak(askAgainUtterance);
          }
        }
      },
      t("voiceRegListeningConfirm")
    );
  };

  const handleConfirmYes = () => {
    setCurrentStep('confirmed');
    setStatus(t("voiceRegConfirmedSuccess"));
    setIsListening(false);
    setIsSpeaking(false);

    if (synthRef.current) {
      synthRef.current.cancel();
      const successUtterance = new SpeechSynthesisUtterance(t("voiceRegConfirmedSuccess"));
      successUtterance.lang = p.speechLang;
      synthRef.current.speak(successUtterance);
    }

    // Scroll to password field for user convenience
    setTimeout(() => {
      const pwdInput = document.querySelector('input[type="password"]');
      if (pwdInput) {
        pwdInput.focus();
        pwdInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 1200);
  };

  const handleConfirmNo = () => {
    setStatus(t("voiceRegRestartNotice"));
    setIsListening(false);
    setIsSpeaking(false);

    if (synthRef.current) {
      synthRef.current.cancel();
      const restartUtterance = new SpeechSynthesisUtterance(t("voiceRegRestartNotice"));
      restartUtterance.lang = p.speechLang;
      synthRef.current.speak(restartUtterance);
    }

    setTimeout(() => {
      startConversation();
    }, 1500);
  };

  // Quick single-sentence speech capture
  const handleQuickSpeak = () => {
    startListeningWithCallback((raw) => {
      const fields = extractRegistrationFields(raw);
      const digits = digitsFromTranscript(raw);
      const name = extractName(raw);
      const loc = extractLocation(raw);

      const updates = { preferredLanguage: lang };
      if (fields.name || name) updates.name = fields.name || name;
      if (fields.mobile || (digits.length === 10)) updates.mobile = fields.mobile || digits;
      if (fields.location || loc) updates.location = fields.location || loc;

      if (!updates.name && !updates.mobile && !updates.location && raw.trim()) {
        updates.name = raw.trim();
      }

      setCapturedData(prev => {
        const merged = { ...prev, ...updates };
        if (onExtracted) onExtracted(merged);
        setTimeout(() => askConfirmation(merged), 800);
        return merged;
      });

      setStatus(t("voiceRegCaught", { raw }));
    });
  };

  const handleStop = () => {
    if (synthRef.current) synthRef.current.cancel();
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch (_) {}
    }
    setIsListening(false);
    setIsSpeaking(false);
    setStatus(t("voiceRegPaused"));
  };

  return (
    <div style={{
      padding: '18px 20px',
      backgroundColor: '#f1f8e9',
      border: '2px solid #81c784',
      borderRadius: '14px',
      textAlign: 'center',
      margin: '16px 0',
      boxShadow: '0 3px 10px rgba(0,0,0,0.06)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '22px' }}>🎙️</span>
          <span style={{ fontWeight: '700', color: '#2e7d32', fontSize: '16px' }}>{t("voiceRegister")}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: '#555' }}>{t("languageLabel")}:</label>
          <select
            value={lang}
            onChange={(e) => setLanguage(e.target.value)}
            disabled={isListening || isSpeaking || disabled}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #a5d6a7',
              backgroundColor: '#fff',
              fontSize: '13px',
              fontWeight: '600',
              color: '#2e7d32',
              cursor: 'pointer'
            }}
          >
            <option value="en">English (India)</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="mr">मराठी (Marathi)</option>
            <option value="or">ଓଡ଼ିଆ (Odia)</option>
          </select>
        </div>
      </div>

      {/* Status & Live Feedback */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '1px solid #c8e6c9',
        borderRadius: '8px',
        padding: '10px 14px',
        minHeight: '48px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        margin: '10px 0'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {isSpeaking && <span style={{ color: '#1976d2', fontWeight: 'bold' }}>🔊 {status}</span>}
          {isListening && <span style={{ color: '#d32f2f', fontWeight: 'bold' }}>🔴 {status}</span>}
          {!isSpeaking && !isListening && (
            <span style={{ color: currentStep === 'confirmed' ? '#2e7d32' : '#333', fontSize: '14px', fontWeight: currentStep === 'confirmed' ? '700' : '500' }}>
              {status}
            </span>
          )}
        </div>
        {lastTranscript && (
          <div style={{ marginTop: '4px', fontSize: '12px', color: '#666', fontStyle: 'italic' }}>
            {t("voiceHeard")}: "{lastTranscript}"
          </div>
        )}
      </div>

      {/* Step Indicators */}
      {currentStep && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', margin: '10px 0', fontSize: '12px', fontWeight: '600', flexWrap: 'wrap' }}>
          <span style={{ color: capturedData.name ? '#2e7d32' : currentStep === 'name' ? '#1976d2' : '#999' }}>
            {capturedData.name ? '✓' : '1.'} {t("voiceRegNameStep", { value: capturedData.name || '...' })}
          </span>
          <span>→</span>
          <span style={{ color: capturedData.mobile ? '#2e7d32' : currentStep === 'mobile' ? '#1976d2' : '#999' }}>
            {capturedData.mobile ? '✓' : '2.'} {t("voiceRegMobileStep", { value: capturedData.mobile || '...' })}
          </span>
          <span>→</span>
          <span style={{ color: capturedData.location ? '#2e7d32' : currentStep === 'location' ? '#1976d2' : '#999' }}>
            {capturedData.location ? '✓' : '3.'} {t("voiceRegLocationStep", { value: capturedData.location || '...' })}
          </span>
          <span>→</span>
          <span style={{ color: currentStep === 'confirmed' ? '#2e7d32' : currentStep === 'confirm' ? '#e65100' : '#999' }}>
            {currentStep === 'confirmed' ? `✓ ${t("voiceRegConfirmedStep")}` : `4. ${t("voiceRegConfirmationStep")}`}
          </span>
        </div>
      )}

      {/* Confirmation Step Quick Actions */}
      {currentStep === 'confirm' && (
        <div style={{
          backgroundColor: '#fff3e0',
          border: '1px solid #ffe082',
          borderRadius: '8px',
          padding: '12px',
          margin: '10px 0',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span style={{ fontSize: '13px', fontWeight: '700', color: '#e65100' }}>
            📢 {t("voiceRegAreDetailsCorrect")}
          </span>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={() => handleConfirmYes()}
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: '700',
                backgroundColor: '#2e7d32',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer'
              }}
            >
              ✅ {t("voiceRegDetailsCorrect")}
            </button>
            <button
              type="button"
              onClick={() => handleConfirmNo()}
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: '600',
                backgroundColor: '#f44336',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer'
              }}
            >
              🔄 {t("voiceRegReenter")}
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
        {!isListening && !isSpeaking ? (
          <button
            type="button"
            onClick={startConversation}
            disabled={disabled}
            style={{
              padding: '10px 20px',
              fontSize: '14px',
              fontWeight: '600',
              backgroundColor: '#388e3c',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <span>🎙️</span> {currentStep ? t("voiceRegRestart") : t("voiceRegStartLabel")}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            style={{
              padding: '10px 18px',
              fontSize: '14px',
              fontWeight: '600',
              backgroundColor: '#e53935',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer'
            }}
          >
            ⏹️ {t("voiceRegStopLabel")}
          </button>
        )}

        <button
          type="button"
          onClick={handleQuickSpeak}
          disabled={isListening || isSpeaking || disabled}
          style={{
            padding: '10px 16px',
            fontSize: '13px',
            fontWeight: '600',
            backgroundColor: '#ffffff',
            color: '#2e7d32',
            border: '1px solid #81c784',
            borderRadius: '8px',
            cursor: 'pointer'
          }}
          title="Speak a single sentence to fill whatever you say"
        >
          ⚡ {t("voiceRegSpeakOnce")}
        </button>
      </div>
    </div>
  );
}
