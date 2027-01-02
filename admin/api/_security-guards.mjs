/**
 * Enterprise Security Guards Library for IdeaWonder AI.
 * Pure, zero-dependency, timing-safe server-side helpers:
 *   - Open-redirect protection
 *   - Razorpay / webhook HMAC-SHA256 signature verification
 *   - File magic-byte validation (blocks SVG/HTML/executables masquerading as images/PDFs)
 *   - Lightweight attack-pattern telemetry detector (SQLi / XSS / path traversal)
 */
import crypto from "node:crypto";

/** Prevent open redirects (`//evil.com`, `javascript:`, untrusted external hosts). */
export function safeRedirectUrl(rawTarget, allowedHosts = ["app.ideawonderai.com", "admin.ideawonderai.com"], fallbackPath = "/") {
  const target = String(rawTarget || "").trim();
  if (!target) return fallbackPath;
  if (target.startsWith("/") && !target.startsWith("//") && !target.includes("\\")) {
    return target;
  }
  try {
    const u = new URL(target);
    if (!["http:", "https:"].includes(u.protocol)) return fallbackPath;
    if (allowedHosts.map((h) => h.toLowerCase()).includes(u.hostname.toLowerCase())) {
      return u.toString();
    }
  } catch {}
  return fallbackPath;
}

/** Timing-safe HMAC-SHA256 webhook/payment signature verifier (Razorpay-compatible). */
export function verifyWebhookSignature({ rawBody, signatureHeader, secret }) {
  const sig = String(signatureHeader || "").trim();
  const key = String(secret || "").trim();
  if (!sig || !key || rawBody === undefined || rawBody === null) {
    return { ok: false, reason: "missing_signature_or_secret" };
  }
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
  const expected = crypto.createHmac("sha256", key).update(bodyBuf).digest("hex");
  const a = Buffer.from(sig.toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "signature_mismatch" };
  }
  return { ok: true };
}

/** Verify uploaded file content signature (magic bytes), never trusting file extensions alone. */
export function validateFileSignature(bytes, claimedMime = "") {
  if (!bytes || bytes.length < 4) return { ok: false, reason: "empty_or_truncated" };
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const headText = buf.subarray(0, 128).toString("utf8").trimStart().toLowerCase();
  if (headText.startsWith("<svg") || headText.startsWith("<!doctype html") || headText.startsWith("<html") || headText.startsWith("<?xml")) {
    return { ok: false, reason: "active_markup_blocked" };
  }
  if (buf[0] === 0x4d && buf[1] === 0x5a) return { ok: false, reason: "executable_pe_blocked" }; // EXE/DLL
  if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return { ok: false, reason: "executable_elf_blocked" }; // ELF

  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  const isPdf = buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
  const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  const isMp4 = buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp";

  const detected = isPng ? "image/png" : isJpg ? "image/jpeg" : isGif ? "image/gif" : isWebp ? "image/webp" : isPdf ? "application/pdf" : isMp4 ? "video/mp4" : null;
  if (!detected) return { ok: false, reason: "unsupported_binary_signature" };

  const mime = String(claimedMime || "").toLowerCase().trim();
  if (mime && mime !== "application/octet-stream" && !mime.startsWith(detected.split("/")[0])) {
    return { ok: false, reason: `mime_mismatch:${mime}!=${detected}`, detected };
  }
  return { ok: true, detected };
}

const THREAT_PATTERNS = [
  { type: "sqli_probe", re: /(\bunion\s+select\b|\bdrop\s+table\b|\bor\s+1\s*=\s*1\b|;--)/i },
  { type: "xss_probe", re: /(<script\b|javascript:|onerror\s*=|onload\s*=)/i },
  { type: "path_traversal_probe", re: /(\.\.\/|\.\.\\|\/etc\/passwd|c:\\windows\\)/i },
];

/** Non-blocking telemetry detector for suspicious payloads (never logs full input). */
export function detectThreatSignatures(input) {
  const s = String(input || "").slice(0, 2000);
  if (!s) return [];
  const hits = [];
  for (const p of THREAT_PATTERNS) {
    if (p.re.test(s)) hits.push(p.type);
  }
  return hits;
}
