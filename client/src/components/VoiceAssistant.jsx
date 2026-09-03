import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { VoiceAgentSession } from "../utils/voiceAgentEngine.js";
import { stopSpeaking, say, isSpeechSupported } from "../utils/voiceSynthesis.js";

const RECOGNITION_LANG = {
  hi: "hi-IN",
  en: "en-IN",
  or: "or-IN",
  mr: "mr-IN",
};

const GREETING_PROMPTS = {
  en: "How can I help you today? Please speak your command.",
  hi: "नमस्ते! मैं आपकी क्या सहायता कर सकता हूँ? कृपया अपनी फसल या प्रश्न बोलें।",
  or: "ନମସ୍କାର, ମୁଁ ଆପଣଙ୍କୁ କିପରି ସାହାଯ୍ୟ କରିପାରିବି? ଦୟାକରି କୁହନ୍ତୁ।",
  mr: "नमस्कार, मी तुम्हाला कशी मदत करू शकतो? कृपया आपला प्रश्न विचारा.",
};

const VOICE_LANGS = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी (Hindi)" },
  { code: "or", label: "ଓଡ଼ିଆ (Odia)" },
  { code: "mr", label: "मराठी (Marathi)" },
];

export default function VoiceAssistant({ onTranscript }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const recognitionRef = useRef(null);
  const voiceLangRef = useRef("hi");
  const sessionRef = useRef(new VoiceAgentSession(language || "hi"));
  
  const [supported, setSupported] = useState(true);
  const [voiceLang, setVoiceLang] = useState(language || "hi");
  const [state, setState] = useState("ready"); // ready | speaking_prompt | listening | processing | error
  const [errorMessage, setErrorMessage] = useState("");
  const [transcript, setTranscript] = useState("");
  const [manualText, setManualText] = useState("");
  const [history, setHistory] = useState([]);
  const [activeSlots, setActiveSlots] = useState({});
  const [agentState, setAgentState] = useState("idle");

  const synthSupportedRef = useRef(isSpeechSupported());
  const chatEndRef = useRef(null);

  // Sync language with session
  useEffect(() => {
    voiceLangRef.current = voiceLang;
    sessionRef.current.setLanguage(voiceLang);
    if (recognitionRef.current) {
      recognitionRef.current.lang = RECOGNITION_LANG[voiceLang] || "hi-IN";
    }
  }, [voiceLang]);

  // Scroll to bottom of chat history when updated
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [history]);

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

  const navigateToSection = (sectionId) => {
    if (!sectionId) return;
    try {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (_) {}
  };

  const getRecognition = useCallback(() => {
    if (recognitionRef.current) return recognitionRef.current;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return null;
    }
    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = RECOGNITION_LANG[voiceLangRef.current] || "hi-IN";

    rec.onstart = () => {
      setState("listening");
      setErrorMessage("");
    };

    rec.onend = () => {
      setState((prev) => (prev === "listening" ? "ready" : prev));
    };

    rec.onerror = (event) => {
      if (event.error === "no-speech") {
        setState("error");
        setErrorMessage("No speech detected. Tap Try Again or type your question.");
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setState("error");
        setErrorMessage("Microphone permission denied.");
        return;
      }
      if (event.error === "aborted") {
        setState("ready");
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
        handleUserSpeech(text);
      } else if (interim) {
        setTranscript(interim);
      }
    };

    recognitionRef.current = rec;
    return rec;
  }, [onTranscript]);

  const startListening = useCallback(() => {
    const rec = getRecognition();
    if (!rec) return;

    setState("listening");
    setTranscript("");
    setErrorMessage("");

    try { rec.abort(); } catch (_) {}
    try {
      rec.lang = RECOGNITION_LANG[voiceLangRef.current] || "hi-IN";
      rec.start();
    } catch (err) {
      setTimeout(() => {
        try { rec.start(); } catch (e) {
          setState("error");
          setErrorMessage("Could not start microphone.");
        }
      }, 100);
    }
  }, [getRecognition]);

  const handleMicClick = () => {
    if (state === "listening" || state === "speaking_prompt") {
      stopSpeaking();
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch (_) {}
      }
      setState("ready");
      return;
    }

    const promptText = GREETING_PROMPTS[voiceLang] || GREETING_PROMPTS.en;
    setState("speaking_prompt");
    setErrorMessage("");

    if (synthSupportedRef.current) {
      say(promptText, voiceLang, {
        onend: () => startListening(),
        onerror: () => startListening(),
      });
    } else {
      startListening();
    }
  };

  const handleUserSpeech = async (text) => {
    if (!text || !text.trim()) return;
    setState("processing");

    const session = sessionRef.current;
    const res = await session.processInput(text, voiceLangRef.current);

    setHistory([...session.transcriptHistory]);
    setActiveSlots({ ...session.slots });
    setAgentState(session.state);

    if (res.uiAction?.navigate) {
      navigate(res.uiAction.navigate);
    }

    if (res.uiAction?.scrollSection) {
      navigateToSection(res.uiAction.scrollSection);
    }

    if (res.prompt) {
      setState("speaking_prompt");
      if (synthSupportedRef.current) {
        say(res.prompt, voiceLangRef.current, {
          onend: () => {
            if (res.shouldListen) {
              startListening();
            } else {
              setState("ready");
            }
          },
          onerror: () => {
            if (res.shouldListen) startListening();
            else setState("ready");
          },
        });
      } else {
        if (res.shouldListen) startListening();
        else setState("ready");
      }
    } else {
      setState("ready");
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    const text = manualText.trim();
    setManualText("");
    setTranscript(text);
    handleUserSpeech(text);
  };

  const resetAgent = () => {
    stopSpeaking();
    sessionRef.current.reset();
    setHistory([]);
    setActiveSlots({});
    setAgentState("idle");
    setState("ready");
  };

  if (!supported) {
    return (
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">🎙️</span>
          <h2>Action Voice Agent</h2>
        </div>
        <div className="voice-card">
          <p className="card-desc">Speech recognition not supported in this browser.</p>
        </div>
      </section>
    );
  }

  const isListening = state === "listening";
  const isSpeaking = state === "speaking_prompt";
  const isProcessing = state === "processing";

  return (
    <section className="dash-section">
      <div className="dash-section-head">
        <span className="dash-section-icon" aria-hidden="true">🤖</span>
        <h2>Action-Driven Voice Agent</h2>
        {history.length > 0 && (
          <button type="button" className="btn btn-outline" onClick={resetAgent} style={{ marginLeft: "auto", fontSize: "12px", padding: "4px 10px" }}>
            🔄 Reset Conversation
          </button>
        )}
      </div>

      <div className="voice-card">
        {/* Language selector & mic control header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", gap: "12px", marginBottom: "12px" }}>
          <label className="field voice-field" style={{ flex: 1, margin: 0 }}>
            <span className="field-label" style={{ fontSize: "12px" }}>Language / भाषा</span>
            <select
              className="field-input"
              value={voiceLang}
              onChange={(e) => setVoiceLang(e.target.value)}
              disabled={isListening || isSpeaking || isProcessing}
            >
              {VOICE_LANGS.map((lang) => (
                <option key={lang.code} value={lang.code}>{lang.label}</option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className={`voice-mic${isListening ? " is-listening" : ""}${isSpeaking ? " is-speaking" : ""}`}
            onClick={handleMicClick}
            style={{ width: "54px", height: "54px", fontSize: "24px", flexShrink: 0 }}
          >
            {isListening ? "🔴" : isSpeaking ? "🔊" : "🎙️"}
          </button>
        </div>

        {/* Status bar */}
        <div style={{ textAlign: "center", margin: "6px 0 14px 0" }}>
          <span className={`voice-status${state === "error" ? " is-error" : ""}`}>
            {state === "error" ? (errorMessage || "Mic Error")
              : isSpeaking ? "🔊 Agent is speaking..."
              : isListening ? "🔴 Listening... Speak now!"
              : isProcessing ? "⏳ Agent processing action..."
              : "🎙️ Tap mic or speak a command (e.g., 'Sell 50 kg wheat')"}
          </span>
        </div>

        {/* Slot Progress Indicator when collecting slots */}
        {agentState !== "idle" && Object.keys(activeSlots).length > 0 && (
          <div style={{ background: "#e8f5e9", border: "1px dashed #43a047", padding: "8px 12px", borderRadius: "8px", width: "100%", marginBottom: "12px", fontSize: "13px" }}>
            <strong style={{ color: "#2e7d32" }}>Collected Details:</strong>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "4px" }}>
              {activeSlots.cropName && <span>🌾 <strong>Crop:</strong> {activeSlots.cropName}</span>}
              {activeSlots.quantity && <span>⚖️ <strong>Qty:</strong> {activeSlots.quantity} {activeSlots.unit}</span>}
              {activeSlots.expectedPrice && <span>💰 <strong>Price:</strong> ₹{activeSlots.expectedPrice}</span>}
              {activeSlots.harvestDate && <span>📅 <strong>Date:</strong> {activeSlots.harvestDate}</span>}
            </div>
          </div>
        )}

        {/* Conversation Transcript History */}
        {history.length > 0 && (
          <div style={{ background: "#f8f9fa", border: "1px solid #e0e0e0", borderRadius: "10px", padding: "12px", width: "100%", maxHeight: "260px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px" }}>
            {history.map((item, idx) => (
              <div key={idx} style={{ alignSelf: item.sender === "user" ? "flex-end" : "flex-start", maxWidth: "82%", background: item.sender === "user" ? "#1b5e20" : "#ffffff", color: item.sender === "user" ? "#ffffff" : "#212121", padding: "8px 14px", borderRadius: item.sender === "user" ? "14px 14px 2px 14px" : "14px 14px 14px 2px", boxShadow: "0 1px 3px rgba(0,0,0,0.1)", fontSize: "14px", lineHeight: "1.4" }}>
                <span style={{ fontWeight: "700", display: "block", fontSize: "11px", opacity: 0.8, marginBottom: "2px" }}>
                  {item.sender === "user" ? "👨‍🌾 You" : "🤖 Voice Agent"}
                </span>
                {item.text}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {/* Text Input Fallback */}
        <form onSubmit={handleManualSubmit} style={{ display: "flex", gap: "8px", width: "100%" }}>
          <input
            type="text"
            className="field-input"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder="Type command or answer (e.g. 'Sell 50 kg wheat at 2500')..."
            disabled={isProcessing}
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn btn-primary" disabled={isProcessing || !manualText.trim()}>
            Send
          </button>
        </form>
      </div>
    </section>
  );
}
