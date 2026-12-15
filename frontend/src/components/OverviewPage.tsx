import React, { useState } from "react";
import {
  ArrowRight,
  Building2,
  FileText,
  GitBranch,
  Layers,
  MessageSquareWarning,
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
  sampleQuery: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    title: "Competitor Analysis",
    desc: "Compare positioning, services, content, and differentiators.",
    mode: "competitor",
    nav: "new-research",
    channels: ["web", "youtube", "github"],
    sampleQuery: "Analyse top AI marketing agencies and identify their services, positioning, target audience, content strategies and competitive advantages.",
    icon: Layers,
  },
  {
    title: "Market Research",
    desc: "Map demand, category leaders, pricing, and market gaps.",
    mode: "deep",
    nav: "deep-research",
    channels: ["web", "youtube", "reddit"],
    sampleQuery: "Research the conversational AI market in India including major vendors, buyer segments, and growth opportunities.",
    icon: TrendingUp,
  },
  {
    title: "Customer Pain Point Research",
    desc: "Surface recurring complaints and unmet customer needs.",
    mode: "pain_points",
    nav: "social-research",
    channels: ["reddit", "web", "v2ex"],
    sampleQuery: "Problems businesses face with digital marketing agencies",
    icon: MessageSquareWarning,
  },
  {
    title: "Content Research",
    desc: "Discover high-performing angles, hooks, and content themes.",
    mode: "social",
    nav: "social-research",
    channels: ["web", "youtube", "instagram"],
    sampleQuery: "AI automation marketing workflows and viral B2B content formats",
    icon: Sparkles,
  },
  {
    title: "YouTube Research",
    desc: "Search videos, extract transcripts, and uncover topic gaps.",
    mode: "youtube",
    nav: "youtube-research",
    channels: ["youtube"],
    sampleQuery: "AI agents for marketing automation workflow tutorials",
    icon: Youtube,
  },
  {
    title: "GitHub Project Research",
    desc: "Evaluate open-source tools, stars, languages, and activity.",
    mode: "github",
    nav: "github-research",
    channels: ["github"],
    sampleQuery: "autonomous AI marketing agent open source",
    icon: GitBranch,
  },
  {
    title: "Industry Trend Analysis",
    desc: "Track emerging shifts across blogs, Pulse, and developer hubs.",
    mode: "deep",
    nav: "deep-research",
    channels: ["web", "linkedin", "v2ex"],
    sampleQuery: "Digital marketing and AI personalization trends in 2026",
    icon: TrendingUp,
  },
  {
    title: "Company Research",
    desc: "Profile a company's product, tech footprint, and public sentiment.",
    mode: "competitor",
    nav: "web-research",
    channels: ["web", "github", "youtube"],
    sampleQuery: "Research HubSpot AI marketing tools, pricing positioning, and developer ecosystem",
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
  onLaunchTemplate: (opts: { query: string; mode: ResearchMode; channels: string[]; nav: NavSection }) => void;
  onOpenTask: (taskId: string) => void;
  onNavigate: (nav: NavSection) => void;
}) {
  const [heroQuery, setHeroQuery] = useState("");

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!heroQuery.trim()) return;
    onLaunchTemplate({
      query: heroQuery.trim(),
      mode: "general",
      channels: ["web", "youtube", "github"],
      nav: "new-research",
    });
  };

  const metrics = data?.metrics;

  return (
    <div className="space-y-6">
      {/* Hero Research Bar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-6 shadow-sm">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-400">
            <Sparkles className="h-3 w-3" />
            Powered by Agent Reach v1.6.2
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            What do you want to research today?
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Research Anything. Discover Everything. Search across Web, YouTube, GitHub, V2EX, and public social channels.
          </p>

          <form onSubmit={handleHeroSubmit} className="mt-5 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="e.g. Analyse top AI marketing agencies, positioning, and customer pain points..."
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 py-3 pl-10 pr-4 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Start Research
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>

      {/* Real KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: "Total Tasks", value: metrics?.total_tasks ?? (loading ? "…" : 0) },
          { label: "Completed", value: metrics?.completed_tasks ?? (loading ? "…" : 0), accent: "text-emerald-400" },
          { label: "Failed", value: metrics?.failed_tasks ?? (loading ? "…" : 0), accent: "text-rose-400" },
          { label: "Connected Channels", value: metrics?.connected_channels ?? (loading ? "…" : 0), accent: "text-emerald-400" },
          { label: "Available Channels", value: metrics?.available_channels ?? (loading ? "…" : 0) },
          { label: "Login Required", value: metrics?.login_required_channels ?? (loading ? "…" : 0), accent: "text-amber-400" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4"
          >
            <div className="text-[11px] font-medium text-zinc-500">{card.label}</div>
            <div className={`mt-1 text-2xl font-semibold tracking-tight ${card.accent || "text-zinc-900 dark:text-zinc-50"}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Quick-Start Templates */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Quick-Start Research & Lead Templates</h2>
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate("lead-scraper")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20"
            >
              <Target className="h-3.5 w-3.5" />
              Open Real-Time Lead Scraper
            </button>
            <button
              onClick={() => onNavigate("channels")}
              className="text-xs text-indigo-400 hover:underline"
            >
              Check Channel Status →
            </button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                    nav: tpl.nav,
                  })
                }
                className="group rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 text-left transition hover:border-indigo-500/50"
              >
                <div className="flex items-center justify-between">
                  <div className="rounded-lg bg-zinc-100 dark:bg-zinc-800 p-2 text-indigo-400">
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

      {/* Recent Activity & Channel Health */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Research Activity</h3>
            <button onClick={() => onNavigate("history")} className="text-xs text-indigo-400 hover:underline">
              View all
            </button>
          </div>
          <div className="space-y-2">
            {(data?.recent_tasks || []).map((t) => (
              <button
                key={t.id}
                onClick={() => onOpenTask(t.id)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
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
              <div className="py-6 text-center text-xs text-zinc-500">No research tasks run yet.</div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recently Generated Reports</h3>
            <button onClick={() => onNavigate("reports")} className="text-xs text-indigo-400 hover:underline">
              View all
            </button>
          </div>
          <div className="space-y-2">
            {(data?.recent_reports || []).map((r) => (
              <button
                key={r.id}
                onClick={() => onOpenTask(r.task_id)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">{r.title}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] text-zinc-500">{r.summary}</div>
              </button>
            ))}
            {(!data?.recent_reports || data.recent_reports.length === 0) && (
              <div className="py-6 text-center text-xs text-zinc-500">No saved reports yet.</div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Live Channel Snapshot</h3>
            <button onClick={() => onNavigate("channels")} className="text-xs text-indigo-400 hover:underline">
              Diagnostics
            </button>
          </div>
          <div className="space-y-2">
            {(data?.channels || [])
              .filter((c) => c.supported_in_app)
              .map((c) => (
                <div key={c.channel} className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2">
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
