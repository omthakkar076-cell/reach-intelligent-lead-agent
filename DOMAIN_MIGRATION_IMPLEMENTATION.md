# Domain Migration Implementation Report

**Date:** 2026-12-27 | **Branch:** `dev`

## Code Changes Applied
1. **User Portal production base URL (`api/index.mjs`):** Switched `PRODUCTION_BASE_URL` to `process.env.APP_URL || "https://app.ideawonderai.com"`.
2. **CORS / CSRF trusted origins (`api/_auth.mjs`, `admin/api/_auth.mjs`):** Added `https://app.ideawonderai.com` and `https://admin.ideawonderai.com` as primary allowed origins. Retained Vercel preview aliases and `localhost:5173/5174` for non-prod workflows. Zero wildcard CORS.
3. **CSP (`vercel.json`):** Added `https://*.ideawonderai.com` to `connect-src`.
4. **Environment template (`.env.example`):** Added `APP_URL`, `ADMIN_APP_URL`, `ALLOWED_ORIGINS`, and updated `INSTAGRAM_REDIRECT_URI`.
5. **Approved Free-First Security Upgrades (applied on `dev` + Neon `dev` only):**
   - `db/migrations/003_security_rbac_mfa_ratelimit.sql` (`rate_limits` table + `users.admin_role`, `mfa_enabled`, `mfa_totp_secret_enc`).
   - Neon-backed distributed rate limiting (`checkRateLimitDistributed`) — 100% free, survives cold starts.
   - Zero-dependency RFC 6238 TOTP MFA (`POST /api/admin/auth/mfa/setup` & `POST /api/admin/auth/mfa/enable`, enforced on login once enabled).
   - Granular RBAC helper (`hasAdminPermission`: `member < read_only < support < admin < super_admin`).
   - 30-minute Admin idle session timeout (`ADMIN_IDLE_TIMEOUT_S`).
