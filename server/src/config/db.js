import mongoose from "mongoose";
import { MONGODB_URI } from "../config/env.js";

// Reconnect policy: start fast, back off exponentially up to a cap, and keep
// retrying forever so the app heals itself after the laptop restarts, the
// network drops, or the public IP changes (Atlas Network Access).
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 30000;

let connecting = false;
let retryTimer = null;
let currentDelay = RETRY_BASE_MS;
let listenersAttached = false;
let lastError = null;
let lastReportedIp = "";
let loopStopped = false;

function isLikelyWhitelistEntryBlock(err) {
  const msg = err && err.message ? String(err.message) : "";
  return /whitelist|ip address|network access|cannot reach any servers|ssl alert|ssl routines|tlsv1 alert/i.test(msg);
}

async function getPublicIp() {
  try {
    const res = await fetch("https://api.ipify.org?format=json", {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return String(data.ip || "").trim();
  } catch {
    return "";
  }
}

// Atlas IP whitelist block is the #1 cause of "works at home, dead after a
// restart". When it happens, look up the device's current public IP once and
// tell the user exactly what to whitelist so their manual fix is zero-guess.
function reportWhitelistHint() {
  getPublicIp()
    .then((ip) => {
      if (!ip || ip === lastReportedIp) return;
      lastReportedIp = ip;
      console.warn(`⚠️  Atlas Network Access is blocking the current public IP: ${ip}`);
      console.warn(
        "   Add this IP in MongoDB Atlas > Network Access, or set it to\n" +
        "   'Allow access from anywhere' (0.0.0.0/0) for a dynamic/dev IP.\n" +
        "   The backend keeps retrying in the background and will connect " +
        "automatically once the whitelist allows this IP — no restart needed."
      );
    })
    .catch(() => {});
}

function scheduleReconnect() {
  if (loopStopped) return;
  if (retryTimer) return; // already armed
  const delay = currentDelay;
  currentDelay = Math.min(currentDelay * 2, RETRY_MAX_MS);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connectDB().catch(() => {
      // Reconnect loop is self-sustaining; failures are handled inside connectDB.
    });
  }, delay);
}

// Stop the background reconnect loop (used by the test runner so it can exit
// cleanly after exercising the offline/DB-down paths).
export function stopReconnectLoop() {
  loopStopped = true;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function attachConnectionEvents() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("connected", async () => {
    console.log("✅ MongoDB connected");
    currentDelay = RETRY_BASE_MS;
    try {
      const { default: Listing } = await import("../models/Listing.js");
      const demoCount = await Listing.countDocuments({ isDemo: true });
      if (demoCount === 0) {
        console.log("🌱 No demo records detected in MongoDB. Seeding initial prototype records...");
        const { seedDemoData } = await import("../scripts/seedDemoData.js");
        await seedDemoData();
      }
    } catch (seedErr) {
      console.warn("Could not check/seed demo data:", seedErr.message);
    }
  });

  mongoose.connection.on("reconnected", () => {
    console.log("✅ MongoDB reconnected");
    currentDelay = RETRY_BASE_MS;
  });

  mongoose.connection.on("disconnected", () => {
    // Connection dropped while running (sleep/wake, network loss). Kick the
    // reconnect loop; it also covers the case the driver gives up internally.
    if (!connecting && !retryTimer) {
      console.warn("🔌 MongoDB connection lost. Reconnecting…");
      scheduleReconnect();
    }
  });

  mongoose.connection.on("error", (err) => {
    lastError = err;
    console.error("❌ MongoDB connection error:", err.message);
  });
}

/**
 * Connect to MongoDB Atlas using MONGODB_URI from the root .env file.
 *
 * Resolves once a live connection is established. On failure it logs the
 * error, reports whitelist/network guidance when relevant, schedules a
 * background retry with backoff, and rethrows only for the initial caller so
 * the API can still start with the server reachable. Retry-loop calls swallow
 * the error and keep cycling.
 */
export async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string."
    );
  }

  attachConnectionEvents();

  // Single-flight guard: never stack overlapping mongoose.connect() calls.
  if (connecting) return;
  const readyState = mongoose.connection.readyState;
  if (readyState === 1 || readyState === 2) return; // already connected / connecting

  connecting = true;
  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      heartbeatFrequencyMS: 10000,
      socketTimeoutMS: 45000,
      // Fail fast instead of buffering queries while the connection is down.
      // Prevents auth lookups from hanging for seconds when Mongo is unreachable
      // (the error surfaces quickly and callers fall back to the dev store).
      bufferCommands: false,
      // Driver-managed connection pool. The pool is reused across requests so a
      // new TCP/TLS handshake is never opened per request.
      maxPoolSize: 50,
      minPoolSize: 5,
      maxIdleTimeMS: 30000,
    });
    lastError = null;
    currentDelay = RETRY_BASE_MS;
  } catch (err) {
    lastError = err;
    console.error("❌ MongoDB connection failed:", err.message);
    if (isLikelyWhitelistEntryBlock(err)) {
      reportWhitelistHint();
    }
    scheduleReconnect();
    throw err;
  } finally {
    connecting = false;
  }
}

// Track the status of the most recent database connection attempt
let dbStatus = "not_attempted";

export function getDBStatus() {
  if (!MONGODB_URI) return "no_uri_configured";
  const readyState = mongoose.connection.readyState;
  // 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return states[readyState] || "unknown";
}

export function getDBLastError() {
  return lastError ? lastError.message : null;
}

/**
 * Await database readiness up to timeoutMs.
 * Returns true if connected (readyState === 1), false if timed out.
 * Prevents race conditions during startup or reconnect cycles.
 */
export async function ensureDBConnected(timeoutMs = 8000) {
  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (mongoose.connection.readyState === 0 && !connecting) {
    connectDB().catch(() => {});
  }

  return new Promise((resolve) => {
    let timer = null;

    const onConnected = () => {
      cleanup();
      resolve(true);
    };

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      mongoose.connection.removeListener("connected", onConnected);
      mongoose.connection.removeListener("reconnected", onConnected);
    };

    timer = setTimeout(() => {
      cleanup();
      resolve(mongoose.connection.readyState === 1);
    }, timeoutMs);

    mongoose.connection.once("connected", onConnected);
    mongoose.connection.once("reconnected", onConnected);

    // Double-check in case connection completed right before listeners attached
    if (mongoose.connection.readyState === 1) {
      cleanup();
      resolve(true);
    }
  });
}