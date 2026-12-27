# Security Implementation Report

**Date:** 2026-12-27  
**Branch:** `dev`  
**Production Changes:** None (Neon `production` and `main` untouched).

---

## Status Classification

### Implemented and Tested
- **HTTP Security Headers (both portals):** Added HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), and `X-Robots-Tag: noindex` on Admin & `/api/*` in `vercel.json` and `admin/vercel.json`. Both JSON files validated.
- **SSRF Protection Hardening:** Upgraded `isSafeHttpUrl` (`api/_research-gateway.mjs`, `admin/api/_research-gateway.mjs`) and `isSafePublicHttpUrl` (`api/index.mjs`) to block RFC1918 private IPs, `169.254.169.254` metadata IP, CGNAT (`100.64.0.0/10`), IPv6 ULA/link-local/mapped-IPv4 (`fc/fd/fe80:/::ffff:`), and embedded URL credentials (`user:pass@host`). Verified with 8/8 blocked test cases.
- **Fail-Closed Trial/BYOK Key Guard:** Updated `resolveJinaApiKeyForOrg()` in `api/index.mjs` to return `""` when DB is unconfigured instead of reading `process.env.JINA_API_KEY` (`f3428c9`).
- **Search Engine Exclusion:** Added `frontend/public/robots.txt`, `admin/public/robots.txt` (`Disallow: /`), and `<meta name="robots" content="noindex, nofollow, noarchive" />` in `admin/index.html`.
- **Syntax & Build Validation:** All 9 `.mjs` backend modules passed `node --check`.

### Implemented, Not Yet Fully Tested
- **CI Security Workflow (`.github/workflows/security.yml`):** Created for `main`, `staging`, `dev` — runs JS syntax checks, non-printing secret regex scan, and `npm audit --omit=dev --audit-level=critical`. Will run on first push to GitHub.
- **Dependabot (`.github/dependabot.yml`):** Weekly dependency updates for `/frontend`, `/admin`, and `github-actions`.
- **Live Response Header Verification:** Must be verified with `curl -I` against live Vercel URLs once `dev` deploys and after promoting `main`.

### Requires External Configuration
- **Secret Rotation:** Rotate Crawl4AI, Firecrawl, SMTP password, and previously shared `ADMIN_SESSION_SECRET` in their respective dashboards and update Vercel Environment Variables.
- **Distributed Rate Limiting:** Connect Upstash Redis (free tier) or add a Neon-backed rate-limit table so counters persist across serverless cold starts.
- **Vercel Firewall / Cloudflare WAF:** Enable Vercel's built-in free DDoS mitigation and rate-limit rules in Vercel Dashboard (no DNS changes required). Optional Cloudflare Free WAF requires DNS nameserver migration — do not change DNS without planning.
- **GitHub Branch Protection & Secret Scanning:** Enable Push Protection and Secret Scanning in GitHub Repository → Settings → Code security.

### Requires Manual Approval
- **Upgrade `@vercel/blob` from `2.x` to `3.0.1`** in `frontend/` to resolve the 4 high-severity transitive `zod` advisories (`GHSA-mrhx-c7xc-m3w5`). This is a breaking major version.
- **Promote `dev` → `main`** and apply `002_research_gateway.sql` to Neon `production`.

### Not Implemented (With Reason)
- **Admin TOTP MFA & Granular RBAC (`admin`, `support`, `read_only`):** Requires database migration + enrollment UI; deferred until approved so current Super Admin login flow is not disrupted.
- **Real-time Threat Response Dashboard (IP auto-block/session kill):** `security_logs` and `audit_logs` are already written in Neon, and brute-force rate limits run on login/OTP endpoints, but automated IP blocking requires distributed Redis/WAF state to avoid false-positive lockouts of legitimate users.
- **Server-side Antivirus Scanning for Uploads:** Requires an external scanning service (paid or dedicated container host). Current uploads use Vercel Blob outside executable directories.
