/**
 * Shared authentication, separate Customer/Admin session helpers, CSRF validation,
 * and lightweight per-instance rate limiting for Reach Intelligence serverless APIs.
 */
import crypto from "node:crypto";

export const CUSTOMER_SESSION_COOKIE = "reach_client_session";
export const ADMIN_SESSION_COOKIE = "reach_admin_session";
export const CUSTOMER_SESSION_TTL_S = 60 * 60 * 24 * 30; // 30 days
export const ADMIN_SESSION_TTL_S = 60 * 60 * 12; // 12 hours (shorter TTL for Super Admin)

const _rateBuckets = new Map();

export function getAdminSessionSecret(fallbackSecret = "") {
  return String(
    process.env.ADMIN_SESSION_SECRET ||
      (fallbackSecret ? crypto.createHmac("sha256", fallbackSecret).update("reach-admin-session-v1").digest("hex") : "")
  ).trim();
}

export function getAllowedOrigins() {
  const defaults = [
    "https://reach-intelligent-lead-agent-two.vercel.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
  ];
  const extra = String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return new Set([...defaults, ...extra]);
}

export function validateCsrfOrigin(request) {
  const method = String(request.method || "GET").toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return { ok: true };
  const origin = String(request.headers.get("origin") || "").trim().replace(/\/+$/, "");
  if (!origin) return { ok: true }; // Non-browser API clients (curl/server-to-server)
  const reqOrigin = new URL(request.url).origin.replace(/\/+$/, "");
  if (origin === reqOrigin) return { ok: true };
  const allowed = getAllowedOrigins();
  if (allowed.has(origin)) return { ok: true };
  return { ok: false, reason: `Blocked cross-origin state-changing request from ${origin}` };
}

export function checkRateLimit(key, maxRequests = 30, windowMs = 60_000) {
  const now = Date.now();
  const bucket = _rateBuckets.get(key) || [];
  const fresh = bucket.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    _rateBuckets.set(key, fresh);
    return { allowed: false, retryAfterSec: Math.ceil((windowMs - (now - fresh[0])) / 1000) };
  }
  fresh.push(now);
  if (_rateBuckets.size > 5000) _rateBuckets.clear();
  _rateBuckets.set(key, fresh);
  return { allowed: true, retryAfterSec: 0 };
}

export function signSessionToken(payloadObj, secret) {
  if (!secret) throw new Error("Session signing secret is missing.");
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || !secret || !token.includes(".")) return null;
  const [payload, sig] = token.split(".", 2);
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (parsed.exp && Date.now() / 1000 > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildSessionCookie(name, value, maxAgeSec, sameSite = "Lax") {
  const isProd = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    `SameSite=${sameSite}`,
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}
