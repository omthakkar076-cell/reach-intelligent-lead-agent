# Google reCAPTCHA v3 Implementation Audit — IdeaWonder AI

**Date:** 2026-12-28 | **Branch:** `dev`  
**User Portal:** `https://app.ideawonderai.com` (Vite + React 18 + Vercel Serverless)  
**Admin Portal:** `https://admin.ideawonderai.com` (Vite + React 18 + Vercel Serverless)

## Key Architectural Finding
- Both portals are **Vite + React 18** (not Next.js). Vite only exposes `VITE_*` variables by default.
- Because the user already configured **`NEXT_PUBLIC_RECAPTCHA_SITE_KEY`** in Vercel, both `frontend/vite.config.ts` and `admin/vite.config.ts` now include `envPrefix: ["VITE_", "NEXT_PUBLIC_"]` so the existing Vercel site key works directly with zero duplicate variables.
- **`RECAPTCHA_SECRET_KEY`** stays strictly server-side (`process.env.RECAPTCHA_SECRET_KEY` only).

## Abuse Vectors Identified & Protected
- User Portal: `/api/auth/login` (`login`), `/api/auth/signup/request-otp` (`send_otp`), `/api/auth/signup/verify-otp` (`verify_otp`).
- Admin Portal: `/api/admin/auth/login` (`admin_login`, stricter threshold `>= 0.5`).
- CSP in both `vercel.json` and `admin/vercel.json` updated to permit `https://www.google.com` and `https://www.gstatic.com` while keeping `frame-ancestors 'none'` and `object-src 'none'`.
- **Northwest SMTP (`api/_email.mjs`)** untouched (`mailserver.businessidentity.llc:465`, SSL/TLS, `IdeaWonder AI <om.thakkar@ideawonderai.com>`).
