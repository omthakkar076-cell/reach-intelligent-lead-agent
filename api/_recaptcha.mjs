/**
 * Centralized Google reCAPTCHA v3 server-side verifier for IdeaWonder AI.
 * - Never logs RECAPTCHA_SECRET_KEY or raw tokens.
 * - Validates success, score range & risk thresholds, exact action match,
 *   explicit hostname allowlist, and prevents token replay via SHA-256 hash cache.
 */
import crypto from "node:crypto";

const VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";
const _usedTokenHashes = new Map();
const REPLAY_TTL_MS = 5 * 60_000;

function parseNum(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function getRecaptchaThresholds() {
  return {
    allowNormal: parseNum(process.env.RECAPTCHA_SCORE_ALLOW, 0.7),
    allowMonitor: parseNum(process.env.RECAPTCHA_SCORE_MONITOR, 0.5),
    challengeMin: parseNum(process.env.RECAPTCHA_SCORE_CHALLENGE, 0.3),
    adminMin: parseNum(process.env.RECAPTCHA_SCORE_MIN_ADMIN, 0.5),
  };
}

export function getAllowedRecaptchaHostnames(portal = "user") {
  const defaults =
    portal === "admin"
      ? ["admin.ideawonderai.com", "reach-intelligence-admin.vercel.app", "localhost", "127.0.0.1"]
      : ["app.ideawonderai.com", "reach-intelligent-lead-agent-two.vercel.app", "localhost", "127.0.0.1"];
  const extra = String(process.env.RECAPTCHA_ALLOWED_HOSTNAMES || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...defaults, ...extra]);
}

function isTokenReplayed(tokenHash) {
  const now = Date.now();
  const prev = _usedTokenHashes.get(tokenHash);
  if (prev && now - prev < REPLAY_TTL_MS) return true;
  _usedTokenHashes.set(tokenHash, now);
  if (_usedTokenHashes.size > 5000) {
    for (const [k, ts] of _usedTokenHashes.entries()) {
      if (now - ts >= REPLAY_TTL_MS) _usedTokenHashes.delete(k);
    }
  }
  return false;
}

export async function verifyRecaptchaV3({
  token,
  expectedAction,
  portal = "user",
  remoteIp = "",
  strict = false,
} = {}) {
  const secret = String(
    process.env.RECAPTCHA_SECRET_KEY || process.env.Recaptcha_Secret_Key || ""
  ).trim();
  const isProd = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";

  if (!secret) {
    if (!isProd) {
      return { ok: true, skipped: true, reason: "RECAPTCHA_SECRET_KEY unset in local dev", score: null, risk: "dev_skip" };
    }
    return {
      ok: false,
      code: "RECAPTCHA_NOT_CONFIGURED",
      status: 503,
      detail: "Security verification is temporarily unavailable. Please contact support.",
    };
  }

  const rawToken = String(token || "").trim();
  if (!rawToken || rawToken.length < 20) {
    return {
      ok: false,
      code: "RECAPTCHA_TOKEN_MISSING",
      status: 400,
      detail: "Security verification token is missing. Please refresh and try again.",
    };
  }

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  if (isTokenReplayed(tokenHash)) {
    return {
      ok: false,
      code: "RECAPTCHA_TOKEN_REUSED",
      status: 400,
      detail: "Security token was already used. Please submit the form again.",
    };
  }

  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", rawToken);
  if (remoteIp && remoteIp !== "unknown") form.set("remoteip", remoteIp);

  let data;
  try {
    const resp = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) {
      return {
        ok: false,
        code: "RECAPTCHA_SERVICE_ERROR",
        status: 502,
        detail: "Unable to verify security check right now. Please try again shortly.",
      };
    }
    data = await resp.json();
  } catch {
    return {
      ok: false,
      code: "RECAPTCHA_TIMEOUT",
      status: 503,
      detail: "Security verification timed out. Please try again.",
    };
  }

  if (data?.success !== true) {
    return {
      ok: false,
      code: "RECAPTCHA_FAILED",
      status: 403,
      detail: "Security verification failed. Please refresh and try again.",
      error_codes: Array.isArray(data?.["error-codes"]) ? data["error-codes"] : [],
    };
  }

  const score = Number(data?.score);
  if (!Number.isFinite(score) || score < 0 || score > 1) {
    return {
      ok: false,
      code: "RECAPTCHA_INVALID_SCORE",
      status: 403,
      detail: "Security verification returned an invalid risk score.",
    };
  }

  if (expectedAction && String(data?.action || "") !== expectedAction) {
    return {
      ok: false,
      code: "RECAPTCHA_ACTION_MISMATCH",
      status: 403,
      detail: "Security verification action mismatch. Please refresh and try again.",
    };
  }

  const host = String(data?.hostname || "").toLowerCase();
  const allowedHosts = getAllowedRecaptchaHostnames(portal);
  if (!host || !allowedHosts.has(host)) {
    return {
      ok: false,
      code: "RECAPTCHA_HOST_MISMATCH",
      status: 403,
      detail: "Security verification hostname is not authorized.",
    };
  }

  const t = getRecaptchaThresholds();
  const minRequired = strict ? t.adminMin : t.challengeMin;

  if (score < minRequired) {
    return {
      ok: false,
      code: "RECAPTCHA_LOW_SCORE",
      status: 403,
      detail: "Request blocked due to suspicious automated activity. Please try again.",
      score,
      risk: "high",
    };
  }

  const risk =
    score >= t.allowNormal ? "low" : score >= t.allowMonitor ? "medium_monitor" : "elevated";

  return {
    ok: true,
    score,
    action: data.action,
    hostname: host,
    risk,
  };
}
