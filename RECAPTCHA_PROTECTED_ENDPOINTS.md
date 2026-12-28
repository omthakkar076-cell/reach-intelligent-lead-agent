# reCAPTCHA v3 Protected Endpoints

| Portal | Endpoint | Expected Action | Policy |
|---|---|---|---|
| User Portal | `POST /api/auth/login` | `login` | Min score `0.3` (`RECAPTCHA_SCORE_CHALLENGE`) |
| User Portal | `POST /api/auth/signup/request-otp` | `send_otp` | Min score `0.3` + rate limit + SMTP dedupe |
| User Portal | `POST /api/auth/signup/verify-otp` | `verify_otp` | Min score `0.3` + OTP expiry check |
| Admin Portal | `POST /api/admin/auth/login` | `admin_login` | Strict min score `0.5` (`RECAPTCHA_SCORE_MIN_ADMIN`) + DB rate limit + optional/enrolled TOTP MFA |
