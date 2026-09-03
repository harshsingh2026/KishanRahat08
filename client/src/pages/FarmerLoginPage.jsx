import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { dashboardPath } from "./LoginPage.jsx";
import { resetPassword } from "../api/auth.js";

export default function FarmerLoginPage() {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const successMessage = location.state?.message || (location.state?.registered ? "Registration successful! Please sign in." : "");

  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    mobile: "",
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);

  const [forgotForm, setForgotForm] = useState({
    mobile: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);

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

  function updateForgot(field, value) {
    setForgotForm((f) => ({ ...f, [field]: value }));
    if (forgotError) setForgotError("");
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
      role: "farmer",
    });
    setBusy(false);

    if (!res.ok) {
      if (res.error === "user_not_found" || res.error === "invalid_credentials") {
        setSubmitError(res.message || t("errorInvalidCredentials"));
      } else {
        setSubmitError(res.message || t("errorServer"));
      }
      return;
    }

    navigate(dashboardPath("farmer"));
  }

  function validateForgot() {
    const e = {};
    if (!forgotForm.mobile.trim()) {
      e.mobile = t("errorMobileRequired");
    } else if (!/^\d{10}$/.test(forgotForm.mobile.trim())) {
      e.mobile = t("errorMobileInvalid");
    }
    if (!forgotForm.newPassword) {
      e.newPassword = t("errorPasswordRequired");
    } else if (forgotForm.newPassword.length < 6) {
      e.newPassword = t("errorPasswordLength");
    }
    if (forgotForm.newPassword !== forgotForm.confirmPassword) {
      e.confirmPassword = t("errorPasswordMismatch");
    }
    return e;
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setForgotError("");
    const validationErrors = validateForgot();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setForgotBusy(true);
    const res = await resetPassword({
      mobile: forgotForm.mobile.trim(),
      newPassword: forgotForm.newPassword,
    });
    setForgotBusy(false);

    if (!res.ok) {
      if (res.error === "user_not_found") {
        setForgotError(res.message || t("forgotUserNotFound"));
      } else if (res.error === "database_error") {
        setForgotError(res.message || t("forgotDatabaseError"));
      } else {
        setForgotError(res.message || t("errorServer"));
      }
      return;
    }

    setForgotSuccess(true);
    setForgotForm({ mobile: "", newPassword: "", confirmPassword: "" });
    setErrors({});
    setTimeout(() => {
      setMode("login");
      setForgotSuccess(false);
    }, 2500);
  }

  function showForgot() {
    setMode("forgot");
    setSubmitError("");
    setErrors({});
    setForgotForm({ mobile: "", newPassword: "", confirmPassword: "" });
    setForgotError("");
    setForgotSuccess(false);
  }

  function showLogin() {
    setMode("login");
    setErrors({});
    setForgotError("");
    setForgotSuccess(false);
  }

  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          &#x1F468;&#x200D;&#x1F33E;
        </span>
        <h1 className="entry-title">{t("farmerLoginTitle")}</h1>
        <p className="entry-desc">{t("farmerLoginSubtitle")}</p>

        {successMessage && (
          <div
            className="form-success"
            style={{
              marginTop: "12px",
              padding: "12px 16px",
              borderRadius: "8px",
              background: "#e8f5e9",
              border: "1.5px solid #66bb6a",
              color: "#2e7d32",
              fontWeight: "600",
              fontSize: "14px",
              textAlign: "center",
            }}
          >
            ✅ {successMessage}
          </div>
        )}

        {Object.keys(errors).length > 0 && (
          <div className="form-error">
            {Object.values(errors).join(" ")}
          </div>
        )}

        {submitError && <div className="form-error">{submitError}</div>}

        {mode === "forgot" ? (
          <form className="auth-form" onSubmit={handleForgotSubmit} noValidate>
            <span className="entry-icon" aria-hidden="true">
              &#x1F511;
            </span>
            <h2 className="entry-title" style={{ fontSize: "20px" }}>
              {t("forgotPasswordTitle")}
            </h2>
            <p className="entry-desc">{t("forgotPasswordSubtitle")}</p>

            {forgotError && <div className="form-error">{forgotError}</div>}

            {forgotSuccess && (
              <div
                className="form-success"
                style={{
                  marginTop: "12px",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  background: "#e8f5e9",
                  border: "1.5px solid #66bb6a",
                  color: "#2e7d32",
                  fontWeight: "600",
                  fontSize: "14px",
                  textAlign: "center",
                }}
              >
                ✅ {t("passwordResetSuccess")}
              </div>
            )}

            <label className="field">
              <span className="field-label">{t("forgotMobileLabel")}</span>
              <input
                type="tel"
                inputMode="numeric"
                className="field-input"
                value={forgotForm.mobile}
                onChange={(e) => updateForgot("mobile", e.target.value)}
                placeholder={t("mobilePlaceholder")}
              />
            </label>

            <label className="field">
              <span className="field-label">{t("newPasswordLabel")}</span>
              <input
                type="password"
                className="field-input"
                value={forgotForm.newPassword}
                onChange={(e) => updateForgot("newPassword", e.target.value)}
                placeholder={t("newPasswordPlaceholder")}
              />
            </label>

            <label className="field">
              <span className="field-label">{t("confirmNewPasswordLabel")}</span>
              <input
                type="password"
                className="field-input"
                value={forgotForm.confirmPassword}
                onChange={(e) => updateForgot("confirmPassword", e.target.value)}
                placeholder={t("confirmNewPasswordPlaceholder")}
              />
            </label>

            {Object.keys(errors).length > 0 && (
              <div className="form-error">{Object.values(errors).join(" ")}</div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-large auth-submit"
              disabled={forgotBusy}
            >
              {forgotBusy ? t("submitting") : t("resetPassword")}
            </button>
          </form>
        ) : (
          <>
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

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  margin: "-4px 0 14px",
                }}
              >
                <button
                  type="button"
                  className="link"
                  onClick={showForgot}
                  style={{ background: "none", border: "none", cursor: "pointer", padding: "0" }}
                >
                  {t("forgotPassword")}
                </button>
              </div>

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
              <Link to="/farmer/register" className="link">
                {t("goToRegister")}
              </Link>
            </p>
          </>
        )}

        {mode === "forgot" && (
          <div style={{ marginTop: "14px", textAlign: "center" }}>
            <button
              type="button"
              className="link"
              onClick={showLogin}
              style={{ background: "none", border: "none", cursor: "pointer", padding: "0" }}
            >
              {t("backToLogin")}
            </button>
          </div>
        )}

        <div style={{ marginTop: "8px" }}>
          <Link to="/" className="back-link">
            <span aria-hidden="true">&#x2B05;</span> {t("backToHome")}
          </Link>
        </div>
      </div>
    </section>
  );
}
