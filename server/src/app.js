import express from "express";
import cors from "cors";

import healthRouter from "./routes/health.js";
import authRouter from "./routes/auth.js";
import usersRouter from "./routes/users.js";
import farmersRouter from "./routes/farmers.js";
import farmerRouter from "./routes/farmer.js";
import buyersRouter from "./routes/buyers.js";
import retailersRouter from "./routes/retailers.js";
import logisticsRouter from "./routes/logistics.js";
import ordersRouter from "./routes/orders.js";
import paymentsRouter from "./routes/payments.js";
import voiceRouter from "./routes/voice.js";
import trackingRouter from "./routes/tracking.js";
import aiRouter from "./routes/ai.js";
import marketsRouter from "./routes/markets.js";
import listingsRouter from "./routes/listings.js";
import rfqsRouter from "./routes/rfqs.js";
import contractsRouter from "./routes/contracts.js";
import clustersRouter from "./routes/clusters.js";
import notificationsRouter from "./routes/notifications.js";
import groupOrdersRouter from "./routes/groupOrders.js";
import auditsRouter from "./routes/audits.js";
import wholesalerReviewsRouter from "./routes/wholesalerReviews.js";
import backhaulRouter from "./routes/backhaul.js";
import milkRunRouter from "./routes/milkRun.js";
import transitClockRouter from "./routes/transitClock.js";
import navigationRouter from "./routes/navigation.js";
import inspectionsRouter from "./routes/inspections.js";
import complaintsRouter from "./routes/complaints.js";
import feedbackRouter from "./routes/feedback.js";
import paymentAccountsRouter from "./routes/paymentAccounts.js";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import agentRouter from "./routes/agent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, "../uploads");
if (!fs.existsSync(path.join(uploadsDir, "videos"))) {
  fs.mkdirSync(path.join(uploadsDir, "videos"), { recursive: true });
}

const app = express();

app.use(cors());
app.use(express.json({
  limit: "50mb",
  type: (req) => {
    const ct = req.headers["content-type"] || "";
    // Skip multipart requests so multer can parse them
    return !ct.startsWith("multipart/form-data");
  },
}));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Serve static uploaded videos and media
app.use("/uploads", express.static(uploadsDir));
app.use("/api/uploads", express.static(uploadsDir));

// Mounted API routes
app.use("/api", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/farmers", farmersRouter);
app.use("/api/farmer", farmerRouter);
app.use("/api/buyers", buyersRouter);
app.use("/api/retailers", retailersRouter);
app.use("/api/retailer", retailersRouter);
app.use("/api/logistics", logisticsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/voice", voiceRouter);
app.use("/api/tracking", trackingRouter);
app.use("/api/ai", aiRouter);
app.use("/api/agent", agentRouter);
app.use("/api/markets", marketsRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/rfqs", rfqsRouter);
app.use("/api/contracts", contractsRouter);
app.use("/api/clusters", clustersRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/group-orders", groupOrdersRouter);
app.use("/api/audits", auditsRouter);
app.use("/api/wholesalers", wholesalerReviewsRouter);
app.use("/api/backhaul", backhaulRouter);
app.use("/api/milk-run", milkRunRouter);
app.use("/api/transit-clock", transitClockRouter);
app.use("/api/navigation", navigationRouter);
app.use("/api/inspections", inspectionsRouter);
app.use("/api/complaints", complaintsRouter);
app.use("/api/feedback", feedbackRouter);
app.use("/api/payment-accounts", paymentAccountsRouter);

// Centralized error handler
app.use((err, req, res, next) => {
  console.error("API Error:", err.message || err);
  if (err.type === "entity.too.large" || err.status === 413) {
    return res.status(413).json({
      error: "payload_too_large",
      message: "Uploaded image or payload size is too large (limit: 50MB).",
    });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ error: "validation", message: err.message });
  }
  res.status(err.status || 500).json({
    error: err.code || "server_error",
    message: err.message || "Internal server error",
  });
});

export default app;
