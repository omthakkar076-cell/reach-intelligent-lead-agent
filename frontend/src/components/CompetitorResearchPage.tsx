import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  GitBranch,
  Globe,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Radar,
  Sparkles,
  Trash2,
  Youtube,
} from "lucide-react";
import { api, apiUrl } from "../api";
import type { ChannelInfo, ResearchDepth, ResearchMode, ResearchTaskBundle } from "../types";
import { ResearchResultsView } from "./ResearchResultsView";
import { ChannelStatusBadge } from "./StatusBadge";

const MAX_COMPETITORS = 10;

interface CompetitorEntry {
  id: string;
  name: string;
  url: string;
}

const RESEARCH_TYPES: Array<{
  id: "positioning" | "web" | "social" | "youtube" | "github" | "deep";
  label: string;
  desc: string;
  channels: string[];
  mode: ResearchMode;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "positioning",
    label: "Competitor Positioning",
    desc: "Services, offers, pricing tiers & key differentiators",
    channels: ["web"],
    mode: "competitor",
    icon: Building2,
  },
  {
    id: "web",
    label: "Web & Funnel Audit",
    desc: "Landing pages, copy, SEO angles & messaging",
    channels: ["web"],
    mode: "web",
    icon: Globe,
  },
  {
    id: "social",
    label: "Social & Pain Points",
    desc: "Audience complaints, Reddit discussions & social signals",
    channels: ["reddit", "instagram", "linkedin"],
    mode: "pain_points",
    icon: MessageSquare,
  },
  {
    id: "youtube",
    label: "YouTube Strategy",
    desc: "Video topics, channels & content opportunities",
    channels: ["youtube"],
    mode: "youtube",
    icon: Youtube,
  },
  {
    id: "github",
    label: "GitHub & Tech Stack",
    desc: "Open-source repositories, stars & engineering activity",
    channels: ["github"],
    mode: "github",
    icon: GitBranch,
  },
  {
    id: "deep",
    label: "Deep Market Synthesis",
    desc: "Cross-channel comparative breakdown & strategic gaps",
    channels: ["web", "youtube", "github"],
    mode: "deep",
    icon: Layers,
  },
];

export function CompetitorResearchPage({
  channels,
  initialDraft,
  activeBundle,
  onSelectBundle,
  onCompleted,
}: {
  channels: ChannelInfo[];
  initialDraft: {
    query: string;
    mode: ResearchMode;
    channels: string[];
    competitors?: string[];
    researchTypes?: string[];
    nonce: number;
  } | null;
  activeBundle: ResearchTaskBundle | null;
  onSelectBundle: (b: ResearchTaskBundle | null) => void;
  onCompleted: () => void;
}) {
  const [competitors, setCompetitors] = useState<CompetitorEntry[]>([
    { id: "c1", name: "", url: "" },
  ]);
  const [compNameInput, setCompNameInput] = useState("");
  const [compUrlInput, setCompUrlInput] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [showBulkPaste, setShowBulkPaste] = useState(false);

  const [selectedTypes, setSelectedTypes] = useState<string[]>(["positioning", "web", "social"]);
  const [focusPrompt, setFocusPrompt] = useState(initialDraft?.query || "");
  const [depth, setDepth] = useState<ResearchDepth>("standard");
  const [maxResults, setMaxResults] = useState(6);
  const [allowFallback, setAllowFallback] = useState(true);

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [directTarget, setDirectTarget] = useState("");
  const [directTool, setDirectTool] = useState<"web" | "youtube" | "github">("web");
  const [directLoading, setDirectLoading] = useState(false);
  const [directOutput, setDirectOutput] = useState<string | null>(null);

  useEffect(() => {
    if (initialDraft) {
      setFocusPrompt(initialDraft.query);
      if (initialDraft.competitors?.length) {
        setCompetitors(
          initialDraft.competitors.slice(0, MAX_COMPETITORS).map((c, idx) => ({
            id: `draft_${idx}_${Date.now()}`,
            name: c,
            url: c.startsWith("http") ? c : "",
          }))
        );
      }
      if (initialDraft.researchTypes?.length) {
        setSelectedTypes(initialDraft.researchTypes);
      } else if (initialDraft.channels?.length) {
        const mapped: string[] = ["positioning"];
        if (initialDraft.channels.includes("youtube")) mapped.push("youtube");
        if (initialDraft.channels.includes("github")) mapped.push("github");
        if (initialDraft.channels.includes("reddit") || initialDraft.channels.includes("instagram")) mapped.push("social");
        if (initialDraft.mode === "deep") mapped.push("deep");
        setSelectedTypes(Array.from(new Set(mapped)));
      }
    }
  }, [initialDraft?.nonce]);

  // Subscribe to SSE progress when local task is active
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
      } catch {}
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [activeBundle?.task.id, activeBundle?.task.status]);

  const activeCompetitors = competitors.filter((c) => c.name.trim() || c.url.trim());

  const handleAddCompetitor = () => {
    const name = compNameInput.trim();
    const url = compUrlInput.trim();
    if (!name && !url) return;
    if (activeCompetitors.length >= MAX_COMPETITORS) {
      setError(`Maximum ${MAX_COMPETITORS} competitors allowed per research run.`);
      return;
    }
    setError(null);
    const cleanList = activeCompetitors.concat({
      id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name || url,
      url,
    });
    setCompetitors(cleanList.slice(0, MAX_COMPETITORS));
    setCompNameInput("");
    setCompUrlInput("");
  };

  const handleBulkImport = () => {
    const tokens = bulkInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!tokens.length) return;
    const merged = [...activeCompetitors];
    for (const tok of tokens) {
      if (merged.length >= MAX_COMPETITORS) break;
      const isUrl = /^https?:\/\//i.test(tok) || /\.[a-z]{2,}$/i.test(tok);
      merged.push({
        id: `bulk_${merged.length}_${Date.now()}`,
        name: tok,
        url: isUrl ? (tok.startsWith("http") ? tok : `https://${tok}`) : "",
      });
    }
    setCompetitors(merged.slice(0, MAX_COMPETITORS));
    setBulkInput("");
    setShowBulkPaste(false);
    setError(tokens.length > MAX_COMPETITORS ? `Loaded the first ${MAX_COMPETITORS} competitors (maximum allowed).` : null);
  };

  const removeCompetitor = (id: string) => {
    const next = competitors.filter((c) => c.id !== id);
    setCompetitors(next.length ? next : [{ id: "c1", name: "", url: "" }]);
  };

  const toggleResearchType = (id: string) => {
    setSelectedTypes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Derive channels & mode from selected research modules
  const derivedChannels = Array.from(
    new Set(
      RESEARCH_TYPES.filter((t) => selectedTypes.includes(t.id)).flatMap((t) => t.channels)
    )
  );
  const effectiveChannels = derivedChannels.length ? derivedChannels : ["web"];
  const effectiveMode: ResearchMode = selectedTypes.includes("deep")
    ? "deep"
    : selectedTypes.includes("youtube") && selectedTypes.length === 1
      ? "youtube"
      : selectedTypes.includes("github") && selectedTypes.length === 1
        ? "github"
        : selectedTypes.includes("social") && !selectedTypes.includes("positioning")
          ? "pain_points"
          : "competitor";

  const supportedChannels = channels.filter((c) => c.supported_in_app);
  const unavailableSelected = supportedChannels.filter(
    (c) => effectiveChannels.includes(c.channel) && c.status_label !== "Connected"
  );

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = [...activeCompetitors];
    if (compNameInput.trim() || compUrlInput.trim()) {
      if (list.length < MAX_COMPETITORS) {
        list.push({
          id: `inline_${Date.now()}`,
          name: compNameInput.trim() || compUrlInput.trim(),
          url: compUrlInput.trim(),
        });
        setCompetitors(list);
        setCompNameInput("");
        setCompUrlInput("");
      }
    }

    if (list.length === 0 && !focusPrompt.trim()) {
      setError("Add at least 1 competitor (up to 10) or enter a research angle.");
      return;
    }
    if (selectedTypes.length === 0) {
      setError("Select at least one research type to run.");
      return;
    }

    setError(null);
    setStarting(true);

    const compNames = list.map((c) => (c.url ? `${c.name} (${c.url})` : c.name)).join(", ");
    const typeLabels = RESEARCH_TYPES.filter((t) => selectedTypes.includes(t.id))
      .map((t) => t.label)
      .join(", ");

    const composedQuery = list.length
      ? `Competitor Research [${typeLabels}] on: ${compNames}.${focusPrompt.trim() ? ` Focus: ${focusPrompt.trim()}` : " Analyze positioning, offers, content strategy, customer pain points, and differentiation opportunities."}`
      : focusPrompt.trim();

    const firstUrl = list.find((c) => /^https?:\/\//i.test(c.url))?.url;

    try {
      const created = await api.startResearch({
        query: composedQuery.slice(0, 990),
        mode: effectiveMode,
        depth: selectedTypes.includes("deep") ? "deep" : depth,
        channels: effectiveChannels,
        max_results: maxResults,
        allow_public_fallback: allowFallback,
        target_url: firstUrl,
      });
      if (created.bundle) {
        onSelectBundle(created.bundle);
        onCompleted();
      } else {
        const bundle = await api.getResearch(created.task_id);
        onSelectBundle(bundle);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to launch competitor research.");
    } finally {
      setStarting(false);
    }
  };

  const handleDirectInspect = async () => {
    if (!directTarget.trim()) return;
    setDirectLoading(true);
    setDirectOutput(null);
    setError(null);
    try {
      const data =
        directTool === "youtube"
          ? await api.fetchYouTubeSubtitle(directTarget.trim())
          : directTool === "github"
            ? await api.fetchGitHubRepo(directTarget.trim())
            : await api.fetchWebPage(directTarget.trim());
      setDirectOutput(JSON.stringify(data, null, 2));
    } catch (err: any) {
      setError(err?.message || "Quick lookup failed.");
    } finally {
      setDirectLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/75 p-6 shadow-sm">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-400">
              <Radar className="h-3 w-3" />
              Unified Competitor Intelligence
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Competitor Research Studio
            </h1>
            <p className="text-xs text-zinc-500 max-w-2xl">
              Add up to {MAX_COMPETITORS} competitors, pick the exact research dimensions you want (Web, Social, YouTube, GitHub, Deep Synthesis), and generate cited insights in one workflow.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {activeCompetitors.length} / {MAX_COMPETITORS} Competitors
            </span>
            {activeBundle && (
              <button
                type="button"
                onClick={() => onSelectBundle(null)}
                className="rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                + New Analysis
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Builder Form */}
      <form
        onSubmit={handleRunResearch}
        className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/75 p-6 shadow-sm space-y-6"
      >
        {/* Step 1: Enter up to 10 Competitors */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                Step 1 · Add Competitors (Max {MAX_COMPETITORS})
              </span>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Enter brand names, websites, or handles. We automatically build cross-channel queries for every competitor listed.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBulkPaste((v) => !v)}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                {showBulkPaste ? "Close Paste Box" : "Paste Multiple"}
              </button>
              {activeCompetitors.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCompetitors([{ id: "c1", name: "", url: "" }])}
                  className="text-[11px] text-zinc-500 hover:text-rose-400"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {showBulkPaste && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 space-y-2">
              <textarea
                rows={2}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder="Paste up to 10 competitor names or domains separated by commas or new lines (e.g. hubspot.com, pipedrive.com, apollo.io)"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleBulkImport}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Add Competitors from List
              </button>
            </div>
          )}

          {/* Add Single Competitor Row */}
          <div className="grid gap-2.5 sm:grid-cols-12">
            <input
              value={compNameInput}
              onChange={(e) => setCompNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCompetitor();
                }
              }}
              disabled={activeCompetitors.length >= MAX_COMPETITORS}
              placeholder={
                activeCompetitors.length >= MAX_COMPETITORS
                  ? "Maximum 10 competitors reached"
                  : "Competitor name (e.g. HubSpot, Notion, Zoho CRM)"
              }
              className="sm:col-span-5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500 disabled:opacity-50"
            />
            <input
              value={compUrlInput}
              onChange={(e) => setCompUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCompetitor();
                }
              }}
              disabled={activeCompetitors.length >= MAX_COMPETITORS}
              placeholder="Optional URL / YouTube / GitHub handle (e.g. https://hubspot.com)"
              className="sm:col-span-5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={handleAddCompetitor}
              disabled={activeCompetitors.length >= MAX_COMPETITORS || (!compNameInput.trim() && !compUrlInput.trim())}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-3 py-2.5 text-xs font-medium text-white dark:text-zinc-950 hover:opacity-90 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add ({activeCompetitors.length}/{MAX_COMPETITORS})
            </button>
          </div>

          {/* Competitor Pills */}
          {activeCompetitors.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {activeCompetitors.map((comp, idx) => (
                <div
                  key={comp.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs"
                >
                  <span className="font-mono text-[10px] text-indigo-400">#{idx + 1}</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">{comp.name}</span>
                  {comp.url && (
                    <span className="max-w-[160px] truncate text-[11px] text-zinc-500">{comp.url}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeCompetitor(comp.id)}
                    className="rounded p-0.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                    title="Remove competitor"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step 2: Select Which Research to Run */}
        <div className="space-y-3 border-t border-zinc-200/80 dark:border-zinc-800/80 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                Step 2 · Choose Research Dimensions
              </span>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Pick one or combine multiple channels for a unified competitor dossier.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {supportedChannels
                .filter((c) => effectiveChannels.includes(c.channel))
                .map((c) => (
                  <span
                    key={c.channel}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 text-[10px]"
                  >
                    <span className="font-medium">{c.label}</span>
                    <ChannelStatusBadge status={c.status_label} />
                  </span>
                ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {RESEARCH_TYPES.map((rt) => {
              const Icon = rt.icon;
              const active = selectedTypes.includes(rt.id);
              return (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => toggleResearchType(rt.id)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    active
                      ? "border-indigo-500/60 bg-indigo-500/10 ring-1 ring-indigo-500/20"
                      : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/60 hover:border-zinc-300 dark:hover:border-zinc-700"
                  }`}
                >
                  <div
                    className={`mt-0.5 rounded-lg p-2 ${
                      active ? "bg-indigo-500 text-white" : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{rt.label}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-400" />}
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-500 leading-snug">{rt.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Focus Angle & Execution Controls */}
        <div className="space-y-4 border-t border-zinc-200/80 dark:border-zinc-800/80 pt-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Research Focus / Specific Question (Optional)
            </label>
            <textarea
              rows={2}
              value={focusPrompt}
              onChange={(e) => setFocusPrompt(e.target.value)}
              placeholder="e.g. Compare their pricing models, AI automation features, content hooks, and what customers complain about most."
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-500">Research Depth</label>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-1">
                {(["quick", "standard", "deep"] as ResearchDepth[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDepth(d)}
                    className={`rounded-lg py-1.5 text-xs font-medium capitalize transition ${
                      depth === d ? "bg-indigo-600 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-500">Results Per Source ({maxResults})</label>
              <input
                type="range"
                min={3}
                max={15}
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value))}
                className="mt-2.5 w-full accent-indigo-500"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={allowFallback}
                  onChange={(e) => setAllowFallback(e.target.checked)}
                  className="accent-indigo-500"
                />
                Use public-web fallback if social channel needs login
              </label>
            </div>
          </div>

          {unavailableSelected.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <span className="font-medium">
                  Note on {unavailableSelected.map((c) => c.label).join(", ")}:
                </span>{" "}
                Native session requires login or is partially working.{" "}
                {allowFallback
                  ? "Public-web fallback will automatically surface indexed pages & discussions."
                  : "Unconnected channels will be skipped transparently."}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500">
              Results automatically save to <strong>Research History</strong> & <strong>Saved Reports</strong>.
            </span>
            <button
              type="submit"
              disabled={starting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:opacity-95 disabled:opacity-50"
            >
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Run Competitor Research
            </button>
          </div>
        </div>
      </form>

      {/* Optional Direct URL / Video / Repo Inspector */}
      <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            Quick Competitor Inspector:
          </span>
          <select
            value={directTool}
            onChange={(e) => setDirectTool(e.target.value as "web" | "youtube" | "github")}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
          >
            <option value="web">Read Website URL</option>
            <option value="youtube">Extract YouTube Subtitle</option>
            <option value="github">Read GitHub Repo</option>
          </select>
          <input
            value={directTarget}
            onChange={(e) => setDirectTarget(e.target.value)}
            placeholder={
              directTool === "youtube"
                ? "Paste YouTube URL or video ID..."
                : directTool === "github"
                  ? "owner/repo or GitHub URL..."
                  : "Paste competitor landing page URL..."
            }
            className="min-w-[240px] flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={handleDirectInspect}
            disabled={directLoading || !directTarget.trim()}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            {directLoading ? "Reading..." : "Inspect"}
          </button>
        </div>
        {directOutput && (
          <pre className="mt-3 max-h-56 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
            {directOutput}
          </pre>
        )}
      </div>

      {/* Live Execution & Tabbed Research Results */}
      {activeBundle && (
        <ResearchResultsView
          bundle={activeBundle}
          onRefreshBundle={onSelectBundle}
          onFollowUp={(q) => {
            setFocusPrompt(q);
            onSelectBundle(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}
