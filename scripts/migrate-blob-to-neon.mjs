/**
 * Safe, non-destructive Blob-to-Neon PostgreSQL migration helper.
 * Runs in READ-ONLY DRY-RUN mode by default. Never deletes Vercel Blob records.
 *
 * Usage:
 *   BLOB_READ_WRITE_TOKEN=... node scripts/migrate-blob-to-neon.mjs --dry-run
 *   BLOB_READ_WRITE_TOKEN=... DATABASE_URL=... node scripts/migrate-blob-to-neon.mjs --apply
 */
import { list as blobList } from "@vercel/blob";

const applyMode = process.argv.includes("--apply");
const blobToken = String(process.env.BLOB_READ_WRITE_TOKEN || "").trim();

async function main() {
  if (!blobToken) {
    console.error("Missing BLOB_READ_WRITE_TOKEN. Export it locally (never commit secrets).");
    process.exit(1);
  }
  console.log(`[migrate-blob-to-neon] mode=${applyMode ? "APPLY" : "DRY-RUN (read-only)"}`);
  const listed = await blobList({ token: blobToken, prefix: "reach-data/", limit: 1000 });
  const blobs = listed.blobs || [];
  const workspaces = blobs.filter((b) => b.pathname.endsWith("/workspace.json"));
  const adminDocs = blobs.filter((b) => b.pathname.startsWith("reach-data/admin/"));
  const media = blobs.filter((b) => b.pathname.includes("/references/") || b.pathname.includes("/logos/"));

  console.log(`Found ${blobs.length} total blobs:`);
  console.log(`  - Workspace JSON files : ${workspaces.length}`);
  console.log(`  - Admin JSON files     : ${adminDocs.length}`);
  console.log(`  - Binary media (KEEP)  : ${media.length} (remains in Vercel Blob)`);

  if (!applyMode) {
    console.log("Dry run complete. No database writes or Blob deletions were performed.");
    return;
  }

  const dbUrl = String(process.env.DATABASE_URL || "").trim();
  if (!dbUrl) {
    console.error("Missing DATABASE_URL for --apply mode.");
    process.exit(1);
  }
  console.error(
    "Neon driver (@neondatabase/serverless) is intentionally not installed yet. " +
      "Install it in Phase 2 after creating your free Neon database and applying db/migrations/001_initial_multitenant.sql."
  );
  process.exit(1);
}

main().catch((err) => {
  console.error("Migration script failed:", err?.message || err);
  process.exit(1);
});
