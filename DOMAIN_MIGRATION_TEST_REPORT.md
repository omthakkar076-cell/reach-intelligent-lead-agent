# Domain Migration Test Report

**Date:** 2026-12-27

| # | Test | Target | Result | Evidence |
|---|---|---|---|---|
| 1 | Live HTTPS & Security Headers | `https://admin.ideawonderai.com` (`dev`) | **PASS (HTTP 200)** | Live headers confirmed: `HSTS (includeSubDomains; preload)`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `CSP (frame-ancestors 'none')`, `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, `Referrer-Policy: no-referrer` |
| 2 | Live HTTPS | `https://app.ideawonderai.com` (`main`) | **HTTP 200 (headers pending merge)** | `HSTS: max-age=63072000`; new CSP/X-Robots-Tag deploy when `dev` is promoted to `main` |
| 3 | CORS Origin Allowlist | `api/_auth.mjs` / `admin/api/_auth.mjs` | **PASS** | `app.ideawonderai.com` & `admin.ideawonderai.com` allowed; `evil.example.com` rejected |
| 4 | RBAC Hierarchy Unit Test | `hasAdminPermission()` | **PASS** | `member < read_only < support < admin < super_admin` |
| 5 | TOTP MFA Unit Test (RFC 6238) | `generateTotpSecretBase32` / `verifyTotpCode` | **PASS** | Valid 6-digit code accepted, wrong code rejected |
| 6 | Neon `dev` Migration `003` | `rate_limits` + `users` RBAC/MFA cols | **PASS** | `run_sql_transaction` executed 4 statements cleanly; `production` untouched |
| 7 | Backend Syntax Checks | All 5 modified `.mjs` files | **PASS** | `node --check` exited `0` |
| 8 | Remaining Manual Tests | Meta OAuth, Google OAuth, live OTP email | **PENDING** | Complete external dashboard URL updates from `INTEGRATION_CONFIGURATION_CHECKLIST.md` |
