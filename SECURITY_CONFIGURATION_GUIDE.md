# Security Configuration Guide & Vercel Deployment Checklist

## Free-First WAF & Network Protection Comparison

| Protection Layer | Free Option | Paid Option | DNS Change Required? |
|---|---|---|---|
| DDoS & TLS | **Vercel Automatic DDoS + HTTPS** | Vercel Enterprise | No |
| WAF / Rate Limiting | **Vercel Firewall (Hobby limits)** | Vercel Pro / Enterprise WAF | No |
| Bot & Edge WAF | **Cloudflare Free Plan** (optional) | Cloudflare Pro / Business | **Yes (nameservers — plan carefully)** |
| CI Security Scans | **GitHub Actions + Dependabot** (already added) | GitHub Advanced Security | No |
| Distributed Rate Limit | **Upstash Redis Free Tier** | Upstash Pay-as-you-go | No |

> **Recommendation:** Keep DNS on Vercel for now (zero downtime risk). Use the newly added CSP/HSTS headers, SSRF guards, GitHub Actions security workflow, and Dependabot. Add Upstash Redis Free Tier when ready for distributed rate limiting.

## Vercel Deployment Checklist

### Admin Portal (`reach-intelligence-admin`, branch: `dev`)
- [ ] Confirm `DATABASE_URL` points to the **intended** Neon branch (`dev` for testing).
- [ ] Confirm `ADMIN_SESSION_SECRET` is a fresh random 32-byte hex secret.
- [ ] Confirm `RESEARCH_ENCRYPTION_KEY` is set so encrypted provider keys survive secret rotation.
- [ ] After deploy, verify headers via `curl -I https://reach-intelligence-admin.vercel.app`:
  - `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, `Content-Security-Policy`.
- [ ] Confirm `/robots.txt` returns `Disallow: /`.
- [ ] Log in to Admin Portal → **Research Gateway** → click **Test** on Crawl4AI Cloud, Jina Reader, and Firecrawl.

### User Portal (`reach-intelligent-lead-agent-two`, branch: `main`)
- [ ] Rotate any secrets previously pasted in chat (`CRAWL4AI_API_KEY`, `FIRECRAWL_API_KEY`, `SMTP_PASSWORD`).
- [ ] Keep `DATABASE_URL` isolated (`production` branch for `main`; `dev` branch for previews).
- [ ] Ensure `AUTH_SESSION_SECRET` is distinct from `ADMIN_SESSION_SECRET`.
- [ ] Before merging `dev` → `main`:
  - Apply `db/migrations/002_research_gateway.sql` to Neon `production` (with approval).
  - Verify `npm run build` passes and live CSP does not block OAuth redirects or fonts.
- [ ] Schedule a tested upgrade of `@vercel/blob` from `2.x` to `3.0.1` to clear the 4 high `zod` advisories.

### GitHub Repository Security (Manual Toggle)
- [ ] **Settings → Code security:** Enable **Secret scanning** and **Push protection** (free for public repos; check plan for private).
- [ ] **Settings → Branches:** Require the `Security Checks` GitHub Action to pass before merging to `main`.
