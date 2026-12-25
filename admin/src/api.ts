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
  login: (email: string, password: string) =>
    req<{ ok: boolean; admin: AdminUser }>("/api/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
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
  usage: () => req<{ usage: any[] }>("/api/admin/usage"),
  auditLogs: () => req<{ logs: any[] }>("/api/admin/audit-logs"),
  securityLogs: () => req<{ logs: any[] }>("/api/admin/security-logs"),
  health: () => req<{ ok: boolean; database: any; env_flags: Record<string, boolean>; checked_at: string }>("/api/admin/health"),
};
