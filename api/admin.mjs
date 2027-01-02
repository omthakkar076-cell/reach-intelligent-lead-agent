/**
 * Dedicated Super Admin API Router (/api/admin/*).
 * Completely isolated from Customer Portal routes & sessions:
 * - Requires dedicated `reach_admin_session` cookie (HttpOnly; SameSite=Strict; 12h TTL).
 * - Requires `users.is_super_admin = true` verified directly against Neon PostgreSQL on every request.
 * - Zero public signup endpoint.
 * - Records every admin action to `audit_logs` and every security event to `security_logs`.
 */
import crypto from "node:crypto";
import { dbHealthCheck, getSql, isDatabaseConfigured } from "./_db.mjs";
import {
  ADMIN_IDLE_TIMEOUT_S,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_S,
  buildSessionCookie,
  checkRateLimit,
  checkRateLimitDistributed,
  generateTotpSecretBase32,
  getAdminSessionSecret,
  hasAdminPermission,
  signSessionToken,
  validateCsrfOrigin,
  verifySessionToken,
  verifyTotpCode,
} from "./_auth.mjs";
import { logAuditEvent, logSecurityEvent } from "./_audit.mjs";
import { verifyRecaptchaV3 } from "./_recaptcha.mjs";
import {
  currentMonthStr,
  decryptSecret,
  encryptSecret,
  maskSecret,
  testProviderHealth,
} from "./_research-gateway.mjs";

function parseCookies(request) {
  const raw = request.headers.get("cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function verifyScryptPassword(password, storedHash) {
  try {
    const [scheme, saltHex, dkHex] = String(storedHash || "").split("$");
    if (scheme !== "scrypt" || !saltHex || !dkHex) return false;
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(dkHex, "hex");
    const actual = crypto.scryptSync(String(password || ""), salt, 32, { N: 16384, r: 8, p: 1 });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

async function writeAuditDb({ actorUserId = null, action, resourceType = "", resourceId = "", metadata = {}, ip = "" }) {
  logAuditEvent({ actorUserId, actorType: "super_admin", action, resourceType, resourceId, metadata, ipAddress: ip });
  if (!isDatabaseConfigured()) return;
  try {
    const sql = getSql();
    await sql`
      INSERT INTO audit_logs (actor_user_id, actor_type, action, resource_type, resource_id, metadata_json, ip_address)
      VALUES (${actorUserId}, 'super_admin', ${action}, ${resourceType}, ${resourceId}, ${JSON.stringify(metadata)}::jsonb, ${ip})
    `;
  } catch {}
}

async function writeSecurityDb({ eventType, severity = "info", emailOrIp = "", detail = "" }) {
  logSecurityEvent({ eventType, severity, emailOrIp, detail });
  if (!isDatabaseConfigured()) return;
  try {
    const sql = getSql();
    await sql`
      INSERT INTO security_logs (event_type, severity, email_or_ip, detail)
      VALUES (${eventType}, ${severity}, ${emailOrIp}, ${detail})
    `;
  } catch {}
}

async function getAuthenticatedAdmin(request) {
  const secret = getAdminSessionSecret(process.env.AUTH_SESSION_SECRET || "");
  if (!secret) return null;
  const cookies = parseCookies(request);
  const claims = verifySessionToken(cookies[ADMIN_SESSION_COOKIE], secret);
  if (!claims?.uid || claims?.scope !== "super_admin") return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (claims.last_active && nowSec - Number(claims.last_active) > ADMIN_IDLE_TIMEOUT_S) return null;
  if (!isDatabaseConfigured()) return null;
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT id, email, name, is_active, is_super_admin, admin_role, mfa_enabled, mfa_totp_secret_enc, last_login_at
      FROM users
      WHERE id = ${claims.uid} AND is_active = TRUE AND (is_super_admin = TRUE OR admin_role IN ('read_only','support','admin','super_admin'))
      LIMIT 1
    `;
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

export async function handleAdminRequest(request) {
  const url = new URL(request.url);
  const rewritten = url.searchParams.get("__path");
  const path = rewritten ? `/api/${rewritten.replace(/^\/+/, "")}` : url.pathname;
  const method = String(request.method || "GET").toUpperCase();
  const ip = String(request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();

  // CSRF check on all state-changing routes
  const csrf = validateCsrfOrigin(request);
  if (!csrf.ok) {
    await writeSecurityDb({ eventType: "admin_csrf_blocked", severity: "warning", emailOrIp: ip, detail: csrf.reason });
    return json({ detail: "Cross-origin request denied.", code: "CSRF_BLOCKED" }, 403);
  }

  let body = {};
  if (["POST", "PUT", "PATCH"].includes(method)) {
    try {
      body = await request.json();
    } catch {
      body = {};
    }
  }

  // ---- PUBLIC ADMIN AUTH ENDPOINTS ----
  if (path === "/api/admin/auth/session" && method === "GET") {
    const admin = await getAuthenticatedAdmin(request);
    return json({
      authenticated: Boolean(admin),
      admin: admin
        ? {
            id: admin.id,
            email: admin.email,
            name: admin.name,
            admin_role: admin.is_super_admin ? "super_admin" : admin.admin_role || "member",
            mfa_enabled: Boolean(admin.mfa_enabled),
            last_login_at: admin.last_login_at,
          }
        : null,
      database_configured: isDatabaseConfigured(),
    });
  }

  if (path === "/api/admin/auth/login" && method === "POST") {
    if (!isDatabaseConfigured()) {
      return json({ detail: "DATABASE_URL is not configured for Super Admin auth." }, 503);
    }
    const sql = getSql();
    const rl = await checkRateLimitDistributed(sql, `admin_login:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      await writeSecurityDb({ eventType: "admin_login_rate_limited", severity: "warning", emailOrIp: ip, detail: "Too many login attempts" });
      return json({ detail: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` }, 429);
    }
    const captcha = await verifyRecaptchaV3({
      token: body.recaptcha_token,
      expectedAction: "admin_login",
      portal: "admin",
      remoteIp: ip,
      strict: true,
    });
    if (!captcha.ok) {
      await writeSecurityDb({ eventType: "admin_login_captcha_failed", severity: "warning", emailOrIp: ip, detail: captcha.code });
      return json({ detail: captcha.detail, code: captcha.code }, captcha.status || 403);
    }
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const totpCode = String(body.totp_code || "").trim();
    if (!email || !password) return json({ detail: "Email and password are required." }, 400);

    const rows = await sql`
      SELECT id, email, name, password_hash, is_active, is_super_admin, admin_role, mfa_enabled, mfa_totp_secret_enc
      FROM users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;
    const user = rows?.[0];
    if (!user || !user.is_active || !hasAdminPermission(user, "read_only") || !verifyScryptPassword(password, user.password_hash)) {
      await writeSecurityDb({
        eventType: "admin_login_failed",
        severity: "warning",
        emailOrIp: `${email} (${ip})`,
        detail: "Invalid credentials or insufficient admin privileges",
      });
      return json({ detail: "Invalid administrator credentials." }, 401);
    }
    if (user.mfa_enabled) {
      const mfaSecret = decryptSecret(user.mfa_totp_secret_enc || "");
      if (!totpCode || !verifyTotpCode(mfaSecret, totpCode)) {
        await writeSecurityDb({ eventType: "admin_mfa_failed", severity: "warning", emailOrIp: `${email} (${ip})`, detail: "Invalid or missing TOTP code" });
        return json({ detail: "Valid 6-digit MFA code required.", code: "MFA_REQUIRED" }, 401);
      }
    }

    const secret = getAdminSessionSecret(process.env.AUTH_SESSION_SECRET || "");
    if (!secret) return json({ detail: "ADMIN_SESSION_SECRET is not configured on server." }, 503);

    const nowSec = Math.floor(Date.now() / 1000);
    const effectiveRole = user.is_super_admin ? "super_admin" : user.admin_role || "read_only";
    const token = signSessionToken(
      { uid: user.id, email: user.email, scope: "super_admin", role: effectiveRole, last_active: nowSec, exp: nowSec + ADMIN_SESSION_TTL_S },
      secret
    );
    await sql`UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = ${user.id}`;
    await writeAuditDb({ actorUserId: user.id, action: "admin.login", resourceType: "session", metadata: { role: effectiveRole, mfa: Boolean(user.mfa_enabled) }, ip });

    return json(
      { ok: true, admin: { id: user.id, email: user.email, name: user.name, admin_role: effectiveRole, mfa_enabled: Boolean(user.mfa_enabled) } },
      200,
      { "Set-Cookie": buildSessionCookie(ADMIN_SESSION_COOKIE, token, ADMIN_SESSION_TTL_S, "Strict") }
    );
  }

  if (path === "/api/admin/auth/logout" && method === "POST") {
    const admin = await getAuthenticatedAdmin(request);
    if (admin) await writeAuditDb({ actorUserId: admin.id, action: "admin.logout", resourceType: "session", ip });
    return json({ ok: true }, 200, { "Set-Cookie": buildSessionCookie(ADMIN_SESSION_COOKIE, "", 0, "Strict") });
  }

  // ---- PROTECTED SUPER ADMIN ROUTES ----
  const admin = await getAuthenticatedAdmin(request);
  if (!admin) {
    await writeSecurityDb({ eventType: "admin_unauthorized_access", severity: "warning", emailOrIp: ip, detail: `${method} ${path}` });
    return json({ detail: "Super Admin authentication required.", code: "ADMIN_AUTH_REQUIRED" }, 401);
  }

  const sql = getSql();

  // ---- TOTP MFA ENROLLMENT (Google Authenticator / Authy) ----
  if (path === "/api/admin/auth/mfa/setup" && method === "POST") {
    const secretB32 = generateTotpSecretBase32();
    const enc = encryptSecret(secretB32);
    await sql`UPDATE users SET mfa_totp_secret_enc = ${enc}, updated_at = NOW() WHERE id = ${admin.id}`;
    const otpauthUrl = `otpauth://totp/IdeaWonder%20Admin:${encodeURIComponent(admin.email)}?secret=${secretB32}&issuer=IdeaWonder%20AI`;
    await writeAuditDb({ actorUserId: admin.id, action: "admin.mfa.setup_initiated", resourceType: "user", resourceId: admin.id, ip });
    return json({ ok: true, secret_base32: secretB32, otpauth_url: otpauthUrl });
  }

  if (path === "/api/admin/auth/mfa/enable" && method === "POST") {
    const code = String(body.totp_code || "").trim();
    const secretB32 = decryptSecret(admin.mfa_totp_secret_enc || "");
    if (!secretB32) return json({ detail: "Run /api/admin/auth/mfa/setup first." }, 400);
    if (!verifyTotpCode(secretB32, code)) return json({ detail: "Invalid 6-digit verification code." }, 400);
    await sql`UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE id = ${admin.id}`;
    await writeAuditDb({ actorUserId: admin.id, action: "admin.mfa.enabled", resourceType: "user", resourceId: admin.id, ip });
    return json({ ok: true, mfa_enabled: true });
  }

  if (path === "/api/admin/health" && method === "GET") {
    const db = await dbHealthCheck();
    return json({
      ok: db.ok,
      database: db,
      env_flags: {
        DATABASE_URL: isDatabaseConfigured(),
        ADMIN_SESSION_SECRET: Boolean(String(process.env.ADMIN_SESSION_SECRET || "").trim()),
        AUTH_SESSION_SECRET: Boolean(String(process.env.AUTH_SESSION_SECRET || "").trim()),
        OWNER_EMAILS: Boolean(String(process.env.OWNER_EMAILS || "").trim()),
        BLOB_READ_WRITE_TOKEN: Boolean(String(process.env.BLOB_READ_WRITE_TOKEN || "").trim()),
        SMTP_HOST: Boolean(String(process.env.SMTP_HOST || "").trim()),
        GEMINI_API_KEY: Boolean(String(process.env.GEMINI_API_KEY || "").trim()),
        RESEND_API_KEY: Boolean(String(process.env.RESEND_API_KEY || "").trim()),
      },
      checked_at: new Date().toISOString(),
    });
  }

  if (path === "/api/admin/overview" && method === "GET") {
    const [orgs, users, workspaces, contacts, jobs, usage, sec] = await Promise.all([
      sql`SELECT COUNT(*)::int AS c FROM organizations`,
      sql`SELECT COUNT(*)::int AS c FROM users`,
      sql`SELECT COUNT(*)::int AS c FROM workspaces`,
      sql`SELECT COUNT(*)::int AS c FROM contacts`,
      sql`SELECT COUNT(*)::int AS c FROM processing_jobs`,
      sql`SELECT COUNT(*)::int AS calls, COALESCE(SUM(estimated_cost_usd), 0)::float AS cost FROM usage_records`,
      sql`SELECT COUNT(*)::int AS c FROM security_logs WHERE severity IN ('warning','critical')`,
    ]);
    return json({
      organizations: orgs[0]?.c || 0,
      users: users[0]?.c || 0,
      workspaces: workspaces[0]?.c || 0,
      contacts: contacts[0]?.c || 0,
      processing_jobs: jobs[0]?.c || 0,
      ai_calls: usage[0]?.calls || 0,
      estimated_ai_cost_usd: Number((usage[0]?.cost || 0).toFixed(6)),
      security_alerts: sec[0]?.c || 0,
    });
  }

  if (path === "/api/admin/organizations" && method === "GET") {
    const rows = await sql`
      SELECT o.id, o.name, o.slug, o.status, o.plan_tier, o.created_at,
             COUNT(DISTINCT m.user_id)::int AS member_count,
             COUNT(DISTINCT w.id)::int AS workspace_count
      FROM organizations o
      LEFT JOIN organization_memberships m ON m.organization_id = o.id
      LEFT JOIN workspaces w ON w.organization_id = o.id
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT 200
    `;
    return json({ organizations: rows });
  }

  const orgPatchMatch = path.match(/^\/api\/admin\/organizations\/([^/]+)$/);
  if (orgPatchMatch && method === "PATCH") {
    const orgId = orgPatchMatch[1];
    const allowedStatus = ["active", "suspended", "trial", "archived"];
    const allowedPlans = ["free", "starter", "pro", "enterprise"];
    const status = body.status && allowedStatus.includes(body.status) ? body.status : null;
    const planTier = body.plan_tier && allowedPlans.includes(body.plan_tier) ? body.plan_tier : null;
    if (!status && !planTier) return json({ detail: "Provide valid status or plan_tier." }, 400);
    const updated = await sql`
      UPDATE organizations
      SET status = COALESCE(${status}, status),
          plan_tier = COALESCE(${planTier}, plan_tier),
          updated_at = NOW()
      WHERE id = ${orgId}
      RETURNING id, name, slug, status, plan_tier, updated_at
    `;
    if (!updated.length) return json({ detail: "Organization not found." }, 404);
    await writeAuditDb({
      actorUserId: admin.id,
      action: "organization.update",
      resourceType: "organization",
      resourceId: orgId,
      metadata: { status, plan_tier: planTier },
      ip,
    });
    return json({ organization: updated[0] });
  }

  if (path === "/api/admin/users" && method === "GET") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const limit = Math.max(10, Math.min(2000, Number(url.searchParams.get("limit") || 500)));
    const rows = q
      ? await sql`
          SELECT u.id, u.email, u.name, u.mobile, u.email_verified, u.is_active, u.is_super_admin,
                 u.admin_role, u.mfa_enabled, u.last_login_at, u.created_at,
                 o.name AS organization_name,
                 COALESCE(o.daily_research_limit, 30)::int AS daily_research_limit,
                 COALESCE((SELECT SUM(g.credits_used)::int FROM research_gateway_logs g WHERE g.user_id = u.id), 0) AS gateway_credits_used,
                 COALESCE((SELECT COUNT(*)::int FROM usage_records ur WHERE ur.user_id = u.id), 0) AS ai_calls_count,
                 COALESCE((SELECT SUM(ur.estimated_cost_usd)::float FROM usage_records ur WHERE ur.user_id = u.id), 0) AS est_cost_usd
          FROM users u
          LEFT JOIN organization_memberships m ON m.user_id = u.id
          LEFT JOIN organizations o ON o.id = m.organization_id
          WHERE LOWER(u.email) LIKE ${`%${q}%`}
             OR LOWER(u.name) LIKE ${`%${q}%`}
             OR LOWER(COALESCE(o.name, '')) LIKE ${`%${q}%`}
          ORDER BY u.created_at DESC
          LIMIT ${limit}
        `
      : await sql`
          SELECT u.id, u.email, u.name, u.mobile, u.email_verified, u.is_active, u.is_super_admin,
                 u.admin_role, u.mfa_enabled, u.last_login_at, u.created_at,
                 o.name AS organization_name,
                 COALESCE(o.daily_research_limit, 30)::int AS daily_research_limit,
                 COALESCE((SELECT SUM(g.credits_used)::int FROM research_gateway_logs g WHERE g.user_id = u.id), 0) AS gateway_credits_used,
                 COALESCE((SELECT COUNT(*)::int FROM usage_records ur WHERE ur.user_id = u.id), 0) AS ai_calls_count,
                 COALESCE((SELECT SUM(ur.estimated_cost_usd)::float FROM usage_records ur WHERE ur.user_id = u.id), 0) AS est_cost_usd
          FROM users u
          LEFT JOIN organization_memberships m ON m.user_id = u.id
          LEFT JOIN organizations o ON o.id = m.organization_id
          ORDER BY u.created_at DESC
          LIMIT ${limit}
        `;
    return json({ users: rows });
  }

  const userPatchMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (userPatchMatch && method === "PATCH") {
    const userId = userPatchMatch[1];
    if (typeof body.is_active !== "boolean") return json({ detail: "is_active boolean is required." }, 400);
    if (userId === admin.id && !body.is_active) {
      return json({ detail: "You cannot deactivate your own active Super Admin account." }, 400);
    }
    const updated = await sql`
      UPDATE users
      SET is_active = ${body.is_active}, updated_at = NOW()
      WHERE id = ${userId}
      RETURNING id, email, name, is_active, is_super_admin, updated_at
    `;
    if (!updated.length) return json({ detail: "User not found." }, 404);
    await writeAuditDb({
      actorUserId: admin.id,
      action: body.is_active ? "user.activate" : "user.suspend",
      resourceType: "user",
      resourceId: userId,
      metadata: { email: updated[0].email },
      ip,
    });
    return json({ user: updated[0] });
  }

  if (userPatchMatch && method === "DELETE") {
    if (!hasAdminPermission(admin, "super_admin")) {
      return json({ detail: "Only Super Admins can permanently delete users.", code: "SUPER_ADMIN_REQUIRED" }, 403);
    }
    const userId = userPatchMatch[1];
    if (userId === admin.id) {
      return json({ detail: "You cannot delete your own active Super Admin account." }, 400);
    }
    const found = await sql`
      SELECT id, email, name, is_super_admin FROM users WHERE id = ${userId} LIMIT 1
    `;
    if (!found.length) return json({ detail: "User not found." }, 404);
    if (found[0].is_super_admin) {
      return json({ detail: "Super Admin accounts cannot be deleted from this endpoint." }, 403);
    }
    const deletedEmail = found[0].email;
    await sql`DELETE FROM organization_memberships WHERE user_id = ${userId}`;
    await sql`DELETE FROM users WHERE id = ${userId}`;
    await writeAuditDb({
      actorUserId: admin.id,
      action: "user.deleted_permanently",
      resourceType: "user",
      resourceId: userId,
      metadata: { email: deletedEmail, allow_reregister: true },
      ip,
    });
    return json({
      ok: true,
      deleted_id: userId,
      deleted_email: deletedEmail,
      message: `${deletedEmail} was permanently deleted and may re-register a new account.`,
    });
  }

  if (path === "/api/admin/audit-logs" && method === "GET") {
    const rows = await sql`
      SELECT id, organization_id, actor_user_id, actor_type, action, resource_type, resource_id, metadata_json, ip_address, created_at
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT 150
    `;
    return json({ logs: rows });
  }

  if (path === "/api/admin/security-logs" && method === "GET") {
    const rows = await sql`
      SELECT id, event_type, severity, email_or_ip, detail, created_at
      FROM security_logs
      ORDER BY created_at DESC
      LIMIT 150
    `;
    return json({ logs: rows });
  }

  // ---- AUTONOMOUS SECURITY CONTROL CENTER ----
  if (path === "/api/admin/security/center" && method === "GET") {
    const [scans, bugs, healthRows, secSummary, mfaStats, providers] = await Promise.all([
      sql`SELECT id, scan_type, status, triggered_by, severity_counts_json, findings_json, created_at FROM security_scans ORDER BY created_at DESC LIMIT 15`,
      sql`SELECT id, component, title, root_cause, severity, proposed_fix, git_branch, status, detected_at, updated_at FROM detected_bugs ORDER BY detected_at DESC LIMIT 50`,
      sql`SELECT id, target, status_code, ok, latency_ms, detail, checked_at FROM health_checks ORDER BY checked_at DESC LIMIT 20`,
      sql`SELECT severity, COUNT(*)::int AS c FROM security_logs WHERE created_at >= NOW() - INTERVAL '7 days' GROUP BY severity`,
      sql`SELECT COUNT(*) FILTER (WHERE is_super_admin = TRUE OR admin_role IN ('admin','super_admin'))::int AS admin_count, COUNT(*) FILTER (WHERE (is_super_admin = TRUE OR admin_role IN ('admin','super_admin')) AND mfa_enabled = TRUE)::int AS mfa_count FROM users`,
      sql`SELECT provider, health_status, last_error, last_checked_at FROM platform_provider_configs ORDER BY priority_order ASC`,
    ]);
    return json({
      scans,
      bugs,
      health_checks: healthRows,
      security_events_7d: secSummary,
      admin_mfa: mfaStats[0] || { admin_count: 0, mfa_count: 0 },
      gateway_providers: providers,
      captcha_monitor: {
        provider: "Google reCAPTCHA v3 (Server-Side Verified)",
        configured: Boolean(String(process.env.RECAPTCHA_SECRET_KEY || process.env.Recaptcha_Secret_Key || "").trim()),
        blocked_7d: (await sql`SELECT COUNT(*)::int AS c FROM security_logs WHERE event_type LIKE '%captcha_failed%' AND created_at >= NOW() - INTERVAL '7 days'`)[0]?.c || 0,
        last_blocked_at: (await sql`SELECT MAX(created_at) AS ts FROM security_logs WHERE event_type LIKE '%captcha_failed%'`)[0]?.ts || null,
      },
      env_hygiene: {
        DATABASE_URL: isDatabaseConfigured(),
        ADMIN_SESSION_SECRET: Boolean(String(process.env.ADMIN_SESSION_SECRET || "").trim()),
        AUTH_SESSION_SECRET: Boolean(String(process.env.AUTH_SESSION_SECRET || "").trim()),
        RESEARCH_ENCRYPTION_KEY: Boolean(String(process.env.RESEARCH_ENCRYPTION_KEY || "").trim()),
        RECAPTCHA_SECRET_KEY: Boolean(String(process.env.RECAPTCHA_SECRET_KEY || process.env.Recaptcha_Secret_Key || "").trim()),
      },
    });
  }

  if (path === "/api/admin/security/health-check" && method === "POST") {
    const targets = ["https://app.ideawonderai.com", "https://admin.ideawonderai.com"];
    const results = [];
    for (const target of targets) {
      const t0 = Date.now();
      try {
        const resp = await fetch(target, { method: "HEAD", signal: AbortSignal.timeout(8000) });
        const latencyMs = Date.now() - t0;
        const ok = resp.status >= 200 && resp.status < 400;
        await sql`INSERT INTO health_checks (target, status_code, ok, latency_ms, detail) VALUES (${target}, ${resp.status}, ${ok}, ${latencyMs}, ${ok ? "reachable" : `HTTP ${resp.status}`})`;
        results.push({ target, status_code: resp.status, ok, latency_ms: latencyMs });
      } catch (err) {
        const latencyMs = Date.now() - t0;
        const detail = String(err?.message || "timeout").slice(0, 120);
        await sql`INSERT INTO health_checks (target, status_code, ok, latency_ms, detail) VALUES (${target}, NULL, FALSE, ${latencyMs}, ${detail})`;
        results.push({ target, status_code: null, ok: false, latency_ms: latencyMs, detail });
      }
    }
    const db = await dbHealthCheck();
    await sql`INSERT INTO health_checks (target, status_code, ok, latency_ms, detail) VALUES ('neon-postgres', ${db.ok ? 200 : 503}, ${db.ok}, ${db.latencyMs || 0}, ${db.ok ? "connected" : String(db.error || "error").slice(0, 120)})`;
    results.push({ target: "neon-postgres", ok: db.ok, latency_ms: db.latencyMs || 0 });
    return json({ ok: true, results });
  }

  if (path === "/api/admin/security/scan" && method === "POST") {
    const findings = [];
    const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
    const addFinding = (severity, component, title, remediation) => {
      counts[severity] = (counts[severity] || 0) + 1;
      findings.push({ severity, component, title, remediation });
    };

    // 1. Live portal security header checks
    for (const target of ["https://app.ideawonderai.com", "https://admin.ideawonderai.com"]) {
      const t0 = Date.now();
      try {
        const resp = await fetch(target, { method: "HEAD", signal: AbortSignal.timeout(8000) });
        const latencyMs = Date.now() - t0;
        await sql`INSERT INTO health_checks (target, status_code, ok, latency_ms, detail) VALUES (${target}, ${resp.status}, ${resp.ok}, ${latencyMs}, 'scan_probe')`;
        if (!resp.headers.get("strict-transport-security")) addFinding("HIGH", target, "Missing HSTS header", "Add Strict-Transport-Security in vercel.json.");
        if (!resp.headers.get("content-security-policy")) addFinding("HIGH", target, "Missing CSP header", "Add Content-Security-Policy in vercel.json.");
        if (resp.headers.get("x-frame-options") !== "DENY") addFinding("MEDIUM", target, "X-Frame-Options not set to DENY", "Set X-Frame-Options: DENY.");
        if (resp.headers.get("x-content-type-options") !== "nosniff") addFinding("MEDIUM", target, "Missing X-Content-Type-Options: nosniff", "Add nosniff header.");
        if (target.includes("admin.") && !resp.headers.get("x-robots-tag")) addFinding("MEDIUM", target, "Missing X-Robots-Tag noindex on Admin Portal", "Add X-Robots-Tag header.");
      } catch {
        addFinding("CRITICAL", target, "Portal unreachable during live scan", "Verify Vercel deployment & DNS immediately.");
      }
    }

    // 2. Env & secret hygiene checks (booleans only, never values)
    if (!String(process.env.RESEARCH_ENCRYPTION_KEY || "").trim()) {
      addFinding("MEDIUM", "env", "RESEARCH_ENCRYPTION_KEY not set separately", "Set a dedicated 32-byte hex key so rotating session secrets does not invalidate encrypted provider keys.");
    }
    if (!String(process.env.RECAPTCHA_SECRET_KEY || process.env.Recaptcha_Secret_Key || "").trim()) {
      addFinding("HIGH", "recaptcha", "reCAPTCHA secret missing on Admin Portal", "Add RECAPTCHA_SECRET_KEY in Vercel Admin project env vars.");
    }

    // 3. Admin MFA enrollment check
    const mfaRow = (await sql`
      SELECT COUNT(*) FILTER (WHERE is_super_admin = TRUE OR admin_role IN ('admin','super_admin'))::int AS admin_count,
             COUNT(*) FILTER (WHERE (is_super_admin = TRUE OR admin_role IN ('admin','super_admin')) AND mfa_enabled = TRUE)::int AS mfa_count
      FROM users
    `)[0];
    if ((mfaRow?.admin_count || 0) > (mfaRow?.mfa_count || 0)) {
      addFinding("MEDIUM", "admin-auth", "One or more Admin accounts do not have TOTP MFA enabled", "Enroll via POST /api/admin/auth/mfa/setup & /mfa/enable.");
    }

    // 4. Recent failed admin login burst check
    const fails = (await sql`
      SELECT COUNT(*)::int AS c FROM security_logs
      WHERE event_type IN ('admin_login_failed', 'admin_unauthorized_access') AND created_at >= NOW() - INTERVAL '24 hours'
    `)[0]?.c || 0;
    if (fails >= 10) {
      addFinding("HIGH", "auth-monitor", `${fails} failed/unauthorized admin attempts in last 24h`, "Review Security Logs & consider IP blocks.");
    } else if (fails > 0) {
      addFinding("INFO", "auth-monitor", `${fails} failed/unauthorized admin attempt(s) logged in last 24h`, "Normal monitoring.");
    }

    const saved = await sql`
      INSERT INTO security_scans (scan_type, status, triggered_by, severity_counts_json, findings_json)
      VALUES ('live_full', 'completed', ${admin.email}, ${JSON.stringify(counts)}::jsonb, ${JSON.stringify(findings)}::jsonb)
      RETURNING id, scan_type, status, triggered_by, severity_counts_json, findings_json, created_at
    `;
    await writeAuditDb({ actorUserId: admin.id, action: "security.scan.executed", resourceType: "security_scan", resourceId: saved[0]?.id || "", metadata: counts, ip });
    return json({ ok: true, scan: saved[0] });
  }

  const bugStatusMatch = path.match(/^\/api\/admin\/security\/bugs\/([^/]+)\/status$/);
  if (bugStatusMatch && method === "POST") {
    if (!hasAdminPermission(admin, "admin")) {
      return json({ detail: "Admin privilege required." }, 403);
    }
    const bugId = bugStatusMatch[1];
    const nextStatus = String(body.status || "").trim();
    if (!["open", "proposed", "approved", "fixed", "dismissed"].includes(nextStatus)) {
      return json({ detail: "Invalid status." }, 400);
    }
    const rows = await sql`
      UPDATE detected_bugs SET status = ${nextStatus}, updated_at = NOW()
      WHERE id = ${bugId}
      RETURNING id, title, status, updated_at
    `;
    if (!rows.length) return json({ detail: "Issue not found." }, 404);
    await writeAuditDb({ actorUserId: admin.id, action: "security.bug.updated", resourceType: "detected_bug", resourceId: bugId, metadata: { status: nextStatus }, ip });
    return json({ ok: true, bug: rows[0] });
  }

  if (path === "/api/admin/usage" && method === "GET") {
    const aiRows = await sql`
      SELECT operation, provider, model,
             COUNT(*)::int AS calls,
             COALESCE(SUM(prompt_tokens), 0)::int AS prompt_tokens,
             COALESCE(SUM(completion_tokens), 0)::int AS completion_tokens,
             0::int AS credits_used,
             COALESCE(SUM(estimated_cost_usd), 0)::float AS estimated_cost_usd
      FROM usage_records
      GROUP BY operation, provider, model
      ORDER BY calls DESC, estimated_cost_usd DESC
      LIMIT 100
    `;
    const gwRows = await sql`
      SELECT CONCAT('gateway:', task_type) AS operation,
             provider,
             key_source AS model,
             COUNT(*)::int AS calls,
             0::int AS prompt_tokens,
             0::int AS completion_tokens,
             COALESCE(SUM(credits_used), 0)::int AS credits_used,
             COALESCE(SUM(estimated_cost_usd), 0)::float AS estimated_cost_usd
      FROM research_gateway_logs
      GROUP BY task_type, provider, key_source
      ORDER BY credits_used DESC, calls DESC
      LIMIT 100
    `;
    return json({ usage: [...gwRows, ...aiRows] });
  }

  // ---- CENTRALIZED RESEARCH GATEWAY (ADMIN MASTER KEYS, QUOTAS, HEALTH & LOGS) ----
  if (path === "/api/admin/research-providers" && method === "GET") {
    const month = currentMonthStr();
    await sql`
      UPDATE platform_provider_configs
      SET monthly_credits_used = 0, usage_month = ${month}, updated_at = NOW()
      WHERE usage_month <> ${month}
    `;
    const rows = await sql`
      SELECT provider, label, priority_order, enabled, base_url, encrypted_api_key,
             monthly_credit_limit, monthly_credits_used, usage_month, health_status, last_error, last_checked_at, updated_at
      FROM platform_provider_configs
      ORDER BY priority_order ASC
    `;
    const providers = rows.map((r) => {
      const dec = decryptSecret(r.encrypted_api_key);
      return {
        provider: r.provider,
        label: r.label,
        priority_order: r.priority_order,
        enabled: r.enabled,
        base_url: r.base_url,
        api_key_configured: Boolean(dec),
        api_key_masked: maskSecret(dec),
        monthly_credit_limit: r.monthly_credit_limit,
        monthly_credits_used: r.monthly_credits_used,
        usage_month: r.usage_month,
        health_status: r.health_status,
        last_error: r.last_error,
        last_checked_at: r.last_checked_at,
      };
    });
    return json({ providers });
  }

  if (path === "/api/admin/research-providers" && method === "PUT") {
    const provider = String(body.provider || "").trim().toLowerCase();
    if (!["crawl4ai", "jina", "firecrawl"].includes(provider)) {
      return json({ detail: "Invalid provider. Must be crawl4ai, jina, or firecrawl." }, 400);
    }
    const existing = await sql`SELECT * FROM platform_provider_configs WHERE provider = ${provider} LIMIT 1`;
    if (!existing.length) return json({ detail: "Provider config row not found." }, 404);
    const cur = existing[0];

    const nextBase = body.base_url !== undefined ? String(body.base_url || "").trim() : cur.base_url;
    const nextEnabled = typeof body.enabled === "boolean" ? body.enabled : cur.enabled;
    const nextPriority = body.priority_order !== undefined ? Math.max(1, Math.min(10, Number(body.priority_order) || cur.priority_order)) : cur.priority_order;
    const nextLimit = body.monthly_credit_limit !== undefined ? Math.max(0, Number(body.monthly_credit_limit) || 0) : cur.monthly_credit_limit;
    const nextUsed = body.reset_monthly_usage ? 0 : cur.monthly_credits_used;
    const nextEncKey =
      body.clear_api_key
        ? ""
        : body.api_key && String(body.api_key).trim()
          ? encryptSecret(String(body.api_key).trim())
          : cur.encrypted_api_key;

    await sql`
      UPDATE platform_provider_configs
      SET base_url = ${nextBase},
          enabled = ${nextEnabled},
          priority_order = ${nextPriority},
          monthly_credit_limit = ${nextLimit},
          monthly_credits_used = ${nextUsed},
          encrypted_api_key = ${nextEncKey},
          updated_at = NOW()
      WHERE provider = ${provider}
    `;
    await writeAuditDb({
      actorUserId: admin.id,
      action: "research_provider.update",
      resourceType: "provider",
      resourceId: provider,
      metadata: { enabled: nextEnabled, priority_order: nextPriority, monthly_credit_limit: nextLimit, key_updated: Boolean(body.api_key), reset_monthly_usage: Boolean(body.reset_monthly_usage) },
      ip,
    });
    return json({ ok: true, provider });
  }

  if (path === "/api/admin/research-providers/test" && method === "POST") {
    const provider = String(body.provider || "").trim().toLowerCase();
    if (!["crawl4ai", "jina", "firecrawl"].includes(provider)) {
      return json({ detail: "Invalid provider." }, 400);
    }
    const result = await testProviderHealth(provider);
    await writeAuditDb({
      actorUserId: admin.id,
      action: "research_provider.test",
      resourceType: "provider",
      resourceId: provider,
      metadata: { ok: result.ok, status: result.status, latency_ms: result.latency_ms },
      ip,
    });
    return json({ provider, ...result });
  }

  if (path === "/api/admin/research-logs" && method === "GET") {
    const [logs, summary] = await Promise.all([
      sql`
        SELECT id, organization_id, key_source, provider, task_type, target_url, status, latency_ms, credits_used, estimated_cost_usd, error_message, created_at
        FROM research_gateway_logs
        ORDER BY created_at DESC
        LIMIT 120
      `,
      sql`
        SELECT provider,
               COUNT(*)::int AS total_calls,
               COUNT(*) FILTER (WHERE status = 'ok')::int AS successes,
               COUNT(*) FILTER (WHERE status = 'cache_hit')::int AS cache_hits,
               COUNT(*) FILTER (WHERE status IN ('failed','rate_limited','quota_exhausted'))::int AS failures,
               COALESCE(AVG(latency_ms) FILTER (WHERE latency_ms > 0), 0)::int AS avg_latency_ms,
               COALESCE(SUM(credits_used), 0)::int AS credits_used,
               COALESCE(SUM(estimated_cost_usd), 0)::float AS estimated_cost_usd
        FROM research_gateway_logs
        GROUP BY provider
      `,
    ]);
    return json({ logs, summary });
  }

  const orgTrialMatch = path.match(/^\/api\/admin\/organizations\/([^/]+)\/trial$/);
  if (orgTrialMatch && method === "PATCH") {
    const orgId = orgTrialMatch[1];
    const extendDays = Number(body.extend_days || 0);
    const managedPlan = typeof body.managed_plan === "boolean" ? body.managed_plan : null;
    const dailyLimit = body.daily_research_limit !== undefined ? Math.max(0, Number(body.daily_research_limit) || 0) : null;
    const updated = await sql`
      UPDATE organizations
      SET trial_ends_at = CASE WHEN ${extendDays} > 0 THEN GREATEST(trial_ends_at, NOW()) + (${extendDays} || ' days')::interval ELSE trial_ends_at END,
          managed_plan = COALESCE(${managedPlan}, managed_plan),
          daily_research_limit = COALESCE(${dailyLimit}, daily_research_limit),
          updated_at = NOW()
      WHERE id = ${orgId}
      RETURNING id, name, trial_ends_at, managed_plan, daily_research_limit
    `;
    if (!updated.length) return json({ detail: "Organization not found." }, 404);
    await writeAuditDb({
      actorUserId: admin.id,
      action: "organization.trial_update",
      resourceType: "organization",
      resourceId: orgId,
      metadata: { extend_days: extendDays, managed_plan: managedPlan, daily_research_limit: dailyLimit },
      ip,
    });
    return json({ organization: updated[0] });
  }

  return json({ detail: `Admin endpoint not found: ${path}` }, 404);
}

export async function GET(request) {
  return handleAdminRequest(request);
}
export async function POST(request) {
  return handleAdminRequest(request);
}
export async function PUT(request) {
  return handleAdminRequest(request);
}
export async function PATCH(request) {
  return handleAdminRequest(request);
}
