/**
 * Thin API client for the KishanRahat backend.
 *
 * All requests send JSON and (when available) attach the JWT Bearer token
 * from localStorage. Uses the Vite dev-server proxy ("/api" -> backend).
 */

const TOKEN_KEY = "kishanrahat_token";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    /* ignore storage errors */
  }
}

export function clearToken() {
  setToken(null);
}

async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { ok: false, status: 0, data: { error: "network", message: "Server is unreachable. Please check your connection." } };
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

export function register(payload) {
  return request("/auth/register", { method: "POST", body: payload });
}

export function login(payload) {
  return request("/auth/login", { method: "POST", body: payload });
}

export function resetPassword(payload) {
  return request("/auth/forgot-password", { method: "POST", body: payload });
}

export function getDashboard(role) {
  return request(`/${role}`);
}

export function updateProfile(payload) {
  return request("/auth/profile", { method: "PATCH", body: payload });
}

export function getProfile() {
  return request("/auth/me");
}
