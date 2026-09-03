import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import LiveLocationCapture from "../components/LiveLocationCapture.jsx";
import { supportedLanguages } from "@kishanrahat/shared";

export default function RetailerRegisterPage() {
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
  const [success, setSuccess] = useState(false);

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

  const handleLocation = ({ latitude, longitude }) => {
    update("latitude", latitude);
    update("longitude", longitude);
    update("location", `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const payload = {
      role: "retailer",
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
        setSubmitError(t("errorMobileInUse"));
      } else if (res.error === "network") {
        setSubmitError(t("errorServer"));
      } else {
        setSubmitError(res.message || t("errorServer"));
      }
      return;
    }

    setSuccess(true);
  }

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => {
        navigate("/retailer/login", {
          replace: true,
          state: { registered: true, message: "Registration successful! Please sign in with your mobile and password." },
        });
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [success, navigate]);

  if (success) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card">
          <span className="entry-icon" aria-hidden="true">
            &#x2705;
          </span>
          <h1 className="entry-title">{t("retailerRegisterTitle")}</h1>
          <p className="entry-desc">{t("registerSuccess")}</p>
          <p style={{ color: "#444", fontSize: "15px", marginTop: "12px" }}>
            Redirecting to login...
          </p>
          <div style={{ marginTop: "20px" }}>
            <Link to="/retailer/login" className="link">
              {t("goToLogin")}
            </Link>
          </div>
          <div style={{ marginTop: "8px" }}>
            <Link to="/" className="back-link">
              <span aria-hidden="true">&#x2B05;</span> {t("backToHome")}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          {"\u{1F6D2}"}
        </span>
        <h1 className="entry-title">{t("retailerRegisterTitle")}</h1>
        <p className="entry-desc">{t("retailerRegisterSubtitle")}</p>

        {Object.keys(errors).length > 0 && (
          <div className="form-error">
            {Object.values(errors).join(" ")}
          </div>
        )}

        {submitError && <div className="form-error">{submitError}</div>}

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
          <LiveLocationCapture onLocation={handleLocation} />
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
          >
            {busy ? t("submittingRegister") : t("createAccount")}
          </button>
        </form>

        <p className="auth-switch">
          {t("alreadyHaveAccount")}{" "}
          <Link to="/retailer/login" className="link">
            {t("goToLogin")}
          </Link>
        </p>

        <div style={{ marginTop: "8px" }}>
          <Link to="/" className="back-link">
            <span aria-hidden="true">&#x2B05;</span> {t("backToHome")}
          </Link>
        </div>
      </div>
    </section>
  );
}
