# Security Audit Report — IdeaWonder AI / Reach Intelligence

**Audit Date:** 2026-12-27  
**Scope:** User Portal (`frontend/` + `api/`) and Super Admin Portal (`admin/` + `admin/api/`)  
**Branch Audited:** `dev`  
**Database Audited:** Neon PostgreSQL (`dev` branch only; `production` untouched)  
**Secrets Policy:** No actual secret values, tokens, passwords, or connection strings appear in this report.

---

## Executive Summary

Both portals share a strong baseline: zero hardcoded secrets detected in tracked files or the last 40 commits, zero XSS sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`) in `frontend/src` and `admin/src`, separate HttpOnly signed session cookies (`reach_client_session` vs `reach_admin_session` with `SameSite=Strict`), scrypt password hashing with timing-safe verification, parameterized SQL via `@neondatabase/serverless`, and zero vulnerabilities in `admin/` production dependencies.

This audit identified **5 High** and **4 Medium** findings. Safe, reversible fixes were implemented immediately and tested where noted. Items requiring manual approval, credential rotation, or external configuration are explicitly listed.

---

## Findings Matrix

| ID | Severity | Portal | Finding | Affected File(s) | Exploit Scenario | Fix | Status |
|---|---|---|---|---|---|---|---|
| SEC-01 | **High** | Both | Missing HTTP Security Headers (CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy, X-Robots-Tag) | `vercel.json`, `admin/vercel.json` | Clickjacking, MIME sniffing, protocol downgrade, framing of admin login, search indexing of `/api/*` | Added strict headers including `frame-ancestors 'none'`, HSTS preload, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-Robots-Tag` on Admin & `/api/*` | **Implemented and tested** (JSON validated; re-verify live headers after Vercel deploy) |
| SEC-02 | **High** | Both | Incomplete SSRF filtering in Research Gateway (`isSafeHttpUrl`) and IPv6/CGNAT gaps in `isSafePublicHttpUrl` | `api/_research-gateway.mjs`, `admin/api/_research-gateway.mjs`, `api/index.mjs` | Authenticated user submitting `http://169.254.169.254/latest/meta-data/`, RFC1918 IPs, IPv6 ULA/mapped loopback, or `user:pass@` URLs | Blocked RFC1918, link-local metadata, CGNAT, IPv6 ULA/link-local/`::ffff:`, and embedded URL credentials | **Implemented and tested** (8/8 SSRF URLs blocked) |
| SEC-03 | **High** | Both | Missing Search Engine Exclusion (`robots.txt` / meta `noindex`) | `frontend/public/robots.txt`, `admin/public/robots.txt`, `admin/index.html` | Crawlers indexing private routes or Admin Portal login screen | Added `robots.txt` for both portals (`Disallow: /` on Admin) and `<meta name="robots" content="noindex, nofollow, noarchive" />` on Admin | **Implemented and tested** (note: not an auth control; server auth remains enforced) |
| SEC-04 | **High** | Both | Missing automated CI security checks & Dependabot | `.github/workflows/security.yml`, `.github/dependabot.yml` | Hardcoded secret or critical dependency vulnerability merged undetected | Added GitHub Actions workflow (`node --check`, non-printing secret scan, `npm audit --audit-level=critical`) and weekly Dependabot config | **Implemented, not yet executed on GitHub Actions** |
| SEC-05 | **High** | User Portal | Transitive `zod <4.6.6` high-severity DoS advisory (`GHSA-mrhx-c7xc-m3w5`) via `@vercel/blob@2.x` | `frontend/package.json` | Oversized constrained collection input exhausting memory during validation | Upgrade to `@vercel/blob@3.0.1` (breaking major version) after compatibility testing | **Requires manual approval** |
| SEC-06 | **Medium** | User Portal | `resolveJinaApiKeyForOrg` previously fell back to `process.env.JINA_API_KEY` when DB was unconfigured | `api/index.mjs` | If `DATABASE_URL` were temporarily unset, owner's env key could be used without trial verification | Changed to fail closed (`return ""`) | **Implemented and tested** (`f3428c9` on `dev`) |
| SEC-07 | **Medium** | Both | Per-instance in-memory rate limiting (`Map`) | `api/_auth.mjs`, `admin/api/_auth.mjs` | Distributed brute-force attempts spanning multiple serverless cold starts reset rate-limit counters | Move rate limiting to Upstash Redis (free tier) or Neon-backed sliding window table | **Requires external configuration / approval** |
| SEC-08 | **Medium** | Admin Portal | Mandatory MFA (TOTP), granular RBAC (`admin`, `support`, `read_only`), and idle session timeout | `admin/api/admin.mjs`, `db/migrations/` | Single `is_super_admin` boolean offers all-or-nothing access without 2FA | Add TOTP MFA enrollment/verification, `admin_role` RBAC checks, and 30-min idle timeout | **Not implemented** (schema & UX change — requires approval) |
| SEC-09 | **Medium** | Both | Previously pasted secrets in chat history (Crawl4AI, Firecrawl, SMTP password, prior `ADMIN_SESSION_SECRET`) | External provider dashboards & Vercel env vars | Secrets visible in conversation logs remain valid until rotated | Rotate all affected keys/passwords in provider dashboards and update Vercel Environment Variables + Admin Portal | **Requires manual approval / action** |

---

## Verified Strengths (No Changes Needed)

- **Zero hardcoded secrets** found in `git ls-files` or the last 40 commits.
- **Zero XSS sinks** (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, `new Function`) in `frontend/src` and `admin/src`.
- **Zero `VITE_` secret leaks** (only `VITE_ENABLE_LEGACY_ADMIN` referenced in `frontend/src/components/SettingsPage.tsx:22`).
- **Zero wildcard CORS** (`Access-Control-Allow-Origin: *`) in `api/` or `admin/api/`.
- **Admin session isolation:** `reach_admin_session` (`HttpOnly; Secure; SameSite=Strict; 12h TTL`), scrypt (`N=16384`), timing-safe HMAC check, Neon DB `is_super_admin = TRUE` verification on every request, zero public signup.
- **Audit trail:** `audit_logs` and `security_logs` persisted in Neon PostgreSQL.
- **7-day trial → BYOK isolation:** Expired trials strictly read `integration_credentials` for the user's own `organization_id` and return `TRIAL_EXPIRED_BYOK_REQUIRED` (HTTP `402`) without falling back to Admin master keys.
- **Admin npm audit:** `0` vulnerabilities.
