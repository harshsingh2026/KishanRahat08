/**
 * API client for the AI assistant (real OpenAI-compatible LLM via the backend).
 *
 * Backend routes (see server/src/routes/ai.js):
 *   POST /api/ai/chat  -> open-ended assistant answer
 *   POST /api/ai/mandi -> mandi/market price estimate for a crop
 *   POST /api/ai/grade-quality -> AI visual crop grading (structured JSON)
 *
 * Both require the JWT (attached automatically here) and are only useful to a
 * signed-in user. The user's language/role are derived from the token on the
 * backend, so the client never chooses the language for the model.
 */

import { getToken } from "./auth.js";

const DEFAULT_TIMEOUT_MS = 15000;
const GRADING_TIMEOUT_MS = 60000;

async function request(path, body, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      ok: false,
      status: isTimeout ? 504 : 0,
      timedOut: isTimeout,
      data: {
        error: isTimeout ? "timeout" : "network",
        message: isTimeout
          ? "Request timed out. The AI model took too long to respond."
          : "Could not reach the server. Check your connection.",
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, timedOut: false, data };
}

async function requestFormData(path, formData, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  // DO NOT set Content-Type for FormData; the browser sets it automatically with the correct boundary

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method: "POST",
      headers,
      body: formData,
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      ok: false,
      status: isTimeout ? 504 : 0,
      timedOut: isTimeout,
      data: {
        error: isTimeout ? "timeout" : "network",
        message: isTimeout
          ? "Request timed out. The AI model took too long to respond."
          : "Could not reach the server. Check your connection.",
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, timedOut: false, data };
}

/** Ask the general assistant a question. Resolves to { ok, status, data }. */
export function askAI(message) {
  return request("/ai/chat", { message });
}

/** Get a mandi/market price estimate for a crop. Resolves to { ok, status, data }. */
export function askMandiPrice(crop) {
  return request("/ai/mandi", { crop });
}

/**
 * Analyze a crop photo and perform AI Visual Quality Grading.
 * Resolves to { ok, status, data }. Expects a File object or data URL; the backend
 * responds with a strict grade from ["Grade A","Grade B","Grade C","Rejected"]
 * plus a storedGrade (A/B/C/null) and approved flag.
 */
export async function gradeQuality(imageFileOrUrl, cropName) {
  const formData = new FormData();
  formData.append("cropName", cropName);
  
  if (imageFileOrUrl) {
    if (typeof imageFileOrUrl === 'string' && imageFileOrUrl.startsWith('data:image/')) {
      // Convert data URL to Blob
      const res = await fetch(imageFileOrUrl);
      const blob = await res.blob();
      formData.append("image", blob, "image.jpg");
    } else {
      formData.append("image", imageFileOrUrl);
    }
  }
  return requestFormData("/ai/grade-quality", formData, { timeoutMs: GRADING_TIMEOUT_MS });
}

/**
 * Dispatch user command to AI Action Agent route.
 * Resolves to { ok, status, data }.
 */
export function dispatchAgent(text, payload = {}) {
  return request("/agent/dispatch", { text, payload });
}
