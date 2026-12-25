import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Code2, Copy, Crown, ExternalLink, Film, Gauge, Globe, Image as ImageIcon, KeyRound, Loader2, Mail, MessageCircle, Moon, Palette, Plus, RefreshCw, Save, ShieldCheck, Sparkles, Sun, Trash2, TrendingUp, Upload, Users, Video, Zap } from "lucide-react";
import { api, getApiBaseUrl, getLocalAiConfig, getOutreachConfig, saveLocalAiConfig, saveOutreachConfig, setApiBaseUrl } from "../api";
import type { AdminControlsResponse, AppSettings, BrandStrategy, ClientUser, OutreachConfig, SeoAiState, SocialBrand, SocialProfile, SocialReferenceAsset, TaskControlLimits, UserUsageSummary } from "../types";

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function SettingsPage({
  theme,
  onToggleTheme,
  currentUser,
}: {
  theme: "dark" | "light";
  onToggleTheme: (next: "dark" | "light") => void;
  currentUser?: ClientUser | null;
}) {
  // Internal Super Admin UI is strictly separated into the standalone admin/ portal.
  // Legacy inline admin view stays disabled unless explicitly opted in during local migration testing.
  const hasFullAccountAccess =
    Boolean(currentUser?.is_owner) && import.meta.env.VITE_ENABLE_LEGACY_ADMIN === "true";

  const [clients, setClients] = useState<ClientUser[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [clientBusyId, setClientBusyId] = useState<string | null>(null);
  const [adminControls, setAdminControls] = useState<AdminControlsResponse | null>(null);
  const [limits, setLimits] = useState<TaskControlLimits>({
    lead_scrape_per_day: 10,
    max_leads_per_scrape: 50,
    research_per_day: 15,
    social_ai_per_day: 25,
    outreach_per_day: 10,
    ai_calls_per_day: 60,
  });
  const [limitsSaving, setLimitsSaving] = useState(false);
  const [limitsNotice, setLimitsNotice] = useState<string | null>(null);
  const [myUsage, setMyUsage] = useState<UserUsageSummary | null>(null);

  const loadClients = async () => {
    if (!hasFullAccountAccess || !currentUser) return;
    setClientsLoading(true);
    setClientsError(null);
    try {
      const [roster, ctrl] = await Promise.all([
        api.listClientUsers(),
        api.getAdminControls().catch(() => null),
      ]);
      setClients(roster.clients || []);
      if (ctrl) {
        setAdminControls(ctrl);
        if (ctrl.limits) setLimits(ctrl.limits);
      }
    } catch (err: any) {
      setClientsError(err?.message || "Unable to load admin panel.");
    } finally {
      setClientsLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      api.getMyUsage().then(setMyUsage).catch(() => {});
    }
    if (hasFullAccountAccess && currentUser) {
      loadClients();
    }
  }, [hasFullAccountAccess, currentUser?.id]);

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasFullAccountAccess) return;
    setLimitsSaving(true);
    setLimitsNotice(null);
    try {
      const res = await api.saveAdminControls({ limits });
      if (res.limits) setLimits(res.limits);
      setLimitsNotice("API & per-task control limits saved.");
    } catch (err: any) {
      setLimitsNotice(err?.message || "Failed to save limits.");
    } finally {
      setLimitsSaving(false);
    }
  };

  const toggleClientActive = async (c: ClientUser) => {
    setClientBusyId(c.id);
    setClientsError(null);
    try {
      const res = await api.updateClientAccess(c.id, { is_active: !(c.is_active ?? true) });
      setClients((prev) => prev.map((x) => (x.id === c.id ? res.client : x)));
    } catch (err: any) {
      setClientsError(err?.message || "Failed to update account status.");
    } finally {
      setClientBusyId(null);
    }
  };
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
  const savedOutreach = getOutreachConfig();
  const [emailMode, setEmailMode] = useState<OutreachConfig["email_mode"]>(savedOutreach.email_mode || "none");
  const [resendKey, setResendKey] = useState(savedOutreach.resend_api_key || "");
  const [fromEmail, setFromEmail] = useState(savedOutreach.from_email || "");
  const [smtpHost, setSmtpHost] = useState(savedOutreach.smtp_host || "");
  const [smtpPort, setSmtpPort] = useState(String(savedOutreach.smtp_port || 587));
  const [smtpUser, setSmtpUser] = useState(savedOutreach.smtp_user || "");
  const [smtpPass, setSmtpPass] = useState(savedOutreach.smtp_password || "");
  const [emailWebhook, setEmailWebhook] = useState(savedOutreach.email_webhook_url || "");
  const [waMode, setWaMode] = useState<OutreachConfig["whatsapp_mode"]>(savedOutreach.whatsapp_mode || "none");
  const [waToken, setWaToken] = useState(savedOutreach.whatsapp_token || "");
  const [waPhoneId, setWaPhoneId] = useState(savedOutreach.whatsapp_phone_id || "");
  const [waWebhook, setWaWebhook] = useState(savedOutreach.whatsapp_webhook_url || "");
  const [defaultMax, setDefaultMax] = useState(5);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [backendStatus, setBackendStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Social AI Multi-Brand & 200-Word Brand Overview State
  const [brands, setBrands] = useState<SocialBrand[]>([]);
  const [activeBrandId, setActiveBrandId] = useState<string>("brand_default");
  const [brandName, setBrandName] = useState("");
  const [brandNiche, setBrandNiche] = useState("");
  const [brandStage, setBrandStage] = useState("Early-Stage Startup");
  const [brandAudience, setBrandAudience] = useState("");
  const [brandOffer, setBrandOffer] = useState("");
  const [brandOverview, setBrandOverview] = useState("");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const [brandStrategy, setBrandStrategy] = useState<BrandStrategy | null>(null);
  const [brandBusy, setBrandBusy] = useState(false);
  const [brandNotice, setBrandNotice] = useState<string | null>(null);

  // Unlimited Competitors & Reference Creatives / Videos State
  const [competitorsList, setCompetitorsList] = useState<SocialProfile[]>([]);
  const [compName, setCompName] = useState("");
  const [compPlatform, setCompPlatform] = useState<SocialProfile["platform"]>("linkedin");
  const [compHandle, setCompHandle] = useState("");
  const [compBulkText, setCompBulkText] = useState("");
  const [compBulkOpen, setCompBulkOpen] = useState(false);
  const [compBusy, setCompBusy] = useState(false);
  const [compNotice, setCompNotice] = useState<string | null>(null);

  const [referencesList, setReferencesList] = useState<SocialReferenceAsset[]>([]);
  const [refTitle, setRefTitle] = useState("");
  const [refCompName, setRefCompName] = useState("");
  const [refNotes, setRefNotes] = useState("");
  const [refTags, setRefTags] = useState<string[]>(["Hook Pattern", "Visual Design", "Virality"]);
  const [refUploading, setRefUploading] = useState(false);
  const [refNotice, setRefNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Per-User SEO AI Connections (Website Code, Lightspeed, PageSpeed, GSC, GA4)
  const [seoState, setSeoState] = useState<SeoAiState | null>(null);
  const [seoDomain, setSeoDomain] = useState("");
  const [seoGscProp, setSeoGscProp] = useState("");
  const [seoGa4Prop, setSeoGa4Prop] = useState("");
  const [seoGoogleTok, setSeoGoogleTok] = useState("");
  const [seoPsiKey, setSeoPsiKey] = useState("");
  const [seoLightspeedKey, setSeoLightspeedKey] = useState("");
  const [seoLightspeedUrl, setSeoLightspeedUrl] = useState("");
  const [seoBusy, setSeoBusy] = useState(false);
  const [seoNotice, setSeoNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [seoCodeCopied, setSeoCodeCopied] = useState(false);

  const syncBrandEditorFromGoals = (g: any, list?: SocialBrand[]) => {
    setActiveBrandId(g.active_brand_id || "brand_default");
    setBrandName(g.brand_name || "");
    setBrandNiche(g.niche || "");
    setBrandStage(g.brand_stage || "Early-Stage Startup");
    setBrandAudience(g.target_audience || "");
    setBrandOffer(g.what_we_do || "");
    setBrandOverview(g.brand_overview || "");
    setBrandLogoUrl(g.brand_logo_url || "");
    setBrandStrategy(g.brand_strategy || null);
    if (list) setBrands(list);
  };

  const loadSocialBrands = () => {
    api
      .getSocialAiState()
      .then((s) => {
        syncBrandEditorFromGoals(s.goals, s.brands || []);
        setCompetitorsList((s.profiles || []).filter((p) => p.role === "leader"));
        setReferencesList(s.references || []);
      })
      .catch(() => {});
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compHandle.trim() && !compName.trim()) return;
    setCompBusy(true);
    setCompNotice(null);
    try {
      await api.addSocialProfile({
        role: "leader",
        name: compName.trim() || compHandle.trim(),
        platform: compPlatform,
        handle: compHandle.trim() || compName.trim(),
        niche: brandNiche,
      });
      setCompName("");
      setCompHandle("");
      await loadSocialBrands();
      setCompNotice("Competitor added (no limit on total competitors tracked).");
    } catch (err: any) {
      setCompNotice(err?.message || "Failed to add competitor.");
    } finally {
      setCompBusy(false);
    }
  };

  const handleBulkAddCompetitors = async () => {
    const entries = compBulkText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!entries.length) return;
    setCompBusy(true);
    setCompNotice(null);
    try {
      for (const raw of entries) {
        const cleanName = raw.replace(/^https?:\/\/(www\.)?/, "").split("/")[0].replace(/^@/, "");
        await api.addSocialProfile({
          role: "leader",
          name: cleanName || raw,
          platform: compPlatform,
          handle: raw,
          niche: brandNiche,
        });
      }
      setCompBulkText("");
      setCompBulkOpen(false);
      await loadSocialBrands();
      setCompNotice(`Added ${entries.length} competitor(s).`);
    } catch (err: any) {
      setCompNotice(err?.message || "Bulk add failed.");
    } finally {
      setCompBusy(false);
    }
  };

  const handleUploadReferences = async (files: FileList | File[] | null) => {
    if (!files || !files.length) return;
    const fileArr = Array.from(files);
    setRefUploading(true);
    setRefNotice(null);
    try {
      let okCount = 0;
      for (const f of fileArr) {
        await api.uploadSocialReference({
          file: f,
          title: fileArr.length === 1 && refTitle.trim() ? refTitle.trim() : "",
          notes: refNotes.trim(),
          focus_tags: refTags,
          competitor_name: refCompName.trim(),
        });
        okCount++;
      }
      setRefTitle("");
      setRefNotes("");
      await loadSocialBrands();
      setRefNotice({
        ok: true,
        text: `Uploaded & extracted virality DNA from ${okCount} reference file(s). AI will automatically reference these for hooks, designs & content.`,
      });
    } catch (err: any) {
      setRefNotice({ ok: false, text: err?.message || "Reference upload failed." });
    } finally {
      setRefUploading(false);
    }
  };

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

  const loadSeoState = () => {
    api
      .getSeoAiState()
      .then((s) => {
        setSeoState(s);
        setSeoDomain(s.site.domain || "");
        setSeoGscProp(s.site.gsc_property || `sc-domain:${s.site.domain}`);
        setSeoGa4Prop(s.site.ga4_property_id || "");
        setSeoLightspeedUrl(s.site.lightspeed_endpoint || "");
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSettings();
    loadSocialBrands();
    loadSeoState();
  }, []);

  const handleAnalyzeAndSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const words = brandOverview.trim().split(/\s+/).filter(Boolean);
    const clampedOverview = words.length > 200 ? words.slice(0, 200).join(" ") : brandOverview.trim();
    setBrandOverview(clampedOverview);
    setBrandBusy(true);
    setBrandNotice(null);
    try {
      const saved = await api.upsertSocialBrand({
        id: activeBrandId,
        brand_name: brandName.trim() || "New Brand",
        niche: brandNiche.trim() || "AI Automation & Digital Growth",
        brand_stage: brandStage,
        target_audience: brandAudience.trim() || "Founders & decision makers",
        what_we_do: brandOffer.trim(),
        brand_overview: clampedOverview,
        activate: true,
      });
      const analyzed = await api.analyzeSocialBrand({
        brand_id: saved.brand.id,
        brand_overview: clampedOverview,
      });
      setBrandStrategy(analyzed.strategy);
      setBrands(saved.brands);
      setBrandNotice("Brand saved & deeply analyzed by 15-Year Social Strategist.");
    } catch (err: any) {
      setBrandNotice(err?.message || "Failed to analyze brand.");
    } finally {
      setBrandBusy(false);
    }
  };

  const handleCreateBlankBrand = async () => {
    setBrandBusy(true);
    setBrandNotice(null);
    try {
      const created = await api.upsertSocialBrand({
        brand_name: `Brand ${brands.length + 1}`,
        niche: brandNiche || "AI & Digital Marketing",
        brand_stage: "Early-Stage Startup",
        brand_overview: "",
        activate: true,
      });
      syncBrandEditorFromGoals(created.goals, created.brands);
      setBrandNotice("New brand profile created — enter its <=200-word Brand Overview below and click Analyze.");
    } finally {
      setBrandBusy(false);
    }
  };

  const handleSwitchBrand = async (bid: string) => {
    setBrandBusy(true);
    setBrandNotice(null);
    try {
      const res = await api.activateSocialBrand(bid);
      syncBrandEditorFromGoals(res.goals, res.brands);
    } finally {
      setBrandBusy(false);
    }
  };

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
      const outreachPatch: OutreachConfig = {
        email_mode: emailMode,
        resend_api_key: resendKey.trim() || undefined,
        from_email: fromEmail.trim() || undefined,
        smtp_host: smtpHost.trim() || undefined,
        smtp_port: Number(smtpPort) || 587,
        smtp_user: smtpUser.trim() || undefined,
        smtp_password: smtpPass.trim() || undefined,
        email_webhook_url: emailWebhook.trim() || undefined,
        whatsapp_mode: waMode,
        whatsapp_token: waToken.trim() || undefined,
        whatsapp_phone_id: waPhoneId.trim() || undefined,
        whatsapp_webhook_url: waWebhook.trim() || undefined,
      };
      saveOutreachConfig(outreachPatch);
      const aiPayload = {
        provider,
        gemini_api_key: geminiKey.trim() || undefined,
        gemini_model: geminiModel.trim(),
        anthropic_api_key: anthropicKey.trim() || undefined,
        anthropic_model: anthropicModel.trim(),
        openai_api_key: openaiKey.trim() || undefined,
        openai_base_url: openaiBaseUrl.trim(),
        openai_model: openaiModel.trim(),
      };
      saveLocalAiConfig(aiPayload);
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
        ...outreachPatch,
      });
      if (hasFullAccountAccess) {
        await api.saveAdminControls({ global_ai: aiPayload, limits }).catch(() => {});
      }
      setSettings(updated);
      setSavedNotice(true);
      loadSettings();
      loadClients();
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
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          {hasFullAccountAccess ? "Admin Settings & Technical Controls" : "Workspace Settings"}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">
          {hasFullAccountAccess
            ? "Owner-only API key settings, per-task control limits, backend security diagnostics, error logs, and member accounts."
            : "Customize your workspace appearance, view daily task allowances, and manage your brand profile."}
        </p>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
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

      {hasFullAccountAccess ? (
        <form onSubmit={handleSave} className="space-y-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">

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

        {/* Email & WhatsApp Automation */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="h-4 w-4 text-emerald-400" />
            Outreach Automation (1-Click Bulk Email & WhatsApp Marketing)
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Email Provider */}
            <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Email Marketing Channel</span>
                <select
                  value={emailMode}
                  onChange={(e) => setEmailMode(e.target.value as OutreachConfig["email_mode"])}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs outline-none"
                >
                  <option value="none">Manual Mailto / CSV Export</option>
                  <option value="resend">Resend API (Free 3k/mo)</option>
                  <option value="webhook">Webhook (n8n / Zapier / Make)</option>
                  <option value="smtp">SMTP Server (Local PC Mode)</option>
                </select>
              </div>
              {emailMode === "resend" && (
                <div className="space-y-2 pt-1">
                  <input
                    type="password"
                    value={resendKey}
                    onChange={(e) => setResendKey(e.target.value)}
                    placeholder="Resend API Key (re_...)"
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                  />
                  <input
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                    placeholder="From Email (e.g. Alex <alex@yourdomain.com>)"
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                  />
                </div>
              )}
              {emailMode === "webhook" && (
                <input
                  value={emailWebhook}
                  onChange={(e) => setEmailWebhook(e.target.value)}
                  placeholder="https://hooks.zapier.com/... or n8n webhook URL"
                  className="mt-1 w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                />
              )}
              {emailMode === "smtp" && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    placeholder="587"
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="SMTP username"
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="SMTP app password"
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>

            {/* WhatsApp Provider */}
            <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                  WhatsApp Marketing Channel
                </span>
                <select
                  value={waMode}
                  onChange={(e) => setWaMode(e.target.value as OutreachConfig["whatsapp_mode"])}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs outline-none"
                >
                  <option value="none">WhatsApp Web 1-Click Queue</option>
                  <option value="whatsapp_cloud">Meta WhatsApp Cloud API</option>
                  <option value="webhook">Webhook (n8n / Make / WATI)</option>
                </select>
              </div>
              {waMode === "whatsapp_cloud" && (
                <div className="space-y-2 pt-1">
                  <input
                    value={waPhoneId}
                    onChange={(e) => setWaPhoneId(e.target.value)}
                    placeholder="WhatsApp Phone Number ID"
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                  />
                  <input
                    type="password"
                    value={waToken}
                    onChange={(e) => setWaToken(e.target.value)}
                    placeholder="Meta Graph API Access Token"
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                  />
                </div>
              )}
              {waMode === "webhook" && (
                <input
                  value={waWebhook}
                  onChange={(e) => setWaWebhook(e.target.value)}
                  placeholder="https://... (n8n / Make / WATI / Twilio webhook)"
                  className="mt-1 w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none"
                />
              )}
            </div>
          </div>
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
      ) : (
        myUsage && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 text-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                <Gauge className="h-4 w-4 text-indigo-400" />
                Daily Task Allowances ({myUsage.date})
              </div>
              <span className="rounded-full bg-indigo-500/10 border border-indigo-500/30 px-2.5 py-0.5 text-[10px] text-indigo-300">
                Member Workspace
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {[
                { label: "Lead Scraper", used: myUsage.used.lead_scrape, max: myUsage.limits.lead_scrape_per_day },
                { label: "Competitor Research", used: myUsage.used.research, max: myUsage.limits.research_per_day },
                { label: "Social AI Tasks", used: myUsage.used.social_ai, max: myUsage.limits.social_ai_per_day },
                { label: "Outreach Sends", used: myUsage.used.outreach, max: myUsage.limits.outreach_per_day },
                { label: "AI Chat & Pitch", used: myUsage.used.ai_calls, max: myUsage.limits.ai_calls_per_day },
              ].map((row) => (
                <div key={row.label} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3">
                  <div className="text-[11px] text-zinc-500">{row.label}</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {row.used} / {row.max}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      )}

      {/* Social AI Multi-Brand Profiles & <=200-Word Brand Overview */}
      <form
        onSubmit={handleAnalyzeAndSaveBrand}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <TrendingUp className="h-4 w-4 text-indigo-400" />
              Social AI — Brand Profiles & Brand Overview (Max 200 Words)
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Add 1 or more brands per account. Paste a crisp &le;200-word Brand Overview so the 15-Year Strategist builds out-of-the-box trends &amp; creatives tailored to each brand.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {brands.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => handleSwitchBrand(b.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  b.id === activeBrandId
                    ? "bg-indigo-600 text-white"
                    : "border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {b.brand_name}
              </button>
            ))}
            <button
              type="button"
              onClick={handleCreateBlankBrand}
              disabled={brandBusy}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-400 hover:bg-indigo-500/20"
            >
              <Plus className="h-3 w-3" />
              Add Brand
            </button>
            {brands.length > 1 && (
              <button
                type="button"
                onClick={async () => {
                  const res = await api.deleteSocialBrand(activeBrandId);
                  syncBrandEditorFromGoals(res.goals, res.brands);
                }}
                className="rounded-lg border border-rose-500/30 p-1 text-rose-400 hover:bg-rose-500/10"
                title="Delete active brand"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl.startsWith("/api/") && getApiBaseUrl() ? `${getApiBaseUrl().replace(/\/+$/, "")}${brandLogoUrl}` : brandLogoUrl}
                alt="Brand logo"
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <span className="text-lg font-bold text-indigo-400">{(brandName || "B").slice(0, 1).toUpperCase()}</span>
            )}
          </div>
          <div className="flex-1 min-w-[200px]">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">Brand Logo</div>
            <div className="text-[11px] text-zinc-500">
              Automatically stamped on generated single images, carousels, motion reels, and post previews.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500">
              {logoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {brandLogoUrl ? "Change Logo" : "Upload Logo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setLogoBusy(true);
                  setBrandNotice(null);
                  try {
                    const res = await api.uploadBrandLogo(activeBrandId, file);
                    setBrandLogoUrl(res.brand_logo_url);
                    setBrandNotice("Brand logo uploaded & linked to all Social AI creatives.");
                    await loadSocialBrands();
                  } catch (err: any) {
                    setBrandNotice(err?.message || "Logo upload failed.");
                  } finally {
                    setLogoBusy(false);
                  }
                }}
              />
            </label>
            {brandLogoUrl && (
              <button
                type="button"
                disabled={logoBusy}
                onClick={async () => {
                  setLogoBusy(true);
                  try {
                    await api.deleteBrandLogo(activeBrandId);
                    setBrandLogoUrl("");
                    setBrandNotice("Brand logo removed.");
                    await loadSocialBrands();
                  } finally {
                    setLogoBusy(false);
                  }
                }}
                className="rounded-xl border border-rose-500/30 px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-zinc-400">Brand Name</label>
            <input
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-zinc-400">Niche / Category</label>
            <input
              value={brandNiche}
              onChange={(e) => setBrandNiche(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-zinc-400">Brand Stage</label>
            <select
              value={brandStage}
              onChange={(e) => setBrandStage(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2"
            >
              <option value="Early-Stage Startup">Early-Stage Startup (0–1 Phase)</option>
              <option value="Bootstrapped SaaS / Agency">Bootstrapped SaaS / Agency</option>
              <option value="D2C Brand (Pre-Scale)">D2C Consumer Brand</option>
              <option value="Growth-Stage Startup">Growth-Stage Startup</option>
              <option value="Personal Brand / Solo Founder">Solo Founder / Consultant</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-zinc-400">Target Audience</label>
            <input
              value={brandAudience}
              onChange={(e) => setBrandAudience(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-zinc-400">Core Product / Service Offer</label>
            <input
              value={brandOffer}
              onChange={(e) => setBrandOffer(e.target.value)}
              placeholder="e.g. AI WhatsApp CRM + retention automation for D2C healthcare brands"
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="font-medium text-indigo-400">
              Brand Overview (Max 200 Words — What you build, who buys it, differentiation &amp; founder truth)
            </label>
            <span className={`font-mono text-[11px] ${wordCount(brandOverview) > 200 ? "text-rose-400" : "text-zinc-400"}`}>
              {wordCount(brandOverview)} / 200 words
            </span>
          </div>
          <textarea
            rows={4}
            value={brandOverview}
            onChange={(e) => {
              const txt = e.target.value;
              const w = txt.trim().split(/\s+/).filter(Boolean);
              setBrandOverview(w.length > 200 ? w.slice(0, 200).join(" ") : txt);
            }}
            placeholder="Describe this brand in <=200 words: exact problem solved, ideal customer, pricing/offer edge, why buyers switch to you, and what clichés in your market drive you crazy..."
            className="w-full rounded-lg border border-indigo-500/40 bg-zinc-50 dark:bg-zinc-950 p-3 leading-relaxed outline-none focus:border-indigo-500"
          />
        </div>

        {brandStrategy?.positioning_thesis && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2">
            <div className="font-semibold text-emerald-400">15-Year Strategist Deep Brand Analysis</div>
            <p className="text-zinc-700 dark:text-zinc-200">{brandStrategy.positioning_thesis}</p>
            {brandStrategy.out_of_box_pillars?.length ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {brandStrategy.out_of_box_pillars.map((p, i) => (
                  <span key={i} className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                    {p}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-emerald-400">{brandNotice || ""}</span>
          <button
            type="submit"
            disabled={brandBusy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {brandBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Save &amp; Analyze Brand Overview
          </button>
        </div>
      </form>

      {/* Social AI — Unlimited Competitors (Names / IDs / Handles) */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <Users className="h-4 w-4 text-indigo-400" />
              Social AI — Tracked Competitors ({competitorsList.length} added · No Limit)
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Add unlimited competitor names, page IDs, handles, or profile URLs. Social AI tracks their ads, posts &amp; winning angles continuously.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCompBulkOpen((v) => !v)}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              {compBulkOpen ? "Single Entry" : "Bulk Paste Competitors"}
            </button>
            <button
              type="button"
              onClick={async () => {
                setCompBusy(true);
                setCompNotice(null);
                try {
                  const res = await api.scanCompetitorIntelligence();
                  setCompNotice(`Scanned ${res.scanned_competitors} competitor(s): found ${res.ads.length} ads & ${res.posts.length} posts.`);
                } catch (err: any) {
                  setCompNotice(err?.message || "Scan failed.");
                } finally {
                  setCompBusy(false);
                }
              }}
              disabled={compBusy || competitorsList.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {compBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              Scan Competitor Ads &amp; Posts
            </button>
          </div>
        </div>

        {compBulkOpen ? (
          <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">Paste unlimited competitor names, handles, IDs, or URLs (one per line or comma-separated)</span>
              <select
                value={compPlatform}
                onChange={(e) => setCompPlatform(e.target.value as SocialProfile["platform"])}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs"
              >
                <option value="linkedin">LinkedIn</option>
                <option value="instagram">Instagram</option>
                <option value="youtube">YouTube</option>
                <option value="facebook">Facebook</option>
                <option value="x">X / Twitter</option>
                <option value="web">Website</option>
              </select>
            </div>
            <textarea
              rows={4}
              value={compBulkText}
              onChange={(e) => setCompBulkText(e.target.value)}
              placeholder={"Freshworks\nSprinklr\nhttps://www.linkedin.com/company/yellow-ai/\n@haptik"}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-2.5 text-xs outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={handleBulkAddCompetitors}
              disabled={compBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add All Competitors
            </button>
          </div>
        ) : (
          <form onSubmit={handleAddCompetitor} className="grid gap-2.5 sm:grid-cols-12">
            <input
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              placeholder="Competitor Name (e.g. Yellow.ai)"
              className="sm:col-span-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
            />
            <select
              value={compPlatform}
              onChange={(e) => setCompPlatform(e.target.value as SocialProfile["platform"])}
              className="sm:col-span-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-2 outline-none"
            >
              <option value="linkedin">LinkedIn</option>
              <option value="instagram">Instagram</option>
              <option value="youtube">YouTube</option>
              <option value="facebook">Facebook</option>
              <option value="x">X / Twitter</option>
              <option value="web">Website</option>
            </select>
            <input
              value={compHandle}
              onChange={(e) => setCompHandle(e.target.value)}
              placeholder="Competitor Handle, ID, or Profile URL"
              className="sm:col-span-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={compBusy}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add Rival
            </button>
          </form>
        )}

        {compNotice && <div className="text-[11px] text-emerald-400">{compNotice}</div>}

        {competitorsList.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
            {competitorsList.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{c.name}</div>
                  <div className="truncate text-[10px] text-zinc-500">
                    {c.platform.toUpperCase()} · @{c.handle}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => api.deleteSocialProfile(c.id).then(loadSocialBrands)}
                  className="rounded p-1 text-zinc-500 hover:text-rose-400"
                  title="Remove competitor"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Social AI — Unlimited Reference Creatives & Videos Uploader */}
      <div className="rounded-xl border border-indigo-500/30 bg-white dark:bg-zinc-900/60 p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <Film className="h-4 w-4 text-indigo-400" />
              Social AI — Reference Creatives &amp; Videos ({referencesList.length} uploaded · No Limit)
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Upload unlimited winning images, carousels, and reference videos. Social AI extracts hook patterns, design layout, pacing &amp; virality DNA to power your ideas, drafts, and carousels.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-zinc-400">Reference Title (optional)</label>
            <input
              value={refTitle}
              onChange={(e) => setRefTitle(e.target.value)}
              placeholder="e.g. Competitor Reel — Fast Hook Breakdown"
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-zinc-400">Competitor / Brand Source (optional)</label>
            <input
              value={refCompName}
              onChange={(e) => setRefCompName(e.target.value)}
              placeholder="e.g. Synup / Birdeye / Custom"
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-zinc-400">What AI Should Emulate</label>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["Hook Pattern", "Visual Design", "Virality", "Video Pacing", "Storytelling", "Carousel Layout"].map((tg) => {
                const active = refTags.includes(tg);
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() =>
                      setRefTags((prev) => (prev.includes(tg) ? prev.filter((x) => x !== tg) : [...prev, tg]))
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition ${
                      active
                        ? "border-indigo-500 bg-indigo-500/15 text-indigo-300"
                        : "border-zinc-300 dark:border-zinc-700 text-zinc-500"
                    }`}
                  >
                    {tg}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-zinc-400">Creative / Hook / Virality Notes for AI</label>
          <textarea
            rows={2}
            value={refNotes}
            onChange={(e) => setRefNotes(e.target.value)}
            placeholder="Describe why this creative or video went viral (e.g. 'Opens with 2-sec bold warning overlay, crisp minimal UI mockup, problem-first story')..."
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-2.5 outline-none focus:border-indigo-500"
          />
        </div>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleUploadReferences(e.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-500/40 bg-indigo-500/5 px-4 py-6 text-center transition hover:border-indigo-500 hover:bg-indigo-500/10"
        >
          <input
            type="file"
            multiple
            accept="image/*,video/*,.mp4,.mov,.webm,.m4v,.mkv,.avi"
            className="hidden"
            onChange={(e) => {
              handleUploadReferences(e.target.files);
              e.target.value = "";
            }}
          />
          {refUploading ? (
            <div className="flex items-center gap-2 text-indigo-400 font-medium">
              <Loader2 className="h-4 w-4 animate-spin" /> Uploading &amp; extracting Creative / Video Virality DNA...
            </div>
          ) : (
            <>
              <Upload className="h-6 w-6 text-indigo-400 mb-2" />
              <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                Drop or Select Unlimited Reference Creatives &amp; Videos
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Supports multi-file upload: PNG, JPG, WEBP, GIF, MP4, MOV, WEBM — zero count cap
              </div>
            </>
          )}
        </label>

        {refNotice && (
          <div className={`text-[11px] ${refNotice.ok ? "text-emerald-400" : "text-rose-400"}`}>
            {refNotice.text}
          </div>
        )}

        {referencesList.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-2">
            {referencesList.map((ref) => (
              <div
                key={ref.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 p-3 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-400 truncate">
                      {ref.media_type === "video" ? <Video className="h-3.5 w-3.5 shrink-0" /> : <ImageIcon className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{ref.title}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => api.deleteSocialReference(ref.id).then(loadSocialBrands)}
                      className="rounded p-1 text-zinc-500 hover:text-rose-400"
                      title="Delete reference"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="aspect-video overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-black flex items-center justify-center">
                    {ref.media_type === "video" ? (
                      <video src={ref.media_url} controls className="h-full w-full object-cover" />
                    ) : (
                      <img src={ref.media_url} alt={ref.title} className="h-full w-full object-cover" />
                    )}
                  </div>
                  {ref.extracted_dna?.hook_pattern && (
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-300 line-clamp-2">
                      <span className="font-semibold text-indigo-400">Hook DNA:</span> {ref.extracted_dna.hook_pattern}
                    </div>
                  )}
                  {ref.extracted_dna?.exact_opening_hook && (
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                      <span className="font-semibold text-emerald-400">Ref Hook:</span> &ldquo;{ref.extracted_dna.exact_opening_hook}&rdquo;
                    </div>
                  )}
                  {ref.extracted_dna?.color_typography_vibe && (
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                      <span className="font-semibold text-sky-400">Visual Vibe:</span> {ref.extracted_dna.color_typography_vibe}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                    <div className="flex flex-wrap gap-1">
                      {(ref.focus_tags || []).slice(0, 3).map((t) => (
                        <span key={t} className="rounded bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                          {t}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setRefUploading(true);
                        setRefNotice(null);
                        try {
                          const r = await api.reanalyzeSocialReference(ref);
                          await loadSocialBrands();
                          setRefNotice({
                            ok: true,
                            text: `Re-analyzed '${ref.title}' via ${r.reference?.extracted_dna?.ai_provider || "AI"}.`,
                          });
                        } catch (err: any) {
                          setRefNotice({ ok: false, text: err?.message || "Re-analysis failed." });
                        } finally {
                          setRefUploading(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-300 hover:bg-indigo-500/20"
                    >
                      <Sparkles className="h-2.5 w-2.5" /> Analyze Video/Design
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Per-User SEO AI Connections: Unique Site Code, Lightspeed API Key, PageSpeed, GSC & GA4 */}
      {seoState && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSeoBusy(true);
            setSeoNotice(null);
            try {
              const s = await api.updateSeoSettings({
                site_id: seoState.site.id,
                domain: seoDomain.trim(),
                site_url: seoDomain.trim(),
                gsc_property: seoGscProp.trim(),
                ga4_property_id: seoGa4Prop.trim(),
                google_access_token: seoGoogleTok.trim() || undefined,
                pagespeed_api_key: seoPsiKey.trim() || undefined,
                lightspeed_api_key: seoLightspeedKey.trim() || undefined,
                lightspeed_endpoint: seoLightspeedUrl.trim(),
              });
              setSeoState(s);
              setSeoPsiKey("");
              setSeoLightspeedKey("");
              setSeoGoogleTok("");
              setSeoNotice({ ok: true, text: `Saved SEO connections for ${s.site.domain}. Unique verification code stays private to your account.` });
            } catch (err: any) {
              setSeoNotice({ ok: false, text: err?.message || "Failed to save SEO settings." });
            } finally {
              setSeoBusy(false);
            }
          }}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-zinc-900/60 p-6 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Globe className="h-4 w-4 text-indigo-400" />
                SEO AI — Per-Account Integrations, Lightspeed &amp; Unique Website Code
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">
                Isolated per user account: add your website domain, unique page-head tracking/verification code, Lightspeed API key, PageSpeed key, and connect Google Search Console &amp; GA4.
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                seoState.site.verification.verified ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"
              }`}
            >
              {seoState.site.verification.verified ? "Site Code Verified ✓" : "Code Verification Pending"}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-zinc-400">Your Website Domain</label>
              <input
                value={seoDomain}
                onChange={(e) => setSeoDomain(e.target.value)}
                placeholder="e.g. yoursite.com"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Google Search Console Property</label>
              <input
                value={seoGscProp}
                onChange={(e) => setSeoGscProp(e.target.value)}
                placeholder={`sc-domain:${seoDomain || "example.com"}`}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Google Analytics 4 (GA4) Property ID</label>
              <input
                value={seoGa4Prop}
                onChange={(e) => setSeoGa4Prop(e.target.value)}
                placeholder="properties/123456789"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-300">
                <Code2 className="h-3.5 w-3.5" /> Unique Website Header Code (Paste inside &lt;head&gt; of all pages)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(seoState.site.verification.script_snippet).catch(() => {});
                    setSeoCodeCopied(true);
                    setTimeout(() => setSeoCodeCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-800"
                >
                  <Copy className="h-3 w-3" /> {seoCodeCopied ? "Copied ✓" : "Copy Code"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setSeoBusy(true);
                    setSeoNotice(null);
                    try {
                      const r = await api.verifySeoSiteCode(seoState.site.id);
                      setSeoState(r.state);
                      setSeoNotice({ ok: r.verified, text: r.detail });
                    } catch (err: any) {
                      setSeoNotice({ ok: false, text: err?.message || "Verification failed." });
                    } finally {
                      setSeoBusy(false);
                    }
                  }}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                >
                  Verify Tag on {seoState.site.domain}
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[10.5px] text-zinc-300">
              {seoState.site.verification.script_snippet}
            </pre>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-zinc-400">
                Lightspeed API Key {seoState.site.lightspeed_configured ? `(${seoState.site.lightspeed_key_masked})` : ""}
              </label>
              <input
                type="password"
                value={seoLightspeedKey}
                onChange={(e) => setSeoLightspeedKey(e.target.value)}
                placeholder="Your per-account Lightspeed API key"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">
                Google PageSpeed API Key {seoState.site.pagespeed_configured ? `(${seoState.site.pagespeed_key_masked})` : ""}
              </label>
              <input
                type="password"
                value={seoPsiKey}
                onChange={(e) => setSeoPsiKey(e.target.value)}
                placeholder="AIza... (Core Web Vitals & Lighthouse)"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">
                Google OAuth Token (GSC + GA4) {seoState.site.google_oauth_connected ? "(Connected ✓)" : ""}
              </label>
              <input
                type="password"
                value={seoGoogleTok}
                onChange={(e) => setSeoGoogleTok(e.target.value)}
                placeholder="ya29.... or connect via OAuth"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px]">{seoNotice && <span className={seoNotice.ok ? "text-emerald-400" : "text-amber-400"}>{seoNotice.text}</span>}</div>
            <div className="flex flex-wrap gap-2">
              {seoState.site.google_oauth_available && (
                <a
                  href={api.getGoogleSeoOAuthStartUrl(seoState.site.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Zap className="h-3.5 w-3.5" /> Connect Google Search Console &amp; GA4
                </a>
              )}
              <button
                type="submit"
                disabled={seoBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {seoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save My SEO Connections
              </button>
            </div>
          </div>
        </form>
      )}

      {hasFullAccountAccess && currentUser && (
        <form onSubmit={handleSaveLimits} className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-zinc-900/70 p-5 text-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                <Gauge className="h-4 w-4 text-indigo-400" />
                API Key &amp; Per-Task Control Limits (Member Workspaces)
              </div>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Controls daily task quotas and lead caps applied to all member accounts. Owner (<span className="font-mono">omthakkar076@gmail.com</span>) is exempt.
              </p>
            </div>
            <button
              type="submit"
              disabled={limitsSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {limitsSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Control Limits
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { k: "lead_scrape_per_day", label: "Lead Scrapes / Day" },
              { k: "max_leads_per_scrape", label: "Max Leads / Scrape" },
              { k: "research_per_day", label: "Research Runs / Day" },
              { k: "social_ai_per_day", label: "Social AI Calls / Day" },
              { k: "outreach_per_day", label: "Outreach Triggers / Day" },
              { k: "ai_calls_per_day", label: "AI Chat & Pitch / Day" },
            ].map((item) => (
              <div key={item.k}>
                <label className="block text-[11px] text-zinc-400 mb-1">{item.label}</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={limits[item.k as keyof TaskControlLimits]}
                  onChange={(e) => setLimits((prev) => ({ ...prev, [item.k]: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            ))}
          </div>
          {limitsNotice && <div className="text-[11px] text-emerald-400">{limitsNotice}</div>}
        </form>
      )}

      {/* Per-User SEO AI Connections: Unique Site Code, Lightspeed API Key, PageSpeed, GSC & GA4 */}
      {seoState && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSeoBusy(true);
            setSeoNotice(null);
            try {
              const s = await api.updateSeoSettings({
                site_id: seoState.site.id,
                domain: seoDomain.trim(),
                site_url: seoDomain.trim(),
                gsc_property: seoGscProp.trim(),
                ga4_property_id: seoGa4Prop.trim(),
                google_access_token: seoGoogleTok.trim() || undefined,
                pagespeed_api_key: seoPsiKey.trim() || undefined,
                lightspeed_api_key: seoLightspeedKey.trim() || undefined,
                lightspeed_endpoint: seoLightspeedUrl.trim(),
              });
              setSeoState(s);
              setSeoPsiKey("");
              setSeoLightspeedKey("");
              setSeoGoogleTok("");
              setSeoNotice({ ok: true, text: `Saved SEO connections for ${s.site.domain}. Unique verification code stays private to your account.` });
            } catch (err: any) {
              setSeoNotice({ ok: false, text: err?.message || "Failed to save SEO settings." });
            } finally {
              setSeoBusy(false);
            }
          }}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-zinc-900/60 p-6 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Globe className="h-4 w-4 text-indigo-400" />
                SEO AI — Per-Account Integrations, Lightspeed &amp; Unique Website Code
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">
                Isolated per user account: add your website domain, unique page-head tracking/verification code, Lightspeed API key, PageSpeed key, and connect Google Search Console &amp; GA4.
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                seoState.site.verification.verified ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"
              }`}
            >
              {seoState.site.verification.verified ? "Site Code Verified ✓" : "Code Verification Pending"}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-zinc-400">Your Website Domain</label>
              <input
                value={seoDomain}
                onChange={(e) => setSeoDomain(e.target.value)}
                placeholder="e.g. yoursite.com"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Google Search Console Property</label>
              <input
                value={seoGscProp}
                onChange={(e) => setSeoGscProp(e.target.value)}
                placeholder={`sc-domain:${seoDomain || "example.com"}`}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">Google Analytics 4 (GA4) Property ID</label>
              <input
                value={seoGa4Prop}
                onChange={(e) => setSeoGa4Prop(e.target.value)}
                placeholder="properties/123456789"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-300">
                <Code2 className="h-3.5 w-3.5" /> Unique Website Header Code (Paste inside &lt;head&gt; of all pages)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(seoState.site.verification.script_snippet).catch(() => {});
                    setSeoCodeCopied(true);
                    setTimeout(() => setSeoCodeCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-800"
                >
                  <Copy className="h-3 w-3" /> {seoCodeCopied ? "Copied ✓" : "Copy Code"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setSeoBusy(true);
                    setSeoNotice(null);
                    try {
                      const r = await api.verifySeoSiteCode(seoState.site.id);
                      setSeoState(r.state);
                      setSeoNotice({ ok: r.verified, text: r.detail });
                    } catch (err: any) {
                      setSeoNotice({ ok: false, text: err?.message || "Verification failed." });
                    } finally {
                      setSeoBusy(false);
                    }
                  }}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                >
                  Verify Tag on {seoState.site.domain}
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[10.5px] text-zinc-300">
              {seoState.site.verification.script_snippet}
            </pre>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-zinc-400">
                Lightspeed API Key {seoState.site.lightspeed_configured ? `(${seoState.site.lightspeed_key_masked})` : ""}
              </label>
              <input
                type="password"
                value={seoLightspeedKey}
                onChange={(e) => setSeoLightspeedKey(e.target.value)}
                placeholder="Your per-account Lightspeed API key"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">
                Google PageSpeed API Key {seoState.site.pagespeed_configured ? `(${seoState.site.pagespeed_key_masked})` : ""}
              </label>
              <input
                type="password"
                value={seoPsiKey}
                onChange={(e) => setSeoPsiKey(e.target.value)}
                placeholder="AIza... (Core Web Vitals & Lighthouse)"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-400">
                Google OAuth Token (GSC + GA4) {seoState.site.google_oauth_connected ? "(Connected ✓)" : ""}
              </label>
              <input
                type="password"
                value={seoGoogleTok}
                onChange={(e) => setSeoGoogleTok(e.target.value)}
                placeholder="ya29.... or connect via OAuth"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px]">{seoNotice && <span className={seoNotice.ok ? "text-emerald-400" : "text-amber-400"}>{seoNotice.text}</span>}</div>
            <div className="flex flex-wrap gap-2">
              {seoState.site.google_oauth_available && (
                <a
                  href={api.getGoogleSeoOAuthStartUrl(seoState.site.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Zap className="h-3.5 w-3.5" /> Connect Google Search Console &amp; GA4
                </a>
              )}
              <button
                type="submit"
                disabled={seoBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {seoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save My SEO Connections
              </button>
            </div>
          </div>
        </form>
      )}

      {hasFullAccountAccess && currentUser && (
        <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-zinc-900/70 p-5 text-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                <Crown className="h-4 w-4" />
              </div>
              <div>
                <div className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                  Owner Admin &amp; Member Directory
                </div>
                <div className="text-[11px] text-zinc-500">
                  Exclusive Admin: <span className="font-mono text-amber-400">omthakkar076@gmail.com</span> · All other signups receive isolated Member access
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={loadClients}
              disabled={clientsLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${clientsLoading ? "animate-spin" : ""}`} />
              Refresh Roster ({clients.length})
            </button>
          </div>

          {clientsError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300">
              {clientsError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 uppercase">
                  <th className="py-2 pr-3">Profile / Company</th>
                  <th className="py-2 pr-3">Contact</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Owner Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {clients.map((c) => (
                  <tr key={c.id} className="align-middle">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{c.name}</div>
                      <div className="text-[11px] text-zinc-500">{c.company_name}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300">{c.email}</div>
                      <div className="font-mono text-[11px] text-zinc-500">{c.mobile}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      {c.is_owner ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          <Crown className="h-3 w-3" /> Owner · Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 border border-zinc-700 px-2.5 py-0.5 text-[10px] text-zinc-300">
                          <Users className="h-3 w-3" /> Member
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`text-[11px] font-medium ${
                          c.is_active !== false ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {c.is_active !== false ? "Active" : "Paused"}
                      </span>
                    </td>
                    <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                      {c.is_owner ? (
                        <span className="text-[11px] text-zinc-500">Protected Owner</span>
                      ) : (
                        <button
                          type="button"
                          disabled={clientBusyId === c.id}
                          onClick={() => toggleClientActive(c)}
                          className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-800"
                        >
                          {c.is_active !== false ? "Pause Access" : "Activate"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!clients.length && !clientsLoading && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-zinc-500">
                      No registered member profiles found yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {hasFullAccountAccess && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 text-xs space-y-4">
          <div className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Backend Security Services, Runtime &amp; System Error Log (Owner Only)
          </div>
          {adminControls?.auth_status && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="text-[11px] text-zinc-500">Profile Database</div>
                <div className="mt-1 font-mono font-medium text-emerald-400">
                  {adminControls.auth_status.storage_configured
                    ? adminControls.auth_status.storage_backend
                    : "Not Configured"}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="text-[11px] text-zinc-500">Email OTP Provider</div>
                <div className="mt-1 font-mono font-medium text-emerald-400">
                  {adminControls.auth_status.email_otp_configured
                    ? adminControls.auth_status.email_otp_provider
                    : "Not Configured"}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="text-[11px] text-zinc-500">Runtime Engine</div>
                <div className="mt-1 font-mono text-zinc-200">
                  {settings?.runtime || "local"} · {settings?.agent_reach_bin || "Ready"}
                </div>
              </div>
            </div>
          )}

          {adminControls?.error_logs?.length ? (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Recent Backend Errors ({adminControls.error_logs.length})
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {adminControls.error_logs.map((er) => (
                  <div key={er.id} className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between text-rose-300 font-mono">
                      <span>[{er.source}] {er.code}</span>
                      <span className="text-zinc-500">{er.created_at}</span>
                    </div>
                    <div className="text-zinc-300 mt-0.5">{er.message}</div>
                    {er.user_email && <div className="text-zinc-500 text-[10px]">User: {er.user_email}</div>}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-zinc-500">No backend technical errors recorded.</div>
          )}
        </div>
      )}
    </div>
  );
}
