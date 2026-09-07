import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { listProduce, createProduce, deleteProduce } from "../api/produce.js";

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium"];
const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato", 
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize", 
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];
const TIME_SLOTS = [
  { id: "morning", labelKey: "fpmTimeMorning", val: "Morning (08:00 - 12:00)" },
  { id: "afternoon", labelKey: "fpmTimeAfternoon", val: "Afternoon (12:00 - 16:00)" },
  { id: "evening", labelKey: "fpmTimeEvening", val: "Evening (16:00 - 20:00)" },
];
const SLOT_TYPES = [
  { value: "Logistics Pickup", labelKey: "fpmSlotLogisticsPickup" },
  { value: "Mandi Inspection", labelKey: "fpmSlotMandiInspection" },
  { value: "Direct Buyer Visit", labelKey: "fpmSlotDirectBuyerVisit" },
];

const EMPTY_FORM = {
  cropName: "",
  customCropName: "",
  variety: "",
  quantity: "",
  unit: "",
  expectedPrice: "",
  qualityGrade: "B",
  harvestDate: "",
  location: "",
  images: [],
  slotDate: new Date().toISOString().split("T")[0],
  slotTime: "Morning (08:00 - 12:00)",
  slotType: "Logistics Pickup",
};

export default function FarmerProduceManager() {
  const { t } = useLanguage();
  const { registerSectionActions, unregisterSectionActions, setCurrentSelection } = useVoiceContext();

  const [produce, setProduce] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchProduce = useCallback(async () => {
    setLoadState("loading");
    const res = await listProduce();
    if (res.ok) {
      setProduce(Array.isArray(res.data.produce) ? res.data.produce : []);
      setLoadState("ready");
    } else {
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    fetchProduce();
    const handleProduceUpdate = () => {
      fetchProduce();
    };
    window.addEventListener("produceUpdated", handleProduceUpdate);
    return () => {
      window.removeEventListener("produceUpdated", handleProduceUpdate);
    };
  }, [fetchProduce]);

  function openForm() {
    setErrors({});
    setSubmitError("");
    setSuccess("");
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function closeForm() {
    if (submitting) return;
    setShowForm(false);
    setErrors({});
    setSubmitError("");
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    if (success) setSuccess("");
    if (submitError) setSubmitError("");
  }

  function handleImageUpload(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target.result;
        setForm((prev) => ({
          ...prev,
          images: [...prev.images, dataUrl].slice(0, 4),
        }));
      };
      reader.readAsDataURL(file);
    });
  }

  function removeImage(idx) {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== idx),
    }));
  }

  function validate() {
    const next = {};
    const finalCropName = form.cropName === "Other" ? form.customCropName : form.cropName;
    if (!finalCropName || !String(finalCropName).trim()) {
      next.cropName = t("errorCropNameRequired");
    }
    if (form.quantity === "" || form.quantity === null) {
      next.quantity = t("errorQuantityRequired");
    } else {
      const qty = Number(form.quantity);
      if (!Number.isFinite(qty) || qty <= 0) next.quantity = t("errorQuantityPositive");
    }
    if (!form.unit) next.unit = t("errorUnitRequired");
    if (form.expectedPrice === "" || form.expectedPrice === null) {
      next.expectedPrice = t("errorPriceRequired");
    } else {
      const price = Number(form.expectedPrice);
      if (!Number.isFinite(price) || price < 0) next.expectedPrice = t("errorPriceNegative");
    }
    return next;
  }

  function fmtDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return isNaN(date.getTime())
      ? "—"
      : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function fmtPrice(value) {
    if (value === undefined || value === null || value === "") return "—";
    const num = Number(value);
    return !Number.isFinite(num) ? "—" : "₹" + num.toLocaleString("en-IN");
  }

  async function executeDelete(id, skipConfirm = false) {
    if (!skipConfirm && !window.confirm(t("fpmDeleteConfirm"))) return;
    const res = await deleteProduce(id);
    if (res.ok) {
      setSuccess(t("fpmDeleteSuccess"));
      await fetchProduce();
    } else {
      setSubmitError(res.data?.message || t("fpmDeleteError"));
    }
  }

  async function handleDelete(id) {
    return executeDelete(id, false);
  }

  useEffect(() => {
    registerSectionActions("crops", {
      onOpen: () => {
        openForm();
      },
      onCreate: (params) => {
        openForm();
        if (params && typeof params === "object") {
          setForm((prev) => ({
            ...prev,
            cropName: params.cropName || prev.cropName,
            quantity: params.quantity !== undefined ? String(params.quantity) : prev.quantity,
            unit: params.unit || prev.unit,
            expectedPrice: params.expectedPrice !== undefined ? String(params.expectedPrice) : prev.expectedPrice,
          }));
        }
      },
      onSelect: (itemOrCrop) => {
        const queryStr = String(itemOrCrop || "").toLowerCase();
        const found = produce.find(
          (p) => p.cropName?.toLowerCase().includes(queryStr) || p._id === itemOrCrop || p.id === itemOrCrop
        ) || produce[0];
        if (found) {
          setCurrentSelection({
            type: "crop",
            id: found._id || found.id,
            title: found.cropName,
            raw: found,
          });
        }
      },
      onDelete: async (cropNameOrId) => {
        const found = produce.find(
          (p) =>
            p.cropName?.toLowerCase() === String(cropNameOrId).toLowerCase() ||
            p._id === cropNameOrId ||
            p.id === cropNameOrId
        );
        if (found) {
          await executeDelete(found._id || found.id, true);
        }
      },
    });

    return () => {
      unregisterSectionActions("crops");
    };
  }, [registerSectionActions, unregisterSectionActions, produce, setCurrentSelection]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const next = validate();
    setErrors(next);
    setSubmitError("");
    setSuccess("");
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    const finalCropName = form.cropName === "Other" ? form.customCropName : form.cropName;
    const safeHarvestDate = form.harvestDate && !isNaN(new Date(form.harvestDate).getTime())
      ? new Date(form.harvestDate).toISOString()
      : undefined;

    const payload = {
      cropName: String(finalCropName).trim(),
      variety: form.variety ? String(form.variety).trim() : "",
      quantity: Number(form.quantity),
      unit: form.unit,
      expectedPrice: Number(form.expectedPrice),
      qualityGrade: form.qualityGrade || "B",
      harvestDate: safeHarvestDate,
      location: form.location ? String(form.location).trim() : "",
      images: form.images,
      slotDate: form.slotDate,
      slotTime: form.slotTime,
      slotType: form.slotType,
    };

    const res = await createProduce(payload);
    setSubmitting(false);

    if (res.ok) {
      setForm(EMPTY_FORM);
      setErrors({});
      setShowForm(false);
      setSuccess(t("produceSuccess"));
      await fetchProduce();
    } else {
      setSubmitError(
        res.status === 0
          ? t("produceNetworkError")
          : res.data && res.data.message
          ? res.data.message
          : t("produceSubmitError")
      );
    }
  }

  const fieldError = (name) =>
    errors[name] ? <span className="produce-error-text" style={{ color: "#c62828", fontSize: "12px" }}>{errors[name]}</span> : null;

  return (
    <section className="dash-section" style={{ maxWidth: "800px", margin: "0 auto" }}>
      <div style={{ marginBottom: "20px" }}>
        <Link to="/farmer/dashboard" className="back-link">
          <span aria-hidden="true">⬅</span> {t("fpmBackToDashboard")}
        </Link>
      </div>

      <div className="dash-section-head">
        <span className="dash-section-icon" aria-hidden="true">🌾</span>
        <h2>{t("fpmCurrentCropsProduce")}</h2>
        {!showForm && loadState === "ready" && (
          <button type="button" className="btn btn-primary produce-add-btn" onClick={openForm}>
            ➕ {t("addProduce")}
          </button>
        )}
      </div>

      {success && <div className="produce-success">{success}</div>}

      {showForm && (
        <form className="produce-form" onSubmit={handleSubmit} noValidate>
          <h3 className="produce-form-title">🌾 {t("addProduceTitle")}</h3>

          <div className="produce-grid">
            <div className="field">
              <label className="field-label" htmlFor="cropName">{t("cropNameLabel")} *</label>
              <select id="cropName" name="cropName" className="field-input" value={form.cropName} onChange={handleChange} disabled={submitting}>
                <option value="">{t("fpmSelectCrop")}</option>
                {CROPS.map((c) => (<option key={c} value={c}>{c}</option>))}
                <option value="Other">{t("fpmOtherSpecify")}</option>
              </select>
              {fieldError("cropName")}
            </div>

            {form.cropName === "Other" && (
              <div className="field">
                <label className="field-label" htmlFor="customCropName">{t("fpmSpecifyCropName")}</label>
                <input id="customCropName" name="customCropName" className="field-input" placeholder={t("cropNamePlaceholder")} value={form.customCropName} onChange={handleChange} disabled={submitting} />
              </div>
            )}

            <div className="field">
              <label className="field-label" htmlFor="variety">{t("varietyLabel")}</label>
              <input id="variety" name="variety" className="field-input" placeholder={t("fpmVarietyPlaceholder")} value={form.variety} onChange={handleChange} disabled={submitting} />
              {fieldError("variety")}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="quantity">{t("cropQtyLabel")} *</label>
              <input id="quantity" name="quantity" type="number" min="0" step="any" className="field-input" placeholder={t("fpmQuantityPlaceholder")} value={form.quantity} onChange={handleChange} disabled={submitting} />
              {fieldError("quantity")}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit">{t("unitLabel")} *</label>
              <select id="unit" name="unit" className="field-input" value={form.unit} onChange={handleChange} disabled={submitting}>
                <option value="">{t("selectUnit")}</option>
                {UNITS.map((u) => (<option key={u} value={u}>{u}</option>))}
              </select>
              {fieldError("unit")}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="expectedPrice">{t("expectedPriceLabel")} *</label>
              <input id="expectedPrice" name="expectedPrice" type="number" min="0" step="any" className="field-input" placeholder={t("fpmExpectedPricePlaceholder")} value={form.expectedPrice} onChange={handleChange} disabled={submitting} />
              {fieldError("expectedPrice")}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="qualityGrade">{t("qualityGradeLabel")}</label>
              <select id="qualityGrade" name="qualityGrade" className="field-input" value={form.qualityGrade} onChange={handleChange} disabled={submitting}>
                {GRADES.map((g) => (<option key={g} value={g}>{t(g === "A" ? "gradeA" : g === "B" ? "gradeB" : g === "C" ? "gradeC" : "gradePremium")}</option>))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="harvestDate">{t("harvestDateLabel")}</label>
              <input id="harvestDate" name="harvestDate" type="date" className="field-input" value={form.harvestDate} onChange={handleChange} disabled={submitting} />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="location">{t("locationLabel")}</label>
              <input id="location" name="location" className="field-input" placeholder={t("fpmLocationPlaceholder")} value={form.location} onChange={handleChange} disabled={submitting} />
            </div>
          </div>

          <div style={{ background: "#f1f8e9", border: "2px dashed #43a047", borderRadius: "12px", padding: "16px", marginTop: "14px" }}>
            <div style={{ marginBottom: "10px" }}>
              <label className="field-label" style={{ fontWeight: "800", color: "#1b5e20", margin: 0, fontSize: "15px" }}>
                📸 {t("fpmUploadCropPhotos")}
              </label>
            </div>

            <input type="file" accept="image/*" multiple onChange={handleImageUpload} disabled={submitting} style={{ fontSize: "14px" }} />
            
            {form.images.length > 0 && (
              <div style={{ display: "flex", gap: "12px", marginTop: "12px", flexWrap: "wrap", alignItems: "center" }}>
                {form.images.map((imgUrl, i) => (
                  <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                    <div style={{ position: "relative", width: "90px", height: "90px", borderRadius: "8px", overflow: "hidden", border: "2px solid #aed581" }}>
                      <img src={imgUrl} alt={t("fpmCropPhoto") + " " + (i + 1)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      <button type="button" onClick={() => removeImage(i)} style={{ position: "absolute", top: 2, right: 2, background: "rgba(0,0,0,0.6)", color: "#fff", border: "none", borderRadius: "50%", width: "20px", height: "20px", cursor: "pointer", fontSize: "12px" }}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ background: "#e3f2fd", border: "1px solid #90caf9", borderRadius: "10px", padding: "14px", marginTop: "10px" }}>
            <h4 style={{ margin: "0 0 10px 0", color: "#1565c0", fontSize: "15px" }}>📅 {t("fpmBookInspectionPickup")}</h4>
            
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
              <div className="field">
                <label className="field-label">{t("fpmSlotDate")}</label>
                <input type="date" className="field-input" value={form.slotDate} onChange={(e) => setForm((p) => ({ ...p, slotDate: e.target.value }))} disabled={submitting} />
              </div>

              <div className="field">
                <label className="field-label">{t("fpmServiceType")}</label>
                <select className="field-input" value={form.slotType} onChange={(e) => setForm((p) => ({ ...p, slotType: e.target.value }))} disabled={submitting}>
                  {SLOT_TYPES.map((st) => (<option key={st.value} value={st.value}>{t(st.labelKey)}</option>))}
                </select>
              </div>
            </div>

            <div style={{ marginTop: "10px" }}>
              <label className="field-label" style={{ display: "block", marginBottom: "6px" }}>{t("fpmTimeSlotWindow")}</label>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    className={`btn ${form.slotTime === slot.val ? "btn-primary" : "btn-outline"}`}
                    onClick={() => setForm((p) => ({ ...p, slotTime: slot.val }))}
                    style={{ padding: "6px 12px", fontSize: "13px" }}
                  >
                    {t(slot.labelKey)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {submitError && <div className="form-error">{submitError}</div>}

          <div className="produce-form-actions">
            <button type="button" className="btn btn-outline" onClick={closeForm} disabled={submitting}>{t("cancel")}</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? t("fpmSubmitting") : t("fpmPublishProduceListing")}
            </button>
          </div>
        </form>
      )}

      {/* Loading state */}
      {loadState === "loading" && <p className="dash-empty">{t("produceLoading")}</p>}

      {/* API error state */}
      {loadState === "error" && (
        <div className="produce-error">
          <p>{t("produceLoadError")}</p>
          <button type="button" className="btn btn-outline" onClick={fetchProduce}>{t("retry")}</button>
        </div>
      )}

      {/* Empty state */}
      {loadState === "ready" && produce.length === 0 && !showForm && (
        <p className="dash-empty">{t("produceEmpty")}</p>
      )}

      {/* Produce List Cards */}
      {loadState === "ready" && produce.length > 0 && (
        <div className="dash-list" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {produce.map((item) => (
            <div className="dash-row" key={item.id || item._id} style={{ display: "flex", alignItems: "flex-start", gap: "14px", padding: "14px" }}>
              {/* Media Thumbnail */}
              {item.images && item.images.length > 0 ? (
                <img src={item.images[0]} alt={item.cropName} style={{ width: "70px", height: "70px", borderRadius: "8px", objectFit: "cover", flexShrink: 0, border: "1px solid #e0e0e0" }} />
              ) : (
                <div style={{ width: "70px", height: "70px", borderRadius: "8px", background: "#e8f5e9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "28px", flexShrink: 0 }}>
                  🌾
                </div>
              )}

              <span className="dash-row-main" style={{ flex: 1 }}>
                <strong style={{ fontSize: "16px", color: "#1b5e20" }}>{item.cropName}</strong>
                {item.variety && <span className="dash-row-sub" style={{ marginLeft: "8px", color: "#555" }}>({item.variety})</span>}
                
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "4px", fontSize: "14px" }}>
                  <span>📦 <strong>{t("qtyLabel")}</strong> {item.quantity} {item.unit}</span>
                  <span style={{ color: "#2e7d32", fontWeight: "700" }}>💰 <strong>{t("priceLabel")}</strong> {fmtPrice(item.expectedPrice)}</span>
                  <span style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", padding: "1px 6px", borderRadius: "4px", fontWeight: "700" }}>
                    🏅 {t("qualityGradeLabel")} {item.qualityGrade || "B"}
                  </span>
                </div>

                {/* Slot Booking Badge */}
                {item.slotBooking && (
                  <div style={{ background: "#e3f2fd", border: "1px solid #bbdefb", color: "#1565c0", borderRadius: "6px", padding: "4px 8px", marginTop: "6px", fontSize: "12px", display: "inline-block" }}>
                    📅 <strong>{t("fpmBookedSlot")}</strong> {fmtDate(item.slotBooking.slotDate)} &middot; {item.slotBooking.slotTime} ({item.slotBooking.slotType})
                  </div>
                )}
              </span>

              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "8px" }}>
                <span className={`dash-badge dash-badge-${String(item.status || "available").toLowerCase()}`}>
                  {item.status === "available" ? t("statusAvailable") : item.status === "reserved" ? t("statusReserved") : item.status === "expired" ? t("statusExpired") : String(item.status || "available").toUpperCase()}
                </span>
                <button type="button" onClick={() => handleDelete(item.id || item._id)} style={{ background: "none", border: "none", color: "#c62828", cursor: "pointer", fontSize: "13px", fontWeight: "600" }}>
                  🗑️ {t("fpmDelete")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
