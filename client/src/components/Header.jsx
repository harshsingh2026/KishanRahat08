import { Link, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { supportedLanguages } from "@kishanrahat/shared";

/**
 * Global header shown on every page.
 * Contains the logo, global language selector, a voice/speaker
 * accessibility button, and a login/logout button depending on auth state.
 */
export default function Header() {
  const { language, setLanguage, t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Keep the <html> lang attribute in sync with the selected language.
  const handleChange = (e) => setLanguage(e.target.value);

  useEffect(() => {
    document.documentElement.setAttribute("lang", language);
  }, [language]);

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <header className="app-header">
      <div className="header-inner">
        <Link to="/" className="logo">
          <span className="logo-icon">🌾</span>
          <span>{t("appName")}</span>
        </Link>

        <div className="header-actions">
          <label className="visually-hidden" htmlFor="language-select">
            {t("languageLabel")}
          </label>
          <select
            id="language-select"
            className="language-select"
            aria-label={t("languageLabel")}
            value={language}
            onChange={handleChange}
          >
            {supportedLanguages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeLabel}
              </option>
            ))}
          </select>

          <button type="button" className="icon-btn" aria-label={t("voiceAccessibility")} title={t("voiceAccessibility")}>
            <span aria-hidden="true">🔊</span>
            <span>{t("voiceAccessibility")}</span>
          </button>

          {user ? (
            <>
              <span className="welcome-chip">{user.name}</span>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                {t("logout")}
              </button>
            </>
          ) : (
            <Link to="/login" className="btn btn-primary">
              {t("login")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
