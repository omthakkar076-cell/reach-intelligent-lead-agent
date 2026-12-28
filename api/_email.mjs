/**
 * Centralized server-side transactional email service for IdeaWonder AI.
 * Supports Northwest Business Email (SSL/TLS on port 465) via Nodemailer,
 * with Resend API and Webhook fallbacks. Never logs passwords, OTPs, or email bodies.
 */
import nodemailer from "nodemailer";

const DEFAULT_FROM = "IdeaWonder AI <om.thakkar@ideawonderai.com>";
const _recentSendKeys = new Map();
const DEDUPE_WINDOW_MS = 30_000;

function parseBoolEnv(val, defaultVal = false) {
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return defaultVal;
  return s === "true" || s === "1" || s === "yes";
}

export function getEmailConfig() {
  const smtpHost = String(process.env.SMTP_HOST || "").trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465) || 465;
  const smtpSecure = parseBoolEnv(process.env.SMTP_SECURE, smtpPort === 465);
  const smtpUser = String(process.env.SMTP_USER || "").trim();
  const smtpPassword = String(process.env.SMTP_PASSWORD || "").trim();
  const resendKey = String(process.env.RESEND_API_KEY || "").trim();
  const emailHook = String(process.env.AUTH_EMAIL_WEBHOOK_URL || process.env.EMAIL_WEBHOOK_URL || "").trim();
  const fromEmail = String(
    process.env.EMAIL_FROM ||
      process.env.AUTH_FROM_EMAIL ||
      process.env.OUTREACH_FROM_EMAIL ||
      (smtpUser ? `IdeaWonder AI <${smtpUser}>` : DEFAULT_FROM)
  ).trim();

  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPassword);
  const isNorthwest = smtpHost.toLowerCase().includes("businessidentity.llc");
  const provider =
    isNorthwest && smtpConfigured
      ? "smtp"
      : smtpConfigured && !resendKey
        ? "smtp"
        : resendKey
          ? "resend"
          : smtpConfigured
            ? "smtp"
            : emailHook
              ? "webhook"
              : null;

  return {
    provider,
    configured: Boolean(provider),
    smtpConfigured,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPassword,
    resendKey,
    emailHook,
    fromEmail,
  };
}

export function publicEmailStatus() {
  const cfg = getEmailConfig();
  return {
    provider: cfg.provider,
    configured: cfg.configured,
    smtp_host: cfg.smtpHost || null,
    smtp_port: cfg.smtpPort,
    smtp_secure: cfg.smtpSecure,
    from_email: cfg.fromEmail,
    has_smtp_password: Boolean(cfg.smtpPassword),
    has_resend_key: Boolean(cfg.resendKey),
  };
}

function shouldSkipDuplicate(dedupeKey) {
  if (!dedupeKey) return false;
  const now = Date.now();
  const prev = _recentSendKeys.get(dedupeKey);
  if (prev && now - prev < DEDUPE_WINDOW_MS) return true;
  _recentSendKeys.set(dedupeKey, now);
  if (_recentSendKeys.size > 2000) {
    for (const [k, ts] of _recentSendKeys.entries()) {
      if (now - ts >= DEDUPE_WINDOW_MS) _recentSendKeys.delete(k);
    }
  }
  return false;
}

export function createSmtpTransport(cfg = getEmailConfig()) {
  if (!cfg.smtpConfigured) {
    throw new Error("SMTP credentials are not configured on the server.");
  }
  return nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpPort === 465 ? true : cfg.smtpSecure, // Enforce SSL/TLS on port 465
    auth: { user: cfg.smtpUser, pass: cfg.smtpPassword },
    connectionTimeout: 12_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

/**
 * Send a transactional email via the active configured provider (Northwest SMTP preferred).
 * Returns provider label string; never logs secret credentials or email contents.
 */
export async function sendTransactionalEmail({ to, subject, text, html, replyTo, dedupeKey, webhookPayload } = {}) {
  const recipient = String(to || "").trim();
  if (!recipient || !recipient.includes("@")) {
    throw new Error("Valid recipient email address is required.");
  }
  if (shouldSkipDuplicate(dedupeKey)) {
    return "skipped_duplicate";
  }
  const cfg = getEmailConfig();
  if (cfg.provider === "smtp") {
    const transporter = createSmtpTransport(cfg);
    await transporter.sendMail({
      from: cfg.fromEmail,
      to: recipient,
      replyTo: replyTo || undefined,
      subject: String(subject || "Notification from IdeaWonder AI"),
      text: String(text || ""),
      html: html || undefined,
    });
    return `SMTP (${cfg.smtpHost}:${cfg.smtpPort})`;
  }
  if (cfg.provider === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: cfg.fromEmail,
        to: [recipient],
        subject: String(subject || "Notification from IdeaWonder AI"),
        text: String(text || ""),
        html: html || undefined,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Resend HTTP ${r.status}`);
    return "Resend API";
  }
  if (cfg.provider === "webhook") {
    const r = await fetch(cfg.emailHook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload || { event: "transactional_email", to_email: recipient, subject }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Email Webhook HTTP ${r.status}`);
    return "Email Webhook";
  }
  throw new Error("EMAIL_OTP_NOT_CONFIGURED");
}
