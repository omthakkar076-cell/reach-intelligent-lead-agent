import React, { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Cpu,
  FileText,
  Lock,
  LogOut,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { adminApi, type AdminUser } from "./api";

type Tab = "overview" | "organizations" | "users" | "usage" | "audit" | "security" | "health";

export default function App() {
  const [checking, setChecking] = useState(true);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [usage, setUsage] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [secLogs, setSecLogs] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const checkSession = async () => {
    setChecking(true);
    try {
      const s = await adminApi.session();
      setAdmin(s.authenticated ? s.admin : null);
      setDbConfigured(s.database_configured);
    } catch {
      setAdmin(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  const loadTabData = async (target: Tab = tab) => {
    if (!admin) return;
    setBusy(true);
    setErr(null);
    try {
      if (target === "overview") setOverview(await adminApi.overview());
      if (target === "organizations") setOrgs((await adminApi.organizations()).organizations);
      if (target === "users") setUsers((await adminApi.users()).users);
      if (target === "usage") setUsage((await adminApi.usage()).usage);
      if (target === "audit") setAuditLogs((await adminApi.auditLogs()).logs);
      if (target === "security") setSecLogs((await adminApi.securityLogs()).logs);
      if (target === "health") setHealth(await adminApi.health());
    } catch (e: any) {
      setErr(e?.message || "Failed to load data.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (admin) loadTabData(tab);
  }, [admin, tab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginErr(null);
    try {
      const res = await adminApi.login(email.trim(), password);
      setAdmin(res.admin);
      setPassword("");
    } catch (e: any) {
      setLoginErr(e?.message || "Login failed.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await adminApi.logout().catch(() => {});
    setAdmin(null);
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-400 text-sm">
        Verifying administrator session...
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-7 space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">Reach Intelligence</h1>
              <p className="text-xs text-zinc-400">Super Admin Portal · Restricted Access</p>
            </div>
          </div>

          {!dbConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              DATABASE_URL is not configured in this environment. Set your Neon Postgres branch connection string before signing in.
            </div>
          )}
          {loginErr && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {loginErr}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="text-xs text-zinc-400">Administrator Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@company.com"
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loginBusy}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loginBusy ? "Verifying..." : "Sign In to Super Admin"}
          </button>

          <p className="text-center text-[11px] text-zinc-500 flex items-center justify-center gap-1.5">
            <Lock className="h-3 w-3" /> No public registration. All actions are logged.
          </p>
        </form>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: any }> = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "organizations", label: "Organizations", icon: Building2 },
    { id: "users", label: "Users", icon: Users },
    { id: "usage", label: "Usage & AI Cost", icon: Cpu },
    { id: "audit", label: "Audit Logs", icon: FileText },
    { id: "security", label: "Security Logs", icon: ShieldAlert },
    { id: "health", label: "System Health", icon: Server },
  ];

  return (
    <div className="min-h-screen flex bg-zinc-950 text-zinc-100">
      <aside className="w-60 border-r border-zinc-800 bg-zinc-950 p-4 flex flex-col justify-between shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <ShieldCheck className="h-6 w-6 text-indigo-400" />
            <div>
              <div className="text-sm font-semibold text-white">Super Admin</div>
              <div className="text-[10px] text-zinc-500">Reach Intelligence SaaS</div>
            </div>
          </div>
          <nav className="space-y-1">
            {navItems.map((it) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.id}
                  onClick={() => setTab(it.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    tab === it.id
                      ? "bg-indigo-600/20 text-indigo-300 border border-indigo-500/30"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {it.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-zinc-800 pt-3 space-y-2 px-1">
          <div className="text-xs font-medium text-zinc-200 truncate">{admin.name}</div>
          <div className="text-[11px] text-zinc-500 truncate">{admin.email}</div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-800 py-1.5 text-xs text-zinc-400 hover:text-rose-400 hover:border-rose-500/40"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 overflow-y-auto space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold capitalize">{tab.replace("_", " ")}</h2>
          <button
            onClick={() => loadTabData(tab)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-indigo-500/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {err && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{err}</div>}

        {tab === "overview" && overview && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Organizations", overview.organizations],
              ["Users", overview.users],
              ["Workspaces", overview.workspaces],
              ["Contacts / Leads", overview.contacts],
              ["Processing Jobs", overview.processing_jobs],
              ["AI API Calls", overview.ai_calls],
              ["Est. AI Cost (USD)", `$${overview.estimated_ai_cost_usd}`],
              ["Security Alerts", overview.security_alerts],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
                <div className="text-xs text-zinc-400">{label}</div>
                <div className="mt-2 text-2xl font-bold text-white">{val}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "organizations" && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Organization</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Members</th>
                  <th className="p-3">Workspaces</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td className="p-3 font-medium text-white">{o.name}</td>
                    <td className="p-3 uppercase text-indigo-300">{o.plan_tier}</td>
                    <td className="p-3">{o.member_count}</td>
                    <td className="p-3">{o.workspace_count}</td>
                    <td className="p-3">{o.status}</td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() =>
                          adminApi.updateOrg(o.id, { status: o.status === "active" ? "suspended" : "active" }).then(() => loadTabData("organizations"))
                        }
                        className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:border-indigo-500"
                      >
                        {o.status === "active" ? "Suspend" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
                {!orgs.length && <tr><td colSpan={6} className="p-6 text-center text-zinc-500">No organizations yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "users" && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-medium text-white">{u.name}</td>
                    <td className="p-3 text-zinc-300">{u.email}</td>
                    <td className="p-3">{u.is_super_admin ? "Super Admin" : "Customer"}</td>
                    <td className="p-3">{u.is_active ? "Active" : "Suspended"}</td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => adminApi.updateUser(u.id, !u.is_active).then(() => loadTabData("users"))}
                        className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:border-indigo-500"
                      >
                        {u.is_active ? "Suspend" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
                {!users.length && <tr><td colSpan={5} className="p-6 text-center text-zinc-500">No users yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "usage" && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Operation</th>
                  <th className="p-3">Provider / Model</th>
                  <th className="p-3">Calls</th>
                  <th className="p-3">Tokens (in/out)</th>
                  <th className="p-3 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {usage.map((r, i) => (
                  <tr key={i}>
                    <td className="p-3 font-medium text-white">{r.operation}</td>
                    <td className="p-3 text-zinc-300">{r.provider} · {r.model}</td>
                    <td className="p-3">{r.calls}</td>
                    <td className="p-3">{r.prompt_tokens} / {r.completion_tokens}</td>
                    <td className="p-3 text-right">${Number(r.estimated_cost_usd).toFixed(6)}</td>
                  </tr>
                ))}
                {!usage.length && <tr><td colSpan={5} className="p-6 text-center text-zinc-500">No AI usage recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "audit" && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Resource</th>
                  <th className="p-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 text-zinc-400">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="p-3 font-mono text-indigo-300">{l.action}</td>
                    <td className="p-3">{l.actor_type}</td>
                    <td className="p-3">{l.resource_type} {l.resource_id}</td>
                    <td className="p-3 text-zinc-500">{l.ip_address}</td>
                  </tr>
                ))}
                {!auditLogs.length && <tr><td colSpan={5} className="p-6 text-center text-zinc-500">No audit events recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "security" && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Severity</th>
                  <th className="p-3">Event</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {secLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 text-zinc-400">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="p-3 uppercase font-semibold">{l.severity}</td>
                    <td className="p-3 font-mono text-amber-300">{l.event_type}</td>
                    <td className="p-3">{l.email_or_ip}</td>
                    <td className="p-3 text-zinc-400">{l.detail}</td>
                  </tr>
                ))}
                {!secLogs.length && <tr><td colSpan={5} className="p-6 text-center text-zinc-500">No security events recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {tab === "health" && health && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-xs space-y-1">
              <div className="font-semibold text-white">PostgreSQL Database</div>
              <div className={health.database?.ok ? "text-emerald-400" : "text-rose-400"}>
                {health.database?.ok ? `Connected (${health.database.database})` : `Error: ${health.database?.error}`}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-xs space-y-2">
              <div className="font-semibold text-white">Server Environment Flags (Presence Only — Never Secret Values)</div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(health.env_flags || {}).map(([k, present]) => (
                  <div key={k} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2">
                    <span className="font-mono text-[11px]">{k}</span>
                    <span className={present ? "text-emerald-400 font-semibold" : "text-zinc-500"}>
                      {present ? "SET" : "MISSING"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
