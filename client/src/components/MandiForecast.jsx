import { useState, useEffect, useMemo } from "react";
import { fetchMarketRates, fetchMarketStates, askMandiForecast } from "../api/markets.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { updateProfile } from "../api/auth.js";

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

export default function MandiForecast({ initialState = "All States", farmerLat = null, farmerLng = null }) {
  const { t, language } = useLanguage();
  const { user, updateUser } = useAuth();
  const [rates, setRates] = useState([]);
  const [states, setStates] = useState(["All States"]);
  const [selectedState, setSelectedState] = useState(
    initialState && initialState !== "All States" ? initialState : "All States"
  );
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [browserCoords, setBrowserCoords] = useState(null);
  const [customCoords, setCustomCoords] = useState(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);

  const activeLat = customCoords?.lat ?? farmerLat ?? user?.latitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[1] : null) ?? browserCoords?.lat ?? null;
  const activeLng = customCoords?.lng ?? farmerLng ?? user?.longitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[0] : null) ?? browserCoords?.lng ?? null;

  const PRESET_LOCATIONS = [
    { label: "🌾 Ranchi, Jharkhand", name: "Ranchi, Jharkhand", lat: 23.3441, lng: 85.3096 },
    { label: "🍇 Nashik, Maharashtra", name: "Nashik, Maharashtra", lat: 19.9975, lng: 73.7898 },
    { label: "🌾 Karnal, Haryana", name: "Karnal, Haryana", lat: 29.6857, lng: 76.9905 },
    { label: "🌱 Indore, Madhya Pradesh", name: "Indore, Madhya Pradesh", lat: 22.7196, lng: 75.8577 },
    { label: "🍚 Cuttack, Odisha", name: "Cuttack, Odisha", lat: 20.4625, lng: 85.8828 },
    { label: "🥔 Agra, Uttar Pradesh", name: "Agra, Uttar Pradesh", lat: 27.1767, lng: 78.0081 },
    { label: "☁️ Rajkot, Gujarat", name: "Rajkot, Gujarat", lat: 22.3039, lng: 70.8022 },
    { label: "🌾 Amritsar, Punjab", name: "Amritsar, Punjab", lat: 31.6340, lng: 74.8723 },
    { label: "🌽 Patna, Bihar", name: "Patna, Bihar", lat: 25.5941, lng: 85.1376 },
    { label: "☕ Bangalore / Kolar, Karnataka", name: "Kolar, Karnataka", lat: 13.1367, lng: 78.1291 },
  ];

  const handleSwitchLocation = async (loc) => {
    setIsUpdatingLocation(true);
    setRates([]); // Clear old location's rates immediately
    setError(null);
    setCustomCoords({ lat: loc.lat, lng: loc.lng });
    try {
      const res = await updateProfile({
        location: loc.name,
        latitude: loc.lat,
        longitude: loc.lng,
      });
      if (res.ok && res.data?.user && updateUser) {
        updateUser(res.data.user);
      }
    } catch (_) {}
    setIsUpdatingLocation(false);
    setShowLocationPicker(false);
  };

  // AI Chat state
  const [aiQuestion, setAiQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);

  const samplePrompts = useMemo(() => {
    return SAMPLE_PROMPTS_BY_LANG[language] || SAMPLE_PROMPTS_BY_LANG.en;
  }, [language]);

  useEffect(() => {
    loadStates();
  }, []);

  useEffect(() => {
    if (initialState && initialState !== "All States") {
      setSelectedState(initialState);
    }
  }, [initialState]);

  useEffect(() => {
    loadPrices();
  }, [selectedState, selectedCategory, activeLat, activeLng]);

  const loadStates = async () => {
    const res = await fetchMarketStates();
    if (res.ok && res.data?.states) {
      setStates(res.data.states);
      setSelectedState((prev) =>
        initialState !== "All States" && res.data.states.includes(initialState)
          ? initialState
          : prev
      );
    }
  };

  const handleRequestLocation = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setBrowserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setError(null);
        },
        () => {
          setError(
            "Could not access GPS. Please enable location permissions in your browser or set farm coordinates in your Profile."
          );
        }
      );
    } else {
      setError("Geolocation is not supported by your browser. Please update coordinates in your Profile.");
    }
  };

  const loadPrices = async () => {
    if (activeLat == null || activeLng == null) {
      setLoading(false);
      setRates([]);
      setError(
        "Farmer GPS coordinates are missing. Please enable location or set your farm coordinates in your Profile to view nearby mandi prices."
      );
      return;
    }

    setLoading(true);
    setError(null);
    const res = await fetchMarketRates({
      state: selectedState,
      category: selectedCategory,
      lat: activeLat,
      lng: activeLng,
    });
    setLoading(false);
    if (res.ok && res.data?.success) {
      setRates(res.data.rates || []);
      setError(null);
    } else {
      setRates([]);
      setError(
        res.data?.message ||
          "Latest mandi data is temporarily unavailable."
      );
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

      {/* Active Farm Location Bar */}
      <div
        id="mandi-active-location-bar"
        style={{
          background: "#ffffff",
          borderRadius: "12px",
          padding: "14px 18px",
          marginBottom: "20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
          border: "1px solid #dcfce7",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "20px" }}>📍</span>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "700", color: "#166534" }}>
              Active Farm Coordinates:{" "}
              <span style={{ fontWeight: "800", color: "#1b5e20" }}>
                {activeLat != null && activeLng != null
                  ? `${Number(activeLat).toFixed(4)}° N, ${Number(activeLng).toFixed(4)}° E`
                  : "GPS Missing"}
              </span>
              {user?.location ? ` (${user.location})` : ""}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>
              Nearest APMC mandis are dynamically ranked and real distances calculated from this point.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            onClick={() => handleRequestLocation()}
            style={{
              background: "#f0fdf4",
              color: "#166534",
              border: "1px solid #bbf7d0",
              borderRadius: "8px",
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: "600",
              cursor: "pointer",
            }}
          >
            📡 Detect Device GPS
          </button>

          <button
            type="button"
            id="btn-switch-farm-location"
            onClick={() => setShowLocationPicker((prev) => !prev)}
            style={{
              background: "#1b5e20",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              padding: "6px 14px",
              fontSize: "12px",
              fontWeight: "700",
              cursor: "pointer",
            }}
          >
            📍 Switch Farm Location
          </button>
        </div>
      </div>

      {/* Location Picker Drawer / Chips */}
      {showLocationPicker && (
        <div
          style={{
            background: "#f8fafc",
            borderRadius: "12px",
            padding: "16px",
            marginBottom: "20px",
            border: "1px solid #cbd5e1",
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: "700", color: "#334155", marginBottom: "10px" }}>
            Select a new farm location to instantly recalculate nearby APMC Mandi prices:
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {PRESET_LOCATIONS.map((loc) => (
              <button
                key={loc.label}
                type="button"
                disabled={isUpdatingLocation}
                onClick={() => handleSwitchLocation(loc)}
                style={{
                  background: activeLat === loc.lat && activeLng === loc.lng ? "#166534" : "#ffffff",
                  color: activeLat === loc.lat && activeLng === loc.lng ? "#ffffff" : "#1e293b",
                  border: `1px solid ${activeLat === loc.lat && activeLng === loc.lng ? "#166534" : "#cbd5e1"}`,
                  borderRadius: "20px",
                  padding: "6px 14px",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer",
                }}
              >
                {loc.label}
              </button>
            ))}
          </div>
        </div>
      )}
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

        {/* Quick Crop Selector Chips */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "12px" }}>
          {[
            { label: "All Crops", value: "" },
            { label: "🧅 Onion", value: "Onion" },
            { label: "🍅 Tomato", value: "Tomato" },
            { label: "🥔 Potato", value: "Potato" },
            { label: "🍚 Rice / Paddy", value: "Rice" },
            { label: "🌾 Wheat", value: "Wheat" },
            { label: "🌱 Soybean", value: "Soybean" },
            { label: "☁️ Cotton", value: "Cotton" },
            { label: "🧆 Gram / Chana", value: "Gram" },
          ].map((cropChip) => {
            const isActive = (!cropChip.value && !searchQuery) || (cropChip.value && searchQuery.toLowerCase() === cropChip.value.toLowerCase());
            return (
              <button
                key={cropChip.label}
                type="button"
                onClick={() => setSearchQuery(cropChip.value)}
                style={{
                  background: isActive ? "#1b5e20" : "#ffffff",
                  color: isActive ? "#ffffff" : "#374151",
                  border: `1px solid ${isActive ? "#1b5e20" : "#d1d5db"}`,
                  borderRadius: "16px",
                  padding: "4px 12px",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                {cropChip.label}
              </button>
            );
          })}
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

                    {crop.changePercent ? (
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
                        {crop.changePercent}
                      </span>
                    ) : (
                      <span
                        style={{
                          padding: "3px 8px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: "600",
                          background: "#f1f5f9",
                          color: "#64748b",
                        }}
                      >
                        🏛️ APMC Rate
                      </span>
                    )}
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
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        marginBottom: "4px",
                      }}
                    >
                      <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                        {t("mfModalMandiRate")}
                      </span>
                      {crop.pricePerKg != null && (
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          <strong>₹{crop.pricePerKg}/{language === "or" ? "କେଜି" : language === "hi" ? "किलो" : "kg"}</strong>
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
                    {crop.minPrice != null && crop.maxPrice != null && (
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
                          <span>
                            {t("mfMin")} ₹{crop.minPrice}
                            {crop.minPricePerKg != null ? ` (₹${crop.minPricePerKg}/${language === "or" ? "କେଜି" : language === "hi" ? "किलो" : "kg"})` : ""}
                          </span>
                          <span>
                            {t("mfMax")} ₹{crop.maxPrice}
                            {crop.maxPricePerKg != null ? ` (₹${crop.maxPricePerKg}/${language === "or" ? "କେଜି" : language === "hi" ? "किलो" : "kg"})` : ""}
                          </span>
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
                    )}
                  </div>

                  {/* Mandi info & Distance */}
                  {crop.mandi && (
                    <div style={{ fontSize: "12px", color: "#475569", marginBottom: "10px" }}>
                      📍 <strong>{t("mfApmcMandi")}</strong> {crop.mandi} ({crop.district || crop.state})
                      {crop.distanceKm != null && (
                        <span style={{ display: "inline-block", marginLeft: "6px", color: "#166534", fontWeight: "700" }}>
                          · ~{crop.distanceKm} km away
                        </span>
                      )}
                    </div>
                  )}

                  {crop.arrivalDate && (
                    <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "12px" }}>
                      🕒 {t("mfUpdated")} {crop.arrivalDate}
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
      ) : error ? (
        <div
          style={{
            textAlign: "center",
            padding: "40px 20px",
            background: error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? "#f0fdf4" : "#fffbeb",
            borderRadius: "16px",
            border: `1px solid ${error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? "#bbf7d0" : "#fde68a"}`,
          }}
        >
          <span style={{ fontSize: "40px", display: "block", marginBottom: "8px" }}>
            {error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? "📍" : "⚠️"}
          </span>
          <h3
            style={{
              margin: "0 0 8px 0",
              color: error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? "#166534" : "#92400e",
            }}
          >
            {error}
          </h3>
          <p
            style={{
              margin: "0 0 16px 0",
              color: error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? "#15803d" : "#b45309",
              fontSize: "14px",
            }}
          >
            {error.toLowerCase().includes("location") || error.toLowerCase().includes("gps")
              ? "We use your location to calculate real distances and fetch authentic Agmarknet APMC mandi prices closest to your farm."
              : "The live Agmarknet / APMC market data service is temporarily unavailable or rate-limited."}
          </p>
          {error.toLowerCase().includes("location") || error.toLowerCase().includes("gps") ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{
                background: "linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)",
                color: "#ffffff",
                fontWeight: "700",
                padding: "10px 20px",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
              }}
              onClick={() => handleRequestLocation()}
            >
              📍 Enable GPS Location
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-outline"
              style={{
                borderColor: "#d97706",
                color: "#92400e",
                fontWeight: "600",
              }}
              onClick={() => loadPrices()}
            >
              🔄 Retry Live Feed
            </button>
          )}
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
