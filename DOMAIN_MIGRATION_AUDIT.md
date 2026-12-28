# Domain Migration Audit — IdeaWonder AI

**User Portal Primary Domain:** `https://app.ideawonderai.com`  
**Admin Portal Primary Domain:** `https://admin.ideawonderai.com`  
**Audit Date:** 2026-12-27 | **Branch:** `dev`

## Complete Reference Scan Results

| File | Line | Old Reference | Classification | Action Taken |
|---|---|---|---|---|
| `api/index.mjs` | 125 | `PRODUCTION_BASE_URL = "https://reach-intelligent-lead-agent-two.vercel.app"` | **Must update** | Updated to `process.env.APP_URL \|\| "https://app.ideawonderai.com"` |
| `api/index.mjs` | 187–201 | Meta Instagram callback/deauthorize/data-deletion derived from `PRODUCTION_BASE_URL` | **Must update + External dashboard** | Automatically resolves to `https://app.ideawonderai.com/api/auth/instagram/*` |
| `api/index.mjs` | 3593, 3636 | Google SEO OAuth `redirectUri = ${proto}://${url.host}/api/seo-ai/google/oauth/callback` | **Dynamic + External dashboard** | Automatically resolves to `https://app.ideawonderai.com/...` on custom domain |
| `api/_auth.mjs` | 23 | `getAllowedOrigins()` only listed `reach-intelligent-lead-agent-two.vercel.app` | **Must update** | Added `https://app.ideawonderai.com` & `https://admin.ideawonderai.com` (kept `.vercel.app` for preview safety + `localhost` for dev) |
| `admin/api/_auth.mjs` | 23 | Same as above | **Must update** | Synced identically from `api/_auth.mjs` |
| `vercel.json` | 47 | CSP `connect-src` listed `https://*.vercel.app` only | **Must update** | Added `https://*.ideawonderai.com` alongside `https://*.vercel.app` |
| `.env.example` | 24 | `INSTAGRAM_REDIRECT_URI=https://reach-intelligent-lead-agent-two.vercel.app/...` | **Must update** | Updated to `https://app.ideawonderai.com/...` and added `APP_URL`, `ADMIN_APP_URL`, `ALLOWED_ORIGINS` |
| `api/_auth.mjs` / `admin/api/_auth.mjs` | 24–27 | `http://localhost:5173`, `http://127.0.0.1:5173`, `5174` | **Preserve for development** | Kept unchanged |
