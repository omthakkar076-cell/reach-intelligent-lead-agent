/**
 * Shared deterministic verification & honest quality assessment module for Vercel serverless API.
 * Never fabricates MX records, SMTP checks, deliverability confirmations, or arbitrary accuracy scores.
 */

const STRICT_EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "yopmail.com",
  "throwawaymail.com",
  "sharklasers.com",
  "getnada.com",
  "trashmail.com",
  "dispostable.com",
  "fakeinbox.com",
]);

const PLACEHOLDER_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "yourdomain.com",
  "domain.com",
  "email.com",
  "test.com",
  "sentry.io",
  "wixpress.com",
  "googleapis.com",
  "schema.org",
  "w3.org",
  "cloudflare.com",
]);

const PLATFORM_CHAR_LIMITS = {
  linkedin: 3000,
  instagram: 2200,
  facebook: 63206,
  x: 280,
  twitter: 280,
  youtube: 5000,
};

const FILLER_PHRASES = [
  "in today's fast-paced digital world",
  "in today's digital landscape",
  "in today's rapidly evolving",
  "unlock your full potential",
  "take your business to the next level",
  "let's dive right in",
];

const UNVERIFIED_CLAIM_REGEXES = [
  /\b\d{1,3}%\s+(?:of|more|higher|increase|growth|roi|conversion|guaranteed)\b/gi,
  /\bguaranteed\s+(?:results|roi|leads|rankings|sales|traffic)\b/gi,
  /\b#1\s+(?:in the world|agency|platform|tool|solution)\b/gi,
  /\$\d+(?:\.\d+)?\s*(?:million|billion|m|b)\b/gi,
];

// Simple per-instance TTL cache for DNS/MX lookups
const _dnsCache = new Map();
const DNS_TTL_MS = 30 * 60 * 1000;

async function dohLookup(domain, type) {
  const key = `${type}:${domain}`;
  const hit = _dnsCache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.val;

  const endpoints = [
    { url: `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`, headers: {} },
    {
      url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`,
      headers: { Accept: "application/dns-json" },
    },
  ];

  let lastErr = "";
  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(ep.url, { headers: ep.headers, signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        const val = {
          ok: true,
          status: Number(data.Status ?? -1),
          answers: Array.isArray(data.Answer) ? data.Answer : [],
          source: ep.url,
          checked_at: new Date().toISOString(),
          error: null,
        };
        if (_dnsCache.size > 1000) _dnsCache.clear();
        _dnsCache.set(key, { expiresAt: Date.now() + DNS_TTL_MS, val });
        return val;
      }
      lastErr = `HTTP ${resp.status}`;
    } catch (e) {
      lastErr = e?.message || "DNS fetch error";
    }
  }
  return {
    ok: false,
    status: -1,
    answers: [],
    source: "doh_unavailable",
    checked_at: new Date().toISOString(),
    error: lastErr || "DNS lookup unavailable",
  };
}

export async function verifyDomainDns(rawDomain) {
  const domain = String(rawDomain || "").trim().toLowerCase().replace(/\.+$/, "");
  if (!domain || !domain.includes(".") || domain.includes(" ")) {
    return {
      domain,
      domain_valid: false,
      mx_valid: false,
      mx_records: [],
      dns_status: "invalid_domain",
      checked_at: new Date().toISOString(),
      error: "Invalid domain syntax",
    };
  }
  const [mxRes, aRes] = await Promise.all([dohLookup(domain, "MX"), dohLookup(domain, "A")]);
  const mxRecords = [];
  if (mxRes.ok && mxRes.status === 0) {
    for (const ans of mxRes.answers) {
      if (Number(ans.type) === 15) {
        const parts = String(ans.data || "").trim().split(/\s+/);
        const host = (parts[parts.length - 1] || "").replace(/\.$/, "");
        if (host) mxRecords.push(host);
      }
    }
  }
  const hasA = aRes.ok && aRes.status === 0 && aRes.answers.some((a) => [1, 5, 28].includes(Number(a.type)));
  const nxdomain = aRes.ok && aRes.status === 3 && mxRes.ok && mxRes.status === 3;
  const domainValid = hasA || mxRecords.length > 0;
  let dnsStatus = "unresolved";
  if (!mxRes.ok && !aRes.ok) dnsStatus = "lookup_failed";
  else if (nxdomain) dnsStatus = "nxdomain";
  else if (mxRecords.length > 0) dnsStatus = "mx_verified";
  else if (hasA) dnsStatus = "domain_only_no_mx";

  return {
    domain,
    domain_valid: domainValid,
    mx_valid: mxRecords.length > 0,
    mx_records: mxRecords.slice(0, 5),
    dns_status: dnsStatus,
    checked_at: new Date().toISOString(),
    error: mxRes.ok || aRes.ok ? null : mxRes.error || aRes.error,
  };
}

export async function verifyEmail5Tier(email) {
  const raw = String(email || "").trim();
  const checkedAt = new Date().toISOString();
  const out = {
    email: raw,
    format_valid: false,
    domain_valid: false,
    mx_valid: false,
    smtp_checked: false,
    deliverability_confirmed: false,
    is_disposable: false,
    is_placeholder: false,
    mx_records: [],
    highest_tier: "Invalid Format",
    verification_status: "Unverified",
    notes: [],
    checked_at: checkedAt,
  };
  if (!raw || raw.length > 254 || raw.includes("..") || !STRICT_EMAIL_RE.test(raw)) {
    out.notes.push("Email failed strict syntax validation.");
    return out;
  }
  out.format_valid = true;
  out.highest_tier = "Format Valid";
  const domain = raw.toLowerCase().split("@").pop() || "";

  if (PLACEHOLDER_DOMAINS.has(domain)) {
    out.is_placeholder = true;
    out.notes.push(`Placeholder or infrastructure domain (${domain}).`);
    return out;
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    out.is_disposable = true;
    out.verification_status = "Needs Review";
    out.notes.push(`Disposable email domain detected (${domain}).`);
  }

  const dns = await verifyDomainDns(domain);
  out.domain_valid = Boolean(dns.domain_valid);
  out.mx_valid = Boolean(dns.mx_valid);
  out.mx_records = dns.mx_records || [];

  if (dns.dns_status === "nxdomain") {
    out.verification_status = "Unverified";
    out.notes.push(`Domain ${domain} does not exist (NXDOMAIN).`);
    return out;
  }
  if (dns.dns_status === "lookup_failed") {
    out.verification_status = "Needs Review";
    out.notes.push(`DNS lookup failed (${dns.error || "unavailable"}). Only syntax is validated.`);
    return out;
  }
  if (out.domain_valid) out.highest_tier = "Domain Valid";
  if (out.mx_valid) {
    out.highest_tier = "Mail Server / MX Valid";
    out.verification_status = out.is_disposable ? "Needs Review" : "Partially Verified";
    out.notes.push(
      `MX records verified (${out.mx_records.slice(0, 2).join(", ")}). Deliverability is NOT confirmed without SMTP or verification API.`
    );
  } else if (out.domain_valid) {
    out.verification_status = "Needs Review";
    out.notes.push("Domain resolves, but no MX records were found for mail.");
  } else {
    out.verification_status = "Unverified";
    out.notes.push("Domain could not be resolved in DNS.");
  }
  return out;
}

export function validatePhone(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!raw) return { raw: "", normalized: "", valid: false, verification_status: "Unverified", note: "No phone provided" };
  if (digits.length < 7 || digits.length > 15) {
    return { raw, normalized: digits, valid: false, verification_status: "Needs Review", note: `Unusual digit length (${digits.length})` };
  }
  if (/^(0{7,}|1{7,}|9{7,}|1234567|9876543)/.test(digits)) {
    return { raw, normalized: digits, valid: false, verification_status: "Unverified", note: "Placeholder-like phone number" };
  }
  return {
    raw,
    normalized: `${raw.startsWith("+") || digits.length >= 11 ? "+" : ""}${digits}`,
    valid: true,
    verification_status: "Partially Verified",
    note: "Format valid; live carrier/WhatsApp reachability not verified",
  };
}

export function validateSocialContent({ platform = "linkedin", caption = "", hookLine1 = "", brandName = "" }) {
  const plat = String(platform || "linkedin").toLowerCase();
  const cap = String(caption || "").trim();
  const limit = PLATFORM_CHAR_LIMITS[plat] || 3000;
  const issues = [];
  const warnings = [];
  if (!cap) issues.push("Caption is empty.");
  else if (cap.length > limit) issues.push(`Caption length (${cap.length}) exceeds ${plat} limit (${limit} chars).`);

  const tags = cap.match(/#([A-Za-z0-9_]+)/g) || [];
  if (plat === "linkedin" && tags.length > 5) warnings.push(`LinkedIn recommends 3–5 hashtags (found ${tags.length}).`);
  if ((plat === "x" || plat === "twitter") && tags.length > 2) warnings.push(`X recommends 0–2 hashtags (found ${tags.length}).`);

  const low = cap.toLowerCase();
  for (const phrase of FILLER_PHRASES) {
    if (low.includes(phrase)) warnings.push(`Generic filler phrase detected: '${phrase}'.`);
  }
  if (cap.includes("—")) warnings.push("Em dash (—) detected; prefer crisp sentences.");

  const flaggedClaims = [];
  for (const rx of UNVERIFIED_CLAIM_REGEXES) {
    const matches = cap.match(rx) || [];
    for (const m of matches) if (!flaggedClaims.includes(m)) flaggedClaims.push(m);
  }
  if (flaggedClaims.length) {
    warnings.push(`Verify claims against real proof before publishing: ${flaggedClaims.slice(0, 4).join(", ")}.`);
  }

  const cleanBrand = String(brandName || "").trim();
  if (cleanBrand && !/^(my brand|reach brand)$/i.test(cleanBrand)) {
    if (!low.includes(cleanBrand.toLowerCase()) && !String(hookLine1 || "").toLowerCase().includes(cleanBrand.toLowerCase())) {
      warnings.push(`Brand name '${cleanBrand}' not mentioned in caption or hook.`);
    }
  }

  return {
    platform: plat,
    char_count: cap.length,
    char_limit: limit,
    hashtag_count: tags.length,
    issues,
    warnings,
    flagged_claims: flaggedClaims,
    verification_status: issues.length ? "Needs Review" : warnings.length ? "Partially Verified" : "Verified",
    checked_at: new Date().toISOString(),
  };
}

export function evaluateQuality({ product, checks = [], hasErrors = false, notes = [], retrievedAt = null }) {
  const passed = checks.filter((c) => c.status === "passed").length;
  const warnings = checks.filter((c) => c.status === "warning").length;
  const failed = checks.filter((c) => c.status === "failed").length;
  const unverified = checks.filter((c) => c.status === "unverified").length;
  let status = "Unverified";
  if (hasErrors && passed === 0) status = "Processing Failed";
  else if (failed > 0) status = "Needs Review";
  else if (unverified > 0 && passed === 0) status = "Unverified";
  else if (warnings > 0 || unverified > 0) status = "Partially Verified";
  else if (checks.length > 0) status = "Verified";

  return {
    product,
    verification_status: status,
    checks_passed: passed,
    checks_warning: warnings,
    checks_failed: failed,
    checks_unverified: unverified,
    total_checks: checks.length,
    checks,
    notes,
    retrieved_at: retrievedAt || new Date().toISOString(),
  };
}
