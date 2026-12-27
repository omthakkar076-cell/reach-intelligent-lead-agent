/**
 * Centralized Research Gateway for Reach Intelligence.
 *
 * Strict Sequential Monthly-Credit Waterfall (NEVER calls all 3 together):
 *   1. Crawl4AI   (self-hosted primary)
 *   2. Jina Reader (fallback ONLY when Crawl4AI is unconfigured, failing, or monthly credits exhausted)
 *   3. Firecrawl  (cloud fallback ONLY when #1 and #2 are unconfigured, failing, or monthly credits exhausted)
 *
 * 7-Day Free Trial -> BYOK Enforcement:
 *   - Active 7-day trial (or managed_plan = true): uses Admin master API keys, capped by daily_research_limit.
 *   - Expired trial (NOW() > trial_ends_at && !managed_plan): NEVER uses Admin master keys.
 *     Uses ONLY that organization's own keys from `integration_credentials`, or returns TRIAL_EXPIRED_BYOK_REQUIRED.
 */
import crypto from "node:crypto";
import { getSql, isDatabaseConfigured } from "./_db.mjs";

const CACHE_TTL_HOURS = 6;
const PROVIDER_ORDER = ["crawl4ai", "jina", "firecrawl"];
const ESTIMATED_COST_USD = { crawl4ai: 0, jina: 0.0005, firecrawl: 0.002 };

function getEncryptionKey() {
  const raw = String(
    process.env.RESEARCH_ENCRYPTION_KEY ||
      process.env.ADMIN_SESSION_SECRET ||
      process.env.AUTH_SESSION_SECRET ||
      ""
  ).trim();
  if (!raw) return null;
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecret(plain) {
  const val = String(plain || "").trim();
  if (!val) return "";
  const key = getEncryptionKey();
  if (!key) throw new Error("Server encryption key (RESEARCH_ENCRYPTION_KEY or ADMIN_SESSION_SECRET) is missing.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(val, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function decryptSecret(stored) {
  const raw = String(stored || "").trim();
  if (!raw) return "";
  if (!raw.startsWith("gcm:")) return raw;
  const key = getEncryptionKey();
  if (!key) return "";
  try {
    const [, ivHex, tagHex, dataHex] = raw.split(":");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

export function maskSecret(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (v.length <= 6) return "•".repeat(v.length);
  return `${v.slice(0, 3)}${"•".repeat(8)}${v.slice(-4)}`;
}

export function currentMonthStr() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

function makeCacheKey(url, taskType) {
  return crypto.createHash("sha256").update(`${taskType}:${String(url || "").trim().toLowerCase()}`).digest("hex");
}

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (!["http:", "https:"].includes(u.protocol)) return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!h || h === "localhost" || h === "0.0.0.0" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return false;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return false; // CGNAT
    if (/^(fc|fd|fe80:)/i.test(h) || h.includes("::ffff:")) return false; // IPv6 ULA / link-local / mapped IPv4
    return true;
  } catch {
    return false;
  }
}

async function fetchWithRetry(url, init, retries = 1) {
  let lastErr = null;
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 16_000);
    try {
      const resp = await fetch(url, { ...init, signal: ctrl.signal });
      clearTimeout(timer);
      if (resp.status >= 500 && i < retries) {
        await new Promise((r) => setTimeout(r, 600 * (2 ** i)));
        continue;
      }
      return resp;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 600 * (2 ** i)));
        continue;
      }
    }
  }
  throw lastErr || new Error("Network request failed");
}

/** Pure selector helper (unit-testable): returns ordered eligible providers without calling all 3 together. */
export function selectSequentialProviders(providers, { keySource = "admin_trial" } = {}) {
  return [...providers]
    .sort((a, b) => Number(a.priority_order || 99) - Number(b.priority_order || 99))
    .filter((p) => {
      if (p.enabled === false) return false;
      if (p.provider === "crawl4ai" && !String(p.base_url || "").trim()) return false;
      if (p.provider === "firecrawl" && !String(p.api_key || "").trim()) return false;
      // Jina Reader supports optional API key (free unauthenticated tier exists too, though key raises rate limits)
      if (keySource === "admin_trial") {
        const limit = Number(p.monthly_credit_limit ?? 0);
        const used = Number(p.monthly_credits_used ?? 0);
        if (limit > 0 && used >= limit) return false; // Monthly credits exhausted -> skip to next provider
      }
      return true;
    });
}

async function callProvider(providerObj, targetUrl) {
  const { provider, base_url, api_key } = providerObj;
  if (provider === "crawl4ai") {
    const cleanBase = String(base_url || "").trim().replace(/\/+$/, "");
    if (!cleanBase || !/^https?:\/\//i.test(cleanBase)) {
      return { ok: false, status: "skipped", error: "Crawl4AI base URL not configured" };
    }
    const headers = { "Content-Type": "application/json" };
    if (api_key) headers.Authorization = `Bearer ${api_key}`;
    const isCloud = cleanBase.includes("api.crawl4ai.com");
    const endpoint = isCloud ? `${cleanBase}/tools/scrape` : `${cleanBase}/crawl`;
    const payload = isCloud ? { url: targetUrl, format: "markdown" } : { urls: [targetUrl] };
    const resp = await fetchWithRetry(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (resp.status === 402) return { ok: false, status: "quota_exhausted", error: "Crawl4AI quota exhausted (HTTP 402)" };
    if (resp.status === 429) return { ok: false, status: "rate_limited", error: "Crawl4AI rate limited (HTTP 429)" };
    if (!resp.ok) return { ok: false, status: "failed", error: `Crawl4AI HTTP ${resp.status}` };
    const data = await resp.json().catch(() => ({}));
    if (isCloud) {
      const d = data?.data || data;
      const md = String(d?.markdown || d?.text || d?.content || "").trim();
      const fallbackHtml = !md && d?.html ? String(d.html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
      const out = md || fallbackHtml;
      if (!out) return { ok: false, status: "failed", error: "Crawl4AI Cloud returned empty content" };
      const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(String(d?.html || ""));
      return {
        ok: true,
        status: "ok",
        content: out,
        title: String(d?.title || (titleMatch ? titleMatch[1].trim() : "")),
        credits: Number(data?.credits_used || data?.cost || 1),
      };
    }
    const first = Array.isArray(data?.results) ? data.results[0] : data;
    const md = String(first?.markdown || first?.extracted_content || data?.markdown || "").trim();
    if (!md) return { ok: false, status: "failed", error: "Crawl4AI returned empty content" };
    return { ok: true, status: "ok", content: md, title: String(first?.metadata?.title || ""), credits: 1 };
  }

  if (provider === "jina") {
    const jinaBase = String(base_url || "https://r.jina.ai").trim().replace(/\/+$/, "");
    const headers = { Accept: "text/plain" };
    if (api_key) headers.Authorization = `Bearer ${api_key}`;
    const resp = await fetchWithRetry(`${jinaBase}/${targetUrl}`, { method: "GET", headers });
    if (resp.status === 402) return { ok: false, status: "quota_exhausted", error: "Jina Reader monthly credits exhausted (HTTP 402)" };
    if (resp.status === 429) return { ok: false, status: "rate_limited", error: "Jina Reader rate limited (HTTP 429)" };
    if (!resp.ok) return { ok: false, status: "failed", error: `Jina Reader HTTP ${resp.status}` };
    const md = String(await resp.text()).trim();
    if (!md) return { ok: false, status: "failed", error: "Jina Reader returned empty content" };
    return { ok: true, status: "ok", content: md, title: "", credits: 1 };
  }

  if (provider === "firecrawl") {
    if (!api_key) return { ok: false, status: "skipped", error: "Firecrawl API key not configured" };
    const fcBase = String(base_url || "https://api.firecrawl.dev/v2").trim().replace(/\/+$/, "");
    const resp = await fetchWithRetry(`${fcBase}/scrape`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${api_key}`,
      },
      body: JSON.stringify({ url: targetUrl, formats: ["markdown"] }),
    });
    if (resp.status === 402) return { ok: false, status: "quota_exhausted", error: "Firecrawl monthly credits exhausted (HTTP 402)" };
    if (resp.status === 429) return { ok: false, status: "rate_limited", error: "Firecrawl rate limited (HTTP 429)" };
    if (!resp.ok) return { ok: false, status: "failed", error: `Firecrawl HTTP ${resp.status}` };
    const data = await resp.json().catch(() => ({}));
    const md = String(data?.data?.markdown || data?.markdown || "").trim();
    if (!md) return { ok: false, status: "failed", error: "Firecrawl returned empty content" };
    return { ok: true, status: "ok", content: md, title: String(data?.data?.metadata?.title || ""), credits: 1 };
  }

  return { ok: false, status: "failed", error: `Unknown provider: ${provider}` };
}

export async function getOrgTrialStatus(organizationId) {
  if (!organizationId || !isDatabaseConfigured()) {
    return { mode: "byok_required", trial_active: false, managed_plan: false, days_left: 0, trial_ends_at: null, daily_research_limit: 30 };
  }
  const sql = getSql();
  const rows = await sql`
    SELECT trial_started_at, trial_ends_at, managed_plan, daily_research_limit
    FROM organizations
    WHERE id = ${organizationId}
    LIMIT 1
  `;
  const org = rows?.[0];
  if (!org) {
    return { mode: "byok_required", trial_active: false, managed_plan: false, days_left: 0, trial_ends_at: null, daily_research_limit: 30 };
  }
  const endsAt = org.trial_ends_at ? new Date(org.trial_ends_at) : null;
  const now = new Date();
  const trialActive = Boolean(endsAt && endsAt.getTime() > now.getTime());
  const daysLeft = trialActive ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 86_400_000)) : 0;
  return {
    mode: org.managed_plan ? "managed" : trialActive ? "trial_active" : "byok_required",
    trial_active: trialActive,
    managed_plan: Boolean(org.managed_plan),
    days_left: daysLeft,
    trial_ends_at: endsAt ? endsAt.toISOString() : null,
    daily_research_limit: Number(org.daily_research_limit || 30),
  };
}

async function loadAdminMasterProviders() {
  const sql = getSql();
  const month = currentMonthStr();
  // Reset monthly counters automatically when YYYY-MM rolls over
  await sql`
    UPDATE platform_provider_configs
    SET monthly_credits_used = 0, usage_month = ${month}, updated_at = NOW()
    WHERE usage_month <> ${month}
  `;
  const rows = await sql`
    SELECT provider, label, priority_order, enabled, base_url, encrypted_api_key,
           monthly_credit_limit, monthly_credits_used, usage_month, health_status, last_error, last_checked_at
    FROM platform_provider_configs
    ORDER BY priority_order ASC
  `;
  return rows.map((r) => ({
    ...r,
    api_key: decryptSecret(r.encrypted_api_key) || String(
      r.provider === "crawl4ai"
        ? process.env.CRAWL4AI_API_KEY || ""
        : r.provider === "jina"
          ? process.env.JINA_API_KEY || ""
          : process.env.FIRECRAWL_API_KEY || ""
    ).trim(),
    base_url: r.base_url || (r.provider === "crawl4ai" ? String(process.env.CRAWL4AI_BASE_URL || "").trim() : ""),
  }));
}

async function loadUserByokProviders(organizationId) {
  const sql = getSql();
  const rows = await sql`
    SELECT provider, encrypted_secret, metadata_json, status
    FROM integration_credentials
    WHERE organization_id = ${organizationId} AND provider IN ('crawl4ai', 'jina', 'firecrawl')
  `;
  const byName = new Map(rows.map((r) => [r.provider, r]));
  return PROVIDER_ORDER.map((prov, idx) => {
    const row = byName.get(prov);
    const meta = row?.metadata_json || {};
    const key = row ? decryptSecret(row.encrypted_secret) : "";
    const baseUrl = String(meta.base_url || (prov === "jina" ? "https://r.jina.ai" : prov === "firecrawl" ? "https://api.firecrawl.dev/v1" : "")).trim();
    const configured = prov === "crawl4ai" ? Boolean(baseUrl) : Boolean(key);
    return {
      provider: prov,
      priority_order: idx + 1,
      enabled: configured,
      base_url: baseUrl,
      api_key: key,
      monthly_credit_limit: 0, // User's own quota
      monthly_credits_used: 0,
    };
  });
}

async function logGatewayEvent({ organizationId, userId, keySource, provider, taskType, targetUrl, status, latencyMs, creditsUsed, errorMessage }) {
  if (!isDatabaseConfigured()) return;
  try {
    const sql = getSql();
    const estCost = keySource === "cache" ? 0 : (ESTIMATED_COST_USD[provider] || 0) * (creditsUsed || 0);
    await sql`
      INSERT INTO research_gateway_logs
      (organization_id, user_id, key_source, provider, task_type, target_url, status, latency_ms, credits_used, estimated_cost_usd, error_message)
      VALUES (${organizationId || null}, ${userId || null}, ${keySource}, ${provider}, ${taskType}, ${String(targetUrl || "").slice(0, 500)}, ${status}, ${latencyMs || 0}, ${creditsUsed || 0}, ${estCost}, ${errorMessage ? String(errorMessage).slice(0, 400) : null})
    `;
  } catch {}
}

/**
 * Main Centralized Research Gateway entry point.
 * Strictly sequential monthly-credit waterfall: #1 Crawl4AI -> #2 Jina -> #3 Firecrawl.
 */
export async function extractUrlViaGateway({
  targetUrl,
  taskType = "extract",
  organizationId = null,
  userId = null,
  bypassCache = false,
}) {
  if (!isSafeHttpUrl(targetUrl)) {
    return { ok: false, code: "INVALID_URL", error: "Provide a valid public http(s) URL.", attempted_providers: [] };
  }
  if (!isDatabaseConfigured()) {
    return { ok: false, code: "DB_NOT_CONFIGURED", error: "Research Gateway database is not configured.", attempted_providers: [] };
  }

  const sql = getSql();
  const cacheKey = makeCacheKey(targetUrl, taskType);

  // 1. Intelligent Cache check (saves free monthly credits!)
  if (!bypassCache) {
    const cached = await sql`
      SELECT content_markdown, provider_used, metadata_json, created_at
      FROM research_cache
      WHERE cache_key = ${cacheKey} AND expires_at > NOW()
      LIMIT 1
    `;
    if (cached.length) {
      await logGatewayEvent({
        organizationId,
        userId,
        keySource: "cache",
        provider: cached[0].provider_used,
        taskType,
        targetUrl,
        status: "cache_hit",
        latencyMs: 0,
        creditsUsed: 0,
      });
      return {
        ok: true,
        cached: true,
        provider_used: cached[0].provider_used,
        key_source: "cache",
        content_markdown: cached[0].content_markdown,
        metadata: cached[0].metadata_json || {},
        retrieved_at: cached[0].created_at,
        attempted_providers: [],
      };
    }
  }

  // 2. Enforce 7-Day Free Trial -> BYOK rule
  const trial = await getOrgTrialStatus(organizationId);
  const useAdminKeys = trial.managed_plan || trial.trial_active;
  const keySource = useAdminKeys ? "admin_trial" : "user_byok";

  if (useAdminKeys && organizationId) {
    const usageToday = await sql`
      SELECT COUNT(*)::int AS c
      FROM research_gateway_logs
      WHERE organization_id = ${organizationId}
        AND key_source = 'admin_trial'
        AND status = 'ok'
        AND created_at >= DATE_TRUNC('day', NOW())
    `;
    if ((usageToday[0]?.c || 0) >= trial.daily_research_limit) {
      return {
        ok: false,
        code: "DAILY_TRIAL_LIMIT_REACHED",
        error: `Daily trial research limit (${trial.daily_research_limit}) reached. Try again tomorrow or upgrade.`,
        attempted_providers: [],
      };
    }
  }

  const allProviders = useAdminKeys
    ? await loadAdminMasterProviders()
    : await loadUserByokProviders(organizationId);

  const eligible = selectSequentialProviders(allProviders, { keySource });
  if (!eligible.length) {
    if (!useAdminKeys) {
      return {
        ok: false,
        code: "TRIAL_EXPIRED_BYOK_REQUIRED",
        error: "Your 7-day free trial has ended. Add your own Crawl4AI, Jina Reader, or Firecrawl API key in Settings to continue.",
        attempted_providers: [],
      };
    }
    return {
      ok: false,
      code: "ALL_PROVIDERS_EXHAUSTED",
      error: "All managed research providers are unconfigured or have exhausted their monthly free credits.",
      attempted_providers: [],
    };
  }

  // 3. STRICT SEQUENTIAL WATERFALL: Try #1 alone; ONLY move to #2 if #1 fails/exhausts; ONLY move to #3 if #2 fails/exhausts.
  const attempted = [];
  for (const prov of eligible) {
    const t0 = Date.now();
    try {
      const res = await callProvider(prov, targetUrl);
      const latencyMs = Date.now() - t0;
      attempted.push({ provider: prov.provider, status: res.status, error: res.error || null, latency_ms: latencyMs });

      await logGatewayEvent({
        organizationId,
        userId,
        keySource,
        provider: prov.provider,
        taskType,
        targetUrl,
        status: res.ok ? "ok" : res.status,
        latencyMs,
        creditsUsed: res.ok ? res.credits || 1 : 0,
        errorMessage: res.error || null,
      });

      if (res.ok) {
        if (useAdminKeys) {
          await sql`
            UPDATE platform_provider_configs
            SET monthly_credits_used = monthly_credits_used + ${res.credits || 1},
                health_status = 'healthy',
                last_error = NULL,
                last_checked_at = NOW(),
                updated_at = NOW()
            WHERE provider = ${prov.provider}
          `;
        }
        // Store in intelligent TTL cache
        await sql`
          INSERT INTO research_cache (cache_key, target_url, task_type, provider_used, content_markdown, metadata_json, expires_at)
          VALUES (${cacheKey}, ${targetUrl}, ${taskType}, ${prov.provider}, ${res.content}, ${JSON.stringify({ title: res.title || "" })}::jsonb, NOW() + (${CACHE_TTL_HOURS} || ' hours')::interval)
          ON CONFLICT (cache_key) DO UPDATE SET
            provider_used = EXCLUDED.provider_used,
            content_markdown = EXCLUDED.content_markdown,
            metadata_json = EXCLUDED.metadata_json,
            expires_at = EXCLUDED.expires_at
        `;
        return {
          ok: true,
          cached: false,
          provider_used: prov.provider,
          key_source: keySource,
          content_markdown: res.content,
          metadata: { title: res.title || "" },
          latency_ms: latencyMs,
          retrieved_at: new Date().toISOString(),
          attempted_providers: attempted,
        };
      }

      if (useAdminKeys) {
        const nextHealth = res.status === "quota_exhausted" ? "quota_exhausted" : res.status === "rate_limited" ? "rate_limited" : "degraded";
        await sql`
          UPDATE platform_provider_configs
          SET health_status = ${nextHealth},
              last_error = ${String(res.error || "")},
              last_checked_at = NOW(),
              updated_at = NOW()
          WHERE provider = ${prov.provider}
        `;
      }
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const msg = err?.message || "Unexpected provider error";
      attempted.push({ provider: prov.provider, status: "failed", error: msg, latency_ms: latencyMs });
      await logGatewayEvent({
        organizationId,
        userId,
        keySource,
        provider: prov.provider,
        taskType,
        targetUrl,
        status: "failed",
        latencyMs,
        creditsUsed: 0,
        errorMessage: msg,
      });
    }
  }

  return {
    ok: false,
    code: "EXTRACTION_FAILED",
    error: "All eligible research providers failed to extract this URL. No data was fabricated.",
    attempted_providers: attempted,
  };
}

export async function testProviderHealth(providerName) {
  if (!isDatabaseConfigured()) return { ok: false, error: "Database not configured" };
  const providers = await loadAdminMasterProviders();
  const target = providers.find((p) => p.provider === providerName);
  if (!target) return { ok: false, error: "Provider not found" };
  const t0 = Date.now();
  try {
    const res = await callProvider(target, "https://example.com");
    const latencyMs = Date.now() - t0;
    const sql = getSql();
    await sql`
      UPDATE platform_provider_configs
      SET health_status = ${res.ok ? "healthy" : res.status},
          last_error = ${res.ok ? null : String(res.error || "")},
          last_checked_at = NOW(),
          updated_at = NOW()
      WHERE provider = ${providerName}
    `;
    return { ok: res.ok, status: res.status, latency_ms: latencyMs, error: res.error || null };
  } catch (err) {
    return { ok: false, status: "failed", latency_ms: Date.now() - t0, error: err?.message || "Health check failed" };
  }
}
