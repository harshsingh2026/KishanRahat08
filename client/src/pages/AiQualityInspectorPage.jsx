import { useState } from "react";
import { Link } from "react-router-dom";
import { gradeQuality } from "../api/ai.js";
import { useLanguage } from "../context/LanguageContext.jsx";

const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato", 
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize", 
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];

export default function AiQualityInspectorPage() {
  const { t } = useLanguage();
  const [cropName, setCropName] = useState("Tomato");
  const [imagePreview, setImagePreview] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Client-side validation
    if (!file.type.startsWith("image/")) {
      setError(t("aiqpErrorInvalidFile"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(t("aiqpErrorFileTooLarge"));
      return;
    }

    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (event) => {
      setImagePreview(event.target.result);
      setResult(null);
      setError("");
    };
    reader.readAsDataURL(file);
  };

  const handleRunInspection = async () => {
    if (loading) return;
    const activeCrop = cropName;
    if (!activeCrop) {
      setError(t("aiqpErrorNoCrop"));
      return;
    }
    if (!imageFile) {
      setError(t("aiqpErrorNoPhoto"));
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await gradeQuality(imageFile, activeCrop);
      setLoading(false);
      if (res.timedOut) {
        setError(t("aiqpErrorTimeout"));
        return;
      }
      if (res.status === 402 || res.data?.error === "quota_exhausted") {
        setError(res.data?.message || "AI service quota exhausted. Please check your API credits.");
        return;
      }
      if (res.status === 429 || res.data?.error === "rate_limit") {
        setError(res.data?.message || t("aiqpErrorBusy"));
        return;
      }
      if (res.ok && res.data) {
        setResult(res.data);
      } else {
        setError(
          res.data?.message ||
            (res.status === 422
              ? t("aiqpErrorUnassessable")
              : t("aiqpErrorFailed"))
        );
      }
    } catch (err) {
      setLoading(false);
      setError(t("aiqpErrorNetwork"));
    }
  };

  return (
    <section className="page-section" style={{ maxWidth: "800px", margin: "0 auto", padding: "24px" }}>
      <div>
        <Link to="/farmer/dashboard" className="back-link" style={{ marginBottom: "24px", display: "inline-block" }}>
          <span aria-hidden="true">⬅</span> {t("aiqpBackToDashboard")}
        </Link>
      </div>

      <div style={{
        background: "#ffffff",
        borderRadius: "16px",
        width: "100%",
        padding: "32px",
        boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
        border: "1px solid #e5e7eb"
      }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
          <span style={{ fontSize: "36px" }}>🏅</span>
          <div>
            <h1 style={{ margin: 0, color: "#1b5e20", fontSize: "24px" }}>
              {t("aiqpTitle")}
            </h1>
            <p style={{ margin: 0, fontSize: "14px", color: "#666" }}>
              {t("aiqpSubtitle")}
            </p>
          </div>
        </div>

        {/* Form Inputs */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginBottom: "24px" }}>
          <div>
            <label style={{ fontWeight: "700", fontSize: "14px", display: "block", marginBottom: "8px" }}>
              {t("aiqpSelectCropLabel")}
            </label>
            <select
              className="field-input"
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              style={{ width: "100%", padding: "12px", borderRadius: "8px", border: "1px solid #ccc", fontSize: "15px" }}
            >
              {CROPS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Photo Upload Box */}
          <div style={{
            background: "#f9fafb",
            border: "2px dashed #43a047",
            borderRadius: "12px",
            padding: "24px",
            textAlign: "center"
          }}>
            <label style={{ display: "block", cursor: "pointer" }}>
              <span style={{ fontSize: "36px", display: "block", marginBottom: "12px" }}>📸</span>
              <span style={{ fontWeight: "700", color: "#2e7d32", fontSize: "16px" }}>
                {imagePreview ? t("aiqpChangePhoto") : t("aiqpUploadPhoto")}
              </span>
              <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: "none" }} />
            </label>

            {imagePreview && (
              <div style={{ marginTop: "16px" }}>
                <img
                  src={imagePreview}
                  alt={t("aiqpPreviewAlt")}
                  style={{ maxHeight: "200px", maxWidth: "100%", borderRadius: "8px", objectFit: "cover", border: "2px solid #aed581" }}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn"
            onClick={handleRunInspection}
            disabled={loading}
            style={{
              background: "linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)",
              color: "#ffffff",
              border: "none",
              borderRadius: "10px",
              padding: "14px 20px",
              fontSize: "16px",
              fontWeight: "700",
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(46,125,50,0.3)",
              width: "100%",
              marginTop: "8px"
            }}
          >
            {loading ? t("aiqpAnalyzingBtn") : t("aiqpRunBtn")}
          </button>
        </div>

        {error && <div className="form-error" style={{ fontSize: "15px", padding: "12px" }}>{error}</div>}

        {/* AI Inspection Certificate Result */}
        {result && (
          <div style={{
            background: result.approved === false ? "#fef2f2" : "#f0fdf4",
            border: result.approved === false ? "2px solid #f87171" : "2px solid #22c55e",
            borderRadius: "12px",
            padding: "20px",
            marginTop: "24px"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", borderBottom: "1px dashed #d1d5db", paddingBottom: "12px" }}>
              <div>
                <span style={{ fontSize: "12px", textTransform: "uppercase", letterSpacing: "1px", color: result.approved === false ? "#991b1b" : "#166534", fontWeight: "700" }}>
                  {t("aiqpCertificateTitle")}
                </span>
                <h3 style={{ margin: "4px 0 0", color: result.approved === false ? "#7f1d1d" : "#14532d", fontSize: "20px" }}>
                  {t("aiqpResultLabel")} <span style={{ color: result.approved === false ? "#b91c1c" : "#15803d", fontWeight: "800" }}>{result.grade}</span>
                </h3>
                {typeof result.confidence === "number" && (
                  <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#6b7280" }}>
                    {t("aiqpConfidenceLabel")} {Math.round(result.confidence)}%
                  </p>
                )}
              </div>

              <div style={{
                background: result.approved === false ? "#b91c1c" : "#15803d",
                color: "#fff",
                padding: "10px 18px",
                borderRadius: "24px",
                fontWeight: "800",
                fontSize: "18px"
              }}>
                {result.approved === false ? t("aiqpNotListable") : `${result.score}/100 ${t("aiqpScore")}`}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", fontSize: "14px", color: result.approved === false ? "#7f1d1d" : "#166534" }}>
              <div>🌿 <strong>{t("aiqpFreshnessLabel")}:</strong> {result.freshness}</div>
              <div>🛡️ <strong>{t("aiqpDefectsLabel")}:</strong> {result.defects}</div>
              <div>⌛ <strong>{t("aiqpShelfLifeLabel")}:</strong> {result.shelfLife}</div>
              <div>📍 <strong>{t("aiqpApmcLabel")}:</strong> {result.grade}</div>
            </div>

            <div style={{ background: "#ffffff", border: "1px solid #d1d5db", borderRadius: "8px", padding: "12px 16px", marginTop: "16px", fontSize: "14px", color: result.approved === false ? "#7f1d1d" : "#14532d", fontStyle: "italic", lineHeight: "1.5" }}>
              "{result.analysis}"
            </div>

            {result.approved === false && (
              <div style={{ marginTop: "16px", fontSize: "14px", fontWeight: "700", color: "#b91c1c", textAlign: "center" }}>
                {t("aiqpNotQualified")}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
