import { put as blobClientPut } from "@vercel/blob/client";
import type {
  AdminControlsResponse,
  AppSettings,
  ChannelInfo,
  BrandStrategy,
  ClientAuthStatus,
  ClientAuthSuccessResponse,
  ClientSessionResponse,
  ClientUser,
  DailySocialBrief,
  InstagramOAuthStatus,
  LeadAccuracyMode,
  LeadCandidate,
  LeadCompanyType,
  LeadDiscoverResponse,
  LeadScrapeResponse,
  LeadSearchEngine,
  OutreachCampaignResponse,
  OutreachConfig,
  OutreachStatusResponse,
  OverviewResponse,
  ReportData,
  ResearchDepth,
  ResearchMode,
  ResearchTaskBundle,
  SavedLeadReport,
  ScrapedLead,
  SignupOtpRequestResponse,
  SeoAiState,
  SeoBlogDraft,
  SeoChatMessage,
  SeoWindow,
  SocialAiState,
  SocialBrand,
  SocialCompetitorAd,
  SocialCompetitorPost,
  SocialCreative,
  SocialGoals,
  SocialIdea,
  SocialProfile,
  SocialReferenceAsset,
  SocialTrend,
  SocialVoice,
  TaskControlLimits,
  UserUsageSummary,
} from "./types";

const AI_CONFIG_KEY = "reach_ai_config_v1";
const OUTREACH_CONFIG_KEY = "reach_outreach_config_v1";
let runtimeMode: "local" | "vercel-cloud" = "local";
let activeUserScopeId: string | null = null;
let activeUserIsOwner = false;
let activeUserCompanyName = "";
let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;

function isPlaceholderBrandName(name?: string | null): boolean {
  const n = String(name || "").trim().toLowerCase();
  return !n || n === "my brand" || n === "brand" || n === "reach brand";
}

function resizeLogoToDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read logo file."));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || "");
      if (isSvg) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || maxDim;
          const h = img.naturalHeight || maxDim;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.clearRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function scopedKey(base: string): string {
  return activeUserScopeId ? `${base}_${activeUserScopeId}` : `${base}_anon`;
}

function scheduleCloudWorkspaceSync(): void {
  if (typeof window === "undefined" || !activeUserScopeId || runtimeMode !== "vercel-cloud") return;
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    const bundles = readCloudBundles();
    const lead_reports = readCloudLeadReports();
    const social = readCloudSocial();
    const excl = getCloudLeadExclusions();
    fetch(apiUrl("/api/workspace/state"), {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bundles,
        lead_reports,
        excluded_domains: excl.exclude_domains,
        excluded_companies: excl.exclude_companies,
        social,
      }),
    }).catch(() => {});
  }, 500);
}

export function setClientStorageScope(userId: string | null, isOwner: boolean, companyName?: string): void {
  activeUserScopeId = userId ? userId.trim() : null;
  activeUserIsOwner = Boolean(isOwner);
  activeUserCompanyName = userId && companyName ? companyName.trim() : "";
  // Remove legacy unscoped workspace caches so profiles never see prior account data
  if (typeof window !== "undefined") {
    try {
      for (const legacyKey of [
        "reach_cloud_bundles_v1",
        "reach_cloud_social_v1",
        "reach_saved_lead_reports_v1",
        "reach_excluded_leads_v1",
      ]) {
        localStorage.removeItem(legacyKey);
      }
    } catch {}
  }
}

export async function hydrateCloudWorkspace(): Promise<void> {
  if (!activeUserScopeId) return;
  try {
    const res = await request<{ workspace?: any }>("/api/workspace/state");
    const ws = res?.workspace;
    if (!ws || typeof window === "undefined") return;
    if (Array.isArray(ws.bundles)) {
      localStorage.setItem(scopedKey("reach_cloud_bundles_v2"), JSON.stringify(ws.bundles.slice(0, 50)));
    }
    if (Array.isArray(ws.lead_reports)) {
      localStorage.setItem(scopedKey("reach_saved_lead_reports_v2"), JSON.stringify(ws.lead_reports.slice(0, 60)));
    }
    if (ws.social && typeof ws.social === "object") {
      localStorage.setItem(scopedKey("reach_cloud_social_v2"), JSON.stringify(ws.social));
    }
    if (Array.isArray(ws.excluded_domains) || Array.isArray(ws.excluded_companies)) {
      localStorage.setItem(
        scopedKey("reach_excluded_leads_v2"),
        JSON.stringify({
          domains: Array.isArray(ws.excluded_domains) ? ws.excluded_domains.slice(0, 2000) : [],
          companies: Array.isArray(ws.excluded_companies) ? ws.excluded_companies.slice(0, 2000) : [],
        })
      );
    }
  } catch {}
}

export function getOutreachConfig(): OutreachConfig {
  if (typeof window === "undefined" || !activeUserIsOwner) return { email_mode: "none", whatsapp_mode: "none" };
  try {
    const raw = localStorage.getItem(OUTREACH_CONFIG_KEY);
    return raw ? JSON.parse(raw) : { email_mode: "none", whatsapp_mode: "none" };
  } catch {
    return { email_mode: "none", whatsapp_mode: "none" };
  }
}

export function saveOutreachConfig(patch: Partial<OutreachConfig>): OutreachConfig {
  if (!activeUserIsOwner) return { email_mode: "none", whatsapp_mode: "none" };
  const cur = getOutreachConfig();
  const next: OutreachConfig = { ...cur, ...patch };
  if (typeof window !== "undefined") {
    localStorage.setItem(OUTREACH_CONFIG_KEY, JSON.stringify(next));
  }
  return next;
}

export interface LocalAiConfig {
  provider: "gemini" | "anthropic" | "openai_compatible";
  gemini_api_key?: string;
  gemini_model?: string;
  anthropic_api_key?: string;
  anthropic_model?: string;
  openai_api_key?: string;
  openai_base_url?: string;
  openai_model?: string;
}

export function getRuntimeMode(): "local" | "vercel-cloud" {
  return runtimeMode;
}

export function getLocalAiConfig(): LocalAiConfig {
  if (typeof window === "undefined" || !activeUserIsOwner) return { provider: "gemini" };
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    return raw ? JSON.parse(raw) : { provider: "gemini" };
  } catch {
    return { provider: "gemini" };
  }
}

export function saveLocalAiConfig(patch: Partial<LocalAiConfig>): LocalAiConfig {
  if (!activeUserIsOwner) return { provider: "gemini" };
  const cur = getLocalAiConfig();
  const next: LocalAiConfig = { ...cur, ...patch };
  if (typeof window !== "undefined") {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
  }
  return next;
}

function readCloudBundles(): ResearchTaskBundle[] {
  if (typeof window === "undefined" || !activeUserScopeId) return [];
  try {
    const raw = localStorage.getItem(scopedKey("reach_cloud_bundles_v2"));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeCloudBundles(bundles: ResearchTaskBundle[]): void {
  if (typeof window === "undefined" || !activeUserScopeId) return;
  localStorage.setItem(scopedKey("reach_cloud_bundles_v2"), JSON.stringify(bundles.slice(0, 50)));
  scheduleCloudWorkspaceSync();
}

function upsertCloudBundle(bundle: ResearchTaskBundle): void {
  const list = readCloudBundles().filter((b) => b.task.id !== bundle.task.id);
  list.unshift(bundle);
  writeCloudBundles(list);
}

function readCloudSocial(): SocialAiState | null {
  if (typeof window === "undefined" || !activeUserScopeId) return null;
  try {
    const raw = localStorage.getItem(scopedKey("reach_cloud_social_v2"));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCloudSocial(state: SocialAiState): void {
  if (typeof window === "undefined" || !activeUserScopeId) return;
  try {
    localStorage.setItem(scopedKey("reach_cloud_social_v2"), JSON.stringify(state));
    scheduleCloudWorkspaceSync();
  } catch {}
}

function readCloudLeadReports(): SavedLeadReport[] {
  if (typeof window === "undefined" || !activeUserScopeId) return [];
  try {
    const raw = localStorage.getItem(scopedKey("reach_saved_lead_reports_v2"));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeCloudLeadReports(reports: SavedLeadReport[]): void {
  if (typeof window === "undefined" || !activeUserScopeId) return;
  try {
    localStorage.setItem(scopedKey("reach_saved_lead_reports_v2"), JSON.stringify(reports.slice(0, 60)));
    scheduleCloudWorkspaceSync();
  } catch {}
}

function getCloudLeadExclusions(): { exclude_domains: string[]; exclude_companies: string[] } {
  if (typeof window === "undefined" || !activeUserScopeId) return { exclude_domains: [], exclude_companies: [] };
  const doms = new Set<string>();
  const comps = new Set<string>();
  try {
    const raw = localStorage.getItem(scopedKey("reach_excluded_leads_v2"));
    if (raw) {
      const parsed = JSON.parse(raw);
      (parsed.domains || []).forEach((d: string) => doms.add(String(d).toLowerCase()));
      (parsed.companies || []).forEach((c: string) => comps.add(String(c).toLowerCase()));
    }
  } catch {}
  for (const rep of readCloudLeadReports()) {
    for (const l of rep.leads || []) {
      if (l.website) doms.add(l.website.toLowerCase());
      if (l.domain) doms.add(l.domain.toLowerCase());
      if (l.company_name) comps.add(l.company_name.toLowerCase());
    }
  }
  return { exclude_domains: Array.from(doms), exclude_companies: Array.from(comps) };
}

function recordCloudLeadExclusions(leads: ScrapedLead[]): void {
  if (typeof window === "undefined" || !activeUserScopeId || !leads.length) return;
  const cur = getCloudLeadExclusions();
  const doms = new Set(cur.exclude_domains);
  const comps = new Set(cur.exclude_companies);
  for (const l of leads) {
    if (l.website) doms.add(l.website.toLowerCase());
    if (l.domain) doms.add(l.domain.toLowerCase());
    if (l.company_name) comps.add(l.company_name.toLowerCase());
  }
  try {
    localStorage.setItem(
      scopedKey("reach_excluded_leads_v2"),
      JSON.stringify({ domains: Array.from(doms).slice(0, 2000), companies: Array.from(comps).slice(0, 2000) })
    );
    scheduleCloudWorkspaceSync();
  } catch {}
}

export function getApiBaseUrl(): string {
  const override = typeof window !== "undefined" ? localStorage.getItem("reach_api_base") : null;
  const envBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  const raw = (override ?? envBase ?? "").trim();
  return raw.replace(/\/+$/, "");
}

export function setApiBaseUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (cleaned) {
    localStorage.setItem("reach_api_base", cleaned);
  } else {
    localStorage.removeItem("reach_api_base");
  }
}

export function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export interface ApiRequestError extends Error {
  status?: number;
  code?: string;
  missing_setup?: string[];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const baseHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (activeUserIsOwner) {
    baseHeaders["X-Ai-Config"] = JSON.stringify(getLocalAiConfig());
    baseHeaders["X-Outreach-Config"] = JSON.stringify(getOutreachConfig());
  }
  try {
    res = await fetch(apiUrl(path), {
      credentials: "include",
      headers: {
        ...baseHeaders,
        ...(init?.headers || {}),
      },
      ...init,
    });
  } catch {
    throw new Error("Unable to reach the service right now. Please try again shortly.");
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("Unexpected non-JSON response from backend.");
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    const err = new Error(body.detail || `HTTP ${res.status}`) as ApiRequestError;
    err.status = res.status;
    if (body.code) err.code = String(body.code);
    if (Array.isArray(body.missing_setup)) err.missing_setup = body.missing_setup.map(String);
    throw err;
  }
  return res.json();
}

export function downloadBundleReport(bundle: ResearchTaskBundle, format: "md" | "json" | "pdf"): void {
  const report = bundle.report;
  if (!report) return;

  if (runtimeMode === "local") {
    window.open(apiUrl(`/api/reports/${encodeURIComponent(report.id)}/export?format=${format}`), "_blank");
    return;
  }

  if (format === "json") {
    const blob = new Blob([JSON.stringify({ report, channel_runs: bundle.channel_runs, items: bundle.items }, null, 2)], {
      type: "application/json",
    });
    triggerDownload(blob, `${report.id}.json`);
    return;
  }

  const md = [
    `# ${report.title}`,
    "",
    `- **Query:** ${report.query}`,
    `- **Mode:** ${report.mode}`,
    `- **Generated:** ${report.created_at}`,
    `- **Synthesis:** ${report.ai_provider || "N/A"}`,
    "",
    "## Executive Summary",
    report.summary,
    "",
    "## Key Findings",
    ...(report.key_findings.length ? report.key_findings.map((f) => `- ${f}`) : ["- None"]),
    "",
    "## Synthesis",
    report.ai_synthesis || "",
    "",
    "## Sources",
    ...bundle.items.map((it, idx) => `- [${idx + 1}] ${it.title || it.url || "Untitled"} (${it.channel}) ${it.url || ""}`),
  ].join("\n");

  if (format === "md") {
    triggerDownload(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${report.id}.md`);
    return;
  }

  // Printable PDF via browser print dialog in cloud mode
  const win = window.open("", "_blank");
  if (win) {
    win.document.write(
      `<html><head><title>${report.title}</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:40px auto;line-height:1.5;color:#111}pre{white-space:pre-wrap;font-family:inherit}</style></head><body><pre>${md
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")}</pre></body></html>`
    );
    win.document.close();
    win.print();
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  checkHealth: () =>
    request<{ ok: boolean; runtime?: "local" | "vercel-cloud"; agent_reach_found: boolean; agent_reach_version: string | null }>("/api/health"),

  getOverview: async (): Promise<OverviewResponse> => {
    const res = await request<OverviewResponse>("/api/overview");
    runtimeMode = res.runtime === "vercel-cloud" ? "vercel-cloud" : "local";
    if (runtimeMode === "vercel-cloud") {
      const bundles = readCloudBundles();
      const leadReps = readCloudLeadReports();
      return {
        ...res,
        metrics: {
          ...res.metrics,
          total_tasks: bundles.length,
          completed_tasks: bundles.filter((b) => b.task.status === "completed").length,
          failed_tasks: bundles.filter((b) => b.task.status === "failed").length,
          saved_lead_reports: leadReps.length,
          total_scraped_leads: leadReps.reduce((acc, r) => acc + (r.total_leads || r.leads?.length || 0), 0),
        },
        recent_tasks: bundles.slice(0, 6).map((b) => ({
          id: b.task.id,
          query: b.task.query,
          mode: b.task.mode,
          depth: b.task.depth,
          channels: b.task.channels,
          status: b.task.status,
          progress: b.task.progress,
          created_at: b.task.created_at,
        })),
        recent_reports: bundles
          .filter((b) => b.report)
          .slice(0, 5)
          .map((b) => b.report!),
      };
    }
    return res;
  },

  getChannels: async () => {
    const res = await request<{
      runtime?: "local" | "vercel-cloud";
      agent_reach_bin: string | null;
      version: string | null;
      install_method: string | null;
      tools: Array<{ tool: string; version?: string; scope?: string }>;
      browser: Record<string, any>;
      channels: ChannelInfo[];
    }>("/api/channels");
    if (res.runtime === "vercel-cloud") runtimeMode = "vercel-cloud";
    return res;
  },

  runDiagnostics: () => request<any>("/api/channels/diagnostics", { method: "POST" }),
  testChannel: (channel: string) => request<any>(`/api/channels/${encodeURIComponent(channel)}/test`, { method: "POST" }),

  startResearch: async (payload: {
    query: string;
    mode: ResearchMode;
    depth: ResearchDepth;
    channels: string[];
    max_results: number;
    allow_public_fallback: boolean;
    target_url?: string;
  }): Promise<{ task_id: string; status: string; bundle?: ResearchTaskBundle }> => {
    const res = await request<{ task_id: string; status: string; bundle?: ResearchTaskBundle }>("/api/research", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.bundle) {
      runtimeMode = "vercel-cloud";
      upsertCloudBundle(res.bundle);
    }
    return res;
  },

  getResearch: async (taskId: string): Promise<ResearchTaskBundle> => {
    if (runtimeMode === "vercel-cloud") {
      const found = readCloudBundles().find((b) => b.task.id === taskId);
      if (found) return found;
    }
    return request<ResearchTaskBundle>(`/api/research/${encodeURIComponent(taskId)}`);
  },

  getHistory: async (q = ""): Promise<{ tasks: any[] }> => {
    if (runtimeMode === "vercel-cloud") {
      const term = q.trim().toLowerCase();
      const tasks = readCloudBundles()
        .filter((b) => !term || b.task.query.toLowerCase().includes(term) || b.task.mode.toLowerCase().includes(term))
        .map((b) => ({
          id: b.task.id,
          query: b.task.query,
          mode: b.task.mode,
          depth: b.task.depth,
          channels: b.task.channels,
          status: b.task.status,
          progress: b.task.progress,
          report_id: b.report?.id || null,
          created_at: b.task.created_at,
          completed_at: b.task.completed_at,
        }));
      return { tasks };
    }
    return request<{ tasks: any[] }>(`/api/history?q=${encodeURIComponent(q)}`);
  },

  deleteHistory: async (taskId: string): Promise<{ ok: boolean }> => {
    if (runtimeMode === "vercel-cloud") {
      writeCloudBundles(readCloudBundles().filter((b) => b.task.id !== taskId));
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/history/${encodeURIComponent(taskId)}`, { method: "DELETE" });
  },

  getReports: async (q = ""): Promise<{ reports: ReportData[] }> => {
    if (runtimeMode === "vercel-cloud") {
      const term = q.trim().toLowerCase();
      const reports = readCloudBundles()
        .map((b) => b.report)
        .filter((r): r is ReportData => Boolean(r))
        .filter((r) => !term || r.title.toLowerCase().includes(term) || r.summary.toLowerCase().includes(term));
      return { reports };
    }
    return request<{ reports: ReportData[] }>(`/api/reports?q=${encodeURIComponent(q)}`);
  },

  deleteReport: async (reportId: string): Promise<{ ok: boolean }> => {
    if (runtimeMode === "vercel-cloud") {
      writeCloudBundles(readCloudBundles().filter((b) => b.report?.id !== reportId));
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/reports/${encodeURIComponent(reportId)}`, { method: "DELETE" });
  },

  sendAssistantMessage: async (taskId: string, question: string, bundle?: ResearchTaskBundle) => {
    const res = await request<{ role: "assistant"; content: string; provider: string; created_at: string }>(
      "/api/assistant/chat",
      {
        method: "POST",
        body: JSON.stringify({ task_id: taskId, question, bundle }),
      }
    );
    if (runtimeMode === "vercel-cloud" && bundle) {
      const now = new Date().toISOString();
      const updated: ResearchTaskBundle = {
        ...bundle,
        chat: [
          ...bundle.chat,
          { role: "user", content: question, created_at: now },
          { role: "assistant", content: res.content, provider: res.provider, created_at: res.created_at },
        ],
      };
      upsertCloudBundle(updated);
    }
    return res;
  },

  fetchYouTubeSubtitle: (target: string, lang = "en,en-orig") =>
    request<any>("/api/tools/youtube/subtitle", { method: "POST", body: JSON.stringify({ target, lang }) }),
  fetchGitHubRepo: (target: string) =>
    request<any>("/api/tools/github/read", { method: "POST", body: JSON.stringify({ target }) }),
  fetchWebPage: (target: string) =>
    request<any>("/api/tools/web/read", { method: "POST", body: JSON.stringify({ target }) }),

  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: async (payload: Record<string, any>) => {
    saveLocalAiConfig({
      provider: payload.ai_provider,
      gemini_api_key: payload.gemini_api_key,
      gemini_model: payload.gemini_model,
      anthropic_api_key: payload.anthropic_api_key,
      anthropic_model: payload.anthropic_model,
      openai_api_key: payload.openai_api_key,
      openai_base_url: payload.openai_base_url,
      openai_model: payload.openai_model,
    });
    return request<AppSettings>("/api/settings", { method: "PUT", body: JSON.stringify(payload) });
  },
  testAI: () => request<{ ok: boolean; provider: string; message: string }>("/api/settings/test-ai", { method: "POST" }),

  discoverLeads: (payload: {
    industry: string;
    service_type: string;
    location: string;
    client_profile: string;
    company_type?: LeadCompanyType;
    accuracy_mode?: LeadAccuracyMode;
    sources: string[];
    engine: LeadSearchEngine;
    max_results: number;
  }) => {
    const excl = getCloudLeadExclusions();
    return request<LeadDiscoverResponse>("/api/leads/discover", {
      method: "POST",
      body: JSON.stringify({ ...payload, ...excl }),
    });
  },

  enrichLeadBatch: (candidates: LeadCandidate[], service_type: string, accuracy_mode: LeadAccuracyMode = "deep") => {
    const excl = getCloudLeadExclusions();
    return request<{ leads: ScrapedLead[]; count: number }>("/api/leads/enrich-batch", {
      method: "POST",
      body: JSON.stringify({ candidates, service_type, accuracy_mode, ...excl }),
    });
  },

  scrapeLeads: async (payload: {
    industry: string;
    service_type: string;
    location: string;
    client_profile: string;
    company_type?: LeadCompanyType;
    accuracy_mode?: LeadAccuracyMode;
    sources: string[];
    engine: LeadSearchEngine;
    max_results: number;
  }) => {
    const excl = getCloudLeadExclusions();
    const res = await request<LeadScrapeResponse>("/api/leads/scrape", {
      method: "POST",
      body: JSON.stringify({ ...payload, ...excl }),
    });
    if (res.leads?.length) recordCloudLeadExclusions(res.leads);
    return res;
  },

  saveLeadReport: async (payload: LeadScrapeResponse): Promise<{ report: SavedLeadReport; excluded_count: number }> => {
    recordCloudLeadExclusions(payload.leads || []);
    if (runtimeMode === "vercel-cloud") {
      const report: SavedLeadReport = {
        ...payload,
        id: payload.id || `leadrep_${Date.now().toString(36)}`,
        title: payload.title || `${payload.industry} · ${payload.service_type} (${payload.location})`,
        hot_leads: (payload.leads || []).filter((l) => l.heat_tier === "hot").length,
        created_at: payload.scraped_at || new Date().toISOString(),
      };
      const next = [report, ...readCloudLeadReports().filter((r) => r.id !== report.id)];
      writeCloudLeadReports(next);
      return { report, excluded_count: getCloudLeadExclusions().exclude_domains.length };
    }
    return request<{ report: SavedLeadReport; excluded_count: number }>("/api/leads/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getLeadReports: async (q = ""): Promise<{ reports: SavedLeadReport[]; excluded_count: number }> => {
    if (runtimeMode === "vercel-cloud") {
      const term = q.trim().toLowerCase();
      const reports = readCloudLeadReports().filter(
        (r) =>
          !term ||
          r.title.toLowerCase().includes(term) ||
          r.industry.toLowerCase().includes(term) ||
          r.service_type.toLowerCase().includes(term) ||
          r.location.toLowerCase().includes(term)
      );
      return { reports, excluded_count: getCloudLeadExclusions().exclude_domains.length };
    }
    return request<{ reports: SavedLeadReport[]; excluded_count: number }>(`/api/leads/reports?q=${encodeURIComponent(q)}`);
  },

  deleteLeadReport: async (reportId: string): Promise<{ ok: boolean }> => {
    if (runtimeMode === "vercel-cloud") {
      writeCloudLeadReports(readCloudLeadReports().filter((r) => r.id !== reportId));
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/leads/reports/${encodeURIComponent(reportId)}`, { method: "DELETE" });
  },

  getExcludedLeadCount: async (): Promise<{ excluded_count: number }> => {
    if (runtimeMode === "vercel-cloud") {
      return { excluded_count: getCloudLeadExclusions().exclude_domains.length };
    }
    return request<{ excluded_count: number }>("/api/leads/excluded");
  },

  generateLeadPitch: (lead: ScrapedLead, service_type: string) =>
    request<{ pitch: string; provider: string }>("/api/leads/pitch", {
      method: "POST",
      body: JSON.stringify({ lead, service_type }),
    }),

  getOutreachStatus: () => request<OutreachStatusResponse>("/api/outreach/status"),

  triggerOutreachCampaign: (payload: {
    leads: ScrapedLead[];
    channels: Array<"email" | "whatsapp">;
    service_type: string;
    email_subject: string;
    email_body: string;
    whatsapp_message: string;
  }) =>
    request<OutreachCampaignResponse>("/api/outreach/trigger", {
      method: "POST",
      body: JSON.stringify({ ...payload, outreach_config: getOutreachConfig() }),
    }),

  // Social AI Workspace APIs (works seamlessly in both Local SQLite 24/7 mode and Vercel Cloud mode)
  getSocialAiState: async (): Promise<SocialAiState> => {
    const res = await request<SocialAiState>("/api/social-ai/state");
    if (res.runtime === "vercel-cloud") runtimeMode = "vercel-cloud";
    if (runtimeMode === "vercel-cloud") {
      const local = readCloudSocial();
      if (local) {
        const mergedGoals = { ...res.goals, ...local.goals };
        if (isPlaceholderBrandName(mergedGoals.brand_name) && activeUserCompanyName) {
          mergedGoals.brand_name = activeUserCompanyName;
        }
        const syncedBrands = (
          local.brands?.length
            ? local.brands
            : [{ ...mergedGoals, id: mergedGoals.active_brand_id || "brand_default", is_active: true }]
        ).map((b) =>
          b.id === (mergedGoals.active_brand_id || "brand_default") || b.is_active
            ? {
                ...b,
                brand_name: isPlaceholderBrandName(b.brand_name) && activeUserCompanyName ? activeUserCompanyName : b.brand_name,
              }
            : b
        );
        return {
          ...local,
          goals: mergedGoals,
          brands: syncedBrands,
          voices: mergedGoals.voices || local.voices || [],
          ideas: local.ideas || [],
          competitor_ads: local.competitor_ads || [],
          competitor_posts: local.competitor_posts || [],
          references: local.references || [],
          daily_briefs: local.daily_briefs || [],
        };
      }
      const seededGoals = {
        ...res.goals,
        brand_name: isPlaceholderBrandName(res.goals?.brand_name) && activeUserCompanyName ? activeUserCompanyName : res.goals.brand_name,
      };
      const seeded: SocialAiState = {
        ...res,
        goals: seededGoals,
        brands: [{ ...seededGoals, id: seededGoals.active_brand_id || "brand_default", is_active: true }],
      };
      writeCloudSocial(seeded);
      return seeded;
    }
    if (isPlaceholderBrandName(res.goals?.brand_name) && activeUserCompanyName) {
      res.goals.brand_name = activeUserCompanyName;
    }
    return res;
  },

  upsertSocialBrand: async (payload: Partial<SocialBrand> & { activate?: boolean }): Promise<{ brand: SocialBrand; goals: SocialGoals; brands: SocialBrand[] }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = await api.getSocialAiState();
      const bid = payload.id || `brand_${Date.now().toString(36)}`;
      const existing = (cur.brands || []).find((b) => b.id === bid);
      const brand: SocialBrand = {
        id: bid,
        brand_name: payload.brand_name || existing?.brand_name || "New Brand",
        niche: payload.niche || existing?.niche || cur.goals.niche,
        brand_stage: payload.brand_stage || existing?.brand_stage || "Early-Stage Startup",
        brand_overview: payload.brand_overview ?? existing?.brand_overview ?? "",
        brand_logo_url: payload.brand_logo_url ?? existing?.brand_logo_url ?? "",
        what_we_do: payload.what_we_do ?? existing?.what_we_do ?? "",
        real_proof_points: payload.real_proof_points ?? existing?.real_proof_points ?? "",
        content_dna: payload.content_dna || existing?.content_dna || cur.goals.content_dna,
        target_audience: payload.target_audience || existing?.target_audience || cur.goals.target_audience,
        voice_persona: payload.voice_persona || existing?.voice_persona || cur.goals.voice_persona,
        brand_primary_hex: payload.brand_primary_hex || existing?.brand_primary_hex || "#0f172a",
        brand_accent_hex: payload.brand_accent_hex || existing?.brand_accent_hex || "#6366f1",
        brand_strategy: payload.brand_strategy || existing?.brand_strategy || {},
        is_active: payload.activate !== false,
      };
      const otherBrands = (cur.brands || []).filter((b) => b.id !== bid).map((b) => ({ ...b, is_active: payload.activate === false ? b.is_active : false }));
      const nextBrands = [brand, ...otherBrands];
      const nextGoals: SocialGoals = payload.activate === false ? cur.goals : { ...cur.goals, ...brand, active_brand_id: bid };
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { brand, goals: nextGoals, brands: nextBrands };
    }
    return request<{ brand: SocialBrand; goals: SocialGoals; brands: SocialBrand[] }>("/api/social-ai/brands", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  activateSocialBrand: async (brandId: string): Promise<{ goals: SocialGoals; brands: SocialBrand[] }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = await api.getSocialAiState();
      const target = (cur.brands || []).find((b) => b.id === brandId);
      if (!target) throw new Error("Brand not found.");
      const nextBrands = (cur.brands || []).map((b) => ({ ...b, is_active: b.id === brandId }));
      const nextGoals: SocialGoals = { ...cur.goals, ...target, active_brand_id: target.id };
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { goals: nextGoals, brands: nextBrands };
    }
    return request<{ goals: SocialGoals; brands: SocialBrand[] }>(`/api/social-ai/brands/${encodeURIComponent(brandId)}/activate`, {
      method: "POST",
    });
  },

  deleteSocialBrand: async (brandId: string): Promise<{ ok: boolean; goals: SocialGoals; brands: SocialBrand[] }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = await api.getSocialAiState();
      const rem = (cur.brands || []).filter((b) => b.id !== brandId);
      if (!rem.length) throw new Error("Keep at least one brand profile.");
      const active = rem[0];
      const nextBrands = rem.map((b, i) => ({ ...b, is_active: i === 0 }));
      const nextGoals: SocialGoals = { ...cur.goals, ...active, active_brand_id: active.id };
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { ok: true, goals: nextGoals, brands: nextBrands };
    }
    return request<{ ok: boolean; goals: SocialGoals; brands: SocialBrand[] }>(`/api/social-ai/brands/${encodeURIComponent(brandId)}`, {
      method: "DELETE",
    });
  },

  analyzeSocialBrand: async (payload?: { brand_id?: string; brand_overview?: string }): Promise<{ goals: SocialGoals; strategy: BrandStrategy }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = await api.getSocialAiState();
      const res = await request<{ goals: SocialGoals; strategy: BrandStrategy }>("/api/social-ai/brands/analyze", {
        method: "POST",
        body: JSON.stringify({ ...payload, goals: cur.goals }),
      });
      const bid = cur.goals.active_brand_id || "brand_default";
      const nextGoals: SocialGoals = { ...cur.goals, ...res.goals, brand_strategy: res.strategy };
      const nextBrands = (cur.brands || []).map((b) =>
        b.id === bid ? { ...b, brand_overview: nextGoals.brand_overview, brand_strategy: res.strategy } : b
      );
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { goals: nextGoals, strategy: res.strategy };
    }
    return request<{ goals: SocialGoals; strategy: BrandStrategy }>("/api/social-ai/brands/analyze", {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  renderCreativeHtml: async (
    creative: SocialCreative,
    theme?: string,
    goalsOverride?: SocialGoals
  ): Promise<{ image_html?: string; carousel_html: string; video_html: string }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    return request<{ image_html?: string; carousel_html: string; video_html: string }>("/api/social-ai/creatives/render-html", {
      method: "POST",
      body: JSON.stringify({ creative, theme, goals: goalsOverride || cur?.goals }),
    });
  },

  uploadBrandLogo: async (brandId: string, file: File): Promise<{ brand_logo_url: string; goals: SocialGoals }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await api.getSocialAiState());
      const logoUrl = await resizeLogoToDataUrl(file, 256);
      const nextBrands = (cur.brands || []).map((b) => (b.id === brandId ? { ...b, brand_logo_url: logoUrl } : b));
      const isAct = (cur.goals.active_brand_id || "brand_default") === brandId;
      const nextGoals: SocialGoals = isAct ? { ...cur.goals, brand_logo_url: logoUrl } : cur.goals;
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { brand_logo_url: logoUrl, goals: nextGoals };
    }
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(apiUrl(`/api/social-ai/brands/${encodeURIComponent(brandId)}/logo`), {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    if (!res.ok) throw new Error(`Logo upload failed (HTTP ${res.status})`);
    return res.json();
  },

  deleteBrandLogo: async (brandId: string): Promise<{ goals: SocialGoals }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await api.getSocialAiState());
      const nextBrands = (cur.brands || []).map((b) => (b.id === brandId ? { ...b, brand_logo_url: "" } : b));
      const isAct = (cur.goals.active_brand_id || "brand_default") === brandId;
      const nextGoals: SocialGoals = isAct ? { ...cur.goals, brand_logo_url: "" } : cur.goals;
      writeCloudSocial({ ...cur, goals: nextGoals, brands: nextBrands });
      return { goals: nextGoals };
    }
    return request<{ goals: SocialGoals }>(`/api/social-ai/brands/${encodeURIComponent(brandId)}/logo`, { method: "DELETE" });
  },

  runDaily8amBrief: async (): Promise<{ ran: boolean; brief: DailySocialBrief }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const res = await request<any>("/api/social-ai/daily-brief/run", {
      method: "POST",
      body: JSON.stringify({ social: cur }),
    });
    if (runtimeMode === "vercel-cloud" && cur && res?.brief) {
      writeCloudSocial({
        ...cur,
        goals: { ...cur.goals, last_daily_brief_date: res.brief.date, last_autopilot_run: res.brief.ran_at },
        competitor_ads: [...(res.comp_ads || []), ...(cur.competitor_ads || [])].slice(0, 200),
        competitor_posts: [...(res.comp_posts || []), ...(cur.competitor_posts || [])].slice(0, 200),
        trends: [...(res.trends || []), ...(cur.trends || [])].slice(0, 32),
        ideas: [...(res.ideas || []), ...(cur.ideas || [])].slice(0, 120),
        daily_briefs: [res.brief, ...(cur.daily_briefs || [])].slice(0, 14),
      });
    }
    return res;
  },

  updateSocialGoals: async (patch: Partial<SocialGoals> & { linkedin_access_token?: string; instagram_access_token?: string }) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await request<SocialAiState>("/api/social-ai/state"));
      const merged: SocialGoals = {
        ...cur.goals,
        ...patch,
        linkedin_token_configured: Boolean(patch.linkedin_access_token || cur.goals.linkedin_token_configured),
        publisher_configured: Boolean(
          patch.publisher_webhook_url ?? cur.goals.publisher_webhook_url ?? patch.linkedin_access_token ?? cur.goals.linkedin_token_configured
        ),
      };
      if (patch.linkedin_access_token && typeof window !== "undefined") {
        localStorage.setItem("reach_cloud_li_token", patch.linkedin_access_token);
      }
      const next = { ...cur, goals: merged };
      writeCloudSocial(next);
      return { goals: merged };
    }
    return request<{ goals: SocialGoals }>("/api/social-ai/goals", { method: "PUT", body: JSON.stringify(patch) });
  },

  addSocialProfile: async (payload: { role: "self" | "leader"; name: string; platform: SocialProfile["platform"]; handle: string; niche?: string }) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await request<SocialAiState>("/api/social-ai/state"));
      const raw = payload.handle.trim();
      const h = raw.startsWith("http") ? new URL(raw).pathname.replace(/^\/+|\/+$/g, "").split("/").pop() || raw : raw.replace(/^@/, "");
      const urlMap: Record<string, string> = {
        instagram: `https://www.instagram.com/${h}/`,
        linkedin: `https://www.linkedin.com/in/${h}/`,
        youtube: `https://www.youtube.com/@${h}`,
        x: `https://x.com/${h}`,
        web: `https://${h}`,
      };
      const prof: SocialProfile = {
        id: `prof_${Date.now().toString(36)}`,
        role: payload.role,
        name: payload.name || h,
        platform: payload.platform,
        handle: h,
        url: raw.startsWith("http") ? raw : urlMap[payload.platform] || `https://${h}`,
        followers_label: "Not analyzed yet",
        niche: payload.niche || cur.goals.niche,
        bio_summary: "",
        content_patterns: [],
        top_hooks: [],
        posting_cadence: "Unknown",
        analysis: {},
        verification_status: "pending",
        created_at: new Date().toISOString(),
      };
      const next = { ...cur, profiles: [prof, ...cur.profiles.filter((x) => x.handle.toLowerCase() !== h.toLowerCase() || x.platform !== payload.platform)] };
      writeCloudSocial(next);
      return { profile: prof };
    }
    return request<{ profile: SocialProfile }>("/api/social-ai/profiles", { method: "POST", body: JSON.stringify(payload) });
  },

  deleteSocialProfile: async (profileId: string) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur) writeCloudSocial({ ...cur, profiles: cur.profiles.filter((p) => p.id !== profileId) });
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/social-ai/profiles/${encodeURIComponent(profileId)}`, { method: "DELETE" });
  },

  discoverMarketLeaders: async (niche: string, platform: "instagram" | "linkedin" | "youtube" | "x") => {
    const res = await request<{ profiles: SocialProfile[]; count: number }>("/api/social-ai/discover-leaders", {
      method: "POST",
      body: JSON.stringify({ niche, platform }),
    });
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur && res.profiles?.length) {
        const existingHandles = new Set(cur.profiles.map((p) => `${p.platform}:${p.handle.toLowerCase()}`));
        const fresh = res.profiles.filter((p) => !existingHandles.has(`${p.platform}:${p.handle.toLowerCase()}`));
        writeCloudSocial({ ...cur, profiles: [...fresh, ...cur.profiles] });
      }
    }
    return res;
  },

  analyzeSocialAccounts: async (role?: "self" | "leader") => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const res = await request<{ analyzed_count: number; profiles: SocialProfile[]; gap_playbook: string; provider?: string }>(
      "/api/social-ai/analyze",
      {
        method: "POST",
        body: JSON.stringify({
          role: role || null,
          niche: cur?.goals.niche,
          goals: cur?.goals,
          profiles: cur ? cur.profiles.filter((p) => !role || p.role === role) : [],
        }),
      }
    );
    if (runtimeMode === "vercel-cloud" && cur && res.profiles) {
      const map = new Map(res.profiles.map((p) => [p.id, p]));
      const merged = cur.profiles.map((p) => map.get(p.id) || p);
      writeCloudSocial({ ...cur, profiles: merged });
    }
    return res;
  },

  scanSocialTrends: async (niche?: string, platform: "all" | "linkedin" | "instagram" | "youtube" | "x" = "all") => {
    const curGoals = runtimeMode === "vercel-cloud" ? readCloudSocial()?.goals : undefined;
    const res = await request<{ trends: SocialTrend[]; count: number }>("/api/social-ai/trends/scan", {
      method: "POST",
      body: JSON.stringify({ niche: niche || "", platform, goals: curGoals }),
    });
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur) {
        const incoming = res.trends || [];
        const kept = platform === "all" ? [] : (cur.trends || []).filter((t) => t.platform !== platform);
        writeCloudSocial({ ...cur, trends: [...incoming, ...kept].slice(0, 32) });
      }
    }
    return res;
  },

  runSocialPipeline: async (payload: {
    platform: SocialCreative["platform"];
    format_type: "carousel" | "post" | "reel_script" | "infographic";
    topic_override?: string;
  }): Promise<{ creative: SocialCreative; qa_report?: SocialCreative["qa_report"]; pipeline_trace?: SocialCreative["pipeline_trace"] }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const res = await request<{
      creative: SocialCreative;
      qa_report?: SocialCreative["qa_report"];
      pipeline_trace?: SocialCreative["pipeline_trace"];
    }>("/api/social-ai/pipeline/run", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        goals: cur?.goals,
        profiles: cur?.profiles || [],
        references: cur?.references || [],
        trends: cur?.trends || [],
      }),
    });
    if (runtimeMode === "vercel-cloud" && cur && res.creative) {
      writeCloudSocial({ ...cur, creatives: [res.creative, ...(cur.creatives || [])] });
    }
    return res;
  },

  generateSocialCreatives: async (payload: {
    platform: SocialCreative["platform"];
    format_type: "carousel" | "post" | "reel_script" | "thread" | "infographic";
    topic_override?: string;
    dna_structure?: "auto" | "structure_a" | "structure_b" | "structure_c";
    count?: number;
  }) => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const channelTrends = (cur?.trends || []).filter((t) => t.platform === payload.platform);
    const res = await request<{ creatives: SocialCreative[]; count: number }>("/api/social-ai/creatives/generate", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        goals: cur?.goals,
        trends: channelTrends.length ? channelTrends : cur?.trends,
        references: cur?.references || [],
        profiles: cur?.profiles || [],
      }),
    });
    if (runtimeMode === "vercel-cloud" && cur) {
      writeCloudSocial({ ...cur, creatives: [...(res.creatives || []), ...cur.creatives] });
    }
    return res;
  },

  uploadSocialReference: async (payload: {
    file: File;
    title?: string;
    notes?: string;
    focus_tags?: string[];
    competitor_name?: string;
  }): Promise<{ reference: SocialReferenceAsset }> => {
    const tags = payload.focus_tags || [];
    const mediaType: "image" | "video" =
      payload.file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv|avi|3gp)$/i.test(payload.file.name) ? "video" : "image";
    const inferMimeFromExt = (name: string, rawType: string): string => {
      if (rawType && rawType !== "application/octet-stream") return rawType;
      const lower = name.toLowerCase();
      if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
      if (lower.endsWith(".mov")) return "video/quicktime";
      if (lower.endsWith(".webm")) return "video/webm";
      if (lower.endsWith(".mkv")) return "video/x-matroska";
      if (lower.endsWith(".avi")) return "video/x-msvideo";
      if (lower.endsWith(".3gp")) return "video/3gpp";
      if (lower.endsWith(".png")) return "image/png";
      if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
      if (lower.endsWith(".webp")) return "image/webp";
      if (lower.endsWith(".gif")) return "image/gif";
      if (lower.endsWith(".svg")) return "image/svg+xml";
      return mediaType === "video" ? "video/mp4" : "image/png";
    };

    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await api.getSocialAiState());
      const cleanName = (() => {
        const dot = payload.file.name.lastIndexOf(".");
        const rawExt = dot > 0 ? payload.file.name.slice(dot).replace(/[^a-zA-Z0-9.]/g, "").toLowerCase() : "";
        const ext = rawExt || (mediaType === "video" ? ".mp4" : ".png");
        const stem = (dot > 0 ? payload.file.name.slice(0, dot) : payload.file.name).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "reference";
        return `${stem}${ext}`;
      })();
      const resolvedMime = inferMimeFromExt(cleanName, payload.file.type);
      const scopeUid = activeUserScopeId || "anon";
      const targetPath = `reach-data/${scopeUid}/references/${Date.now()}-${cleanName}`;
      const isMultipart = payload.file.size > 4 * 1024 * 1024;
      let mediaUrl = "";
      let blobPath = "";
      try {
        const tok = await request<{ clientToken?: string }>("/api/social-ai/references/blob-upload", {
          method: "POST",
          body: JSON.stringify({
            type: "blob.generate-client-token",
            payload: { pathname: targetPath, multipart: isMultipart, clientPayload: null },
          }),
        });
        if (!tok?.clientToken) throw new Error("Server did not issue an upload token.");
        const blob = await blobClientPut(targetPath, payload.file, {
          access: "private",
          token: tok.clientToken,
          contentType: resolvedMime,
          multipart: isMultipart,
        });
        blobPath = blob.pathname;
        mediaUrl = apiUrl(`/api/social-ai/references/media?path=${encodeURIComponent(blob.pathname)}`);
      } catch (e: any) {
        if (payload.file.size <= 1.5 * 1024 * 1024 && mediaType === "image") {
          mediaUrl = await new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ""));
            fr.onerror = () => reject(new Error("Could not read file."));
            fr.readAsDataURL(payload.file);
          });
        } else {
          throw new Error(e?.message || "Reference upload failed.");
        }
      }
      const analyzed = await request<{ extracted_dna: SocialReferenceAsset["extracted_dna"] }>("/api/social-ai/references/analyze", {
        method: "POST",
        body: JSON.stringify({
          title: payload.title || cleanName,
          file_name: cleanName,
          media_type: mediaType,
          mime_type: resolvedMime,
          blob_path: blobPath || "",
          notes: payload.notes || "",
          focus_tags: tags,
          competitor_name: payload.competitor_name || "",
          goals: cur.goals,
        }),
      }).catch(() => ({ extracted_dna: {} }));
      const refObj: SocialReferenceAsset = {
        id: `ref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: (payload.title || cleanName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")).trim(),
        media_type: mediaType,
        mime_type: resolvedMime,
        file_name: cleanName,
        file_size: payload.file.size,
        media_url: mediaUrl,
        blob_path: blobPath || undefined,
        notes: (payload.notes || "").trim(),
        focus_tags: tags,
        competitor_name: (payload.competitor_name || "").trim() || undefined,
        extracted_dna: analyzed.extracted_dna || {},
        created_at: new Date().toISOString(),
      };
      writeCloudSocial({ ...cur, references: [refObj, ...(cur.references || [])] });
      return { reference: refObj };
    }

    const fd = new FormData();
    fd.append("file", payload.file);
    fd.append("title", payload.title || "");
    fd.append("notes", payload.notes || "");
    fd.append("focus_tags", JSON.stringify(tags));
    fd.append("competitor_name", payload.competitor_name || "");
    const res = await fetch(apiUrl("/api/social-ai/references/upload"), {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      let detail = `Upload failed (HTTP ${res.status})`;
      try {
        detail = JSON.parse(txt).detail || detail;
      } catch {}
      throw new Error(detail);
    }
    const data = (await res.json()) as { reference: SocialReferenceAsset };
    if (data.reference?.media_url?.startsWith("/api/")) {
      data.reference.media_url = apiUrl(data.reference.media_url);
    }
    return data;
  },

  reanalyzeSocialReference: async (ref: SocialReferenceAsset): Promise<{ reference: SocialReferenceAsset }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    if (runtimeMode === "vercel-cloud" && cur) {
      const analyzed = await request<{ extracted_dna: SocialReferenceAsset["extracted_dna"] }>("/api/social-ai/references/analyze", {
        method: "POST",
        body: JSON.stringify({
          title: ref.title,
          file_name: ref.file_name,
          media_type: ref.media_type,
          mime_type: ref.mime_type,
          blob_path: ref.blob_path || "",
          notes: ref.notes || "",
          focus_tags: ref.focus_tags || [],
          competitor_name: ref.competitor_name || "",
          goals: cur.goals,
        }),
      });
      const updatedRef: SocialReferenceAsset = {
        ...ref,
        extracted_dna: analyzed.extracted_dna || ref.extracted_dna,
      };
      writeCloudSocial({
        ...cur,
        references: (cur.references || []).map((r) => (r.id === ref.id ? updatedRef : r)),
      });
      return { reference: updatedRef };
    }
    return { reference: ref };
  },

  deleteSocialReference: async (refId: string) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      const target = (cur?.references || []).find((r) => r.id === refId);
      if (target?.blob_path) {
        await request("/api/social-ai/references/delete", {
          method: "POST",
          body: JSON.stringify({ blob_path: target.blob_path }),
        }).catch(() => {});
      }
      if (cur) writeCloudSocial({ ...cur, references: (cur.references || []).filter((r) => r.id !== refId) });
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/social-ai/references/${encodeURIComponent(refId)}`, { method: "DELETE" });
  },

  scanCompetitorIntelligence: async (): Promise<{ ads: SocialCompetitorAd[]; posts: SocialCompetitorPost[]; scanned_competitors: number }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const res = await request<{ ads: SocialCompetitorAd[]; posts: SocialCompetitorPost[]; scanned_competitors: number }>(
      "/api/social-ai/competitors/scan",
      {
        method: "POST",
        body: JSON.stringify({ goals: cur?.goals, profiles: cur?.profiles || [] }),
      }
    );
    if (runtimeMode === "vercel-cloud" && cur) {
      const seenAds = new Set((res.ads || []).map((a) => a.headline.toLowerCase()));
      const keptAds = (cur.competitor_ads || []).filter((a) => !seenAds.has(a.headline.toLowerCase()));
      const seenPosts = new Set((res.posts || []).map((p) => p.url));
      const keptPosts = (cur.competitor_posts || []).filter((p) => !seenPosts.has(p.url));
      writeCloudSocial({
        ...cur,
        competitor_ads: [...(res.ads || []), ...keptAds].slice(0, 200),
        competitor_posts: [...(res.posts || []), ...keptPosts].slice(0, 200),
      });
    }
    return res;
  },

  hideCompetitorPost: async (postId: string, hidden = true) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur) {
        writeCloudSocial({
          ...cur,
          competitor_posts: (cur.competitor_posts || []).map((p) => (p.id === postId ? { ...p, hidden } : p)),
        });
      }
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/social-ai/competitor-posts/${encodeURIComponent(postId)}/hide`, {
      method: "POST",
      body: JSON.stringify({ hidden }),
    });
  },

  generateSocialIdeas: async (prompt_override = "", count = 6): Promise<{ ideas: SocialIdea[]; count: number }> => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const res = await request<{ ideas: SocialIdea[]; count: number }>("/api/social-ai/ideas/generate", {
      method: "POST",
      body: JSON.stringify({
        prompt_override,
        count,
        goals: cur?.goals,
        references: cur?.references || [],
        profiles: cur?.profiles || [],
      }),
    });
    if (runtimeMode === "vercel-cloud" && cur) {
      writeCloudSocial({ ...cur, ideas: [...(res.ideas || []), ...(cur.ideas || [])].slice(0, 120) });
    }
    return res;
  },

  writeIdeaToDraft: async (idea: SocialIdea, formatOverride?: "Image" | "Carousel" | "Video"): Promise<{ idea: SocialIdea; creative: SocialCreative | null }> => {
    const chosenFmtLabel = formatOverride || idea.format || "Carousel";
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial() || (await api.getSocialAiState());
      const plat = (idea.platforms?.[0] || "linkedin") as SocialCreative["platform"];
      const fmtRaw = String(chosenFmtLabel).toLowerCase();
      const fmt = fmtRaw.includes("video") || fmtRaw.includes("reel")
        ? "reel_script"
        : fmtRaw.includes("image")
          ? "infographic"
          : fmtRaw.includes("text")
            ? "post"
            : "carousel";
      const gen = await api.generateSocialCreatives({
        platform: (["linkedin", "instagram", "x", "youtube"].includes(plat) ? plat : "linkedin") as SocialCreative["platform"],
        format_type: fmt,
        topic_override: idea.title,
        count: 1,
      });
      const draft = gen.creatives?.[0] || null;
      const updatedIdea: SocialIdea = { ...idea, status: "written", format: chosenFmtLabel, draft_id: draft?.id || null };
      const fresh = readCloudSocial() || cur;
      writeCloudSocial({
        ...fresh,
        ideas: (fresh.ideas || []).map((x) => (x.id === idea.id ? updatedIdea : x)),
      });
      return { idea: updatedIdea, creative: draft };
    }
    return request<{ idea: SocialIdea; creative: SocialCreative | null }>(
      `/api/social-ai/ideas/${encodeURIComponent(idea.id)}/write`,
      { method: "POST", body: JSON.stringify({ format: chosenFmtLabel }) }
    );
  },

  dropSocialIdea: async (ideaId: string) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur) {
        writeCloudSocial({
          ...cur,
          ideas: (cur.ideas || []).map((x) => (x.id === ideaId ? { ...x, status: "dropped" } : x)),
        });
      }
      return { ok: true };
    }
    return request<{ idea: SocialIdea }>(`/api/social-ai/ideas/${encodeURIComponent(ideaId)}/drop`, { method: "POST" });
  },

  selectCreativeHook: async (creativeId: string, hook: string): Promise<{ creative: SocialCreative }> => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (!cur) throw new Error("State not loaded");
      let updated: SocialCreative | undefined;
      const nextCreatives = cur.creatives.map((c) => {
        if (c.id !== creativeId) return c;
        const lines = (c.caption || "").split("\n");
        const nextCaption = lines.length > 1 ? [hook, ...lines.slice(1)].join("\n") : hook;
        updated = { ...c, hook_line_1: hook.slice(0, 120), caption: nextCaption, updated_at: new Date().toISOString() };
        return updated;
      });
      writeCloudSocial({ ...cur, creatives: nextCreatives });
      if (!updated) throw new Error("Creative not found");
      return { creative: updated };
    }
    return request<{ creative: SocialCreative }>(`/api/social-ai/creatives/${encodeURIComponent(creativeId)}/hook`, {
      method: "PUT",
      body: JSON.stringify({ hook }),
    });
  },

  saveSocialVoices: async (voices: SocialVoice[], activeVoiceId: string) => {
    return api.updateSocialGoals({ voices, active_voice_id: activeVoiceId });
  },

  actionSocialCreative: async (
    creative: SocialCreative,
    payload: {
      action: "approve_schedule" | "post_now" | "reject" | "build_kit";
      custom_scheduled_for?: string;
      edited_caption?: string;
      edited_hook_1?: string;
      edited_hook_2?: string;
    }
  ) => {
    const cur = runtimeMode === "vercel-cloud" ? readCloudSocial() : null;
    const liTok = typeof window !== "undefined" ? localStorage.getItem("reach_cloud_li_token") || "" : "";
    const resolvedGoals = cur
      ? {
          ...cur.goals,
          brand_name: isPlaceholderBrandName(cur.goals?.brand_name) && activeUserCompanyName ? activeUserCompanyName : cur.goals.brand_name,
          linkedin_access_token: liTok,
        }
      : undefined;
    const res = await request<{ creative: SocialCreative }>(`/api/social-ai/creatives/${encodeURIComponent(creative.id)}/action`, {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        creative,
        goals: resolvedGoals,
        references: cur?.references || [],
      }),
    });
    if (runtimeMode === "vercel-cloud" && cur && res.creative) {
      writeCloudSocial({
        ...cur,
        creatives: cur.creatives.map((c) => (c.id === creative.id ? res.creative : c)),
      });
    }
    return res;
  },

  deleteSocialCreative: async (creativeId: string) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (cur) writeCloudSocial({ ...cur, creatives: cur.creatives.filter((c) => c.id !== creativeId) });
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/social-ai/creatives/${encodeURIComponent(creativeId)}`, { method: "DELETE" });
  },

  runAutopilotTick: async (force = true) => {
    if (runtimeMode === "vercel-cloud") {
      const cur = readCloudSocial();
      if (!cur) return { ran_at: new Date().toISOString(), generated_creatives: 0, due_published_count: 0 };
      const nowIso = new Date().toISOString();
      let pubCount = 0;
      const due = cur.creatives.filter((c) => c.status === "scheduled" && c.scheduled_for && c.scheduled_for <= nowIso);
      for (const c of due) {
        const res = await api.actionSocialCreative(c, { action: "post_now" });
        if (res.creative.status === "published") pubCount++;
      }
      let genCount = 0;
      if (force) {
        const tr = await api.scanSocialTrends(cur.goals.niche);
        if (tr.trends?.length) {
          const cr = await api.generateSocialCreatives({ platform: "linkedin", format_type: "carousel", count: 2 });
          genCount = cr.creatives?.length || 0;
        }
      }
      const updated = readCloudSocial();
      if (updated) {
        writeCloudSocial({ ...updated, goals: { ...updated.goals, last_autopilot_run: nowIso } });
      }
      return { ran_at: nowIso, generated_creatives: genCount, due_published_count: pubCount };
    }
    return request<{ ran_at: string; generated_creatives: number; due_published_count: number }>(
      `/api/social-ai/autopilot-tick?force=${force}`,
      { method: "POST" }
    );
  },

  // Meta Instagram Unified Login OAuth (strictly server-side tokens & secrets)
  getInstagramOAuthStatus: () => request<InstagramOAuthStatus>("/api/auth/instagram/status"),

  getInstagramOAuthStartUrl: (returnTo = "/?tab=social-ai", mode: "unified" | "instagram_login" = "unified") => {
    const qs = new URLSearchParams({ return_to: returnTo, mode });
    return apiUrl(`/api/auth/instagram/start?${qs.toString()}`);
  },

  saveLocalMetaOAuthConfig: (payload: { meta_app_id?: string; meta_app_secret?: string; meta_login_config_id?: string }) =>
    request<InstagramOAuthStatus>("/api/auth/instagram/config", { method: "PUT", body: JSON.stringify(payload) }),

  disconnectInstagramOAuth: () => request<{ ok: boolean; connected: boolean }>("/api/auth/instagram/disconnect", { method: "POST" }),

  // Client Authentication & Dual-OTP Signup (never uses mock/client-side storage)
  getClientAuthStatus: () => request<ClientAuthStatus>("/api/auth/client/status"),

  getClientSession: () => request<ClientSessionResponse>("/api/auth/session"),

  loginClient: (payload: { email: string; password: string; recaptcha_token?: string }) =>
    request<
      | ClientAuthSuccessResponse
      | {
          otp_required: true;
          challenge_id: string;
          email: string;
          expires_in_seconds: number;
          message: string;
        }
    >("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  verifyLoginOtp: (payload: { challenge_id: string; email_otp: string; recaptcha_token?: string }) =>
    request<ClientAuthSuccessResponse>("/api/auth/login/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  verifyGoogleOtp: (payload: { challenge_id: string; email_otp: string; recaptcha_token?: string }) =>
    request<ClientAuthSuccessResponse>("/api/auth/google/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  requestSignupOtps: (payload: {
    name: string;
    company_name: string;
    mobile: string;
    email: string;
    password: string;
    security_questions: Array<{ question: string; answer: string }>;
    recaptcha_token?: string;
  }) =>
    request<SignupOtpRequestResponse>("/api/auth/signup/request-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  startPasswordReset: (payload: { email: string; recaptcha_token?: string }) =>
    request<{
      challenge_id: string;
      email: string;
      questions: Array<{ index: number; question: string }>;
      expires_in_seconds: number;
      message: string;
    }>("/api/auth/password-reset/start", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  verifyPasswordReset: (payload: {
    challenge_id: string;
    email_otp: string;
    answers: [string, string];
    new_password: string;
    recaptcha_token?: string;
  }) =>
    request<{ ok: boolean; message: string }>("/api/auth/password-reset/verify", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  verifySignupOtps: (payload: { challenge_id: string; email_otp: string; mobile_otp?: string; recaptcha_token?: string }) =>
    request<ClientAuthSuccessResponse>("/api/auth/signup/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logoutClient: () => request<{ ok: boolean; authenticated: boolean }>("/api/auth/logout", { method: "POST" }),

  listClientUsers: () => request<{ clients: ClientUser[]; count: number }>("/api/auth/clients"),

  updateClientAccess: (
    clientId: string,
    payload: { is_active?: boolean }
  ) =>
    request<{ client: ClientUser }>(`/api/auth/clients/${encodeURIComponent(clientId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getMyUsage: () => request<UserUsageSummary>("/api/usage/me"),

  getAdminControls: () => request<AdminControlsResponse>("/api/admin/controls"),

  saveAdminControls: (payload: { limits?: Partial<TaskControlLimits>; global_ai?: Partial<LocalAiConfig> }) =>
    request<{ limits: TaskControlLimits; ai?: AppSettings["ai"] }>("/api/admin/controls", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // ==================== SEO AI APIs (Per-User Isolated) ====================
  getSeoAiState: (siteId?: string) =>
    request<SeoAiState>(siteId ? `/api/seo-ai/state?site_id=${encodeURIComponent(siteId)}` : "/api/seo-ai/state"),

  updateSeoSettings: (payload: {
    site_id?: string;
    create_new?: boolean;
    domain?: string;
    site_url?: string;
    brand_name?: string;
    niche?: string;
    country?: string;
    products?: string[];
    writing_memory?: string;
    gsc_property?: string;
    ga4_property_id?: string;
    pagespeed_api_key?: string;
    lightspeed_api_key?: string;
    lightspeed_endpoint?: string;
    google_access_token?: string;
    max_crawl_pages?: number;
    auto_agent_enabled?: boolean;
  }) =>
    request<SeoAiState>("/api/seo-ai/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  verifySeoSiteCode: (siteId?: string) =>
    request<{ verified: boolean; detail: string; state: SeoAiState }>("/api/seo-ai/verify-code", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId }),
    }),

  getGoogleSeoOAuthStartUrl: (siteId?: string) => {
    const qs = new URLSearchParams();
    if (siteId) qs.set("site_id", siteId);
    return apiUrl(`/api/seo-ai/google/oauth/start?${qs.toString()}`);
  },

  syncGoogleSeo: (siteId?: string, window: SeoWindow = "28d") =>
    request<{ messages?: string[]; state: SeoAiState }>("/api/seo-ai/google/sync", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, window }),
    }),

  runSeoAudit: (siteId?: string, url?: string) =>
    request<{ state: SeoAiState }>("/api/seo-ai/audit", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, url }),
    }),

  actOnSeoPageFix: (siteId: string | undefined, pageId: string, fixId: string, action: "done" | "dismiss") =>
    request<SeoAiState>("/api/seo-ai/pages/fix", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, page_id: pageId, fix_id: fixId, action }),
    }),

  generateSeoBlog: (payload: {
    site_id?: string;
    topic?: string;
    target_keyword?: string;
    product?: string;
    revision_notes?: string;
    existing_blog_id?: string;
  }) => {
    const cloudBrandGoals = runtimeMode === "vercel-cloud" ? readCloudSocial()?.goals : undefined;
    return request<{ blog: SeoBlogDraft; state: SeoAiState }>("/api/seo-ai/blogs/generate", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        brand_goals: cloudBrandGoals,
      }),
    });
  },

  actOnSeoBlog: (payload: {
    site_id?: string;
    blog_id: string;
    action: "approve" | "publish" | "reject" | "save";
    edited_title?: string;
    edited_markdown?: string;
    edited_meta_title?: string;
    edited_meta_description?: string;
  }) =>
    request<{ blog: SeoBlogDraft; state: SeoAiState }>("/api/seo-ai/blogs/action", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  addSeoKeyword: (siteId: string | undefined, keyword: string, product?: string) =>
    request<SeoAiState>("/api/seo-ai/keywords", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, keyword, product }),
    }),

  scanSeoRivals: (siteId?: string, addDomains?: string[]) =>
    request<SeoAiState>("/api/seo-ai/rivals/scan", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, add_domains: addDomains || [] }),
    }),

  askSeoAgent: (siteId: string | undefined, message: string) =>
    request<{ reply: SeoChatMessage; state: SeoAiState }>("/api/seo-ai/chat", {
      method: "POST",
      body: JSON.stringify({ site_id: siteId, message }),
    }),

  // ==================== ACCURACY-FIRST VERIFICATION & JOBS APIs ====================
  verifyEmail5Tier: (email: string) =>
    request<import("./types").EmailVerificationResult>("/api/verify/email", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  listJobs: (limit = 25, jobType?: string) =>
    request<{ jobs: import("./types").ProcessingJob[] }>(
      `/api/jobs?limit=${limit}${jobType ? `&job_type=${encodeURIComponent(jobType)}` : ""}`
    ),

  getJob: (jobId: string) =>
    request<{ job: import("./types").ProcessingJob }>(`/api/jobs/${encodeURIComponent(jobId)}`),

  cancelJob: (jobId: string) =>
    request<{ job: import("./types").ProcessingJob }>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
    }),

  getAiCostUsage: () =>
    request<{
      total_calls: number;
      prompt_tokens_est: number;
      completion_tokens_est: number;
      estimated_cost_usd: number;
      avg_latency_ms: number;
      cost_basis: string;
      recent: any[];
    }>("/api/usage/ai-cost"),

  // ==================== RESEARCH GATEWAY (7-DAY TRIAL -> BYOK) ====================
  getResearchGatewayStatus: () =>
    request<{
      mode: "trial_active" | "managed" | "byok_required";
      trial_active: boolean;
      managed_plan: boolean;
      days_left: number;
      trial_ends_at: string | null;
      daily_research_limit: number;
      neon_linked: boolean;
      user_providers: {
        crawl4ai: { configured: boolean; base_url: string; key_masked: string };
        jina: { configured: boolean; base_url: string; key_masked: string };
        firecrawl: { configured: boolean; base_url: string; key_masked: string };
        gemini?: { configured: boolean; key_masked: string };
        openai?: { configured: boolean; base_url: string; key_masked: string };
        anthropic?: { configured: boolean; key_masked: string };
        resend?: { configured: boolean; from_email: string; key_masked: string };
        whatsapp?: { configured: boolean; phone_id: string; key_masked: string };
      };
    }>("/api/research-gateway/status"),

  saveResearchGatewayKeys: (payload: {
    crawl4ai_base_url?: string;
    crawl4ai_api_key?: string;
    jina_api_key?: string;
    firecrawl_api_key?: string;
    gemini_api_key?: string;
    openai_api_key?: string;
    openai_base_url?: string;
    anthropic_api_key?: string;
    resend_api_key?: string;
    resend_from_email?: string;
    whatsapp_token?: string;
    whatsapp_phone_id?: string;
  }) =>
    request<{
      ok: boolean;
      mode: "trial_active" | "managed" | "byok_required";
      trial_active: boolean;
      managed_plan: boolean;
      days_left: number;
      trial_ends_at: string | null;
      daily_research_limit: number;
      user_providers: {
        crawl4ai: { configured: boolean; base_url: string; key_masked: string };
        jina: { configured: boolean; base_url: string; key_masked: string };
        firecrawl: { configured: boolean; base_url: string; key_masked: string };
        gemini?: { configured: boolean; key_masked: string };
        openai?: { configured: boolean; base_url: string; key_masked: string };
        anthropic?: { configured: boolean; key_masked: string };
        resend?: { configured: boolean; from_email: string; key_masked: string };
        whatsapp?: { configured: boolean; phone_id: string; key_masked: string };
      };
    }>("/api/research-gateway/keys", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  saveDailyTaskLimits: (limits: {
    lead_scrape_per_day: number;
    max_leads_per_scrape: number;
    research_per_day: number;
    social_ai_per_day: number;
    outreach_per_day: number;
    ai_calls_per_day: number;
  }) =>
    request<{ ok: boolean; limits: any }>("/api/usage/limits", {
      method: "PUT",
      body: JSON.stringify({ limits }),
    }),

  extractUrlViaGateway: (url: string, taskType = "extract", bypassCache = false) =>
    request<{
      ok: boolean;
      cached?: boolean;
      provider_used?: string;
      key_source?: string;
      content_markdown?: string;
      metadata?: Record<string, any>;
      latency_ms?: number;
      retrieved_at?: string;
      code?: string;
      error?: string;
      attempted_providers: Array<{ provider: string; status: string; error: string | null; latency_ms: number }>;
    }>("/api/research-gateway/extract", {
      method: "POST",
      body: JSON.stringify({ url, task_type: taskType, bypass_cache: bypassCache }),
    }),

  // ==================== PERFORMANCE AI AGENCY (STRICT READ-ONLY) ====================
  getPerformanceAiOverview: () =>
    request<{
      db_configured: boolean;
      organization_linked: boolean;
      clients: any[];
      accounts?: any[];
      platforms: any[];
      skills: any[];
      read_only_operations: string[];
      recent_runs: any[];
      policy_logs: any[];
    }>("/api/performance-ai/overview"),

  createPerformanceClient: (payload: {
    business_name: string;
    website_url?: string;
    industry?: string;
    currency: string;
    timezone: string;
    monthly_budget?: number | null;
    primary_goal: string;
    primary_kpi: string;
  }) =>
    request<{ client: any }>("/api/performance-ai/clients", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPerformanceMetrics: (clientId: string) =>
    request<{ metrics: any; snapshots: any[] }>(
      `/api/performance-ai/metrics?client_id=${encodeURIComponent(clientId)}`
    ),

  importPerformanceSnapshots: (payload: { client_id: string; platform: string; rows: any[] }) =>
    request<{ ok: boolean; inserted: number }>("/api/performance-ai/snapshots/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  connectPerformanceAccount: (payload: {
    client_id: string;
    platform: string;
    platform_account_id?: string;
    account_label?: string;
    credentials?: Record<string, string>;
  }) =>
    request<{ account: any }>("/api/performance-ai/accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  runPerformanceSkill: (payload: { client_id: string; skill_id: string; prompt?: string }) =>
    request<{ run: any; analysis: any }>("/api/performance-ai/skills/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  testReadOnlyPolicyBlock: (operation: string, clientId?: string) =>
    request<{ ok: boolean; allowed: boolean; code?: string; detail?: string }>("/api/performance-ai/mutate", {
      method: "POST",
      body: JSON.stringify({ operation, client_id: clientId }),
    }),
};
