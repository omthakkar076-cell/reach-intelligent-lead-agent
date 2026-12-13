import React, { useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Info, Loader2, RefreshCw, Terminal, X } from "lucide-react";
import { api } from "../api";
import type { ChannelInfo } from "../types";
import { ChannelStatusBadge } from "./StatusBadge";

export function ChannelsPage({
  channels,
  browser,
  version,
  tools,
  onUpdated,
}: {
  channels: ChannelInfo[];
  browser: Record<string, any>;
  version: string | null;
  tools: Array<{ tool: string; version?: string; scope?: string }>;
  onUpdated: () => void;
}) {
  const [diagRunning, setDiagRunning] = useState(false);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [diagOutput, setDiagOutput] = useState<string | null>(null);
  const [guideChannel, setGuideChannel] = useState<ChannelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFullDiagnostics = async () => {
    setDiagRunning(true);
    setError(null);
    try {
      const res = await api.runDiagnostics();
      setDiagOutput(JSON.stringify(res.raw_doctor || res, null, 2));
      onUpdated();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDiagRunning(false);
    }
  };

  const handleTestChannel = async (ch: string) => {
    setTestingChannel(ch);
    setError(null);
    try {
      await api.testChannel(ch);
      onUpdated();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTestingChannel(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Channel Connections</h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Live status from Agent Reach v{version || "1.6.2"}. No cookies, passwords, or browser profile contents are exposed.
          </p>
        </div>
        <button
          onClick={handleFullDiagnostics}
          disabled={diagRunning}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {diagRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
          Run Full Diagnostics
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Browser & Tools Overview */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 text-xs">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">Shared Dedicated Browser</div>
          <div className="mt-2 space-y-1 text-zinc-600 dark:text-zinc-400">
            <div>Backend: <span className="font-mono text-zinc-900 dark:text-zinc-200">{browser?.backend || "cloakbrowser"}</span></div>
            <div>Running right now: <span className="font-mono">{String(Boolean(browser?.running))}</span> (launches on demand)</div>
            <div>Extension version: <span className="font-mono">{browser?.extension_version || "N/A"}</span></div>
            <div>Idle auto-close: <span className="font-mono">{browser?.idle_close_after_s || 600}s</span></div>
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 text-xs">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">Installed Managed Tools</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {tools.map((t) => (
              <span
                key={t.tool}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1 font-mono text-[11px]"
              >
                {t.tool} {t.version || ""}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Channel Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {channels.map((ch) => (
          <div
            key={ch.channel}
            className="flex flex-col justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ch.label}</h3>
                    <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">
                      {ch.level}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500">{ch.description}</p>
                </div>
                <ChannelStatusBadge status={ch.status_label} />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {ch.actions.map((a) => (
                  <span
                    key={a.name}
                    title={a.help}
                    className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-600 dark:text-zinc-400"
                  >
                    {a.name}
                  </span>
                ))}
              </div>

              {ch.problems.length > 0 && (
                <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{ch.problems.join("; ")}</span>
                </div>
              )}

              {ch.last_live_test && (
                <div className="mt-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-2.5 text-[11px]">
                  <div className="flex items-center justify-between text-zinc-500">
                    <span>
                      Last live test: {ch.last_live_test.passed_count}/{ch.last_live_test.total_count} passed
                    </span>
                    <span>{ch.last_live_test.tested_at}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-3 text-xs">
              <span className="text-[11px] text-zinc-500">
                Checked: {ch.checked_at ? ch.checked_at.replace("T", " ").replace("Z", " UTC") : "Not yet"}
              </span>
              <div className="flex items-center gap-2">
                {(ch.setup_guide || ch.hint) && (
                  <button
                    onClick={() => setGuideChannel(ch)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Info className="h-3 w-3" />
                    Setup Guide
                  </button>
                )}
                {ch.supported_in_app && (
                  <button
                    onClick={() => handleTestChannel(ch.channel)}
                    disabled={testingChannel === ch.channel}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-50"
                  >
                    {testingChannel === ch.channel ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Test Connection
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {diagOutput && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Raw Diagnostics Output (agent-reach doctor)
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
            {diagOutput}
          </pre>
        </div>
      )}

      {/* Safe Login / Setup Guide Modal */}
      {guideChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-zinc-100 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Terminal className="h-4 w-4 text-indigo-400" />
                {guideChannel.label} Setup & Authentication Guide
              </div>
              <button onClick={() => setGuideChannel(null)} className="rounded p-1 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-3 text-xs text-zinc-300">
              {guideChannel.setup_guide ? (
                <>
                  <ul className="list-disc space-y-1.5 pl-4">
                    {guideChannel.setup_guide.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px]">
                    <div>{guideChannel.setup_guide.login_command}</div>
                    <div className="mt-1 text-zinc-500">{guideChannel.setup_guide.verify_command}</div>
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px]">
                  {guideChannel.hint || "No additional configuration required."}
                </div>
              )}
              <p className="text-[11px] text-zinc-500">
                Security note: Always sign in directly inside the dedicated Agent Reach browser window. Reach Intelligence never asks for passwords or reads browser cookies.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
