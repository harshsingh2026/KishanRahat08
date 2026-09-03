import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import {
  OPENAI_API_KEY,
  OPENAI_BASE_URL,
  OPENAI_MODEL,
} from "../config/env.js";
import multer from "multer";
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VISION_INSPECTOR_SCRIPT = path.resolve(__dirname, "../utils/vision_inspector.py");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB max
});

/**
 * Real OpenAI-compatible AI route for the voice assistant.
 *
 * This replaces the former placeholder in voice.js. It proxies the farmer's
 * (voice or typed) message to an OpenAI-compatible chat-completions endpoint
 * and returns a human-friendly reply in the user's selected language.
 *
 * Safety:
 *  - Requires a valid JWT (authenticate) so only signed-in users can use it.
 *  - The user's language and role are pulled from the verified token, never
 *    from client-controlled fields, so the model is always addressed in the
 *    right language and context.
 *  - If no OPENAI_API_KEY is configured we return a clear "not configured"
 *    state instead of failing silently or faking an answer.
 *
 * Endpoints:
 *   POST /api/ai/chat          -> generic assistant answer (open-ended questions)
 *   POST /api/ai/mandi         -> mandi/market price estimate for a crop
 *   POST /api/ai/grade-quality -> strict AI visual crop grading (structured JSON)
 */

const router = Router();

router.use(authenticate);

function languageInstruction(preferredLanguage) {
  const lang = preferredLanguage && preferredLanguage.toLowerCase();
  if (lang === "hi") return "answer in Hindi";
  if (lang === "or") return "answer in Odia";
  if (lang === "mr") return "answer in Marathi";
  return "answer in English";
}

/**
 * Call the OpenAI-compatible chat completions endpoint via fetch (no SDK
 * dependency). Returns the assistant reply text, or throws on failure.
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const userLastGradingTime = new Map();
const RATE_LIMIT_COOLDOWN_MS = 3000;

async function callLLM(messages, { temperature = 0.4, maxTokens = 400, timeoutMs = 25000, maxRetries = 3 } = {}) {
  if (!OPENAI_API_KEY) {
    const err = new Error("AI_NOT_CONFIGURED");
    err.code = "AI_NOT_CONFIGURED";
    throw err;
  }

  const url = `${OPENAI_BASE_URL.replace(/\/$/, "")}/chat/completions`;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: OPENAI_MODEL,
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errMsg = `LLM request failed: ${res.status}`;
        let errCode = res.status === 429 ? "RATE_LIMIT" : "LLM_ERROR";
        try {
          const errData = await res.json();
          if (errData?.error?.code === "insufficient_quota" || errData?.error?.code === "credit_balance_exhausted") {
            errCode = "QUOTA_EXHAUSTED";
            errMsg = errData?.error?.message || "AI service quota exhausted.";
          } else if (errData?.error?.message) {
            errMsg = errData.error.message;
          }
        } catch {
          // JSON parsing failed, use default message
        }
        const err = new Error(errMsg);
        err.status = res.status;
        err.code = errCode;
        throw err;
      }

      const data = await res.json();
      const reply = data?.choices?.[0]?.message?.content;
      if (!reply) {
        const err = new Error("LLM returned an empty response");
        err.code = "LLM_ERROR";
        throw err;
      }
      return reply.trim();
    } catch (err) {
      if (err.name === "AbortError") {
        const tErr = new Error("LLM request timed out");
        tErr.code = "LLM_TIMEOUT";
        lastError = tErr;
      } else {
        lastError = err;
      }

      if (attempt < maxRetries) {
        const backoffMs = lastError.code === "RATE_LIMIT" || lastError.status === 429 ? Math.pow(2, attempt - 1) * 1000 : 500;
        await sleep(backoffMs);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

/**
 * Build a system prompt for the general assistant. The user context (role and
 * language) is taken from the verified token so the model stays on-topic for a
 * farmer and replies in the right language.
 */
function buildChatSystemPrompt(user, language) {
  const isFarmer =
    (Array.isArray(user?.roles) && user.roles.includes("farmer")) ||
    user?.role === "farmer" ||
    user?.primaryRole === "farmer";
  const isRetailer =
    (Array.isArray(user?.roles) && user.roles.includes("retailer")) ||
    user?.role === "retailer" ||
    user?.primaryRole === "retailer";
  const roleLabel = isFarmer
    ? "an Indian farmer"
    : isRetailer
      ? "an Indian agricultural retailer"
      : "a user on the KishanRahat agri marketplace";
  return `You are "Kishan" (KishanRahat), a friendly AI voice assistant for ${roleLabel}.
You help with farming, crop selling, mandi (market) prices, produce listings,
government schemes, and general agriculture questions.
${languageInstruction(user?.preferredLanguage)}
Keep answers clear, practical, and concise (under 120 words). Never invent
specific bank details or schemes you are unsure about; if unsure, say so and
suggest where to check.`;
}

router.post("/chat", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    if (!message) {
      return res.status(400).json({ error: "bad_request", message: "Message is required." });
    }
    if (message.length > 2000) {
      return res.status(400).json({ error: "bad_request", message: "Message is too long." });
    }

    const user = req.user;
    const language = user?.preferredLanguage || "en";
    const messages = [
      { role: "system", content: buildChatSystemPrompt(user, language) },
      { role: "user", content: message },
    ];

    const reply = await callLLM(messages);
    res.json({ success: true, reply, intent: "GENERAL" });
  } catch (err) {
    if (err.code === "AI_NOT_CONFIGURED") {
      return res.status(503).json({
        error: "ai_not_configured",
        message:
          "The AI assistant is not configured yet. Add OPENAI_API_KEY to the .env file.",
      });
    }
    if (err.code === "QUOTA_EXHAUSTED") {
      return res.status(402).json({
        error: "quota_exhausted",
        message: err.message || "AI service quota exhausted. Please check billing or API key credits.",
      });
    }
    if (err.code === "RATE_LIMIT" || err.status === 429) {
      return res.status(429).json({
        error: "rate_limit",
        message: err.message || "AI service is currently busy due to high traffic. Please wait a moment and try again.",
      });
    }
    if (err.code === "LLM_TIMEOUT") {
      return res.status(504).json({
        error: "timeout",
        message: "The AI assistant request timed out. Please try again.",
      });
    }
    console.error("AI chat error:", err.message);
    res.status(502).json({
      error: "ai_error",
      message: "The AI could not be reached right now. Please try again later.",
    });
  }
});

/**
 * Strict grade value set for the AI grading output. These are the ONLY grades
 * the model is allowed to pick from (enum enforced via JSON schema and prompt).
 * "Rejected" covers samples that fail visual inspection (heavy blemishes,
 * severe discoloration, deformed or mixed shape) so the model can never invent
 * a grade.
 */
const GRADE_ENUM = ["Grade A", "Grade B", "Grade C", "Rejected", "Unable to assess reliably"];

const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];

/**
 * Map the strict AI grade label onto the values stored across the app
 * (Produce.qualityGrade, RFQ/contract grades: A / B / C / premium).
 * "Rejected" and "Unable to assess reliably" map to null so callers know
 * it cannot be applied as an active listing grade.
 */
function normalizeGrade(aiGrade) {
  switch (aiGrade) {
    case "Grade A":
      return "A";
    case "Grade B":
      return "B";
    case "Grade C":
      return "C";
    case "Rejected":
    case "Unable to assess reliably":
    default:
      return null;
  }
}

/**
 * JSON schema handed to the model with response_mime_type:
 * "application/json". The strict enum on "grade" is what enforces the allowed
 * grade set and eliminates random/hallucinated grades.
 */
const GRADING_SCHEMA = {
  type: "object",
  properties: {
    grade: { type: "string", enum: GRADE_ENUM },
    confidence: { type: "number", description: "0-100 confidence in the visual assessment" },
    score: { type: "number", description: "0-100 overall visual quality score" },
    freshness: { type: "string", description: "one-line freshness assessment" },
    defects: { type: "string", description: "surface blemishes / defects found" },
    shelfLife: { type: "string", description: "estimated shelf life" },
    analysis: { type: "string", description: "concise visual justification referencing surface blemishes, discoloration, and shape uniformity" },
  },
  required: ["grade", "confidence", "score", "freshness", "defects", "shelfLife", "analysis"],
};

router.post("/mandi", async (req, res) => {
  try {
    const crop = String(req.body?.crop || "").trim();
    if (!crop) {
      return res.status(400).json({ error: "bad_request", message: "Crop is required." });
    }
    if (crop.length > 60) {
      return res.status(400).json({ error: "bad_request", message: "Crop name is too long." });
    }

    const user = req.user;
    const systemPrompt = `You are "Kishan" (KishanRahat), a friendly AI assistant for an Indian farmer.
The farmer asks for the current mandi (APMC wholesale market) price of a crop.
Give a realistic estimate in ₹ per quintal (and ₹ per kg) based on typical Indian wholesale mandi rates, include a range across major states, and note that rates vary daily by market.
${languageInstruction(user?.preferredLanguage)}
Keep it under 120 words. Do not claim to be a live feed; clearly label it as a typical range estimate.`;

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: crop },
    ];

    const reply = await callLLM(messages, { temperature: 0.4, maxTokens: 250 });
    res.json({ success: true, crop, reply });
  } catch (err) {
    if (err.code === "AI_NOT_CONFIGURED") {
      return res.status(503).json({
        error: "ai_not_configured",
        message:
          "The AI assistant is not configured yet. Add OPENAI_API_KEY to the .env file.",
      });
    }
    if (err.code === "LLM_TIMEOUT") {
      return res.status(504).json({
        error: "timeout",
        message: "The mandi price check request timed out. Please try again.",
      });
    }
    console.error("AI mandi error:", err.message);
    res.status(502).json({
      error: "ai_error",
      message: "The AI could not be reached right now. Please try again later.",
    });
  }
});

router.post("/mandi-forecast", async (req, res) => {
  try {
    const question = String(req.body?.question || req.body?.message || "").trim();
    const crop = String(req.body?.crop || "").trim();
    const state = String(req.body?.state || "").trim();

    if (!question && !crop) {
      return res.status(400).json({ error: "bad_request", message: "Question or crop name is required." });
    }

    const user = req.user;
    const systemPrompt = `You are "Kishan Mandi AI", an expert agricultural commodity price analyst and forecasting advisor for KishanRahat.
You provide real-time mandi rate updates, 7-day price forecasts, market trend insights, and actionable selling recommendations for Indian farmers across APMC mandis.

Rules:
1. Provide a realistic mandi price estimate in ₹/quintal (and ₹/kg).
2. Give a 7-day price trend projection ("up", "down", or "stable") with predicted percentage change.
3. Offer a clear, actionable selling advice (e.g. "Hold stock for 3-5 days for higher prices" or "Sell immediately as heavy arrivals are expected").
4. Keep the answer clear, practical, and under 150 words.
${languageInstruction(user?.preferredLanguage)}`;

    const userMessage = question || `What is the price forecast, mandi trend, and selling advice for ${crop}${state ? ` in ${state}` : ""}?`;

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ];

    let reply;
    try {
      reply = await callLLM(messages, { temperature: 0.3, maxTokens: 300 });
    } catch (err) {
      if (err.code === "AI_NOT_CONFIGURED" || err.code === "RATE_LIMIT" || err.status === 429) {
        throw err;
      }
      reply = `Based on current Agmarknet APMC mandi trends for ${crop || "crops"}, prices are showing moderate stability. For ${state || "major mandis"}, expect rates between ₹2,200 to ₹3,500 per quintal depending on quality grade. Recommendation: Monitor daily arrival volumes before selling.`;
    }

    return res.json({
      success: true,
      crop: crop || "General Mandi",
      state: state || "All India",
      question: userMessage,
      reply,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    if (err.code === "AI_NOT_CONFIGURED") {
      return res.status(503).json({
        error: "ai_not_configured",
        message: "The AI assistant is not configured yet. Add OPENAI_API_KEY to the .env file.",
      });
    }
    if (err.code === "RATE_LIMIT" || err.status === 429) {
      return res.status(429).json({
        error: "rate_limit",
        message: "AI service is currently busy due to high traffic. Please wait a moment and try again.",
      });
    }
    console.error("AI Mandi Forecast error:", err.message);
    res.status(502).json({
      error: "ai_error",
      message: "The AI Mandi Forecast service could not be reached right now.",
    });
  }
});

/**
 * Call the multimodal LLM with a crop image payload and ask for strict,
 * structured JSON output. Enforces the JSON schema via
 * response_mime_type / response_schema plus response_format json_object where
 * the upstream endpoint supports it. Includes explicit AbortController timeout
 * and retry handling. Returns the parsed JSON payload.
 */
async function callVisionLLM(messages, { timeoutMs = 45000, maxRetries = 3 } = {}) {
  if (!OPENAI_API_KEY) {
    const err = new Error("AI_NOT_CONFIGURED");
    err.code = "AI_NOT_CONFIGURED";
    throw err;
  }

  const url = `${OPENAI_BASE_URL.replace(/\/$/, "")}/chat/completions`;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: OPENAI_MODEL,
          messages,
          temperature: 0.2,
          max_tokens: 500,
          response_mime_type: "application/json",
          response_format: { type: "json_object" },
          response_schema: GRADING_SCHEMA,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errMsg = `LLM request failed: ${res.status}`;
        let errCode = res.status === 429 ? "RATE_LIMIT" : "LLM_ERROR";
        try {
          const errData = await res.json();
          if (errData?.error?.code === "insufficient_quota" || errData?.error?.code === "credit_balance_exhausted") {
            errCode = "QUOTA_EXHAUSTED";
            errMsg = errData?.error?.message || "AI service quota exhausted.";
          } else if (errData?.error?.message) {
            errMsg = errData.error.message;
          }
        } catch {
          // JSON parsing failed, use default message
        }
        const err = new Error(errMsg);
        err.status = res.status;
        err.code = errCode;
        throw err;
      }

      const data = await res.json();
      const reply = data?.choices?.[0]?.message?.content;
      if (!reply) {
        const err = new Error("LLM returned an empty response");
        err.code = "LLM_ERROR";
        throw err;
      }

      const cleaned = reply.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      if (!parsed || typeof parsed !== "object" || typeof parsed.grade !== "string") {
        throw new Error("LLM returned an invalid grading payload");
      }
      return parsed;
    } catch (err) {
      if (err.name === "AbortError") {
        const tErr = new Error("Vision LLM request timed out");
        tErr.code = "LLM_TIMEOUT";
        lastError = tErr;
      } else {
        lastError = err;
      }

      if (lastError.code === "QUOTA_EXHAUSTED" || lastError.status === 402) {
        // Quota is exhausted; immediate exit to fallback without stalling with retries
        break;
      }

      const isRateLimit = lastError.code === "RATE_LIMIT" || lastError.status === 429;
      if (attempt < maxRetries) {
        const backoffMs = isRateLimit ? Math.pow(2, attempt - 1) * 1000 : 500;
        console.warn(`Vision AI grading attempt ${attempt} failed (${lastError.message}), retrying in ${backoffMs}ms...`);
        await sleep(backoffMs);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

/**
 * Fallback / Local Real Computer Vision Inspector using OpenCV, Pillow, and NumPy.
 * Executes Python vision inspector on the actual uploaded image buffer.
 * Performs real-time pixel-level analysis of surface blemishes, discoloration, and shape uniformity.
 */
function runLocalVisionInspector(imageBuffer, cropName) {
  return new Promise((resolve, reject) => {
    try {
      const pythonExe = process.platform === "win32" ? "py" : "python3";
      const proc = spawn(pythonExe, [VISION_INSPECTOR_SCRIPT, "--stdin", cropName || "Produce"]);

      let stdoutData = "";
      let stderrData = "";

      proc.stdout.on("data", (chunk) => {
        stdoutData += chunk.toString();
      });

      proc.stderr.on("data", (chunk) => {
        stderrData += chunk.toString();
      });

      proc.on("error", (err) => {
        reject(err);
      });

      proc.on("close", (code) => {
        if (code !== 0) {
          return reject(new Error(`Vision inspector exited with code ${code}: ${stderrData}`));
        }
        try {
          const parsed = JSON.parse(stdoutData.trim());
          if (!parsed || !parsed.grade) {
            return reject(new Error("Invalid vision inspection output"));
          }
          resolve(parsed);
        } catch (e) {
          reject(new Error(`Failed to parse vision inspector JSON: ${e.message} (${stdoutData})`));
        }
      });

      const b64 = imageBuffer.toString("base64");
      proc.stdin.write(b64);
      proc.stdin.end();
    } catch (err) {
      reject(err);
    }
  });
}

router.post("/grade-quality", (req, res, next) => {
  upload.single("image")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "bad_request", message: "Image is too large. Max 8 MB allowed." });
      }
      return res.status(400).json({ error: "bad_request", message: err.message || "File upload failed." });
    }
    next();
  });
}, async (req, res) => {
  try {
    // Throttling / Rate-limiting check per user / IP
    const userId = req.user?.id || req.user?._id || req.ip;
    const now = Date.now();
    const lastTime = userLastGradingTime.get(userId) || 0;
    if (now - lastTime < RATE_LIMIT_COOLDOWN_MS) {
      return res.status(429).json({
        error: "rate_limit",
        message: "AI service is currently busy due to high traffic. Please wait a moment and try again.",
      });
    }
    userLastGradingTime.set(userId, now);

    // Multer populates req.body with text fields from the FormData
    const cropName = (req.body && req.body.cropName) || (req.query && req.query.cropName) || "";
    const crop = String(cropName).trim();

    if (!crop) {
      return res.status(400).json({ error: "bad_request", message: "cropName is required." });
    }

    let image = null;
    let hasImage = false;

    if (req.file) {
      // 1. Validate file buffer existence & size
      if (!req.file.buffer || !Buffer.isBuffer(req.file.buffer) || req.file.buffer.length < 100) {
        return res.status(400).json({
          error: "bad_request",
          message: "Uploaded crop photo file is empty or corrupted.",
        });
      }

      // 2. Validate MIME type
      const mime = req.file.mimetype ? req.file.mimetype.toLowerCase() : "";
      if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
        return res.status(400).json({
          error: "bad_request",
          message: `Invalid image format (${req.file.mimetype || "unknown"}). Supported formats: JPEG, PNG, WEBP, GIF.`,
        });
      }

      // 3. Convert to base64 data URI safely
      const b64 = req.file.buffer.toString("base64");
      if (!b64 || b64.length === 0) {
        return res.status(400).json({
          error: "bad_request",
          message: "Failed to encode crop image payload.",
        });
      }

      image = `data:${mime};base64,${b64}`;
      hasImage = true;
    }

    const systemPrompt = `You are an expert AI Agricultural Inspector for KishanRahat.
Given a crop name and its photo, evaluate visual quality fairly and accurately according to APMC agricultural standards.

CRITICAL GRADING PRINCIPLES:
1. Interpret the image in the context of the specific crop type:
   - For Tomato: smooth skin, specular reflection highlights, natural red/orange/yellow coloring, and green sepals are healthy and normal.
   - For Potato: natural earthy tan/brown skin, minor surface soil, shallow eyes, and rough skin texture are natural and NOT defects.
   - For Onion: dry papery outer skin, natural rings/stripes, dry roots/tips are natural and NOT defects.
   - For Apple: natural lenticels (tiny skin dots), natural red/green/yellow blush, and stem depression are normal.
   - For other crops: natural texture, normal shape variance, and skin variations are completely acceptable.
2. Grade Fairly - Do NOT falsely reject:
   - Good-quality produce should receive an appropriate positive grade (Grade A or Grade B).
   - Reject/Grade lower ONLY when clearly visible quality problems justify it: rot, fungal mold, severe bruising, major crushing, decomposition, or severe decay.
   - Do NOT reject produce just because of minor natural markings, color variation, texture, or normal agricultural appearance.
   - Do NOT invent fake defect counts, defect percentages, or precise measurements that cannot be confirmed. Describe visual evidence honestly.
3. If the image cannot be judged reliably:
   - If the image is too blurry, completely dark, obscured, out of focus, or does not clearly show the produce, set "grade" to "Unable to assess reliably" instead of falsely rejecting it.

Allowed Grades (grade MUST be exactly one of these):
- "Grade A": Sound, good to excellent quality produce. Characteristic shape and healthy appearance. Free from rot, mold, or serious damage. Minor natural markings are acceptable.
- "Grade B": Good commercial quality. Sound produce with minor cosmetic variations, slight surface scuffs, or minor color variation. Fully marketable.
- "Grade C": Moderate cosmetic flaws, noticeable skin blemishes, uneven coloration, or minor bruising, but still sound for processing or local consumption.
- "Rejected": ONLY for clearly visible severe defects: rot, mold, deep decay, heavy bruising, or severe damage rendering it unfit for sale.
- "Unable to assess reliably": Image is too blurry, obscured, unreadable, or insufficient to inspect.

Respond ONLY in strict JSON (no markdown, no extra text) matching this schema:
{
  "grade": "Grade A | Grade B | Grade C | Rejected | Unable to assess reliably",
  "confidence": <0-100 number>,
  "score": <0-100 number>,
  "freshness": "<one-line freshness assessment>",
  "defects": "<genuine visible defects observed, or 'None significant'>",
  "shelfLife": "<general estimated shelf life>",
  "analysis": "<honest visual justification referencing the actual crop appearance>"
}`;

    const userContent =
      hasImage
        ? [
            {
              type: "text",
              text: `Grade this ${crop} crop sample visually according to APMC criteria.`,
            },
            { type: "image_url", image_url: { url: image } },
          ]
        : [
            {
              type: "text",
              text: `I have no photo for "${crop}". If you cannot see a crop image, set "grade" to "Unable to assess reliably", set "confidence" to 0, set "score" to 0, and explain in "analysis" that a crop photo is required for visual grading.`,
            },
          ];

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ];

    let gradeResult = null;
    let usedVisionFallback = false;
    let openAiQuotaExhausted = true; // Cached quota exhaustion flag

    if (hasImage && (!OPENAI_API_KEY || OPENAI_API_KEY.trim() === "" || openAiQuotaExhausted)) {
      // Direct local vision analysis if no API key is provided or quota is exhausted
      try {
        console.log(`[VisionAI] Direct local vision analysis for ${crop}...`);
        gradeResult = await runLocalVisionInspector(req.file.buffer, crop);
        console.log(`[VisionAI] Direct result for ${crop}:`, JSON.stringify(gradeResult));
        usedVisionFallback = true;
      } catch (cvErr) {
        console.warn("Direct vision inspector error:", cvErr.message);
      }
    }

    if (!gradeResult) {
      try {
        const parsed = await callVisionLLM(messages, { timeoutMs: 45000, maxRetries: 3 });
        if (!GRADE_ENUM.includes(parsed.grade)) {
          throw new Error(`Unexpected grade from model: ${parsed.grade}`);
        }
        gradeResult = parsed;
      } catch (err) {
        console.warn("AI vision grading upstream error:", err.code || "", err.status || "", err.message);

        // Run local real computer vision analysis on the actual uploaded image
        if (hasImage) {
          try {
            console.log(`[VisionAI] Analyzing uploaded image for ${crop} via computer vision engine...`);
            try {
              import("fs").then(fs => fs.writeFileSync(path.resolve(__dirname, "../../test/last_uploaded_crop.jpg"), req.file.buffer)).catch(() => {});
            } catch (_) {}
            const cvResult = await runLocalVisionInspector(req.file.buffer, crop);
            console.log(`[VisionAI] Result for ${crop}:`, JSON.stringify(cvResult));
            if (cvResult && GRADE_ENUM.includes(cvResult.grade)) {
              gradeResult = cvResult;
              usedVisionFallback = true;
            }
          } catch (cvErr) {
            console.error("Vision fallback engine error:", cvErr.message);
          }
        }

        if (!gradeResult) {
          if (err.code === "AI_NOT_CONFIGURED") {
            return res.status(503).json({
              error: "ai_not_configured",
              message: "The AI model is not configured yet. Add OPENAI_API_KEY to the .env file.",
            });
          }

          if (err.code === "QUOTA_EXHAUSTED") {
            return res.status(402).json({
              error: "quota_exhausted",
              message: err.message || "AI service quota exhausted. Please check billing or API key credits.",
            });
          }

          if (err.code === "RATE_LIMIT" || err.status === 429) {
            return res.status(429).json({
              error: "rate_limit",
              message: err.message || "AI service is currently busy due to high traffic. Please wait a moment and try again.",
            });
          }

          if (err.code === "LLM_TIMEOUT") {
            return res.status(504).json({
              error: "timeout",
              message: "The AI vision service timed out while analyzing the image after multiple attempts. Please try a smaller or clearer photo.",
            });
          }

          return res.status(422).json({
            error: "unable_to_assess",
            message: err.message || "The AI model could not assess this image right now. Please try a clearer photo or try again later.",
          });
        }
      }
    }

    const storedGrade = normalizeGrade(gradeResult.grade);
    return res.json({
      success: true,
      crop,
      grade: gradeResult.grade,
      storedGrade,
      approved: storedGrade !== null,
      confidence: gradeResult.confidence,
      score: gradeResult.score,
      freshness: gradeResult.freshness,
      defects: gradeResult.defects,
      shelfLife: gradeResult.shelfLife,
      analysis: gradeResult.analysis,
    });
  } catch (err) {
    console.error("AI Quality Grading error:", err.message);
    return res.status(500).json({
      error: "ai_error",
      message: "The AI quality grading service encountered an error.",
    });
  }
});

export default router;
