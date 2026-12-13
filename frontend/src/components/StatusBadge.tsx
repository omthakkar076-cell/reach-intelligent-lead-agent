import React from "react";
import { AlertCircle, CheckCircle2, Clock, Lock, MinusCircle, XCircle } from "lucide-react";

export function ChannelStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "Connected":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          Connected
        </span>
      );
    case "Requires Login":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400">
          <Lock className="h-3 w-3" />
          Requires Login
        </span>
      );
    case "Partially Working":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium text-orange-400">
          <AlertCircle className="h-3 w-3" />
          Partially Working
        </span>
      );
    case "Not Configured":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-500/30 bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
          <MinusCircle className="h-3 w-3" />
          Not Configured
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-400">
          <XCircle className="h-3 w-3" />
          Unavailable
        </span>
      );
  }
}

export function TaskStatusBadge({ status }: { status: string }) {
  if (status === "completed" || status === "done" || status === "success") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        {status}
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400">
        <AlertCircle className="h-3 w-3" />
        partial
      </span>
    );
  }
  if (status === "running" || status === "in_progress" || status === "queued") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-400">
        <Clock className="h-3 w-3 animate-pulse" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-400">
      <XCircle className="h-3 w-3" />
      {status}
    </span>
  );
}
