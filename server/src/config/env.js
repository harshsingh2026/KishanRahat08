import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server/.env first if present, then root .env
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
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

// Google Gemini AI configuration for free vision inspection
export const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");

// Quality-AI (QAI): free, local, lightweight crop grading configuration.
// Model artifacts live under the server/ml/models/ directory. All values are
// optional - sensible default paths are resolved by vision_inspector.py.
// To skip the classifier entirely (pure OpenCV grading), set QAI_SKIP_CLASSIFIER=1.
export const QAI_CLASSIFIER_PATH = process.env.QAI_CLASSIFIER_PATH || "";
export const QAI_MODEL_LABELS = process.env.QAI_MODEL_LABELS || "";
export const QAI_REJECT_CLASSES = process.env.QAI_REJECT_CLASSES || "";
export const QAI_CLASSIFIER_THRESHOLD =
  process.env.QAI_CLASSIFIER_THRESHOLD || "0.6";
export const QAI_SKIP_CLASSIFIER =
  process.env.QAI_SKIP_CLASSIFIER === "1" ||
  process.env.QAI_SKIP_CLASSIFIER === "true";

// Razorpay Test Mode Configuration
export const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "rzp_test_TZ3gBvIi8w9phm";
export const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "lievFM7Stew597Tcz1FPVK4o";

export function requireEnv(name) {
  if (!process.env[name]) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return process.env[name];
}
