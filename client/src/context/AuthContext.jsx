import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import { login as apiLogin, register as apiRegister, getToken, setToken, clearToken } from "../api/auth.js";

/**
 * Global authentication context.
 *
 * Provides:
 *  - user:       the authenticated user's safe info (null when logged out)
 *  - token:      the JWT (null when logged out)
 *  - login(), register(), logout()
 *  - isAuthenticated
 *
 * On first load it restores the session from localStorage token and
 * lazily verifies it against the backend.
 */
const AuthContext = createContext();

const USER_KEY = "kishanrahat_user";

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function storeUser(user) {
  try {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    /* ignore storage errors */
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // On mount, if we have a stored token but no stored user profile,
    // attempt to fetch it from the backend.
    if (getToken() && !readStoredUser()) {
      (async () => {
        try {
          const res = await fetch("/api/auth/me", {
            headers: { Authorization: `Bearer ${getToken()}` },
          });
          if (res.ok) {
            const data = await res.json();
            setUser(data.user);
            storeUser(data.user);
          } else if (res.status === 401) {
            clearToken();
            setUser(null);
            storeUser(null);
          }
        } catch {
          // Leave the stored token for now; backend enforces auth anyway.
        }
      })();
    }
  }, []);

  const login = useCallback(async (credentials) => {
    setLoading(true);
    const res = await apiLogin(credentials);
    setLoading(false);
    if (res.ok) {
      setToken(res.data.token);
      setUser(res.data.user);
      storeUser(res.data.user);
      return { ok: true, user: res.data.user };
    }
    return { ok: false, error: res.data.error, message: res.data.message };
  }, []);

  const register = useCallback(async (payload) => {
    // DO NOT automatically log the user in during or after registration.
    // Clear any existing stored token or user so registration only creates the account.
    clearToken();
    setUser(null);
    storeUser(null);
    setLoading(true);
    const res = await apiRegister(payload);
    setLoading(false);
    if (res.ok) {
      return { ok: true };
    }
    return { ok: false, error: res.data.error, message: res.data.message };
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
    storeUser(null);
  }, []);

  const updateUser = useCallback((updatedUser) => {
    if (updatedUser) {
      setUser(updatedUser);
      storeUser(updatedUser);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getToken();
    if (!token) return null;
    try {
      const res = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          setUser(data.user);
          storeUser(data.user);
          return data.user;
        }
      }
    } catch (_) {}
    return null;
  }, []);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    loading,
    login,
    register,
    logout,
    updateUser,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
