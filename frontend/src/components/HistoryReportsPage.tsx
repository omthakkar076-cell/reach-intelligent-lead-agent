import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Mail,
  Phone,
  Play,
  Radar,
  Search,
  ShieldCheck,
  Target,
  Trash2,
} from "lucide-react";
import { api, downloadBundleReport } from "../api";
import type { ReportData, SavedLeadReport, ScrapedLead } from "../types";
import { TaskStatusBadge } from "./StatusBadge";

function csvCell(val: string): string {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

function downloadLeadReportCsv(report: SavedLeadReport) {
  const headers = [
    "Company Name",
    "Heat Tier",
    "Fit Score",
    "Website Status",
    "Domain",
    "Website",
    "Emails",
    "Phones",
    "Verified Location",
    "Observed Gaps",
    "Source Engine",
  ];
  const rows = (report.leads || []).map((l: ScrapedLead) => [
    csvCell(l.company_name),
    csvCell((l.heat_tier || "warm").toUpperCase()),
    csvCell(`${l.fit_score}%`),
    csvCell(l.has_website === false ? "No Standalone Website" : "Verified Website"),
    csvCell(l.domain),
    csvCell(l.website),
    csvCell((l.emails || []).join("; ")),
    csvCell((l.phones || []).join("; ")),
    csvCell(l.verified_location || ""),
    csvCell((l.gaps || []).join(" | ")),
    csvCell(l.source_engine || ""),
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `saved-leads-${report.industry.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${report.id}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadLeadReportJson(report: SavedLeadReport) {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${report.id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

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
  const [reportTab, setReportTab] = useState<"all" | "leads_scraper" | "competitor_research">("all");
  const [tasks, setTasks] = useState<any[]>([]);
  const [reports, setReports] = useState<ReportData[]>([]);
  const [leadReports, setLeadReports] = useState<SavedLeadReport[]>([]);
  const [excludedCount, setExcludedCount] = useState(0);
  const [expandedLeadReportId, setExpandedLeadReportId] = useState<string | null>(null);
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
        const [res, leadRes] = await Promise.all([api.getReports(q), api.getLeadReports(q)]);
        setReports(res.reports);
        setLeadReports(leadRes.reports);
        setExcludedCount(leadRes.excluded_count || 0);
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

  const handleDeleteLeadReport = async (id: string) => {
    await api.deleteLeadReport(id);
    load();
  };

  const showLeads = reportTab === "all" || reportTab === "leads_scraper";
  const showResearch = reportTab === "all" || reportTab === "competitor_research";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/70 p-5 shadow-sm">
        <div>
          <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
            {mode === "history" ? "Research History" : "Saved Reports"}
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            {mode === "history"
              ? "Reopen past competitor & market research runs or continue a query."
              : "Includes Competitor Research reports and auto-saved Leads Scraper batches (auto-excluded from future lead scrapes)."}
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
              placeholder="Search reports..."
              className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Search
          </button>
        </form>
      </div>

      {mode === "reports" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-1.5 text-xs">
            <button
              type="button"
              onClick={() => setReportTab("all")}
              className={`rounded-xl px-3.5 py-1.5 font-medium transition ${
                reportTab === "all"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              All ({leadReports.length + reports.length})
            </button>
            <button
              type="button"
              onClick={() => setReportTab("leads_scraper")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-medium transition ${
                reportTab === "leads_scraper"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              Leads Scraper ({leadReports.length})
            </button>
            <button
              type="button"
              onClick={() => setReportTab("competitor_research")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-medium transition ${
                reportTab === "competitor_research"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              Competitor & Research ({reports.length})
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            {excludedCount} unique scraped lead(s) excluded from repeat scrapes
          </div>
        </div>
      )}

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
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-4"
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
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open
                </button>
                <button
                  onClick={() => onContinueQuery(t.query, t.channels)}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Play className="h-3 w-3" />
                  Continue
                </button>
                <button
                  onClick={() => handleDeleteTask(t.id)}
                  className="rounded-xl border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                  title="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {tasks.length === 0 && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500">
              No research tasks found.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Subsection 1: Leads Scraper Auto-Saved Reports */}
          {showLeads && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-emerald-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Leads Scraper — Auto-Saved Lead Reports
                </h2>
              </div>

              {leadReports.map((lr) => {
                const isExpanded = expandedLeadReportId === lr.id;
                return (
                  <div
                    key={lr.id}
                    className="rounded-2xl border border-emerald-500/25 bg-white dark:bg-zinc-900/70 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Target className="h-4 w-4 text-emerald-400" />
                          <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">{lr.title}</h3>
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                            {lr.total_leads} Leads
                          </span>
                          {lr.hot_leads > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">
                              <Flame className="h-2.5 w-2.5" />
                              {lr.hot_leads} Hot
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Filter: {lr.company_type || "all"} · Accuracy: {lr.accuracy_mode || "deep"} · {lr.engine_used} · {lr.created_at}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedLeadReportId(isExpanded ? null : lr.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          {isExpanded ? "Hide Leads" : `View ${lr.total_leads} Leads`}
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadLeadReportCsv(lr)}
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadLeadReportJson(lr)}
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="h-3 w-3" />
                          JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLeadReport(lr.id)}
                          className="rounded-xl border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                          title="Delete saved lead batch (keeps domain exclusion active)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/80">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-zinc-200 dark:border-zinc-800 text-[10px] uppercase text-zinc-500">
                            <tr>
                              <th className="px-3 py-2">Company</th>
                              <th className="px-3 py-2">Fit</th>
                              <th className="px-3 py-2">Contact Info</th>
                              <th className="px-3 py-2">Top Observed Gap</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                            {(lr.leads || []).map((lead, idx) => (
                              <tr key={`${lead.domain}-${idx}`} className="hover:bg-zinc-100/50 dark:hover:bg-zinc-900/50">
                                <td className="px-3 py-2.5">
                                  <div className="font-medium text-zinc-900 dark:text-zinc-100">{lead.company_name}</div>
                                  <a
                                    href={lead.website}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[11px] text-indigo-400 hover:underline"
                                  >
                                    {lead.domain}
                                  </a>
                                </td>
                                <td className="px-3 py-2.5 font-mono text-[11px]">
                                  <span
                                    className={
                                      lead.heat_tier === "hot"
                                        ? "text-rose-400 font-semibold"
                                        : lead.heat_tier === "warm"
                                          ? "text-amber-400"
                                          : "text-zinc-400"
                                    }
                                  >
                                    {(lead.heat_tier || "warm").toUpperCase()} · {lead.fit_score}%
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 space-y-0.5 text-[11px]">
                                  {lead.emails?.[0] && (
                                    <div className="flex items-center gap-1 text-emerald-400">
                                      <Mail className="h-3 w-3" />
                                      {lead.emails[0]}
                                    </div>
                                  )}
                                  {lead.phones?.[0] && (
                                    <div className="flex items-center gap-1 text-zinc-400">
                                      <Phone className="h-3 w-3" />
                                      {lead.phones[0]}
                                    </div>
                                  )}
                                  {!lead.emails?.length && !lead.phones?.length && (
                                    <span className="text-zinc-500">Social / URL only</span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-[11px] text-zinc-500 max-w-md">
                                  {lead.gaps?.[0] || lead.description || "Verified public business"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}

              {leadReports.length === 0 && (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  No saved Lead Scraper batches yet — every Lead Scraper run automatically saves here and excludes repeat leads.
                </div>
              )}
            </div>
          )}

          {/* Subsection 2: Competitor & Market Research Reports */}
          {showResearch && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-indigo-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Competitor & Market Research Reports
                </h2>
              </div>

              {reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/65 p-4 shadow-sm"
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
                        className="rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="h-3 w-3" />
                          {fmt.toUpperCase()}
                        </button>
                      ))}
                      <button
                        onClick={() => handleDeleteReport(r.id)}
                        className="rounded-xl border border-rose-500/30 p-1.5 text-rose-400 hover:bg-rose-500/10"
                        title="Delete report"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {reports.length === 0 && (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  No saved competitor or market research reports yet.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
