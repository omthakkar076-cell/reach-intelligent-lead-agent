const API_BASE = (import.meta.env.VITE_ADMIN_API_BASE as string | undefined)?.replace(/\/+$/, "") || "";

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  last_login_at?: string | null;
}

export const adminApi = {
  session: () => req<{ authenticated: boolean; admin: AdminUser | null; database_configured: boolean }>("/api/admin/auth/session"),
  login: (email: string, password: string, recaptcha_token?: string) =>
    req<{ ok: boolean; admin: AdminUser }>("/api/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, recaptcha_token }),
    }),
  logout: () => req<{ ok: boolean }>("/api/admin/auth/logout", { method: "POST" }),
  overview: () =>
    req<{
      organizations: number;
      users: number;
      workspaces: number;
      contacts: number;
      processing_jobs: number;
      ai_calls: number;
      estimated_ai_cost_usd: number;
      security_alerts: number;
    }>("/api/admin/overview"),
  organizations: () => req<{ organizations: any[] }>("/api/admin/organizations"),
  updateOrg: (id: string, patch: { status?: string; plan_tier?: string }) =>
    req<{ organization: any }>(`/api/admin/organizations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  users: () => req<{ users: any[] }>("/api/admin/users"),
  updateUser: (id: string, is_active: boolean) =>
    req<{ user: any }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active }),
    }),
  deleteUser: (id: string) =>
    req<{ ok: boolean; deleted_id: string; deleted_email: string; message: string }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
  usage: () => req<{ usage: any[] }>("/api/admin/usage"),
  auditLogs: () => req<{ logs: any[] }>("/api/admin/audit-logs"),
  securityLogs: () => req<{ logs: any[] }>("/api/admin/security-logs"),
  securityCenter: () =>
    req<{
      scans: any[];
      bugs: any[];
      health_checks: any[];
      security_events_7d: Array<{ severity: string; c: number }>;
      admin_mfa: { admin_count: number; mfa_count: number };
      gateway_providers: any[];
      env_hygiene: Record<string, boolean>;
    }>("/api/admin/security/center"),
  runSecurityScan: () => req<{ ok: boolean; scan: any }>("/api/admin/security/scan", { method: "POST" }),
  runHealthCheck: () => req<{ ok: boolean; results: any[] }>("/api/admin/security/health-check", { method: "POST" }),
  updateBugStatus: (id: string, status: string) =>
    req<{ ok: boolean; bug: any }>(`/api/admin/security/bugs/${encodeURIComponent(id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
  health: () => req<{ ok: boolean; database: any; env_flags: Record<string, boolean>; checked_at: string }>("/api/admin/health"),
  researchProviders: () => req<{ providers: any[] }>("/api/admin/research-providers"),
  saveResearchProvider: (patch: {
    provider: "crawl4ai" | "jina" | "firecrawl";
    base_url?: string;
    api_key?: string;
    enabled?: boolean;
    priority_order?: number;
    monthly_credit_limit?: number;
    reset_monthly_usage?: boolean;
    clear_api_key?: boolean;
  }) =>
    req<{ ok: boolean; provider: string }>("/api/admin/research-providers", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),
  testResearchProvider: (provider: "crawl4ai" | "jina" | "firecrawl") =>
    req<{ provider: string; ok: boolean; status: string; latency_ms?: number; error?: string | null }>(
      "/api/admin/research-providers/test",
      { method: "POST", body: JSON.stringify({ provider }) }
    ),
  researchLogs: () => req<{ logs: any[]; summary: any[] }>("/api/admin/research-logs"),
  updateOrgTrial: (orgId: string, patch: { extend_days?: number; managed_plan?: boolean; daily_research_limit?: number }) =>
    req<{ organization: any }>(`/api/admin/organizations/${encodeURIComponent(orgId)}/trial`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
};
