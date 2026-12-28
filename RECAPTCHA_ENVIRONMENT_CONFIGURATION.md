# reCAPTCHA v3 Environment Configuration

## Existing Vercel Env Vars (Reused — No Duplicates Needed)
- `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` — read by Vite via `envPrefix: ["VITE_", "NEXT_PUBLIC_"]` (public site key only).
- `RECAPTCHA_SECRET_KEY` — **server-side only** (`api/_recaptcha.mjs` & `admin/api/_recaptcha.mjs`).

## Optional Server-Side Tuning Vars
```dotenv
RECAPTCHA_SCORE_ALLOW=0.7
RECAPTCHA_SCORE_MONITOR=0.5
RECAPTCHA_SCORE_CHALLENGE=0.3
RECAPTCHA_SCORE_MIN_ADMIN=0.5
RECAPTCHA_ALLOWED_HOSTNAMES=app.ideawonderai.com,admin.ideawonderai.com
```
> Verify that both `app.ideawonderai.com` and `admin.ideawonderai.com` are registered in your Google reCAPTCHA v3 Admin Console **Domains** list.
