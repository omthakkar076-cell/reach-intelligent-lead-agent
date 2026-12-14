import type { AppSettings, ChannelInfo, OverviewResponse, ReportData, ResearchDepth, ResearchMode, ResearchTaskBundle } from "./types";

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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
      ...init,
    });
  } catch (err: any) {
    const base = getApiBaseUrl() || window.location.origin;
    throw new Error(
      `Cannot reach backend at ${base}. Make sure start.bat is running on your PC (http://127.0.0.1:8787).`
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      "Backend API is not connected here. Start start.bat on your PC and connect http://127.0.0.1:8787 in Settings (or open http://127.0.0.1:8787 directly)."
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(body.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  checkHealth: () => request<{ ok: boolean; agent_reach_found: boolean; agent_reach_version: string | null }>("/api/health"),
  getOverview: () => request<OverviewResponse>("/api/overview"),
  getChannels: () =>
    request<{
      agent_reach_bin: string | null;
      version: string | null;
      install_method: string | null;
      tools: Array<{ tool: string; version?: string; scope?: string }>;
      browser: Record<string, any>;
      channels: ChannelInfo[];
    }>("/api/channels"),
  runDiagnostics: () => request<any>("/api/channels/diagnostics", { method: "POST" }),
  testChannel: (channel: string) => request<any>(`/api/channels/${encodeURIComponent(channel)}/test`, { method: "POST" }),

  startResearch: (payload: {
    query: string;
    mode: ResearchMode;
    depth: ResearchDepth;
    channels: string[];
    max_results: number;
    allow_public_fallback: boolean;
    target_url?: string;
  }) => request<{ task_id: string; status: string }>("/api/research", { method: "POST", body: JSON.stringify(payload) }),

  getResearch: (taskId: string) => request<ResearchTaskBundle>(`/api/research/${encodeURIComponent(taskId)}`),

  getHistory: (q = "") => request<{ tasks: any[] }>(`/api/history?q=${encodeURIComponent(q)}`),
  deleteHistory: (taskId: string) => request<{ ok: boolean }>(`/api/history/${encodeURIComponent(taskId)}`, { method: "DELETE" }),

  getReports: (q = "") => request<{ reports: ReportData[] }>(`/api/reports?q=${encodeURIComponent(q)}`),
  getReportBundle: (reportId: string) => request<ResearchTaskBundle>(`/api/reports/${encodeURIComponent(reportId)}`),
  deleteReport: (reportId: string) => request<{ ok: boolean }>(`/api/reports/${encodeURIComponent(reportId)}`, { method: "DELETE" }),

  sendAssistantMessage: (taskId: string, question: string) =>
    request<{ role: "assistant"; content: string; provider: string; created_at: string }>("/api/assistant/chat", {
      method: "POST",
      body: JSON.stringify({ task_id: taskId, question }),
    }),

  fetchYouTubeSubtitle: (target: string, lang = "en,en-orig") =>
    request<any>("/api/tools/youtube/subtitle", { method: "POST", body: JSON.stringify({ target, lang }) }),
  fetchGitHubRepo: (target: string) =>
    request<any>("/api/tools/github/read", { method: "POST", body: JSON.stringify({ target }) }),
  fetchWebPage: (target: string) =>
    request<any>("/api/tools/web/read", { method: "POST", body: JSON.stringify({ target }) }),

  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: (payload: Record<string, any>) =>
    request<AppSettings>("/api/settings", { method: "PUT", body: JSON.stringify(payload) }),
  testAI: () => request<{ ok: boolean; provider: string; message: string }>("/api/settings/test-ai", { method: "POST" }),
};
