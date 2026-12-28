# Email Configuration Audit

- **Transactional OTP Provider:** Custom SMTP (Nodemailer) / Resend API fallback configured via server-only environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `OTP_FROM_EMAIL`, `RESEND_API_KEY`).
- **OTP Format:** 6-digit numeric code verified server-side — no broken Vercel magic-link URLs are embedded inside OTP emails.
- **DNS / Deliverability:** No MX, SPF, DKIM, or DMARC records were modified.
- **Action Required (Manual):**
  1. Rotate `SMTP_PASSWORD` (Google App Password) if previously shared in chat.
  2. When ready to send from `@ideawonderai.com` (instead of Gmail/Resend sandbox), add and verify `ideawonderai.com` in Resend/SMTP provider and add the SPF/DKIM/DMARC records they provide.
