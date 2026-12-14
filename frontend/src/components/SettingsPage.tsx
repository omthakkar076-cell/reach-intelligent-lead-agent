import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Globe, KeyRound, Loader2, Moon, Save, Sparkles, Sun } from "lucide-react";
import { api, getApiBaseUrl, getLocalAiConfig, setApiBaseUrl } from "../api";
import type { AppSettings } from "../types";

export function SettingsPage({
  theme,
  onToggleTheme,
}: {
  theme: "dark" | "light";
  onToggleTheme: (next: "dark" | "light") => void;
}) {
  const savedLocal = getLocalAiConfig();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiBase, setApiBase] = useState(() => getApiBaseUrl());
  const [provider, setProvider] = useState<"gemini" | "anthropic" | "openai_compatible">(
    savedLocal.provider || "gemini"
  );
  const [geminiKey, setGeminiKey] = useState(savedLocal.gemini_api_key || "");
  const [geminiModel, setGeminiModel] = useState(savedLocal.gemini_model || "gemini-2.5-flash");
  const [anthropicKey, setAnthropicKey] = useState(savedLocal.anthropic_api_key || "");
  const [anthropicModel, setAnthropicModel] = useState(savedLocal.anthropic_model || "claude-3-5-haiku-latest");
  const [openaiKey, setOpenaiKey] = useState(savedLocal.openai_api_key || "");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(savedLocal.openai_base_url || "https://api.openai.com/v1");
  const [openaiModel, setOpenaiModel] = useState(savedLocal.openai_model || "gpt-4o-mini");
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
        if (!savedLocal.provider) setProvider(s.ai.provider);
        if (!savedLocal.gemini_model && s.ai.gemini_model) setGeminiModel(s.ai.gemini_model);
        if (!savedLocal.anthropic_model && s.ai.anthropic_model) setAnthropicModel(s.ai.anthropic_model);
        if (!savedLocal.openai_base_url && s.ai.openai_base_url) setOpenaiBaseUrl(s.ai.openai_base_url);
        if (!savedLocal.openai_model && s.ai.openai_model) setOpenaiModel(s.ai.openai_model);
        setDefaultMax(s.default_max_results);
        setBackendStatus({
          ok: true,
          message:
            s.runtime === "vercel-cloud"
              ? "Connected to Vercel Cloud Serverless API"
              : `Connected to Local Backend (Agent Reach ${s.agent_reach_bin ? "detected" : "missing"})`,
        });
      })
      .catch((err: any) => {
        setBackendStatus({ ok: false, message: err?.message || "Backend not reachable" });
      });
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const applyPreset = (preset: "gemini_free" | "groq_free" | "openrouter_free" | "openai" | "claude") => {
    setTestResult(null);
    if (preset === "gemini_free") {
      setProvider("gemini");
      setGeminiModel("gemini-2.5-flash");
    } else if (preset === "groq_free") {
      setProvider("openai_compatible");
      setOpenaiBaseUrl("https://api.groq.com/openai/v1");
      setOpenaiModel("llama-3.3-70b-versatile");
    } else if (preset === "openrouter_free") {
      setProvider("openai_compatible");
      setOpenaiBaseUrl("https://openrouter.ai/api/v1");
      setOpenaiModel("meta-llama/llama-3.3-70b-instruct:free");
    } else if (preset === "openai") {
      setProvider("openai_compatible");
      setOpenaiBaseUrl("https://api.openai.com/v1");
      setOpenaiModel("gpt-4o-mini");
    } else if (preset === "claude") {
      setProvider("anthropic");
      setAnthropicModel("claude-3-5-haiku-latest");
    }
  };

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
        anthropic_api_key: anthropicKey.trim() || undefined,
        anthropic_model: anthropicModel.trim(),
        openai_api_key: openaiKey.trim() || undefined,
        openai_base_url: openaiBaseUrl.trim(),
        openai_model: openaiModel.trim(),
        theme,
        default_max_results: defaultMax,
      });
      setSettings(updated);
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
      await api.updateSettings({
        ai_provider: provider,
        gemini_api_key: geminiKey.trim() || undefined,
        gemini_model: geminiModel.trim(),
        anthropic_api_key: anthropicKey.trim() || undefined,
        anthropic_model: anthropicModel.trim(),
        openai_api_key: openaiKey.trim() || undefined,
        openai_base_url: openaiBaseUrl.trim(),
        openai_model: openaiModel.trim(),
      });
      const res = await api.testAI();
      setTestResult({ ok: res.ok, message: `${res.provider}: ${res.message}` });
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || "AI test failed" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Settings</h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          Connect a free AI provider (Google Gemini, Groq, OpenRouter) or ChatGPT / Claude, and choose between Vercel Cloud API or your local Agent Reach backend.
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

        {/* Quick Free & Popular AI Presets */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-indigo-400" />
              AI Synthesis & Assistant Provider (Gemini / ChatGPT / Claude / Free Tier)
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
              >
                Get Free Gemini Key <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
              >
                Get Free Groq Key <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "gemini_free", label: "Gemini (Free)" },
              { id: "groq_free", label: "Groq (Free)" },
              { id: "openrouter_free", label: "OpenRouter (Free)" },
              { id: "openai", label: "ChatGPT / OpenAI" },
              { id: "claude", label: "Claude (Anthropic)" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as any)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium hover:border-indigo-500 hover:text-indigo-400"
              >
                <Sparkles className="h-3 w-3 text-indigo-400" />
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {(
              [
                { id: "gemini", label: "Google Gemini" },
                { id: "anthropic", label: "Anthropic Claude" },
                { id: "openai_compatible", label: "ChatGPT / Groq / OpenRouter" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProvider(p.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  provider === p.id ? "bg-indigo-600 text-white" : "border border-zinc-300 dark:border-zinc-700"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {provider === "gemini" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-500">
                  Gemini API Key {settings?.ai.gemini_configured ? `(${settings.ai.gemini_key_masked})` : "(free at aistudio.google.com)"}
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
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
          )}

          {provider === "anthropic" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-500">
                  Anthropic Claude API Key {settings?.ai.anthropic_configured ? `(${settings.ai.anthropic_key_masked})` : ""}
                </label>
                <input
                  type="password"
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  placeholder="sk-ant-..."
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Claude Model</label>
                <input
                  value={anthropicModel}
                  onChange={(e) => setAnthropicModel(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}

          {provider === "openai_compatible" && (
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
                  placeholder="sk-... or gsk_..."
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

        <hr className="border-zinc-200 dark:border-zinc-800" />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Globe className="h-4 w-4 text-indigo-400" />
              Backend API Mode
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setApiBase("");
                  setApiBaseUrl("");
                  loadSettings();
                }}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Use Built-in Cloud / Same-Origin API
              </button>
              <button
                type="button"
                onClick={() => {
                  setApiBase("http://127.0.0.1:8787");
                  setApiBaseUrl("http://127.0.0.1:8787");
                  loadSettings();
                }}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Use Local PC (127.0.0.1:8787)
              </button>
            </div>
          </div>
          <input
            value={apiBase}
            onChange={(e) => setApiBase(e.target.value)}
            placeholder="Blank = Built-in Vercel Cloud API (when on Vercel) or Local Server (when on 127.0.0.1:8787)"
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
          />
          {backendStatus && (
            <div className={`text-[11px] ${backendStatus.ok ? "text-emerald-400" : "text-amber-400"}`}>
              {backendStatus.message}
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
            <div>Runtime: <span className="font-mono text-zinc-800 dark:text-zinc-200">{settings.runtime || "local"}</span></div>
            <div>Agent Reach / Engine: <span className="font-mono text-zinc-800 dark:text-zinc-200">{settings.agent_reach_bin || "Not found"}</span></div>
          </div>
        </div>
      )}
    </div>
  );
}
