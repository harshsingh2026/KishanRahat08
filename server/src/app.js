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
import mandiRouter from "./routes/mandi.js";
import agentRouter from "./routes/agent.js";

const app = express();

app.use(cors());
app.use(express.json({ type: (req) => {
  const ct = req.headers["content-type"] || "";
  // Skip multipart requests so multer can parse them
  return !ct.startsWith("multipart/form-data");
} }));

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
app.use("/api/mandi", mandiRouter);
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

// Simple error handler
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({ status: "error", message: "Internal server error" });
});

export default app;
