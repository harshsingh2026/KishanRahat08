import { Link, useSearchParams } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";

/**
 * Placeholder page used for registration and login routes.
 * Real authentication is implemented in a later phase.
 */
export default function PlaceholderPage({ mode }) {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const moduleKey = searchParams.get("module") || "farmer";

  const title = mode === "register" ? t("register") : t("login");

  return (
    <section className="placeholder-page page-section">
      <h1>
        {title} — {t(moduleKey)}
      </h1>
      <p>{t("comingSoon")}</p>
      <div style={{ marginTop: "24px" }}>
        <Link to={"/" + moduleKey} className="btn btn-outline">
          {t("backToHome")}
        </Link>
      </div>
    </section>
  );
}
