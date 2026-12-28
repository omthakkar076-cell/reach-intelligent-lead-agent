/**
 * Safe, non-destructive Blob-to-Neon PostgreSQL user & org sync script.
 * Runs in READ-ONLY DRY-RUN mode by default. Never deletes Vercel Blob records.
 *
 * Usage:
 *   BLOB_READ_WRITE_TOKEN=... node scripts/migrate-blob-to-neon.mjs --dry-run
 *   BLOB_READ_WRITE_TOKEN=... DATABASE_URL=... node scripts/migrate-blob-to-neon.mjs --apply
 */
import crypto from "node:crypto";
import { list as blobList, get as blobGet } from "@vercel/blob";
import { neon } from "@neondatabase/serverless";

const applyMode = process.argv.includes("--apply");
const blobToken = String(process.env.BLOB_READ_WRITE_TOKEN || "").trim();
const dbUrl = String(process.env.DATABASE_URL || "").trim();
const OWNER_EMAIL = "omthakkar076@gmail.com";

function slugifyOrg(name, email) {
  const base = String(name || email.split("@")[0] || "workspace")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "org";
  return `${base}-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 6)}`;
}

async function readBlobJson(pathname) {
  const r = await blobGet(pathname, { access: "private", token: blobToken });
  if (!r || !r.stream) return null;
  const text = await new Response(r.stream).text();
  return JSON.parse(text);
}

async function main() {
  if (!blobToken) {
    console.error("Missing BLOB_READ_WRITE_TOKEN. Export it locally (never commit secrets).");
    process.exit(1);
  }
  console.log(`[migrate-blob-to-neon] mode=${applyMode ? "APPLY" : "DRY-RUN (read-only)"}`);
  const listedUsers = await blobList({ token: blobToken, prefix: "reach-auth/users/", limit: 500 });
  const userBlobs = listedUsers.blobs || [];
  console.log(`Found ${userBlobs.length} user profile blob(s) in reach-auth/users/`);

  if (!applyMode) {
    console.log("Dry run complete. Re-run with --apply and DATABASE_URL to sync into Neon PostgreSQL.");
    return;
  }
  if (!dbUrl) {
    console.error("Missing DATABASE_URL for --apply mode.");
    process.exit(1);
  }

  const sql = neon(dbUrl);
  let synced = 0;
  for (const item of userBlobs) {
    const u = await readBlobJson(item.pathname).catch(() => null);
    if (!u?.email) continue;
    const email = String(u.email).trim().toLowerCase();
    const name = String(u.name || email.split("@")[0] || "User").trim().slice(0, 120);
    const mobile = String(u.mobile || "").trim().slice(0, 30);
    const pwHash = String(u.password_hash || "migrated_from_blob").trim();
    const isSuperAdmin = email === OWNER_EMAIL;

    const uRows = await sql`
      INSERT INTO users (email, name, mobile, password_hash, email_verified, is_active, is_super_admin, updated_at)
      VALUES (${email}, ${name}, ${mobile}, ${pwHash}, ${Boolean(u.email_verified)}, ${u.is_active !== false}, ${isSuperAdmin}, NOW())
      ON CONFLICT (email) DO UPDATE SET
        name = EXCLUDED.name,
        mobile = CASE WHEN EXCLUDED.mobile <> '' THEN EXCLUDED.mobile ELSE users.mobile END,
        email_verified = users.email_verified OR EXCLUDED.email_verified,
        updated_at = NOW()
      RETURNING id
    `;
    const neonUserId = uRows?.[0]?.id;
    if (!neonUserId) continue;

    const mem = await sql`SELECT organization_id FROM organization_memberships WHERE user_id = ${neonUserId} LIMIT 1`;
    if (!mem?.length) {
      const orgName = String(u.company_name || `${name}'s Workspace`).trim().slice(0, 120);
      const slug = slugifyOrg(orgName, email);
      const oRows = await sql`
        INSERT INTO organizations (name, slug, status, plan_tier)
        VALUES (${orgName}, ${slug}, 'active', 'free')
        ON CONFLICT (slug) DO UPDATE SET updated_at = NOW()
        RETURNING id
      `;
      const orgId = oRows?.[0]?.id;
      if (orgId) {
        await sql`
          INSERT INTO organization_memberships (organization_id, user_id, role_code, status)
          VALUES (${orgId}, ${neonUserId}, 'owner', 'active')
          ON CONFLICT (organization_id, user_id) DO NOTHING
        `;
        await sql`
          INSERT INTO workspaces (organization_id, name, brand_name, is_default)
          VALUES (${orgId}, 'Default Workspace', ${orgName}, TRUE)
        `;
      }
    }
    synced += 1;
    console.log(`  Synced: ${email}`);
  }
  console.log(`Done. Synced ${synced} user(s) into Neon PostgreSQL.`);
}

main().catch((err) => {
  console.error("Migration script failed:", err?.message || err);
  process.exit(1);
});
