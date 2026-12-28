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

export const ADMIN_IDLE_TIMEOUT_S = 60 * 30; // 30 min inactivity timeout for Admin Portal

export function getAllowedOrigins() {
  const defaults = [
    "https://app.ideawonderai.com",
    "https://admin.ideawonderai.com",
    "https://reach-intelligent-lead-agent-two.vercel.app",
    "https://reach-intelligence-admin.vercel.app",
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

const ROLE_RANK = { member: 0, read_only: 1, support: 2, admin: 3, super_admin: 4 };

export function hasAdminPermission(user, minRole = "read_only") {
  if (!user) return false;
  const effective = user.is_super_admin ? "super_admin" : String(user.admin_role || "member");
  return (ROLE_RANK[effective] ?? 0) >= (ROLE_RANK[minRole] ?? 99);
}

/**
 * Distributed Neon PostgreSQL-backed rate limiter (100% free tier, survives cold starts).
 * Falls back to per-instance in-memory Map if DB is unavailable.
 */
export async function checkRateLimitDistributed(sql, key, maxRequests = 30, windowMs = 60_000) {
  if (!sql) return checkRateLimit(key, maxRequests, windowMs);
  try {
    const windowSec = Math.max(10, Math.floor(windowMs / 1000));
    const bucketEpoch = Math.floor(Date.now() / windowMs) * windowSec;
    const windowStartIso = new Date(bucketEpoch * 1000).toISOString();
    const rows = await sql`
      INSERT INTO rate_limits (bucket_key, window_start, hit_count, updated_at)
      VALUES (${String(key).slice(0, 180)}, ${windowStartIso}::timestamptz, 1, NOW())
      ON CONFLICT (bucket_key, window_start)
      DO UPDATE SET hit_count = rate_limits.hit_count + 1, updated_at = NOW()
      RETURNING hit_count
    `;
    const count = Number(rows?.[0]?.hit_count || 1);
    if (count > maxRequests) {
      const retryAfterSec = Math.max(1, windowSec - (Math.floor(Date.now() / 1000) - bucketEpoch));
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecretBase32(bytesLen = 20) {
  const buf = crypto.randomBytes(bytesLen);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32ToBuffer(b32) {
  const clean = String(b32 || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Zero-dependency RFC 6238 TOTP verifier (±1 30-second window). */
export function verifyTotpCode(secretBase32, code, windowSteps = 1) {
  const token = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(token)) return false;
  const key = base32ToBuffer(secretBase32);
  if (!key.length) return false;
  const counterNow = Math.floor(Date.now() / 30_000);
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const ctr = counterNow + w;
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(ctr), 0);
    const hmac = crypto.createHmac("sha1", key).update(msg).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const expected = String(bin % 1_000_000).padStart(6, "0");
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token))) return true;
  }
  return false;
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
