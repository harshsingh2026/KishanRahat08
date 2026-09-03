import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";

/**
 * Reusable module entry page.
 * Shows a large icon, module name, simple explanation, Register and Login
 * buttons (placeholders for Phase 1) and a back-to-home link.
 */
export default function ModuleEntry({ moduleKey }) {
  const { t } = useLanguage();

  const icons = {
    farmer: "👨‍🌾",
    buyer: "🏪",
    retailer: "🛒",
    logistics: "🚚",
  };

  // Capitalize moduleKey for feature keys (e.g. featureFarmer1)
  const capKey = moduleKey.charAt(0).toUpperCase() + moduleKey.slice(1);

  return (
    <section className="entry-page page-section">
      <span className="entry-icon" aria-hidden="true">
        {icons[moduleKey]}
      </span>
      <h1 className="entry-title">{t(moduleKey)}</h1>
      <p className="entry-desc">{t(`${moduleKey}Desc`)}</p>
      
      <div style={{ marginTop: "2rem", marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.2rem", color: "var(--color-primary-dark)", marginBottom: "1rem" }}>
          {t("roleFeatures")}
        </h2>
        <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "8px", alignItems: "center" }}>
          <li>✅ {t(`feature${capKey}1`)}</li>
          <li>✅ {t(`feature${capKey}2`)}</li>
          <li>✅ {t(`feature${capKey}3`)}</li>
        </ul>
      </div>

      <p className="entry-note">{t("chooseStep", { module: t(moduleKey) })}</p>

      <div className="module-grid" style={{ maxWidth: "800px", margin: "0 auto" }}>
        <Link
          to={`/register?module=${moduleKey}`}
          className="module-card"
        >
          <span className="card-icon" aria-hidden="true">📝</span>
          <span className="card-title">{t("register")}</span>
          <span className="card-desc">{t("registerCardDesc")}</span>
        </Link>
        <Link
          to={`/login?module=${moduleKey}`}
          className="module-card"
        >
          <span className="card-icon" aria-hidden="true">🔐</span>
          <span className="card-title">{t("login")}</span>
          <span className="card-desc">{t("loginCardDesc")}</span>
        </Link>
      </div>

      <div style={{ marginTop: "2rem" }}>
        <Link to="/" className="back-link">
          <span aria-hidden="true">⬅</span> {t("backToHome")}
        </Link>
      </div>
    </section>
  );
}
