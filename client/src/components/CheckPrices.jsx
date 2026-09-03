import { useState, useMemo } from "react";
import { askMandiPrice } from "../api/ai.js";
import { useLanguage } from "../context/LanguageContext.jsx";

// Comprehensive database of major Indian APMC Mandi Crop Prices
export const CROP_PRICE_DATABASE = [
  {
    id: "tomato",
    cropName: "Tomato",
    hindiName: "टमाटर",
    category: "Vegetables",
    emoji: "🍅",
    modalPrice: 2850,
    retailPrice: 38,
    minPrice: 2200,
    maxPrice: 3400,
    unit: "quintal",
    trend: "up",
    changePercent: "+5.2%",
    primaryState: "Maharashtra",
    majorMarkets: ["Pimplegaon (Nashik)", "Azadpur (Delhi)", "Kolar (Karnataka)"],
    arrivals: "1,850 Quintals",
    seasonality: "Peak Arrivals",
    updatedAt: "Updated Today, 10:15 AM",
  },
  {
    id: "wheat",
    cropName: "Wheat (Sharbati)",
    hindiName: "गेहूं",
    category: "Grains & Cereals",
    emoji: "🌾",
    modalPrice: 2650,
    retailPrice: 32,
    minPrice: 2450,
    maxPrice: 2900,
    unit: "quintal",
    trend: "stable",
    changePercent: "0.0%",
    primaryState: "Madhya Pradesh",
    majorMarkets: ["Indore (MP)", "Khanna (Punjab)", "Karnal (Haryana)"],
    arrivals: "4,200 Quintals",
    seasonality: "Regular Harvest",
    updatedAt: "Updated Today, 09:30 AM",
  },
  {
    id: "rice",
    cropName: "Rice / Paddy (Basmati)",
    hindiName: "चावल / धान",
    category: "Grains & Cereals",
    emoji: "🍚",
    modalPrice: 3950,
    retailPrice: 52,
    minPrice: 3600,
    maxPrice: 4350,
    unit: "quintal",
    trend: "up",
    changePercent: "+3.8%",
    primaryState: "Punjab",
    majorMarkets: ["Taraori (Karnal)", "Amritsar (Punjab)", "Burdwan (WB)"],
    arrivals: "3,100 Quintals",
    seasonality: "High Demand",
    updatedAt: "Updated Today, 11:00 AM",
  },
  {
    id: "onion",
    cropName: "Onion (Red Nashik)",
    hindiName: "प्याज",
    category: "Vegetables",
    emoji: "🧅",
    modalPrice: 2150,
    retailPrice: 28,
    minPrice: 1800,
    maxPrice: 2500,
    unit: "quintal",
    trend: "down",
    changePercent: "-2.4%",
    primaryState: "Maharashtra",
    majorMarkets: ["Lasalgaon (Nashik)", "Mahuva (Gujarat)", "Neemuch (MP)"],
    arrivals: "5,600 Quintals",
    seasonality: "Heavy Arrivals",
    updatedAt: "Updated Today, 08:45 AM",
  },
  {
    id: "potato",
    cropName: "Potato (Jyoti)",
    hindiName: "आलू",
    category: "Vegetables",
    emoji: "🥔",
    modalPrice: 1650,
    retailPrice: 22,
    minPrice: 1400,
    maxPrice: 1950,
    unit: "quintal",
    trend: "up",
    changePercent: "+1.5%",
    primaryState: "Uttar Pradesh",
    majorMarkets: ["Agra (UP)", "Hooghly (West Bengal)", "Jalandhar (Punjab)"],
    arrivals: "6,800 Quintals",
    seasonality: "Cold Storage Supply",
    updatedAt: "Updated Today, 09:15 AM",
  },
  {
    id: "soybean",
    cropName: "Soybean (Yellow)",
    hindiName: "सोयाबीन",
    category: "Grains & Cereals",
    emoji: "🌱",
    modalPrice: 4450,
    retailPrice: 58,
    minPrice: 4100,
    maxPrice: 4800,
    unit: "quintal",
    trend: "up",
    changePercent: "+4.1%",
    primaryState: "Madhya Pradesh",
    majorMarkets: ["Ujjain (MP)", "Latur (Maharashtra)", "Kota (Rajasthan)"],
    arrivals: "2,400 Quintals",
    seasonality: "Strong Export Demand",
    updatedAt: "Updated Today, 10:00 AM",
  },
  {
    id: "cotton",
    cropName: "Cotton (Medium Staple)",
    hindiName: "कपास / रुई",
    category: "Spices & Cash Crops",
    emoji: "☁️",
    modalPrice: 7100,
    retailPrice: 85,
    minPrice: 6600,
    maxPrice: 7650,
    unit: "quintal",
    trend: "stable",
    changePercent: "+0.5%",
    primaryState: "Gujarat",
    majorMarkets: ["Rajkot (Gujarat)", "Warangal (Telangana)", "Yavatmal (Maharashtra)"],
    arrivals: "1,950 Quintals",
    seasonality: "Stable Mandi Supply",
    updatedAt: "Updated Today, 10:45 AM",
  },
  {
    id: "gram",
    cropName: "Gram / Chana (Desi)",
    hindiName: "चना",
    category: "Grains & Cereals",
    emoji: "🧆",
    modalPrice: 5200,
    retailPrice: 68,
    minPrice: 4850,
    maxPrice: 5600,
    unit: "quintal",
    trend: "up",
    changePercent: "+2.8%",
    primaryState: "Rajasthan",
    majorMarkets: ["Bikaner (Rajasthan)", "Vidisha (MP)", "Akola (Maharashtra)"],
    arrivals: "1,200 Quintals",
    seasonality: "High Mandi Rates",
    updatedAt: "Updated Today, 09:40 AM",
  },
  {
    id: "maize",
    cropName: "Maize / Corn",
    hindiName: "मक्का",
    category: "Grains & Cereals",
    emoji: "🌽",
    modalPrice: 2250,
    retailPrice: 30,
    minPrice: 2000,
    maxPrice: 2500,
    unit: "quintal",
    trend: "down",
    changePercent: "-1.8%",
    primaryState: "Karnataka",
    majorMarkets: ["Davangere (Karnataka)", "Gulabbagh (Bihar)", "Chhindwara (MP)"],
    arrivals: "3,500 Quintals",
    seasonality: "Feed Industry Buying",
    updatedAt: "Updated Today, 11:15 AM",
  },
  {
    id: "garlic",
    cropName: "Garlic (Desi)",
    hindiName: "लहसुन",
    category: "Spices & Cash Crops",
    emoji: "🧄",
    modalPrice: 12500,
    retailPrice: 155,
    minPrice: 10500,
    maxPrice: 14800,
    unit: "quintal",
    trend: "up",
    changePercent: "+6.8%",
    primaryState: "Madhya Pradesh",
    majorMarkets: ["Mandsaur (MP)", "Neemuch (MP)", "Kota (Rajasthan)"],
    arrivals: "850 Quintals",
    seasonality: "Short Supply Premium",
    updatedAt: "Updated Today, 10:20 AM",
  },
  {
    id: "ginger",
    cropName: "Ginger (Fresh)",
    hindiName: "अदरक",
    category: "Spices & Cash Crops",
    emoji: "🫚",
    modalPrice: 6800,
    retailPrice: 85,
    minPrice: 5900,
    maxPrice: 7800,
    unit: "quintal",
    trend: "down",
    changePercent: "-3.2%",
    primaryState: "Kerala",
    majorMarkets: ["Wayanad (Kerala)", "Hassan (Karnataka)", "Shillong (Meghalaya)"],
    arrivals: "620 Quintals",
    seasonality: "Fresh Crop Season",
    updatedAt: "Updated Today, 09:10 AM",
  },
  {
    id: "mustard",
    cropName: "Mustard Seed / Sarson",
    hindiName: "सरसों",
    category: "Spices & Cash Crops",
    emoji: "🌼",
    modalPrice: 5650,
    retailPrice: 72,
    minPrice: 5200,
    maxPrice: 6100,
    unit: "quintal",
    trend: "up",
    changePercent: "+2.1%",
    primaryState: "Rajasthan",
    majorMarkets: ["Bharatpur (Rajasthan)", "Alwar (Rajasthan)", "Agra (UP)"],
    arrivals: "2,800 Quintals",
    seasonality: "Oil Mill Buying",
    updatedAt: "Updated Today, 11:30 AM",
  },
  {
    id: "turmeric",
    cropName: "Turmeric (Finger)",
    hindiName: "हल्दी",
    category: "Spices & Cash Crops",
    emoji: "🫚",
    modalPrice: 14200,
    retailPrice: 175,
    minPrice: 12800,
    maxPrice: 16000,
    unit: "quintal",
    trend: "up",
    changePercent: "+4.9%",
    primaryState: "Telangana",
    majorMarkets: ["Nizamabad (Telangana)", "Erode (Tamil Nadu)", "Sangli (Maharashtra)"],
    arrivals: "710 Quintals",
    seasonality: "Export Surge",
    updatedAt: "Updated Today, 08:30 AM",
  },
  {
    id: "mango",
    cropName: "Mango (Alphonso / Kesar)",
    hindiName: "आम",
    category: "Fruits",
    emoji: "🥭",
    modalPrice: 8500,
    retailPrice: 110,
    minPrice: 6500,
    maxPrice: 11000,
    unit: "quintal",
    trend: "stable",
    changePercent: "0.0%",
    primaryState: "Maharashtra",
    majorMarkets: ["Ratnagiri (MH)", "Junagadh (Gujarat)", "Vashi (Mumbai)"],
    arrivals: "450 Quintals",
    seasonality: "Early Season Arrivals",
    updatedAt: "Updated Today, 10:50 AM",
  },
  {
    id: "banana",
    cropName: "Banana (Grand Naine)",
    hindiName: "केला",
    category: "Fruits",
    emoji: "🍌",
    modalPrice: 1850,
    retailPrice: 26,
    minPrice: 1500,
    maxPrice: 2200,
    unit: "quintal",
    trend: "up",
    changePercent: "+3.1%",
    primaryState: "Tamil Nadu",
    majorMarkets: ["Jalgaon (MH)", "Tiruchirappalli (TN)", "Anantapur (AP)"],
    arrivals: "3,900 Quintals",
    seasonality: "Steady Demand",
    updatedAt: "Updated Today, 09:50 AM",
  },
  {
    id: "chilli",
    cropName: "Chilli (Dry Red)",
    hindiName: "लाल मिर्च",
    category: "Spices & Cash Crops",
    emoji: "🌶️",
    modalPrice: 18500,
    retailPrice: 230,
    minPrice: 16000,
    maxPrice: 21500,
    unit: "quintal",
    trend: "up",
    changePercent: "+5.7%",
    primaryState: "Andhra Pradesh",
    majorMarkets: ["Guntur (AP)", "Khammam (Telangana)", "Byadgi (Karnataka)"],
    arrivals: "1,100 Quintals",
    seasonality: "Peak Auction Season",
    updatedAt: "Updated Today, 11:20 AM",
  },
];

const CATEGORIES = ["All", "Vegetables", "Grains & Cereals", "Fruits", "Spices & Cash Crops"];
const POPULAR_CROPS = ["Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato", "Garlic"];

export default function CheckPrices() {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("popular");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [aiModalCrop, setAiModalCrop] = useState(null);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiLoading, setAiLoading] = useState(false);

  // Filtered & sorted crops
  const filteredCrops = useMemo(() => {
    let result = CROP_PRICE_DATABASE.filter((crop) => {
      const matchesCategory = selectedCategory === "All" || crop.category === selectedCategory;
      const q = query.trim().toLowerCase();
      const matchesSearch =
        !q ||
        crop.cropName.toLowerCase().includes(q) ||
        crop.hindiName.toLowerCase().includes(q) ||
        crop.primaryState.toLowerCase().includes(q) ||
        crop.majorMarkets.some((m) => m.toLowerCase().includes(q));

      return matchesCategory && matchesSearch;
    });

    if (sortBy === "priceHigh") {
      result.sort((a, b) => b.modalPrice - a.modalPrice);
    } else if (sortBy === "priceLow") {
      result.sort((a, b) => a.modalPrice - b.modalPrice);
    } else if (sortBy === "trend") {
      result.sort((a, b) => (b.trend === "up" ? 1 : -1));
    }
    return result;
  }, [query, selectedCategory, sortBy]);

  // Suggestions for auto-complete
  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.trim().toLowerCase();
    return CROP_PRICE_DATABASE.filter(
      (c) => c.cropName.toLowerCase().includes(q) || c.hindiName.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [query]);

  const handleSelectSuggestion = (cropName) => {
    setQuery(cropName);
    setSuggestOpen(false);
  };

  const handleAiLookup = async (crop) => {
    setAiModalCrop(crop);
    setAiAnalysis("");
    setAiLoading(true);
    try {
      const res = await askMandiPrice(crop.cropName);
      setAiLoading(false);
      if (res.ok && res.data?.reply) {
        setAiAnalysis(res.data.reply);
      } else {
        setAiAnalysis(t("cpAiInsightError"));
      }
    } catch {
      setAiLoading(false);
      setAiAnalysis(t("cpAiNetworkError"));
    }
  };

  return (
    <div style={{ width: "100%", maxWidth: "1000px", margin: "0 auto" }}>
      {/* Search Header Banner */}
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
          <span style={{ fontSize: "32px" }}>💰</span>
          <h2 style={{ margin: 0, fontSize: "22px", color: "#ffffff" }}>
            {t("cpLiveMandiLookup")}
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: "14px", color: "#e8f5e9", opacity: 0.9 }}>
          {t("cpSubtitle")}
        </p>

        {/* Search Bar with Auto-suggest */}
        <div style={{ position: "relative", marginTop: "20px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "#ffffff",
              borderRadius: "12px",
              padding: "4px 14px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            }}
          >
            <span style={{ fontSize: "18px", marginRight: "10px", color: "#666" }}>🔍</span>
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSuggestOpen(true);
              }}
              onFocus={() => setSuggestOpen(true)}
              placeholder={t("cpSearchPlaceholder")}
              style={{
                width: "100%",
                border: "none",
                outline: "none",
                padding: "12px 0",
                fontSize: "16px",
                color: "#1b5e20",
                background: "transparent",
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "18px",
                  color: "#888",
                  cursor: "pointer",
                  padding: "0 6px",
                }}
              >
                ✖
              </button>
            )}
          </div>

          {/* Auto-suggest Dropdown */}
          {suggestOpen && suggestions.length > 0 && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                right: 0,
                background: "#ffffff",
                borderRadius: "12px",
                marginTop: "6px",
                boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
                zIndex: 100,
                overflow: "hidden",
                border: "1px solid #e0e0e0",
              }}
            >
              {suggestions.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleSelectSuggestion(item.cropName)}
                  style={{
                    padding: "12px 16px",
                    cursor: "pointer",
                    display: "flex",
                    justify: "space-between",
                    alignItems: "center",
                    borderBottom: "1px solid #f0f0f0",
                    transition: "background 0.2s",
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "20px" }}>{item.emoji}</span>
                    <div>
                      <strong style={{ color: "#1b5e20", fontSize: "15px" }}>{item.cropName}</strong>
                      <span style={{ color: "#777", fontSize: "13px", marginLeft: "6px" }}>
                        ({item.hindiName})
                      </span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontWeight: "700", color: "#2e7d32" }}>
                      ₹{item.modalPrice.toLocaleString("en-IN")}/qtl
                    </span>
                    <span style={{ fontSize: "12px", color: "#666", display: "block" }}>
                      ₹{item.retailPrice}/kg
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Selection Chips */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "14px" }}>
          <span style={{ fontSize: "13px", fontWeight: "600", color: "#c8e6c9" }}>{t("cpPopular")}</span>
          {POPULAR_CROPS.map((crop) => (
            <button
              key={crop}
              type="button"
              onClick={() => setQuery(crop)}
              style={{
                background: query === crop ? "#ffffff" : "rgba(255,255,255,0.2)",
                color: query === crop ? "#1b5e20" : "#ffffff",
                border: "none",
                borderRadius: "20px",
                padding: "4px 12px",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                transition: "all 0.2s",
              }}
            >
              {crop}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Category Tabs & Sorting */}
      <div
        style={{
          display: "flex",
          justify: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "20px",
        }}
      >
        {/* Category Pills */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              style={{
                padding: "8px 16px",
                borderRadius: "20px",
                fontSize: "14px",
                fontWeight: "600",
                border: selectedCategory === cat ? "2px solid #2e7d32" : "1px solid #ccc",
                background: selectedCategory === cat ? "#e8f5e9" : "#ffffff",
                color: selectedCategory === cat ? "#1b5e20" : "#555",
                cursor: "pointer",
              }}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Sort Select */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <label style={{ fontSize: "13px", color: "#666", fontWeight: "600" }}>{t("cpSortBy")}</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{
              padding: "6px 12px",
              borderRadius: "8px",
              border: "1px solid #ccc",
              fontSize: "14px",
              outline: "none",
            }}
          >
            <option value="popular">{t("cpRecommended")}</option>
            <option value="priceHigh">{t("cpPriceHigh")}</option>
            <option value="priceLow">{t("cpPriceLow")}</option>
            <option value="trend">{t("cpTrendIncrease")}</option>
          </select>
        </div>
      </div>

      {/* Crops Cards Grid */}
      {filteredCrops.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
            gap: "20px",
          }}
        >
          {filteredCrops.map((crop) => {
            const rangeWidth = crop.maxPrice - crop.minPrice;
            const posPercent = Math.min(
              100,
              Math.max(0, ((crop.modalPrice - crop.minPrice) / (rangeWidth || 1)) * 100)
            );

            return (
              <div
                key={crop.id}
                style={{
                  background: "#ffffff",
                  borderRadius: "14px",
                  padding: "20px",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  flexDirection: "column",
                  justify: "space-between",
                  transition: "transform 0.2s, box-shadow 0.2s",
                }}
              >
                <div>
                  {/* Top Header */}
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
                          fontSize: "28px",
                          background: "#f1f8e9",
                          borderRadius: "10px",
                          width: "48px",
                          height: "48px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {crop.emoji}
                      </span>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "17px", color: "#1b5e20" }}>
                          {crop.cropName}
                        </h3>
                        <span style={{ fontSize: "13px", color: "#666" }}>{crop.hindiName}</span>
                      </div>
                    </div>

                    {/* Trend Badge */}
                    <span
                      style={{
                        padding: "4px 8px",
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
                      <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "600" }}>
                        {t("cpModalMandiRate")}
                      </span>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>
                        {t("cpRetailEst")} <strong>₹{crop.retailPrice}/kg</strong>
                      </span>
                    </div>
                    <div style={{ fontSize: "22px", fontWeight: "800", color: "#1b5e20" }}>
                      ₹{crop.modalPrice.toLocaleString("en-IN")}{" "}
                      <span style={{ fontSize: "13px", fontWeight: "600", color: "#555" }}>
                        / {crop.unit}
                      </span>
                    </div>

                    {/* Min - Max Range Slider Representation */}
                    <div style={{ marginTop: "10px" }}>
                      <div
                        style={{
                          display: "flex",
                          justify: "space-between",
                          fontSize: "11px",
                          color: "#64748b",
                          marginBottom: "4px",
                        }}
                      >
                        <span>{t("cpMin")} ₹{crop.minPrice}</span>
                        <span>{t("cpMax")} ₹{crop.maxPrice}</span>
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

                  {/* APMC Mandis */}
                  <div style={{ marginBottom: "14px" }}>
                    <span
                      style={{
                        display: "block",
                        fontSize: "12px",
                        fontWeight: "700",
                        color: "#475569",
                        marginBottom: "6px",
                      }}
                    >
                      📍 {t("cpKeyMandiHubs")} ({crop.primaryState}):
                    </span>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {crop.majorMarkets.map((m) => (
                        <span
                          key={m}
                          style={{
                            background: "#f1f5f9",
                            color: "#334155",
                            padding: "3px 8px",
                            borderRadius: "4px",
                            fontSize: "12px",
                          }}
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div style={{ borderTop: "1px dashed #e2e8f0", paddingTop: "12px" }}>
                  <div
                    style={{
                      display: "flex",
                      justify: "space-between",
                      fontSize: "11px",
                      color: "#94a3b8",
                      marginBottom: "10px",
                    }}
                  >
                    <span>📦 {t("cpArrivals")} {crop.arrivals}</span>
                    <span>🕒 {crop.updatedAt}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAiLookup(crop)}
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
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                    }}
                  >
                    ✨ {t("cpAskAiForecast")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Empty State */
        <div
          style={{
            textAlign: "center",
            padding: "48px 20px",
            background: "#ffffff",
            borderRadius: "16px",
            border: "1px solid #e2e8f0",
          }}
        >
          <span style={{ fontSize: "48px", display: "block", marginBottom: "12px" }}>🔍</span>
          <h3 style={{ margin: "0 0 8px 0", color: "#1b5e20" }}>{t("cpNoMatchingCrops")}</h3>
          <p style={{ margin: "0 0 16px 0", color: "#666", fontSize: "14px" }}>
            {t("cpNoMatchDesc")} "<strong>{query}</strong>".
          </p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setQuery("");
              setSelectedCategory("All");
            }}
          >
            {t("cpClearFilters")}
          </button>
        </div>
      )}

      {/* AI Mandi Forecast Modal */}
      {aiModalCrop && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "540px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justify: "space-between",
                alignItems: "center",
                marginBottom: "16px",
                borderBottom: "1px solid #eee",
                paddingBottom: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "28px" }}>{aiModalCrop.emoji}</span>
                <div>
                  <h3 style={{ margin: 0, color: "#1b5e20" }}>
                    {t("cpAiForecastTitle")} {aiModalCrop.cropName}
                  </h3>
                  <span style={{ fontSize: "12px", color: "#666" }}>
                    {t("cpRealTimeAnalysis")} {aiModalCrop.primaryState}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiModalCrop(null)}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "20px",
                  cursor: "pointer",
                  color: "#666",
                }}
              >
                ×
              </button>
            </div>

            {aiLoading ? (
              <div style={{ textAlign: "center", padding: "30px 0" }}>
                <span style={{ fontSize: "32px", display: "block", marginBottom: "10px" }}>⏳</span>
                <p style={{ margin: 0, color: "#2e7d32", fontWeight: "600" }}>
                  {t("cpConsultingAi")}
                </p>
              </div>
            ) : (
              <div
                style={{
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  borderRadius: "12px",
                  padding: "16px",
                  color: "#166534",
                  fontSize: "14px",
                  lineHeight: "1.6",
                }}
              >
                {aiAnalysis}
              </div>
            )}

            <div style={{ marginTop: "20px", textAlign: "right" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAiModalCrop(null)}
              >
                {t("cpClose")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
