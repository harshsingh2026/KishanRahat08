import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const ADMIN_FEATURE_DEFS = [
  {
    id: "analytics",
    titleKey: "featAdminAnalyticsTitle",
    descKey: "featAdminAnalyticsDesc",
    tagKey: "featAdminAnalyticsTag",
    icon: "📊",
  },
  {
    id: "verification",
    titleKey: "featAdminVerifTitle",
    descKey: "featAdminVerifDesc",
    tagKey: "featAdminVerifTag",
    icon: "🛡️",
  },
  {
    id: "disputes",
    titleKey: "featAdminDisputesTitle",
    descKey: "featAdminDisputesDesc",
    tagKey: "featAdminDisputesTag",
    icon: "⚖️",
  },
  {
    id: "mandi",
    titleKey: "featAdminMandiTitle",
    descKey: "featAdminMandiDesc",
    tagKey: "featAdminMandiTag",
    icon: "📈",
  },
];

export default function AdminDashboard() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [selectedFeature, setSelectedFeature] = useState(null);
  const activeSectionRef = useRef(null);

  const features = ADMIN_FEATURE_DEFS.map((f) => ({
    ...f,
    title: t(f.titleKey),
    desc: t(f.descKey),
    tag: t(f.tagKey),
  }));

  const activeFeatureObj = features.find((f) => f.id === selectedFeature);

  function handleCardClick(featureId) {
    if (selectedFeature === featureId) {
      setSelectedFeature(null);
    } else {
      setSelectedFeature(featureId);
      setTimeout(() => {
        activeSectionRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 50);
    }
  }

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">🛡️</span>
        <h1>{t("adminHubTitle")}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{user?.name || "Administrator"}</strong> ({t("roleAdmin")})
        </p>
      </div>

      <div className="dashboard-welcome">
        <span className="dashboard-welcome-title">
          {t("adminHubTitle")}
        </span>
        <span className="dashboard-welcome-date">
          {t("adminHubSubtitle")}
        </span>
      </div>

      {!selectedFeature ? (
        <section className="dash-section logistics-features-section" id="admin-features-hub">
          <div className="dash-section-head">
            <span className="dash-section-icon" aria-hidden="true">⚙️</span>
            <div>
              <h2>{t("adminHubTitle")}</h2>
              <p className="dash-row-sub" style={{ marginTop: "2px" }}>
                {t("adminHubSubtitle")}
              </p>
            </div>
          </div>

          <div className="logistics-features-grid">
            {features.map((feat) => (
              <div
                key={feat.id}
                id={`card-feature-${feat.id}`}
                role="button"
                tabIndex={0}
                className="logistics-feature-card"
                onClick={() => handleCardClick(feat.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCardClick(feat.id);
                  }
                }}
              >
                <div className="logistics-card-top">
                  <div className="logistics-card-icon-wrap" aria-hidden="true">
                    {feat.icon}
                  </div>
                  <span className="logistics-card-tag">{feat.tag}</span>
                </div>

                <h3 className="logistics-card-title">{feat.title}</h3>
                <p className="logistics-card-desc">{feat.desc}</p>

                <div className="logistics-card-action">
                  <span>{t("openFeature")}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div ref={activeSectionRef} id="admin-active-view" className="logistics-detail-container" style={{ marginTop: "24px" }}>
          <div className="logistics-detail-header">
            <div className="logistics-detail-title-wrap">
              <span style={{ fontSize: "1.8rem" }} aria-hidden="true">
                {activeFeatureObj?.icon}
              </span>
              <div>
                <h2>{activeFeatureObj?.title}</h2>
                <span className="dash-row-sub">{activeFeatureObj?.desc}</span>
              </div>
            </div>
            <button
              type="button"
              id="btn-back-to-admin-hub"
              className="btn btn-outline logistics-back-btn"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToAdminHub")}
            </button>
          </div>

          <div className="logistics-detail-content">
            <section className="dash-section">
              <div className="dash-section-head">
                <span className="dash-section-icon" aria-hidden="true">{activeFeatureObj?.icon}</span>
                <h2>{activeFeatureObj?.title}</h2>
              </div>
              <p style={{ color: "#64748b", margin: "8px 0 16px" }}>{activeFeatureObj?.desc}</p>
              <div className="notice" style={{ marginTop: "12px" }}>
                {t("featureComingSoon")}
              </div>
            </section>
          </div>

          <div style={{ marginTop: "24px" }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setSelectedFeature(null)}
            >
              {t("backToAdminHub")}
            </button>
          </div>
        </div>
      )}

      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">
          {t("backToHome")}
        </Link>
      </div>
    </section>
  );
}
