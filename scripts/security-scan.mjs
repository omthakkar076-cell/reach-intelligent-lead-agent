/**
 * Autonomous non-printing security scanner (runs locally or in GitHub Actions cron).
 * Checks:
 *  1. Hardcoded secret patterns in tracked files (prints filenames only, NEVER values)
 *  2. Live security headers on app.ideawonderai.com & admin.ideawonderai.com
 */
import { execSync } from "node:child_process";
import fs from "node:fs";

const SECRET_RE = /(sk_live_[0-9a-zA-Z]{20,}|fc-[0-9a-f]{24,}|AIza[0-9A-Za-z_-]{30,}|ghp_[0-9A-Za-z]{30,}|jina_[0-9a-f]{24,}|postgresql:\/\/[^/\s]+:[^@\s]+@)/;

const files = execSync("git ls-files", { encoding: "utf8" })
  .split(/\r?\n/)
  .filter((f) => /\.(js|mjs|ts|tsx|json|yml|yaml|html|css)$/.test(f) && !f.endsWith("package-lock.json"));

const secretHits = [];
for (const f of files) {
  if (!fs.existsSync(f)) continue;
  const txt = fs.readFileSync(f, "utf8");
  if (SECRET_RE.test(txt)) secretHits.push(f);
}

const headerResults = [];
if (!process.argv.includes("--no-live")) {
  for (const url of ["https://app.ideawonderai.com", "https://admin.ideawonderai.com"]) {
    try {
      const r = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(10000) });
      headerResults.push({
        url,
        status: r.status,
        hsts: Boolean(r.headers.get("strict-transport-security")),
        csp: Boolean(r.headers.get("content-security-policy")),
        x_frame: r.headers.get("x-frame-options") === "DENY",
        nosniff: r.headers.get("x-content-type-options") === "nosniff",
      });
    } catch (e) {
      headerResults.push({ url, error: String(e?.message || "unreachable") });
    }
  }
}

console.log(JSON.stringify({ secret_hits_count: secretHits.length, secret_hit_files: secretHits, header_checks: headerResults }, null, 2));
if (secretHits.length > 0) process.exit(1);
