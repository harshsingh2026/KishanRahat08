/**
 * VoiceActionContext for KisanRahat.
 *
 * Provides a centralized application-wide action bus and UI context tracker:
 * - Observes current route, active section, page, selection, and filters.
 * - Allows any active section (Logistics, Buyer, Retailer, Farmer, etc.)
 *   to register its voice-controllable action handlers.
 * - Dispatches universal voice actions directly to the active section handlers
 *   without duplicating business logic.
 */

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { UNIVERSAL_ACTIONS, ROUTE_SECTION_MAP, SECTION_ROUTES } from "../utils/universalIntentParser.js";

const VoiceActionContext = createContext(null);

export function VoiceActionProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  // Active section automatically synced with current URL pathname
  const [currentSection, setCurrentSection] = useState(() => {
    return ROUTE_SECTION_MAP[location.pathname] || "home";
  });

  const [currentPage, setCurrentPage] = useState("");
  const [currentEntity, setCurrentEntity] = useState(null);
  const [currentSelection, setCurrentSelection] = useState(null);
  const [currentFilters, setCurrentFilters] = useState({});
  const [availableItems, setAvailableItems] = useState([]);

  // Registry for active page/section action handlers
  const sectionHandlersRef = useRef({});

  useEffect(() => {
    const matched = ROUTE_SECTION_MAP[location.pathname] || "home";
    setCurrentSection(matched);
  }, [location.pathname]);

  /**
   * Register voice action handlers for an active page or section.
   */
  const registerSectionActions = useCallback((sectionName, handlers) => {
    sectionHandlersRef.current[sectionName] = {
      ...(sectionHandlersRef.current[sectionName] || {}),
      ...handlers,
    };
  }, []);

  /**
   * Unregister section action handlers upon unmount.
   */
  const unregisterSectionActions = useCallback((sectionName) => {
    delete sectionHandlersRef.current[sectionName];
  }, []);

  /**
   * Set the currently active item on screen (for "isko book karo" / contextual references).
   */
  const setSelectedEntity = useCallback((entity) => {
    setCurrentSelection(entity);
  }, []);

  /**
   * Execute a universal voice action against the active application state.
   */
  const executeUniversalAction = useCallback(
    async (actionPayload) => {
      if (!actionPayload || !actionPayload.action) return { ok: false, error: "Invalid action" };

      const { action, target, parameters = {} } = actionPayload;

      // Broadcast event across window for any listening components
      window.dispatchEvent(
        new CustomEvent("kisanrahat_voice_action", {
          detail: { action, target, parameters, currentSection, currentSelection },
        })
      );

      // 1. Navigation Action
      if (action === UNIVERSAL_ACTIONS.NAVIGATE) {
        const destRoute = SECTION_ROUTES[target] || (target?.startsWith("/") ? target : null);
        if (destRoute) {
          if (destRoute.includes("#")) {
            const [path, hash] = destRoute.split("#");
            navigate(path);
            setTimeout(() => {
              const el = document.getElementById(hash) || document.querySelector(`[data-section="${hash}"]`);
              if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 100);
          } else {
            navigate(destRoute);
          }
          return { ok: true, navigatedTo: destRoute };
        }
      }

      // 2. Go Back / Go Home
      if (action === UNIVERSAL_ACTIONS.GO_BACK) {
        window.history.back();
        return { ok: true, action: "back" };
      }
      if (action === UNIVERSAL_ACTIONS.GO_HOME) {
        navigate("/");
        return { ok: true, action: "home" };
      }

      // 3. Delegate to section-specific handlers if registered
      const activeHandlers =
        (target && sectionHandlersRef.current[target]) ||
        sectionHandlersRef.current[currentSection] ||
        {};

      if (action === UNIVERSAL_ACTIONS.SELECT && typeof activeHandlers.onSelect === "function") {
        const res = await activeHandlers.onSelect(parameters, currentSelection);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.BOOK && typeof activeHandlers.onBook === "function") {
        const res = await activeHandlers.onBook(parameters, currentSelection);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.FILTER && typeof activeHandlers.onFilter === "function") {
        const res = await activeHandlers.onFilter(parameters);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.SHOW) {
        if (typeof activeHandlers.onShow === "function") {
          const res = await activeHandlers.onShow(parameters);
          return { ok: true, result: res };
        }
        if (typeof activeHandlers.onFilter === "function") {
          const res = await activeHandlers.onFilter(parameters);
          return { ok: true, result: res };
        }
      }

      if (action === UNIVERSAL_ACTIONS.UPDATE && typeof activeHandlers.onUpdate === "function") {
        const res = await activeHandlers.onUpdate(parameters);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.SORT && typeof activeHandlers.onSort === "function") {
        const res = await activeHandlers.onSort(parameters);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.SEARCH && typeof activeHandlers.onSearch === "function") {
        const res = await activeHandlers.onSearch(parameters);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.CREATE && typeof activeHandlers.onCreate === "function") {
        const res = await activeHandlers.onCreate(parameters);
        return { ok: true, result: res };
      }

      if (action === UNIVERSAL_ACTIONS.OPEN && typeof activeHandlers.onOpen === "function") {
        const res = await activeHandlers.onOpen(parameters);
        return { ok: true, result: res };
      }

      return { ok: true, action, target };
    },
    [currentSection, currentSelection, navigate]
  );

  const contextValue = {
    currentRoute: location.pathname,
    currentSection,
    setCurrentSection,
    currentPage,
    setCurrentPage,
    currentEntity,
    setCurrentEntity,
    currentSelection,
    setCurrentSelection: setSelectedEntity,
    currentFilters,
    setCurrentFilters,
    availableItems,
    setAvailableItems,
    sectionActions: sectionHandlersRef.current,
    navigate,
    registerSectionActions,
    unregisterSectionActions,
    executeUniversalAction,
  };

  return (
    <VoiceActionContext.Provider value={contextValue}>
      {children}
    </VoiceActionContext.Provider>
  );
}

export function useVoiceContext() {
  const ctx = useContext(VoiceActionContext);
  if (!ctx) {
    // Provide safe fallback if used outside provider
    return {
      currentRoute: typeof window !== "undefined" ? window.location.pathname : "/",
      currentSection: "home",
      currentSelection: null,
      currentFilters: {},
      availableItems: [],
      registerSectionActions: () => {},
      unregisterSectionActions: () => {},
      executeUniversalAction: async () => ({ ok: false }),
    };
  }
  return ctx;
}
