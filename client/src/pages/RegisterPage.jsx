import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { supportedLanguages } from "@kishanrahat/shared";
import { MODULE_ROLES, ROLE_LABEL_KEY } from "./LoginPage.jsx";
import VoiceRegistration from "../components/VoiceRegistration.jsx";
import LiveLocationCapture from "../components/LiveLocationCapture.jsx";

const VEHICLE_TYPES = [
  "truck",
  "van",
  "tempo",
  "miniTruck",
  "other",
];

/**
 * Role-aware registration page.
 * Shows role-specific fields (e.g. business name for buyers, vehicle details
 * for logistics). The farmer page also shows a clearly non-functional "Voice
 * Registration" placeholder card for the next phase.
 */
export default function RegisterPage() {
  const { t } = useLanguage();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const param = searchParams.get("module") || searchParams.get("role");
  const role = MODULE_ROLES[param] || "farmer";

  const [form, setForm] = useState({
    name: "",
    mobile: "",
    location: "",
    latitude: null,
    longitude: null,
    password: "",
    preferredLanguage: "en",
    businessName: "",
    gstin: "",
    pan: "",
    businessAddress: "",
    businessType: "",
    vehicleNumber: "",
    vehicleType: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleLocation({ latitude, longitude }) {
    update("latitude", latitude);
    update("longitude", longitude);
    update("location", `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
  }

  // Stable reference across re-renders: memoized so a parent form update does
  // NOT hand VoiceRegistration a brand-new callback identity every render.
  // Uses functional setForm updates, so the callback never needs to change.
  const handleVoiceExtracted = useCallback(({ name, mobile, location, preferredLanguage }) => {
    // eslint-disable-next-line no-console
    console.log(`[VOICE] Parent callback received:`, { name, mobile, location, preferredLanguage });
    if (name) update("name", name);
    if (mobile) update("mobile", mobile);
    if (location) update("location", location);
    if (preferredLanguage) update("preferredLanguage", preferredLanguage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (role === "wholesaler") {
      if (form.gstin && form.gstin.trim()) {
        const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
        if (!gstinRegex.test(form.gstin.trim().toUpperCase())) {
          setError(t("errorGstinInvalid") || "Please enter a valid 15-character GSTIN");
          return;
        }
      }
      if (form.pan && form.pan.trim()) {
        const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
        if (!panRegex.test(form.pan.trim().toUpperCase())) {
          setError(t("errorPanInvalid") || "Please enter a valid 10-character PAN");
          return;
        }
      }
    }

    setBusy(true);

    const payload = {
      role,
      name: form.name,
      mobile: form.mobile,
      location: form.location,
      latitude: form.latitude,
      longitude: form.longitude,
      password: form.password,
      preferredLanguage: form.preferredLanguage,
    };
    if (role === "wholesaler") {
      payload.businessName = form.businessName.trim();
      if (form.gstin && form.gstin.trim()) payload.gstin = form.gstin.trim().toUpperCase();
      if (form.pan && form.pan.trim()) payload.pan = form.pan.trim().toUpperCase();
      if (form.businessAddress && form.businessAddress.trim()) payload.businessAddress = form.businessAddress.trim();
      if (form.businessType && form.businessType.trim()) payload.businessType = form.businessType.trim();
    }
    if (role === "logistics") {
      payload.vehicleNumber = form.vehicleNumber;
      payload.vehicleType = form.vehicleType;
    }

    const res = await register(payload);
    setBusy(false);

    if (!res.ok) {
      if (res.error === "validation") {
        setError(res.message || t("errorServer"));
      } else if (res.error === "mobile_in_use") {
        setError(t("errorMobileInUse"));
      } else if (res.error === "database_disconnected") {
        setError(res.message || t("errorServer"));
      } else if (res.error === "server_error") {
        setError(res.message || t("errorServer"));
      } else {
        setError(res.message || t("errorServer"));
      }
      return;
    }

    setSuccess(true);
    setForm({
      name: "",
      mobile: "",
      location: "",
      password: "",
      preferredLanguage: "en",
      businessName: "",
      gstin: "",
      pan: "",
      businessAddress: "",
      businessType: "",
      vehicleNumber: "",
      vehicleType: "",
    });
  }

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => {
        const dest = role === "farmer" ? "/farmer/login" : `/login?module=${role}`;
        navigate(dest, {
          replace: true,
          state: { registered: true, message: "Registration successful! Please sign in with your mobile and password." },
        });
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [success, role, navigate]);

  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          {role === "farmer" ? "👨‍🌾" : role === "buyer" || role === "wholesaler" ? "🏪" : role === "retailer" ? "🛒" : "🚚"}
        </span>
        <h1 className="entry-title">
          {t("registerTitle", { module: t(ROLE_LABEL_KEY[role]) })}
        </h1>
        <p className="entry-desc">{t("authSubtitle")}</p>

        {role === "farmer" && (
          <div style={{ marginTop: "18px" }}>
            <VoiceRegistration
              onExtracted={handleVoiceExtracted}
              disabled={busy}
            />
          </div>
        )}

        {error && <div className="form-error">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">{t("nameLabel")}</span>
            <input
              type="text"
              className="field-input"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder={t("namePlaceholder")}
              required
            />
          </label>

          {role === "wholesaler" && (
            <>
              <label className="field">
                <span className="field-label">{t("businessNameLabel")}</span>
                <input
                  type="text"
                  className="field-input"
                  value={form.businessName}
                  onChange={(e) => update("businessName", e.target.value)}
                  placeholder={t("businessNamePlaceholder")}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">{t("gstinLabel")}</span>
                <input
                  type="text"
                  className="field-input"
                  value={form.gstin}
                  onChange={(e) => update("gstin", e.target.value.toUpperCase())}
                  placeholder={t("gstinPlaceholder")}
                  maxLength={15}
                  style={{ textTransform: "uppercase" }}
                />
                <span className="field-hint" style={{ fontSize: "11px", color: "#6b7280", marginTop: "2px" }}>
                  {t("gstinHint")}
                </span>
              </label>

              <label className="field">
                <span className="field-label">{t("panLabel")}</span>
                <input
                  type="text"
                  className="field-input"
                  value={form.pan}
                  onChange={(e) => update("pan", e.target.value.toUpperCase())}
                  placeholder={t("panPlaceholder")}
                  maxLength={10}
                  style={{ textTransform: "uppercase" }}
                />
                <span className="field-hint" style={{ fontSize: "11px", color: "#6b7280", marginTop: "2px" }}>
                  {t("panHint")}
                </span>
              </label>

              <label className="field">
                <span className="field-label">{t("businessAddressLabel")}</span>
                <input
                  type="text"
                  className="field-input"
                  value={form.businessAddress}
                  onChange={(e) => update("businessAddress", e.target.value)}
                  placeholder={t("businessAddressPlaceholder")}
                />
              </label>

              <label className="field">
                <span className="field-label">{t("businessTypeLabel")}</span>
                <select
                  className="field-input"
                  value={form.businessType}
                  onChange={(e) => update("businessType", e.target.value)}
                >
                  <option value="">{t("businessTypeSelect")}</option>
                  <option value="wholesaler">{t("businessTypeWholesaler")}</option>
                  <option value="distributor">{t("businessTypeDistributor")}</option>
                  <option value="commission_agent">{t("businessTypeCommissionAgent")}</option>
                  <option value="exporter">{t("businessTypeExporter")}</option>
                  <option value="processor">{t("businessTypeProcessor")}</option>
                  <option value="other">{t("businessTypeOther")}</option>
                </select>
              </label>
            </>
          )}

          <label className="field">
            <span className="field-label">{t("mobileLabel")}</span>
            <input
              type="tel"
              inputMode="numeric"
              className="field-input"
              value={form.mobile}
              onChange={(e) => update("mobile", e.target.value)}
              placeholder={t("mobilePlaceholder")}
              required
            />
          </label>

          <label className="field">
            <span className="field-label">{t("locationLabel")}</span>
            <input
              type="text"
              className="field-input"
              value={form.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder={t("locationPlaceholder")}
            />
          </label>
          <LiveLocationCapture onLocation={handleLocation} />

          {role === "logistics" && (
            <>
              <label className="field">
                <span className="field-label">{t("vehicleNumberLabel")}</span>
                <input
                  type="text"
                  className="field-input"
                  value={form.vehicleNumber}
                  onChange={(e) => update("vehicleNumber", e.target.value)}
                  placeholder={t("vehicleNumberPlaceholder")}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">{t("vehicleTypeLabel")}</span>
                <select
                  className="field-input"
                  value={form.vehicleType}
                  onChange={(e) => update("vehicleType", e.target.value)}
                  required
                >
                  <option value="" disabled>
                    {t("vehicleTypePlaceholder")}
                  </option>
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {t(`vehicleType${vt.charAt(0).toUpperCase()}${vt.slice(1)}`)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <label className="field">
            <span className="field-label">{t("preferredLanguageLabel")}</span>
            <select
              className="field-input"
              value={form.preferredLanguage}
              onChange={(e) => update("preferredLanguage", e.target.value)}
            >
              {supportedLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">{t("passwordLabel")}</span>
            <input
              type="password"
              className="field-input"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              placeholder={t("passwordPlaceholder")}
              required
            />
          </label>

          <button
            type="submit"
            className="btn btn-primary btn-large auth-submit"
            disabled={busy}
          >
            {busy ? t("submittingRegister") : t("createAccount")}
          </button>
        </form>

        <p className="auth-switch">
          {t("alreadyHaveAccount")}{" "}
          <Link to={`/login?module=${role}`} className="link">
            {t("goToLogin")}
          </Link>
        </p>

        <div style={{ marginTop: "8px" }}>
          <Link to="/" className="back-link">
            <span aria-hidden="true">⬅</span> {t("backToHome")}
          </Link>
        </div>

        {success && (
          <div
            className="registration-success-overlay"
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0,0,0,0.6)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
            }}
          >
            <div
              className="registration-success-modal"
              style={{
                background: "white",
                borderRadius: "16px",
                padding: "32px 24px",
                boxShadow: "0 12px 48px rgba(0,0,0,0.3)",
                textAlign: "center",
                maxWidth: "380px",
                width: "90%",
              }}
            >
              <div style={{ fontSize: "52px", marginBottom: "12px", color: "#2e7d32" }}>&#x2705;</div>
              <h2 style={{ margin: "0 0 10px", fontSize: "22px", color: "#1b5e20", fontWeight: "700" }}>
                {t("registerSuccess") || "Registration Successful!"}
              </h2>
              <p style={{ margin: "0 0 18px", color: "#444", fontSize: "15px", lineHeight: "1.5" }}>
                Registration successful! Redirecting to login...
              </p>
              <div className="loader-progress" style={{ margin: "0 auto" }} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
