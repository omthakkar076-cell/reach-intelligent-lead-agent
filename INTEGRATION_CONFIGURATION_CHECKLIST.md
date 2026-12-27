# External Integration Configuration Checklist

Copy these **exact HTTPS URLs** into each external dashboard manually:

### 1. Meta Developer Dashboard (Instagram Unified Login)
- **Valid OAuth Redirect URI:** `https://app.ideawonderai.com/api/auth/instagram/callback`
- **Deauthorize Callback URL:** `https://app.ideawonderai.com/api/auth/instagram/deauthorize`
- **Data Deletion Request URL:** `https://app.ideawonderai.com/api/auth/instagram/data-deletion`

### 2. Google Cloud Console (GSC + GA4 OAuth)
- **Authorized JavaScript Origin:** `https://app.ideawonderai.com`
- **Authorized Redirect URI:** `https://app.ideawonderai.com/api/seo-ai/google/oauth/callback`

### 3. Vercel Environment Variables
- **User Portal (`reach-intelligent-lead-agent-two`):**
  - `APP_URL=https://app.ideawonderai.com`
  - `ALLOWED_ORIGINS=https://app.ideawonderai.com,https://admin.ideawonderai.com`
  - `INSTAGRAM_REDIRECT_URI=https://app.ideawonderai.com/api/auth/instagram/callback`
- **Admin Portal (`reach-intelligence-admin`):**
  - `ADMIN_APP_URL=https://admin.ideawonderai.com`
  - `ALLOWED_ORIGINS=https://app.ideawonderai.com,https://admin.ideawonderai.com`
  - *(Optional later)* `RESEARCH_ENCRYPTION_KEY=<fresh 32-byte hex>`

### 4. DNS & Old Vercel Aliases
- Keep existing Vercel `.vercel.app` domains assigned for preview/internal health checks — **do not delete them**.
- No nameserver/DNS changes performed.
