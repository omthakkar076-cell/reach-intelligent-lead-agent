/**
 * Neon PostgreSQL serverless database helper for Reach Intelligence.
 * Uses @neondatabase/serverless HTTP driver (zero persistent TCP pool overhead on Vercel Hobby).
 * Never logs DATABASE_URL or credentials.
 */
import { neon } from "@neondatabase/serverless";

let _cachedSql = null;
let _cachedUrl = "";

export function isDatabaseConfigured() {
  return Boolean(String(process.env.DATABASE_URL || "").trim());
}

export function getSql() {
  const url = String(process.env.DATABASE_URL || "").trim();
  if (!url) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!_cachedSql || _cachedUrl !== url) {
    _cachedSql = neon(url);
    _cachedUrl = url;
  }
  return _cachedSql;
}

export async function dbHealthCheck() {
  if (!isDatabaseConfigured()) {
    return { configured: false, ok: false, error: "DATABASE_URL not set" };
  }
  try {
    const sql = getSql();
    const rows = await sql`SELECT current_database() AS db, NOW() AS server_time`;
    return {
      configured: true,
      ok: true,
      database: rows?.[0]?.db || "neondb",
      server_time: rows?.[0]?.server_time || new Date().toISOString(),
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: err?.message || "Database query failed",
    };
  }
}
