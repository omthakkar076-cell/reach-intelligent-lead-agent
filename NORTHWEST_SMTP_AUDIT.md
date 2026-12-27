# Northwest Business Email SMTP Audit — IdeaWonder AI

**Audit Date:** 2026-12-27 | **Branch:** `dev`  
**New Sender Identity:** `IdeaWonder AI <om.thakkar@ideawonderai.com>`  
**Target Host:** `mailserver.businessidentity.llc:465` (SSL/TLS)

## Findings Before Change
- **Actual email sender:** Custom Node.js `nodemailer` inside `api/index.mjs` (plus optional Resend API and Webhook fallbacks). **No Supabase, Firebase, Clerk, or Auth0 auth emails are used.**
- **Admin Portal (`admin/`):** Does not currently send emails (`nodemailer` is not installed in `admin/package.json`); `/api/admin/health` only reports boolean env flags (`SMTP_HOST`, `RESEND_API_KEY`).
- **Bugs discovered in `api/index.mjs`:**
  1. `process.env.EMAIL_FROM` was **ignored** — only `AUTH_FROM_EMAIL`, `OUTREACH_FROM_EMAIL`, `smtpUser`, and `"Reach Intelligence <onboarding@resend.dev>"` were checked.
  2. `process.env.SMTP_SECURE` was **ignored** — only `smtpPort === 465` was checked, and port defaulted to `587` (STARTTLS).
  3. **Priority bug:** If a stale `RESEND_API_KEY` remained in Vercel env vars, Resend took priority over Northwest SMTP.
  4. No `connectionTimeout` / `greetingTimeout` / `socketTimeout` or duplicate-send prevention on `nodemailer.createTransport()`.
- **Network reachability:** `mailserver.businessidentity.llc:465` confirmed reachable (`TCP_CONNECT_465: OK`).
- **Old Gmail config:** Not deleted; remains non-destructive fallback if env vars still use it until Northwest delivery is live-verified.
