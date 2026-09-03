import app from "./app.js";
import { PORT } from "./config/env.js";
import { connectDB, getDBStatus } from "./config/db.js";

async function start() {
  // Attempt the database connection, but log and continue so the API
  // health endpoint stays available even if the DB is unreachable.
  try {
    await connectDB();
  } catch (err) {
    console.log(
      "Database is not connected. The API will still start so you can test /api/health."
    );
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 KishanRahat API running on http://0.0.0.0:${PORT} (network accessible)`);
    console.log(`Database status: ${getDBStatus()}`);
  });
}

start();
