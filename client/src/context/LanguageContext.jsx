import { createContext, useContext, useState, useCallback } from "react";
import { translate, DEFAULT_LANGUAGE, supportedLanguages } from "@kishanrahat/shared";

/**
 * Global language context.
 *
 * Provides:
 *  - language:  the selected language code (e.g. "en", "hi", "or", "mr")
 *  - setLanguage
 *  - t(key, params): translate function bound to the current language
 *
 * All UI text must go through t() so that changing the language updates the
 * whole application immediately.
 *
 * The selected language is persisted to localStorage so it survives a page
 * refresh and stays applied after a login/logout.
 */

const LanguageContext = createContext();

const LANGUAGE_KEY = "kishanrahat_language";

const VALID_CODES = new Set(supportedLanguages.map((l) => l.code));

function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY);
    if (stored && VALID_CODES.has(stored)) {
      return stored;
    }
  } catch {
    /* ignore storage errors */
  }
  return DEFAULT_LANGUAGE;
}

function storeLanguage(language) {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    /* ignore storage errors */
  }
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(readStoredLanguage);

  const setLanguage = useCallback((lang) => {
    const next = VALID_CODES.has(lang) ? lang : DEFAULT_LANGUAGE;
    setLanguageState(next);
    storeLanguage(next);
  }, []);

  const t = useCallback(
    (key, params) => translate(language, key, params),
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
