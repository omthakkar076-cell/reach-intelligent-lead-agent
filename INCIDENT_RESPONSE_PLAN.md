# Incident Response Plan — IdeaWonder AI / Reach Intelligence

## 1. Severity Levels
- **SEV-1 (Critical):** Confirmed API key leak, compromised Super Admin account, unauthorized cross-tenant data access, or active breach.
- **SEV-2 (High):** Repeated brute-force attacks, suspicious Admin login failures, exposed secret in Git commit, or failing auth guard.
- **SEV-3 (Medium):** Unusual API spike, elevated rate-limit hits, or newly disclosed High dependency advisory.

## 2. Immediate Containment (First 15 Minutes)
1. **Revoke compromised credentials** in provider dashboards (Crawl4AI, Firecrawl, Jina, Gemini/OpenAI/Anthropic, SMTP, Meta, Google, Neon).
2. **Rotate server secrets** in Vercel Environment Variables (`ADMIN_SESSION_SECRET`, `AUTH_SESSION_SECRET`, `RESEARCH_ENCRYPTION_KEY`) — rotating `ADMIN_SESSION_SECRET` / `AUTH_SESSION_SECRET` **immediately invalidates all active sessions**.
3. **Verify Neon DB access:** Inspect `audit_logs` and `security_logs` on the affected branch via Super Admin Portal or Neon Console.
4. **Pause/redeploy if needed:** In Vercel → Deployments, **Promote/Rollback** to the last known good deployment.

## 3. Emergency Admin Account Recovery
1. Verify database connectivity to the intended Neon branch.
2. Reset the Super Admin password securely using `scripts/bootstrap-super-admin.mjs` (interactive password input; never pass passwords on CLI history or commit them).
3. Review `audit_logs` for any unauthorized actions taken during the incident window.

## 4. Database Backup & Restore
- **Neon PostgreSQL:** Use Neon's built-in **Point-in-Time Restore / Branching** (`create_branch` from a clean timestamp) to inspect or recover data safely without destroying forensic evidence.
- **Never** commit database dumps or unencrypted backups to GitHub.

## 5. Post-Incident Checklist
- Document root cause, timeline, affected accounts, and evidence in an internal report.
- Confirm rotated keys work and old keys are permanently revoked.
- Add a regression check to `.github/workflows/security.yml`.
- Notify affected customers if personal data or BYOK credentials were exposed.
