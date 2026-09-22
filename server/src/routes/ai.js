import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { authenticate, optionalAuthenticate } from "../middleware/auth.js";
import {
  OPENAI_API_KEY,
  OPENAI_BASE_URL,
  OPENAI_MODEL,
  GEMINI_API_KEY,
} from "../config/env.js";
import { APMC_COMMODITIES, getMandiRates, generateMandiAnalysis } from "../services/mandiService.js";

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

export async function callLLM(messages, { temperature = 0.4, maxTokens = 400, timeoutMs = 25000, maxRetries = 3 } = {}) {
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

router.post("/chat", authenticate, async (req, res) => {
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


router.post(["/mandi", "/mandi-forecast"], optionalAuthenticate, async (req, res) => {
  try {
    const question = String(req.body?.question || req.body?.message || "").trim();
    const state = String(req.body?.state || "").trim();
    const crop = String(req.body?.crop || "").trim();

    if (!question && !crop) {
      return res.status(400).json({ error: "bad_request", message: "Question or crop name is required." });
    }

    const user = req.user;
    const lang = req.body?.language || user?.preferredLanguage || "en";
    const farmerLat = user?.latitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[1] : null);
    const farmerLng = user?.longitude ?? (Array.isArray(user?.coordinates) ? user.coordinates[0] : null);

    // Fetch REAL Agmarknet data for the crop
    let realRate = null;
    let marketDataContext = "Authentic mandi data is currently unavailable.";
    try {
      realRate = await generateMandiAnalysis({
        cropQuery: crop || question,
        stateQuery: state,
        farmerLat,
        farmerLng,
        language: lang,
      });

      if (realRate && realRate.success) {
        marketDataContext = `Authentic APMC Mandi Benchmark (Agmarknet):
- Commodity: ${realRate.crop}
- Market: ${realRate.mandi}, ${realRate.district || realRate.state}
- Modal Price: ₹${realRate.modalPrice}/quintal (₹${realRate.pricePerKg}/kg)
- Price Range: ₹${realRate.minPrice} to ₹${realRate.maxPrice}/quintal
- Arrival Date: ${realRate.arrivalDate}
- Source: data.gov.in (Official Agmarknet Daily Feed)`;
      }
    } catch (fetchErr) {
      console.warn("[AI Mandi] Real market fetch error:", fetchErr.message);
    }

    if (!realRate || !realRate.success) {
      return res.json({
        success: false,
        crop: crop || "General Mandi",
        state: state || "All India",
        reply: "Latest mandi data is temporarily unavailable.",
        timestamp: new Date().toISOString(),
      });
    }

    const systemPrompt = `You are "Kishan Mandi AI", an expert agricultural commodity price advisor for KishanRahat.
You provide clear, accurate mandi rate insights based strictly on authentic APMC data.

Rules:
1. State the exact real modal price in ₹/quintal and ₹/kg from the provided context.
2. Mention the specific APMC mandi, district/state, and arrival date from the context.
3. NEVER invent or extrapolate fake prices.
4. Keep the answer practical, concise, and under 120 words.
5. You MUST write your complete response in ${languageInstruction(lang)}.

${marketDataContext}`;

    const userMessage = question || `What is the current mandi price for ${crop}${state ? ` in ${state}` : ""}?`;

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ];

    let reply = "";
    try {
      reply = await callLLM(messages, { temperature: 0.2, maxTokens: 250, timeoutMs: 3000, maxRetries: 1 });
    } catch (llmErr) {
      reply = realRate.reply;
    }

    return res.json({
      success: true,
      crop: realRate.crop,
      state: realRate.state,
      mandi: realRate.mandi,
      modalPrice: realRate.modalPrice,
      pricePerKg: realRate.pricePerKg,
      question: userMessage,
      reply,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("AI Mandi Forecast error:", err.message);
    return res.json({
      success: false,
      crop: req.body?.crop || "General Mandi",
      state: req.body?.state || "All India",
      reply: "Latest mandi data is temporarily unavailable.",
      timestamp: new Date().toISOString(),
    });
  }
});

// ─── Gemini Multimodal AI Quality Inspection ────────────────────────────────

const visionUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype || !file.mimetype.toLowerCase().startsWith("image/")) {
      const err = new Error("INVALID_IMAGE_TYPE");
      err.code = "INVALID_IMAGE_TYPE";
      return cb(err);
    }
    cb(null, true);
  },
});

/**
 * Preprocesses large images: resizes to max 1600px on the longest side while preserving aspect ratio,
 * compressing to appropriate format (JPEG/WebP) to maintain crop defect visibility while keeping payload lean.
 */
async function prepareImageForVision(imageBuffer, mimeType = "image/jpeg") {
  try {
    const metadata = await sharp(imageBuffer).metadata();
    const width = metadata.width || 0;
    const height = metadata.height || 0;
    const sizeInBytes = imageBuffer.length;

    // Check if resizing or compressing is beneficial
    const isOverDimension = width > 1600 || height > 1600;
    const isOverSize = sizeInBytes > 1.5 * 1024 * 1024; // > 1.5MB

    if (!isOverDimension && !isOverSize) {
      return {
        buffer: imageBuffer,
        mimeType: mimeType || "image/jpeg",
        preprocessed: false,
      };
    }

    let pipeline = sharp(imageBuffer);

    if (isOverDimension) {
      pipeline = pipeline.resize({
        width: width >= height ? 1600 : undefined,
        height: height > width ? 1600 : undefined,
        fit: "inside",
        withoutEnlargement: true,
      });
    }

    let processedBuffer;
    let finalMime = "image/jpeg";

    if (mimeType === "image/webp") {
      processedBuffer = await pipeline.webp({ quality: 85 }).toBuffer();
      finalMime = "image/webp";
    } else if (mimeType === "image/png" && !isOverSize) {
      processedBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
      finalMime = "image/png";
    } else {
      processedBuffer = await pipeline.jpeg({ quality: 85 }).toBuffer();
      finalMime = "image/jpeg";
    }

    return {
      buffer: processedBuffer,
      mimeType: finalMime,
      preprocessed: true,
    };
  } catch {
    // Graceful fallback to original buffer if sharp encountered an unsupported image stream
    return {
      buffer: imageBuffer,
      mimeType: mimeType || "image/jpeg",
      preprocessed: false,
    };
  }
}

/**
 * Call Google Gemini Multimodal Vision API to inspect produce images.
 */
export async function callGeminiVision({
  imageBuffer,
  mimeType = "image/jpeg",
  cropName = "Produce",
  timeoutMs = 90000,
}) {
  const apiKey = (GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    const err = new Error("GEMINI_NOT_CONFIGURED");
    err.code = "GEMINI_NOT_CONFIGURED";
    throw err;
  }

  // Preprocess large images if necessary
  const prepared = await prepareImageForVision(imageBuffer, mimeType);
  const base64Data = prepared.buffer.toString("base64");
  const effectiveMimeType = prepared.mimeType;
  const imageSizeMB = (prepared.buffer.length / (1024 * 1024)).toFixed(2);

  const model = "gemini-3.6-flash";
  const maxAttempts = 3;
  const backoffDelays = [0, 2000, 4000]; // Attempt 1: immediate, Attempt 2: ~2s, Attempt 3: ~4s

  const prompt = `You are an expert AI Agricultural Produce Inspector for the KishanRahat farm marketplace.
Analyze the provided image in relation to the farmer's claimed crop: "${cropName}".

Step 1: Produce Verification
- isProduce: (boolean) Is the image an actual agricultural crop, produce, vegetable, fruit, grain, or farm commodity? (Set to false if it is a human portrait, vehicle, electronic device, furniture, building, office item, document, screenshot, animal, or non-agricultural object).
- detectedCrop: (string) Identify the specific agricultural crop/produce in the image (e.g., "Onion", "Tomato", "Potato", "Wheat", "None", or "Unknown").
- matchesSelectedCrop: (boolean) Does the primary crop in the image match the claimed crop "${cropName}"?
- analysis: (string) A concise 1-2 sentence honest visual analysis explaining what is visible in the photo.

Step 2: Visible Quality Assessment
Evaluate ONLY what is visually observable in the photo:
- Freshness and firmness indicators (color vibrancy, skin tautness, presence of healthy greens/stems vs dehydration/wilting).
- Discoloration, bruising, cuts, surface abrasions, blemishes, or skin damage.
- Rot, fungal mold, decay, decomposition, or severe physical crushing.
- If the image is blurry, obscured, unreadable, dark, or lacks sufficient clarity to assess produce quality, assign grade "REJECTED" with clear explanation.

Quality Grade Criteria (grade MUST be exactly one of: "A", "B", "C", "REJECTED"):
- "A": High Quality — Sound, fresh, characteristic shape and healthy coloration, free from significant rot, mold, or serious blemishes. Minor natural surface markings are acceptable.
- "B": Standard Market Quality — Good commercial produce with minor cosmetic skin variations, slight surface scuffs, or slight uneven color. Fully marketable.
- "C": Secondary / Processing Quality — Moderate visible flaws, noticeable skin blemishes, uneven color, or slight bruising, but sound for processing, cooking, or immediate local use.
- "REJECTED": Unfit / Severe Defects OR Insufficient Image — Severe rot, fungal mold, heavy decay, deep crushing, or when the image is too blurry/unclear to inspect reliably.

Respond ONLY with valid JSON matching this exact schema:
{
  "isProduce": true/false,
  "detectedCrop": "string",
  "matchesSelectedCrop": true/false,
  "analysis": "string",
  "qualityAssessment": {
    "grade": "A | B | C | REJECTED",
    "reasons": "concise explanation of why this grade was assigned based on visual evidence",
    "visibleDefects": "specific observed visual defects, or 'None significant observed'",
    "freshnessAssessment": "concise visual freshness evaluation"
  }
}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: effectiveMimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1200,
    },
  };

  let lastError = null;
  const overallStartTime = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Exponential backoff wait before retry
    if (attempt > 1) {
      const waitTime = backoffDelays[attempt - 1] || 4000;
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }

    const remainingTimeout = Math.max(1000, timeoutMs - (Date.now() - overallStartTime));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingTimeout);
    const attemptStartTime = Date.now();

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const elapsedMs = Date.now() - attemptStartTime;

      if (!res.ok) {
        let errData = {};
        try {
          errData = await res.json();
        } catch (_) {}

        const errStatus = res.status;
        const errMsg = errData?.error?.message || `Gemini API returned status ${errStatus}`;

        // Safe diagnostic log (no API key, no base64, no private user data)
        console.log(`[Gemini Diagnostics] status=${errStatus} model=${model} elapsed=${elapsedMs}ms imageSizeMB=${imageSizeMB} attempt=${attempt}/${maxAttempts}`);

        // 401 / 403: Permanent auth error - DO NOT RETRY
        if (errStatus === 401 || errStatus === 403) {
          const authErr = new Error("Gemini authentication failed. Please check the server configuration.");
          authErr.code = "GEMINI_AUTH_ERROR";
          authErr.status = errStatus;
          throw authErr;
        }

        // 400: Permanent invalid request / invalid argument - DO NOT RETRY
        if (errStatus === 400) {
          const badReqErr = new Error("Invalid image analysis request.");
          badReqErr.code = "GEMINI_INVALID_REQUEST";
          badReqErr.status = 400;
          throw badReqErr;
        }

        // 404: Permanent model not found - DO NOT RETRY
        if (errStatus === 404) {
          const notFoundErr = new Error(errMsg || "The requested Gemini model was not found.");
          notFoundErr.code = "GEMINI_MODEL_NOT_FOUND";
          notFoundErr.status = 404;
          throw notFoundErr;
        }

        // 429: Rate limit / Quota exceeded handling
        if (errStatus === 429) {
          const isDailyQuotaExhausted = Boolean(
            errData?.error?.details?.some(
              (d) => d?.violations?.some((v) => v?.quotaId?.includes("Day") || v?.quotaMetric?.includes("day"))
            )
          );

          const rateErr = new Error("Gemini rate limit reached. Please wait a moment and try again.");
          rateErr.code = "GEMINI_RATE_LIMIT";
          rateErr.status = 429;

          if (isDailyQuotaExhausted) {
            // Daily quota limit reached - do NOT waste time on immediate retries
            throw rateErr;
          }

          rateErr.isTransient = true;
          lastError = rateErr;
          continue;
        }

        // 408 / 500 / 502 / 503 / 504: Transient server errors - RETRY with backoff
        if (errStatus === 408 || errStatus === 500 || errStatus === 502 || errStatus === 503 || errStatus === 504) {
          const svcErr = new Error(
            errStatus === 504
              ? "Gemini analysis took too long. Please try again."
              : errStatus === 408
              ? "AI vision request timed out. Please try again."
              : "Gemini service is temporarily unavailable. Please try again."
          );
          svcErr.code = errStatus === 504 ? "GEMINI_TIMEOUT" : errStatus === 408 ? "GEMINI_NETWORK_TIMEOUT" : "GEMINI_SERVICE_UNAVAILABLE";
          svcErr.status = errStatus;
          svcErr.isTransient = true;
          lastError = svcErr;
          continue;
        }

        // Any other non-2xx status
        const genErr = new Error("AI vision analysis failed. Please try again.");
        genErr.code = "GEMINI_API_ERROR";
        genErr.status = errStatus;
        throw genErr;
      }

      // Successful HTTP 200 response
      const elapsedTotalMs = Date.now() - attemptStartTime;
      console.log(`[Gemini Diagnostics] status=200 model=${model} elapsed=${elapsedTotalMs}ms imageSizeMB=${imageSizeMB} attempt=${attempt}/${maxAttempts}`);

      const data = await res.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        const malformedErr = new Error("Gemini returned empty candidate content.");
        malformedErr.code = "GEMINI_MALFORMED_RESPONSE";
        malformedErr.status = 502;
        throw malformedErr;
      }

      let parsed;
      try {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const cleanedText = jsonMatch ? jsonMatch[0] : rawText.replace(/^```json\s*/i, "").replace(/\s*```$/i, "").trim();
        parsed = JSON.parse(cleanedText);
      } catch (jsonErr) {
        const malformedErr = new Error("Failed to parse Gemini response as JSON: " + jsonErr.message);
        malformedErr.code = "GEMINI_MALFORMED_RESPONSE";
        malformedErr.status = 502;
        throw malformedErr;
      }

      const isProduce = Boolean(parsed.isProduce);
      const matchesSelectedCrop = Boolean(parsed.matchesSelectedCrop);
      const rawGrade = String(parsed.qualityAssessment?.grade || "").trim().toUpperCase();
      let validatedGrade = "REJECTED";
      if (rawGrade === "A" || rawGrade === "GRADE A" || rawGrade === "GRADE_A") validatedGrade = "A";
      else if (rawGrade === "B" || rawGrade === "GRADE B" || rawGrade === "GRADE_B") validatedGrade = "B";
      else if (rawGrade === "C" || rawGrade === "GRADE C" || rawGrade === "GRADE_C") validatedGrade = "C";
      else validatedGrade = "REJECTED";

      return {
        isProduce,
        detectedCrop: String(parsed.detectedCrop || "Unknown"),
        matchesSelectedCrop,
        analysis: String(parsed.analysis || "").trim(),
        qualityAssessment: {
          grade: validatedGrade,
          reasons: String(parsed.qualityAssessment?.reasons || parsed.analysis || "").trim(),
          visibleDefects: String(parsed.qualityAssessment?.visibleDefects || "None significant observed").trim(),
          freshnessAssessment: String(parsed.qualityAssessment?.freshnessAssessment || "Standard").trim(),
        },
        modelUsed: model,
      };
    } catch (err) {
      const elapsedMs = Date.now() - attemptStartTime;
      const isTimeout = err.name === "AbortError" || (err.message && err.message.includes("timeout"));

      console.log(`[Gemini Diagnostics] error=${err.code || err.name || "UNKNOWN"} status=${err.status || (isTimeout ? 504 : 0)} elapsed=${elapsedMs}ms model=${model} attempt=${attempt}/${maxAttempts}`);

      // Permanent non-retryable errors
      if (
        err.code === "GEMINI_AUTH_ERROR" ||
        err.code === "GEMINI_INVALID_REQUEST" ||
        err.code === "GEMINI_MODEL_NOT_FOUND" ||
        err.code === "GEMINI_MALFORMED_RESPONSE" ||
        err.status === 400 ||
        err.status === 401 ||
        err.status === 403 ||
        err.status === 404
      ) {
        throw err;
      }

      if (isTimeout) {
        const tErr = new Error("Gemini analysis took too long. Please try again.");
        tErr.code = "GEMINI_TIMEOUT";
        tErr.status = 504;
        tErr.isTransient = true;
        lastError = tErr;
      } else {
        lastError = err;
      }

      // Check if we ran out of overall time
      if (Date.now() - overallStartTime >= timeoutMs) {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error("AI vision analysis failed. Please try again.");
}

/**
 * POST /api/ai/grade-quality
 * Authenticated endpoint for AI multimodal vision produce inspection.
 */
router.post("/grade-quality", authenticate, (req, res) => {
  visionUpload.single("image")(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "file_too_large",
          message: "Produce image size exceeds the 10MB limit.",
        });
      }
      if (uploadErr.code === "INVALID_IMAGE_TYPE" || uploadErr.message === "INVALID_IMAGE_TYPE") {
        return res.status(400).json({
          error: "invalid_image",
          message: "Please upload a valid image file (JPEG, PNG, WebP).",
        });
      }
      return res.status(400).json({
        error: "upload_error",
        message: uploadErr.message || "Failed to process image upload.",
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        error: "missing_image",
        message: "A produce image is required for quality inspection.",
      });
    }

    const cropName = String(req.body?.cropName || "").trim() || "Produce";

    try {
      const result = await callGeminiVision({
        imageBuffer: req.file.buffer,
        mimeType: req.file.mimetype || "image/jpeg",
        cropName,
        timeoutMs: 90000,
      });

      return res.json({
        success: true,
        crop: cropName,
        isProduce: result.isProduce,
        detectedCrop: result.detectedCrop,
        matchesSelectedCrop: result.matchesSelectedCrop,
        analysis: result.analysis,
        qualityAssessment: result.qualityAssessment,
      });
    } catch (err) {
      if (err.code === "GEMINI_NOT_CONFIGURED") {
        return res.status(503).json({
          error: "ai_not_configured",
          message: "The Gemini AI vision service is not configured. Add GEMINI_API_KEY to the .env file.",
        });
      }
      if (err.code === "GEMINI_AUTH_ERROR" || err.status === 401 || err.status === 403) {
        return res.status(err.status || 401).json({
          error: "ai_auth_error",
          message: "Gemini authentication failed. Please check the server configuration.",
        });
      }
      if (err.code === "GEMINI_RATE_LIMIT" || err.status === 429) {
        return res.status(429).json({
          error: "rate_limit",
          message: "Gemini rate limit reached. Please wait a moment and try again.",
        });
      }
      if (err.code === "GEMINI_MODEL_NOT_FOUND" || err.status === 404) {
        return res.status(404).json({
          error: "model_not_found",
          message: err.message || "The requested Gemini model was not found.",
        });
      }
      if (err.code === "GEMINI_SERVICE_UNAVAILABLE" || err.status === 503 || err.status === 500 || err.status === 502) {
        return res.status(503).json({
          error: "service_unavailable",
          message: "Gemini service is temporarily unavailable. Please try again.",
        });
      }
      if (err.code === "GEMINI_TIMEOUT" || err.status === 504) {
        return res.status(504).json({
          error: "timeout",
          message: "Gemini analysis took too long. Please try again.",
        });
      }
      if (err.code === "GEMINI_NETWORK_TIMEOUT" || err.status === 408) {
        return res.status(408).json({
          error: "timeout",
          message: "AI vision request timed out. Please try again.",
        });
      }
      if (err.code === "GEMINI_INVALID_REQUEST" || err.status === 400) {
        return res.status(400).json({
          error: "invalid_request",
          message: "Invalid image analysis request.",
        });
      }

      console.error("[Gemini Vision] Error:", err.message);
      return res.status(err.status || 500).json({
        error: "ai_error",
        message: err.message || "AI vision analysis failed. Please try again.",
      });
    }
  });
});

export default router;
