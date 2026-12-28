# reCAPTCHA v3 Test Report

**Date:** 2026-12-28

| Test | Result | Evidence |
|---|---|---|
| Hostname allowlist separation (`app` vs `admin` vs `evil`) | **PASS** | `hostsOk: true` |
| Production fail-closed when `RECAPTCHA_SECRET_KEY` missing | **PASS** | `failClosedNoSecret: true` |
| Missing token rejected | **PASS** | `missingRejected: true` |
| High score (`0.9`) allowed with `risk: low` | **PASS** | `highScoreAllowed: true` |
| Replayed/duplicate token rejected | **PASS** | `replayRejected: true` |
| Action mismatch rejected | **PASS** | `badActionRejected: true` |
| Hostname mismatch rejected | **PASS** | `badHostRejected: true` |
| Low score (`0.2`) rejected on User Portal | **PASS** | `lowScoreRejected: true` |
| Borderline score (`0.4`) rejected on Admin Portal (`strict: true`) | **PASS** | `adminStrictRejected: true` |
| Backend syntax checks (`node --check`) | **PASS** | 5/5 modules exited `0` |
| Live Google `siteverify` traffic test | **PENDING** | Test on `https://admin.ideawonderai.com` & `https://app.ideawonderai.com` after deploy |
