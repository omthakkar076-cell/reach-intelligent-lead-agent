import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Loader2,
  Send,
  Sparkles,
  Youtube,
} from "lucide-react";
import { api, downloadBundleReport } from "../api";
import type { ResearchItem, ResearchTaskBundle } from "../types";
import { TaskStatusBadge } from "./StatusBadge";

type ResultTab = "overview" | "all" | "sources" | "insights" | "ai";

export function ResearchResultsView({
  bundle,
  onFollowUp,
  onRefreshBundle,
}: {
  bundle: ResearchTaskBundle;
  onFollowUp: (query: string) => void;
  onRefreshBundle: (updated: ResearchTaskBundle) => void;
}) {
  const [tab, setTab] = useState<ResultTab>("overview");
  const [copied, setCopied] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [toolLoading, setToolLoading] = useState<Record<number, boolean>>({});
  const [toolDetails, setToolDetails] = useState<Record<number, string>>({});

  const { task, steps, items, channel_runs, report, chat } = bundle;
  const isRunning = task.status === "queued" || task.status === "running";
  const failedRuns = channel_runs.filter((r) => r.status !== "success");
  const uniqueSources = Array.from(
    new Map(items.filter((i) => i.url).map((i) => [i.url!, i])).values()
  );
  const videos = items.filter((i) => i.channel === "youtube" || i.channel === "bilibili");
  const repos = items.filter((i) => i.channel === "github");

  const handleCopy = async () => {
    const text = report
      ? `# ${report.title}\n\n${report.summary}\n\n${report.key_findings.join("\n")}`
      : items.map((i) => `${i.title || ""} (${i.url || ""})\n${i.text || ""}`).join("\n\n");
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatSending) return;
    setChatSending(true);
    try {
      await api.sendAssistantMessage(task.id, chatInput.trim(), bundle);
      setChatInput("");
      const updated = await api.getResearch(task.id);
      onRefreshBundle(updated);
    } finally {
      setChatSending(false);
    }
  };

  const handleInspectItem = async (item: ResearchItem) => {
    if (!item.url) return;
    setToolLoading((s) => ({ ...s, [item.id]: true }));
    try {
      let data: any;
      if (item.channel === "youtube") {
        data = await api.fetchYouTubeSubtitle(item.url);
      } else if (item.channel === "github") {
        data = await api.fetchGitHubRepo(item.url);
      } else {
        data = await api.fetchWebPage(item.url);
      }
      const txt = (data?.items || []).map((x: any) => x.text || "").join("\n\n");
      setToolDetails((d) => ({ ...d, [item.id]: txt || "No additional text returned." }));
    } catch (err: any) {
      setToolDetails((d) => ({ ...d, [item.id]: `Error: ${err.message}` }));
    } finally {
      setToolLoading((s) => ({ ...s, [item.id]: false }));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} />
              <span className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                {task.mode} · {task.depth}
              </span>
              <span className="text-xs text-zinc-500">
                {items.length} retrieved item(s) · {uniqueSources.length} source URL(s)
              </span>
            </div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">{task.query}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              onClick={() => onFollowUp(`Follow-up on "${task.query}": `)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Follow-up Query
            </button>
            {report && (
              <div className="flex items-center gap-1">
                {(["md", "pdf", "json"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => downloadBundleReport(bundle, fmt)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <Download className="h-3 w-3" />
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Progress Timeline */}
        {(isRunning || steps.length > 0) && (
          <div className="mt-4 border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {task.current_step || "Processing..."}
              </span>
              <span className="font-mono text-zinc-500">{task.progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${task.progress}%` }}
              />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((st) => (
                <div
                  key={st.step_key}
                  className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">{st.title}</span>
                    <TaskStatusBadge status={st.status} />
                  </div>
                  {st.detail && <div className="mt-1 truncate text-[11px] text-zinc-500">{st.detail}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Limitations / Failed Channels Banner */}
      {(failedRuns.length > 0 || (report?.limitations?.length || 0) > 0) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-200">
          <div className="flex items-center gap-2 font-semibold text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            Research Limitations & Channel Notices
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
            {report?.limitations?.map((lim, idx) => <li key={idx}>{lim}</li>)}
            {!report?.limitations?.length &&
              failedRuns.map((r, idx) => (
                <li key={idx}>
                  <strong>{r.channel}</strong> ({r.action}): {r.error_message || r.limitation_note || r.status}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Main Tabbed Content */}
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap gap-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-1">
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "all", label: `All Results (${items.length})` },
                { id: "sources", label: `Sources (${uniqueSources.length})` },
                { id: "insights", label: `Insights (${report?.insights?.length || 0})` },
                { id: "ai", label: "AI Summary" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === t.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "overview" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Research Summary</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {report?.summary || (isRunning ? "Collecting results..." : "No summary generated.")}
                </p>
                {report && report.key_findings.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Source-Backed Key Findings
                    </h4>
                    <ul className="mt-2 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
                      {report.key_findings.map((f, idx) => (
                        <li key={idx} className="rounded-lg border border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950/50 p-3">
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {repos.length > 0 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <GitBranch className="h-4 w-4 text-indigo-400" />
                    GitHub Repositories ({repos.length})
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {repos.map((r) => (
                      <div key={r.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-xs">
                        <a href={r.url || "#"} target="_blank" rel="noreferrer" className="font-semibold text-indigo-400 hover:underline">
                          {r.title || r.url}
                        </a>
                        <p className="mt-1 line-clamp-3 text-zinc-600 dark:text-zinc-400">{r.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {videos.length > 0 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Youtube className="h-4 w-4 text-rose-400" />
                    Videos & Transcripts ({videos.length})
                  </div>
                  <div className="mt-3 space-y-2">
                    {videos.map((v) => (
                      <div key={v.id} className="flex items-start justify-between gap-3 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-xs">
                        <div>
                          <a href={v.url || "#"} target="_blank" rel="noreferrer" className="font-semibold text-zinc-900 hover:text-indigo-400 dark:text-zinc-100">
                            {v.title || v.url}
                          </a>
                          <div className="mt-0.5 text-zinc-500">{v.author || v.channel}</div>
                        </div>
                        {v.url && v.channel === "youtube" && (
                          <button
                            onClick={() => handleInspectItem(v)}
                            disabled={toolLoading[v.id]}
                            className="shrink-0 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            {toolLoading[v.id] ? "Loading..." : "Get Subtitles"}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "all" && (
            <div className="space-y-3">
              {items.length === 0 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-sm text-zinc-500">
                  No retrieved items yet.
                </div>
              )}
              {items.map((item, idx) => (
                <div key={item.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono font-medium text-indigo-400">
                          [{idx + 1}] {item.channel}/{item.action}
                        </span>
                        {item.backend && <span className="text-zinc-500">backend: {item.backend}</span>}
                        {item.author && <span className="text-zinc-500">by {item.author}</span>}
                      </div>
                      <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.title || "Untitled item"}
                      </h4>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.url && (
                        <button
                          onClick={() => handleInspectItem(item)}
                          disabled={toolLoading[item.id]}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          {toolLoading[item.id] && <Loader2 className="h-3 w-3 animate-spin" />}
                          {item.channel === "youtube" ? "Transcript" : "Extract Full"}
                        </button>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 py-1 text-[11px] text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  {item.text && (
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {item.text.slice(0, 1200)}
                      {item.text.length > 1200 ? "..." : ""}
                    </p>
                  )}
                  {toolDetails[item.id] && (
                    <div className="mt-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3 text-xs">
                      <div className="mb-1 font-semibold text-indigo-400">Extracted Content</div>
                      <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap font-sans text-zinc-700 dark:text-zinc-300">
                        {toolDetails[item.id]}
                      </pre>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === "sources" && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
              <div className="space-y-2">
                {uniqueSources.map((s, idx) => (
                  <div key={s.url} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                        [{idx + 1}] {s.title || s.url}
                      </div>
                      <div className="truncate text-zinc-500">{s.url}</div>
                    </div>
                    <a
                      href={s.url!}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-indigo-400 hover:underline"
                    >
                      Visit <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
                {uniqueSources.length === 0 && <div className="text-xs text-zinc-500">No source URLs recorded.</div>}
              </div>
            </div>
          )}

          {tab === "insights" && (
            <div className="space-y-3">
              {(report?.insights || []).map((ins, idx) => (
                <div key={idx} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ins.title}</h4>
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium uppercase text-indigo-400">
                      {ins.kind || "insight"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">{ins.detail}</p>
                </div>
              ))}
              {(!report?.insights || report.insights.length === 0) && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  No insights generated yet.
                </div>
              )}
            </div>
          )}

          {tab === "ai" && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <FileText className="h-4 w-4 text-indigo-400" />
                  Synthesis Report
                </div>
                <span className="text-[11px] text-zinc-500">{report?.ai_provider || "Pending"}</span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                {report?.ai_synthesis || "Synthesis will appear once data collection finishes."}
              </pre>
            </div>
          )}
        </div>

        {/* Embedded AI Research Assistant */}
        <div className="flex h-[560px] flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60">
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <Bot className="h-4 w-4 text-indigo-400" />
              AI Research Assistant
            </div>
            <span className="text-[11px] text-zinc-500">Grounded in {items.length} sources</span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {chat.length === 0 && (
              <div className="space-y-2 text-zinc-500">
                <p>Ask follow-up questions using your collected research as context:</p>
                {[
                  "What are the biggest opportunities?",
                  "What customer problems are repeated most frequently?",
                  "What content should we create based on this?",
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => setChatInput(q)}
                    className="block w-full rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-left text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {chat.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-lg p-3 ${
                  m.role === "user"
                    ? "ml-6 bg-indigo-500/15 text-zinc-900 dark:text-zinc-100"
                    : "mr-2 border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-zinc-700 dark:text-zinc-300"
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
                  <span>{m.role}</span>
                  {m.provider && <span>{m.provider}</span>}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSendChat} className="border-t border-zinc-200 dark:border-zinc-800 p-3">
            <div className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about findings, gaps, or strategy..."
                className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {chatSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
