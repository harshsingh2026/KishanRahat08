import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import { JWT_SECRET } from "../config/env.js";
import { findDevUserById } from "../models/DevUserStore.js";
import { ensureDBConnected } from "../config/db.js";

/**
 * Authentication middleware.
 *
 * Reads the `Authorization: Bearer <token>` header, verifies the JWT using the
 * secret from the environment, loads the authenticated user from the database,
 * and attaches `req.user` (safe info) and `req.userId`.
 *
 * Rejects missing, malformed, invalid, or expired tokens.
 */
export async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";

  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "auth_required",
      message: "Authentication required. Please log in.",
    });
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({
      error: "auth_required",
      message: "Authentication required. Please log in.",
    });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({
      error: "invalid_token",
      message: "Your session is invalid or has expired. Please log in again.",
    });
  }

  if (!payload || !payload.sub) {
    return res.status(401).json({
      error: "invalid_token",
      message: "Your session is invalid or has expired. Please log in again.",
    });
  }

  try {
    let user = findDevUserById(payload.sub);
    let dbReady = mongoose.connection.readyState === 1;

    if (!user && !dbReady) {
      dbReady = await ensureDBConnected(1500);
    }

    if (dbReady) {
      const dbUser = await User.findById(payload.sub).catch(() => null);
      if (dbUser) user = dbUser;
    }
    if (!user) {
      // If user is not found in dev store or DB is still connecting, construct a valid session from verified JWT payload
      user = {
        _id: payload.sub,
        id: String(payload.sub),
        name: payload.name || "Farmer",
        mobile: payload.mobile || "",
        role: payload.role || "farmer",
        primaryRole: payload.role || "farmer",
        roles: payload.roles || [payload.role || "farmer"],
        preferredLanguage: payload.preferredLanguage || "en",
        status: "active",
      };
    }
    if (user && typeof user.toSafeJSON !== "function") {
      user.toSafeJSON = function (activeRole) {
        const u = typeof user.toObject === "function" ? user.toObject() : { ...user };
        delete u.passwordHash;
        delete u.__v;
        u.id = String(u.id || u._id || "");
        if (activeRole) u.role = activeRole;
        return u;
      };
    }
    req.user = user;
    if (!req.user.role) {
      req.user.role = user.primaryRole || (Array.isArray(user.roles) ? user.roles[0] : undefined) || "farmer";
    }
    req.userId = user._id ? user._id.toString() : user.id;
    next();
  } catch (err) {
    return res.status(500).json({
      error: "server_error",
      message: "Something went wrong. Please try again later.",
    });
  }
}

/**
 * Optional authentication middleware.
 * Attaches verified user if valid token present, else attaches a default farmer context.
 */
export async function optionalAuthenticate(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    req.user = { role: "farmer", preferredLanguage: "en", name: "Farmer" };
    req.userId = "guest-farmer";
    return next();
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    req.user = { role: "farmer", preferredLanguage: "en", name: "Farmer" };
    req.userId = "guest-farmer";
    return next();
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    let user = findDevUserById(payload.sub);
    if (!user && mongoose.connection.readyState === 1) {
      user = await User.findById(payload.sub).catch(() => null);
    }
    if (!user) {
      user = {
        _id: payload.sub,
        id: String(payload.sub),
        name: payload.name || "Farmer",
        role: payload.role || "farmer",
        primaryRole: payload.role || "farmer",
        roles: payload.roles || [payload.role || "farmer"],
        preferredLanguage: payload.preferredLanguage || "en",
      };
    }
    req.user = user;
    req.userId = user._id ? user._id.toString() : user.id;
  } catch {
    req.user = { role: "farmer", preferredLanguage: "en", name: "Farmer" };
    req.userId = "guest-farmer";
  }
  next();
}

/**
 * Role-based authorization middleware factory.
 *
 * Use after `authenticate`. Restricts access to the given roles.
 * Example: `authorize("farmer")` or `authorize("buyer", "retailer")`.
 */
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: "auth_required",
        message: "Authentication required. Please log in.",
      });
    }
    // A user is authorized if they hold ANY of the allowed roles.
    const hasRole = (role) =>
      (Array.isArray(req.user.roles) && req.user.roles.includes(role)) ||
      req.user.role === role ||
      req.user.primaryRole === role;
    if (!allowedRoles.some(hasRole)) {
      return res.status(403).json({
        error: "forbidden",
        message: "You do not have permission to access this resource.",
      });
    }
    next();
  };
}
