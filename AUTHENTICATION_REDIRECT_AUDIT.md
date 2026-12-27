# Authentication & Redirect Audit

| Flow | Provider / Mechanism | Production URL | Status |
|---|---|---|---|
| User Login / Logout / Session | Custom signed HttpOnly cookie (`reach_client_session`, `SameSite=Lax`) | `https://app.ideawonderai.com` | **Code Ready** |
| User Email OTP Signup & Verification | Nodemailer SMTP / Resend (6-digit numeric code, no magic link domain hardcoded) | `https://app.ideawonderai.com` | **Code Ready** |
| Meta Instagram Unified Login OAuth | Server-side OAuth (`api/index.mjs`) | `https://app.ideawonderai.com/api/auth/instagram/callback` | **Add to Meta Dashboard** |
| Meta Deauthorize Callback | Signed request POST | `https://app.ideawonderai.com/api/auth/instagram/deauthorize` | **Add to Meta Dashboard** |
| Meta Data Deletion Callback | Signed request POST | `https://app.ideawonderai.com/api/auth/instagram/data-deletion` | **Add to Meta Dashboard** |
| Google SEO OAuth (GSC + GA4) | Dynamic `${proto}://${url.host}` OAuth | `https://app.ideawonderai.com/api/seo-ai/google/oauth/callback` | **Add to Google Cloud Console** |
| Admin Login / Logout / Session | Isolated `reach_admin_session` (`HttpOnly; Secure; SameSite=Strict; 12h TTL; 30m idle timeout`) | `https://admin.ideawonderai.com` | **Live & Verified (HTTP 200 + all headers)** |
| Admin TOTP MFA | Zero-dep RFC 6238 (`mfa/setup`, `mfa/enable`) | `https://admin.ideawonderai.com` | **Implemented on `dev` (enroll when ready)** |
| Admin Public Signup | Disabled (zero public registration route) | N/A | **Protected** |
