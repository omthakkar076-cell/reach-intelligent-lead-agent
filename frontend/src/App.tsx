import React, { useEffect, useState } from "react";
import { AlertTriangle, Moon, Plug, RefreshCw, Sun } from "lucide-react";
import { api, getApiBaseUrl, setApiBaseUrl } from "./api";
import { ChannelsPage } from "./components/ChannelsPage";
import { HistoryReportsPage } from "./components/HistoryReportsPage";
import { LeadScraperPage } from "./components/LeadScraperPage";
import { OverviewPage } from "./components/OverviewPage";
import { ResearchWorkspace } from "./components/ResearchWorkspace";
import { SettingsPage } from "./components/SettingsPage";
import { Sidebar } from "./components/Sidebar";
import { SocialAiPage } from "./components/SocialAiPage";
import type { ChannelInfo, NavSection, OverviewResponse, ResearchMode, ResearchTaskBundle } from "./types";

export default function App() {
  const [nav, setNav] = useState<NavSection>(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "social-ai" || tab === "channels" || tab === "overview" || tab === "settings") {
        return tab;
      }
    }
    return "overview";
  });
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    return (localStorage.getItem("reach_theme") as "dark" | "light") || "dark";
  });

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [browser, setBrowser] = useState<Record<string, any>>({});
  const [version, setVersion] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<"local" | "vercel-cloud">("local");
  const [tools, setTools] = useState<Array<{ tool: string; version?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [activeBundle, setActiveBundle] = useState<ResearchTaskBundle | null>(null);
  const [draft, setDraft] = useState<{ query: string; mode: ResearchMode; channels: string[]; nonce: number } | null>(null);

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
      const [ov, ch] = await Promise.all([api.getOverview(), api.getChannels()]);
      setOverview(ov);
      setRuntime(ov.runtime === "vercel-cloud" ? "vercel-cloud" : "local");
      setChannels(ch.channels);
      setBrowser(ch.browser);
      setVersion(ch.version);
      setTools(ch.tools);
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
      setNav("new-research");
    } catch (err: any) {
      setBackendError(err?.message || "Failed to load research task.");
    }
  };

  const launchTemplate = (opts: { query: string; mode: ResearchMode; channels: string[]; nav: NavSection }) => {
    setDraft({ query: opts.query, mode: opts.mode, channels: opts.channels, nonce: Date.now() });
    setActiveBundle(null);
    setNav(opts.nav);
  };

  const isResearchSection =
    nav === "new-research" ||
    nav === "deep-research" ||
    nav === "social-research" ||
    nav === "youtube-research" ||
    nav === "github-research" ||
    nav === "web-research";

  return (
    <div className="flex min-h-screen bg-zinc-100 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Sidebar
        active={nav}
        onSelect={(id) => setNav(id)}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 bg-white/70 dark:bg-zinc-950/80 px-6 backdrop-blur">
          <div className="text-xs text-zinc-500">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">Reach Intelligence</span>
            <span className="mx-2">/</span>
            <span className="capitalize">{nav.replace("-", " ")}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400 sm:inline-flex">
              {runtime === "vercel-cloud"
                ? "Vercel Cloud · Public + AI"
                : `Localhost Engine · Agent Reach ${version || "1.6.2"}`}
            </span>
            <button
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title="Toggle theme"
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-1.5 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6">
          {backendError && (
            <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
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
            <LeadScraperPage onOpenSettings={() => setNav("settings")} onOpenChannels={() => setNav("channels")} />
          )}

          {nav === "social-ai" && <SocialAiPage />}

          {isResearchSection && (
            <ResearchWorkspace
              section={nav}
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
                launchTemplate({ query: q, mode: "general", channels: chs, nav: "new-research" })
              }
            />
          )}

          {nav === "reports" && (
            <HistoryReportsPage
              mode="reports"
              onOpenTask={openTask}
              onContinueQuery={(q, chs) =>
                launchTemplate({ query: q, mode: "general", channels: chs, nav: "new-research" })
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
