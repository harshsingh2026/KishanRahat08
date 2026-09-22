import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { getToken } from "../api/auth.js";
import { VoiceAgentSession, shouldDropUtterance } from "../utils/voiceAgentEngine.js";
import { stopSpeaking, say, isSpeechSupported, unlockSpeechSynthesis } from "../utils/voiceSynthesis.js";
import { generateAnnouncementText, isVoiceNotificationEnabled } from "../utils/notificationVoiceAnnouncer.js";
import { getSpeechLocale } from "../utils/languageDetector.js";

const RECOGNITION_LANG = {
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

const VOICE_LANGS = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी (Hindi)" },
  { code: "hinglish", label: "Hinglish" },
  { code: "or", label: "ଓଡ଼ିଆ (Odia)" },
  { code: "bn", label: "বাংলা (Bengali)" },
  { code: "mr", label: "मराठी (Marathi)" },
  { code: "ta", label: "தமிழ் (Tamil)" },
  { code: "te", label: "తెలుగు (Telugu)" },
  { code: "gu", label: "ગુજરાતી (Gujarati)" },
  { code: "pa", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "kn", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml", label: "മലയാളം (Malayalam)" },
];

export default function VoiceAssistant({ onTranscript, floating = true }) {
  const { language } = useLanguage();
  const { user } = useAuth();
  const voiceContext = useVoiceContext();
  const navigate = useNavigate();
  const location = useLocation();

  // Strict Farmer Dashboard Route & Authentication Check
  const isFarmerRoute = location.pathname === "/farmer" || location.pathname === "/farmer/dashboard";
  const hasFarmerRole = Boolean(
    user &&
    (user.role === "farmer" || (Array.isArray(user.roles) && user.roles.includes("farmer")))
  );
  const isFarmerDashboard = isFarmerRoute && hasFarmerRole && Boolean(getToken());

  const recognitionRef = useRef(null);
  const voiceLangRef = useRef(language || "hi");
  const sessionRef = useRef(new VoiceAgentSession(language || "hi"));

  const [isOpen, setIsOpen] = useState(!floating);
  const [supported, setSupported] = useState(true);
  const [voiceLang, setVoiceLang] = useState(language || "hi");
  const [detectedLangDisplay, setDetectedLangDisplay] = useState(language || "hi");
  const [state, setState] = useState("ready"); // ready | speaking_prompt | listening | processing | error
  const [errorMessage, setErrorMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [manualText, setManualText] = useState("");
  const [history, setHistory] = useState([]);
  const [activeSlots, setActiveSlots] = useState({});
  const [agentState, setAgentState] = useState("idle");

  const synthSupportedRef = useRef(isSpeechSupported());
  const chatEndRef = useRef(null);
  const isProcessingRef = useRef(false);
  const lastProcessedRef = useRef({ text: "", time: 0 });

  // Early return: Completely unmount/prevent rendering outside FARMER_DASHBOARD
  if (!isFarmerDashboard) {
    return null;
  }

  // Sync app-wide language
  useEffect(() => {
    if (language && RECOGNITION_LANG[language]) {
      setVoiceLang(language);
    }
  }, [language]);

  // Sync language with session
  useEffect(() => {
    voiceLangRef.current = voiceLang;
    sessionRef.current.setLanguage(voiceLang);
    if (recognitionRef.current) {
      recognitionRef.current.lang = RECOGNITION_LANG[voiceLang] || "hi-IN";
    }
  }, [voiceLang]);

  // Keep VoiceActionContext in sync with the session engine
  useEffect(() => {
    if (voiceContext) {
      sessionRef.current.setContext({
        currentRoute: voiceContext.currentRoute,
        currentSection: voiceContext.currentSection,
        currentPage: voiceContext.currentPage,
        currentSelection: voiceContext.currentSelection,
        currentFilters: voiceContext.currentFilters,
        availableItems: voiceContext.availableItems,
        sectionActions: voiceContext.sectionActions,
        navigate: voiceContext.navigate,
      });
    }
  }, [
    voiceContext?.currentRoute,
    voiceContext?.currentSection,
    voiceContext?.currentPage,
    voiceContext?.currentSelection,
    voiceContext?.currentFilters,
    voiceContext?.availableItems,
    voiceContext?.sectionActions,
    voiceContext?.navigate,
  ]);

  // Scroll to bottom of chat history when updated
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [history]);

  // Listen for openVoiceAssistant external trigger
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
      setTimeout(() => {
        const btn = document.getElementById("btn-voice-mic-main");
        if (btn) btn.click();
      }, 200);
    };
    window.addEventListener("openVoiceAssistant", handleOpen);
    return () => window.removeEventListener("openVoiceAssistant", handleOpen);
  }, []);

  // Listen for kisanrahat_speak_notification trigger from notification click
  const lastClickedNotifRef = useRef({ id: null, time: 0 });

  useEffect(() => {
    const handleSpeakNotification = (event) => {
      const notif = event.detail?.notification;
      if (!notif) return;

      const notifId = String(notif._id || notif.id || "");
      const now = Date.now();

      // Prevent rapid duplicate trigger if clicked repeatedly within 1.5 seconds
      if (lastClickedNotifRef.current.id === notifId && now - lastClickedNotifRef.current.time < 1500) {
        return;
      }
      lastClickedNotifRef.current = { id: notifId, time: now };

      // 1. Open the Voice Assistant modal automatically
      setIsOpen(true);

      // 2. Generate natural announcement in active language
      const announcement = generateAnnouncementText(notif, voiceLangRef.current || "hi");
      const displayText = announcement || notif.message || notif.title;

      // 3. Append to conversation history as assistant message
      setHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          text: displayText,
          notification: notif,
          timestamp: new Date(),
        },
      ]);

      // 4. Update session context with the notification entity so follow-up commands work ("show this order", "delivery details", etc.)
      const cropExtract = notif.message?.match(/(Wheat|Tomato|Potato|Onion|Rice|Paddy|Soybean|Mustard|Mango|Cotton|Maize|Chana|Gram|Sugarcane|Apple|Banana|Ginger|Garlic|गेहूं|गेहूँ|टमाटर|आलू|प्याज|धान|चावल|सरसों|सोयाबीन|आम|कपास|मक्का|चना|गन्ना|केला|अदरक|लहसुन)/i)?.[1];
      const refId = notif.referenceId || notif.relatedOrderId || notif.relatedBookingId || notif._id;

      if (sessionRef.current) {
        sessionRef.current.setContext({
          ...sessionRef.current.context,
          currentSelection: {
            id: refId,
            orderId: refId,
            cropName: cropExtract || "produce",
            type: notif.type,
            targetFeature: notif.targetFeature,
          },
          currentEntity: notif,
        });
      }

      if (voiceContext?.setSelectedEntity) {
        voiceContext.setSelectedEntity({
          id: refId,
          orderId: refId,
          type: notif.type,
          cropName: cropExtract || "produce",
          targetFeature: notif.targetFeature,
          ...notif,
        });
      }

      // 5. If Voice is enabled, speak the announcement aloud using existing TTS
      if (isVoiceNotificationEnabled() && isSpeechSupported()) {
        setState("speaking_prompt");
        unlockSpeechSynthesis();
        say(displayText, voiceLangRef.current, {
          onend: () => {
            setState("ready");
          },
          onerror: () => {
            setState("ready");
          },
        });
      } else {
        setState("ready");
      }
    };

    window.addEventListener("kisanrahat_speak_notification", handleSpeakNotification);
    return () => window.removeEventListener("kisanrahat_speak_notification", handleSpeakNotification);
  }, [voiceContext]);

  // Escape key closes Voice Assistant on desktop
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && isOpen) {
        handleClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        try {
          recognitionRef.current.abort();
        } catch (_) {}
      }
      stopSpeaking();
    };
  }, []);

  function isSecureContextOrLocal() {
    if (typeof window === "undefined") return false;
    if (window.isSecureContext) return true;
    if (window.location.protocol === "https:" || window.location.protocol === "file:") return true;
    const host = (window.location.hostname || "").toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      host === "::1" ||
      host.endsWith(".localhost")
    );
  }

  const navigateToSection = (sectionId) => {
    if (!sectionId) return;
    try {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (_) {}
  };

  const getRecognition = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch (_) {}
    }

    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = getSpeechLocale(voiceLangRef.current);

    rec.onstart = () => {
      setState("listening");
      setErrorMessage("");
    };

    rec.onend = () => {
      setState((prev) => (prev === "listening" ? "ready" : prev));
    };

    rec.onerror = (event) => {
      console.warn("SpeechRecognition error:", event.error);
      if (event.error === "no-speech") {
        setState("error");
        setErrorMessage("No speech detected. Tap the mic to speak or type your command.");
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setState("error");
        if (!isSecureContextOrLocal()) {
          setErrorMessage(
            "Microphone requires a secure connection (HTTPS) or localhost. Please open http://localhost:5175/ in your browser or use the text box."
          );
        } else {
          setErrorMessage(
            "Microphone permission was denied. Please allow microphone access in your browser address bar and tap the mic again."
          );
        }
        return;
      }
      if (event.error === "aborted") {
        setState("ready");
        return;
      }
      if (event.error === "network") {
        setState("error");
        setErrorMessage("Speech recognition network error. Please check your connection or use the text box below.");
        return;
      }
      setState("error");
      setErrorMessage(`Microphone error: ${event.error}`);
    };

    rec.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) final += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (final) {
        const text = final.trim();
        setTranscript(text);
        if (onTranscript) onTranscript(text);
        handleUserSpeech(text, true);
      } else if (interim) {
        setTranscript(interim);
      }
    };

    recognitionRef.current = rec;
    return rec;
  }, [onTranscript]);

  const startListening = useCallback(() => {
    stopSpeaking();
    const rec = getRecognition();
    if (!rec) return;

    setState("listening");
    setTranscript("");
    setErrorMessage("");

    try {
      rec.start();
    } catch (err) {
      console.warn("rec.start error:", err);
      if (err.name !== "InvalidStateError") {
        setState("error");
        setErrorMessage("Could not start microphone. Please tap the mic button again.");
      }
    }
  }, [getRecognition]);

  const handleMicClick = async () => {
    if (state === "listening" || state === "speaking_prompt") {
      stopSpeaking();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (_) {}
      }
      setState("ready");
      return;
    }

    setErrorMessage("");

    if (!isSecureContextOrLocal()) {
      setState("error");
      setErrorMessage(
        "Microphone requires a secure connection (HTTPS) or localhost. Please open http://localhost:5175/ in your browser or use the text box below."
      );
      return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR && !navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setErrorMessage("Speech recognition is not supported in this browser. Please use Chrome/Edge or the text box below.");
      return;
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch (err) {
        console.warn("getUserMedia error:", err.name, err.message);
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          setState("error");
          setErrorMessage("Microphone permission denied. Allow mic access in your browser bar and tap again.");
          return;
        }
      }
    }

    startListening();
  };

  const handleUserSpeech = async (text, fromVoice = false) => {
    if (!text || !text.trim()) return;
    const clean = text.trim();

    const now = Date.now();
    if (
      isProcessingRef.current ||
      shouldDropUtterance({
        fromVoice,
        text: clean,
        lastText: lastProcessedRef.current.text,
        time: lastProcessedRef.current.time,
        now,
      })
    ) {
      return;
    }

    isProcessingRef.current = true;
    lastProcessedRef.current = { text: clean, time: now };
    setState("processing");

    try {
      const session = sessionRef.current;
      const res = await session.processInput(clean, voiceLangRef.current);

      setHistory([...session.transcriptHistory]);
      setActiveSlots({ ...session.slots });
      setAgentState(session.state);

      if (res.uiAction) {
        // Execute universal action against global context
        if (voiceContext?.executeUniversalAction && res.uiAction.universalAction) {
          voiceContext.executeUniversalAction(res.uiAction.universalAction);
        }

        if (res.uiAction.feature) {
          window.dispatchEvent(new CustomEvent("openFarmerFeature", { detail: { feature: res.uiAction.feature } }));
        }

        if (res.uiAction.navigate) {
          const currentPath = (location?.pathname || "/").replace(/\/+$/, "") || "/";
          const targetPath = res.uiAction.navigate.split("#")[0].split("?")[0].replace(/\/+$/, "") || "/";
          const isDashboardHashNav = res.uiAction.navigate.startsWith("/farmer/dashboard#");

          if (!isDashboardHashNav && currentPath !== targetPath) {
            navigate(res.uiAction.navigate);
          }
        }

        if (res.uiAction.scrollSection) {
          navigateToSection(res.uiAction.scrollSection);
        }
      }

      if (res.prompt) {
        setState("speaking_prompt");
        if (synthSupportedRef.current) {
          say(res.prompt, voiceLangRef.current, {
            onend: () => {
              if (fromVoice && res.shouldListen) {
                startListening();
              } else {
                setState("ready");
              }
            },
            onerror: () => {
              if (fromVoice && res.shouldListen) startListening();
              else setState("ready");
            },
          });
        } else {
          if (fromVoice && res.shouldListen) startListening();
          else setState("ready");
        }
      } else {
        setState("ready");
      }
    } catch (err) {
      console.error("Voice processing error:", err);
      setState("error");
      setErrorMessage("Could not process voice command. Please try again.");
    } finally {
      isProcessingRef.current = false;
      setTranscript("");
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    const txt = manualText.trim();
    setManualText("");
    handleUserSpeech(txt, false);
  };

  const handleQuickChip = (commandText) => {
    handleUserSpeech(commandText, false);
  };

  const handleClose = () => {
    stopSpeaking();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (_) {}
    }
    setState("ready");
    setIsOpen(false);
  };

  const handleReset = () => {
    stopSpeaking();
    sessionRef.current.reset();
    setHistory([]);
    setActiveSlots({});
    setAgentState("idle");
    setState("ready");
    setErrorMessage("");
    setTranscript("");
  };

  return (
    <div
      className={`voice-assistant-container ${floating ? "voice-assistant-floating" : "voice-assistant-inline"}`}
      style={
        floating
          ? {
              position: "fixed",
              bottom: "24px",
              right: "24px",
              zIndex: 9999,
              fontFamily: "system-ui, -apple-system, sans-serif",
            }
          : {}
      }
    >
      {/* Floating Action Trigger Button */}
      {floating && !isOpen && (
        <button
          type="button"
          id="btn-open-voice-agent"
          onClick={() => {
            setIsOpen(true);
            setTimeout(() => handleMicClick(), 150);
          }}
          style={{
            width: "60px",
            height: "60px",
            borderRadius: "50%",
            background: state === "listening" ? "#ef4444" : "linear-gradient(135deg, #16a34a, #15803d)",
            color: "#ffffff",
            border: "none",
            boxShadow: "0 8px 24px rgba(22, 163, 74, 0.4)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "26px",
            transition: "all 0.25s ease",
            animation: state === "listening" ? "pulse 1.5s infinite" : "none",
          }}
          title="KisanRahat Multilingual Voice Assistant (Tap to Speak)"
        >
          {state === "listening" ? "🎙️" : "🎤"}
        </button>
      )}

      {/* Floating or Embedded Card Window */}
      {(isOpen || !floating) && (
        <div
          className="voice-assistant-card"
          style={{
            width: floating ? "380px" : "100%",
            maxWidth: "calc(100vw - 32px)",
            maxHeight: floating ? "560px" : "auto",
            display: "flex",
            flexDirection: "column",
            background: "#ffffff",
            borderRadius: "16px",
            boxShadow: floating ? "0 12px 40px rgba(0, 0, 0, 0.2)" : "0 4px 16px rgba(0, 0, 0, 0.08)",
            border: "1.5px solid #e2e8f0",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: "12px 14px",
              background: "linear-gradient(135deg, #166534 0%, #15803d 100%)",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: "20px", flexShrink: 0 }}>🎤</span>
              <div style={{ minWidth: 0, overflow: "hidden" }}>
                <strong style={{ fontSize: "13px", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  KisanRahat Voice AI
                </strong>
                <span style={{ fontSize: "10.5px", opacity: 0.9, display: "block", whiteSpace: "nowrap" }}>
                  📍 {voiceContext?.currentSection ? voiceContext.currentSection.toUpperCase() : "FARMER"}
                </span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              {/* Language Selector */}
              <select
                id="voice-lang-select"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                style={{
                  fontSize: "11.5px",
                  padding: "4px 6px",
                  borderRadius: "6px",
                  border: "none",
                  background: "rgba(255, 255, 255, 0.22)",
                  color: "#ffffff",
                  cursor: "pointer",
                  maxWidth: "105px",
                }}
              >
                {VOICE_LANGS.map((vl) => (
                  <option key={vl.code} value={vl.code} style={{ color: "#1e293b", background: "#ffffff" }}>
                    {vl.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                id="btn-voice-reset"
                onClick={handleReset}
                title="Reset Conversation"
                aria-label="Reset Conversation"
                style={{
                  background: "rgba(255, 255, 255, 0.2)",
                  border: "none",
                  color: "#ffffff",
                  cursor: "pointer",
                  fontSize: "13px",
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 0,
                  transition: "background 0.15s ease",
                }}
              >
                🔄
              </button>

              <button
                type="button"
                id="btn-close-voice-agent"
                className="btn-voice-close"
                onClick={handleClose}
                title="Close Voice Assistant"
                aria-label="Close Voice Assistant"
                style={{
                  background: "rgba(255, 255, 255, 0.28)",
                  border: "none",
                  color: "#ffffff",
                  cursor: "pointer",
                  fontSize: "15px",
                  fontWeight: "900",
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 0,
                  transition: "all 0.15s ease",
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Quick Action Chips */}
          <div
            style={{
              display: "flex",
              gap: "6px",
              padding: "8px 12px",
              background: "#f8fafc",
              borderBottom: "1px solid #e2e8f0",
              overflowX: "auto",
              whiteSpace: "nowrap",
            }}
          >
            {[
              { label: "🚚 Logistics", cmd: "Logistics kholo" },
              { label: "🛒 Market", cmd: "Marketplace kholo" },
              { label: "🌾 My Crops", cmd: "Meri fasal dikhao" },
              { label: "📦 Orders", cmd: "Mere orders dikhao" },
              { label: "🚛 Trucks", cmd: "Available vehicles dikhao" },
              { label: "💰 Prices", cmd: "Tamatar mandi bhav" },
            ].map((chip, idx) => (
              <button
                key={idx}
                type="button"
                className="btn-chip"
                onClick={() => handleQuickChip(chip.cmd)}
                style={{
                  fontSize: "11px",
                  padding: "4px 10px",
                  borderRadius: "12px",
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  color: "#334155",
                  cursor: "pointer",
                  fontWeight: 500,
                  flexShrink: 0,
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Chat Transcript Window */}
          <div
            className="voice-chat-history"
            style={{
              flex: 1,
              height: floating ? "260px" : "300px",
              overflowY: "auto",
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              background: "#ffffff",
            }}
          >
            {history.length === 0 && (
              <div style={{ textAlign: "center", color: "#64748b", margin: "auto", padding: "16px 8px" }}>
                <p style={{ margin: "0 0 6px 0", fontSize: "14px", fontWeight: 600, color: "#1e293b" }}>
                  Speak or type in any language:
                </p>
                <span style={{ fontSize: "12px", display: "block", color: "#64748b" }}>
                  • "Logistics kholo" / "Open logistics"
                </span>
                <span style={{ fontSize: "12px", display: "block", color: "#64748b" }}>
                  • "Available vehicles dikhao aur truck select karo"
                </span>
                <span style={{ fontSize: "12px", display: "block", color: "#64748b" }}>
                  • "Marketplace kholo" / "Meri fasal dikhao"
                </span>
              </div>
            )}

            {history.map((msg, index) => (
              <div
                key={index}
                style={{
                  alignSelf: msg.sender === "user" ? "flex-end" : "flex-start",
                  maxWidth: "85%",
                  padding: "8px 12px",
                  borderRadius: msg.sender === "user" ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                  background: msg.sender === "user" ? "#16a34a" : "#f1f5f9",
                  color: msg.sender === "user" ? "#ffffff" : "#1e293b",
                  fontSize: "13px",
                  lineHeight: "1.4",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                }}
              >
                {msg.text}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Status Message */}
          {state !== "ready" && (
            <div
              style={{
                padding: "6px 14px",
                fontSize: "11px",
                fontWeight: 600,
                background:
                  state === "listening"
                    ? "#fee2e2"
                    : state === "speaking_prompt"
                    ? "#dcfce7"
                    : state === "processing"
                    ? "#e0f2fe"
                    : "#fef3c7",
                color:
                  state === "listening"
                    ? "#b91c1c"
                    : state === "speaking_prompt"
                    ? "#15803d"
                    : state === "processing"
                    ? "#0369a1"
                    : "#b45309",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <span>{state === "listening" ? "🔴" : state === "speaking_prompt" ? "🔊" : "⏳"}</span>
              <span>
                {state === "listening"
                  ? "Listening... Speak in Hindi, English, Hinglish, Odia, Bengali..."
                  : state === "speaking_prompt"
                  ? "Speaking response..."
                  : state === "processing"
                  ? "Executing action..."
                  : ""}
              </span>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div
              style={{
                padding: "6px 14px",
                fontSize: "11px",
                background: "#fef2f2",
                color: "#dc2626",
                borderTop: "1px solid #fecaca",
              }}
            >
              {errorMessage}
            </div>
          )}

          {/* Bottom Action / Input Area */}
          <div
            style={{
              padding: "10px 12px",
              background: "#f8fafc",
              borderTop: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            {/* Mic Toggle Button */}
            <button
              type="button"
              id="btn-voice-mic-main"
              onClick={handleMicClick}
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "50%",
                background: state === "listening" ? "#ef4444" : "#16a34a",
                color: "#ffffff",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "18px",
                flexShrink: 0,
                transition: "transform 0.15s ease",
              }}
              title="Click to speak"
            >
              {state === "listening" ? "⏹️" : "🎤"}
            </button>

            {/* Typed Input Fallback */}
            <form onSubmit={handleManualSubmit} style={{ flex: 1, display: "flex", gap: "6px" }}>
              <input
                type="text"
                id="voice-manual-input"
                placeholder={transcript ? transcript : "Type or speak command..."}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: "20px",
                  border: "1px solid #cbd5e1",
                  fontSize: "13px",
                  outline: "none",
                }}
              />
              <button
                type="submit"
                id="btn-voice-send"
                style={{
                  padding: "8px 14px",
                  borderRadius: "20px",
                  background: "#16a34a",
                  color: "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
