import React, { useEffect, useState } from "react";
import { Download, ExternalLink, FileText, Play, Search, Trash2 } from "lucide-react";
import { api, downloadBundleReport } from "../api";
import type { ReportData } from "../types";
import { TaskStatusBadge } from "./StatusBadge";

export function HistoryReportsPage({
  mode,
  onOpenTask,
  onContinueQuery,
}: {
  mode: "history" | "reports";
  onOpenTask: (taskId: string) => void;
  onContinueQuery: (query: string, channels: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [tasks, setTasks] = useState<any[]>([]);
  const [reports, setReports] = useState<ReportData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (q = search) => {
    setLoading(true);
    setError(null);
    try {
      if (mode === "history") {
        const res = await api.getHistory(q);
        setTasks(res.tasks);
      } else {
        const res = await api.getReports(q);
        setReports(res.reports);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load data from backend.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load("");
  }, [mode]);

  const handleDeleteTask = async (id: string) => {
    await api.deleteHistory(id);
    load();
  };

  const handleDeleteReport = async (id: string) => {
    await api.deleteReport(id);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            {mode === "history" ? "Research History" : "Saved Reports"}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Stored locally in SQLite. Reopen, continue research, or export as Markdown, PDF, and JSON.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(search);
          }}
          className="flex gap-2"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Search
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-xs text-zinc-500">Loading...</div>
      ) : mode === "history" ? (
        <div className="space-y-2.5">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <TaskStatusBadge status={t.status} />
                  <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{t.query}</span>
                </div>
                <div className="text-[11px] text-zinc-500">
                  {t.channels.join(", ")} · {t.mode} ({t.depth}) · {t.created_at}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenTask(t.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open
                </button>
                <button
                  onClick={() => onContinueQuery(t.query, t.channels)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Play className="h-3 w-3" />
                  Continue
                </button>
                <button
                  onClick={() => handleDeleteTask(t.id)}
                  className="rounded-lg border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                  title="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {tasks.length === 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500">
              No research tasks found.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-indigo-400" />
                    <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{r.title}</h3>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">{r.summary}</p>
                  <div className="text-[11px] text-zinc-500">
                    {r.ai_provider} · {r.created_at}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => onOpenTask(r.task_id)}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Open Report
                  </button>
                  {(["md", "pdf", "json"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={async () => {
                        const b = await api.getResearch(r.task_id);
                        downloadBundleReport(b, fmt);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Download className="h-3 w-3" />
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                  <button
                    onClick={() => handleDeleteReport(r.id)}
                    className="rounded-lg border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                    title="Delete report"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {reports.length === 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500">
              No saved reports yet.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
