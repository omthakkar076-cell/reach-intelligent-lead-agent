# Email Integration Report — Northwest Business Email

**Date:** 2026-12-27 | **Branch:** `dev`

## Changes Implemented
1. **Created centralized email service ([`api/_email.mjs`](api/_email.mjs)):**
   - Reads `SMTP_HOST`, `SMTP_PORT` (default `465`), `SMTP_SECURE` (enforces `true` / SSL/TLS on port `465`), `SMTP_USER`, `SMTP_PASSWORD`, and `EMAIL_FROM` (`IdeaWonder AI <om.thakkar@ideawonderai.com>`).
   - **Northwest priority:** When `SMTP_HOST` includes `businessidentity.llc` and credentials are present, SMTP is selected **ahead** of any stale `RESEND_API_KEY`.
   - Adds `connectionTimeout: 12s`, `greetingTimeout: 10s`, `socketTimeout: 15s`, and a 30-second duplicate-send guard (`dedupeKey`).
   - Never logs passwords, OTP codes, or email contents.
2. **Updated [`api/index.mjs`](api/index.mjs):**
   - `getCloudAuthEnv()` now reads from `getEmailConfig()`.
   - `dispatchCloudEmailOtp()` now delegates to `sendTransactionalEmail()` with sender `IdeaWonder AI <om.thakkar@ideawonderai.com>`, updated subject/body branding to **IdeaWonder AI**, and `dedupeKey: otp:<email>:<code...>`.
3. **Updated [`.env.example`](.env.example):** Added Northwest SMTP SSL/TLS placeholders (no password values).
