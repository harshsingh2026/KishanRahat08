import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import { JWT_SECRET } from "../config/env.js";
import { findDevUserById } from "../models/DevUserStore.js";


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
    let user = null;
    if (mongoose.connection.readyState === 1) {
      user = await User.findById(payload.sub).catch(() => null);
    }
    if (!user) {
      user = findDevUserById(payload.sub);
    }
    if (!user) {
      return res.status(401).json({
        error: "invalid_token",
        message: "Your session is invalid or has expired. Please log in again.",
      });
    }
    req.user = user;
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
      Array.isArray(req.user.roles) && req.user.roles.includes(role);
    if (!allowedRoles.some(hasRole)) {
      return res.status(403).json({
        error: "forbidden",
        message: "You do not have permission to access this resource.",
      });
    }
    next();
  };
}
