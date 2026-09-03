import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";

const modules = [
  {
    path: "/farmer",
    key: "farmer",
    icon: "👨‍🌾",
  },
  {
    path: "/buyer",
    key: "buyer",
    icon: "🏪",
  },
  {
    path: "/retailer",
    key: "retailer",
    icon: "🛒",
  },
  {
    path: "/logistics",
    key: "logistics",
    icon: "🚚",
  },
];

/**
 * Main landing page: explains KishanRahat and shows the four
 * large square module cards.
 */
export default function Home() {
  const { t } = useLanguage();

  return (
    <section className="page-section">
      <div className="hero">
        <h1>{t("homeTitle")}</h1>
        <p>{t("homeSubtitle")}</p>

        <div className="lead-card">
          <p>
            <strong>{t("heroLetsGo")}</strong> — 👉 {t("chooseModule")}
          </p>
        </div>
      </div>

      <div className="module-grid">
        {modules.map((mod) => (
          <Link
            key={mod.path}
            to={mod.path}
            className="module-card"
            aria-label={t(mod.key)}
          >
            <span className="card-icon" aria-hidden="true">
              {mod.icon}
            </span>
            <span className="card-title">{t(mod.key)}</span>
            <span className="card-desc">{t(`${mod.key}Desc`)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
