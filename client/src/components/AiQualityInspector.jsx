import { useState } from "react";
import { gradeQuality } from "../api/ai.js";
import { useLanguage } from "../context/LanguageContext.jsx";

const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato", 
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize", 
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];

export default function AiQualityInspector({ onClose, onApplyGrade }) {
  const { t } = useLanguage();
  const [cropName, setCropName] = useState("Tomato");
  const [customCrop, setCustomCrop] = useState("");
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
      setError(t("aiqErrorInvalidFile"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(t("aiqErrorFileTooLarge"));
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
    const activeCrop = customCrop.trim() || cropName;
    if (!activeCrop) {
      setError(t("aiqErrorNoCrop"));
      return;
    }
    if (!imageFile) {
      setError(t("aiqErrorNoPhoto"));
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await gradeQuality(imageFile, activeCrop);
      setLoading(false);
      if (res.timedOut) {
        setError(t("aiqErrorTimeout"));
        return;
      }
      if (res.status === 402 || res.data?.error === "quota_exhausted") {
        setError(res.data?.message || "AI service quota exhausted. Please check your API credits.");
        return;
      }
      if (res.status === 429 || res.data?.error === "rate_limit") {
        setError(res.data?.message || t("aiqErrorBusy"));
        return;
      }
      if (res.ok && res.data) {
        setResult(res.data);
      } else {
        setError(
          res.data?.message ||
            (res.status === 422
              ? t("aiqErrorUnassessable")
              : t("aiqErrorFailed"))
        );
      }
    } catch (err) {
      setLoading(false);
      setError(t("aiqErrorNetwork"));
    }
  };

  return (
    <div style={{
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: "rgba(0,0,0,0.65)",
      zIndex: 1000,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px"
    }}>
      <div style={{
        background: "#ffffff",
        borderRadius: "16px",
        maxWidth: "600px",
        width: "100%",
        maxHeight: "90vh",
        overflowY: "auto",
        padding: "24px",
        boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
        position: "relative"
      }}>
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "#f3f4f6",
            border: "none",
            borderRadius: "50%",
            width: "32px",
            height: "32px",
            fontSize: "18px",
            fontWeight: "700",
            cursor: "pointer",
            color: "#4b5563"
          }}
        >
          ×
        </button>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
          <span style={{ fontSize: "32px" }}>🏅</span>
          <div>
            <h2 style={{ margin: 0, color: "#1b5e20", fontSize: "20px" }}>
              {t("aiqTitle")}
            </h2>
            <p style={{ margin: 0, fontSize: "13px", color: "#666" }}>
              {t("aiqSubtitle")}
            </p>
          </div>
        </div>

        {/* Form Inputs */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginBottom: "20px" }}>
          <div>
            <label style={{ fontWeight: "700", fontSize: "13px", display: "block", marginBottom: "4px" }}>
              {t("aiqSelectCropLabel")}
            </label>
            <select
              className="field-input"
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}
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
            padding: "16px",
            textAlign: "center"
          }}>
            <label style={{ display: "block", cursor: "pointer" }}>
              <span style={{ fontSize: "28px", display: "block" }}>📸</span>
              <span style={{ fontWeight: "700", color: "#2e7d32", fontSize: "14px" }}>
                {imagePreview ? t("aiqChangePhoto") : t("aiqUploadPhoto")}
              </span>
              <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: "none" }} />
            </label>

            {imagePreview && (
              <div style={{ marginTop: "12px" }}>
                <img
                  src={imagePreview}
                  alt={t("aiqPreviewAlt")}
                  style={{ maxHeight: "160px", maxWidth: "100%", borderRadius: "8px", objectFit: "cover", border: "2px solid #aed581" }}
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
              padding: "12px 20px",
              fontSize: "15px",
              fontWeight: "700",
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(46,125,50,0.3)",
              width: "100%"
            }}
          >
            {loading ? t("aiqAnalyzingBtn") : t("aiqRunBtn")}
          </button>
        </div>

        {error && <div className="form-error">{error}</div>}

        {/* AI Inspection Certificate Result */}
        {result && (
          <div style={{
            background: result.approved === false ? "#fef2f2" : "#f0fdf4",
            border: result.approved === false ? "2px solid #f87171" : "2px solid #22c55e",
            borderRadius: "12px",
            padding: "18px",
            marginTop: "16px"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", borderBottom: "1px dashed #d1d5db", paddingBottom: "10px" }}>
              <div>
                <span style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "1px", color: result.approved === false ? "#991b1b" : "#166534", fontWeight: "700" }}>
                  {t("aiqCertificateTitle")}
                </span>
                <h3 style={{ margin: 0, color: result.approved === false ? "#7f1d1d" : "#14532d", fontSize: "18px" }}>
                  {t("aiqResultLabel")} <span style={{ color: result.approved === false ? "#b91c1c" : "#15803d", fontWeight: "800" }}>{result.grade}</span>
                </h3>
                {typeof result.confidence === "number" && (
                  <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#6b7280" }}>
                    {t("aiqConfidenceLabel")} {Math.round(result.confidence)}%
                  </p>
                )}
              </div>

              <div style={{
                background: result.approved === false ? "#b91c1c" : "#15803d",
                color: "#fff",
                padding: "8px 16px",
                borderRadius: "20px",
                fontWeight: "800",
                fontSize: "16px"
              }}>
                {result.approved === false ? t("aiqNotListable") : `${result.score}/100 ${t("aiqScore")}`}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "13px", color: result.approved === false ? "#7f1d1d" : "#166534" }}>
              <div>🌿 <strong>{t("aiqFreshnessLabel")}:</strong> {result.freshness}</div>
              <div>🛡️ <strong>{t("aiqDefectsLabel")}:</strong> {result.defects}</div>
              <div>⌛ <strong>{t("aiqShelfLifeLabel")}:</strong> {result.shelfLife}</div>
              <div>📍 <strong>{t("aiqApmcLabel")}:</strong> {result.grade}</div>
            </div>

            <div style={{ background: "#ffffff", border: "1px solid #d1d5db", borderRadius: "8px", padding: "10px 12px", marginTop: "12px", fontSize: "13px", color: result.approved === false ? "#7f1d1d" : "#14532d", fontStyle: "italic" }}>
              "{result.analysis}"
            </div>

            {onApplyGrade && result.approved !== false && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onApplyGrade(result.storedGrade || result.grade, imagePreview);
                  onClose();
                }}
                style={{ width: "100%", marginTop: "14px", padding: "10px", fontSize: "14px", fontWeight: "700" }}
              >
                📥 {t("aiqApplyGradeBtn", { grade: result.grade })}
              </button>
            )}

            {result.approved === false && (
              <div style={{ marginTop: "14px", fontSize: "13px", fontWeight: "700", color: "#b91c1c", textAlign: "center" }}>
                {t("aiqNotQualified")}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
