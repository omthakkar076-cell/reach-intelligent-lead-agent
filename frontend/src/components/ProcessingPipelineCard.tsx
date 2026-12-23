import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Loader2, ShieldCheck, XCircle } from "lucide-react";
import type { ProcessingStage, VerificationStatus } from "../types";

export function VerificationStatusPill({ status }: { status?: VerificationStatus | string }) {
  const s = status || "Unverified";
  const cls =
    s === "Verified"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
      : s === "Partially Verified"
        ? "border-sky-500/40 bg-sky-500/15 text-sky-400"
        : s === "Needs Review"
          ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
          : s === "Processing Failed"
            ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
            : "border-zinc-500/30 bg-zinc-500/10 text-zinc-400";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      <ShieldCheck className="h-3 w-3" />
      {s}
    </span>
  );
}

export function EmailTierBadge({ tier }: { tier?: string }) {
  if (!tier) return null;
  const cls =
    tier === "Deliverability Confirmed"
      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
      : tier === "Mail Server / MX Valid"
        ? "bg-sky-500/15 text-sky-400 border-sky-500/30"
        : tier === "Domain Valid"
          ? "bg-indigo-500/15 text-indigo-400 border-indigo-500/30"
          : tier === "Format Valid"
            ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
            : "bg-rose-500/15 text-rose-400 border-rose-500/30";
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9.5px] font-medium ${cls}`}
      title="Email verification tier (MX verifies the mail server exists, not mailbox deliverability)"
    >
      {tier}
    </span>
  );
}

interface ProcessingPipelineCardProps {
  title: string;
  stages: ProcessingStage[];
  status?: string;
  totalRecords?: number;
  processedRecords?: number;
  succeededRecords?: number;
  failedRecords?: number;
  onCancel?: () => void;
  cancelDisabled?: boolean;
  transparencyNote?: string;
}

export function ProcessingPipelineCard({
  title,
  stages,
  status,
  totalRecords = 0,
  processedRecords = 0,
  succeededRecords = 0,
  failedRecords = 0,
  onCancel,
  cancelDisabled,
  transparencyNote,
}: ProcessingPipelineCardProps) {
  const remaining = Math.max(0, totalRecords - processedRecords);
  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          {status === "processing" || status === "queued" ? (
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          ) : status === "completed" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : status === "failed" ? (
            <XCircle className="h-4 w-4 text-rose-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          )}
          <span>{title}</span>
        </div>
        {onCancel && (status === "processing" || status === "queued") && (
          <button
            type="button"
            disabled={cancelDisabled}
            onClick={onCancel}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
          >
            Cancel Job
          </button>
        )}
      </div>

      {totalRecords > 0 && (
        <div className="grid grid-cols-4 gap-2 text-center text-[10.5px]">
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2">
            <div className="font-bold text-zinc-900 dark:text-zinc-100">{processedRecords}/{totalRecords}</div>
            <div className="text-zinc-500">Processed</div>
          </div>
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2">
            <div className="font-bold text-emerald-400">{succeededRecords}</div>
            <div className="text-zinc-500">Succeeded</div>
          </div>
          <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2">
            <div className="font-bold text-rose-400">{failedRecords}</div>
            <div className="text-zinc-500">Failed / Skipped</div>
          </div>
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2">
            <div className="font-bold text-zinc-700 dark:text-zinc-300">{remaining}</div>
            <div className="text-zinc-500">Remaining</div>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        {stages.map((st) => (
          <div key={st.key} className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200/70 dark:border-zinc-800/80 bg-white/70 dark:bg-zinc-950/60 px-3 py-2">
            <div className="flex items-start gap-2 min-w-0">
              {st.status === "completed" ? (
                <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-emerald-400 shrink-0" />
              ) : st.status === "active" ? (
                <Loader2 className="h-3.5 w-3.5 mt-0.5 animate-spin text-indigo-400 shrink-0" />
              ) : st.status === "failed" ? (
                <XCircle className="h-3.5 w-3.5 mt-0.5 text-rose-400 shrink-0" />
              ) : (
                <Clock className="h-3.5 w-3.5 mt-0.5 text-zinc-500 shrink-0" />
              )}
              <div className="min-w-0">
                <div className={`font-medium ${st.status === "pending" ? "text-zinc-500" : "text-zinc-900 dark:text-zinc-100"}`}>
                  {st.label}
                </div>
                {st.detail && <div className="text-[10.5px] text-zinc-500 truncate">{st.detail}</div>}
              </div>
            </div>
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{st.status}</span>
          </div>
        ))}
      </div>

      {transparencyNote && (
        <div className="text-[10.5px] text-zinc-500">{transparencyNote}</div>
      )}
    </div>
  );
}
