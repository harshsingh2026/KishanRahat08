import dns from "dns";
import app from "./app.js";
import { PORT } from "./config/env.js";

// Ensure Node.js fetch prioritizes IPv4 to avoid IPv6 hang/timeouts on external APIs
dns.setDefaultResultOrder("ipv4first");

process.on("unhandledRejection", (reason, promise) => {
  console.warn("⚠️ Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (err) => {
  console.warn("⚠️ Uncaught Exception:", err.message);
});
import { connectDB, getDBStatus } from "./config/db.js";
import {
  loadDevUsersFromDisk,
  setDevStorePersistence,
} from "./models/DevUserStore.js";
import {
  loadDevProduceFromDisk,
  setDevProducePersistence,
} from "./models/DevProduceStore.js";
import { seedDevDemoOrders } from "./models/DevOrderStore.js";
import { seedDevDemoContracts } from "./models/DevContractStore.js";
import {
  loadDevPaymentsFromDisk,
  setDevPaymentPersistence,
} from "./models/DevPaymentStore.js";
import {
  loadDevExpensesFromDisk,
  setDevExpensePersistence,
} from "./models/DevFarmExpenseStore.js";

async function start() {
  // Persist the offline fallback user store so accounts survive restarts while
  // MongoDB is temporarily unreachable (previously users were "lost" and forced
  // to re-register on the next login).
  setDevStorePersistence({ enabled: true });
  loadDevUsersFromDisk();

  setDevPaymentPersistence({ enabled: true });
  loadDevPaymentsFromDisk();

  // Seed demo orders + shipments AFTER the persisted user ids are restored so
  // the ObjectIds match the accounts returned by login (Farmer Dashboard
  // "Orders & Live Delivery Tracking" shows live records for the demo farmer).
  seedDevDemoOrders();

  // Seed demo forward contracts for Wholesaler Flexible Logistics demonstration
  seedDevDemoContracts();

  // Persist produce listings
  setDevProducePersistence({ enabled: true });
  loadDevProduceFromDisk();

  // Persist farm expenses & break-even data
  setDevExpensePersistence({ enabled: true });
  loadDevExpensesFromDisk();

  // Attempt the database connection, but log and continue so the API
  // health endpoint stays available even if the DB is unreachable.
  try {
    await connectDB();
  } catch (err) {
    console.log(
      "Database is not connected. The API will still start so you can test /api/health."
    );
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 KishanRahat API running on http://0.0.0.0:${PORT} (network accessible)`);
    console.log(`Database status: ${getDBStatus()}`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`⚠️ Port ${PORT} is already in use. Trying port ${Number(PORT) + 1}...`);
      app.listen(Number(PORT) + 1, "0.0.0.0", () => {
        console.log(`🚀 KishanRahat API running on http://0.0.0.0:${Number(PORT) + 1} (fallback port)`);
        console.log(`Database status: ${getDBStatus()}`);
      });
    } else {
      console.error("Server error:", err.message);
    }
  });
}

start();
