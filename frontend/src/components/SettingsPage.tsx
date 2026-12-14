import React, { useEffect, useState } from "react";
import { CheckCircle2, Globe, KeyRound, Loader2, Moon, Save, Sun } from "lucide-react";
import { api, getApiBaseUrl, setApiBaseUrl } from "../api";
import type { AppSettings } from "../types";

export function SettingsPage({
  theme,
  onToggleTheme,
}: {
  theme: "dark" | "light";
  onToggleTheme: (next: "dark" | "light") => void;
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiBase, setApiBase] = useState(() => getApiBaseUrl());
  const [provider, setProvider] = useState<"gemini" | "openai_compatible">("gemini");
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [openaiKey, setOpenaiKey] = useState("");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState("https://api.openai.com/v1");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o-mini");
  const [defaultMax, setDefaultMax] = useState(5);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [backendStatus, setBackendStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const loadSettings = () => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setProvider(s.ai.provider);
        setGeminiModel(s.ai.gemini_model);
        setOpenaiBaseUrl(s.ai.openai_base_url);
        setOpenaiModel(s.ai.openai_model);
        setDefaultMax(s.default_max_results);
        setBackendStatus({ ok: true, message: `Connected (Agent Reach ${s.agent_reach_bin ? "detected" : "missing"})` });
      })
      .catch((err: any) => {
        setBackendStatus({ ok: false, message: err?.message || "Backend not reachable" });
      });
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      setApiBaseUrl(apiBase);
      const updated = await api.updateSettings({
        ai_provider: provider,
        gemini_api_key: geminiKey.trim() || undefined,
        gemini_model: geminiModel.trim(),
        openai_api_key: openaiKey.trim() || undefined,
        openai_base_url: openaiBaseUrl.trim(),
        openai_model: openaiModel.trim(),
        theme,
        default_max_results: defaultMax,
      });
      setSettings(updated);
      setGeminiKey("");
      setOpenaiKey("");
      setSavedNotice(true);
      loadSettings();
    } catch (err: any) {
      setBackendStatus({ ok: false, message: err?.message || "Failed to save settings" });
    } finally {
      setSaving(false);
    }
  };

  const handleTestAI = async () => {
    setTesting(true);
    try {
      const res = await api.testAI();
      setTestResult({ ok: res.ok, message: `${res.provider}: ${res.message}` });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Settings</h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          Configure AI synthesis providers, appearance, and local runtime info. API keys are stored only in your local SQLite database and never exposed to the browser.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">Appearance</div>
            <div className="text-xs text-zinc-500">Default dark theme or light mode</div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onToggleTheme("dark")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                theme === "dark" ? "bg-indigo-600 text-white" : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme("light")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                theme === "light" ? "bg-indigo-600 text-white" : "border border-zinc-300 dark:border-zinc-700"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
          </div>
        </div>

        <hr className="border-zinc-200 dark:border-zinc-800" />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Globe className="h-4 w-4 text-indigo-400" />
              Backend API URL (for Vercel / Remote UI)
            </div>
            <button
              type="button"
              onClick={() => {
                setApiBase("http://127.0.0.1:8787");
                setApiBaseUrl("http://127.0.0.1:8787");
                loadSettings();
              }}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Use Local PC (http://127.0.0.1:8787)
            </button>
          </div>
          <input
            value={apiBase}
            onChange={(e) => setApiBase(e.target.value)}
            placeholder="Leave blank for local same-origin (http://127.0.0.1:8787)"
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
          />
          {backendStatus && (
            <div className={`text-[11px] ${backendStatus.ok ? "text-emerald-400" : "text-amber-400"}`}>
              {backendStatus.message}
            </div>
          )}
          <div className="text-[11px] text-zinc-500">
            Leave empty when running locally via start.bat. When hosted on Vercel, run start.bat on your PC and click &quot;Use Local PC&quot; (or enter your backend URL) then Save.
          </div>
        </div>

        <hr className="border-zinc-200 dark:border-zinc-800" />

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="h-4 w-4 text-indigo-400" />
            AI Synthesis & Assistant Provider
          </div>
          <div className="flex gap-2">
            {(["gemini", "openai_compatible"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProvider(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  provider === p ? "bg-indigo-600 text-white" : "border border-zinc-300 dark:border-zinc-700"
                }`}
              >
                {p === "gemini" ? "Google Gemini" : "OpenAI-Compatible"}
              </button>
            ))}
          </div>

          {provider === "gemini" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-500">
                  Gemini API Key {settings?.ai.gemini_configured ? `(configured: ${settings.ai.gemini_key_masked})` : "(not set)"}
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="Enter new Gemini API key..."
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Gemini Model</label>
                <input
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Base URL</label>
                <input
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">
                  API Key {settings?.ai.openai_configured ? `(${settings.ai.openai_key_masked})` : ""}
                </label>
                <input
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="Enter API key..."
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Model</label>
                <input
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestAI}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Test AI Connection
            </button>
            {testResult && (
              <span className={`text-xs ${testResult.ok ? "text-emerald-400" : "text-amber-400"}`}>
                {testResult.message}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Settings
            </button>
          </div>
        </div>
      </form>

      {settings && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 text-xs">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">System & Security Runtime</div>
          <div className="mt-2 space-y-1 text-zinc-500">
            <div>Agent Reach executable: <span className="font-mono text-zinc-800 dark:text-zinc-200">{settings.agent_reach_bin || "Not found"}</span></div>
            <div>Backend bind address: <span className="font-mono text-zinc-800 dark:text-zinc-200">http://{settings.bind_host}:{settings.bind_port}</span> (localhost-only)</div>
          </div>
        </div>
      )}
    </div>
  );
}
