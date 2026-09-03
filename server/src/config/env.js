import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load the root .env file (project root is three levels above this file)
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

export const PORT = process.env.PORT || 5000;
export const MONGODB_URI = process.env.MONGODB_URI || "";
export const JWT_SECRET = process.env.JWT_SECRET || "";
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// OpenAI-compatible LLM configuration for the AI voice assistant.
// OPENAI_API_KEY is required for real AI answers; without it the AI endpoint
// returns a clear "not configured" state instead of failing silently.
export const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
export const OPENAI_BASE_URL =
  process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
export const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

// Open Government Data (data.gov.in) platform key for the Agmarknet market
// price feed. Issued free after registration at data.gov.in. Without it the
// market rates endpoint returns a clear "not configured" state.
export const DATA_GOV_IN_API_KEY = process.env.DATA_GOV_IN_API_KEY || "";

export function requireEnv(name) {
  if (!process.env[name]) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return process.env[name];
}
