import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { ROLE_LABEL_KEY } from "./LoginPage.jsx";

const ROLE_ICON = {
  farmer: "👨‍🌾",
  buyer: "🏪",
  retailer: "🛒",
  logistics: "🚚",
  admin: "🛡️",
};

/**
 * Protected role dashboard. Rendered only when the authenticated user's role
 * matches the dashboard. Backend also enforces this (see server routes).
 */
export default function RoleDashboard({ role }) {
  const { t } = useLanguage();
  const { user } = useAuth();

  const features = [
    { key: "aiVoiceAssistant", icon: "🎤", only: "farmer" },
    { key: "myProduce", icon: "🌾", only: "farmer" },
    { key: "marketPrices", icon: "💰" },
    { key: "myOrders", icon: "📦" },
    { key: "trackDelivery", icon: "🚚" },
    { key: "payments", icon: "💳" },
  ];

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">
          {ROLE_ICON[role]}
        </span>
        <h1>{t("roleDashboardTitle", { module: t(ROLE_LABEL_KEY[role]) })}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{user?.name}</strong> ({t(ROLE_LABEL_KEY[role])})
        </p>
      </div>

      <div className="notice">{t("dashboardNotLive")}</div>

      <div className="dashboard-grid">
        {features
          .filter((f) => !f.only || f.only === role)
          .map((feature) => (
            <div key={feature.key} className="feature-card">
              <span className="card-icon" aria-hidden="true">
                {feature.icon}
              </span>
              <span className="card-title">{t(feature.key)}</span>
              <span className="card-desc">{t(`${feature.key}Desc`)}</span>
              <span className="badge">{t("featureComingSoon")}</span>
            </div>
          ))}

        {role === "farmer" && (
          <div className="feature-card">
            <span className="card-icon" aria-hidden="true">
              🎤
            </span>
            <span className="card-title">{t("voiceRegister")}</span>
            <span className="card-desc">{t("voiceRegisterDesc")}</span>
            <span className="badge">{t("voiceRegisterNote")}</span>
          </div>
        )}
      </div>

      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">
          {t("backToHome")}
        </Link>
      </div>
    </section>
  );
}
