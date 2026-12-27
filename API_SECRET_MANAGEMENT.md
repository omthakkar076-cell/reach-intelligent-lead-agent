# API & Secret Management Guide

## Core Rules
1. **Never** place secret API keys in `frontend/`, `admin/src/`, `VITE_*` variables, HTML, JSON API responses, or Git commits.
2. **Never** paste production API keys in chat, tickets, screenshots, or logs.
3. **Always** store master keys in **Vercel Environment Variables** (Production / Preview scoped separately) or encrypted in Neon `platform_provider_configs` via **Super Admin Portal → Research Gateway**.
4. **Always** store customer BYOK keys encrypted with AES-256-GCM in `integration_credentials` scoped to their `organization_id`.

## Key Inventory & Rotation Checklist (No Values)

| Secret / Env Var | Portal / Scope | Storage | Recommended Rotation | Action Required Now |
|---|---|---|---|---|
| `DATABASE_URL` / `DATABASE_URL_UNPOOLED` | Both (`dev` vs `prod` separate) | Vercel Env + gitignored `.env.local` | On staff change or leak | Verify `dev` and `prod` stay isolated |
| `ADMIN_SESSION_SECRET` | Admin Portal | Vercel Env | Every 90 days / on leak | Rotate if previously shared in chat |
| `AUTH_SESSION_SECRET` | User Portal | Vercel Env | Every 90 days / on leak | Keep distinct from `ADMIN_SESSION_SECRET` |
| `RESEARCH_ENCRYPTION_KEY` | Both | Vercel Env | Plan re-encryption before rotating | Set dedicated 32-byte hex key |
| `CRAWL4AI_API_KEY` | Admin master (trial) | Encrypted in Neon + Vercel Env | Every 90 days / on leak | **Rotate** (shared in chat) |
| `FIRECRAWL_API_KEY` | Admin master (trial) | Encrypted in Neon + Vercel Env | Every 90 days / on leak | **Rotate** (shared in chat) |
| `JINA_API_KEY` | Admin master (trial) | Encrypted in Neon + Vercel Env | Every 90 days | Confirm health check in Admin Portal |
| `SMTP_PASSWORD` | User Portal OTP | Vercel Env | Every 90 days / on leak | **Rotate** Google App Password (shared in chat) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Backend AI | Vercel Env | Every 90 days | Keep server-side only |

## Generating a Fresh Secret (Local PowerShell, Never Printed)
```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
($bytes | ForEach-Object { $_.ToString("x2") }) -join "" | Set-Clipboard
```
Paste straight from clipboard into Vercel Environment Variables.

## 7-Day Trial vs. BYOK Guarantee
- **Days 1–7 (`trial_active` or `managed_plan = true`):** Uses Admin master keys, rate-limited by `daily_research_limit`.
- **Day 8+ (expired trial):** Reads **only** the customer's encrypted keys in `integration_credentials`. Fails closed with `TRIAL_EXPIRED_BYOK_REQUIRED` (`402`) if unconfigured.
