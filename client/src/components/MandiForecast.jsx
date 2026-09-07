import { useState, useEffect, useMemo } from "react";
import { fetchMarketRates, fetchMarketStates, askMandiForecast } from "../api/markets.js";
import { useLanguage } from "../context/LanguageContext.jsx";

const SAMPLE_PROMPTS_BY_LANG = {
  en: [
    { label: "🍅 Will Tomato prices rise next week?", crop: "Tomato", question: "Will tomato prices rise next week in APMC mandis?" },
    { label: "🌾 Best mandi for Wheat in MP?", crop: "Wheat", question: "What is the best APMC mandi to sell Wheat in Madhya Pradesh?" },
    { label: "🧅 Onion price trend in Maharashtra?", crop: "Onion", question: "What is the 7-day onion price trend in Maharashtra?" },
    { label: "🥔 Potato cold storage arrival forecast", crop: "Potato", question: "How will potato prices move as cold storage arrivals increase?" },
  ],
  or: [
    { label: "🍅 ଆସନ୍ତା ସପ୍ତାହରେ ଟମାଟୋ ଦର ବଢ଼ିବ କି?", crop: "Tomato", question: "ମଣ୍ଡିରେ ଆସନ୍ତା ସପ୍ତାହରେ ଟମାଟୋ ଦର ବଢ଼ିବ କି?" },
    { label: "🌾 ମଧ୍ୟପ୍ରଦେଶରେ ଗହମ ପାଇଁ ଭଲ ମଣ୍ଡି କେଉଁଟି?", crop: "Wheat", question: "ମଧ୍ୟପ୍ରଦେଶରେ ଗହମ ବିକ୍ରି ପାଇଁ ସବୁଠାରୁ ଭଲ ମଣ୍ଡି କେଉଁଟି?" },
    { label: "🧅 ମହାରାଷ୍ଟ୍ରରେ ପିଆଜ ଦର ଟ୍ରେଣ୍ଡ କଣ?", crop: "Onion", question: "ମହାରାଷ୍ଟ୍ରରେ ପିଆଜର ୭-ଦିନର ଦର ଟ୍ରେଣ୍ଡ କଣ?" },
    { label: "🥔 ଆଳୁ କୋଲ୍ଡ ଷ୍ଟୋରେଜ ଆଗମନ ପୂର୍ବାନୁମାନ", crop: "Potato", question: "ଆଳୁ କୋଲ୍ଡ ଷ୍ଟୋରେଜ ଆଗମନ ବଢ଼ିଲେ ଦର କିପରି ରହିବ?" },
  ],
  hi: [
    { label: "🍅 क्या अगले हफ्ते टमाटर के भाव बढ़ेंगे?", crop: "Tomato", question: "क्या अगले हफ्ते मंडियों में टमाटर के भाव बढ़ेंगे?" },
    { label: "🌾 एमपी में गेहूं बेचने के लिए सबसे अच्छी मंडी?", crop: "Wheat", question: "मध्य प्रदेश में गेहूं बेचने के लिए सबसे अच्छी मंडी कौन सी है?" },
    { label: "🧅 महाराष्ट्र में प्याज के भाव का क्या रुझान है?", crop: "Onion", question: "महाराष्ट्र में प्याज का 7-दिवसीय भाव रुझान क्या है?" },
    { label: "🥔 आलू कोल्ड स्टोरेज आवक पूर्वानुमान", crop: "Potato", question: "कोल्ड स्टोरेज आवक बढ़ने पर आलू के भाव कैसे रहेंगे?" },
  ],
  mr: [
    { label: "🍅 पुढच्या आठवड्यात टोमॅटोचे भाव वाढतील का?", crop: "Tomato", question: "पुढच्या आठवड्यात बाजार समित्यांमध्ये टोमॅटोचे भाव वाढतील का?" },
    { label: "🌾 एमपीमध्ये गहू विक्रीसाठी सर्वोत्तम मंडी?", crop: "Wheat", question: "मध्य प्रदेशात गहू विक्रीसाठी कोणती बाजार समिती सर्वात चांगली आहे?" },
    { label: "🧅 महाराष्ट्रात कांद्याच्या दराचा कल काय आहे?", crop: "Onion", question: "महाराष्ट्रात कांद्याचा ७ दिवसांचा कल काय आहे?" },
    { label: "🥔 बटाटा कोल्ड स्टोरेज आवक अंदाज", crop: "Potato", question: "कोल्ड स्टोरेज आवक वाढल्यावर बटाट्याचे दर कसे राहतील?" },
  ],
};

const CATEGORIES = ["All", "Vegetables", "Grains & Cereals", "Fruits", "Spices & Cash Crops"];
const CATEGORY_KEYS = {
  All: "mfCategoryAll",
  Vegetables: "mfCategoryVegetables",
  "Grains & Cereals": "mfCategoryGrains",
  Fruits: "mfCategoryFruits",
  "Spices & Cash Crops": "mfCategorySpices",
};

export default function MandiForecast() {
  const { t, language } = useLanguage();
  const [rates, setRates] = useState([]);
  const [states, setStates] = useState(["All States"]);
  const [selectedState, setSelectedState] = useState("All States");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  // AI Chat state
  const [aiQuestion, setAiQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);

  const samplePrompts = useMemo(() => {
    return SAMPLE_PROMPTS_BY_LANG[language] || SAMPLE_PROMPTS_BY_LANG.en;
  }, [language]);

  useEffect(() => {
    loadStates();
    loadPrices();
  }, []);

  useEffect(() => {
    loadPrices();
  }, [selectedState, selectedCategory]);

  const loadStates = async () => {
    const res = await fetchMarketStates();
    if (res.ok && res.data?.states) {
      setStates(res.data.states);
    }
  };

  const loadPrices = async () => {
    setLoading(true);
    const res = await fetchMarketRates({
      state: selectedState,
      category: selectedCategory,
    });
    setLoading(false);
    if (res.ok && res.data?.rates) {
      setRates(res.data.rates);
    }
  };

  const filteredRates = useMemo(() => {
    if (!searchQuery.trim()) return rates;
    const q = searchQuery.toLowerCase().trim();
    return rates.filter(
      (r) =>
        r.commodity.toLowerCase().includes(q) ||
        (r.hindiName && r.hindiName.toLowerCase().includes(q)) ||
        (r.odiaName && r.odiaName.toLowerCase().includes(q)) ||
        (r.state && r.state.toLowerCase().includes(q)) ||
        (r.mandi && r.mandi.toLowerCase().includes(q))
    );
  }, [rates, searchQuery]);

  const handleAskAi = async (customPrompt) => {
    const promptText = customPrompt || aiQuestion;
    if (!promptText.trim() || aiLoading) return;

    const userMsg = { role: "user", text: promptText, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    setChatHistory((prev) => [...prev, userMsg]);
    if (!customPrompt) setAiQuestion("");
    setAiLoading(true);

    const res = await askMandiForecast({
      question: promptText,
      state: selectedState !== "All States" ? selectedState : "",
    });

    setAiLoading(false);
    if (res.ok && res.data?.reply) {
      const aiMsg = {
        role: "assistant",
        text: res.data.reply,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setChatHistory((prev) => [...prev, aiMsg]);
    } else {
      const errorMsg = {
        role: "assistant",
        text: res.data?.message || t("mfAiError"),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isError: true,
      };
      setChatHistory((prev) => [...prev, errorMsg]);
    }
  };

  return (
    <div style={{ maxWidth: "1050px", margin: "0 auto" }}>
      {/* Top Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)",
          color: "#ffffff",
          borderRadius: "16px",
          padding: "24px 28px",
          marginBottom: "24px",
          boxShadow: "0 4px 16px rgba(27,94,32,0.2)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "8px" }}>
          <span style={{ fontSize: "36px" }}>🔮</span>
          <div>
            <h1 style={{ margin: 0, fontSize: "24px", color: "#ffffff" }}>
              {t("mfTitle")}
            </h1>
            <p style={{ margin: 0, fontSize: "14px", color: "#e8f5e9", opacity: 0.9 }}>
              {t("mfSubtitle")}
            </p>
          </div>
        </div>
      </div>

      {/* AI Mandi Advisor Chat Section */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
          border: "1px solid #e2e8f0",
          marginBottom: "28px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
          <span style={{ fontSize: "24px" }}>🤖</span>
          <h2 style={{ margin: 0, fontSize: "18px", color: "#1b5e20" }}>
            {t("mfAiAdvisorTitle")}
          </h2>
        </div>

        {/* Prompt Chips */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
          {samplePrompts.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => handleAskAi(p.question)}
              disabled={aiLoading}
              style={{
                background: "#f0fdf4",
                color: "#166534",
                border: "1px solid #bbf7d0",
                borderRadius: "20px",
                padding: "6px 14px",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                transition: "all 0.2s",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Chat Output Window */}
        {chatHistory.length > 0 && (
          <div
            style={{
              background: "#f8fafc",
              borderRadius: "12px",
              padding: "16px",
              maxHeight: "320px",
              overflowY: "auto",
              marginBottom: "16px",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              border: "1px solid #f1f5f9",
            }}
          >
            {chatHistory.map((msg, i) => (
              <div
                key={i}
                style={{
                  alignSelf: msg.role === "user" ? "flex-end" : "flex-start",
                  maxWidth: "85%",
                  background: msg.role === "user" ? "#1b5e20" : msg.isError ? "#fef2f2" : "#ffffff",
                  color: msg.role === "user" ? "#ffffff" : msg.isError ? "#991b1b" : "#1e293b",
                  padding: "12px 16px",
                  borderRadius: msg.role === "user" ? "16px 16px 2px 16px" : "16px 16px 16px 2px",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.05)",
                  border: msg.role === "assistant" && !msg.isError ? "1px solid #e2e8f0" : undefined,
                  fontSize: "14px",
                  lineHeight: "1.5",
                }}
              >
                <div>{msg.text}</div>
                <span
                  style={{
                    display: "block",
                    fontSize: "11px",
                    marginTop: "4px",
                    opacity: 0.7,
                    textAlign: "right",
                  }}
                >
                  {msg.time}
                </span>
              </div>
            ))}
            {aiLoading && (
              <div
                style={{
                  alignSelf: "flex-start",
                  background: "#ffffff",
                  padding: "12px 16px",
                  borderRadius: "16px",
                  fontSize: "14px",
                  color: "#166534",
                  fontWeight: "600",
                }}
              >
                ⏳ {t("mfAnalyzing")}
              </div>
            )}
          </div>
        )}

        {/* Input Bar */}
        <div style={{ display: "flex", gap: "10px" }}>
          <input
            type="text"
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAskAi()}
            placeholder={t("mfAiPlaceholder")}
            disabled={aiLoading}
            style={{
              flex: 1,
              padding: "12px 16px",
              borderRadius: "10px",
              border: "1px solid #ccc",
              fontSize: "15px",
              outline: "none",
            }}
          />
          <button
            type="button"
            onClick={() => handleAskAi()}
            disabled={aiLoading || !aiQuestion.trim()}
            style={{
              background: "linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)",
              color: "#ffffff",
              border: "none",
              borderRadius: "10px",
              padding: "12px 20px",
              fontWeight: "700",
              cursor: "pointer",
              fontSize: "15px",
            }}
          >
            {aiLoading ? t("mfAiThinking") : t("mfAiAskBtn")}
          </button>
        </div>
      </div>

      {/* Filter & Live Mandi Prices Header */}
      <div style={{ marginBottom: "20px" }}>
        <h2 style={{ margin: "0 0 16px 0", color: "#1b5e20", fontSize: "20px" }}>
          📊 {t("mfRealTimePrices")}
        </h2>

        {/* Filter Controls Bar */}
        <div
          style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            alignItems: "center",
            background: "#ffffff",
            padding: "16px",
            borderRadius: "12px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
            border: "1px solid #e2e8f0",
          }}
        >
          {/* State Filter Dropdown */}
          <div style={{ minWidth: "160px" }}>
            <label style={{ fontSize: "12px", color: "#666", fontWeight: "700", display: "block", marginBottom: "4px" }}>
              {t("mfFilterState")}
            </label>
            <select
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "8px",
                border: "1px solid #ccc",
                fontSize: "14px",
              }}
            >
              {states.map((s) => (
                <option key={s} value={s}>
                  {s === "All States" ? t("mfAllStates") : s}
                </option>
              ))}
            </select>
          </div>

          {/* Category Filter */}
          <div style={{ minWidth: "160px" }}>
            <label style={{ fontSize: "12px", color: "#666", fontWeight: "700", display: "block", marginBottom: "4px" }}>
              {t("mfFilterCategory")}
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "8px",
                border: "1px solid #ccc",
                fontSize: "14px",
              }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(CATEGORY_KEYS[c] || c)}
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div style={{ flex: 1, minWidth: "200px" }}>
            <label style={{ fontSize: "12px", color: "#666", fontWeight: "700", display: "block", marginBottom: "4px" }}>
              {t("mfSearchCommodity")}
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("mfSearchPlaceholder")}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "8px",
                border: "1px solid #ccc",
                fontSize: "14px",
              }}
            />
          </div>
        </div>
      </div>

      {/* Mandi Cards List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "40px 0", color: "#666" }}>
          <span style={{ fontSize: "28px", display: "block", marginBottom: "8px" }}>🌾</span>
          {t("mfLoading")}
        </div>
      ) : filteredRates.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
            gap: "20px",
          }}
        >
          {filteredRates.map((crop) => {
            const rangeWidth = crop.maxPrice - crop.minPrice;
            const posPercent = Math.min(
              100,
              Math.max(0, ((crop.modalPrice - crop.minPrice) / (rangeWidth || 1)) * 100)
            );

            const localizedCropName =
              language === "or" && crop.odiaName
                ? crop.odiaName
                : (language === "hi" || language === "mr") && crop.hindiName
                ? crop.hindiName
                : crop.hindiName || crop.odiaName;

            return (
              <div
                key={crop.id || crop.commodity}
                style={{
                  background: "#ffffff",
                  borderRadius: "14px",
                  padding: "20px",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  flexDirection: "column",
                  justify: "space-between",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justify: "space-between",
                      alignItems: "flex-start",
                      marginBottom: "12px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span
                        style={{
                          fontSize: "26px",
                          background: "#f1f8e9",
                          borderRadius: "10px",
                          width: "44px",
                          height: "44px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {crop.emoji || "🌾"}
                      </span>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "16px", color: "#1b5e20" }}>
                          {crop.commodity}
                        </h3>
                        <span style={{ fontSize: "12px", color: "#666" }}>
                          {localizedCropName ? `${localizedCropName} · ` : ""}
                          {crop.state || "India"}
                        </span>
                      </div>
                    </div>

                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: "700",
                        background:
                          crop.trend === "up"
                            ? "#dcfce7"
                            : crop.trend === "down"
                            ? "#fee2e2"
                            : "#f1f5f9",
                        color:
                          crop.trend === "up"
                            ? "#15803d"
                            : crop.trend === "down"
                            ? "#b91c1c"
                            : "#475569",
                      }}
                    >
                      {crop.trend === "up" ? "📈 " : crop.trend === "down" ? "📉 " : "➡️ "}
                      {crop.changePercent || "0.0%"}
                    </span>
                  </div>

                  {/* Price Box */}
                  <div
                    style={{
                      background: "#f8fafc",
                      borderRadius: "10px",
                      padding: "12px 14px",
                      marginBottom: "14px",
                      border: "1px solid #f1f5f9",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justify: "space-between",
                        alignItems: "baseline",
                        marginBottom: "4px",
                      }}
                    >
                      <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                        {t("mfModalMandiRate")}
                      </span>
                      {crop.retailPrice && (
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          {t("mfRetail")} <strong>₹{crop.retailPrice}/{language === "or" ? "କେଜି" : language === "hi" ? "किलो" : "kg"}</strong>
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: "22px", fontWeight: "800", color: "#1b5e20" }}>
                      ₹{Number(crop.modalPrice).toLocaleString("en-IN")}{" "}
                      <span style={{ fontSize: "13px", fontWeight: "600", color: "#555" }}>
                        / {language === "or" ? "କ୍ୱିଣ୍ଟାଲ" : language === "hi" ? "क्विंटल" : (crop.unit || "quintal")}
                      </span>
                    </div>

                    {/* Min-Max Bar */}
                    <div style={{ marginTop: "8px" }}>
                      <div
                        style={{
                          display: "flex",
                          justify: "space-between",
                          fontSize: "11px",
                          color: "#64748b",
                          marginBottom: "4px",
                        }}
                      >
                        <span>{t("mfMin")} ₹{crop.minPrice}</span>
                        <span>{t("mfMax")} ₹{crop.maxPrice}</span>
                      </div>
                      <div
                        style={{
                          height: "6px",
                          background: "#e2e8f0",
                          borderRadius: "3px",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: `${posPercent}%`,
                            background: "linear-gradient(90deg, #43a047, #1b5e20)",
                            borderRadius: "3px",
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Mandi info */}
                  {crop.mandi && (
                    <div style={{ fontSize: "12px", color: "#475569", marginBottom: "12px" }}>
                      📍 <strong>{t("mfApmcMandi")}</strong> {crop.mandi} ({crop.district || crop.state})
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const askPrompt =
                      language === "or"
                        ? `${crop.commodity} (${crop.odiaName || ""}) ର ଆସନ୍ତା ସପ୍ତାହର ମଣ୍ଡି ଦର ଏବଂ ବିକ୍ରି ପରାମର୍ଶ କଣ?`
                        : language === "hi"
                        ? `क्या ${crop.commodity} (${crop.hindiName || ""}) के भाव अगले हफ्ते बढ़ेंगे?`
                        : `Will ${crop.commodity} prices rise in ${crop.state || "local"} mandis next week?`;
                    handleAskAi(askPrompt);
                  }}
                  style={{
                    width: "100%",
                    background: "#e8f5e9",
                    color: "#1b5e20",
                    border: "1px solid #a5d6a7",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    fontSize: "13px",
                    fontWeight: "700",
                    cursor: "pointer",
                  }}
                >
                  🔮 {t("mfAskSellingForecast")}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            textAlign: "center",
            padding: "40px 20px",
            background: "#ffffff",
            borderRadius: "16px",
            border: "1px solid #e2e8f0",
          }}
        >
          <span style={{ fontSize: "40px", display: "block", marginBottom: "8px" }}>🔍</span>
          <h3 style={{ margin: "0 0 4px 0", color: "#1b5e20" }}>{t("mfNoMandisFound")}</h3>
          <button
            type="button"
            className="btn btn-outline"
            style={{ marginTop: "12px" }}
            onClick={() => {
              setSelectedState("All States");
              setSelectedCategory("All");
              setSearchQuery("");
            }}
          >
            {t("mfResetFilters")}
          </button>
        </div>
      )}
    </div>
  );
}
