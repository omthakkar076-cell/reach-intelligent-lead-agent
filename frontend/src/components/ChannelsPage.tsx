import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  MessageCircle,
  Plug,
  RefreshCw,
  Save,
  Terminal,
  X,
} from "lucide-react";
import { api, getOutreachConfig, saveOutreachConfig } from "../api";
import type { ChannelInfo, OutreachConfig } from "../types";
import { InstagramOAuthPanel } from "./InstagramOAuthPanel";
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
  const [testMessages, setTestMessages] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [diagOutput, setDiagOutput] = useState<string | null>(null);
  const [guideChannel, setGuideChannel] = useState<ChannelInfo | null>(null);
  const [configModal, setConfigModal] = useState<"email_outreach" | "whatsapp_outreach" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initialOut = getOutreachConfig();
  const [emailMode, setEmailMode] = useState<OutreachConfig["email_mode"]>(initialOut.email_mode || "none");
  const [resendKey, setResendKey] = useState(initialOut.resend_api_key || "");
  const [fromEmail, setFromEmail] = useState(initialOut.from_email || "");
  const [smtpHost, setSmtpHost] = useState(initialOut.smtp_host || "");
  const [smtpPort, setSmtpPort] = useState(String(initialOut.smtp_port || 587));
  const [smtpUser, setSmtpUser] = useState(initialOut.smtp_user || "");
  const [smtpPass, setSmtpPass] = useState(initialOut.smtp_password || "");
  const [emailWebhook, setEmailWebhook] = useState(initialOut.email_webhook_url || "");

  const [waMode, setWaMode] = useState<OutreachConfig["whatsapp_mode"]>(initialOut.whatsapp_mode || "none");
  const [waToken, setWaToken] = useState(initialOut.whatsapp_token || "");
  const [waPhoneId, setWaPhoneId] = useState(initialOut.whatsapp_phone_id || "");
  const [waWebhook, setWaWebhook] = useState(initialOut.whatsapp_webhook_url || "");
  const [savingOutreach, setSavingOutreach] = useState(false);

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
      const res = await api.testChannel(ch);
      const t = res?.test;
      if (t) {
        const msg = t.ok
          ? t.detail || `${t.passed_count}/${t.total_count} check(s) passed`
          : t.error_message || t.detail || "Check failed";
        setTestMessages((prev) => ({ ...prev, [ch]: { ok: Boolean(t.ok), msg } }));
      }
      onUpdated();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTestingChannel(null);
    }
  };

  const handleSaveOutreachModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOutreach(true);
    setError(null);
    try {
      const patch: Partial<OutreachConfig> = {
        email_mode: emailMode,
        resend_api_key: resendKey.trim(),
        from_email: fromEmail.trim(),
        smtp_host: smtpHost.trim(),
        smtp_port: Number(smtpPort) || 587,
        smtp_user: smtpUser.trim(),
        smtp_password: smtpPass,
        email_webhook_url: emailWebhook.trim(),
        whatsapp_mode: waMode,
        whatsapp_token: waToken.trim(),
        whatsapp_phone_id: waPhoneId.trim(),
        whatsapp_webhook_url: waWebhook.trim(),
      };
      saveOutreachConfig(patch);
      await api.updateSettings(patch).catch(() => null);
      const ch = configModal!;
      setConfigModal(null);
      await handleTestChannel(ch);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingOutreach(false);
    }
  };

  const outreachChannels = channels.filter(
    (c) => c.category === "outreach" || c.channel === "email_outreach" || c.channel === "whatsapp_outreach"
  );
  const researchChannels = channels.filter(
    (c) => c.category !== "outreach" && c.channel !== "email_outreach" && c.channel !== "whatsapp_outreach"
  );

  const renderChannelCard = (ch: ChannelInfo) => {
    const isOutreach = ch.channel === "email_outreach" || ch.channel === "whatsapp_outreach";
    const liveMsg = testMessages[ch.channel];
    return (
      <div
        key={ch.channel}
        className={`flex flex-col justify-between rounded-xl border p-4 ${
          isOutreach && ch.status_label === "Connected"
            ? "border-emerald-500/40 bg-emerald-500/5"
            : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60"
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                {ch.channel === "email_outreach" && <Mail className="h-4 w-4 text-indigo-400" />}
                {ch.channel === "whatsapp_outreach" && <MessageCircle className="h-4 w-4 text-emerald-400" />}
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ch.label}</h3>
                <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">
                  {isOutreach ? (ch.status_label === "Connected" ? "CAMPAIGN ENABLED" : "NOT ENABLED") : ch.level}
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

          {liveMsg && (
            <div
              className={`mt-3 rounded-lg border p-2.5 text-[11px] ${
                liveMsg.ok
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {liveMsg.msg}
            </div>
          )}

          {ch.last_live_test && !liveMsg && (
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-3 text-xs">
          <span className="text-[11px] text-zinc-500">
            Checked: {ch.checked_at ? ch.checked_at.replace("T", " ").replace("Z", " UTC") : "Not yet"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {isOutreach && (
              <button
                type="button"
                onClick={() => setConfigModal(ch.channel as "email_outreach" | "whatsapp_outreach")}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                <Plug className="h-3 w-3" />
                {ch.status_label === "Connected" ? "Edit Connection" : "Connect"}
              </button>
            )}
            {(ch.setup_guide || ch.hint) && (
              <button
                type="button"
                onClick={() => setGuideChannel(ch)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Info className="h-3 w-3" />
                Guide
              </button>
            )}
            {ch.supported_in_app && (
              <button
                type="button"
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
    );
  };

  return (
    <div className="page-enter space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="text-lg font-bold text-zinc-900 dark:text-white">Your Brand&apos;s Channel Connections</h1>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Connect your own brand&apos;s Social Media accounts, Email Marketing provider, and WhatsApp Cloud API — isolated strictly to your workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfigModal("email_outreach")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/25"
          >
            <Mail className="h-3.5 w-3.5" /> Connect Email Marketing
          </button>
          <button
            type="button"
            onClick={() => setConfigModal("whatsapp_outreach")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Connect WhatsApp API
          </button>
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

      {/* Email & WhatsApp Campaign Connections */}
      {outreachChannels.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Email & WhatsApp Marketing Connections
            </h2>
            <span className="text-[11px] text-zinc-500">
              Connect & test directly here for 1-click bulk campaigns in Lead Scraper
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">{outreachChannels.map(renderChannelCard)}</div>
        </div>
      )}

      {/* Meta Instagram API (Unified Login OAuth) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Social Publishing OAuth (Meta Unified Login)
          </h2>
          <span className="text-[11px] text-zinc-500">
            Connect Instagram Professional account via official HTTPS OAuth (server-side tokens)
          </span>
        </div>
        <InstagramOAuthPanel returnTab="channels" onStatusChange={() => onUpdated()} />
      </div>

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

      {/* Research Channels */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Research & Discovery Channels
        </h2>
        <div className="grid gap-4 md:grid-cols-2">{researchChannels.map(renderChannelCard)}</div>
      </div>

      {diagOutput && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Raw Diagnostics Output
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
            {diagOutput}
          </pre>
        </div>
      )}

      {/* Configure Outreach Modal (Email / WhatsApp) */}
      {configModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveOutreachModal}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-zinc-100 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {configModal === "email_outreach" ? (
                  <Mail className="h-4 w-4 text-indigo-400" />
                ) : (
                  <MessageCircle className="h-4 w-4 text-emerald-400" />
                )}
                {configModal === "email_outreach"
                  ? "Configure Email Marketing Connection"
                  : "Configure WhatsApp Marketing Connection"}
              </div>
              <button type="button" onClick={() => setConfigModal(null)} className="rounded p-1 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            {configModal === "email_outreach" ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-zinc-400">Delivery Mode</label>
                  <select
                    value={emailMode}
                    onChange={(e) => setEmailMode(e.target.value as OutreachConfig["email_mode"])}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                  >
                    <option value="none">Disabled (Manual Mailto Queue Only)</option>
                    <option value="resend">Resend API (Recommended — Free 3,000/mo, Cloud + Local)</option>
                    <option value="webhook">Automation Webhook (n8n / Zapier / Make)</option>
                    <option value="smtp">SMTP Server (Gmail / Workspace App Password — Local PC)</option>
                  </select>
                </div>

                {emailMode === "resend" && (
                  <>
                    <div>
                      <label className="mb-1 block text-zinc-400">Resend API Key</label>
                      <input
                        type="password"
                        value={resendKey}
                        onChange={(e) => setResendKey(e.target.value)}
                        placeholder="re_..."
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-400">From Email</label>
                      <input
                        value={fromEmail}
                        onChange={(e) => setFromEmail(e.target.value)}
                        placeholder="Alex <alex@yourdomain.com>"
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      />
                    </div>
                  </>
                )}

                {emailMode === "webhook" && (
                  <div>
                    <label className="mb-1 block text-zinc-400">Webhook URL</label>
                    <input
                      value={emailWebhook}
                      onChange={(e) => setEmailWebhook(e.target.value)}
                      placeholder="https://hooks.zapier.com/... or https://your-n8n/webhook/..."
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                )}

                {emailMode === "smtp" && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.gmail.com"
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                    />
                    <input
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      placeholder="587"
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                    />
                    <input
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      placeholder="SMTP Username"
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                    />
                    <input
                      type="password"
                      value={smtpPass}
                      onChange={(e) => setSmtpPass(e.target.value)}
                      placeholder="SMTP App Password"
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-zinc-400">WhatsApp Delivery Mode</label>
                  <select
                    value={waMode}
                    onChange={(e) => setWaMode(e.target.value as OutreachConfig["whatsapp_mode"])}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                  >
                    <option value="none">Disabled (1-Click wa.me Web Queue Only)</option>
                    <option value="whatsapp_cloud">Meta WhatsApp Cloud API (Official Graph v21.0)</option>
                    <option value="webhook">Webhook (WATI / Interakt / Twilio / n8n / Make)</option>
                  </select>
                </div>

                {waMode === "whatsapp_cloud" && (
                  <>
                    <div>
                      <label className="mb-1 block text-zinc-400">WhatsApp Phone Number ID</label>
                      <input
                        value={waPhoneId}
                        onChange={(e) => setWaPhoneId(e.target.value)}
                        placeholder="e.g. 123456789012345"
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-400">Meta Graph API Access Token</label>
                      <input
                        type="password"
                        value={waToken}
                        onChange={(e) => setWaToken(e.target.value)}
                        placeholder="EAAG..."
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                      />
                    </div>
                  </>
                )}

                {waMode === "webhook" && (
                  <div>
                    <label className="mb-1 block text-zinc-400">Webhook URL</label>
                    <input
                      value={waWebhook}
                      onChange={(e) => setWaWebhook(e.target.value)}
                      placeholder="https://... (WATI / Twilio / n8n / Make webhook)"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-3">
              <button
                type="button"
                onClick={() => setConfigModal(null)}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOutreach}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {savingOutreach ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save & Test Live Connection
              </button>
            </div>
          </form>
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
                Security note: Reach Intelligence never asks for personal browser passwords or reads cookies.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
