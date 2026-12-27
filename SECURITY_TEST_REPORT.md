# Security Test Report

**Date:** 2026-12-27  
**Environment:** Local repository + Neon `dev` branch (non-destructive tests only; no DoS or third-party probing).

| # | Test Name | Expected Result | Actual Result | Pass/Fail | Evidence | Remaining Risk |
|---|---|---|---|---|---|---|
| 1 | Static secret scan (`git ls-files`) | 0 hardcoded API keys / tokens / DB URLs | 0 hits | **PASS** | PowerShell regex scan across tracked `.js/.mjs/.ts/.tsx/.py/.json/.yml/.html/.md` | Previously pasted chat secrets must still be rotated |
| 2 | Git history secret scan (last 40 commits) | 0 committed secrets | 0 hits | **PASS** | `git log -p --all -n 40` pattern scan returned filenames only, 0 secret hits | Scan full repo history if repo ever goes public |
| 3 | XSS sink scan (`frontend/src`, `admin/src`) | 0 unsafe HTML/eval sinks | 0 hits | **PASS** | Scanned for `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function` | Re-run on every PR via code review |
| 4 | `VITE_` public env exposure scan | No secrets exposed in frontend build vars | Only `VITE_ENABLE_LEGACY_ADMIN` referenced | **PASS** | `SettingsPage.tsx:22` | Keep all secret keys server-side only |
| 5 | Wildcard CORS check | No `Access-Control-Allow-Origin: *` | 0 occurrences | **PASS** | Static scan across `api/*.mjs` and `admin/api/*.mjs` | Verify live responses post-deploy |
| 6 | SSRF blocking test (Research Gateway) | Block loopback, RFC1918, metadata, IPv6 ULA, credentials, `file://` | 8/8 blocked with `INVALID_URL` | **PASS** | Node test output: `{"vercel_json_valid":true,"ssrf_all_blocked":true,"total_tested":8}` | DNS rebinding not mitigated at URL-parse layer alone |
| 7 | Backend JS syntax checks (both portals) | All 9 modules parse cleanly | 9/9 exited `0` | **PASS** | `node --check` on `api/*.mjs` and `admin/api/*.mjs` | None |
| 8 | `vercel.json` / `admin/vercel.json` validity | Valid JSON with security headers | Both valid | **PASS** | `JSON.parse()` succeeded on both files | Verify live headers with `curl -I` after deploy |
| 9 | Research Gateway waterfall & masking | Strict `#1 → #2 → #3` order; masked keys | Passed | **PASS** | `{"ok":true,"s1":["crawl4ai","jina","firecrawl"],"s2":["jina","firecrawl"],"s3":["firecrawl"],"s4":[]}` | Click **Test** in Admin Portal for Jina |
| 10 | Trial → BYOK fail-closed check | Expired trial / missing DB never uses Admin env keys | Confirmed in code (`f3428c9`) | **PASS** | `resolveJinaApiKeyForOrg` returns `""` when DB unconfigured | Add automated integration test against test org |
| 11 | Dependency audit (`admin/`) | 0 high/critical vulnerabilities | `0 total` | **PASS** | `npm audit --omit=dev --json` | Ongoing via Dependabot |
| 12 | Dependency audit (`frontend/`) | 0 high/critical vulnerabilities | `4 high`, `0 critical` (transitive `zod` via `@vercel/blob@2.x`) | **FAIL (non-critical, known)** | `GHSA-mrhx-c7xc-m3w5`; fix is breaking `@vercel/blob@3.0.1` | Schedule tested major upgrade |
| 13 | Live HTTP headers check (`curl -I`) | CSP, HSTS, X-Robots-Tag present on live edge | Pending deploy | **PENDING** | Re-test after Vercel deploys `dev` / `main` | Verify CSP does not block OAuth or fonts |
