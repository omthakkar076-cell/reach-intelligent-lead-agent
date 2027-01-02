import React, { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Cpu,
  FileText,
  Globe,
  Lock,
  LogOut,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { adminApi, type AdminUser } from "./api";
import { getRecaptchaToken, setRecaptchaBadgeVisible } from "./lib/recaptcha";

type Tab = "overview" | "organizations" | "users" | "gateway" | "usage" | "audit" | "security" | "health";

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
  const [userSearch, setUserSearch] = useState("");
  const [usage, setUsage] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [secLogs, setSecLogs] = useState<any[]>([]);
  const [secCenter, setSecCenter] = useState<any>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [hcBusy, setHcBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<any>(null);
  const [providers, setProviders] = useState<any[]>([]);
  const [gwLogs, setGwLogs] = useState<any[]>([]);
  const [gwSummary, setGwSummary] = useState<any[]>([]);
  const [gwEdits, setGwEdits] = useState<Record<string, { base_url?: string; api_key?: string; monthly_credit_limit?: number }>>({});
  const [gwNotice, setGwNotice] = useState<string | null>(null);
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
      if (target === "security") {
        const [logsRes, ctrRes] = await Promise.all([
          adminApi.securityLogs(),
          adminApi.securityCenter().catch(() => null),
        ]);
        setSecLogs(logsRes.logs);
        setSecCenter(ctrRes);
      }
      if (target === "health") setHealth(await adminApi.health());
      if (target === "gateway") {
        const [pRes, lRes] = await Promise.all([adminApi.researchProviders(), adminApi.researchLogs()]);
        setProviders(pRes.providers || []);
        setGwLogs(lRes.logs || []);
        setGwSummary(lRes.summary || []);
      }
    } catch (e: any) {
      setErr(e?.message || "Failed to load data.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setRecaptchaBadgeVisible(!admin && !checking);
  }, [admin, checking]);

  useEffect(() => {
    if (admin) loadTabData(tab);
  }, [admin, tab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginErr(null);
    try {
      const recaptcha_token = await getRecaptchaToken("admin_login");
      const res = await adminApi.login(email.trim(), password, recaptcha_token);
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
    { id: "gateway", label: "Research Gateway", icon: Globe },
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
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by brand, name, or email..."
                className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <span className="text-xs text-zinc-400">
                Showing {users.filter((u) => {
                  const q = userSearch.trim().toLowerCase();
                  if (!q) return true;
                  return String(u.name || "").toLowerCase().includes(q) ||
                    String(u.email || "").toLowerCase().includes(q) ||
                    String(u.organization_name || "").toLowerCase().includes(q);
                }).length} of {users.length} account(s)
              </span>
            </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Workspace / Org</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Credits Used</th>
                  <th className="p-3">API Calls</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {users.filter((u) => {
                  const q = userSearch.trim().toLowerCase();
                  if (!q) return true;
                  return String(u.name || "").toLowerCase().includes(q) ||
                    String(u.email || "").toLowerCase().includes(q) ||
                    String(u.organization_name || "").toLowerCase().includes(q);
                }).map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-medium text-white">{u.name}</td>
                    <td className="p-3 text-zinc-300">{u.email}</td>
                    <td className="p-3 text-zinc-400">{u.organization_name || "—"}</td>
                    <td className="p-3">{u.is_super_admin ? "Super Admin" : u.admin_role && u.admin_role !== "member" ? u.admin_role : "Customer"}</td>
                    <td className="p-3 font-mono text-emerald-300">
                      {Number(u.gateway_credits_used || 0)} cr
                      <span className="text-zinc-500"> / {Number(u.daily_research_limit || 30)} day</span>
                    </td>
                    <td className="p-3 font-mono text-zinc-300">
                      {Number(u.ai_calls_count || 0)}
                    </td>
                    <td className="p-3">{u.is_active ? "Active" : "Suspended"}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => adminApi.updateUser(u.id, !u.is_active).then(() => loadTabData("users"))}
                        className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:border-indigo-500"
                      >
                        {u.is_active ? "Suspend" : "Activate"}
                      </button>
                      {!u.is_super_admin && (
                        <button
                          onClick={async () => {
                            if (!window.confirm(`Permanently delete ${u.email}?\n\nThis removes the account immediately. They will be allowed to create a new account again with this email.`)) return;
                            try {
                              await adminApi.deleteUser(u.id);
                              await loadTabData("users");
                            } catch (err: any) {
                              window.alert(err?.message || "Failed to delete user.");
                            }
                          }}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!users.length && <tr><td colSpan={8} className="p-6 text-center text-zinc-500">No users yet.</td></tr>}
              </tbody>
            </table>
          </div>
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
                  <th className="p-3">Credits / Tokens</th>
                  <th className="p-3 text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {usage.map((r, i) => (
                  <tr key={i}>
                    <td className="p-3 font-medium text-white">{r.operation}</td>
                    <td className="p-3 text-zinc-300">{r.provider} · {r.model}</td>
                    <td className="p-3">{r.calls}</td>
                    <td className="p-3">{Number(r.credits_used || 0) > 0 ? `${r.credits_used} cr` : `${r.prompt_tokens} / ${r.completion_tokens}`}</td>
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
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
              <div>
                <div className="text-sm font-semibold text-white">Autonomous Security Control Center</div>
                <p className="text-[11px] text-indigo-200/80 mt-0.5">
                  Live header &amp; uptime probes, env/secret hygiene (booleans only), MFA posture, bug/repair queue &amp; audit events.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={hcBusy}
                  onClick={async () => {
                    setHcBusy(true); setSecMsg(null);
                    try {
                      await adminApi.runHealthCheck();
                      setSecMsg("Live health check completed.");
                      await loadTabData("security");
                    } catch (e: any) { setSecMsg(e?.message || "Health check failed."); }
                    finally { setHcBusy(false); }
                  }}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  {hcBusy ? "Checking..." : "Run Health Check"}
                </button>
                <button
                  disabled={scanBusy}
                  onClick={async () => {
                    setScanBusy(true); setSecMsg(null);
                    try {
                      const r = await adminApi.runSecurityScan();
                      const c = r.scan?.severity_counts_json || {};
                      setSecMsg(`Live scan complete — CRIT:${c.CRITICAL || 0} HIGH:${c.HIGH || 0} MED:${c.MEDIUM || 0} LOW:${c.LOW || 0}`);
                      await loadTabData("security");
                    } catch (e: any) { setSecMsg(e?.message || "Security scan failed."); }
                    finally { setScanBusy(false); }
                  }}
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {scanBusy ? "Scanning..." : "Run Live Security Scan"}
                </button>
              </div>
            </div>

            {secMsg && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-emerald-200">{secMsg}</div>
            )}

            {secCenter && (
              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="text-[11px] text-zinc-400">Admin MFA Coverage</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {secCenter.admin_mfa?.mfa_count || 0} / {secCenter.admin_mfa?.admin_count || 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="text-[11px] text-zinc-400">Latest Scan Findings</div>
                  <div className="mt-1 font-mono text-xs text-zinc-200">
                    {secCenter.scans?.[0]
                      ? `CRIT ${secCenter.scans[0].severity_counts_json?.CRITICAL || 0} · HIGH ${secCenter.scans[0].severity_counts_json?.HIGH || 0} · MED ${secCenter.scans[0].severity_counts_json?.MEDIUM || 0}`
                      : "No scan yet"}
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="text-[11px] text-zinc-400">Open Bugs / Repairs</div>
                  <div className="mt-1 font-mono text-lg font-bold text-white">
                    {(secCenter.bugs || []).filter((b: any) => b.status === "open" || b.status === "proposed").length}
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="text-[11px] text-zinc-400">CAPTCHA Bot Shield (7d)</div>
                  <div className="mt-1 font-mono text-sm font-bold text-emerald-300">
                    {secCenter.captcha_monitor?.configured ? "ACTIVE" : "UNCONFIGURED"}{" "}
                    <span className="text-xs text-zinc-400 font-normal">
                      · {secCenter.captcha_monitor?.blocked_7d || 0} blocked
                    </span>
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="text-[11px] text-zinc-400">Secrets Hygiene</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {Object.entries(secCenter.env_hygiene || {}).map(([k, v]) => (
                      <span key={k} className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${v ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>
                        {k}: {v ? "OK" : "MISSING"}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {secCenter?.scans?.[0]?.findings_json?.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2">
                <div className="font-semibold text-white">Latest Scan Findings</div>
                {secCenter.scans[0].findings_json.map((f: any, i: number) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                    <div>
                      <span className={`mr-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        f.severity === "CRITICAL" ? "bg-rose-500/20 text-rose-300" :
                        f.severity === "HIGH" ? "bg-amber-500/20 text-amber-300" :
                        "bg-zinc-800 text-zinc-300"
                      }`}>{f.severity}</span>
                      <span className="font-medium text-white">{f.title}</span>
                      <span className="ml-2 text-zinc-500">({f.component})</span>
                    </div>
                    <span className="text-[11px] text-zinc-400">{f.remediation}</span>
                  </div>
                ))}
              </div>
            )}

            {secCenter?.health_checks?.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
                <div className="border-b border-zinc-800 p-3 font-semibold text-white">Recent Live Health Checks</div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr><th className="p-2.5">Target</th><th className="p-2.5">Status</th><th className="p-2.5">Latency</th><th className="p-2.5">Detail</th><th className="p-2.5">Checked</th></tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {secCenter.health_checks.slice(0, 9).map((h: any) => (
                      <tr key={h.id}>
                        <td className="p-2.5 font-mono text-zinc-200">{h.target}</td>
                        <td className="p-2.5">{h.ok ? <span className="text-emerald-400">OK ({h.status_code || "200"})</span> : <span className="text-rose-400">FAIL</span>}</td>
                        <td className="p-2.5 font-mono">{h.latency_ms} ms</td>
                        <td className="p-2.5 text-zinc-400">{h.detail}</td>
                        <td className="p-2.5 text-zinc-500">{new Date(h.checked_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {secCenter?.bugs?.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
                <div className="border-b border-zinc-800 p-3 font-semibold text-white">Bug Detection &amp; Repair Queue</div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr><th className="p-2.5">Severity</th><th className="p-2.5">Issue</th><th className="p-2.5">Component</th><th className="p-2.5">Status</th><th className="p-2.5 text-right">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {secCenter.bugs.map((b: any) => (
                      <tr key={b.id}>
                        <td className="p-2.5 font-mono">{b.severity}</td>
                        <td className="p-2.5 text-white">{b.title}<div className="text-[10px] text-zinc-400">{b.proposed_fix}</div></td>
                        <td className="p-2.5 text-zinc-400">{b.component}</td>
                        <td className="p-2.5 uppercase text-[10px]">{b.status}</td>
                        <td className="p-2.5 text-right space-x-1.5">
                          <button onClick={() => adminApi.updateBugStatus(b.id, "approved").then(() => loadTabData("security"))} className="rounded border border-emerald-500/40 px-2 py-0.5 text-[10px] text-emerald-300">Approve</button>
                          <button onClick={() => adminApi.updateBugStatus(b.id, "fixed").then(() => loadTabData("security"))} className="rounded border border-indigo-500/40 px-2 py-0.5 text-[10px] text-indigo-300">Mark Fixed</button>
                          <button onClick={() => adminApi.updateBugStatus(b.id, "dismissed").then(() => loadTabData("security"))} className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-400">Dismiss</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
              <div className="border-b border-zinc-800 p-3 font-semibold text-white">Security Event Logs</div>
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
          </div>
        )}

        {tab === "gateway" && (
          <div className="space-y-5 text-xs">
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-indigo-200">
              <div className="font-semibold text-sm text-white">
                Strict Sequential Monthly-Credit Waterfall (7-Day Free Trial Master Keys)
              </div>
              <p className="mt-1 text-xs text-indigo-200/85">
                Runs <strong>#1 Crawl4AI</strong> exclusively until its monthly credits exhaust or it fails → then <strong>#2 Jina Reader</strong> → then <strong>#3 Firecrawl</strong>. Never calls all 3 together. After a customer&apos;s 7-day trial ends, their account stops using these keys and switches to BYOK (their own API keys).
              </p>
            </div>

            {gwNotice && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-emerald-300">
                {gwNotice}
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
              {providers.map((p) => {
                const edit = gwEdits[p.provider] || {};
                const pct = p.monthly_credit_limit > 0 ? Math.min(100, Math.round((p.monthly_credits_used / p.monthly_credit_limit) * 100)) : 0;
                return (
                  <div key={p.provider} className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase text-indigo-300">
                          Priority #{p.priority_order}
                        </div>
                        <div className="text-sm font-semibold text-white">{p.label}</div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          p.health_status === "healthy"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : p.health_status === "quota_exhausted" || p.health_status === "rate_limited"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {p.health_status}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>Monthly Credits ({p.usage_month})</span>
                        <span>{p.monthly_credits_used} / {p.monthly_credit_limit}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                        <div className={`h-full rounded-full ${pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-400" : "bg-indigo-500"}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <label className="text-[10.5px] text-zinc-400">Server / Base URL</label>
                        <input
                          value={edit.base_url ?? p.base_url ?? ""}
                          onChange={(e) => setGwEdits((prev) => ({ ...prev, [p.provider]: { ...edit, base_url: e.target.value } }))}
                          placeholder={p.provider === "crawl4ai" ? "https://your-crawl4ai-host" : "https://..."}
                          className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] text-zinc-400">
                          Master API Key {p.api_key_configured ? `(${p.api_key_masked})` : "(Not Set)"}
                        </label>
                        <input
                          type="password"
                          value={edit.api_key ?? ""}
                          onChange={(e) => setGwEdits((prev) => ({ ...prev, [p.provider]: { ...edit, api_key: e.target.value } }))}
                          placeholder="Enter new key to save encrypted"
                          className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="text-[10.5px] text-zinc-400">Free Monthly Credit Limit</label>
                        <input
                          type="number"
                          min={0}
                          value={edit.monthly_credit_limit ?? p.monthly_credit_limit}
                          onChange={(e) => setGwEdits((prev) => ({ ...prev, [p.provider]: { ...edit, monthly_credit_limit: Number(e.target.value) } }))}
                          className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    {p.last_error && (
                      <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] text-rose-300">
                        Last error: {p.last_error}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          setGwNotice(null);
                          await adminApi.saveResearchProvider({
                            provider: p.provider,
                            base_url: edit.base_url ?? p.base_url,
                            api_key: edit.api_key || undefined,
                            monthly_credit_limit: edit.monthly_credit_limit ?? p.monthly_credit_limit,
                          });
                          setGwEdits((prev) => ({ ...prev, [p.provider]: { ...edit, api_key: "" } }));
                          setGwNotice(`Saved ${p.label} configuration (API key encrypted at rest).`);
                          loadTabData("gateway");
                        }}
                        className="flex-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setGwNotice(`Testing ${p.label}...`);
                          const res = await adminApi.testResearchProvider(p.provider);
                          setGwNotice(res.ok ? `${p.label} healthy (${res.latency_ms}ms)` : `${p.label} check failed: ${res.error || res.status}`);
                          loadTabData("gateway");
                        }}
                        className="rounded-lg border border-zinc-700 px-3 py-1.5 hover:border-indigo-500"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminApi.saveResearchProvider({ provider: p.provider, reset_monthly_usage: true });
                          setGwNotice(`Reset monthly credit counter for ${p.label}.`);
                          loadTabData("gateway");
                        }}
                        className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-zinc-400 hover:text-white"
                      >
                        Reset Count
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {gwSummary.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="p-3">Provider</th>
                      <th className="p-3">Calls</th>
                      <th className="p-3">Success</th>
                      <th className="p-3">Cache Hits</th>
                      <th className="p-3">Failures</th>
                      <th className="p-3">Avg Latency</th>
                      <th className="p-3 text-right">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {gwSummary.map((s) => (
                      <tr key={s.provider}>
                        <td className="p-3 font-semibold uppercase text-white">{s.provider}</td>
                        <td className="p-3">{s.total_calls}</td>
                        <td className="p-3 text-emerald-400">{s.successes}</td>
                        <td className="p-3 text-cyan-400">{s.cache_hits}</td>
                        <td className="p-3 text-rose-400">{s.failures}</td>
                        <td className="p-3">{s.avg_latency_ms}ms</td>
                        <td className="p-3 text-right">${Number(s.estimated_cost_usd).toFixed(5)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
              <div className="border-b border-zinc-800 px-3 py-2.5 font-semibold text-white">Recent Gateway Routing Logs</div>
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-zinc-800 text-zinc-400">
                  <tr>
                    <th className="p-2.5">Time</th>
                    <th className="p-2.5">Provider</th>
                    <th className="p-2.5">Key Source</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Latency</th>
                    <th className="p-2.5">URL / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {gwLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-2.5 text-zinc-400">{new Date(l.created_at).toLocaleString()}</td>
                      <td className="p-2.5 font-mono uppercase text-indigo-300">{l.provider}</td>
                      <td className="p-2.5">{l.key_source}</td>
                      <td className={`p-2.5 font-semibold ${l.status === "ok" || l.status === "cache_hit" ? "text-emerald-400" : "text-rose-400"}`}>{l.status}</td>
                      <td className="p-2.5">{l.latency_ms}ms</td>
                      <td className="p-2.5 max-w-xs truncate text-zinc-400">{l.error_message || l.target_url}</td>
                    </tr>
                  ))}
                  {!gwLogs.length && <tr><td colSpan={6} className="p-6 text-center text-zinc-500">No Research Gateway requests logged yet.</td></tr>}
                </tbody>
              </table>
            </div>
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
