import React, { useEffect, useState } from "react";
import { AlertCircle, GitBranch, Globe, Layers, Loader2, Play, Sparkles, Youtube } from "lucide-react";
import { api, apiUrl } from "../api";
import type { ChannelInfo, NavSection, ResearchDepth, ResearchMode, ResearchTaskBundle } from "../types";
import { ResearchResultsView } from "./ResearchResultsView";
import { ChannelStatusBadge } from "./StatusBadge";

const SECTION_PRESETS: Record<
  string,
  {
    title: string;
    subtitle: string;
    defaultMode: ResearchMode;
    defaultDepth: ResearchDepth;
    defaultChannels: string[];
    placeholder: string;
  }
> = {
  "new-research": {
    title: "New Research Workspace",
    subtitle: "Run multi-channel research with live Agent Reach execution and grounded synthesis.",
    defaultMode: "general",
    defaultDepth: "standard",
    defaultChannels: ["web", "youtube", "github"],
    placeholder:
      "Analyse the top AI marketing agencies and identify their services, positioning, target audience, content strategies and competitive advantages.",
  },
  "deep-research": {
    title: "Deep Research Pipeline",
    subtitle: "Multi-step discovery, full-page extraction, transcript/repo inspection, and structured report generation.",
    defaultMode: "deep",
    defaultDepth: "deep",
    defaultChannels: ["web", "youtube", "github", "v2ex"],
    placeholder: "Research the conversational AI market in India.",
  },
  "social-research": {
    title: "Social Media & Pain Point Research",
    subtitle: "Explore discussions, competitor positioning, and customer pain points across Reddit, Instagram, LinkedIn, and V2EX.",
    defaultMode: "pain_points",
    defaultDepth: "standard",
    defaultChannels: ["reddit", "web", "v2ex"],
    placeholder: "Problems businesses face with digital marketing agencies",
  },
  "youtube-research": {
    title: "YouTube Research",
    subtitle: "Search YouTube videos, inspect channels, and extract manual or auto-generated subtitles.",
    defaultMode: "youtube",
    defaultDepth: "deep",
    defaultChannels: ["youtube"],
    placeholder: "AI marketing automation workflow tutorial",
  },
  "github-research": {
    title: "GitHub Research",
    subtitle: "Discover repositories, read READMEs, compare stars/languages, and evaluate open-source ecosystems.",
    defaultMode: "github",
    defaultDepth: "deep",
    defaultChannels: ["github"],
    placeholder: "autonomous AI marketing agent",
  },
  "web-research": {
    title: "Web Research",
    subtitle: "Semantic web search via Exa and clean full-page extraction via Jina/Exa.",
    defaultMode: "web",
    defaultDepth: "standard",
    defaultChannels: ["web"],
    placeholder: "B2B SaaS demand generation benchmarks 2026",
  },
};

export function ResearchWorkspace({
  section,
  channels,
  initialDraft,
  activeBundle,
  onSelectBundle,
  onCompleted,
}: {
  section: NavSection;
  channels: ChannelInfo[];
  initialDraft: { query: string; mode: ResearchMode; channels: string[]; nonce: number } | null;
  activeBundle: ResearchTaskBundle | null;
  onSelectBundle: (b: ResearchTaskBundle | null) => void;
  onCompleted: () => void;
}) {
  const preset = SECTION_PRESETS[section] || SECTION_PRESETS["new-research"];

  const [query, setQuery] = useState(initialDraft?.query || "");
  const [mode, setMode] = useState<ResearchMode>(initialDraft?.mode || preset.defaultMode);
  const [depth, setDepth] = useState<ResearchDepth>(preset.defaultDepth);
  const [selectedChannels, setSelectedChannels] = useState<string[]>(
    initialDraft?.channels || preset.defaultChannels
  );
  const [maxResults, setMaxResults] = useState(5);
  const [targetUrl, setTargetUrl] = useState("");
  const [allowFallback, setAllowFallback] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [directInput, setDirectInput] = useState("");
  const [directLoading, setDirectLoading] = useState(false);
  const [directOutput, setDirectOutput] = useState<string | null>(null);

  useEffect(() => {
    setMode(preset.defaultMode);
    setDepth(preset.defaultDepth);
    setSelectedChannels(preset.defaultChannels);
    setDirectOutput(null);
  }, [section]);

  useEffect(() => {
    if (initialDraft) {
      setQuery(initialDraft.query);
      setMode(initialDraft.mode);
      setSelectedChannels(initialDraft.channels);
    }
  }, [initialDraft?.nonce]);

  // Subscribe to SSE when a task is active & running
  useEffect(() => {
    const taskId = activeBundle?.task.id;
    const status = activeBundle?.task.status;
    if (!taskId || status === "completed" || status === "failed") return;

    const es = new EventSource(apiUrl(`/api/research/${encodeURIComponent(taskId)}/events`));
    es.onmessage = async (msg) => {
      try {
        const payload = JSON.parse(msg.data);
        if (payload.type === "snapshot" && payload.bundle) {
          onSelectBundle(payload.bundle);
        } else if (payload.type === "task_update" || payload.type === "step_update") {
          const fresh = await api.getResearch(taskId);
          onSelectBundle(fresh);
        } else if (payload.type === "done" || payload.type === "error") {
          const fresh = await api.getResearch(taskId);
          onSelectBundle(fresh);
          onCompleted();
          es.close();
        }
      } catch {
        // Ignore malformed SSE keepalive frames
      }
    };
    es.onerror = () => {
      es.close();
    };
    return () => es.close();
  }, [activeBundle?.task.id, activeBundle?.task.status]);

  const supportedChannels = channels.filter((c) => c.supported_in_app);
  const problematicSelected = supportedChannels.filter(
    (c) => selectedChannels.includes(c.channel) && c.status_label !== "Connected"
  );
  const workingSelected = supportedChannels.filter(
    (c) => selectedChannels.includes(c.channel) && c.status_label === "Connected"
  );

  const toggleChannel = (ch: string) => {
    setSelectedChannels((prev) =>
      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
    );
  };

  const launchResearch = async (overrideChannels?: string[]) => {
    const chList = overrideChannels || selectedChannels;
    if (!query.trim()) {
      setError("Please enter a research topic or question.");
      return;
    }
    if (chList.length === 0) {
      setError("Select at least one research channel.");
      return;
    }
    setError(null);
    setStarting(true);
    try {
      const res = await api.startResearch({
        query: query.trim(),
        mode,
        depth,
        channels: chList,
        max_results: maxResults,
        allow_public_fallback: allowFallback,
        target_url: targetUrl.trim() || undefined,
      });
      if (res.bundle) {
        onSelectBundle(res.bundle);
        onCompleted();
      } else {
        const bundle = await api.getResearch(res.task_id);
        onSelectBundle(bundle);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  const handleDirectInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directInput.trim()) return;
    setDirectLoading(true);
    setDirectOutput(null);
    try {
      let res: any;
      if (section === "youtube-research") {
        res = await api.fetchYouTubeSubtitle(directInput.trim());
      } else if (section === "github-research") {
        res = await api.fetchGitHubRepo(directInput.trim());
      } else {
        res = await api.fetchWebPage(directInput.trim());
      }
      const items = res?.items || [];
      setDirectOutput(
        items.map((i: any) => `# ${i.title || ""}\n${i.url || ""}\n\n${i.text || ""}`).join("\n\n---\n\n") ||
          "No content returned."
      );
    } catch (err: any) {
      setDirectOutput(`Error: ${err.message}`);
    } finally {
      setDirectLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">{preset.title}</h1>
            <p className="mt-0.5 text-xs text-zinc-500">{preset.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "general", label: "General" },
                { id: "competitor", label: "Competitor" },
                { id: "pain_points", label: "Pain Points" },
                { id: "deep", label: "Deep" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                  mode === m.id
                    ? "bg-indigo-600 text-white"
                    : "border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <textarea
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={preset.placeholder}
            className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-indigo-500"
          />

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-500">Research Depth</label>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 p-1">
                {(["quick", "standard", "deep"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDepth(d)}
                    className={`rounded-md py-1.5 text-xs font-medium capitalize ${
                      depth === d
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                Max Results per Channel ({maxResults})
              </label>
              <input
                type="range"
                min={2}
                max={12}
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value))}
                className="mt-2 w-full accent-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                Optional Target URL (Competitor / Profile / Repo)
              </label>
              <input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Selectable Channel Cards */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Select Research Channels</span>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                <input
                  type="checkbox"
                  checked={allowFallback}
                  onChange={(e) => setAllowFallback(e.target.checked)}
                  className="accent-indigo-500"
                />
                Allow public-web fallback for login-gated / blocked channels
              </label>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {supportedChannels.map((ch) => {
                const selected = selectedChannels.includes(ch.channel);
                return (
                  <button
                    key={ch.channel}
                    type="button"
                    onClick={() => toggleChannel(ch.channel)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-500/10"
                        : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{ch.label}</span>
                      <ChannelStatusBadge status={ch.status_label} />
                    </div>
                    <div className="mt-1.5 truncate text-[11px] text-zinc-500">
                      {ch.problems[0] || ch.actions.map((a) => a.name).join(", ") || ch.level}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Warning for unavailable / login-required channels */}
          {problematicSelected.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="flex-1 space-y-1">
                  <div className="font-semibold text-amber-300">
                    Some selected channels are not natively connected:
                  </div>
                  <div className="text-zinc-700 dark:text-zinc-300">
                    {problematicSelected
                      .map((c) => `${c.label} (${c.status_label})`)
                      .join(", ")}
                    .{" "}
                    {allowFallback
                      ? "Public-web search fallback will be used where available, and limitations will be disclosed."
                      : "These channels will fail unless authenticated or public-web fallback is enabled."}
                  </div>
                  {workingSelected.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = workingSelected.map((c) => c.channel);
                        setSelectedChannels(next);
                        launchResearch(next);
                      }}
                      className="mt-1 inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/25"
                    >
                      Continue with working channels only ({workingSelected.map((c) => c.label).join(", ")})
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="text-[11px] text-zinc-500">
              <Layers className="mr-1 inline h-3.5 w-3.5" />
              Executes allowlisted <code className="font-mono">agent-reach</code> commands and stores results in SQLite.
            </div>
            <button
              type="button"
              disabled={starting}
              onClick={() => launchResearch()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Start Research
            </button>
          </div>
        </div>
      </div>

      {/* Specialized Direct Extractor Tool for YouTube / GitHub / Web */}
      {(section === "youtube-research" || section === "github-research" || section === "web-research") && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {section === "youtube-research" && <Youtube className="h-4 w-4 text-rose-400" />}
            {section === "github-research" && <GitBranch className="h-4 w-4 text-indigo-400" />}
            {section === "web-research" && <Globe className="h-4 w-4 text-emerald-400" />}
            {section === "youtube-research"
              ? "Direct YouTube Subtitle / Transcript Extractor"
              : section === "github-research"
                ? "Direct GitHub Repository Inspector"
                : "Direct Web Page Extractor"}
          </div>
          <form onSubmit={handleDirectInspect} className="mt-3 flex gap-2">
            <input
              value={directInput}
              onChange={(e) => setDirectInput(e.target.value)}
              placeholder={
                section === "youtube-research"
                  ? "Paste YouTube video URL or ID..."
                  : section === "github-research"
                    ? "Enter owner/repo (e.g. Panniantong/Agent-Reach) or GitHub URL..."
                    : "Paste any https:// URL to extract clean readable text..."
              }
              className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={directLoading || !directInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-50"
            >
              {directLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Extract
            </button>
          </form>
          {directOutput && (
            <pre className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 font-sans text-xs text-zinc-700 dark:text-zinc-300">
              {directOutput}
            </pre>
          )}
        </div>
      )}

      {/* Results Viewer */}
      {activeBundle && (
        <ResearchResultsView
          bundle={activeBundle}
          onRefreshBundle={(b) => onSelectBundle(b)}
          onFollowUp={(nextQ) => {
            setQuery(nextQ);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}
