import React, { useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, ExternalLink, KeyRound, Link2, Loader2, LogOut, ShieldCheck, XCircle } from "lucide-react";
import { api, getRuntimeMode } from "../api";
import type { InstagramOAuthStatus } from "../types";

export function InstagramOAuthPanel({
  returnTab = "social-ai",
  onStatusChange,
}: {
  returnTab?: "social-ai" | "channels";
  onStatusChange?: (status: InstagramOAuthStatus) => void;
}) {
  const [status, setStatus] = useState<InstagramOAuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [oauthBanner, setOauthBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [showUrls, setShowUrls] = useState(true);
  const [showLocalForm, setShowLocalForm] = useState(false);
  const [appIdDraft, setAppIdDraft] = useState("");
  const [appSecretDraft, setAppSecretDraft] = useState("");
  const [configIdDraft, setConfigIdDraft] = useState("");

  const loadStatus = async () => {
    setLoading(true);
    try {
      const st = await api.getInstagramOAuthStatus();
      setStatus(st);
      onStatusChange?.(st);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const igState = params.get("ig_oauth");
      if (igState === "connected") {
        setOauthBanner({ ok: true, text: "Instagram Professional account connected via Meta Unified Login." });
      } else if (igState === "error") {
        setOauthBanner({ ok: false, text: params.get("ig_error") || "Instagram Unified Login failed." });
      }
      if (igState) {
        params.delete("ig_oauth");
        params.delete("ig_error");
        const cleanQs = params.toString();
        window.history.replaceState({}, "", `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ""}`);
      }
    }
    loadStatus();
  }, []);

  const copyUrl = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1500);
    } catch {}
  };

  const handleConnect = () => {
    if (!status?.configured) return;
    window.location.href = api.getInstagramOAuthStartUrl(`/?tab=${returnTab}`, "unified");
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await api.disconnectInstagramOAuth();
      setOauthBanner({ ok: true, text: "Instagram OAuth session disconnected." });
      await loadStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLocalCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.saveLocalMetaOAuthConfig({
        meta_app_id: appIdDraft.trim() || undefined,
        meta_app_secret: appSecretDraft.trim() || undefined,
        meta_login_config_id: configIdDraft.trim() || undefined,
      });
      setStatus(updated);
      setAppSecretDraft("");
      setShowLocalForm(false);
      setOauthBanner({ ok: true, text: "Meta App credentials saved securely on local backend." });
      onStatusChange?.(updated);
    } catch (err: any) {
      setOauthBanner({ ok: false, text: err?.message || "Failed to save Meta OAuth config." });
    } finally {
      setBusy(false);
    }
  };

  const runtimeMode = getRuntimeMode();
  const dashboardUrls = [
    { key: "redirect", label: "Valid OAuth Redirect URI (HTTPS)", value: status?.production_redirect_uri || "" },
    { key: "deauth", label: "Deauthorize Callback URL", value: status?.deauthorize_callback_url || "" },
    { key: "deletion", label: "Data Deletion Request URL", value: status?.data_deletion_callback_url || "" },
  ];

  return (
    <div className="rounded-xl border border-pink-500/30 bg-pink-500/5 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-pink-400" />
          <span className="font-semibold text-zinc-100">Meta Instagram API (Unified Login OAuth)</span>
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
          ) : status?.connected ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Connected {status.instagram_username ? `@${status.instagram_username}` : status.instagram_ig_user_id}
            </span>
          ) : status?.configured ? (
            <span className="rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
              Ready to Connect
            </span>
          ) : (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Needs Meta Env Vars
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.connected && (
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              <LogOut className="h-3 w-3" />
              Disconnect
            </button>
          )}
          <button
            type="button"
            onClick={handleConnect}
            disabled={!status?.configured || busy}
            title={status?.configured ? "Authorize Instagram via Meta Unified Login" : "Set META_APP_ID & META_APP_SECRET on backend first"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-600 to-indigo-600 px-3 py-1.5 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-45"
          >
            <ExternalLink className="h-3 w-3" />
            {status?.connected ? "Reconnect Instagram" : "Connect Instagram (Unified Login)"}
          </button>
        </div>
      </div>

      {oauthBanner && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] ${
            oauthBanner.ok
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          {oauthBanner.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <XCircle className="h-3.5 w-3.5 shrink-0" />}
          <span>{oauthBanner.text}</span>
        </div>
      )}

      {status?.connected && (
        <div className="grid gap-2 rounded-lg border border-emerald-500/20 bg-zinc-950/60 p-2.5 sm:grid-cols-3 text-[11px]">
          <div>
            <span className="text-zinc-500">Instagram User ID: </span>
            <span className="font-mono text-zinc-200">{status.instagram_ig_user_id || "Resolved"}</span>
          </div>
          <div>
            <span className="text-zinc-500">Account: </span>
            <span className="font-medium text-zinc-200">
              {status.instagram_username ? `@${status.instagram_username}` : status.instagram_name || "Connected"}
            </span>
          </div>
          <div>
            <span className="text-zinc-500">Server Token (Masked): </span>
            <span className="font-mono text-emerald-300">{status.token_masked || "HttpOnly Session"}</span>
          </div>
        </div>
      )}

      {status && !status.configured && (
        <div className="rounded-lg border border-amber-500/30 bg-zinc-950/70 p-2.5 text-[11px] text-amber-200 space-y-1">
          <div className="font-medium">
            Missing server environment variables: <code className="font-mono">{status.missing_env_vars.join(", ")}</code>
          </div>
          <div className="text-zinc-400">
            Add <code>META_APP_ID</code>, <code>META_APP_SECRET</code>, and optional <code>META_LOGIN_CONFIG_ID</code> (Unified Login Configuration ID) in{" "}
            {runtimeMode === "vercel-cloud"
              ? "Vercel Project Settings -> Environment Variables (never exposed to browser JS)."
              : "your local backend environment or click below to store them securely in local SQLite."}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowUrls((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200"
        >
          <Link2 className="h-3 w-3" />
          {showUrls ? "Hide Meta Dashboard URLs" : "Show Meta Dashboard URLs"}
        </button>
        {runtimeMode !== "vercel-cloud" && (
          <button
            type="button"
            onClick={() => setShowLocalForm((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            <KeyRound className="h-3 w-3" />
            {showLocalForm ? "Hide Local Credentials" : "Set Local Meta App ID / Secret"}
          </button>
        )}
      </div>

      {showUrls && status && (
        <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3">
          {dashboardUrls.map((u) => (
            <div key={u.key} className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-zinc-500">{u.label}</div>
                <div className="truncate font-mono text-[11px] text-zinc-200">{u.value}</div>
              </div>
              <button
                type="button"
                onClick={() => copyUrl(u.key, u.value)}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
              >
                {copiedKey === u.key ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copiedKey === u.key ? "Copied" : "Copy"}
              </button>
            </div>
          ))}
        </div>
      )}

      {showLocalForm && runtimeMode !== "vercel-cloud" && (
        <form onSubmit={handleSaveLocalCreds} className="grid gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 sm:grid-cols-3">
          <input
            value={appIdDraft}
            onChange={(e) => setAppIdDraft(e.target.value)}
            placeholder={status?.app_id_configured ? "META_APP_ID (saved — enter to replace)" : "META_APP_ID"}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px]"
          />
          <input
            type="password"
            value={appSecretDraft}
            onChange={(e) => setAppSecretDraft(e.target.value)}
            placeholder={status?.app_secret_configured ? "META_APP_SECRET (saved — enter to replace)" : "META_APP_SECRET"}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px]"
          />
          <div className="flex gap-2">
            <input
              value={configIdDraft}
              onChange={(e) => setConfigIdDraft(e.target.value)}
              placeholder={status?.config_id_configured ? "META_LOGIN_CONFIG_ID (saved)" : "META_LOGIN_CONFIG_ID (optional)"}
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
            >
              Save
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
