# Manual Configuration Required — Northwest Business Email

## 1. Add These Environment Variables in Vercel
Add to **User Portal** (`reach-intelligent-lead-agent-two` → **Settings → Environment Variables**) for Production, Preview, and Development:

```dotenv
SMTP_HOST=mailserver.businessidentity.llc
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=om.thakkar@ideawonderai.com
SMTP_PASSWORD=<YOUR_NORTHWEST_MAILBOX_PASSWORD>
EMAIL_FROM=IdeaWonder AI <om.thakkar@ideawonderai.com>
```

> **Note:** Do **not** paste `SMTP_PASSWORD` in chat or commit it to Git. Redeploy after saving env vars.

## 2. External Auth Providers
- **None required** — no Supabase/Firebase/Clerk/Auth0 email templates are active. All signup OTP emails are sent directly by `api/_email.mjs`.

## 3. DNS (Do Not Modify Blindly)
- No MX, SPF, DKIM, or DMARC records were changed. Confirm in your Northwest Business Identity dashboard that SPF/DKIM/DMARC for `ideawonderai.com` show **Verified** before removing any old Gmail config.

## 4. Verification After Adding Vercel Env Vars
1. Open `https://app.ideawonderai.com` and register a **single test account**.
2. Confirm the OTP email arrives **From:** `IdeaWonder AI <om.thakkar@ideawonderai.com>` (check Inbox and Spam).
3. Enter the 6-digit OTP to confirm verification succeeds.
4. Only after confirming real inbox delivery, remove any old Gmail `SMTP_PASSWORD` / `RESEND_API_KEY` fallbacks if no longer needed.
