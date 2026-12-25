/**
 * Server-side multi-tenant resolution helper for Reach Intelligence.
 * Always derives organization_id & workspace_id strictly from database memberships —
 * NEVER trusts client-supplied organization IDs.
 */
import { getSql, isDatabaseConfigured } from "./_db.mjs";

export async function resolveTenantContext(userId) {
  if (!userId || !isDatabaseConfigured()) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT m.organization_id, m.role_code, o.name AS org_name, o.status AS org_status, o.plan_tier,
           w.id AS workspace_id, w.name AS workspace_name, w.brand_name
    FROM organization_memberships m
    JOIN organizations o ON o.id = m.organization_id
    LEFT JOIN workspaces w ON w.organization_id = o.id AND w.is_default = TRUE
    WHERE m.user_id = ${userId} AND m.status = 'active' AND o.status = 'active'
    ORDER BY m.created_at ASC
    LIMIT 1
  `;
  return rows?.[0] || null;
}

export async function recordAiUsageDb({
  organizationId = null,
  userId = null,
  operation,
  provider,
  model,
  promptTokens = 0,
  completionTokens = 0,
  estimatedCostUsd = 0,
  latencyMs = 0,
  status = "ok",
}) {
  if (!isDatabaseConfigured()) return;
  try {
    const sql = getSql();
    await sql`
      INSERT INTO usage_records
      (organization_id, user_id, operation, provider, model, prompt_tokens, completion_tokens, estimated_cost_usd, latency_ms, status)
      VALUES (${organizationId}, ${userId}, ${String(operation || "ai")}, ${String(provider || "unknown")}, ${String(model || "unknown")}, ${promptTokens}, ${completionTokens}, ${estimatedCostUsd}, ${latencyMs}, ${status})
    `;
  } catch {}
}
