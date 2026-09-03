import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { supportedLanguages } from "@kishanrahat/shared";
import VoiceRegistration from "../components/VoiceRegistration.jsx";
import LiveLocationCapture from "../components/LiveLocationCapture.jsx";

export default function FarmerRegisterPage() {
  const { t } = useLanguage();
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    mobile: "",
    location: "",
    latitude: null,
    longitude: null,
    preferredLanguage: "en",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [success, setSuccess] = useState(false);
  const errorRef = useRef(null);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  // Stable reference across re-renders
  const handleVoiceExtracted = useCallback(({ name, mobile, location, preferredLanguage }) => {
    if (name) update("name", name);
    if (mobile) update("mobile", mobile);
    if (location) update("location", location);
    if (preferredLanguage) update("preferredLanguage", preferredLanguage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLocation = ({ latitude, longitude }) => {
    update("latitude", latitude);
    update("longitude", longitude);
    update("location", `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
  };

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = t("errorNameRequired");
    if (!form.mobile.trim()) {
      e.mobile = t("errorMobileRequired");
    } else if (!/^\d{10}$/.test(form.mobile.trim())) {
      e.mobile = t("errorMobileInvalid");
    }
    if (!form.location.trim()) e.location = t("errorLocationRequired");
    if (!form.password) {
      e.password = t("errorPasswordRequired");
    } else if (form.password.length < 6) {
      e.password = t("errorPasswordLength");
    }
    if (form.password !== form.confirmPassword) {
      e.confirmPassword = t("errorPasswordMismatch");
    }
    return e;
  }

  function showError(msg) {
    setSubmitError(msg);
    // Scroll the error into view so the user always sees feedback
    setTimeout(() => {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      // Scroll to first error
      setTimeout(() => {
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 50);
      return;
    }

    const payload = {
      role: "farmer",
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      location: form.location.trim(),
      latitude: form.latitude,
      longitude: form.longitude,
      preferredLanguage: form.preferredLanguage,
      password: form.password,
    };

    setBusy(true);
    const res = await register(payload);
    setBusy(false);

    if (!res.ok) {
      if (res.error === "mobile_in_use") {
        showError(t("errorMobileInUse"));
      } else if (res.error === "network") {
        showError("Cannot reach the server. Please check your internet connection.");
      } else {
        showError(res.message || t("errorServer"));
      }
return;
    }

    setSuccess(true);
    setRegistrationSuccess(true);
    setSubmitError("");
    setForm({
      name: "",
      mobile: "",
      location: "",
      latitude: null,
      longitude: null,
      preferredLanguage: "en",
      password: "",
      confirmPassword: "",
    });
    setErrors({});
  }

  useEffect(() => {
    if (success) {
      // Show success message and trigger redirect to login after brief display
      const timer = setTimeout(() => {
        navigate("/farmer/login", {
          replace: true,
          state: { registered: true, message: "Registration successful! Please sign in with your mobile and password." },
        });
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [success, navigate]);

  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          &#x1F468;&#x200D;&#x1F33E;
        </span>
        <h1 className="entry-title">{t("farmerRegisterTitle")}</h1>
        <p className="entry-desc">{t("farmerRegisterSubtitle")}</p>

        <div style={{ marginTop: "18px" }}>
          <VoiceRegistration
            onExtracted={handleVoiceExtracted}
            disabled={busy}
          />
        </div>

        {(Object.keys(errors).length > 0 || submitError) && (
          <div ref={errorRef} className="form-error" style={{ marginTop: "12px", padding: "12px 16px", borderRadius: "8px", background: "#fdecea", border: "1.5px solid #e57373", color: "#b71c1c", fontWeight: "600", fontSize: "15px" }}>
            {submitError || Object.values(errors).join(" ")}
          </div>
        )}
        {registrationSuccess && (
          <div className="success-popup" style={{ marginTop: "12px", padding: "12px 16px", borderRadius: "8px", background: "#e8f5e9", border: "1.5px solid #66bb6a", color: "#2e7d32", fontWeight: "600", fontSize: "15px", textAlign: "center" }}>
            Registration Successful! Redirecting to login...
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span className="field-label">{t("nameLabel")}</span>
            <input
              type="text"
              className="field-input"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder={t("namePlaceholder")}
            />
          </label>

          <label className="field">
            <span className="field-label">{t("mobileLabel")}</span>
            <input
              type="tel"
              inputMode="numeric"
              className="field-input"
              value={form.mobile}
              onChange={(e) => update("mobile", e.target.value)}
              placeholder={t("mobilePlaceholder")}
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
            />
          </label>

          <label className="field">
            <span className="field-label">{t("confirmPasswordLabel")}</span>
            <input
              type="password"
              className="field-input"
              value={form.confirmPassword}
              onChange={(e) => update("confirmPassword", e.target.value)}
              placeholder={t("confirmPasswordPlaceholder")}
            />
          </label>

          <button
            type="submit"
            className="btn btn-primary btn-large auth-submit"
            disabled={busy}
            style={{ position: "relative" }}
          >
            {busy ? (
              <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
                <span style={{ display: "inline-block", width: "16px", height: "16px", border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "white", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                {t("submittingRegister")}
              </span>
            ) : t("createAccount")}
          </button>
        </form>

        <p className="auth-switch">
          {t("alreadyHaveAccount")}{" "}
          <Link to="/farmer/login" className="link">
            {t("goToLogin")}
          </Link>
        </p>

        <div style={{ marginTop: "8px" }}>
          <Link to="/" className="back-link">
            <span aria-hidden="true">&#x2B05;</span> {t("backToHome")}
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
                Registration successful! Redirecting to farmer login...
              </p>
              <div className="loader-progress" style={{ margin: "0 auto" }} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
