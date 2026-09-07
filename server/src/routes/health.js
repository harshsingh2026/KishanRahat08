import { Router } from "express";
import { getDBStatus, getDBLastError } from "../config/db.js";

const router = Router();

// Simple health check confirming the server is running.
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    message: "KishanRahat API is running",
    database: getDBStatus(),
    dbError: getDBLastError(),
    timestamp: new Date().toISOString(),
  });
});

export default router;
