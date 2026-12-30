import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Brain,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Globe,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  Zap,
} from "lucide-react";
import { api } from "../api";

type Tab = "command" | "skills" | "platforms" | "snapshots" | "policy";

const CONFIDENCE_STYLE: Record<string, string> = {
  confirmed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  likely: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
  possible: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  insufficient_data: "border-zinc-700 bg-zinc-800/70 text-zinc-300",
};

function fmtVal(val: number | null | undefined, suffix = "", prefix = ""): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
  return `${prefix}${Number(val).toLocaleString()}${suffix}`;
}

export function PerformanceAiPage() {
  const [tab, setTab] = useState<Tab>("command");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [metricsData, setMetricsData] = useState<{ metrics: any; snapshots: any[] } | null>(null);

  // Add Brand form state
  const [showNewBrand, setShowNewBrand] = useState(false);
  const [bName, setBName] = useState("");
  const [bWeb, setBWeb] = useState("");
  const [bIndustry, setBIndustry] = useState("");
  const [bCurrency, setBCurrency] = useState("INR");
  const [bTimezone, setBTimezone] = useState("Asia/Kolkata");
  const [bBudget, setBBudget] = useState("");
  const [bGoal, setBGoal] = useState("lead_generation");
  const [bKpi, setBKpi] = useState("CPL");
  const [bSaving, setBSaving] = useState(false);

  // Specialist Skill Runner state
  const [runningSkillId, setRunningSkillId] = useState<string | null>(null);
  const [skillPrompt, setSkillPrompt] = useState("");
  const [activeAnalysis, setActiveAnalysis] = useState<any>(null);

  // CSV Import state
  const [impPlatform, setImpPlatform] = useState("google_ads");
  const [csvText, setCsvText] = useState(
    "metric_date,campaign_name,currency,impressions,clicks,spend,leads,conversions,attributed_revenue\n2026-12-28,Search Brand,INR,12500,480,8200,32,24,46000"
  );
  const [impBusy, setImpBusy] = useState(false);
  const [impMsg, setImpMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Read-only Policy tester
  const [policyTestResult, setPolicyTestResult] = useState<any>(null);
  const [policyBusy, setPolicyBusy] = useState(false);

  // Connect Paid Media Account (Read-Only) modal/drawer state
  const [connectingPlatform, setConnectingPlatform] = useState<any>(null);
  const [acctId, setAcctId] = useState("");
  const [acctLabel, setAcctLabel] = useState("");
  const [acctCreds, setAcctCreds] = useState<Record<string, string>>({});
  const [acctSaving, setAcctSaving] = useState(false);
  const [acctMsg, setAcctMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const ov = await api.getPerformanceAiOverview();
      setOverview(ov);
      if (ov.clients?.length && !selectedClientId) {
        setSelectedClientId(ov.clients[0].id);
      }
    } catch (e: any) {
      setError(e?.message || "Unable to load Performance AI overview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (!selectedClientId) {
      setMetricsData(null);
      return;
    }
    api.getPerformanceMetrics(selectedClientId).then(setMetricsData).catch(() => setMetricsData(null));
  }, [selectedClientId]);

  const activeClient = useMemo(
    () => (overview?.clients || []).find((c: any) => c.id === selectedClientId) || null,
    [overview, selectedClientId]
  );

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim()) return;
    setBSaving(true);
    setError(null);
    try {
      const res = await api.createPerformanceClient({
        business_name: bName.trim(),
        website_url: bWeb.trim(),
        industry: bIndustry.trim(),
        currency: bCurrency,
        timezone: bTimezone,
        monthly_budget: bBudget ? Number(bBudget) : null,
        primary_goal: bGoal,
        primary_kpi: bKpi,
      });
      setShowNewBrand(false);
      setBName("");
      setBWeb("");
      setBIndustry("");
      setBBudget("");
      await loadOverview();
      setSelectedClientId(res.client.id);
    } catch (err: any) {
      setError(err?.message || "Failed to create brand profile.");
    } finally {
      setBSaving(false);
    }
  };

  const handleRunSkill = async (skillId: string) => {
    if (!selectedClientId) {
      setError("Create or select a client brand first before running an AI specialist.");
      return;
    }
    setRunningSkillId(skillId);
    setError(null);
    try {
      const res = await api.runPerformanceSkill({
        client_id: selectedClientId,
        skill_id: skillId,
        prompt: skillPrompt.trim() || undefined,
      });
      setActiveAnalysis(res.analysis);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || "Failed to run specialist skill.");
    } finally {
      setRunningSkillId(null);
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) {
      setImpMsg({ ok: false, text: "Select or create a brand profile first." });
      return;
    }
    setImpBusy(true);
    setImpMsg(null);
    try {
      const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) throw new Error("Provide a header row and at least 1 data row.");
      const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
      const rows = lines.slice(1).map((line) => {
        const vals = line.split(",").map((v) => v.trim());
        const obj: Record<string, any> = {};
        headers.forEach((h, i) => {
          obj[h] = vals[i] === "" ? null : vals[i];
        });
        return obj;
      });
      const res = await api.importPerformanceSnapshots({
        client_id: selectedClientId,
        platform: impPlatform,
        rows,
      });
      setImpMsg({ ok: true, text: `Imported ${res.inserted} verified snapshot row(s).` });
      const fresh = await api.getPerformanceMetrics(selectedClientId);
      setMetricsData(fresh);
    } catch (err: any) {
      setImpMsg({ ok: false, text: err?.message || "CSV import failed." });
    } finally {
      setImpBusy(false);
    }
  };

  const handleSaveAdAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectingPlatform) return;
    if (!selectedClientId) {
      setAcctMsg({ ok: false, text: "Create or select a client brand first." });
      return;
    }
    setAcctSaving(true);
    setAcctMsg(null);
    try {
      await api.connectPerformanceAccount({
        client_id: selectedClientId,
        platform: connectingPlatform.id,
        platform_account_id: acctId.trim(),
        account_label: acctLabel.trim() || connectingPlatform.name,
        credentials: acctCreds,
      });
      setAcctMsg({ ok: true, text: `${connectingPlatform.name} read-only account saved securely (credentials encrypted at rest).` });
      setConnectingPlatform(null);
      setAcctId("");
      setAcctLabel("");
      setAcctCreds({});
      await loadOverview();
    } catch (err: any) {
      setAcctMsg({ ok: false, text: err?.message || "Failed to save ad account." });
    } finally {
      setAcctSaving(false);
    }
  };

  const handleTestMutationBlock = async (op: string) => {
    setPolicyBusy(true);
    setPolicyTestResult(null);
    try {
      await api.testReadOnlyPolicyBlock(op, selectedClientId || undefined);
      setPolicyTestResult({ blocked: false, text: "Unexpectedly allowed!" });
    } catch (err: any) {
      setPolicyTestResult({
        blocked: true,
        text: err?.message || "Mutation denied with HTTP 403 READ_ONLY_POLICY_VIOLATION.",
      });
      loadOverview();
    } finally {
      setPolicyBusy(false);
    }
  };

  const metrics = metricsData?.metrics;
  const snapshots = metricsData?.snapshots || [];
  const curSymbol = metrics?.currencies?.[0] === "USD" ? "$" : metrics?.currencies?.[0] === "INR" ? "₹" : "";

  const chartBars = useMemo(() => {
    const recent = [...snapshots].slice(0, 12).reverse();
    const maxVal = Math.max(1, ...recent.map((r) => Number(r.spend || r.clicks || r.impressions || 0)));
    return recent.map((r) => ({
      label: String(r.metric_date || "").slice(5),
      value: Number(r.spend || r.clicks || r.impressions || 0),
      pct: Math.max(6, Math.round((Number(r.spend || r.clicks || r.impressions || 0) / maxVal) * 100)),
      platform: r.platform,
    }));
  }, [snapshots]);

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Motion-Graphic Hero Header */}
      <div className="relative overflow-hidden rounded-3xl border border-indigo-500/25 bg-[#090c18] p-6 sm:p-8 shadow-[0_24px_80px_-24px_rgba(99,102,241,0.4)]">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl animate-pulse" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-fuchsia-500/15 blur-3xl animate-pulse" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
                <Lock className="h-3 w-3" /> READ-ONLY ENFORCED
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/35 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-300">
                <Layers className="h-3 w-3" /> MULTI-BRAND ISOLATED
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-medium text-cyan-300">
                <Brain className="h-3 w-3" /> 10 AI SPECIALISTS
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              IdeaWonder{" "}
              <span className="bg-gradient-to-r from-cyan-400 via-indigo-400 to-fuchsia-400 bg-clip-text text-transparent">
                Performance AI Agency
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Deterministic multi-brand ad intelligence across Google, Meta, LinkedIn, TikTok &amp; Microsoft Ads.
              Zero write operations. Evidence-tagged findings with strict null-safe math.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowNewBrand((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500 transition-all"
            >
              <Plus className="h-3.5 w-3.5" /> Add Client Brand
            </button>
            <button
              onClick={loadOverview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-900/70 px-3.5 py-2.5 text-xs font-medium text-zinc-200 hover:border-indigo-500/50 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Client Brand Switcher */}
        <div className="relative mt-6 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500 mr-1">Active Brand:</span>
          {(overview?.clients || []).map((c: any) => (
            <button
              key={c.id}
              onClick={() => setSelectedClientId(c.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-all ${
                c.id === selectedClientId
                  ? "bg-white/15 text-white ring-1 ring-indigo-400/60 shadow-[0_0_20px_-6px_rgba(99,102,241,0.8)]"
                  : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200"
              }`}
            >
              {c.business_name} <span className="text-[10px] text-zinc-500 ml-1">({c.currency})</span>
            </button>
          ))}
          {!loading && !(overview?.clients || []).length && (
            <span className="text-xs text-amber-300/90">No brands yet — click &ldquo;Add Client Brand&rdquo; to start.</span>
          )}
        </div>
      </div>

      {/* Add Client Brand Form */}
      {showNewBrand && (
        <form onSubmit={handleCreateBrand} className="glass-panel rounded-2xl border border-indigo-500/30 p-5 grid gap-3 md:grid-cols-4 text-xs">
          <input required value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Business / Brand Name *" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white" />
          <input value={bWeb} onChange={(e) => setBWeb(e.target.value)} placeholder="Website URL" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white" />
          <input value={bIndustry} onChange={(e) => setBIndustry(e.target.value)} placeholder="Industry (e.g. D2C, SaaS)" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white" />
          <input value={bBudget} onChange={(e) => setBBudget(e.target.value)} type="number" min="0" placeholder="Monthly Budget (optional)" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white" />
          <select value={bCurrency} onChange={(e) => setBCurrency(e.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white">
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
            <option value="EUR">EUR (€)</option>
          </select>
          <input value={bTimezone} onChange={(e) => setBTimezone(e.target.value)} placeholder="Timezone" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white" />
          <select value={bGoal} onChange={(e) => setBGoal(e.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white">
            <option value="lead_generation">Lead Generation</option>
            <option value="ecommerce_roas">E-commerce / ROAS</option>
            <option value="brand_awareness">Brand Awareness</option>
            <option value="app_installs">App Installs</option>
          </select>
          <select value={bKpi} onChange={(e) => setBKpi(e.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white">
            <option value="CPL">Primary KPI: CPL</option>
            <option value="ROAS">Primary KPI: ROAS</option>
            <option value="CPA">Primary KPI: CPA</option>
            <option value="CTR">Primary KPI: CTR</option>
          </select>
          <div className="md:col-span-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewBrand(false)} className="rounded-xl border border-zinc-700 px-3.5 py-2 text-zinc-300">Cancel</button>
            <button type="submit" disabled={bSaving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
              {bSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Create Isolated Brand
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "command", label: "Command Center", icon: BarChart3 },
          { id: "skills", label: "10 AI Specialists", icon: Sparkles },
          { id: "platforms", label: "Ad Platforms (Read-Only)", icon: Globe },
          { id: "snapshots", label: `Data & Snapshots (${snapshots.length})`, icon: Database },
          { id: "policy", label: "Policy & Security", icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-all ${
                tab === t.id
                  ? "bg-indigo-500/20 text-white ring-1 ring-indigo-500/40"
                  : "border border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: COMMAND CENTER */}
      {tab === "command" && (
        <div className="space-y-5">
          {metrics?.mixed_currency && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Mixed currencies detected ({metrics.currencies.join(", ")}). Spend &amp; revenue totals are withheld to prevent invalid conversions (per metrics.yaml).
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Total Spend", value: fmtVal(metrics?.totals?.spend, "", curSymbol), icon: TrendingUp },
              { label: "Impressions", value: fmtVal(metrics?.totals?.impressions), icon: Activity },
              { label: "Clicks", value: fmtVal(metrics?.totals?.clicks), icon: Target },
              { label: "CTR", value: fmtVal(metrics?.kpis?.ctr_pct, "%"), icon: Zap },
              { label: "CPL", value: fmtVal(metrics?.kpis?.cpl, "", curSymbol), icon: BarChart3 },
              { label: "ROAS", value: fmtVal(metrics?.kpis?.roas, "x"), icon: Sparkles },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-zinc-900/70 p-4 hover:border-indigo-500/40 transition-all">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{k.label}</span>
                    <Icon className="h-3.5 w-3.5 text-indigo-400 group-hover:scale-110 transition-transform" />
                  </div>
                  <div className="mt-2 font-mono text-xl font-bold text-white">{k.value}</div>
                  <div className="mt-1 text-[10px] text-zinc-500">
                    {metrics?.has_data ? `completeness: ${metrics.completeness}` : "unknown (no data)"}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Performance Pulse (Verified Snapshots)</h3>
                  <p className="text-[11px] text-zinc-500">Live bar visualization of recent imported campaign snapshots — never fabricated.</p>
                </div>
                <span className="rounded-full border border-zinc-700 px-2.5 py-0.5 text-[10px] text-zinc-400">
                  {activeClient ? `${activeClient.primary_kpi} Focus` : "Select Brand"}
                </span>
              </div>
              {chartBars.length ? (
                <div className="flex items-end gap-2 h-44 pt-4">
                  {chartBars.map((b, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1.5 group">
                      <div
                        className="w-full rounded-t-lg bg-gradient-to-t from-indigo-600/80 via-violet-500/80 to-cyan-400/80 transition-all duration-500 group-hover:brightness-125"
                        style={{ height: `${b.pct}%` }}
                        title={`${b.label} (${b.platform}): ${b.value.toLocaleString()}`}
                      />
                      <span className="text-[9px] text-zinc-500 font-mono">{b.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="h-44 flex flex-col items-center justify-center text-center gap-2 border border-dashed border-zinc-800 rounded-xl">
                  <FileSpreadsheet className="h-7 w-7 text-zinc-600" />
                  <p className="text-xs text-zinc-400">No snapshots imported yet for this brand.</p>
                  <button onClick={() => setTab("platforms")} className="text-xs text-indigo-400 hover:underline">
                    Import real CSV metrics →
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <ShieldCheck className="h-4 w-4" /> Read-Only Agency Shield
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Every connector enforces <code className="text-emerald-300">READ_ONLY_POLICY.md</code> at the backend boundary.
                Campaign creation, budget edits, bidding, and deletion are permanently blocked.
              </p>
              <div className="space-y-1.5 text-[11px] text-zinc-300">
                <div className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Missing values preserved as unknown</div>
                <div className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Zero cross-client data mixing</div>
                <div className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Deterministic KPI math</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 10 AI SPECIALISTS */}
      {tab === "skills" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 flex flex-wrap gap-3 items-center">
            <input
              value={skillPrompt}
              onChange={(e) => setSkillPrompt(e.target.value)}
              placeholder="Optional focus question (e.g. 'Why did CPL rise this week?')"
              className="flex-1 min-w-[240px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-white"
            />
            <span className="text-[11px] text-zinc-500">All 10 skills inherit Evidence + Read-Only policies.</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(overview?.skills || []).map((sk: any) => (
              <div key={sk.id} className="group rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-4 hover:border-indigo-500/45 transition-all flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{sk.name}</span>
                    <span className="rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[10px] text-indigo-300">{sk.category}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{sk.description}</p>
                </div>
                <button
                  onClick={() => handleRunSkill(sk.id)}
                  disabled={runningSkillId === sk.id}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-indigo-600 px-3 py-2 text-xs font-medium text-zinc-100 transition disabled:opacity-50"
                >
                  {runningSkillId === sk.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Run Specialist
                </button>
              </div>
            ))}
          </div>

          {activeAnalysis && (
            <div className="rounded-2xl border border-indigo-500/35 bg-[#0a0e1d] p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-white">{activeAnalysis.skill_name} — Evidence Report</h3>
                <span className={`rounded-full border px-3 py-1 text-[11px] font-medium ${CONFIDENCE_STYLE[activeAnalysis.confidence_label] || CONFIDENCE_STYLE.insufficient_data}`}>
                  confidence: {activeAnalysis.confidence_label}
                </span>
              </div>
              <p className="text-zinc-300 leading-relaxed">{activeAnalysis.summary}</p>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-3.5 space-y-1.5">
                  <div className="font-semibold text-emerald-300">Confirmed Facts</div>
                  {(activeAnalysis.confirmed_facts || []).map((f: string, i: number) => <div key={i} className="text-zinc-300">• {f}</div>)}
                </div>
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-3.5 space-y-1.5">
                  <div className="font-semibold text-amber-300">Hypotheses To Test</div>
                  {(activeAnalysis.hypotheses_to_test || []).map((h: string, i: number) => <div key={i} className="text-zinc-300">• {h}</div>)}
                </div>
                <div className="rounded-xl border border-zinc-700 bg-zinc-900/60 p-3.5 space-y-1.5">
                  <div className="font-semibold text-zinc-200">Missing Data / Gaps</div>
                  {(activeAnalysis.missing_data || []).length
                    ? activeAnalysis.missing_data.map((m: string, i: number) => <div key={i} className="text-zinc-400">• {m}</div>)
                    : <div className="text-emerald-300">No major gaps detected.</div>}
                </div>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono">Retrieved at: {activeAnalysis.retrieved_at}</div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AD PLATFORMS & CSV IMPORT */}
      {tab === "platforms" && (
        <div className="space-y-5">
          {acctMsg && (
            <div className={`rounded-xl border px-4 py-3 text-xs ${acctMsg.ok ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-rose-500/40 bg-rose-500/10 text-rose-300"}`}>
              {acctMsg.text}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(overview?.platforms || []).map((p: any) => {
              const linked = (overview?.accounts || []).find((a: any) => a.platform === p.id && a.client_id === selectedClientId);
              return (
                <div key={p.id} className="rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-4 flex flex-col justify-between gap-3 text-xs hover:border-indigo-500/40 transition">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{p.name}</span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] shrink-0 ${
                        linked?.connection_status === "connected"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                          : linked?.connection_status === "pending_approval"
                            ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                      }`}>
                        {linked?.connection_status || "not_configured"} · read_only
                      </span>
                    </div>
                    {linked?.platform_account_id && (
                      <div className="text-[11px] font-mono text-zinc-300">
                        Account ID: {linked.platform_account_id}
                      </div>
                    )}
                    <div className="text-[11px] text-zinc-400">
                      Required approvals: <span className="text-zinc-300">{p.required_access.join(", ")}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
                    <a href={p.api_docs} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-400 hover:underline">
                      API Docs →
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setConnectingPlatform(p);
                        setAcctId(linked?.platform_account_id || "");
                        setAcctLabel(linked?.account_label || p.name);
                        setAcctCreds({});
                        setAcctMsg(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-[11px] font-semibold text-white transition"
                    >
                      <Plus className="h-3 w-3" /> {linked ? "Update Account" : "Connect Account"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {connectingPlatform && (
            <form onSubmit={handleSaveAdAccount} className="rounded-2xl border border-indigo-500/35 bg-[#0a0e1d] p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Connect {connectingPlatform.name} (Read-Only)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Credentials are encrypted at rest with AES-256-GCM and isolated to {activeClient?.business_name || "your selected brand"}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectingPlatform(null)}
                  className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Close
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-zinc-400">Account Label</label>
                  <input
                    value={acctLabel}
                    onChange={(e) => setAcctLabel(e.target.value)}
                    placeholder={`e.g. ${activeClient?.business_name || "Brand"} ${connectingPlatform.name}`}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">Ad Account / Customer ID</label>
                  <input
                    value={acctId}
                    onChange={(e) => setAcctId(e.target.value)}
                    placeholder="e.g. 123-456-7890 or act_123456"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white font-mono"
                  />
                </div>
                {(connectingPlatform.required_access || []).map((field: string) => (
                  <div key={field}>
                    <label className="mb-1 block text-zinc-400">{field.replace(/_/g, " ")}</label>
                    <input
                      type="password"
                      value={acctCreds[field] || ""}
                      onChange={(e) => setAcctCreds((prev) => ({ ...prev, [field]: e.target.value }))}
                      placeholder={`Enter ${field.replace(/_/g, " ")}`}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConnectingPlatform(null)}
                  className="rounded-xl border border-zinc-700 px-3.5 py-2 text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={acctSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {acctSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Encrypted Read-Only Connection
                </button>
              </div>
            </form>
          )}

          <form onSubmit={handleImportCsv} className="rounded-2xl border border-indigo-500/25 bg-zinc-900/70 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Upload className="h-4 w-4 text-indigo-400" /> Import Real CSV Performance Snapshot
              </div>
              <select value={impPlatform} onChange={(e) => setImpPlatform(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white">
                {(overview?.platforms || []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <p className="text-[11px] text-zinc-400">
              Load genuine exported ad data while OAuth developer approvals are pending. Blank cells stay <code className="text-zinc-200">null</code> (never converted to 0).
            </p>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-200"
            />
            <div className="flex items-center justify-between gap-2">
              {impMsg ? <span className={impMsg.ok ? "text-emerald-400" : "text-rose-400"}>{impMsg.text}</span> : <span />}
              <button type="submit" disabled={impBusy} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
                {impBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Import Verified Rows
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: DATA & SNAPSHOTS */}
      {tab === "snapshots" && (
        <div className="rounded-2xl border border-white/[0.07] bg-zinc-900/60 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Platform</th>
                <th className="p-3">Campaign</th>
                <th className="p-3">Spend</th>
                <th className="p-3">Impr.</th>
                <th className="p-3">Clicks</th>
                <th className="p-3">Leads</th>
                <th className="p-3">Revenue</th>
                <th className="p-3">Completeness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {snapshots.map((r: any) => (
                <tr key={r.id}>
                  <td className="p-3 font-mono text-zinc-300">{String(r.metric_date).slice(0, 10)}</td>
                  <td className="p-3 text-indigo-300">{r.platform}</td>
                  <td className="p-3 text-white">{r.campaign_name || "—"}</td>
                  <td className="p-3 font-mono">{r.spend !== null ? `${r.currency} ${Number(r.spend).toLocaleString()}` : "—"}</td>
                  <td className="p-3 font-mono">{fmtVal(r.impressions)}</td>
                  <td className="p-3 font-mono">{fmtVal(r.clicks)}</td>
                  <td className="p-3 font-mono">{fmtVal(r.leads)}</td>
                  <td className="p-3 font-mono">{r.attributed_revenue !== null ? `${r.currency} ${Number(r.attributed_revenue).toLocaleString()}` : "—"}</td>
                  <td className="p-3"><span className="rounded-full border border-zinc-700 px-2 py-0.5 text-[10px]">{r.completeness}</span></td>
                </tr>
              ))}
              {!snapshots.length && <tr><td colSpan={9} className="p-8 text-center text-zinc-500">No snapshots imported for this brand yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: POLICY & SECURITY */}
      {tab === "policy" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/60 p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldAlert className="h-4 w-4 text-emerald-400" /> Live Read-Only Boundary Tester
            </div>
            <p className="text-zinc-400">
              Click any prohibited mutation action below to verify that our backend enforces <code className="text-emerald-300">HTTP 403 READ_ONLY_POLICY_VIOLATION</code> and logs the denial.
            </p>
            <div className="flex flex-wrap gap-2">
              {["create_campaign", "update_budget", "pause_ad", "delete_campaign", "change_bid"].map((op) => (
                <button
                  key={op}
                  disabled={policyBusy}
                  onClick={() => handleTestMutationBlock(op)}
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 font-mono text-[11px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  Test Block: {op}
                </button>
              ))}
            </div>
            {policyTestResult && (
              <div className={`rounded-xl border p-3 ${policyTestResult.blocked ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-rose-500/40 bg-rose-500/10 text-rose-300"}`}>
                {policyTestResult.blocked ? "✓ ENFORCED: " : "✗ WARNING: "}
                {policyTestResult.text}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Action Attempted</th>
                  <th className="p-3">Allowed</th>
                  <th className="p-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {(overview?.policy_logs || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="p-3 font-mono text-zinc-500">{String(l.created_at).slice(0, 19).replace("T", " ")}</td>
                    <td className="p-3 font-mono text-zinc-200">{l.action}</td>
                    <td className="p-3">{l.allowed ? "YES" : <span className="text-emerald-400 font-semibold">BLOCKED</span>}</td>
                    <td className="p-3 text-zinc-400">{l.reason}</td>
                  </tr>
                ))}
                {!(overview?.policy_logs || []).length && <tr><td colSpan={4} className="p-6 text-center text-zinc-500">No policy events logged yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
