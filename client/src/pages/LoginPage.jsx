import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";

// Maps module keys (URL segment) to backend role codes.
export const MODULE_ROLES = {
  farmer: "farmer",
  buyer: "wholesaler",
  wholesaler: "wholesaler",
  retailer: "retailer",
  logistics: "logistics",
};

// Role code -> translation key for its display label.
export const ROLE_LABEL_KEY = {
  farmer: "roleFarmer",
  buyer: "roleBuyer",
  wholesaler: "roleBuyer",
  retailer: "roleRetailer",
  logistics: "roleLogistics",
};

// Returns the dashboard route for a role code.
export function dashboardPath(role) {
  switch (role) {
    case "buyer":
    case "wholesaler":
      return "/buyer/dashboard";
    case "retailer":
      return "/retailer/dashboard";
    case "logistics":
      return "/logistics/dashboard";
    case "farmer":
    default:
      return "/farmer";
  }
}

// Icons used in both the role-selection grid and the login form header.
const ROLE_ICONS = {
  farmer: "👨‍🌾",
  buyer: "🏪",
  wholesaler: "🏪",
  retailer: "🛒",
  logistics: "🚚",
};

// The four selectable modules shown when no ?module= param is present.
const SELECTABLE_MODULES = ["farmer", "buyer", "retailer", "logistics"];

/**
 * Role-aware login page.
 *
 * When the URL contains a valid ?module= (or ?role=) param the component
 * renders the login form for that role directly.
 *
 * When NO module is specified (e.g. user clicked the global header "Login"
 * button) it first shows a role-selection grid so the user can pick their
 * portal before entering credentials.
 */
export default function LoginPage() {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const param = searchParams.get("module") || searchParams.get("role");
  // Only resolve to a role when a valid param was explicitly provided.
  const role = param && MODULE_ROLES[param] ? MODULE_ROLES[param] : null;

  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function selectRole(moduleKey) {
    setSearchParams({ module: moduleKey });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await login({ mobile, password, role });
    setBusy(false);

    if (!res.ok) {
      if (res.error === "invalid_credentials") {
        setError(t("errorInvalidCredentials"));
      } else if (res.error === "user_not_found") {
        setError(res.message || "No account found with this mobile number.");
      } else if (res.message) {
        setError(res.message);
      } else {
        setError(t("errorServer"));
      }
      return;
    }

    const targetRole = role || res.user?.role || res.user?.primaryRole || "farmer";
    navigate(dashboardPath(targetRole));
  }

  /* ------------------------------------------------------------------ */
  /* Role-selection screen (no module param)                             */
  /* ------------------------------------------------------------------ */
  if (!role) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card" style={{ maxWidth: 560 }}>
          <span className="entry-icon" aria-hidden="true">🔐</span>
          <h1 className="entry-title">{t("login")}</h1>
          <p className="entry-desc">{t("chooseModule")}</p>

          <div className="module-grid" style={{ marginTop: 20, gap: 14 }}>
            {SELECTABLE_MODULES.map((mod) => (
              <button
                key={mod}
                type="button"
                className="module-card"
                style={{ minHeight: 160, cursor: "pointer" }}
                onClick={() => selectRole(mod)}
              >
                <span className="card-icon" aria-hidden="true">
                  {ROLE_ICONS[mod]}
                </span>
                <span className="card-title">{t(mod)}</span>
              </button>
            ))}
          </div>

          <div style={{ marginTop: 16 }}>
            <Link to="/" className="back-link">
              <span aria-hidden="true">⬅</span> {t("backToHome")}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Login form (role already chosen)                                    */
  /* ------------------------------------------------------------------ */
  return (
    <section className="auth-page page-section">
      <div className="auth-card">
        <span className="entry-icon" aria-hidden="true">
          {ROLE_ICONS[role] || "🔐"}
        </span>
        <h1 className="entry-title">
          {t("loginTitle", { module: t(ROLE_LABEL_KEY[role]) })}
        </h1>
        <p className="entry-desc">{t("authSubtitle")}</p>

        {error && <div className="form-error">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">{t("mobileLabel")}</span>
            <input
              type="tel"
              inputMode="numeric"
              className="field-input"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder={t("mobilePlaceholder")}
              required
            />
          </label>

          <label className="field">
            <span className="field-label">{t("passwordLabel")}</span>
            <input
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("passwordPlaceholder")}
              required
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
          <Link to={`/register?module=${param}`} className="link">
            {t("goToRegister")}
          </Link>
        </p>

        <div style={{ marginTop: "8px", display: "flex", gap: "16px", justifyContent: "center", flexWrap: "wrap" }}>
          <Link to="/login" className="back-link">
            <span aria-hidden="true">⬅</span> {t("chooseModule")}
          </Link>
          <Link to="/" className="back-link">
            <span aria-hidden="true">🏠</span> {t("backToHome")}
          </Link>
        </div>
      </div>
    </section>
  );
}
