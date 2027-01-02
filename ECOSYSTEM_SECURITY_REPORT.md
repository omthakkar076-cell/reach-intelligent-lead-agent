# Ecosystem Security Report — IdeaWonder AI

**Date:** 2027-01-02 | **Scope:** Company Website, User Portal, Admin Portal, APIs, Neon DB, CI/CD

## 1. Domain & Component Matrix (Live Verified)

| Component | URL / Host | HTTP | HSTS | CSP | X-Frame-Options | nosniff | Status |
|---|---|---|---|---|---|---|---|
| **User Portal** | `https://app.ideawonderai.com` | `200` | ✅ | ✅ | `DENY` | `nosniff` | **Hardened & Live** |
| **Admin Portal** | `https://admin.ideawonderai.com` | `200` | ✅ | ✅ | `DENY` | `nosniff` | **Hardened & Live** (+ `X-Robots-Tag: noindex`) |
| **Main Website** *(separate repo)* | `https://ideawonderai.com` | `200` | ✅ | ❌ | Missing | Missing | **Add `headers` to that repo's `vercel.json`** |
| **WWW Subdomain** | `https://www.ideawonderai.com` | Failed | — | — | — | — | **Optional: add `www` redirect in Vercel Domains** |

## 2. Implemented Defense Layers in `reach-intelligence`
- **Authentication & Identity:**
  - Separate HttpOnly signed cookies (`reach_client_session` vs `reach_admin_session` with `SameSite=Strict`, 30m Admin idle timeout).
  - Salted `scrypt` password hashing & timing-safe verification.
  - Mandatory 2-step Email OTP on **Signup**, **Login**, **Google OAuth**, and **3-layer Forgot Password** (5 salted-scrypt security questions + Email OTP + reCAPTCHA v3).
  - Google reCAPTCHA v3 with replay protection, action match, hostname allowlist, and fail-closed prod policy.
  - Zero-dependency RFC 6238 TOTP MFA & granular RBAC (`member < read_only < support < admin < super_admin`).
- **API, Data & Secret Protection:**
  - Zero hardcoded secrets (`0` hits in `scripts/security-scan.mjs`).
  - AES-256-GCM encrypted at-rest storage for customer BYOK keys, platform master keys, and ad-account read-only credentials.
  - Strict 7-day trial → BYOK isolation (fails closed; never leaks owner keys).
  - Strict read-only Performance AI boundary (`HTTP 403 READ_ONLY_POLICY_VIOLATION` + `pm_policy_logs`).
  - Parameterized SQL via `@neondatabase/serverless` + Neon DB-backed distributed rate limiting (`rate_limits`).
  - Hardened SSRF filter (blocks RFC1918, `169.254.169.254`, CGNAT, IPv6 ULA/link-local/`::ffff:`, `user:pass@`).
- **Defense Guard Library ([`api/_security-guards.mjs`](api/_security-guards.mjs) & [`admin/api/_security-guards.mjs`](admin/api/_security-guards.mjs)):**
  - `safeRedirectUrl()` — blocks open redirects (`//evil.com`, `javascript:`, untrusted hosts).
  - `verifyWebhookSignature()` — timing-safe HMAC-SHA256 verifier (Razorpay-compatible).
  - `validateFileSignature()` — magic-byte validator (blocks SVG/HTML/EXE/ELF spoofing).
  - `detectThreatSignatures()` — non-blocking SQLi/XSS/path-traversal probe telemetry.
- **Autonomous Monitoring & CI/CD:**
  - Admin **Security Control Center** (`security_scans`, `detected_bugs`, `health_checks`) with one-click live scan, health check, and bug approval queue.
  - Daily GitHub Actions scanner (`.github/workflows/security-monitor.yml`) + Dependabot (`.github/dependabot.yml`).

## 3. Copy-Paste Headers for Separate Main Website Repo (`ideawonderai.com`)
Add this inside `vercel.json` of your **separate company website repository** (never blocks Googlebot / SEO / GEO / AEO):
```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
      ]
    }
  ]
}
```

## 4. Remaining Manual Actions
1. Apply the headers block above to the separate `ideawonderai.com` website repo (and optionally add `www.ideawonderai.com` redirect in Vercel).
2. Approve upgrading `@vercel/blob@2.x → 3.0.1` in `frontend/` (breaking major version) to clear the 4 transitive `zod` high advisories (`admin/` has `0`).
3. Set a dedicated `RESEARCH_ENCRYPTION_KEY` in Vercel and enroll TOTP MFA on Admin account(s).
4. Rotate any keys previously pasted in chat (`CRAWL4AI_API_KEY`, `FIRECRAWL_API_KEY`, `SMTP_PASSWORD`).
