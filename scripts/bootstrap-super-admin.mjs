/**
 * Safe Super Admin bootstrap script for Neon PostgreSQL (dev / staging / production).
 * Reads credentials strictly from environment variables — NEVER hardcodes or prints passwords.
 *
 * Usage:
 *   $env:DATABASE_URL="..."; $env:ADMIN_EMAIL="you@domain.com"; $env:ADMIN_PASSWORD="..."; $env:ADMIN_NAME="Your Name"
 *   node scripts/bootstrap-super-admin.mjs
 */
import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";

function hashScrypt(password) {
  const salt = crypto.randomBytes(16);
  const dk = crypto.scryptSync(String(password), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${dk.toString("hex")}`;
}

function slugify(name) {
  return (
    String(name || "reach-org")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "reach-org"
  );
}

async function main() {
  const dbUrl = String(process.env.DATABASE_URL || "").trim();
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");
  const name = String(process.env.ADMIN_NAME || "Super Admin").trim();
  const orgName = String(process.env.ADMIN_ORG_NAME || "Reach Intelligence HQ").trim();

  if (!dbUrl) throw new Error("Missing DATABASE_URL env var.");
  if (!email || !email.includes("@")) throw new Error("Missing valid ADMIN_EMAIL env var.");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters.");

  const sql = neon(dbUrl);
  const pwHash = hashScrypt(password);

  const [user] = await sql`
    INSERT INTO users (email, name, password_hash, email_verified, is_active, is_super_admin)
    VALUES (${email}, ${name}, ${pwHash}, TRUE, TRUE, TRUE)
    ON CONFLICT (email) DO UPDATE SET
      name = EXCLUDED.name,
      password_hash = EXCLUDED.password_hash,
      is_active = TRUE,
      is_super_admin = TRUE,
      updated_at = NOW()
    RETURNING id, email, name, is_super_admin
  `;

  const slug = slugify(orgName);
  const [org] = await sql`
    INSERT INTO organizations (name, slug, status, plan_tier)
    VALUES (${orgName}, ${slug}, 'active', 'enterprise')
    ON CONFLICT (slug) DO UPDATE SET updated_at = NOW()
    RETURNING id, name, slug
  `;

  await sql`
    INSERT INTO organization_memberships (organization_id, user_id, role_code, status)
    VALUES (${org.id}, ${user.id}, 'owner', 'active')
    ON CONFLICT (organization_id, user_id) DO UPDATE SET role_code = 'owner', status = 'active'
  `;

  const existingWs = await sql`
    SELECT id FROM workspaces WHERE organization_id = ${org.id} LIMIT 1
  `;
  if (!existingWs.length) {
    await sql`
      INSERT INTO workspaces (organization_id, name, brand_name, is_default)
      VALUES (${org.id}, 'Default Workspace', ${orgName}, TRUE)
    `;
  }

  console.log(`Bootstrapped Super Admin: ${user.email} (id=${user.id})`);
  console.log(`Organization: ${org.name} (${org.slug}, id=${org.id})`);
}

main().catch((err) => {
  console.error("Bootstrap failed:", err?.message || err);
  process.exit(1);
});
