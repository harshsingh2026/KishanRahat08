import { useState, useEffect, useRef } from "react";
import { askAI } from "../api/ai.js";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function CustomerCareModal({ isOpen, onClose }) {
  const { t, language } = useLanguage();
  const [aiQuery, setAiQuery] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessages, setAiMessages] = useState([
    {
      sender: "bot",
      text: "Namaste! I am your KisanRahat Customer Care Assistant. How can I help you today with crops, mandi prices, orders, or logistics?",
    },
  ]);
  const [aiError, setAiError] = useState("");
  const [showAiChat, setShowAiChat] = useState(false);

  const modalRef = useRef(null);
  const chatEndRef = useRef(null);

  // Configured contact details (from environment variables)
  const supportPhone = (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPPORT_PHONE) || "";
  const supportWhatsapp = (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPPORT_WHATSAPP) || "";
  const supportEmail = (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPPORT_EMAIL) || "";

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (showAiChat && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [aiMessages, showAiChat]);

  if (!isOpen) return null;

  const handleSendAiMessage = async (e) => {
    e.preventDefault();
    const query = aiQuery.trim();
    if (!query || aiLoading) return;

    const userMsg = { sender: "user", text: query };
    setAiMessages((prev) => [...prev, userMsg]);
    setAiQuery("");
    setAiLoading(true);
    setAiError("");

    try {
      const res = await askAI(query);
      if (res.ok && res.data?.reply) {
        setAiMessages((prev) => [
          ...prev,
          { sender: "bot", text: res.data.reply },
        ]);
      } else {
        const errorText =
          res.data?.message ||
          "Our AI assistant is currently unavailable. Please try again in a few moments.";
        setAiMessages((prev) => [
          ...prev,
          { sender: "bot", text: `⚠️ ${errorText}` },
        ]);
      }
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: "⚠️ Could not reach the AI support server. Please check your network connection.",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const openFloatingVoiceAssistant = () => {
    onClose();
    const voiceBtn = document.getElementById("btn-open-voice-agent");
    if (voiceBtn) {
      voiceBtn.click();
    }
  };

  return (
    <div
      className="kr-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        ref={modalRef}
        className="kr-complaint-modal kr-customer-care-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kr-customer-care-title"
      >
        {/* Header */}
        <div className="kr-complaint-modal-header">
          <div className="kr-complaint-modal-title-wrap">
            <span className="kr-complaint-header-icon">🎧</span>
            <div>
              <h2 id="kr-customer-care-title" className="kr-complaint-modal-title">
                Customer Care & Support
              </h2>
              <p className="kr-complaint-modal-subtitle">
                We are available 24/7 to assist you. Choose your preferred support channel.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="kr-complaint-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="kr-complaint-modal-body">
          {/* Support Channels Grid */}
          <div className="kr-care-channels-grid">
            {/* 1. 🤖 AI Help (Always Available in KishanRahat) */}
            <div className="kr-care-card kr-care-ai-card">
              <div className="kr-care-card-icon-wrap">
                <span className="kr-care-card-icon">🤖</span>
              </div>
              <div className="kr-care-card-content">
                <div className="kr-care-card-title-row">
                  <h3 className="kr-care-card-title">AI Help & Instant Assistant</h3>
                  <span className="kr-care-badge-available">24/7 Available</span>
                </div>
                <p className="kr-care-card-desc">
                  Get instant answers to your questions about mandi rates, produce listings, orders, and platform navigation.
                </p>
                <div className="kr-care-card-actions">
                  <button
                    type="button"
                    id="btn-care-ai-chat"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowAiChat((prev) => !prev)}
                  >
                    {showAiChat ? "Hide Chat" : "💬 Chat with AI"}
                  </button>
                  <button
                    type="button"
                    id="btn-care-voice-ai"
                    className="btn btn-outline btn-sm"
                    onClick={openFloatingVoiceAssistant}
                  >
                    🎤 Open Voice AI
                  </button>
                </div>
              </div>
            </div>

            {/* 2. 📞 Call Customer Care (Only if configured) */}
            {supportPhone && (
              <div className="kr-care-card">
                <div className="kr-care-card-icon-wrap">
                  <span className="kr-care-card-icon">📞</span>
                </div>
                <div className="kr-care-card-content">
                  <h3 className="kr-care-card-title">Call Customer Care</h3>
                  <p className="kr-care-card-desc">
                    Speak directly with a support representative: <strong>{supportPhone}</strong>
                  </p>
                  <div className="kr-care-card-actions">
                    <a
                      href={`tel:${supportPhone.replace(/\s+/g, "")}`}
                      id="btn-care-call"
                      className="btn btn-primary btn-sm"
                    >
                      📞 Call Now
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* 3. 💬 Chat / WhatsApp Support (Only if configured) */}
            {supportWhatsapp && (
              <div className="kr-care-card">
                <div className="kr-care-card-icon-wrap">
                  <span className="kr-care-card-icon">💬</span>
                </div>
                <div className="kr-care-card-content">
                  <h3 className="kr-care-card-title">WhatsApp Support</h3>
                  <p className="kr-care-card-desc">
                    Chat directly with our helpline on WhatsApp: <strong>{supportWhatsapp}</strong>
                  </p>
                  <div className="kr-care-card-actions">
                    <a
                      href={`https://wa.me/${supportWhatsapp.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      id="btn-care-whatsapp"
                      className="btn btn-primary btn-sm"
                    >
                      💬 Open WhatsApp
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* 4. 📧 Email Support (Only if configured) */}
            {supportEmail && (
              <div className="kr-care-card">
                <div className="kr-care-card-icon-wrap">
                  <span className="kr-care-card-icon">📧</span>
                </div>
                <div className="kr-care-card-content">
                  <h3 className="kr-care-card-title">Email Support</h3>
                  <p className="kr-care-card-desc">
                    Send your inquiry or documentation to: <strong>{supportEmail}</strong>
                  </p>
                  <div className="kr-care-card-actions">
                    <a
                      href={`mailto:${supportEmail}`}
                      id="btn-care-email"
                      className="btn btn-outline btn-sm"
                    >
                      📧 Send Email
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Embedded AI Chat Drawer */}
          {showAiChat && (
            <div className="kr-care-ai-chat-box">
              <div className="kr-care-chat-header">
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "1.1rem" }}>🤖</span>
                  <strong>Instant AI Support Assistant</strong>
                </div>
                <button
                  type="button"
                  className="kr-chat-minimize-btn"
                  onClick={() => setShowAiChat(false)}
                  title="Close chat"
                >
                  ✕
                </button>
              </div>

              <div className="kr-care-chat-messages">
                {aiMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`kr-chat-bubble-wrap ${msg.sender === "user" ? "user-wrap" : "bot-wrap"}`}
                  >
                    <div className={`kr-chat-bubble ${msg.sender === "user" ? "user-bubble" : "bot-bubble"}`}>
                      {msg.text}
                    </div>
                  </div>
                ))}
                {aiLoading && (
                  <div className="kr-chat-bubble-wrap bot-wrap">
                    <div className="kr-chat-bubble bot-bubble" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span className="kr-spinner" style={{ borderColor: "#15803d", borderTopColor: "transparent" }} />
                      <span>Thinking...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendAiMessage} className="kr-care-chat-input-bar">
                <input
                  type="text"
                  id="care-ai-input"
                  placeholder="Ask any question regarding KishanRahat..."
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  className="kr-form-input"
                  disabled={aiLoading}
                />
                <button
                  type="submit"
                  id="btn-send-care-ai"
                  className="btn btn-primary btn-sm"
                  disabled={aiLoading || !aiQuery.trim()}
                >
                  Send
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="kr-complaint-form-actions" style={{ padding: "12px 20px", background: "#f8fafc" }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
