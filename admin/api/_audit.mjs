/**
 * Structured append-only audit & security event logger.
 * Writes to PostgreSQL (when configured) and emits structured JSON logs for Vercel Log Drains.
 */

export function logSecurityEvent({ eventType, severity = "info", emailOrIp = "", detail = "" }) {
  const entry = {
    stream: "reach_security",
    event_type: String(eventType || "security_event"),
    severity,
    email_or_ip: String(emailOrIp || "").slice(0, 180),
    detail: String(detail || "").slice(0, 500),
    created_at: new Date().toISOString(),
  };
  if (severity === "critical" || severity === "warning") {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
  return entry;
}

export function logAuditEvent({
  organizationId = null,
  actorUserId = null,
  actorType = "customer",
  action,
  resourceType = "",
  resourceId = "",
  metadata = {},
  ipAddress = "",
}) {
  const entry = {
    stream: "reach_audit",
    organization_id: organizationId,
    actor_user_id: actorUserId,
    actor_type: actorType,
    action: String(action || "unknown"),
    resource_type: String(resourceType || ""),
    resource_id: String(resourceId || ""),
    metadata,
    ip_address: String(ipAddress || "").slice(0, 64),
    created_at: new Date().toISOString(),
  };
  console.info(JSON.stringify(entry));
  return entry;
}
