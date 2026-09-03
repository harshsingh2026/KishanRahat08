import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { dashboardPath } from "./LoginPage.jsx";

export default function LogisticsLoginPage() {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    mobile: "",
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);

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
    if (!form.mobile.trim()) {
      e.mobile = t("errorMobileRequired");
    } else if (!/^\d{10}$/.test(form.mobile.trim())) {
      e.mobile = t("errorMobileInvalid");
    }
    if (!form.password) {
      e.password = t("errorPasswordRequired");
    } else if (form.password.length < 6) {
      e.password = t("errorPasswordLength");
    }
    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setBusy(true);
    const res = await login({
      mobile: form.mobile.trim(),
      password: form.password,
      role: "logistics",
    });
    setBusy(false);

    if (!res.ok) {
      if (res.error === "invalid_credentials" || res.error === "user_not_found") {
        setSubmitError(res.message || t("errorInvalidCredentials"));
      } else {
        setSubmitError(res.message || t("errorServer"));
      }
      return;
    }

    navigate(dashboardPath("logistics"));
  }

  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          {"\u{1F69A}"}
        </span>
        <h1 className="entry-title">{t("logisticsLoginTitle")}</h1>
        <p className="entry-desc">{t("logisticsLoginSubtitle")}</p>

        {Object.keys(errors).length > 0 && (
          <div className="form-error">
            {Object.values(errors).join(" ")}
          </div>
        )}

        {submitError && <div className="form-error">{submitError}</div>}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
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
            <span className="field-label">{t("passwordLabel")}</span>
            <input
              type="password"
              className="field-input"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              placeholder={t("passwordPlaceholder")}
            />
          </label>

          <button
            type="submit"
            className="btn btn-primary btn-large auth-submit"
            disabled={busy}
          >
            {busy ? t("submitting") : t("signIn")}
          </button>
        </form>

        <p className="auth-switch">
          {t("noAccountYet")}{" "}
          <Link to="/logistics/register" className="link">
            {t("goToRegister")}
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
