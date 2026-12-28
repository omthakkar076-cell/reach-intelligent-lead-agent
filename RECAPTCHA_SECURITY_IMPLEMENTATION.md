# reCAPTCHA v3 Security Implementation

## Server-Side Verifier (`api/_recaptcha.mjs` & `admin/api/_recaptcha.mjs`)
- Calls `POST https://www.google.com/recaptcha/api/siteverify` with `secret`, `response`, and optional `remoteip` (`8s` timeout).
- Validates:
  1. `success === true`
  2. Numeric `score` in `[0.0, 1.0]`
  3. Exact `action` match (`login`, `send_otp`, `verify_otp`, `admin_login`)
  4. Explicit hostname allowlist (`app.ideawonderai.com` for User Portal, `admin.ideawonderai.com` for Admin Portal; preview aliases & localhost allowed explicitly; never trusts arbitrary `Host` headers)
  5. **Replay protection:** SHA-256 token hash cache rejects duplicate tokens for 5 minutes (never stores/logs raw tokens)
  6. **Fail-closed in production:** Rejects missing secrets, missing tokens, Google API timeouts, low scores, wrong actions, and wrong hostnames.
- **Configurable Risk Thresholds:**
  - `RECAPTCHA_SCORE_ALLOW` (`0.7`) — normal processing
  - `RECAPTCHA_SCORE_MONITOR` (`0.5`) — allow with monitoring
  - `RECAPTCHA_SCORE_CHALLENGE` (`0.3`) — minimum User Portal threshold
  - `RECAPTCHA_SCORE_MIN_ADMIN` (`0.5`) — stricter Admin Portal threshold

## Frontend Loader (`frontend/src/lib/recaptcha.ts` & `admin/src/lib/recaptcha.ts`)
- Loads `https://www.google.com/recaptcha/api.js?render=<SITE_KEY>` once lazily.
- Generates a **fresh token immediately before each submit** via `grecaptcha.ready()` + `grecaptcha.execute()`.
- Handles slow networks / script blockers with friendly errors and a `10s` timeout.
