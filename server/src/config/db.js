import mongoose from "mongoose";
import { MONGODB_URI } from "../config/env.js";

/**
 * Connect to MongoDB Atlas using MONGODB_URI from the root .env file.
 *
 * If the connection cannot be established (for example Atlas network access
 * is not configured), the error is logged and propagated. We do NOT pretend
 * the connection succeeded.
 */
export async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string."
    );
  }

  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("✅ MongoDB connected");
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err.message);
    // Schedule background retry
    setTimeout(() => {
      connectDB().catch(() => {});
    }, 5000);
    throw err;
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
