import React, { useState } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Database,
  FileText,
  GitBranch,
  Layers,
  MessageSquareWarning,
  Plug,
  Radar,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Youtube,
} from "lucide-react";
import type { NavSection, OverviewResponse, ResearchMode } from "../types";
import { ChannelStatusBadge, TaskStatusBadge } from "./StatusBadge";

const TEMPLATES: Array<{
  title: string;
  desc: string;
  mode: ResearchMode;
  nav: NavSection;
  channels: string[];
  researchTypes: string[];
  sampleQuery: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    title: "Multi-Competitor Positioning",
    desc: "Compare offers, pricing tiers, messaging & differentiation gaps.",
    mode: "competitor",
    nav: "competitor-research",
    channels: ["web", "youtube", "github"],
    researchTypes: ["positioning", "web", "deep"],
    sampleQuery: "Compare services, pricing positioning, target audience, and unfair competitive advantages.",
    icon: Layers,
  },
  {
    title: "Market Demand & Gaps",
    desc: "Map category leaders, buyer segments & whitespace opportunities.",
    mode: "deep",
    nav: "competitor-research",
    channels: ["web", "youtube", "reddit"],
    researchTypes: ["positioning", "social", "deep"],
    sampleQuery: "Research the conversational AI market in India including major vendors, buyer segments, and growth gaps.",
    icon: TrendingUp,
  },
  {
    title: "Customer Pain Point Mining",
    desc: "Surface recurring complaints & unmet buyer frustrations.",
    mode: "pain_points",
    nav: "competitor-research",
    channels: ["reddit", "web", "v2ex"],
    researchTypes: ["social", "web"],
    sampleQuery: "Recurring problems customers face with existing competitors and agencies.",
    icon: MessageSquareWarning,
  },
  {
    title: "YouTube Content Gap Audit",
    desc: "Uncover competitor video angles, hooks & high-intent topics.",
    mode: "youtube",
    nav: "competitor-research",
    channels: ["youtube"],
    researchTypes: ["youtube"],
    sampleQuery: "AI automation workflows and top-performing educational video angles.",
    icon: Youtube,
  },
  {
    title: "GitHub & Tech Stack Audit",
    desc: "Inspect open-source tools, repository activity & engineering stack.",
    mode: "github",
    nav: "competitor-research",
    channels: ["github"],
    researchTypes: ["github"],
    sampleQuery: "Open-source AI agent tooling, repo velocity, and developer ecosystem.",
    icon: GitBranch,
  },
  {
    title: "Deep Company Dossier",
    desc: "Profile a competitor's funnel, product offers & public footprint.",
    mode: "competitor",
    nav: "competitor-research",
    channels: ["web", "github", "youtube"],
    researchTypes: ["positioning", "web", "youtube", "github"],
    sampleQuery: "Full positioning, product architecture, and go-to-market content teardown.",
    icon: Building2,
  },
];

export function OverviewPage({
  data,
  loading,
  onLaunchTemplate,
  onOpenTask,
  onNavigate,
}: {
  data: OverviewResponse | null;
  loading: boolean;
  onLaunchTemplate: (opts: {
    query: string;
    mode: ResearchMode;
    channels: string[];
    researchTypes?: string[];
    nav: NavSection;
  }) => void;
  onOpenTask: (taskId: string) => void;
  onNavigate: (nav: NavSection) => void;
}) {
  const [heroQuery, setHeroQuery] = useState("");

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!heroQuery.trim()) return;
    onLaunchTemplate({
      query: heroQuery.trim(),
      mode: "competitor",
      channels: ["web", "youtube", "github"],
      researchTypes: ["positioning", "web", "social"],
      nav: "competitor-research",
    });
  };

  const metrics = data?.metrics;
  const aiStatus = data?.ai_status;

  return (
    <div className="page-enter space-y-6">
      {/* 2027 Rotating Border-Beam Command Center Hero */}
      <div className="beam-card">
      <div className="beam-card-inner relative overflow-hidden p-8 sm:p-11">
        <div className="pointer-events-none absolute -top-28 left-1/4 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl float-slow" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl float-med" />
        <div className="relative mx-auto max-w-3xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-1 text-[11px] font-semibold text-indigo-400 dark:text-indigo-200">
              <Sparkles className="h-3 w-3 animate-pulse" />
              Reach Intelligence · AI Growth OS 2027
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 dark:border-white/10 bg-zinc-50/80 dark:bg-zinc-950/60 px-3 py-1 text-[11px] text-zinc-500 dark:text-zinc-300">
              <span className={`h-1.5 w-1.5 rounded-full ${aiStatus?.configured ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" : "bg-amber-400"}`} />
              {aiStatus?.configured ? `AI Ready · ${aiStatus.provider}` : "Configure AI Key in Settings"}
            </span>
          </div>

          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl">
            <span className="text-zinc-950 dark:text-white">Discover Faster. </span>
            <span className="text-kinetic">Scale Smarter.</span>
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Scrape unique high-intent leads, benchmark up to 10 competitors, and ship Content DNA campaigns from one command center.
          </p>

          <form onSubmit={handleHeroSubmit} className="mt-7 flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-400" />
              <input
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Enter a market question or competitor angle (e.g. Compare HubSpot, Pipedrive & Zoho pricing + gaps)..."
                className="w-full rounded-xl border border-zinc-300/90 dark:border-white/10 bg-white/90 dark:bg-zinc-950/75 py-3.5 pl-10 pr-4 text-sm text-zinc-900 dark:text-zinc-100 outline-none backdrop-blur-md transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
            <button
              type="submit"
              className="btn-2027 px-6 py-3.5 text-sm"
            >
              Launch Research
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate("lead-scraper")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 font-medium text-emerald-500 dark:text-emerald-300 hover:bg-emerald-500/20"
            >
              <Target className="h-3.5 w-3.5" />
              Open Lead Scraper
            </button>
            <button
              type="button"
              onClick={() => onNavigate("social-ai")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 font-medium text-indigo-500 dark:text-indigo-300 hover:bg-indigo-500/20"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Open Social AI Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate("reports")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-1.5 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <FileText className="h-3.5 w-3.5" />
              Saved Reports
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* Real KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: "Total Research", value: metrics?.total_tasks ?? (loading ? "…" : 0), icon: Activity, tone: "text-indigo-400" },
          { label: "Completed", value: metrics?.completed_tasks ?? (loading ? "…" : 0), icon: CheckCircle2, tone: "text-emerald-400" },
          { label: "Saved Lead Batches", value: metrics?.saved_lead_reports ?? (loading ? "…" : 0), icon: Database, tone: "text-emerald-400" },
          { label: "Scraped Unique Leads", value: metrics?.total_scraped_leads ?? (loading ? "…" : 0), icon: Target, tone: "text-sky-400" },
          {
            label: "Connected Channels",
            value: metrics ? `${metrics.connected_channels}/${metrics.available_channels}` : loading ? "…" : "0/0",
            icon: Plug,
            tone: "text-violet-400",
          },
          { label: "Login Needed", value: metrics?.login_required_channels ?? (loading ? "…" : 0), icon: Sparkles, tone: "text-amber-400" },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="group glass-panel glass-card-hover p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{card.label}</span>
                <span className="motion-icon-wrap h-7 w-7">
                  <Icon className={`h-3.5 w-3.5 ${card.tone}`} />
                </span>
              </div>
              <div className="mt-2.5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Core Suite Pillars */}
      <div className="grid gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate("lead-scraper")}
          className="group rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 text-left shadow-sm transition hover:border-emerald-500/40"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Target className="h-5 w-5" />
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-400" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950 dark:text-zinc-50">Real-Time Lead Scraper</h2>
          <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
            Discover up to 100 qualified leads per run. Automatically saves to Saved Reports & prevents duplicate leads across future searches.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("competitor-research")}
          className="group rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 text-left shadow-sm transition hover:border-indigo-500/40"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Radar className="h-5 w-5" />
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-400" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950 dark:text-zinc-50">Competitor Research Studio</h2>
          <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
            Enter up to 10 competitors and run targeted Web, Social, YouTube, GitHub & deep market synthesis in one unified view.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("social-ai")}
          className="group rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 text-left shadow-sm transition hover:border-violet-500/40"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <TrendingUp className="h-5 w-5" />
            </div>
            <ArrowUpRight className="h-4 w-4 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-violet-400" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-950 dark:text-zinc-50">Social AI & Content DNA</h2>
          <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
            Per-channel LinkedIn, Instagram, YouTube & X content studio paired with a live industry news sidebar and carousel/video kits.
          </p>
        </button>
      </div>

      {/* Quick-Start Competitor Templates */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Quick-Start Competitor Playbooks</h2>
            <p className="text-[11px] text-zinc-500">Launch pre-configured multi-channel research inside Competitor Research</p>
          </div>
          <button
            onClick={() => onNavigate("channels")}
            className="text-xs font-medium text-indigo-400 hover:underline"
          >
            Check Channel Status →
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((tpl) => {
            const Icon = tpl.icon;
            return (
              <button
                key={tpl.title}
                onClick={() =>
                  onLaunchTemplate({
                    query: tpl.sampleQuery,
                    mode: tpl.mode,
                    channels: tpl.channels,
                    researchTypes: tpl.researchTypes,
                    nav: tpl.nav,
                  })
                }
                className="group rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/60 p-4 text-left transition hover:border-indigo-500/50 hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="rounded-xl bg-zinc-100 dark:bg-zinc-800 p-2 text-indigo-400">
                    <Icon className="h-4 w-4" />
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-400" />
                </div>
                <div className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{tpl.title}</div>
                <div className="mt-1 text-xs text-zinc-500">{tpl.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Activity, Reports & Channel Health */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Research Activity</h3>
            <button onClick={() => onNavigate("history")} className="text-xs font-medium text-indigo-400 hover:underline">
              View all
            </button>
          </div>
          <div className="space-y-2">
            {(data?.recent_tasks || []).map((t) => (
              <button
                key={t.id}
                onClick={() => onOpenTask(t.id)}
                className="w-full rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 p-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">{t.query}</span>
                  <TaskStatusBadge status={t.status} />
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {t.channels.join(", ")} · {t.depth}
                </div>
              </button>
            ))}
            {(!data?.recent_tasks || data.recent_tasks.length === 0) && (
              <div className="py-6 text-center text-xs text-zinc-500">No competitor or web research run yet.</div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recently Saved Reports</h3>
            <button onClick={() => onNavigate("reports")} className="text-xs font-medium text-indigo-400 hover:underline">
              View all
            </button>
          </div>
          <div className="space-y-2">
            {(data?.recent_reports || []).map((r) => (
              <button
                key={r.id}
                onClick={() => onOpenTask(r.task_id)}
                className="w-full rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 p-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">{r.title}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] text-zinc-500">{r.summary}</div>
              </button>
            ))}
            {(!data?.recent_reports || data.recent_reports.length === 0) && (
              <div className="py-6 text-center text-xs text-zinc-500">
                No competitor reports yet — check <strong>Saved Reports</strong> for Leads Scraper batches too.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Live Channel Health</h3>
            <button onClick={() => onNavigate("channels")} className="text-xs font-medium text-indigo-400 hover:underline">
              Diagnostics
            </button>
          </div>
          <div className="space-y-2">
            {(data?.channels || [])
              .filter((c) => c.supported_in_app)
              .map((c) => (
                <div key={c.channel} className="flex items-center justify-between rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 px-3 py-2">
                  <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">{c.label}</span>
                  <ChannelStatusBadge status={c.status_label} />
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
