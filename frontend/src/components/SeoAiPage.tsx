import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  Gauge,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  MessageSquare,
  NotebookPen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type {
  SeoAiState,
  SeoBlogDraft,
  SeoPageItem,
  SeoWindow,
} from "../types";

type SeoTab = "overview" | "insights" | "keywords" | "ai-search" | "pages" | "site-health" | "content" | "rivals";
type RailDrawer = null | "agent" | "weekly" | "chat" | "settings";

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const pts = values.length >= 2 ? values : [2, 3, 2, 4, 3, 5, 4];
  const max = Math.max(...pts, 1);
  const min = Math.min(...pts, 0);
  const span = Math.max(1, max - min);
  const w = 68;
  const h = 24;
  const d = pts
    .map((v, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SeoAiPage({ onOpenMainSettings }: { onOpenMainSettings?: () => void } = {}) {
  const [state, setState] = useState<SeoAiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<SeoTab>("overview");
  const [windowRange, setWindowRange] = useState<SeoWindow>("28d");
  const [metricChartKey, setMetricChartKey] = useState<"clicks" | "impressions" | "visits" | "ai_views">("clicks");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Right-rail drawers (exact reference layout)
  const [drawer, setDrawer] = useState<RailDrawer>(null);

  // Sub-tab filters
  const [kwSubTab, setKwSubTab] = useState<"close_p1" | "rising" | "questions" | "all">("close_p1");
  const [kwProductFilter, setKwProductFilter] = useState<string>("all");
  const [newKeywordText, setNewKeywordText] = useState("");
  const [pageFilter, setPageFilter] = useState<"all" | "needs_fix" | "ready_fixes" | "not_indexed" | "slow">("all");
  const [pageSearch, setPageSearch] = useState("");
  const [expandedPageId, setExpandedPageId] = useState<string | null>(null);

  // Content & Blogs Approval
  const [contentProductFilter, setContentProductFilter] = useState<string>("all");
  const [openBlog, setOpenBlog] = useState<SeoBlogDraft | null>(null);
  const [blogEditTitle, setBlogEditTitle] = useState("");
  const [blogEditMetaTitle, setBlogEditMetaTitle] = useState("");
  const [blogEditMetaDesc, setBlogEditMetaDesc] = useState("");
  const [blogEditMd, setBlogEditMd] = useState("");
  const [blogTopicInput, setBlogTopicInput] = useState("");
  const [blogKwInput, setBlogKwInput] = useState("");
  const [writingMemoryModalOpen, setWritingMemoryModalOpen] = useState(false);
  const [writingMemoryDraft, setWritingMemoryDraft] = useState("");

  // Rivals
  const [newRivalDomain, setNewRivalDomain] = useState("");

  // Chat
  const [chatInput, setChatInput] = useState("");

  // Settings form state (Website, Code, Lightspeed, PageSpeed, GSC, GA4)
  const [setDomain, setSetDomain] = useState("");
  const [setBrand, setSetBrand] = useState("");
  const [setNiche, setSetNiche] = useState("");
  const [setCountry, setSetCountry] = useState("India");
  const [setProductsCsv, setSetProductsCsv] = useState("");
  const [setGscProp, setSetGscProp] = useState("");
  const [setGa4Id, setSetGa4Id] = useState("");
  const [setGoogleToken, setSetGoogleToken] = useState("");
  const [setPsiKey, setSetPsiKey] = useState("");
  const [setLightspeedKey, setSetLightspeedKey] = useState("");
  const [setLightspeedUrl, setSetLightspeedUrl] = useState("");
  const [setMaxPages, setSetMaxPages] = useState(25);
  const [newSiteModalOpen, setNewSiteModalOpen] = useState(false);
  const [newSiteDomain, setNewSiteDomain] = useState("");
  const [newSiteBrand, setNewSiteBrand] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const syncFormFromState = (s: SeoAiState) => {
    setState(s);
    setSetDomain(s.site.domain || "");
    setSetBrand(s.site.brand_name || "");
    setSetNiche(s.site.niche || "");
    setSetCountry(s.site.country || "India");
    setSetProductsCsv((s.site.products || []).join(", "));
    setSetGscProp(s.site.gsc_property || `sc-domain:${s.site.domain}`);
    setSetGa4Id(s.site.ga4_property_id || "");
    setSetPsiKey("");
    setSetLightspeedKey("");
    setSetGoogleToken("");
    setSetLightspeedUrl(s.site.lightspeed_endpoint || "");
    setSetMaxPages(s.site.max_crawl_pages || 20);
    setWritingMemoryDraft(s.site.writing_memory || "");
  };

  const loadState = async (siteId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const s = await api.getSeoAiState(siteId);
      syncFormFromState(s);
    } catch (e: any) {
      setError(e?.message || "Failed to load SEO AI workspace.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const copyTxt = (id: string, val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 1800);
  };

  const handleCheckSiteNow = async () => {
    if (!state) return;
    setBusyMsg(`Checking ${state.site.domain} (technical SEO, schema, PageSpeed, GEO & AI crawlers)...`);
    setError(null);
    setNotice(null);
    try {
      const res = await api.runSeoAudit(state.site.id, state.site.site_url);
      syncFormFromState(res.state);
      if (state.site.gsc_connected || state.site.ga4_connected || state.site.pagespeed_configured) {
        const gRes = await api.syncGoogleSeo(state.site.id, windowRange).catch(() => null);
        if (gRes?.state) syncFormFromState(gRes.state);
      }
      setNotice(`Completed audit for ${state.site.domain}: ${res.state.site_health.total_pages} pages checked, Health ${res.state.site_health.health_score}%, GEO ${res.state.geo_report.overall_score}/100.`);
    } catch (e: any) {
      setError(e?.message || "Site audit failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveSeoSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state) return;
    setBusyMsg("Saving SEO site settings, verification code & API connections...");
    setError(null);
    try {
      const next = await api.updateSeoSettings({
        site_id: state.site.id,
        domain: setDomain,
        site_url: setDomain,
        brand_name: setBrand,
        niche: setNiche,
        country: setCountry,
        products: setProductsCsv.split(",").map((x) => x.trim()).filter(Boolean),
        gsc_property: setGscProp,
        ga4_property_id: setGa4Id,
        google_access_token: setGoogleToken || undefined,
        pagespeed_api_key: setPsiKey || undefined,
        lightspeed_api_key: setLightspeedKey || undefined,
        lightspeed_endpoint: setLightspeedUrl,
        max_crawl_pages: setMaxPages,
      });
      syncFormFromState(next);
      setNotice("SEO Settings saved cleanly. Your unique site verification snippet has been updated.");
    } catch (e: any) {
      setError(e?.message || "Failed to save SEO settings.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleVerifyCode = async () => {
    if (!state) return;
    setBusyMsg(`Verifying <meta name="site-check-verification"> on ${state.site.domain}...`);
    setError(null);
    try {
      const res = await api.verifySeoSiteCode(state.site.id);
      syncFormFromState(res.state);
      setNotice(res.detail);
    } catch (e: any) {
      setError(e?.message || "Verification failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSyncGoogle = async (win = windowRange) => {
    if (!state) return;
    setBusyMsg("Syncing live Google Search Console, GA4 & PageSpeed Insights data...");
    setError(null);
    try {
      const res = await api.syncGoogleSeo(state.site.id, win);
      syncFormFromState(res.state);
      setNotice(res.messages?.join(" · ") || "Google sync completed.");
    } catch (e: any) {
      setError(e?.message || "Google sync failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleGenerateBlog = async (topic?: string, kw?: string, revNotes?: string, existingId?: string) => {
    if (!state) return;
    setBusyMsg(`Drafting GEO-ready SEO article for '${topic || kw || state.site.niche}' (queued for your approval)...`);
    setError(null);
    try {
      const res = await api.generateSeoBlog({
        site_id: state.site.id,
        topic: topic || blogTopicInput || "",
        target_keyword: kw || blogKwInput || topic || state.site.niche,
        product: contentProductFilter !== "all" ? contentProductFilter : state.site.products[0],
        revision_notes: revNotes,
        existing_blog_id: existingId,
      });
      syncFormFromState(res.state);
      setBlogTopicInput("");
      setBlogKwInput("");
      if (res.blog) {
        setOpenBlog(res.blog);
        setBlogEditTitle(res.blog.title);
        setBlogEditMetaTitle(res.blog.meta_title);
        setBlogEditMetaDesc(res.blog.meta_description);
        setBlogEditMd(res.blog.article_markdown);
      }
      setNotice("Blog draft created and placed in 'Waiting for approval'. Nothing goes live until you approve it.");
    } catch (e: any) {
      setError(e?.message || "Blog generation failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleBlogAction = async (blog: SeoBlogDraft, action: "approve" | "publish" | "reject" | "save") => {
    if (!state) return;
    setBusyMsg(`Updating blog status (${action})...`);
    try {
      const res = await api.actOnSeoBlog({
        site_id: state.site.id,
        blog_id: blog.id,
        action,
        edited_title: blogEditTitle,
        edited_markdown: blogEditMd,
        edited_meta_title: blogEditMetaTitle,
        edited_meta_description: blogEditMetaDesc,
      });
      syncFormFromState(res.state);
      setOpenBlog(res.blog);
      if (action === "approve" || action === "publish" || action === "reject") setOpenBlog(null);
    } catch (e: any) {
      setError(e?.message || "Blog update failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAskChat = async (qOverride?: string) => {
    if (!state) return;
    const msg = (qOverride ?? chatInput).trim();
    if (!msg) return;
    setChatInput("");
    setBusyMsg("SEO Agent thinking...");
    try {
      const res = await api.askSeoAgent(state.site.id, msg);
      syncFormFromState(res.state);
    } catch (e: any) {
      setError(e?.message || "Chat failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const site = state?.site;
  const metrics = state?.metrics;
  const pages = state?.pages || [];
  const keywords = state?.keywords || [];
  const blogs = state?.blogs || [];
  const health = state?.site_health;
  const geo = state?.geo_report;
  const rivals = state?.rivals || [];

  const waitingBlogs = useMemo(() => blogs.filter((b) => b.status === "waiting_approval"), [blogs]);
  const liveBlogs = useMemo(() => blogs.filter((b) => b.status === "approved" || b.status === "published"), [blogs]);
  const fixOfDayPage: SeoPageItem | undefined = useMemo(
    () => pages.find((p) => (p.ready_fixes || []).some((f) => f.status === "ready")) || pages[0],
    [pages]
  );
  const readyFixesTotal = useMemo(
    () => pages.reduce((acc, p) => acc + (p.ready_fixes || []).filter((f) => f.status === "ready").length, 0),
    [pages]
  );

  const needsYouCount =
    waitingBlogs.length +
    (readyFixesTotal > 0 ? 1 : 0) +
    (!site?.pagespeed_configured || !site?.gsc_connected || !site?.verification.verified ? 1 : 0);

  const filteredPages = useMemo(() => {
    return pages.filter((p) => {
      if (pageSearch.trim() && !`${p.path} ${p.title}`.toLowerCase().includes(pageSearch.toLowerCase())) return false;
      if (pageFilter === "needs_fix") return p.problems.length > 0;
      if (pageFilter === "ready_fixes") return (p.ready_fixes || []).some((f) => f.status === "ready");
      if (pageFilter === "not_indexed") return p.indexed_status === "Not indexed";
      if (pageFilter === "slow") return p.is_slow;
      return true;
    });
  }, [pages, pageSearch, pageFilter]);

  const filteredKeywords = useMemo(() => {
    return keywords.filter((k) => {
      if (kwProductFilter !== "all" && k.product !== kwProductFilter) return false;
      if (kwSubTab === "all") return true;
      return k.sub_group === kwSubTab;
    });
  }, [keywords, kwProductFilter, kwSubTab]);

  // Chart math for Overview interactive dual-series area chart
  const chartData = state?.daily_series || [];
  const chartPoints = useMemo(() => {
    const src = chartData.length
      ? chartData
      : [
          { date: "Day 1", label: "Day 1", clicks: 0, prev_clicks: 0, impressions: 0, prev_impressions: 0, visits: 0, prev_visits: 0, ai_views: 0, prev_ai_views: 0 },
          { date: "Day 14", label: "Day 14", clicks: 0, prev_clicks: 0, impressions: 0, prev_impressions: 0, visits: 0, prev_visits: 0, ai_views: 0, prev_ai_views: 0 },
          { date: "Today", label: "Today", clicks: 0, prev_clicks: 0, impressions: 0, prev_impressions: 0, visits: 0, prev_visits: 0, ai_views: 0, prev_ai_views: 0 },
        ];
    const W = 820;
    const H = 200;
    const prevKey =
      metricChartKey === "clicks"
        ? "prev_clicks"
        : metricChartKey === "impressions"
          ? "prev_impressions"
          : metricChartKey === "visits"
            ? "prev_visits"
            : "prev_ai_views";
    const vals = src.map((d) => Number(d[metricChartKey] || 0));
    const pVals = src.map((d) => Number((d as any)[prevKey] || 0));
    const maxV = Math.max(10, ...vals, ...pVals);
    const coords = src.map((d, i) => {
      const x = 16 + (i / Math.max(1, src.length - 1)) * (W - 32);
      const yCur = H - 20 - (vals[i] / maxV) * (H - 42);
      const yPrev = H - 20 - (pVals[i] / maxV) * (H - 42);
      return { x, yCur, yPrev, cur: vals[i], prev: pVals[i], label: d.label };
    });
    const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.yCur.toFixed(1)}`).join(" ");
    const prevPath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.yPrev.toFixed(1)}`).join(" ");
    const areaPath = coords.length ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${H - 20} L${coords[0].x.toFixed(1)},${H - 20} Z` : "";
    return { W, H, maxV, coords, linePath, prevPath, areaPath };
  }, [chartData, metricChartKey]);

  if (loading && !state) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-12 text-xs text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" /> Loading SEO AI Workbench...
      </div>
    );
  }

  return (
    <div className="relative flex gap-4 items-start">
      {/* MAIN LEFT WORKSPACE */}
      <div className="min-w-0 flex-1 space-y-5">
        {/* TOP HEADER BAR (Matches Video Reference in Brand Palette) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">SEO AI</h1>
            {state?.sites && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1 text-xs">
                <span className={`h-2 w-2 rounded-full ${site?.verification.verified ? "bg-emerald-400" : "bg-amber-400"}`} />
                <select
                  value={site?.id || ""}
                  onChange={(e) => loadState(e.target.value)}
                  className="bg-transparent font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                >
                  {state.sites.map((s) => (
                    <option key={s.id} value={s.id} className="bg-zinc-900 text-zinc-100">
                      {s.domain}
                    </option>
                  ))}
                </select>
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    site?.verification.verified
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-amber-500/15 text-amber-400"
                  }`}
                >
                  {site?.verification.verified ? "Code Verified" : "Code Unverified"}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setNewSiteModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Website
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 28 days | 3 months | 6 months */}
            <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5 text-xs">
              {(
                [
                  ["28d", "28 days"],
                  ["3m", "3 months"],
                  ["6m", "6 months"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setWindowRange(id);
                    if (site?.gsc_connected || site?.ga4_connected) handleSyncGoogle(id);
                  }}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    windowRange === id
                      ? "bg-indigo-600 text-white"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={handleCheckSiteNow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-500 disabled:opacity-50"
            >
              {busyMsg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {busyMsg ? "Checking..." : "Check the site now"}
            </button>

            <button
              type="button"
              onClick={() => setDrawer((p) => (p === "settings" ? null : "settings"))}
              title="SEO Settings, Site Verification Code, Lightspeed, PageSpeed, GSC & GA4"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                drawer === "settings"
                  ? "border-indigo-500 bg-indigo-500/15 text-indigo-300"
                  : "border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <Settings className="h-3.5 w-3.5" /> SEO Settings
            </button>
          </div>
        </div>

        {/* NAVIGATION TABS (Exact 8 Tabs from Video Reference) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-0.5">
          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                ["overview", "Overview"],
                ["insights", "Insights"],
                ["keywords", `Keywords (${keywords.length})`],
                ["ai-search", `AI search (${geo?.overall_score || 0})`],
                ["pages", `Pages (${pages.length})`],
                ["site-health", `Site health (${health?.health_score || 0}%)`],
                ["content", `Content (${waitingBlogs.length})`],
                ["rivals", `Rivals (${rivals.length})`],
              ] as Array<[SeoTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-2 font-medium transition ${
                  tab === id
                    ? "border-indigo-500 text-indigo-400"
                    : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="hidden md:inline-flex items-center gap-1.5 text-[10px] text-zinc-500 pb-1">
            <Sparkles className="h-3 w-3 text-indigo-400" />
            claude-seo + seo-aeo-geo-audit active
          </span>
        </div>

        {/* BANNERS */}
        {busyMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>{busyMsg}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)}><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}><X className="h-3.5 w-3.5" /></button>
          </div>
        )}

        {/* Quick Setup Callout when neither verified nor synced yet */}
        {!site?.verification.verified && pages.length === 0 && (
          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Code2 className="h-4 w-4 text-indigo-400" />
                Connect Your Website, Unique Site Verification Code & Google Console
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
                Set your domain in SEO Settings, install your unique <code className="text-indigo-300">{site?.verification.verification_code}</code> code across your website pages, link Google Search Console, GA4, PageSpeed & Lightspeed keys, then click <strong>Check the site now</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDrawer("settings")}
                className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
              >
                Open SEO Settings
              </button>
              <button
                type="button"
                onClick={handleCheckSiteNow}
                className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Run First Website Audit
              </button>
            </div>
          </div>
        )}

        {/* ================= OVERVIEW TAB ================= */}
        {tab === "overview" && (
          <div className="space-y-5">
            {/* 4 Selectable Metric Cards matching reference */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["clicks", "Clicks", metrics?.clicks || 0, metrics?.clicks_delta_pct || 0, "#6366f1", chartData.map((d) => d.clicks), site?.gsc_connected ? "Search Console" : "Connect GSC"],
                  ["impressions", "Impressions", metrics?.impressions || 0, metrics?.impressions_delta_pct || 0, "#a855f7", chartData.map((d) => d.impressions), site?.gsc_connected ? "Search Console" : "Connect GSC"],
                  ["visits", "Search visits", metrics?.search_visits || 0, metrics?.search_visits_delta_pct || 0, "#10b981", chartData.map((d) => d.visits), site?.ga4_connected ? "Google Analytics 4" : "Connect GA4"],
                  ["ai_views", "GEO AI Readiness", geo?.overall_score || 0, metrics?.ai_answer_views_delta_pct || 0, "#f59e0b", chartData.map((d) => d.ai_views), `${geo?.basis || "none"} basis (/100)`],
                ] as const
              ).map(([key, label, val, delta, color, series, badge]) => {
                const selected = metricChartKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMetricChartKey(key)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-500/10 shadow-sm"
                        : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 hover:border-zinc-400 dark:hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                        {label}
                      </span>
                      <span className="text-[10px]">{badge}</span>
                    </div>
                    <div className="mt-2 flex items-end justify-between">
                      <div>
                        <div className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                          {val.toLocaleString()}
                        </div>
                        <div className={`mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${delta >= 0 ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>
                          {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                          {delta >= 0 ? `+${delta}%` : `${delta}%`}
                        </div>
                      </div>
                      <Sparkline values={series} color={color} />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Dual-Period SVG Area Chart matching reference */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {metricChartKey === "clicks"
                    ? "Clicks, by day"
                    : metricChartKey === "impressions"
                      ? "Impressions, by day"
                      : metricChartKey === "visits"
                        ? "Search visits, by day"
                        : "AI visibility & GEO trend"}
                </div>
                <div className="flex items-center gap-4 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-3 bg-indigo-400 inline-block" /> This period
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-3 border-t border-dashed border-zinc-500 inline-block" /> Period before
                  </span>
                </div>
              </div>
              <div className="relative overflow-x-auto">
                <svg viewBox={`0 0 ${chartPoints.W} ${chartPoints.H}`} className="w-full h-52">
                  <defs>
                    <linearGradient id="seoAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75, 1].map((r, i) => (
                    <line
                      key={i}
                      x1="16"
                      x2={chartPoints.W - 16}
                      y1={16 + r * (chartPoints.H - 36)}
                      y2={16 + r * (chartPoints.H - 36)}
                      stroke="rgba(161,161,170,0.14)"
                      strokeWidth="1"
                    />
                  ))}
                  {chartPoints.areaPath && <path d={chartPoints.areaPath} fill="url(#seoAreaGrad)" />}
                  {chartPoints.prevPath && (
                    <path d={chartPoints.prevPath} fill="none" stroke="rgba(161,161,170,0.45)" strokeWidth="1.5" strokeDasharray="4 4" />
                  )}
                  {chartPoints.linePath && (
                    <path d={chartPoints.linePath} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                  {chartPoints.coords.map((pt, i) => (
                    <g key={i} onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)}>
                      <rect x={pt.x - 10} y="0" width="20" height={chartPoints.H} fill="transparent" />
                      {hoverIdx === i && (
                        <>
                          <line x1={pt.x} x2={pt.x} y1="10" y2={chartPoints.H - 20} stroke="#6366f1" strokeDasharray="3 3" strokeWidth="1" />
                          <circle cx={pt.x} cy={pt.yCur} r="4.5" fill="#6366f1" stroke="#fff" strokeWidth="1.5" />
                        </>
                      )}
                    </g>
                  ))}
                </svg>
                {hoverIdx !== null && chartPoints.coords[hoverIdx] && (
                  <div className="mt-1 inline-flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-[11px] text-zinc-200">
                    <span className="font-semibold">{chartPoints.coords[hoverIdx].label}</span>
                    <span>This period: <strong>{chartPoints.coords[hoverIdx].cur}</strong></span>
                    <span className="text-zinc-400">Before: {chartPoints.coords[hoverIdx].prev}</span>
                  </div>
                )}
              </div>
              {chartData.length === 0 && (
                <div className="text-[11px] text-zinc-500">
                  No daily Google Search Console / GA4 series yet. Connect your Google account in <strong>SEO Settings</strong> to display live day-by-day clicks &amp; visits.
                </div>
              )}
            </div>

            {/* Conversion cards + Do This Next (3 Action Cards) matching reference */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-600/20 via-indigo-950/30 to-zinc-900 p-5">
                <div className="text-xs text-indigo-300 font-medium">Website conversions (GA4)</div>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold text-white">{metrics?.website_leads || 0}</span>
                  <span className="rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] text-indigo-200">
                    {site?.ga4_connected ? "Live GA4" : "Awaiting GA4"}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5">
                <div className="text-xs text-zinc-500 font-medium">Mobile PageSpeed / CWV Score</div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                    {health?.pagespeed_mobile_score !== null && health?.pagespeed_mobile_score !== undefined
                      ? `${health.pagespeed_mobile_score}/100`
                      : "—"}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {health?.cwv?.lcp_ms ? `LCP ${(health.cwv.lcp_ms / 1000).toFixed(2)}s · CLS ${health.cwv.cls}` : "Add PageSpeed API key in SEO Settings"}
                  </span>
                </div>
              </div>
            </div>

            {/* Do this next (Write / Fix of the day / Approve) */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Do this next</div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-indigo-400">● Write</div>
                    <div className="mt-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {keywords[0]?.keyword ? `Write the blog: ${keywords[0].keyword}` : `Write an E-E-A-T + GEO blog for ${site?.niche}`}
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Drafts a full structured article and places it in Waiting for Approval.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab("content");
                      handleGenerateBlog(undefined, keywords[0]?.keyword);
                    }}
                    className="self-start rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Write with SEO Agent
                  </button>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-amber-400">● Fix of the day</div>
                    <div className="mt-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {fixOfDayPage ? `${site?.domain}${fixOfDayPage.path}` : "Run Check the site now"}
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {fixOfDayPage
                        ? `${fixOfDayPage.ready_fixes?.length || 0} ready fixes prepared for review.`
                        : "Crawl your site to detect meta, H1, schema and GEO issues."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("pages")}
                    className="self-start rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    See the fix
                  </button>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-400">● Approve</div>
                    <div className="mt-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {waitingBlogs[0]?.title || `${waitingBlogs.length} blog draft(s) awaiting approval`}
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Nothing is published until you inspect &amp; approve the draft.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab("content");
                      if (waitingBlogs[0]) {
                        setOpenBlog(waitingBlogs[0]);
                        setBlogEditTitle(waitingBlogs[0].title);
                        setBlogEditMetaTitle(waitingBlogs[0].meta_title);
                        setBlogEditMetaDesc(waitingBlogs[0].meta_description);
                        setBlogEditMd(waitingBlogs[0].article_markdown);
                      }
                    }}
                    className="self-start rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {waitingBlogs[0] ? "Open the draft" : "Go to Content"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= INSIGHTS TAB ================= */}
        {tab === "insights" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">From Google to conversion</h2>
                  <p className="text-xs text-zinc-500">Live attribution pipeline connecting Search Console + Google Analytics 4.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDrawer("chat");
                    handleAskChat("Inspect our Google Search Console and crawl gaps and tell us what to fix first.");
                  }}
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Ask SEO Agent to look deeper
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                  <div className="text-[11px] text-zinc-500">Shown in Google</div>
                  <div className="mt-1 text-2xl font-bold">{(metrics?.impressions || 0).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                  <div className="text-[11px] text-zinc-500">Clicks from Google</div>
                  <div className="mt-1 text-2xl font-bold">{(metrics?.clicks || 0).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                  <div className="text-[11px] text-zinc-500">Visits (GA4 Sessions)</div>
                  <div className="mt-1 text-2xl font-bold">{(metrics?.search_visits || 0).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                  <div className="text-[11px] text-zinc-500">Conversions / Leads</div>
                  <div className="mt-1 text-2xl font-bold">{(metrics?.website_leads || 0).toLocaleString()}</div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {(state?.insights || []).length === 0 ? (
                <div className="md:col-span-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500">
                  Run <strong>Check the site now</strong> to generate grounded diagnostic insights for {site?.domain}.
                </div>
              ) : (
                state!.insights.map((ins) => (
                  <div key={ins.id} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-2 text-xs">
                    <span className="inline-block rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                      {ins.badge}
                    </span>
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">{ins.title}</div>
                    <p className="text-zinc-500 leading-relaxed">{ins.summary}</p>
                    <div className="text-[11px] text-zinc-400"><strong>Why:</strong> {ins.likely_reason}</div>
                    <div className="text-[11px] text-emerald-400"><strong>What to do:</strong> {ins.what_to_do}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= KEYWORDS TAB ================= */}
        {tab === "keywords" && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">Where you rank</div>
                  <span className="text-xs text-zinc-500">{keywords.length} keywords tracked</span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {(
                    [
                      ["Top 3", keywords.filter((k) => k.bucket === "top3").length],
                      ["4 to 10", keywords.filter((k) => k.bucket === "4to10").length],
                      ["11 to 30", keywords.filter((k) => k.bucket === "11to30").length],
                      ["Beyond 30", keywords.filter((k) => k.bucket === "beyond30").length],
                    ] as const
                  ).map(([lbl, c]) => (
                    <div key={lbl} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3">
                      <div className="text-xl font-bold">{c}</div>
                      <div className="text-[10px] text-zinc-500 mt-0.5">{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
                <div className="text-sm font-semibold">Track new keyword</div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newKeywordText.trim() || !site) return;
                    const s = await api.addSeoKeyword(site.id, newKeywordText.trim(), kwProductFilter !== "all" ? kwProductFilter : site.products[0]);
                    syncFormFromState(s);
                    setNewKeywordText("");
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={newKeywordText}
                    onChange={(e) => setNewKeywordText(e.target.value)}
                    placeholder="e.g. ai automation for clinics"
                    className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  />
                  <button type="submit" className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500">
                    Track
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {(["close_p1", "rising", "questions", "all"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setKwSubTab(st)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        kwSubTab === st ? "bg-indigo-600 text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      {st === "close_p1" ? "Close to page 1" : st === "rising" ? "Rising" : st === "questions" ? "Questions" : "All keywords"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                    <th className="pb-2.5 font-medium">Keyword</th>
                    <th className="pb-2.5 font-medium">Product</th>
                    <th className="pb-2.5 font-medium">Position</th>
                    <th className="pb-2.5 font-medium">Clicks (GSC)</th>
                    <th className="pb-2.5 font-medium">Impressions</th>
                    <th className="pb-2.5 font-medium">Source</th>
                    <th className="pb-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  {filteredKeywords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-zinc-500">
                        No keywords in this bucket yet. Sync Google Search Console, crawl your site, or add keywords above.
                      </td>
                    </tr>
                  ) : (
                    filteredKeywords.map((k) => (
                      <tr key={k.id}>
                        <td className="py-2.5 font-medium text-zinc-900 dark:text-zinc-100">{k.keyword}</td>
                        <td className="py-2.5 text-zinc-500">{k.product}</td>
                        <td className="py-2.5">{k.position !== null ? `#${k.position}` : "Not measured"}</td>
                        <td className="py-2.5">{k.clicks}</td>
                        <td className="py-2.5">{k.impressions}</td>
                        <td className="py-2.5 uppercase text-[10px] text-zinc-500">{k.source}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTab("content");
                              handleGenerateBlog(undefined, k.keyword);
                            }}
                            className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/20"
                          >
                            Write Blog
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================= AI SEARCH (GEO & AEO) TAB ================= */}
        {tab === "ai-search" && (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-zinc-900/70 p-5">
                <div className="text-xs text-zinc-500">GEO / AI Search Readiness Score</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-indigo-400">{geo?.overall_score || 0}/100</span>
                  <span className="text-[11px] text-zinc-500">({geo?.basis || "none"} basis)</span>
                </div>
                <div className="mt-3 space-y-1.5 text-[11px]">
                  {geo &&
                    (
                      [
                        ["Citability (25%)", geo.pillars.citability],
                        ["Structural Readability (20%)", geo.pillars.structural_readability],
                        ["Entity Clarity / Schema (15%)", geo.pillars.entity_clarity],
                        ["E-E-A-T Signals (20%)", geo.pillars.eeat_signals],
                        ["AI Crawler Access (20%)", geo.pillars.ai_crawler_access],
                      ] as const
                    ).map(([lbl, val]) => (
                      <div key={lbl}>
                        <div className="flex justify-between text-zinc-400">
                          <span>{lbl}</span>
                          <span>{val}%</span>
                        </div>
                        <div className="mt-0.5 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                          <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${val}%` }} />
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              <div className="md:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">AI Crawler Access (robots.txt + claude-seo rules)</div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${geo?.llms_txt_present ? "bg-emerald-500/15 text-emerald-400" : "bg-zinc-800 text-zinc-400"}`}>
                    llms.txt: {geo?.llms_txt_present ? "Found" : "Not present (optional)"}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(geo?.ai_crawlers || []).map((c) => (
                    <div key={c.crawler} className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs">
                      <div>
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">{c.crawler}</div>
                        <div className="text-[10px] text-zinc-500">{c.vendor} · {c.purpose}</div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          c.status === "Allowed"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : c.status === "Blocked"
                              ? "bg-rose-500/15 text-rose-400"
                              : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  ))}
                  {(!geo?.ai_crawlers || !geo.ai_crawlers.length) && (
                    <div className="sm:col-span-2 text-xs text-zinc-500 py-4">Run <strong>Check the site now</strong> to inspect live AI crawler rules.</div>
                  )}
                </div>
              </div>
            </div>

            {/* AI Search Queries Generated from Site Content */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
              <div className="text-sm font-semibold">AI-Search Test Queries (ChatGPT / Perplexity / Google AI Overviews)</div>
              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 text-xs">
                {(geo?.ai_queries || []).map((q, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{q.query}</div>
                      <div className="text-[10px] text-zinc-500">Target page: {q.target_page} · {q.intent}</div>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${q.readiness === "Strong" ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
                      {q.readiness}
                    </span>
                  </div>
                ))}
                {(!geo?.ai_queries || !geo.ai_queries.length) && (
                  <div className="py-6 text-center text-zinc-500">Crawl your website to generate AI citation gap queries.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= PAGES TAB ================= */}
        {tab === "pages" && (
          <div className="space-y-4">
            {/* Fix of the day card matching reference */}
            {fixOfDayPage && (fixOfDayPage.ready_fixes || []).length > 0 && (
              <div className="rounded-2xl border border-indigo-500/35 bg-white dark:bg-zinc-900/80 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-indigo-400">✨ Fix of the day</div>
                    <div className="text-xs text-zinc-500 mt-0.5">{fixOfDayPage.url}</div>
                  </div>
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    Ready to approve
                  </span>
                </div>
                <div className="space-y-2.5">
                  {fixOfDayPage.ready_fixes.map((fx) => (
                    <div key={fx.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold uppercase text-[10px] text-zinc-400">{fx.field.replace("_", " ")}</span>
                        <span className="text-[10px] text-zinc-500">{fx.status}</span>
                      </div>
                      <div className="text-[11px] text-zinc-500 line-through">{fx.current_value}</div>
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-200">
                        <span>{fx.suggested_value}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyTxt(fx.id, fx.suggested_value)}
                            className="rounded border border-emerald-500/40 px-2 py-1 text-[10px] hover:bg-emerald-500/20"
                          >
                            {copiedId === fx.id ? "Copied" : "Copy"}
                          </button>
                          {fx.status === "ready" && (
                            <button
                              type="button"
                              onClick={() => api.actOnSeoPageFix(site?.id, fixOfDayPage.id, fx.id, "done").then(syncFormFromState)}
                              className="rounded bg-indigo-600 px-2 py-1 text-[10px] text-white hover:bg-indigo-500"
                            >
                              Done on website
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Filter pills + Pages Accordion Table matching reference */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      ["all", `All ${pages.length}`],
                      ["needs_fix", `Needs a fix ${pages.filter((p) => p.problems.length > 0).length}`],
                      ["ready_fixes", `Ready fixes ${readyFixesTotal}`],
                      ["not_indexed", `Not indexed ${pages.filter((p) => p.indexed_status === "Not indexed").length}`],
                      ["slow", `Slow ${pages.filter((p) => p.is_slow).length}`],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPageFilter(id)}
                      className={`rounded-full px-3 py-1 font-medium ${
                        pageFilter === id ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                  placeholder="Find a page..."
                  className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 text-xs">
                {filteredPages.length === 0 ? (
                  <div className="py-8 text-center text-zinc-500">No crawled pages match this filter. Click <strong>Check the site now</strong> above.</div>
                ) : (
                  filteredPages.map((pg) => {
                    const open = expandedPageId === pg.id;
                    return (
                      <div key={pg.id} className="py-2.5">
                        <button
                          type="button"
                          onClick={() => setExpandedPageId(open ? null : pg.id)}
                          className="flex w-full items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-950/50 rounded-lg px-2 py-1"
                        >
                          <span className="font-mono text-[11px] font-medium text-zinc-900 dark:text-zinc-100 truncate">{pg.path}</span>
                          <div className="flex items-center gap-3 shrink-0 text-[11px]">
                            <span className="text-zinc-500">{pg.word_count} words</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${pg.indexed_status === "Not indexed" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                              {pg.indexed_status}
                            </span>
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                              {pg.problems.length} problems
                            </span>
                            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </div>
                        </button>
                        {open && (
                          <div className="mt-2 ml-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3.5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-semibold text-indigo-400">{pg.url}</div>
                              <button
                                type="button"
                                onClick={() => {
                                  setTab("content");
                                  handleGenerateBlog(`Optimize & expand ${pg.path}`, pg.h1 || pg.title || site?.niche);
                                }}
                                className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-300"
                              >
                                Write with SEO Agent
                              </button>
                            </div>
                            {pg.problems.length > 0 ? (
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-semibold text-zinc-400">Open problems</div>
                                {pg.problems.map((pr, idx) => (
                                  <div key={idx} className="flex items-start gap-2 text-[11px]">
                                    <span className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${pr.severity === "high" ? "bg-rose-500/20 text-rose-400" : pr.severity === "medium" ? "bg-amber-500/20 text-amber-400" : "bg-sky-500/20 text-sky-400"}`}>
                                      {pr.severity}
                                    </span>
                                    <div><strong>{pr.title}:</strong> <span className="text-zinc-400">{pr.detail}</span></div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-emerald-400">No open problems detected on this page.</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= SITE HEALTH TAB ================= */}
        {tab === "site-health" && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-12">
              <div className="md:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 flex items-center gap-5">
                <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
                  <svg className="h-24 w-24 -rotate-90" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r="32" fill="none" stroke="rgba(161,161,170,0.18)" strokeWidth="8" />
                    <circle
                      cx="40"
                      cy="40"
                      r="32"
                      fill="none"
                      stroke={health && health.health_score >= 80 ? "#10b981" : "#f59e0b"}
                      strokeWidth="8"
                      strokeDasharray={2 * Math.PI * 32}
                      strokeDashoffset={2 * Math.PI * 32 * (1 - (health?.health_score || 0) / 100)}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute text-lg font-bold">{health?.health_score || 0}%</span>
                </div>
                <div>
                  <div className="text-sm font-semibold">Health score</div>
                  <div className="text-lg font-bold mt-1">{health?.healthy_pages || 0} of {health?.total_pages || 0}</div>
                  <div className="text-[11px] text-zinc-500">pages have no high/medium issues</div>
                </div>
              </div>

              <div className="md:col-span-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-2.5">
                <div className="text-sm font-semibold">Problems by type</div>
                {(health?.problems_by_type || []).length === 0 ? (
                  <div className="text-xs text-zinc-500 py-4">Run <strong>Check the site now</strong> to list technical &amp; on-page issues.</div>
                ) : (
                  health!.problems_by_type.map((pb) => (
                    <div key={pb.code} className="grid grid-cols-12 items-center gap-2 text-xs">
                      <span className={`col-span-2 rounded px-1.5 py-0.5 text-center text-[10px] font-bold uppercase ${pb.severity === "high" ? "bg-rose-500/20 text-rose-400" : pb.severity === "medium" ? "bg-amber-500/20 text-amber-400" : "bg-sky-500/20 text-sky-400"}`}>
                        {pb.severity}
                      </span>
                      <span className="col-span-5 text-zinc-700 dark:text-zinc-200 truncate">{pb.label}</span>
                      <div className="col-span-4 h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div className={`h-full rounded-full ${pb.severity === "high" ? "bg-rose-500" : pb.severity === "medium" ? "bg-amber-500" : "bg-indigo-500"}`} style={{ width: `${Math.min(100, pb.count * 12)}%` }} />
                      </div>
                      <span className="col-span-1 text-right font-mono">{pb.count}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3 text-xs">
              <div className="text-sm font-semibold">Basics &amp; Verification</div>
              <div className="grid gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 flex items-center justify-between">
                  <span>Robots file</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${health?.robots_found ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>
                    {health?.robots_found ? "Found" : "Missing"}
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 flex items-center justify-between">
                  <span>XML Sitemap</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${health?.sitemap_found ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>
                    {health?.sitemap_found ? `${health.sitemap_urls_count} URLs` : "Missing"}
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 flex items-center justify-between">
                  <span>Site Code Tag</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${site?.verification.verified ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
                    {site?.verification.verified ? "Verified" : "Unverified"}
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 flex items-center justify-between">
                  <span>PageSpeed Desktop</span>
                  <span className="font-mono font-semibold">{health?.pagespeed_desktop_score ?? "—"}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= CONTENT & BLOG APPROVAL TAB ================= */}
        {tab === "content" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Content</h2>
                <p className="text-xs text-zinc-500">AI-drafted SEO/GEO blogs &amp; page briefs wait here for your approval before publishing.</p>
              </div>
              <button
                type="button"
                onClick={() => setWritingMemoryModalOpen(true)}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Writing memory
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4">
                <div className="text-[11px] text-zinc-500">Total drafts</div>
                <div className="mt-1 text-2xl font-bold">{blogs.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4">
                <div className="text-[11px] text-amber-400">Waiting for approval</div>
                <div className="mt-1 text-2xl font-bold">{waitingBlogs.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4">
                <div className="text-[11px] text-emerald-400">Approved / Live</div>
                <div className="mt-1 text-2xl font-bold">{liveBlogs.length}</div>
              </div>
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4">
                <div className="text-[11px] text-zinc-500">SEO Keywords watched</div>
                <div className="mt-1 text-2xl font-bold">{keywords.length}</div>
              </div>
            </div>

            {/* Generate new blog draft form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleGenerateBlog();
              }}
              className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-zinc-900/70 p-4 grid gap-2 sm:grid-cols-12 items-center text-xs"
            >
              <input
                value={blogTopicInput}
                onChange={(e) => setBlogTopicInput(e.target.value)}
                placeholder={`Blog topic (e.g. How ${site?.brand_name || "our team"} solves...)`}
                className="sm:col-span-6 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
              />
              <input
                value={blogKwInput}
                onChange={(e) => setBlogKwInput(e.target.value)}
                placeholder="Target keyword"
                className="sm:col-span-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={Boolean(busyMsg)}
                className="sm:col-span-3 rounded-xl bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                + Generate Blog Draft
              </button>
            </form>

            {/* Waiting for approval table matching reference */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-3">
              <div className="text-sm font-semibold">Waiting for approval ({waitingBlogs.length})</div>
              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 text-xs">
                {blogs.length === 0 ? (
                  <div className="py-8 text-center text-zinc-500">
                    No blog drafts yet. Enter a topic above or click <strong>Write with SEO Agent</strong> on any keyword or page.
                  </div>
                ) : (
                  blogs.map((b) => (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">{b.title}</div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          Keyword: <span className="text-indigo-400">{b.target_keyword}</span> · {b.word_count} words ·{" "}
                          <span className={`font-medium ${b.status === "waiting_approval" ? "text-amber-400" : b.status === "rejected" ? "text-rose-400" : "text-emerald-400"}`}>
                            {b.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenBlog(b);
                          setBlogEditTitle(b.title);
                          setBlogEditMetaTitle(b.meta_title);
                          setBlogEditMetaDesc(b.meta_description);
                          setBlogEditMd(b.article_markdown);
                        }}
                        className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
                      >
                        Open
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= RIVALS TAB ================= */}
        {tab === "rivals" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 flex flex-wrap items-center justify-between gap-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newRivalDomain.trim() || !site) return;
                  setBusyMsg(`Scanning ${newRivalDomain}...`);
                  try {
                    const s = await api.scanSeoRivals(site.id, newRivalDomain.split(",").map((x) => x.trim()).filter(Boolean));
                    syncFormFromState(s);
                    setNewRivalDomain("");
                  } finally {
                    setBusyMsg(null);
                  }
                }}
                className="flex flex-1 min-w-[260px] gap-2"
              >
                <input
                  value={newRivalDomain}
                  onChange={(e) => setNewRivalDomain(e.target.value)}
                  placeholder="Add competitor domains (e.g. semrush.com, bolna.ai)"
                  className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
                <button type="submit" className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500">
                  + Add &amp; Scan Rival
                </button>
              </form>
              <button
                type="button"
                onClick={async () => {
                  if (!site) return;
                  setBusyMsg("Scanning rivals in live search...");
                  try {
                    syncFormFromState(await api.scanSeoRivals(site.id));
                  } finally {
                    setBusyMsg(null);
                  }
                }}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Refresh Rival Moves
              </button>
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 overflow-x-auto">
              <div className="mb-3 text-sm font-semibold">Rival moves ({state?.rival_moves?.length || 0})</div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                    <th className="pb-2">Rival</th>
                    <th className="pb-2">Keyword / Topic</th>
                    <th className="pb-2">Pos</th>
                    <th className="pb-2">Seen</th>
                    <th className="pb-2 text-right">URL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  {(state?.rival_moves || []).map((rm) => (
                    <tr key={rm.id}>
                      <td className="py-2.5 font-medium">{rm.rival_domain}</td>
                      <td className="py-2.5 text-zinc-300">{rm.keyword}</td>
                      <td className="py-2.5">{rm.their_position ? `#${rm.their_position}` : "—"}</td>
                      <td className="py-2.5 text-zinc-500">{rm.day_label}</td>
                      <td className="py-2.5 text-right">
                        <a href={rm.url} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1">
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                  {(!state?.rival_moves || !state.rival_moves.length) && (
                    <tr><td colSpan={5} className="py-8 text-center text-zinc-500">Add competitor domains above to monitor their newly indexed pages and keyword moves.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT FLOATING VERTICAL ACTION RAIL (Matches Video Reference!) */}
      <div className="sticky top-20 flex flex-col gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setDrawer((p) => (p === "agent" ? null : "agent"))}
          title="SEO Agent Status & Needs You"
          className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition ${
            drawer === "agent"
              ? "border-indigo-500 bg-indigo-600 text-white"
              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <Bot className="h-4.5 w-4.5" />
          {needsYouCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
              {needsYouCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setDrawer((p) => (p === "weekly" ? null : "weekly"))}
          title="Weekly SEO Note"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
            drawer === "weekly"
              ? "border-indigo-500 bg-indigo-600 text-white"
              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <NotebookPen className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={() => setDrawer((p) => (p === "chat" ? null : "chat"))}
          title="Ask the SEO Agent"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
            drawer === "chat"
              ? "border-indigo-500 bg-indigo-600 text-white"
              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <MessageSquare className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={() => setDrawer((p) => (p === "settings" ? null : "settings"))}
          title="SEO Settings & Integrations"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
            drawer === "settings"
              ? "border-indigo-500 bg-indigo-600 text-white"
              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <Settings className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* RIGHT SLIDE-OVER PANEL (Agent / Weekly Note / Chat / Settings) */}
      {drawer && (
        <div className="w-[360px] xl:w-[400px] shrink-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/95 p-4 space-y-4 sticky top-20 max-h-[82vh] overflow-y-auto shadow-xl">
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2.5">
            <div className="text-sm font-semibold">
              {drawer === "agent"
                ? "SEO agent"
                : drawer === "weekly"
                  ? "Weekly note"
                  : drawer === "chat"
                    ? "Ask the SEO agent"
                    : "SEO Settings & Connections"}
            </div>
            <button type="button" onClick={() => setDrawer(null)} className="rounded-lg p-1 text-zinc-500 hover:text-zinc-200">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* SEO AGENT DRAWER (Exact Match to Reference Right Rail!) */}
          {drawer === "agent" && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400 shrink-0">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-amber-400">● {needsYouCount > 0 ? "Waiting for you" : "Watching 24/7"}</div>
                  <div className="text-zinc-400 mt-0.5">
                    Watching {keywords.length} keywords · Schedule: {site?.schedule_time_label || "Daily 07:00 IST"}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <span>Needs you</span>
                  <span>{needsYouCount}</span>
                </div>
                {waitingBlogs.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 flex items-center justify-between gap-2">
                    <span>{waitingBlogs.length} blog draft(s) wait for your approval</span>
                    <button type="button" onClick={() => setTab("content")} className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white">
                      See drafts
                    </button>
                  </div>
                )}
                {readyFixesTotal > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 flex items-center justify-between gap-2">
                    <span>{readyFixesTotal} page fix(es) ready to copy</span>
                    <button type="button" onClick={() => setTab("pages")} className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white">
                      See changes
                    </button>
                  </div>
                )}
                {(!site?.pagespeed_configured || !site?.gsc_connected || !site?.verification.verified) && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 flex items-center justify-between gap-2">
                    <span>Connect PageSpeed, Search Console &amp; Site Code</span>
                    <button type="button" onClick={() => setDrawer("settings")} className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white">
                      Open settings
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Today &amp; Recent</div>
                <div className="space-y-2">
                  {(state?.agent_logs || []).slice(0, 8).map((lg) => (
                    <div key={lg.id} className="flex items-start gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800/80 p-2.5">
                      <CheckCircle2 className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${lg.status === "done" ? "text-emerald-400" : "text-amber-400"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between gap-1 font-medium text-zinc-900 dark:text-zinc-100">
                          <span className="truncate">{lg.action}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0">{lg.time_label}</span>
                        </div>
                        <div className="text-[10.5px] text-zinc-500 mt-0.5">{lg.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* WEEKLY NOTE DRAWER */}
          {drawer === "weekly" && state?.weekly_note && (
            <div className="space-y-3 text-xs">
              <ul className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 text-zinc-300">
                {state.weekly_note.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2"><span className="text-indigo-400">•</span><span>{h}</span></li>
                ))}
              </ul>
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 space-y-1">
                <div className="font-semibold text-indigo-300">→ Focus this week</div>
                <p className="text-zinc-300">{state.weekly_note.focus}</p>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 text-zinc-400">
                {state.weekly_note.seasonal_tip}
              </div>
            </div>
          )}

          {/* ASK SEO AGENT CHAT DRAWER */}
          {drawer === "chat" && (
            <div className="flex flex-col gap-3 text-xs">
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {(state?.chat_history || []).length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 text-zinc-400">
                    Hi, I&apos;m your SEO AI Agent powered by <span className="text-indigo-400">claude-seo</span> + GEO audit data. Ask anything about {site?.domain}&apos;s rankings, fixes, or blog plan.
                  </div>
                ) : (
                  state!.chat_history.map((m) => (
                    <div key={m.id} className={`rounded-xl p-3 whitespace-pre-wrap ${m.role === "user" ? "bg-indigo-600/20 border border-indigo-500/30 ml-6" : "bg-zinc-950 border border-zinc-800 mr-4"}`}>
                      {m.text}
                    </div>
                  ))
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["What should I do today?", "Which issues hurt GEO score?", "Plan this week's blog"].map((q) => (
                  <button key={q} type="button" onClick={() => handleAskChat(q)} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[10px] text-zinc-300 hover:border-indigo-500">
                    {q}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskChat();
                }}
                className="flex gap-1.5"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about keywords, fixes, or GEO..."
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <button type="submit" className="rounded-xl bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-500">
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* SEO SETTINGS & INTEGRATIONS DRAWER (Unique Code, Lightspeed, PageSpeed, GSC, GA4) */}
          {drawer === "settings" && site && (
            <form onSubmit={handleSaveSeoSettings} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] text-zinc-400">Website Domain</label>
                  <input value={setDomain} onChange={(e) => setSetDomain(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">Brand Name</label>
                  <input value={setBrand} onChange={(e) => setSetBrand(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">Niche / Industry</label>
                  <input value={setNiche} onChange={(e) => setSetNiche(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">Max Audit Pages</label>
                  <input type="number" min={5} max={100} value={setMaxPages} onChange={(e) => setSetMaxPages(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
              </div>

              {/* Unique Per-Website Header Integration Code */}
              <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-indigo-300 inline-flex items-center gap-1.5">
                    <Code2 className="h-3.5 w-3.5" /> Unique Website Code (All Pages &lt;head&gt;)
                  </span>
                  <span className={`text-[10px] font-semibold ${site.verification.verified ? "text-emerald-400" : "text-amber-400"}`}>
                    {site.verification.verified ? "Verified ✓" : "Install Required"}
                  </span>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-2 font-mono text-[10px] text-zinc-300 border border-zinc-800">
                  {site.verification.script_snippet}
                </pre>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => copyTxt("scv_snip", site.verification.script_snippet)}
                    className="flex-1 rounded-lg border border-zinc-700 py-1.5 text-[11px] hover:bg-zinc-800"
                  >
                    {copiedId === "scv_snip" ? "Copied Snippet ✓" : "Copy Site Code"}
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyCode}
                    className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    Verify on {site.domain}
                  </button>
                </div>
              </div>

              {/* Lightspeed API Key & PageSpeed Insights API Key */}
              <div className="space-y-2 rounded-xl border border-zinc-800 p-3">
                <div className="font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-amber-400" /> PageSpeed &amp; Lightspeed APIs
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">
                    Google PageSpeed API Key {site.pagespeed_configured ? `(${site.pagespeed_key_masked})` : ""}
                  </label>
                  <input type="password" value={setPsiKey} onChange={(e) => setSetPsiKey(e.target.value)} placeholder="AIza..." className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">
                    Lightspeed API Key {site.lightspeed_configured ? `(${site.lightspeed_key_masked})` : ""}
                  </label>
                  <input type="password" value={setLightspeedKey} onChange={(e) => setSetLightspeedKey(e.target.value)} placeholder="Your per-account Lightspeed API key" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">Lightspeed / Edge Endpoint (optional)</label>
                  <input value={setLightspeedUrl} onChange={(e) => setSetLightspeedUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
              </div>

              {/* Google Search Console & Google Analytics 4 */}
              <div className="space-y-2 rounded-xl border border-zinc-800 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5 text-emerald-400" /> Google Search Console &amp; GA4
                  </span>
                  {site.google_oauth_available && (
                    <a
                      href={api.getGoogleSeoOAuthStartUrl(site.id)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                    >
                      Connect Google OAuth
                    </a>
                  )}
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">Search Console Property</label>
                  <input value={setGscProp} onChange={(e) => setSetGscProp(e.target.value)} placeholder={`sc-domain:${site.domain}`} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">GA4 Property ID</label>
                  <input value={setGa4Id} onChange={(e) => setSetGa4Id(e.target.value)} placeholder="properties/123456789" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="text-[10.5px] text-zinc-400">
                    Google OAuth Access Token {site.google_oauth_connected ? "(Connected ✓)" : "(or use OAuth button)"}
                  </label>
                  <input type="password" value={setGoogleToken} onChange={(e) => setSetGoogleToken(e.target.value)} placeholder="ya29...." className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5" />
                </div>
                <button
                  type="button"
                  onClick={() => handleSyncGoogle(windowRange)}
                  className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Sync Google Search Console &amp; GA4 Now
                </button>
              </div>

              <div className="flex gap-2">
                <button type="submit" className="flex-1 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
                  Save SEO Settings
                </button>
                {onOpenMainSettings && (
                  <button type="button" onClick={onOpenMainSettings} className="rounded-xl border border-zinc-700 px-3 py-2 text-xs text-zinc-300">
                    All Settings
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      )}

      {/* BLOG DRAFT VIEWER & APPROVAL MODAL */}
      {openBlog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400">
                  {openBlog.status.replace("_", " ")} · Keyword: {openBlog.target_keyword}
                </span>
                <input
                  value={blogEditTitle}
                  onChange={(e) => setBlogEditTitle(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-base font-bold text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
              <button type="button" onClick={() => setOpenBlog(null)} className="rounded-lg p-1 text-zinc-400 hover:text-zinc-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="text-[10.5px] text-zinc-400">Meta Title (&lt;=60 chars)</label>
                <input value={blogEditMetaTitle} onChange={(e) => setBlogEditMetaTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="text-[10.5px] text-zinc-400">Meta Description (&lt;=155 chars)</label>
                <input value={blogEditMetaDesc} onChange={(e) => setBlogEditMetaDesc(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5" />
              </div>
            </div>
            <div>
              <label className="text-[10.5px] text-zinc-400">Article Content (Markdown)</label>
              <textarea rows={14} value={blogEditMd} onChange={(e) => setBlogEditMd(e.target.value)} className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 font-mono text-[11.5px] leading-relaxed outline-none focus:border-indigo-500" />
            </div>
            {(openBlog.pipeline_trace?.length || openBlog.qa_score !== undefined || openBlog.primary_keywords?.length || openBlog.faqs?.length) && (
              <div className="space-y-3 rounded-xl border border-indigo-500/25 bg-zinc-900/60 p-3.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-indigo-300 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" /> 8-Stage SEO Blog Writer QA &amp; Verification
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {openBlog.qa_score !== undefined && (
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${openBlog.qa_score >= 85 ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
                        QA {openBlog.qa_score}/100
                      </span>
                    )}
                    {openBlog.hard_gates_passed !== undefined && (
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${openBlog.hard_gates_passed ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}`}>
                        {openBlog.hard_gates_passed ? "Hard Gates Passed" : "Review Gates"}
                      </span>
                    )}
                    {openBlog.content_hash && (
                      <span className="font-mono text-[10px] text-zinc-500" title="Approval content hash">
                        #{openBlog.content_hash.slice(0, 10)}
                      </span>
                    )}
                  </div>
                </div>

                {openBlog.pipeline_trace && openBlog.pipeline_trace.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {openBlog.pipeline_trace.map((st, idx) => (
                      <span
                        key={idx}
                        title={st.summary}
                        className={`rounded-md border px-2 py-0.5 text-[10px] ${
                          st.status === "completed"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-zinc-700 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        {st.stage}
                      </span>
                    ))}
                  </div>
                )}

                {openBlog.qa_gates && openBlog.qa_gates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {openBlog.qa_gates.map((g, idx) => (
                      <span
                        key={idx}
                        className={`rounded px-2 py-0.5 text-[10px] ${
                          g.passed ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-300"
                        }`}
                        title={g.note}
                      >
                        {g.passed ? "✓" : "!"} {g.gate}
                      </span>
                    ))}
                  </div>
                )}

                {(openBlog.primary_keywords?.length || openBlog.keyword_report?.length) && (
                  <div className="space-y-1">
                    <div className="font-semibold text-zinc-300">Primary Keywords (Body vs FAQ Density)</div>
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {(openBlog.keyword_report?.length
                        ? openBlog.keyword_report
                        : (openBlog.primary_keywords || []).map((k) => ({ keyword: k, role: "primary", body_count: 0, faq_count: 0, body_density_pct: 0 }))
                      ).map((kr, idx) => (
                        <div key={idx} className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                          <div className="font-medium text-zinc-100 truncate">{kr.keyword}</div>
                          <div className="text-[10px] text-zinc-400 mt-0.5">
                            Body: {kr.body_count} ({kr.body_density_pct}%) · FAQ: {kr.faq_count}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(openBlog.internal_links?.length || openBlog.research_sources?.length) && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {openBlog.internal_links && openBlog.internal_links.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-semibold text-zinc-300">Verified Internal Links ({openBlog.internal_links.length})</div>
                        {openBlog.internal_links.map((lk, idx) => (
                          <div key={idx} className="truncate text-[10.5px] text-indigo-400">
                            <a href={lk.destination_url} target="_blank" rel="noreferrer" className="hover:underline">
                              {lk.anchor_text} → {lk.destination_url}
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                    {openBlog.research_sources && openBlog.research_sources.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-semibold text-zinc-300">Research Sources ({openBlog.research_sources.length})</div>
                        {openBlog.research_sources.slice(0, 4).map((src, idx) => (
                          <div key={idx} className="truncate text-[10.5px] text-emerald-400">
                            <a href={src.url} target="_blank" rel="noreferrer" className="hover:underline">
                              {src.title || src.url}
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(openBlog.ai_search_summary || openBlog.image_brief) && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {openBlog.ai_search_summary && (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                        <div className="font-semibold text-zinc-300">AI Search / GEO Summary</div>
                        <p className="mt-0.5 text-[10.5px] text-zinc-400">{openBlog.ai_search_summary}</p>
                      </div>
                    )}
                    {openBlog.image_brief && (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                        <div className="font-semibold text-zinc-300">Image Brief &amp; Alt Text</div>
                        <p className="mt-0.5 text-[10.5px] text-zinc-400">
                          {openBlog.image_brief.alt_text || openBlog.image_brief.brief}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {openBlog.faqs && openBlog.faqs.length > 0 && (
                  <details className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <summary className="cursor-pointer font-semibold text-zinc-200">
                      FAQs ({openBlog.faqs.length})
                    </summary>
                    <div className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
                      {openBlog.faqs.map((f, idx) => (
                        <div key={idx} className="border-b border-zinc-800/70 pb-1.5 last:border-b-0">
                          <div className="font-medium text-zinc-200">{idx + 1}. {f.question}</div>
                          <div className="text-[10.5px] text-zinc-400 mt-0.5">{f.answer}</div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
              <div className="flex gap-2">
                <button type="button" onClick={() => copyTxt(`md_${openBlog.id}`, blogEditMd)} className="rounded-xl border border-zinc-700 px-3 py-2 hover:bg-zinc-800">
                  {copiedId === `md_${openBlog.id}` ? "Copied Markdown ✓" : "Copy Markdown"}
                </button>
                <button type="button" onClick={() => handleBlogAction(openBlog, "reject")} className="rounded-xl border border-rose-500/40 px-3 py-2 text-rose-400 hover:bg-rose-500/10">
                  Reject
                </button>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleBlogAction(openBlog, "save")} className="rounded-xl border border-zinc-700 px-3 py-2 hover:bg-zinc-800">
                  Save Edits
                </button>
                <button type="button" onClick={() => handleBlogAction(openBlog, "approve")} className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500">
                  Approve Draft
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WRITING MEMORY MODAL */}
      {writingMemoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-sm">
              <span>Writing memory &amp; Voice rules</span>
              <button type="button" onClick={() => setWritingMemoryModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <textarea
              rows={5}
              value={writingMemoryDraft}
              onChange={(e) => setWritingMemoryDraft(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWritingMemoryModalOpen(false)} className="rounded-xl border border-zinc-700 px-3 py-2">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!site) return;
                  const s = await api.updateSeoSettings({ site_id: site.id, writing_memory: writingMemoryDraft });
                  syncFormFromState(s);
                  setWritingMemoryModalOpen(false);
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white"
              >
                Save Memory
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD WEBSITE MODAL */}
      {newSiteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newSiteDomain.trim()) return;
              const s = await api.updateSeoSettings({ create_new: true, domain: newSiteDomain.trim(), brand_name: newSiteBrand.trim() || newSiteDomain.trim() });
              syncFormFromState(s);
              setNewSiteDomain("");
              setNewSiteBrand("");
              setNewSiteModalOpen(false);
              setDrawer("settings");
            }}
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between font-semibold text-sm">
              <span>Add Website for SEO AI</span>
              <button type="button" onClick={() => setNewSiteModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="text-zinc-400">Website URL or Domain</label>
              <input required value={newSiteDomain} onChange={(e) => setNewSiteDomain(e.target.value)} placeholder="e.g. yourcompany.com" className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2" />
            </div>
            <div>
              <label className="text-zinc-400">Brand Name</label>
              <input value={newSiteBrand} onChange={(e) => setNewSiteBrand(e.target.value)} placeholder="e.g. Ideawonder AI" className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2 font-semibold text-white">Create Website &amp; Generate Unique Site Code</button>
          </form>
        </div>
      )}
    </div>
  );
}
