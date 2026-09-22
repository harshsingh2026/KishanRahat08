import { useState, useMemo, useEffect, useRef } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { FAQ_CATEGORIES, FAQ_ITEMS } from "../data/faqData.js";
import { supportedLanguages } from "@kishanrahat/shared";

export default function HelpFaqModal({ isOpen, onClose }) {
  const { language, setLanguage, t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState(new Set(["reg-1"])); // First item open by default

  const modalRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close on Escape key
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

  // Focus search input when modal opens
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  // Helper to extract localized text
  const getLocalizedText = (obj) => {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[language] || obj["hi"] || obj["en"] || Object.values(obj)[0] || "";
  };

  // Filtered FAQ Items based on category and search query
  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return FAQ_ITEMS.filter((item) => {
      // Category filter
      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }

      // Search query filter across all language variants and category
      if (q) {
        const questionText = Object.values(item.question).join(" ").toLowerCase();
        const answerText = Object.values(item.answer).join(" ").toLowerCase();
        const categoryMatch = item.category.toLowerCase().includes(q);
        return questionText.includes(q) || answerText.includes(q) || categoryMatch;
      }

      return true;
    });
  }, [selectedCategory, searchQuery]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(new Set(filteredFaqs.map((f) => f.id)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  if (!isOpen) return null;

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
        className="kr-complaint-modal kr-faq-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kr-faq-modal-title"
      >
        {/* Header */}
        <div className="kr-complaint-modal-header">
          <div className="kr-complaint-modal-title-wrap">
            <span className="kr-complaint-header-icon">❓</span>
            <div>
              <h2 id="kr-faq-modal-title" className="kr-complaint-modal-title">
                {language === "hi"
                  ? "सहायता एवं अक्सर पूछे जाने वाले प्रश्न (Help & FAQ)"
                  : language === "or"
                  ? "ସହାୟତା ଏବଂ ପ୍ରଶ୍ନୋତ୍ତର (Help & FAQ)"
                  : language === "mr"
                  ? "मदत आणि वारंवार विचारले जाणारे प्रश्न (Help & FAQ)"
                  : "Help & Frequently Asked Questions (FAQ)"}
              </h2>
              <p className="kr-complaint-modal-subtitle">
                {language === "hi"
                  ? "किसानराहत के सभी फीचर्स, बुकिंग, पेमेंट्स और ऑर्डर गाइड"
                  : "Comprehensive platform guidance across all 10 agricultural domains."}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {/* In-Modal Language Selector for easy language switching */}
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="kr-faq-lang-select"
              aria-label="Change Language"
              title="Change Language"
            >
              {supportedLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="kr-complaint-close-btn"
              onClick={onClose}
              aria-label="Close modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Search & Filter Controls Bar */}
        <div className="kr-faq-controls-bar">
          <div className="kr-faq-search-box">
            <span className="kr-faq-search-icon" aria-hidden="true">
              🔍
            </span>
            <input
              ref={searchInputRef}
              type="text"
              id="faq-search-input"
              className="kr-faq-search-input"
              placeholder={
                language === "hi"
                  ? "प्रश्न खोजें (उदा. एस्क्रो, वीडियो कॉल, ऑर्डर, पेमेंट)..."
                  : language === "mr"
                  ? "प्रश्न शोधा (उदा. पेमेंट, ऑर्डर, डिलिव्हरी)..."
                  : "Search topics, questions (e.g. Escrow, Video Call, Orders, Payments)..."
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="kr-faq-clear-search-btn"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* Category Filter Chips */}
          <div className="kr-faq-categories-scroll" role="tablist" aria-label="FAQ Categories">
            {FAQ_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat.id}
                className={`kr-faq-cat-chip ${selectedCategory === cat.id ? "active" : ""}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                <span className="kr-faq-cat-icon">{cat.icon}</span>
                <span>{getLocalizedText(cat.label)}</span>
              </button>
            ))}
          </div>

          {/* Bulk Expand / Collapse & Results Count */}
          <div className="kr-faq-meta-bar">
            <span className="kr-faq-results-count">
              Showing <strong>{filteredFaqs.length}</strong> questions
            </span>
            <div className="kr-faq-expand-actions">
              <button
                type="button"
                className="kr-faq-text-btn"
                onClick={expandAll}
                disabled={filteredFaqs.length === 0}
              >
                + Expand All
              </button>
              <span className="kr-faq-meta-sep">|</span>
              <button
                type="button"
                className="kr-faq-text-btn"
                onClick={collapseAll}
                disabled={filteredFaqs.length === 0}
              >
                - Collapse All
              </button>
            </div>
          </div>
        </div>

        {/* Modal Body: FAQ Accordion List */}
        <div className="kr-complaint-modal-body kr-faq-modal-body">
          {filteredFaqs.length === 0 ? (
            <div className="kr-empty-state">
              <span className="kr-empty-icon">🔍</span>
              <h4>No matching questions found</h4>
              <p>Try searching with different keywords or select "All Topics".</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                }}
              >
                Reset Search Filters
              </button>
            </div>
          ) : (
            <div className="kr-faq-accordion-list" role="region" aria-label="FAQ Answers">
              {filteredFaqs.map((faq) => {
                const isExpanded = expandedIds.has(faq.id);
                const categoryObj = FAQ_CATEGORIES.find((c) => c.id === faq.category);

                return (
                  <div
                    key={faq.id}
                    className={`kr-faq-accordion-item ${isExpanded ? "expanded" : ""}`}
                  >
                    <button
                      type="button"
                      id={`faq-btn-${faq.id}`}
                      className="kr-faq-question-btn"
                      onClick={() => toggleExpand(faq.id)}
                      aria-expanded={isExpanded}
                      aria-controls={`faq-answer-${faq.id}`}
                    >
                      <div className="kr-faq-q-text-wrap">
                        <span className="kr-faq-item-category-tag">
                          {categoryObj?.icon} {getLocalizedText(categoryObj?.label)}
                        </span>
                        <h4 className="kr-faq-question-title">{getLocalizedText(faq.question)}</h4>
                      </div>
                      <span className="kr-faq-chevron" aria-hidden="true">
                        {isExpanded ? "▲" : "▼"}
                      </span>
                    </button>

                    {isExpanded && (
                      <div
                        id={`faq-answer-${faq.id}`}
                        className="kr-faq-answer-pane"
                        role="region"
                        aria-labelledby={`faq-btn-${faq.id}`}
                      >
                        <p className="kr-faq-answer-text">{getLocalizedText(faq.answer)}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="kr-complaint-form-actions" style={{ padding: "12px 20px", background: "#f8fafc" }}>
          <small style={{ color: "#64748b", marginRight: "auto" }}>
            💡 Need more help? Tap "Customer Care" or speak with Voice AI anytime.
          </small>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
