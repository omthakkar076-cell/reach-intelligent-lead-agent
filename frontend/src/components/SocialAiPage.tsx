import React, { useEffect, useState } from "react";
import {
  Award,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Film,
  Flame,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { api } from "../api";
import type { SocialAiState, SocialCreative, SocialGoals, SocialProfile } from "../types";
import { InstagramOAuthPanel } from "./InstagramOAuthPanel";

type SocialTab = "approval" | "accounts" | "trends" | "goals";

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let curY = y;
  let linesDrawn = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      curY += lineHeight;
      linesDrawn++;
      line = words[i];
      if (linesDrawn >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && linesDrawn < maxLines) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function downloadGraphicPng(cr: SocialCreative) {
  const g = cr.graphic_brief || {};
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const bg = g.primary_hex || "#0f172a";
  const accent = g.accent_hex || "#6366f1";

  // Crisp flat background per graphic-designer SKILL.md rules
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle top accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 14);

  // Category / Stat pill
  const badgeText = String(g.stat_callout || cr.platform.toUpperCase()).toUpperCase();
  ctx.fillStyle = `${accent}33`;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(72, 72, Math.min(480, badgeText.length * 16 + 56), 48, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 22px Inter, system-ui, sans-serif";
  ctx.fillText(badgeText, 98, 104);

  // Headline
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 58px Inter, system-ui, sans-serif";
  const nextY = wrapCanvasText(ctx, g.headline || cr.title, 72, 210, W - 144, 72, 3);

  // Subheadline
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "500 30px Inter, system-ui, sans-serif";
  const ptsStart = wrapCanvasText(ctx, g.subheadline || cr.hook_line_2, 72, nextY + 18, W - 144, 42, 2) + 46;

  // Structured takeaway blocks
  const pts = (g.key_points || []).slice(0, 4);
  pts.forEach((pt, idx) => {
    const boxY = ptsStart + idx * 175;
    if (boxY + 150 > H - 140) return;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(72, boxY, W - 144, 148, 20);
    ctx.fill();
    ctx.stroke();

    // Number circle
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(128, boxY + 74, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 26px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(idx + 1), 128, boxY + 83);
    ctx.textAlign = "left";

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "600 28px Inter, system-ui, sans-serif";
    wrapCanvasText(ctx, pt, 180, boxY + 58, W - 280, 38, 2);
  });

  // Footer
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.moveTo(72, H - 110);
  ctx.lineTo(W - 72, H - 110);
  ctx.stroke();

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 24px Inter, system-ui, sans-serif";
  ctx.fillText(g.footer || `${g.brand_name || "Brand"} · Playbook`, 72, H - 56);

  ctx.fillStyle = accent;
  ctx.textAlign = "right";
  ctx.fillText(cr.platform.toUpperCase(), W - 72, H - 56);
  ctx.textAlign = "left";

  const link = document.createElement("a");
  link.download = `${cr.platform}-creative-${cr.id}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

type CarouselTheme = "dark_editorial" | "indigo_obsidian" | "warm_editorial" | "emerald_terminal";

const THEME_PALETTES: Record<CarouselTheme, { bg: string; cardBg: string; border: string; title: string; body: string; accentDefault: string }> = {
  dark_editorial: {
    bg: "#070709",
    cardBg: "rgba(255,255,255,0.05)",
    border: "rgba(255,255,255,0.14)",
    title: "#fafafa",
    body: "#d4d4d8",
    accentDefault: "#6366f1",
  },
  indigo_obsidian: {
    bg: "#0b0d1f",
    cardBg: "rgba(99,102,241,0.12)",
    border: "rgba(129,140,248,0.35)",
    title: "#ffffff",
    body: "#cbd5e1",
    accentDefault: "#818cf8",
  },
  warm_editorial: {
    bg: "#faf6ef",
    cardBg: "#ffffff",
    border: "#e7e5e4",
    title: "#18181b",
    body: "#3f3f46",
    accentDefault: "#c2410c",
  },
  emerald_terminal: {
    bg: "#03120e",
    cardBg: "rgba(6,78,59,0.22)",
    border: "rgba(16,185,129,0.28)",
    title: "#ecfdf5",
    body: "#a7f3d0",
    accentDefault: "#10b981",
  },
};

function downloadHtmlFile(filename: string, htmlContent: string) {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadCarouselSlidePng(cr: SocialCreative, slideIdx: number, theme: CarouselTheme) {
  const slides = cr.production_kit?.carousel_slides || [];
  const slide = slides[slideIdx];
  if (!slide) return;
  const g = cr.graphic_brief || {};
  const pal = THEME_PALETTES[theme] || THEME_PALETTES.dark_editorial;
  const accent = theme === "warm_editorial" ? pal.accentDefault : g.accent_hex || pal.accentDefault;

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  // Top progress indicator across carousel
  const barW = (W - 144 - (slides.length - 1) * 14) / slides.length;
  slides.forEach((_, idx) => {
    ctx.fillStyle = idx <= slideIdx ? accent : pal.border;
    ctx.beginPath();
    ctx.roundRect(72 + idx * (barW + 14), 56, barW, 8, 4);
    ctx.fill();
  });

  // Kicker pill
  ctx.fillStyle = accent;
  ctx.font = "800 24px Inter, system-ui, sans-serif";
  ctx.fillText(String(slide.kicker || `SLIDE ${slide.slide_no}`).toUpperCase(), 72, 138);

  // Central editorial card
  ctx.fillStyle = pal.cardBg;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(72, 190, W - 144, H - 390, 32);
  ctx.fill();
  ctx.stroke();

  // Headline
  ctx.fillStyle = pal.title;
  ctx.font = slide.role === "cover" ? "800 66px Inter, system-ui, sans-serif" : "800 54px Inter, system-ui, sans-serif";
  const nextY = wrapCanvasText(ctx, slide.headline, 128, 320, W - 256, slide.role === "cover" ? 80 : 68, 4);

  // Accent divider
  ctx.fillStyle = accent;
  ctx.fillRect(128, nextY + 24, 96, 6);

  // Body copy
  ctx.fillStyle = pal.body;
  ctx.font = "500 34px Inter, system-ui, sans-serif";
  wrapCanvasText(ctx, slide.body, 128, nextY + 96, W - 256, 48, 5);

  // Bottom highlight chip inside card
  if (slide.highlight_chip) {
    ctx.fillStyle = `${accent}22`;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(128, H - 310, Math.min(W - 256, slide.highlight_chip.length * 16 + 70), 54, 27);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme === "warm_editorial" ? pal.title : "#ffffff";
    ctx.font = "700 22px Inter, system-ui, sans-serif";
    ctx.fillText(slide.highlight_chip, 160, H - 275);
  }

  // Footer attribution + pagination
  ctx.fillStyle = pal.body;
  ctx.font = "600 24px Inter, system-ui, sans-serif";
  ctx.fillText(`${g.brand_name || "Brand"} · ${cr.platform.toUpperCase()}`, 72, H - 72);
  ctx.fillStyle = accent;
  ctx.textAlign = "right";
  ctx.fillText(`${String(slideIdx + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`, W - 72, H - 72);
  ctx.textAlign = "left";

  const link = document.createElement("a");
  link.download = `${cr.platform}-slide-${slideIdx + 1}-${cr.id}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function SocialAiPage() {
  const [tab, setTab] = useState<SocialTab>(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("ig_oauth")) {
      return "goals";
    }
    return "approval";
  });
  const [state, setState] = useState<SocialAiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playbook, setPlaybook] = useState<string | null>(null);

  // Add Profile state
  const [profRole, setProfRole] = useState<"self" | "leader">("self");
  const [profName, setProfName] = useState("");
  const [profPlatform, setProfPlatform] = useState<SocialProfile["platform"]>("instagram");
  const [profHandle, setProfHandle] = useState("");
  const [discoverPlat, setDiscoverPlat] = useState<"instagram" | "linkedin" | "youtube" | "x">("linkedin");

  // Channel & Creative Studio Form state
  const [activeChannel, setActiveChannel] = useState<"all" | "linkedin" | "instagram" | "youtube" | "x">("linkedin");
  const [genPlatform, setGenPlatform] = useState<SocialCreative["platform"]>("linkedin");
  const [genFormat, setGenFormat] = useState<"carousel" | "post" | "reel_script" | "thread" | "infographic">("carousel");
  const [dnaStructure, setDnaStructure] = useState<"auto" | "structure_a" | "structure_b" | "structure_c">("auto");
  const [genTopic, setGenTopic] = useState("");
  const [genCount, setGenCount] = useState(2);
  const [sidebarScanning, setSidebarScanning] = useState(false);

  // Approval Queue Filters, Edits & Carousel Studio State
  const [queueFilter, setQueueFilter] = useState<"pending_approval" | "scheduled" | "published" | "all">("pending_approval");
  const [editMap, setEditMap] = useState<Record<string, { h1: string; h2: string; caption: string }>>({});
  const [slideIndexMap, setSlideIndexMap] = useState<Record<string, number>>({});
  const [themeMap, setThemeMap] = useState<Record<string, CarouselTheme>>({});
  const [studioTabMap, setStudioTabMap] = useState<Record<string, "carousel" | "video">>({});
  const [htmlOverrideMap, setHtmlOverrideMap] = useState<Record<string, { carousel_html?: string; video_html?: string }>>({});
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [newBrandNiche, setNewBrandNiche] = useState("");
  const [newBrandStage, setNewBrandStage] = useState("Early-Stage Startup");
  const [newBrandOverview, setNewBrandOverview] = useState("");

  // Goals Form draft
  const [goalsDraft, setGoalsDraft] = useState<Partial<SocialGoals> & { linkedin_access_token?: string; instagram_access_token?: string }>({});

  const loadState = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await api.getSocialAiState();
      setState(s);
      setGoalsDraft(s.goals);
    } catch (e: any) {
      setError(e?.message || "Failed to load Social AI workspace.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const s = await api.getSocialAiState();
        setState(s);
        setGoalsDraft(s.goals);
        setLoading(false);
        if (!s.trends || s.trends.length === 0) {
          setSidebarScanning(true);
          api.scanSocialTrends(s.goals.niche, "all").then(() => api.getSocialAiState().then((fresh) => setState(fresh))).catch(() => {}).finally(() => setSidebarScanning(false));
        }
      } catch (e: any) {
        setError(e?.message || "Failed to load Social AI workspace.");
        setLoading(false);
      }
    })();
  }, []);

  // Active client-side scheduler ticker while page is open (also keeps Vercel Cloud mode checking due scheduled posts)
  useEffect(() => {
    const id = setInterval(() => {
      if (state?.goals?.autopilot_enabled) {
        api.runAutopilotTick(false).then((res) => {
          if (res.due_published_count > 0 || res.generated_creatives > 0) loadState();
        }).catch(() => {});
      }
    }, 60000);
    return () => clearInterval(id);
  }, [state?.goals?.autopilot_enabled]);

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg("Saving Monthly Goals & Brand Voice...");
    setError(null);
    try {
      const res = await api.updateSocialGoals(goalsDraft);
      setState((prev) => (prev ? { ...prev, goals: res.goals } : prev));
      setGoalsDraft(res.goals);
    } catch (e: any) {
      setError(e?.message || "Failed to save goals.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAddProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profHandle.trim()) return;
    setBusyMsg("Adding social account...");
    setError(null);
    try {
      await api.addSocialProfile({
        role: profRole,
        name: profName.trim() || profHandle.trim(),
        platform: profPlatform,
        handle: profHandle.trim(),
        niche: state?.goals.niche,
      });
      setProfName("");
      setProfHandle("");
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to add account.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDiscoverLeaders = async () => {
    setBusyMsg(`Discovering top ${discoverPlat} market leaders in ${state?.goals.niche || "your niche"}...`);
    setError(null);
    try {
      await api.discoverMarketLeaders(state?.goals.niche || "AI & Digital Growth", discoverPlat);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to discover market leaders.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAnalyzeAccounts = async () => {
    setBusyMsg("Analyzing your accounts & top market leaders live (extracting hooks, formats & content gaps)...");
    setError(null);
    try {
      const res = await api.analyzeSocialAccounts();
      setPlaybook(res.gap_playbook);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Account analysis failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleScanTrends = async (plat: "all" | "linkedin" | "instagram" | "youtube" | "x" = "all") => {
    setSidebarScanning(true);
    setBusyMsg(
      plat === "all"
        ? "Scanning live trendy insights & industry news across LinkedIn, Instagram, YouTube & X..."
        : `Fetching live ${plat.toUpperCase()} trends & industry news for ${state?.goals.niche || "your niche"}...`
    );
    setError(null);
    try {
      await api.scanSocialTrends(state?.goals.niche, plat);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to scan viral trends.");
    } finally {
      setBusyMsg(null);
      setSidebarScanning(false);
    }
  };

  const handleSelectChannel = (ch: "all" | "linkedin" | "instagram" | "youtube" | "x") => {
    setActiveChannel(ch);
    if (ch !== "all") {
      setGenPlatform(ch);
      if (ch === "youtube") setGenFormat("reel_script");
      else if (ch === "instagram") setGenFormat("carousel");
      else if (ch === "x") setGenFormat("thread");
      else setGenFormat("post");
      const hasChannelTrends = (state?.trends || []).some((t) => t.platform === ch);
      if (!hasChannelTrends && !sidebarScanning) {
        api.scanSocialTrends(state?.goals.niche, ch).then(() => loadState()).catch(() => {});
      }
    }
  };

  const handleGenerateCreatives = async (customTopic?: string, platformOverride?: SocialCreative["platform"]) => {
    const plat = platformOverride || genPlatform;
    setBusyMsg(`Drafting ${plat.toUpperCase()} creative following your Content DNA Report...`);
    setError(null);
    try {
      await api.generateSocialCreatives({
        platform: plat,
        format_type: genFormat,
        topic_override: customTopic !== undefined ? customTopic : genTopic,
        dna_structure: dnaStructure,
        count: customTopic ? 1 : genCount,
      });
      setGenTopic("");
      setTab("approval");
      setQueueFilter("pending_approval");
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Creative generation failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCreativeAction = async (
    cr: SocialCreative,
    action: "approve_schedule" | "post_now" | "reject" | "build_kit"
  ) => {
    const edited = editMap[cr.id];
    setBusyMsg(
      action === "post_now"
        ? "Building final production kit & dispatching post..."
        : action === "reject"
          ? "Archiving..."
          : action === "build_kit"
            ? "Building trendy Carousel Deck & realistic Video Script..."
            : "Approving, building trendy Carousel & Video Studio, and scheduling peak slot..."
    );
    setError(null);
    try {
      await api.actionSocialCreative(cr, {
        action,
        edited_caption: edited?.caption,
        edited_hook_1: edited?.h1,
        edited_hook_2: edited?.h2,
      });
      if (action === "approve_schedule") {
        setQueueFilter("scheduled");
      }
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Action failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRunAutopilot = async () => {
    setBusyMsg("Running 24/7 Autopilot cycle: checking due scheduled posts, scanning viral trends & generating creatives...");
    setError(null);
    try {
      await api.runAutopilotTick(true);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Autopilot cycle failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const copyText = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  if (loading && !state) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 p-12 text-xs text-zinc-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading Social AI Studio...
      </div>
    );
  }

  const goals = state?.goals;
  const profiles = state?.profiles || [];
  const myAccounts = profiles.filter((p) => p.role === "self");
  const leaderAccounts = profiles.filter((p) => p.role === "leader");
  const trends = state?.trends || [];
  const creatives = state?.creatives || [];

  const pendingCount = creatives.filter((c) => c.status === "pending_approval").length;
  const scheduledCount = creatives.filter((c) => c.status === "scheduled").length;
  const publishedCount = creatives.filter((c) => c.status === "published").length;

  const channelFilteredCreatives = creatives.filter((c) => activeChannel === "all" || c.platform === activeChannel);
  const visibleCreatives = channelFilteredCreatives.filter((c) =>
    queueFilter === "all" ? c.status !== "rejected" : c.status === queueFilter
  );
  const sidebarTrends = trends.filter((t) => activeChannel === "all" || t.platform === activeChannel);

  const followerPct = goals?.monthly_followers_goal ? Math.min(100, Math.round((goals.current_followers / goals.monthly_followers_goal) * 100)) : 0;
  const reachPct = goals?.monthly_reach_goal ? Math.min(100, Math.round((goals.current_reach / goals.monthly_reach_goal) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Header & Monthly Goal Summary */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-400">
              <Bot className="h-3 w-3" />
              Powered by 17 Social Media & Graphic Design Skills (charlie947) · 24/7 Trend & Approval Engine
            </div>
            <h1 className="mt-2 text-xl font-semibold text-zinc-900 dark:text-zinc-50">
              Social AI · Viral Creative Studio & Peak-Reach Auto-Scheduler
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Analyzes your accounts + top market leaders, tracks 24/7 viral trends, crafts Top Indian Founder Voice creatives + 1080×1350 graphics, and schedules approved posts at peak reach hours.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(state?.brands || []).length > 0 && (
              <select
                value={goals?.active_brand_id || state?.brands?.[0]?.id || "brand_default"}
                onChange={async (e) => {
                  setBusyMsg("Switching active brand...");
                  try {
                    await api.activateSocialBrand(e.target.value);
                    await loadState();
                  } finally {
                    setBusyMsg(null);
                  }
                }}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-medium outline-none"
                title="Active Brand Profile"
              >
                {(state?.brands || []).map((b) => (
                  <option key={b.id} value={b.id}>
                    Brand: {b.brand_name} ({b.niche})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-medium text-indigo-400 hover:bg-indigo-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Brand
            </button>
            <button
              type="button"
              onClick={handleRunAutopilot}
              disabled={Boolean(busyMsg)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busyMsg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Run 24/7 Autopilot Now
            </button>
          </div>
        </div>

        {/* Brand Overview Quick Modal */}
        {brandModalOpen && (
          <div className="rounded-2xl border border-indigo-500/40 bg-zinc-950/90 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-indigo-300">
                Add New Brand &amp; Analyze Overview (Max 200 Words — 15-Year Social Media Director)
              </span>
              <button type="button" onClick={() => setBrandModalOpen(false)} className="text-zinc-400 hover:text-white">
                Close
              </button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                placeholder="Brand Name (e.g. FlowPilot AI)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
              />
              <input
                value={newBrandNiche}
                onChange={(e) => setNewBrandNiche(e.target.value)}
                placeholder="Exact Niche (e.g. D2C Skincare / SaaS)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
              />
              <select
                value={newBrandStage}
                onChange={(e) => setNewBrandStage(e.target.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
              >
                <option value="Early-Stage Startup">Early-Stage Startup</option>
                <option value="Bootstrapped SaaS / Agency">Bootstrapped SaaS / Agency</option>
                <option value="D2C Brand">D2C Consumer Brand</option>
                <option value="Growth-Stage Startup">Growth-Stage Startup</option>
              </select>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                <span>Brand Overview (Max 200 Words)</span>
                <span>{(newBrandOverview.trim() ? newBrandOverview.trim().split(/\s+/).length : 0)} / 200 words</span>
              </div>
              <textarea
                rows={3}
                value={newBrandOverview}
                onChange={(e) => {
                  const w = e.target.value.trim().split(/\s+/).filter(Boolean);
                  setNewBrandOverview(w.length > 200 ? w.slice(0, 200).join(" ") : e.target.value);
                }}
                placeholder="Explain what this brand does, target buyers, real differentiation, and contrarian truths..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!newBrandName.trim() || Boolean(busyMsg)}
                onClick={async () => {
                  setBusyMsg("Saving brand & running 15-Year Strategist deep analysis...");
                  try {
                    const created = await api.upsertSocialBrand({
                      brand_name: newBrandName.trim(),
                      niche: newBrandNiche.trim() || "Growth",
                      brand_stage: newBrandStage,
                      brand_overview: newBrandOverview.trim(),
                      activate: true,
                    });
                    await api.analyzeSocialBrand({
                      brand_id: created.brand.id,
                      brand_overview: newBrandOverview.trim(),
                    });
                    setNewBrandName("");
                    setNewBrandNiche("");
                    setNewBrandOverview("");
                    setBrandModalOpen(false);
                    await loadState();
                  } catch (err: any) {
                    setError(err?.message || "Failed to add brand.");
                  } finally {
                    setBusyMsg(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Save &amp; Deep-Analyze Brand
              </button>
            </div>
          </div>
        )}

        {/* Monthly Goal Telemetry Cards */}
        <div className="grid gap-3 md:grid-cols-4 text-xs">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Monthly Followers Goal</span>
              <Users className="h-3.5 w-3.5 text-indigo-400" />
            </div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {(goals?.current_followers || 0).toLocaleString()} / {(goals?.monthly_followers_goal || 0).toLocaleString()}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full bg-indigo-500" style={{ width: `${followerPct}%` }} />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Monthly Reach Goal</span>
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {(goals?.current_reach || 0).toLocaleString()} / {(goals?.monthly_reach_goal || 0).toLocaleString()}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full bg-emerald-500" style={{ width: `${reachPct}%` }} />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Approval Queue</span>
              <Clock className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {pendingCount} Pending · {scheduledCount} Scheduled
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">{publishedCount} published live</div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5">
            <div className="flex items-center justify-between text-zinc-400">
              <span>24/7 Autopilot</span>
              <Sparkles className="h-3.5 w-3.5 text-rose-400" />
            </div>
            <div className="mt-1 flex items-center gap-2 text-base font-bold text-zinc-100">
              <span className={goals?.autopilot_enabled ? "text-emerald-400" : "text-zinc-500"}>
                {goals?.autopilot_enabled ? "ACTIVE" : "PAUSED"}
              </span>
              <span className="text-[11px] font-normal text-zinc-500">({goals?.timezone || "Asia/Kolkata"})</span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Every {goals?.trend_interval_hours || 6}h trend check · {goals?.posts_per_week || 7}/wk target
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-4">
          {(
            [
              { id: "approval", label: `Approval Queue & Graphic Studio (${pendingCount})` },
              { id: "accounts", label: `My Accounts & Market Leaders (${profiles.length})` },
              { id: "trends", label: `24/7 Viral Trend Radar (${trends.length})` },
              { id: "goals", label: "Monthly Goals, Voice & Auto-Publisher" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                tab === t.id
                  ? "bg-indigo-600 text-white"
                  : "border border-zinc-200 dark:border-zinc-800 text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {busyMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-300">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{busyMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* TAB 1: APPROVAL QUEUE, CHANNELS & RIGHT SIDEBAR LIVE INDUSTRY TRENDS */}
      {tab === "approval" && (
        <div className="space-y-5">
          {/* Per-Channel Selector Pills (Instagram, YouTube, LinkedIn, X) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 font-semibold text-zinc-400">Channel:</span>
              {(
                [
                  { id: "linkedin", label: "LinkedIn" },
                  { id: "instagram", label: "Instagram" },
                  { id: "youtube", label: "YouTube" },
                  { id: "x", label: "X / Twitter" },
                  { id: "all", label: "All Channels" },
                ] as const
              ).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`rounded-lg px-3 py-1.5 font-medium transition ${
                    activeChannel === ch.id
                      ? "bg-indigo-600 text-white"
                      : "border border-zinc-700/80 text-zinc-300 hover:border-indigo-500/60"
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                Content DNA Active (Vision · Unpopular Opinion · Reflection)
              </span>
              <button
                type="button"
                onClick={() => setTab("goals")}
                className="rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-800"
              >
                Edit DNA / Offer
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-12 items-start">
            {/* LEFT / MAIN STUDIO COLUMN */}
            <div className="lg:col-span-8 space-y-5">
              {/* Active Brand Context Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-4 py-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-zinc-100">
                    Active Brand: <span className="text-indigo-300">{goals?.brand_name}</span> ({goals?.brand_stage || "Early-Stage Startup"}) · Niche: <span className="text-emerald-300">{goals?.niche}</span>
                  </div>
                  <div className="text-zinc-400">
                    {goals?.what_we_do
                      ? `Offer: ${goals.what_we_do}`
                      : "Tip: Set what your startup actually builds & sells in Tab 4 so Content DNA ideas fit your exact business."}
                  </div>
                </div>
              </div>

              {/* Generate Creative Controls */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Palette className="h-4 w-4 text-indigo-400" />
                  Create {activeChannel === "all" ? "Multi-Channel" : activeChannel.toUpperCase()} Content Using Your Content DNA Report
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6 text-xs">
                  <select
                    value={genPlatform}
                    onChange={(e) => setGenPlatform(e.target.value as any)}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 outline-none"
                  >
                    <option value="linkedin">LinkedIn</option>
                    <option value="instagram">Instagram</option>
                    <option value="youtube">YouTube</option>
                    <option value="x">X / Twitter</option>
                  </select>
                  <select
                    value={genFormat}
                    onChange={(e) => setGenFormat(e.target.value as any)}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 outline-none"
                  >
                    <option value="carousel">1080×1350 Carousel + Caption</option>
                    <option value="post">Thought Leadership Text Post</option>
                    <option value="reel_script">Reel / Short Video Script</option>
                    <option value="infographic">Infographic Card</option>
                    <option value="thread">Thread</option>
                  </select>
                  <select
                    value={dnaStructure}
                    onChange={(e) => setDnaStructure(e.target.value as any)}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 outline-none"
                    title="Content DNA Narrative Architecture"
                  >
                    <option value="auto">Content DNA: Auto (A/B/C)</option>
                    <option value="structure_b">Structure B: Unpopular Opinion</option>
                    <option value="structure_c">Structure C: Industry Reflection</option>
                    <option value="structure_a">Structure A: Personal Vision</option>
                  </select>
                  <input
                    value={genTopic}
                    onChange={(e) => setGenTopic(e.target.value)}
                    placeholder="Topic or click news →"
                    className="lg:col-span-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none focus:border-indigo-500"
                  />
                  <div className="flex gap-1.5">
                    <select
                      value={genCount}
                      onChange={(e) => setGenCount(Number(e.target.value))}
                      className="w-14 rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 py-2 outline-none"
                    >
                      <option value={1}>1x</option>
                      <option value={2}>2x</option>
                      <option value={3}>3x</option>
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => handleGenerateCreatives()}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Create
                    </button>
                  </div>
                </div>
              </div>

              {/* Queue Filter Pills */}
              <div className="flex flex-wrap gap-2 text-xs">
                {(
                  [
                    { id: "pending_approval", label: `Pending Approval (${channelFilteredCreatives.filter((c) => c.status === "pending_approval").length})` },
                    { id: "scheduled", label: `Approved & Scheduled (${channelFilteredCreatives.filter((c) => c.status === "scheduled").length})` },
                    { id: "published", label: `Published (${channelFilteredCreatives.filter((c) => c.status === "published").length})` },
                    { id: "all", label: `All Active (${channelFilteredCreatives.filter((c) => c.status !== "rejected").length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setQueueFilter(f.id)}
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      queueFilter === f.id
                        ? "bg-zinc-100 text-zinc-900"
                        : "border border-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

          {/* Creative Cards */}
          <div className="space-y-4">
            {visibleCreatives.map((cr) => {
              const ed = editMap[cr.id] || { h1: cr.hook_line_1, h2: cr.hook_line_2, caption: cr.caption };
              const g = cr.graphic_brief || {};
              return (
                <div key={cr.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
                  {/* Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-400">
                        {cr.platform}
                      </span>
                      <span className="rounded-md border border-zinc-700 px-2 py-0.5 text-[11px] uppercase text-zinc-300">
                        {cr.format}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                        <Flame className="h-3 w-3" /> Viral Score: {cr.viral_score}% ({cr.score_breakdown?.total_50 || 45}/50)
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          cr.status === "published"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : cr.status === "scheduled"
                              ? "bg-indigo-500/20 text-indigo-300"
                              : cr.status === "needs_publisher" || cr.status === "publish_failed"
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {cr.status.replace(/_/g, " ")}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Best Reach Slot: {cr.best_post_time_label || cr.scheduled_for}</span>
                    </div>
                  </div>

                  {/* Two-Column Copy Studio + Live 1080x1350 Graphic Preview */}
                  <div className="grid gap-5 lg:grid-cols-3">
                    {/* Left: Hook, Caption, Pinned Comment */}
                    <div className="lg:col-span-2 space-y-3 text-xs">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                            Scroll-Stopping Hook Line 1
                          </label>
                          <input
                            value={ed.h1}
                            onChange={(e) => setEditMap((m) => ({ ...m, [cr.id]: { ...ed, h1: e.target.value } }))}
                            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-semibold text-zinc-100 outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                            Contrast / Reframe Hook Line 2
                          </label>
                          <input
                            value={ed.h2}
                            onChange={(e) => setEditMap((m) => ({ ...m, [cr.id]: { ...ed, h2: e.target.value } }))}
                            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-semibold text-amber-300 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase text-zinc-400">
                          <span>Storytelling Copy ({cr.story_angle})</span>
                          <button
                            type="button"
                            onClick={() => copyText(`cap-${cr.id}`, ed.caption)}
                            className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                          >
                            {copiedId === `cap-${cr.id}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            Copy Post
                          </button>
                        </div>
                        <textarea
                          rows={8}
                          value={ed.caption}
                          onChange={(e) => setEditMap((m) => ({ ...m, [cr.id]: { ...ed, caption: e.target.value } }))}
                          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 leading-relaxed text-zinc-200 outline-none focus:border-indigo-500"
                        />
                      </div>

                      {cr.pinned_comment && (
                        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-400">
                          <span className="font-semibold text-indigo-400">Pinned Comment Hook:</span> {cr.pinned_comment}
                        </div>
                      )}

                      {cr.publish_result && (
                        <div
                          className={`rounded-lg border p-2.5 text-[11px] ${
                            cr.status === "published"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                          }`}
                        >
                          {cr.publish_result}
                        </div>
                      )}
                    </div>

                    {/* Right: Branded 1080x1350 Graphic Preview + Download PNG + Gemini Prompt */}
                    <div className="space-y-3">
                      <div
                        className="rounded-xl border border-zinc-700 p-4 shadow-lg"
                        style={{
                          backgroundColor: g.primary_hex || "#0f172a",
                          borderTop: `6px solid ${g.accent_hex || "#6366f1"}`,
                        }}
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                          {g.stat_callout || cr.platform}
                        </div>
                        <div className="mt-2 text-sm font-extrabold leading-snug text-white">
                          {g.headline || cr.title}
                        </div>
                        <div className="mt-1 text-[11px] text-zinc-300">{g.subheadline || cr.hook_line_2}</div>
                        <div className="mt-3 space-y-1.5">
                          {(g.key_points || []).slice(0, 4).map((pt, i) => (
                            <div
                              key={i}
                              className="flex items-start gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-100"
                            >
                              <span
                                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                                style={{ backgroundColor: g.accent_hex || "#6366f1" }}
                              >
                                {i + 1}
                              </span>
                              <span>{pt}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 border-t border-white/10 pt-2 text-[10px] text-zinc-400">
                          {g.footer || `${goals?.brand_name || "Brand"} · 1080×1350`}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => downloadGraphicPng(cr)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-100 px-3 py-1.5 font-semibold text-zinc-900 hover:bg-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download 1080×1350 PNG
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`gp-${cr.id}`, cr.gemini_image_prompt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          {copiedId === `gp-${cr.id}` ? "Copied Prompt!" : "Copy Gemini Prompt"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span>Post Scorer: Hook {cr.score_breakdown?.hook_strength}/10</span>
                      <span>· Voice {cr.score_breakdown?.founder_voice}/10</span>
                      <span>· Value {cr.score_breakdown?.value_density}/10</span>
                      {cr.trend_source_url && (
                        <a
                          href={cr.trend_source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                        >
                          Trend Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!cr.production_kit?.carousel_slides?.length && cr.status !== "rejected" && (
                        <button
                          type="button"
                          onClick={() => handleCreativeAction(cr, "build_kit")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 font-medium text-indigo-300 hover:bg-indigo-500/20"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Preview Carousel & Video Script
                        </button>
                      )}
                      {cr.status !== "published" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCreativeAction(cr, "approve_schedule")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 font-medium text-white hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve & Build Carousel/Video Kit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCreativeAction(cr, "post_now")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Post Now
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCreativeAction(cr, "reject")}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-zinc-400 hover:text-rose-400"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteSocialCreative(cr.id);
                          loadState();
                        }}
                        className="rounded-lg border border-zinc-800 p-1.5 text-zinc-500 hover:text-rose-400"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Approved / Built 15-Year Motion & Graphic Designer HTML5 Studio */}
                  {cr.production_kit?.carousel_slides && cr.production_kit.carousel_slides.length > 0 && (() => {
                    const slides = cr.production_kit.carousel_slides || [];
                    const curSlideIdx = Math.min(slides.length - 1, slideIndexMap[cr.id] || 0);
                    const slide = slides[curSlideIdx];
                    const rawTheme = (themeMap[cr.id] || cr.production_kit.design_theme || "dark_editorial") as string;
                    const curTheme: CarouselTheme = (rawTheme === "glass_indigo" ? "indigo_obsidian" : rawTheme) as CarouselTheme;
                    const studioMode = studioTabMap[cr.id] || (cr.format === "reel_script" ? "video" : "carousel");
                    const vscript = cr.production_kit.video_script;
                    const renderedCarouselHtml = htmlOverrideMap[cr.id]?.carousel_html || cr.production_kit.carousel_html || "";
                    const renderedVideoHtml = htmlOverrideMap[cr.id]?.video_html || cr.production_kit.video_html || "";

                    const handleSwitchHtmlTheme = async (nextTheme: CarouselTheme) => {
                      setThemeMap((m) => ({ ...m, [cr.id]: nextTheme }));
                      try {
                        const rendered = await api.renderCreativeHtml(cr, nextTheme);
                        setHtmlOverrideMap((prev) => ({ ...prev, [cr.id]: rendered }));
                      } catch {}
                    };

                    return (
                      <div className="mt-2 rounded-2xl border border-emerald-500/30 bg-zinc-950/85 p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                            <Sparkles className="h-4 w-4" />
                            15-Yr Motion &amp; Graphic Designer HTML5 Studio
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => setStudioTabMap((m) => ({ ...m, [cr.id]: "carousel" }))}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-medium ${
                                studioMode === "carousel" ? "bg-indigo-600 text-white" : "border border-zinc-700 text-zinc-400"
                              }`}
                            >
                              <Layers className="h-3.5 w-3.5" /> HTML5 Carousel ({slides.length} Slides)
                            </button>
                            <button
                              type="button"
                              onClick={() => setStudioTabMap((m) => ({ ...m, [cr.id]: "video" }))}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-medium ${
                                studioMode === "video" ? "bg-indigo-600 text-white" : "border border-zinc-700 text-zinc-400"
                              }`}
                            >
                              <Film className="h-3.5 w-3.5" /> Motion Graphic Reel ({vscript?.duration_seconds || 45}s)
                            </button>
                          </div>
                        </div>

                        {/* Art-Direction Theme Selector */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-zinc-400 mr-1">Design Direction:</span>
                            {(
                              [
                                { id: "dark_editorial", label: "Noir Swiss" },
                                { id: "indigo_obsidian", label: "Linear Indigo" },
                                { id: "warm_editorial", label: "Kinfolk Sand" },
                                { id: "emerald_terminal", label: "Fintech Terminal" },
                              ] as const
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleSwitchHtmlTheme(t.id)}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                                  curTheme === t.id
                                    ? "bg-emerald-600 text-white"
                                    : "border border-zinc-700 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {renderedCarouselHtml && (
                              <button
                                type="button"
                                onClick={() => downloadHtmlFile(`${cr.platform}-carousel-${cr.id}.html`, renderedCarouselHtml)}
                                className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-white"
                              >
                                <Download className="h-3 w-3" /> Download HTML5 Carousel Deck
                              </button>
                            )}
                            {renderedVideoHtml && (
                              <button
                                type="button"
                                onClick={() => downloadHtmlFile(`${cr.platform}-motion-reel-${cr.id}.html`, renderedVideoHtml)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                              >
                                <Download className="h-3 w-3" /> Download HTML5 Motion Reel
                              </button>
                            )}
                          </div>
                        </div>

                        {studioMode === "carousel" && slide && (
                          <div className="grid gap-5 lg:grid-cols-12 items-start">
                            {/* Backend-Rendered Interactive HTML5/CSS3 Carousel Deck */}
                            <div className="lg:col-span-6">
                              {renderedCarouselHtml ? (
                                <iframe
                                  title={`Carousel Studio ${cr.id}`}
                                  sandbox="allow-scripts allow-modals"
                                  srcDoc={renderedCarouselHtml}
                                  className="h-[580px] w-full rounded-2xl border border-zinc-800 bg-zinc-950"
                                />
                              ) : (
                                <div className="rounded-xl border border-zinc-800 p-6 text-center text-xs text-zinc-500">
                                  Click Approve / Rebuild Kit to render backend HTML5 deck.
                                </div>
                              )}
                            </div>

                            {/* Slide Copy & PNG Backup Controls */}
                            <div className="lg:col-span-6 space-y-3 text-xs">
                              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono text-[10px] font-bold uppercase text-indigo-400">
                                    Slide {curSlideIdx + 1} / {slides.length} · {slide.kicker}
                                  </span>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSlideIndexMap((m) => ({ ...m, [cr.id]: Math.max(0, curSlideIdx - 1) }))}
                                      className="rounded border border-zinc-700 p-1 hover:bg-zinc-800"
                                    >
                                      <ChevronLeft className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSlideIndexMap((m) => ({ ...m, [cr.id]: Math.min(slides.length - 1, curSlideIdx + 1) }))}
                                      className="rounded border border-zinc-700 p-1 hover:bg-zinc-800"
                                    >
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="text-sm font-bold text-zinc-100">{slide.headline}</div>
                                <p className="text-zinc-400 leading-relaxed">{slide.body}</p>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => downloadCarouselSlidePng(cr, curSlideIdx, curTheme)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 font-medium text-zinc-200 hover:bg-zinc-800"
                                >
                                  <Download className="h-3.5 w-3.5" /> Slide {curSlideIdx + 1} PNG
                                </button>
                                <button
                                  type="button"
                                  onClick={() => slides.forEach((_, idx) => setTimeout(() => downloadCarouselSlidePng(cr, idx, curTheme), idx * 250))}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 font-medium text-zinc-200 hover:bg-zinc-800"
                                >
                                  <Download className="h-3.5 w-3.5" /> Export All {slides.length} PNGs
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {studioMode === "video" && vscript && (
                          <div className="grid gap-5 lg:grid-cols-12 items-start text-xs">
                            {/* Live 9:16 HTML5/CSS3 Keyframe Motion Graphic Player */}
                            <div className="lg:col-span-5">
                              {renderedVideoHtml ? (
                                <iframe
                                  title={`Motion Graphic Reel ${cr.id}`}
                                  sandbox="allow-scripts"
                                  srcDoc={renderedVideoHtml}
                                  className="h-[620px] w-full rounded-2xl border border-zinc-800 bg-zinc-950"
                                />
                              ) : (
                                <div className="rounded-xl border border-zinc-800 p-6 text-center text-zinc-500">
                                  Click Approve / Rebuild Kit to render motion graphic HTML.
                                </div>
                              )}
                            </div>

                            {/* Scene-by-Scene Spoken + Motion Breakdown */}
                            <div className="lg:col-span-7 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
                                <div>
                                  <span className="font-semibold text-zinc-100">Cover Hook:</span> {vscript.cover_title} ·{" "}
                                  <span className="text-zinc-400">{vscript.music_vibe}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(
                                      `vid-${cr.id}`,
                                      (vscript.scenes || [])
                                        .map((sc) => `[${sc.timecode} | ${sc.beat}]\nSPOKEN: ${sc.spoken_line}\nTEXT OVERLAY: ${sc.on_screen_text}\nSHOT: ${sc.camera_shot}\nB-ROLL: ${sc.broll_cue}`)
                                        .join("\n\n")
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-indigo-300"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  {copiedId === `vid-${cr.id}` ? "Copied!" : "Copy Script"}
                                </button>
                              </div>
                              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                                {(vscript.scenes || []).map((sc, i) => (
                                  <div key={i} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-bold text-indigo-400">{sc.timecode} · {sc.beat}</span>
                                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                        On Screen: "{sc.on_screen_text}"
                                      </span>
                                    </div>
                                    <div className="text-zinc-100 font-medium">“{sc.spoken_line}”</div>
                                    <div className="grid gap-1 sm:grid-cols-2 text-[11px] text-zinc-400">
                                      <div><strong className="text-zinc-300">Motion / Camera:</strong> {sc.camera_shot}</div>
                                      <div><strong className="text-zinc-300">B-Roll / HUD:</strong> {sc.broll_cue}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}

            {visibleCreatives.length === 0 && (
              <div className="rounded-2xl border border-zinc-800 p-10 text-center text-xs text-zinc-500">
                No {activeChannel === "all" ? "" : activeChannel.toUpperCase()} creatives in this view yet. Click <strong>Create</strong> above or pick any live trend/news item from the Right Sidebar →
              </div>
            )}
          </div>
            </div>

            {/* RIGHT SIDEBAR: LIVE CHANNEL TRENDS & INDUSTRY NEWS */}
            <aside className="lg:col-span-4 lg:sticky lg:top-4 space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                    <Flame className="h-4 w-4 text-rose-400" />
                    Live {activeChannel === "all" ? "Industry" : activeChannel.toUpperCase()} Trends & News
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500">
                    Real-time industry signals for <span className="text-zinc-300">{goals?.niche}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sidebarScanning}
                  onClick={() => handleScanTrends(activeChannel)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {sidebarScanning ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Refresh
                </button>
              </div>

              <div className="max-h-[680px] space-y-3 overflow-y-auto pr-1">
                {sidebarTrends.map((t) => (
                  <div key={t.id} className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-400">
                        {t.platform}
                      </span>
                      <span className="text-[10px] font-semibold text-rose-400">Relevance {t.virality_score}%</span>
                    </div>
                    <div className="font-semibold leading-snug text-zinc-100">{t.topic}</div>
                    <p className="text-[11px] leading-relaxed text-zinc-400">{t.hook_pattern}</p>
                    {t.brand_angle && (
                      <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2 text-[11px] text-emerald-200 leading-snug">
                        <span className="font-semibold text-emerald-400">Angle for {goals?.brand_name}:</span> {t.brand_angle}
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2">
                      <a
                        href={t.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                      >
                        Read Source <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => handleGenerateCreatives(t.topic, (t.platform as any) || genPlatform)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600/20 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-600/35"
                      >
                        <Sparkles className="h-3 w-3" /> Draft with Content DNA
                      </button>
                    </div>
                  </div>
                ))}

                {sidebarTrends.length === 0 && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-5 text-center space-y-2.5">
                    <div className="text-zinc-400">
                      No live {activeChannel === "all" ? "" : `${activeChannel} `}news scanned yet for <strong>{goals?.niche}</strong>.
                    </div>
                    <button
                      type="button"
                      disabled={sidebarScanning}
                      onClick={() => handleScanTrends(activeChannel)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                    >
                      <RefreshCw className="h-3 w-3" /> Scan Live {activeChannel === "all" ? "Industry" : activeChannel.toUpperCase()} News Now
                    </button>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* TAB 2: MY ACCOUNTS & TOP MARKET LEADERS */}
      {tab === "accounts" && (
        <div className="space-y-5">
          {/* Add Account + Auto Discover Toolbar */}
          <div className="grid gap-4 lg:grid-cols-2">
            <form onSubmit={handleAddProfile} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3 text-xs">
              <div className="font-semibold text-zinc-100 flex items-center gap-2">
                <Plus className="h-4 w-4 text-indigo-400" />
                Add Your Account or a Top Market Leader to Analyze
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={profRole}
                  onChange={(e) => setProfRole(e.target.value as any)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
                >
                  <option value="self">My Brand Account</option>
                  <option value="leader">Top Market Leader</option>
                </select>
                <select
                  value={profPlatform}
                  onChange={(e) => setProfPlatform(e.target.value as any)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
                >
                  <option value="instagram">Instagram</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="youtube">YouTube</option>
                  <option value="x">X / Twitter</option>
                  <option value="web">Website / Blog</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  placeholder="Account / Founder Name"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
                />
                <input
                  value={profHandle}
                  onChange={(e) => setProfHandle(e.target.value)}
                  placeholder="@handle or full profile URL"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 font-medium text-white hover:bg-indigo-500"
              >
                Add Account
              </button>
            </form>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3 text-xs flex flex-col justify-between">
              <div className="space-y-2">
                <div className="font-semibold text-zinc-100 flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-400" />
                  Auto-Discover Top Max-Follower Leaders & Run Deep Account Audit
                </div>
                <p className="text-zinc-400">
                  Automatically find high-reach creators/founders in <strong>{goals?.niche}</strong> and benchmark your accounts against their top hooks & content formats.
                </p>
                <div className="flex gap-2">
                  <select
                    value={discoverPlat}
                    onChange={(e) => setDiscoverPlat(e.target.value as any)}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
                  >
                    <option value="linkedin">Discover LinkedIn Leaders</option>
                    <option value="instagram">Discover Instagram Leaders</option>
                    <option value="youtube">Discover YouTube Leaders</option>
                    <option value="x">Discover X Leaders</option>
                  </select>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={handleDiscoverLeaders}
                    className="flex-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 font-medium text-amber-300 hover:bg-amber-500/20"
                  >
                    Find Top Leaders
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(busyMsg) || profiles.length === 0}
                onClick={handleAnalyzeAccounts}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Analyze All My Accounts & Market Leaders ({profiles.length})
              </button>
            </div>
          </div>

          {playbook && (
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5 text-xs">
              <div className="mb-2 font-semibold text-indigo-300">Competitive Playbook (Self vs Market Leaders)</div>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-zinc-200">{playbook}</pre>
            </div>
          )}

          {/* Account Columns */}
          <div className="grid gap-5 lg:grid-cols-2">
            {[
              { title: "My Brand Social Accounts", list: myAccounts, badge: "SELF" },
              { title: "Top Market Leaders (Max Reach Benchmarks)", list: leaderAccounts, badge: "LEADER" },
            ].map((col) => (
              <div key={col.title} className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {col.title} ({col.list.length})
                </h2>
                {col.list.map((p) => (
                  <div key={p.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-100">{p.name}</span>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-indigo-400">
                            {p.platform}
                          </span>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-emerald-400">
                            {p.followers_label}
                          </span>
                        </div>
                        <a href={p.url} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-400 hover:underline">
                          @{p.handle} · {p.verification_status}
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteSocialProfile(p.id);
                          loadState();
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {p.bio_summary && <p className="text-zinc-400">{p.bio_summary}</p>}
                    {p.analysis?.takeaway && (
                      <div className="rounded-lg bg-zinc-950/70 p-2.5 text-zinc-300">{p.analysis.takeaway}</div>
                    )}
                    {p.top_hooks?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {p.top_hooks.map((h, i) => (
                          <span key={i} className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] text-indigo-300">
                            Hook: {h}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {col.list.length === 0 && (
                  <div className="rounded-xl border border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    No accounts added in this column yet.
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: 24/7 VIRAL TREND RADAR */}
      {tab === "trends" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs">
            <div>
              <div className="font-semibold text-zinc-100">Live Viral Trend Radar ({goals?.niche})</div>
              <div className="text-zinc-500">Continuously monitors breakout hooks & discussions to feed your brand's creative pipeline.</div>
            </div>
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => handleScanTrends("all")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Scan Viral Trends Now
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {trends.map((t) => (
              <div key={t.id} className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-400">
                      {t.platform}
                    </span>
                    <span className="font-semibold text-rose-400">Virality Score: {t.virality_score}%</span>
                  </div>
                  <div className="font-semibold text-zinc-100">{t.topic}</div>
                  <div className="text-zinc-400">{t.hook_pattern}</div>
                </div>
                <div className="flex items-center justify-between border-t border-zinc-800 pt-2.5">
                  <a href={t.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-400 hover:underline">
                    Source <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={() => handleGenerateCreatives(t.topic)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-500"
                  >
                    <Sparkles className="h-3 w-3" /> Turn into Brand Creative
                  </button>
                </div>
              </div>
            ))}
            {trends.length === 0 && (
              <div className="md:col-span-2 rounded-xl border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                Click <strong>Scan Viral Trends Now</strong> to pull live viral discussions & formats for {goals?.niche}.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MONTHLY GOALS, INDIAN FOUNDER VOICE & 24/7 AUTO-PUBLISHER */}
      {tab === "goals" && (
        <form onSubmit={handleSaveGoals} className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-xs">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Brand / Startup Name</label>
              <input
                value={goalsDraft.brand_name || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, brand_name: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Startup Stage / Type</label>
              <select
                value={goalsDraft.brand_stage || "Early-Stage Startup"}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, brand_stage: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              >
                <option value="Early-Stage Startup">Early-Stage Startup (0 → 1)</option>
                <option value="Seed / Pre-Seed Startup">Seed / Pre-Seed Startup</option>
                <option value="Bootstrapped Startup">Bootstrapped Startup</option>
                <option value="Growth Agency / B2B Service">Growth Agency / B2B Service</option>
                <option value="D2C / E-commerce Brand">D2C / E-commerce Brand</option>
                <option value="Growing SaaS">Growing SaaS</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Exact Niche / Category</label>
              <input
                value={goalsDraft.niche || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, niche: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <div className="mb-1 flex items-center justify-between">
                <label className="font-medium text-indigo-300">
                  Brand Overview (Max 200 Words — Dissected by our 15-Year Social Strategist for all trends &amp; creatives)
                </label>
                <span className="font-mono text-[11px] text-zinc-400">
                  {(goalsDraft.brand_overview || "").trim() ? (goalsDraft.brand_overview || "").trim().split(/\s+/).length : 0} / 200 words
                </span>
              </div>
              <textarea
                rows={4}
                value={goalsDraft.brand_overview || ""}
                onChange={(e) => {
                  const w = e.target.value.trim().split(/\s+/).filter(Boolean);
                  setGoalsDraft((g) => ({ ...g, brand_overview: w.length > 200 ? w.slice(0, 200).join(" ") : e.target.value }));
                }}
                placeholder="Describe your brand in <=200 words: who you serve, core offer, pricing edge, buyer truths, and why competitors fall short..."
                className="w-full rounded-lg border border-indigo-500/40 bg-zinc-950 p-3 text-xs leading-relaxed"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">
                  {goals?.brand_strategy?.positioning_thesis
                    ? `Active Strategy Thesis: ${goals.brand_strategy.positioning_thesis}`
                    : "Save & click Analyze Brand to extract contrarian pillars."}
                </span>
                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={async () => {
                    setBusyMsg("Saving Brand Overview & running 15-Yr Strategist deep analysis...");
                    try {
                      await api.updateSocialGoals(goalsDraft);
                      await api.analyzeSocialBrand({ brand_overview: goalsDraft.brand_overview || "" });
                      await loadState();
                    } finally {
                      setBusyMsg(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-600/35"
                >
                  <Sparkles className="h-3 w-3" /> Analyze Brand Overview (15-Yr Strategist)
                </button>
              </div>
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block font-medium text-zinc-400">
                What Your Startup Actually Builds / Sells (Crucial so ideas fit YOUR real brand!)
              </label>
              <input
                value={goalsDraft.what_we_do || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, what_we_do: e.target.value }))}
                placeholder="e.g. We build AI WhatsApp CRM automation & high-converting Shopify sites for Indian D2C brands"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block font-medium text-zinc-400">
                Verified Real Proof Points / Wins (Optional — AI will NEVER invent $2B/unicorn stories when blank)
              </label>
              <input
                value={goalsDraft.real_proof_points || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, real_proof_points: e.target.value }))}
                placeholder="e.g. Helped 12 beta clinics cut no-shows by 30%, 400 active waitlist users"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block font-medium text-zinc-400">Target Audience</label>
              <input
                value={goalsDraft.target_audience || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, target_audience: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block font-medium text-zinc-400">Brand Voice Persona (Default: Authentic Operator / Reflective Content DNA)</label>
              <textarea
                rows={2}
                value={goalsDraft.voice_persona || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, voice_persona: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5"
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block font-medium text-indigo-300">
                Active Content DNA Report Rules (Loaded from your LinkedIn Personal Branding & Thought Leadership PDF — guides every hook, rhythm & caption)
              </label>
              <textarea
                rows={6}
                value={goalsDraft.content_dna || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, content_dna: e.target.value }))}
                className="w-full rounded-lg border border-indigo-500/40 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4 border-t border-zinc-800 pt-4">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Monthly Followers Goal</label>
              <input
                type="number"
                value={goalsDraft.monthly_followers_goal ?? 10000}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, monthly_followers_goal: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Current Followers</label>
              <input
                type="number"
                value={goalsDraft.current_followers ?? 0}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, current_followers: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Monthly Reach Goal</label>
              <input
                type="number"
                value={goalsDraft.monthly_reach_goal ?? 250000}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, monthly_reach_goal: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Current Monthly Reach</label>
              <input
                type="number"
                value={goalsDraft.current_reach ?? 0}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, current_reach: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4 border-t border-zinc-800 pt-4">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Timezone (Peak Slot Optimizer)</label>
              <input
                value={goalsDraft.timezone || "Asia/Kolkata"}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, timezone: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Brand Primary Color</label>
              <input
                value={goalsDraft.brand_primary_hex || "#0f172a"}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, brand_primary_hex: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Brand Accent Color</label>
              <input
                value={goalsDraft.brand_accent_hex || "#6366f1"}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, brand_accent_hex: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 w-full">
                <input
                  type="checkbox"
                  checked={Boolean(goalsDraft.autopilot_enabled)}
                  onChange={(e) => setGoalsDraft((g) => ({ ...g, autopilot_enabled: e.target.checked }))}
                  className="accent-emerald-500"
                />
                <span className="font-medium text-emerald-300">24/7 Trend & Publish Autopilot</span>
              </label>
            </div>
          </div>

          <div className="space-y-3 border-t border-zinc-800 pt-4">
            <div className="font-semibold text-zinc-200 flex items-center gap-2">
              <Rocket className="h-4 w-4 text-emerald-400" />
              Auto-Publishing Connections (For Automatic Peak-Time Posting)
            </div>
            <InstagramOAuthPanel returnTab="social-ai" onStatusChange={() => loadState()} />
            <p className="text-zinc-400">
              To publish approved posts automatically at peak reach time without manual copy-paste, connect Instagram Unified Login above, a Social Publisher Webhook (Buffer / Make / n8n / Zapier / Ayrshare), OR your LinkedIn Posts API URN & Token. Note: continuous background publishing while the browser is closed runs via <code>start.bat</code> on your Windows PC.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <input
                value={goalsDraft.publisher_webhook_url || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, publisher_webhook_url: e.target.value }))}
                placeholder="Social Publisher Webhook URL (n8n/Make/Zapier/Buffer)"
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
              <input
                value={goalsDraft.linkedin_author_urn || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, linkedin_author_urn: e.target.value }))}
                placeholder="LinkedIn Author URN (urn:li:person:...)"
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
              <input
                type="password"
                value={goalsDraft.linkedin_access_token || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, linkedin_access_token: e.target.value }))}
                placeholder={goals?.linkedin_token_configured ? "LinkedIn Token Saved (enter to replace)" : "LinkedIn OAuth Access Token"}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
            <div className="flex flex-wrap gap-1.5">
              {(state?.skills_installed || []).map((sk) => (
                <span key={sk} className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                  {sk}
                </span>
              ))}
            </div>
            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-500"
            >
              <Save className="h-4 w-4" />
              Save Goals & Publisher Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
