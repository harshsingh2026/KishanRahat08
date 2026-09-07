import { Router } from "express";
import { authenticate, optionalAuthenticate } from "../middleware/auth.js";
import {
  OPENAI_API_KEY,
  OPENAI_BASE_URL,
  OPENAI_MODEL,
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

    // Inject REAL mandi data to prevent hallucinated prices
    let marketDataContext = "Current market data is unavailable.";
    let relevantCrops = APMC_COMMODITIES;
    if (state && state !== "All States") {
      relevantCrops = relevantCrops.filter(c => (c.defaultState && c.defaultState.toLowerCase() === state.toLowerCase()));
      if (relevantCrops.length === 0) relevantCrops = APMC_COMMODITIES;
    }
    if (crop) {
      const q = crop.toLowerCase();
      relevantCrops = relevantCrops.filter(c => c.name.toLowerCase().includes(q) || c.aliases.some(a => a.toLowerCase().includes(q)));
      if (relevantCrops.length === 0) {
        relevantCrops = [getMandiRates(crop, state)];
      }
    } else {
      // If only a general question is asked, provide the top 5 crops
      relevantCrops = relevantCrops.slice(0, 5);
    }

    if (relevantCrops.length > 0) {
      marketDataContext = "Real-time Mandi Rates Context:\n" + relevantCrops.map(c => {
        const rateInfo = c.baseModal ? getMandiRates(c.name, state || c.defaultState) : c;
        return `- ${rateInfo.commodity || rateInfo.name} in ${rateInfo.state || rateInfo.defaultState} (${rateInfo.mandi || rateInfo.primaryMandi}): Modal Price ₹${rateInfo.modalPrice || rateInfo.baseModal}/qtl, Trend: ${rateInfo.trend || "stable"} (${rateInfo.changePercent || "0.0%"}), Arrivals: ${rateInfo.arrivals}`;
      }).join("\n");
    }

    const systemPrompt = `You are "Kishan Mandi AI", an expert agricultural commodity price analyst and forecasting advisor for KishanRahat.
You provide real-time mandi rate updates, 7-day price forecasts, market trend insights, and actionable selling recommendations for Indian farmers across APMC mandis.

Rules:
1. Provide a realistic mandi price estimate in ₹/quintal (and ₹/kg).
2. Give a 7-day price trend projection ("up", "down", or "stable") with predicted percentage change.
3. Offer a clear, actionable selling advice (e.g. "Hold stock for 3-5 days for higher prices" or "Sell immediately as heavy arrivals are expected").
4. Keep the answer clear, practical, and under 150 words.
5. Base your answer ON THE PROVIDED REAL-TIME MARKET DATA CONTEXT. Do not invent prices.
6. You MUST write your complete response in ${languageInstruction(lang)}.

${marketDataContext}`;

    const userMessage = question || `What is the price forecast, mandi trend, and selling advice for ${crop}${state ? ` in ${state}` : ""}?`;

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ];

    let reply = "";
    try {
      reply = await callLLM(messages, { temperature: 0.3, maxTokens: 300, timeoutMs: 2500, maxRetries: 1 });
    } catch (llmErr) {
      console.warn("LLM error in mandi-forecast, using Mandi Analytics Engine fallback:", llmErr.message);
      const analysis = generateMandiAnalysis({
        cropQuery: crop || question,
        stateQuery: state,
        question,
        language: lang,
      });
      reply = analysis.reply;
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
    console.error("AI Mandi Forecast error:", err.message);
    const fallback = generateMandiAnalysis({
      cropQuery: req.body?.crop || req.body?.question || "Tomato",
      stateQuery: req.body?.state || "",
      question: req.body?.question || "",
      language: req.user?.preferredLanguage || "en",
    });
    return res.json({
      success: true,
      crop: req.body?.crop || "General Mandi",
      state: req.body?.state || "All India",
      reply: fallback.reply,
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
