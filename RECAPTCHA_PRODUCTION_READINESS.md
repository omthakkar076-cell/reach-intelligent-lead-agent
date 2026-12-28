# reCAPTCHA v3 Production Readiness

## Ready Now (on `dev`)
- Complete frontend + backend reCAPTCHA v3 integration reusing existing `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY`.
- Strict CSP allowances added for `www.google.com` & `www.gstatic.com`.
- Replay protection, hostname validation, action matching, configurable score thresholds, and fail-closed production policy active.
- Northwest Business Email SMTP (`api/_email.mjs`) preserved completely untouched.

## Important Safety Note on Login Email Verification
- Signup email OTP is active via Northwest SMTP (`api/_email.mjs`).
- Requiring **mandatory email OTP on every login** (User & Admin) should be turned on **only after** `SMTP_PASSWORD` is added in Vercel and live inbox delivery is verified — enabling it before SMTP is live would risk locking out your accounts.

## Remaining Manual Steps
1. Confirm `app.ideawonderai.com` and `admin.ideawonderai.com` are both listed in **Google reCAPTCHA Admin Console → Settings → Domains**.
2. Confirm `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET_KEY` exist on **both** Vercel projects (`reach-intelligent-lead-agent-two` and `reach-intelligence-admin`).
3. Verify `admin.ideawonderai.com` login works live after `dev` deploys, then approve merging `dev` → `main` for `app.ideawonderai.com`.
