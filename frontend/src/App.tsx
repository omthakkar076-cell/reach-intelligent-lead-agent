import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  Moon,
  Plug,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { api, getApiBaseUrl, setApiBaseUrl } from "./api";
import { ChannelsPage } from "./components/ChannelsPage";
import { CompetitorResearchPage } from "./components/CompetitorResearchPage";
import { HistoryReportsPage } from "./components/HistoryReportsPage";
import { LeadScraperPage } from "./components/LeadScraperPage";
import { OverviewPage } from "./components/OverviewPage";
import { SettingsPage } from "./components/SettingsPage";
import { Sidebar } from "./components/Sidebar";
import { SocialAiPage } from "./components/SocialAiPage";
import type {
  ChannelInfo,
  InstagramOAuthStatus,
  NavSection,
  OverviewResponse,
  ResearchMode,
  ResearchTaskBundle,
  SocialGoals,
} from "./types";

const NAV_LABELS: Record<NavSection, string> = {
  overview: "Overview",
  "lead-scraper": "Lead Scraper",
  "social-ai": "Social AI",
  "competitor-research": "Competitor Research",
  history: "Research History",
  reports: "Saved Reports",
  channels: "Channel Connections",
  settings: "Settings",
};

export default function App() {
  const [nav, setNav] = useState<NavSection>(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (
        tab === "social-ai" ||
        tab === "channels" ||
        tab === "overview" ||
        tab === "settings" ||
        tab === "lead-scraper" ||
        tab === "competitor-research" ||
        tab === "reports" ||
        tab === "history"
      ) {
        return tab;
      }
    }
    return "overview";
  });
  const [collapsed, setCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    return (localStorage.getItem("reach_theme") as "dark" | "light") || "dark";
  });

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [browser, setBrowser] = useState<Record<string, any>>({});
  const [version, setVersion] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<"local" | "vercel-cloud">("local");
  const [tools, setTools] = useState<Array<{ tool: string; version?: string }>>([]);
  const [brandProfile, setBrandProfile] = useState<SocialGoals | null>(null);
  const [igOAuth, setIgOAuth] = useState<InstagramOAuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [activeBundle, setActiveBundle] = useState<ResearchTaskBundle | null>(null);
  const [draft, setDraft] = useState<{
    query: string;
    mode: ResearchMode;
    channels: string[];
    competitors?: string[];
    researchTypes?: string[];
    nonce: number;
  } | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === "dark") {
      html.classList.add("dark");
      html.classList.remove("light");
    } else {
      html.classList.remove("dark");
      html.classList.add("light");
    }
    localStorage.setItem("reach_theme", theme);
  }, [theme]);

  const refreshData = async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const [ov, ch, soc, ig] = await Promise.all([
        api.getOverview(),
        api.getChannels(),
        api.getSocialAiState().catch(() => null),
        api.getInstagramOAuthStatus().catch(() => null),
      ]);
      setOverview(ov);
      setRuntime(ov.runtime === "vercel-cloud" ? "vercel-cloud" : "local");
      setChannels(ch.channels);
      setBrowser(ch.browser);
      setVersion(ch.version);
      setTools(ch.tools);
      if (soc?.goals) setBrandProfile(soc.goals);
      if (ig) setIgOAuth(ig);
    } catch (err: any) {
      setBackendError(err?.message || "Unable to connect to the Reach Intelligence backend.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  const connectLocalBackend = async () => {
    setApiBaseUrl("http://127.0.0.1:8787");
    await refreshData();
  };

  const openTask = async (taskId: string) => {
    try {
      const bundle = await api.getResearch(taskId);
      setActiveBundle(bundle);
      setNav("competitor-research");
    } catch (err: any) {
      setBackendError(err?.message || "Failed to load research task.");
    }
  };

  const launchTemplate = (opts: {
    query: string;
    mode: ResearchMode;
    channels: string[];
    competitors?: string[];
    researchTypes?: string[];
    nav: NavSection;
  }) => {
    setDraft({
      query: opts.query,
      mode: opts.mode,
      channels: opts.channels,
      competitors: opts.competitors,
      researchTypes: opts.researchTypes,
      nonce: Date.now(),
    });
    setActiveBundle(null);
    setNav(opts.nav);
  };

  const brandInitial = (brandProfile?.brand_name || "R").trim().charAt(0).toUpperCase();

  return (
    <div className="flex min-h-screen bg-slate-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Sidebar
        active={nav}
        onSelect={(id) => {
          setNav(id);
          setProfileOpen(false);
        }}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/85 px-6 py-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">Reach Intelligence</span>
            <span className="text-zinc-400">/</span>
            <span className="rounded-md bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 font-medium text-zinc-700 dark:text-zinc-200">
              {NAV_LABELS[nav]}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-500 dark:text-emerald-400 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {runtime === "vercel-cloud"
                ? "Vercel Cloud · Live"
                : `Local Engine · Agent Reach ${version || "1.6.2"}`}
            </span>

            <button
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2 text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              onClick={() => {
                setNav("settings");
                setProfileOpen(false);
              }}
              title="Workspace Settings"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                nav === "settings"
                  ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-400"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              <SettingsIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>

            {/* Top Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/80 px-2.5 py-1.5 text-xs font-medium hover:border-zinc-300 dark:hover:border-zinc-700"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-[11px] font-semibold text-white">
                  {brandInitial}
                </span>
                <span className="hidden max-w-[120px] truncate text-zinc-800 dark:text-zinc-100 sm:inline">
                  {brandProfile?.brand_name || "Founder Workspace"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-68 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xl text-xs z-50">
                  <div className="border-b border-zinc-200 dark:border-zinc-800 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 font-semibold text-white">
                        {brandInitial}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                          {brandProfile?.brand_name || "My Brand"}
                        </div>
                        <div className="truncate text-[11px] text-zinc-500">
                          {brandProfile?.brand_stage || "Early-Stage Startup"} · {brandProfile?.niche || "Growth"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="my-2.5 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between text-zinc-500">
                      <span>AI Engine</span>
                      <span className={overview?.ai_status?.configured ? "font-medium text-emerald-400" : "text-amber-400"}>
                        {overview?.ai_status?.configured ? overview.ai_status.provider : "Not Set"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-500">
                      <span>Instagram OAuth</span>
                      <span className={igOAuth?.connected ? "font-medium text-emerald-400" : "text-zinc-400"}>
                        {igOAuth?.connected ? `@${igOAuth.instagram_username || "Connected"}` : "Not Connected"}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 border-t border-zinc-200 dark:border-zinc-800 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNav("social-ai");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <User className="h-3.5 w-3.5 text-indigo-400" />
                      Brand Profile & Content DNA
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNav("channels");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                      Channel & Meta OAuth Connections
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNav("settings");
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                      AI Provider & Workspace Settings
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6" onClick={() => profileOpen && setProfileOpen(false)}>
          {backendError && (
            <div className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-1">
                    <div className="font-semibold text-amber-300">Backend Not Connected</div>
                    <div className="text-zinc-700 dark:text-zinc-300">{backendError}</div>
                    <div className="text-[11px] text-zinc-500">
                      Current API target: <span className="font-mono">{getApiBaseUrl() || `${window.location.origin} (same-origin)`}</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={connectLocalBackend}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    Connect Local Backend (127.0.0.1:8787)
                  </button>
                  <button
                    onClick={refreshData}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                  <button
                    onClick={() => setNav("settings")}
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Settings
                  </button>
                </div>
              </div>
            </div>
          )}

          {nav === "overview" && (
            <OverviewPage
              data={overview}
              loading={loading}
              onLaunchTemplate={launchTemplate}
              onOpenTask={openTask}
              onNavigate={setNav}
            />
          )}

          {nav === "lead-scraper" && (
            <LeadScraperPage
              onOpenSettings={() => setNav("settings")}
              onOpenChannels={() => setNav("channels")}
              onOpenSavedLeads={() => setNav("reports")}
              onSavedLeadReport={refreshData}
            />
          )}

          {nav === "social-ai" && <SocialAiPage />}

          {nav === "competitor-research" && (
            <CompetitorResearchPage
              channels={channels}
              initialDraft={draft}
              activeBundle={activeBundle}
              onSelectBundle={setActiveBundle}
              onCompleted={refreshData}
            />
          )}

          {nav === "history" && (
            <HistoryReportsPage
              mode="history"
              onOpenTask={openTask}
              onContinueQuery={(q, chs) =>
                launchTemplate({ query: q, mode: "competitor", channels: chs, nav: "competitor-research" })
              }
            />
          )}

          {nav === "reports" && (
            <HistoryReportsPage
              mode="reports"
              onOpenTask={openTask}
              onContinueQuery={(q, chs) =>
                launchTemplate({ query: q, mode: "competitor", channels: chs, nav: "competitor-research" })
              }
            />
          )}

          {nav === "channels" && (
            <ChannelsPage
              channels={channels}
              browser={browser}
              version={version}
              tools={tools}
              onUpdated={refreshData}
            />
          )}

          {nav === "settings" && <SettingsPage theme={theme} onToggleTheme={setTheme} />}
        </main>
      </div>
    </div>
  );
}
