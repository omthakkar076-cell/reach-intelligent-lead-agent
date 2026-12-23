import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Film,
  Flame,
  Info,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Send,
  Share2,
  Sparkles,
  Target,
  ThumbsUp,
  Trash2,
  TrendingUp,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { api, getApiBaseUrl } from "../api";
import type {
  DailySocialBrief,
  SocialAiState,
  SocialCompetitorAd,
  SocialCompetitorPost,
  SocialCreative,
  SocialGoals,
  SocialIdea,
  SocialReferenceAsset,
  SocialVoice,
} from "../types";
import { InstagramOAuthPanel } from "./InstagramOAuthPanel";

type SocialTab = "board" | "ideas" | "ads" | "posts" | "drafts" | "calendar" | "results" | "goals";
type CarouselTheme = "dark_editorial" | "indigo_obsidian" | "warm_editorial" | "emerald_terminal";

const THEME_PALETTES: Record<
  CarouselTheme,
  { bg: string; cardBg: string; border: string; title: string; body: string; accentDefault: string }
> = {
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

function downloadGraphicPng(cr: SocialCreative, logoUrl?: string) {
  const g = cr.graphic_brief || {};
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const drawRest = (img?: HTMLImageElement) => {
    const bg = g.primary_hex || "#0f172a";
    const accent = g.accent_hex || "#6366f1";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 14);
    if (img) {
      ctx.drawImage(img, 72, 54, 72, 72);
    }
    const badgeText = String(g.stat_callout || cr.platform.toUpperCase()).toUpperCase();
    ctx.fillStyle = `${accent}33`;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(img ? 164 : 72, 68, Math.min(480, badgeText.length * 16 + 56), 48, 24);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px Inter, system-ui, sans-serif";
    ctx.fillText(badgeText, (img ? 164 : 72) + 26, 100);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 58px Inter, system-ui, sans-serif";
    const nextY = wrapCanvasText(ctx, g.headline || cr.title, 72, 210, W - 144, 72, 3);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "500 30px Inter, system-ui, sans-serif";
    const ptsStart = wrapCanvasText(ctx, g.subheadline || cr.hook_line_2, 72, nextY + 18, W - 144, 42, 2) + 46;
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
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.moveTo(72, H - 110);
    ctx.lineTo(W - 72, H - 110);
    ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 24px Inter, system-ui, sans-serif";
    ctx.fillText(g.footer || `${g.brand_name || "Brand"} · Visual`, 72, H - 56);
    ctx.fillStyle = accent;
    ctx.textAlign = "right";
    ctx.fillText(cr.platform.toUpperCase(), W - 72, H - 56);
    ctx.textAlign = "left";
    const link = document.createElement("a");
    link.download = `${cr.platform}-image-${cr.id}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  if (logoUrl) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => drawRest(img);
    img.onerror = () => drawRest();
    img.src = logoUrl;
  } else {
    drawRest();
  }
}

function downloadCarouselSlidePng(cr: SocialCreative, slideIdx: number, theme: CarouselTheme, logoUrl?: string) {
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

  const drawSlide = (img?: HTMLImageElement) => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    const barW = (W - 144 - (slides.length - 1) * 14) / Math.max(1, slides.length);
    slides.forEach((_, idx) => {
      ctx.fillStyle = idx <= slideIdx ? accent : pal.border;
      ctx.beginPath();
      ctx.roundRect(72 + idx * (barW + 14), 56, barW, 8, 4);
      ctx.fill();
    });

    if (img) {
      ctx.drawImage(img, W - 136, 94, 64, 64);
    }

    ctx.fillStyle = accent;
    ctx.font = "800 24px Inter, system-ui, sans-serif";
    ctx.fillText(String(slide.kicker || `SLIDE ${slide.slide_no}`).toUpperCase(), 72, 138);

    ctx.fillStyle = pal.cardBg;
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(72, 190, W - 144, H - 390, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.title;
    ctx.font = slide.role === "cover" ? "800 64px Inter, system-ui, sans-serif" : "800 52px Inter, system-ui, sans-serif";
    const nextY = wrapCanvasText(ctx, slide.headline, 128, 320, W - 256, slide.role === "cover" ? 78 : 66, 4);

    ctx.fillStyle = accent;
    ctx.fillRect(128, nextY + 24, 96, 6);

    ctx.fillStyle = pal.body;
    ctx.font = "500 34px Inter, system-ui, sans-serif";
    wrapCanvasText(ctx, slide.body, 128, nextY + 96, W - 256, 48, 5);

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
  };

  if (logoUrl) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => drawSlide(img);
    img.onerror = () => drawSlide();
    img.src = logoUrl;
  } else {
    drawSlide();
  }
}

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

async function downloadMotionReelVideo(
  cr: SocialCreative,
  goals: SocialGoals | undefined,
  theme: CarouselTheme,
  logoUrl?: string
): Promise<void> {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("Browser video recording is not supported here. Please use Export Motion Reel HTML.");
  }
  const canvas = document.createElement("canvas");
  if (typeof canvas.captureStream !== "function") {
    throw new Error("Canvas video capture is not supported in this browser.");
  }
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to initialize 2D canvas.");

  const pal = THEME_PALETTES[theme] || THEME_PALETTES.indigo_obsidian;
  const accent = theme === "warm_editorial" ? pal.accentDefault : goals?.brand_accent_hex || cr.graphic_brief?.accent_hex || pal.accentDefault;
  const rawBrand = String(goals?.brand_name || cr.graphic_brief?.brand_name || "Brand").trim();
  const brand = /^(my brand|reach brand)$/i.test(rawBrand) ? String(cr.graphic_brief?.brand_name || rawBrand) : rawBrand;
  const handle = brand.toLowerCase().replace(/[^a-z0-9_]/g, "") || "brand";
  const niche = goals?.niche || "Growth";
  const cleanTxt = (v: unknown) =>
    String(v || "")
      .replace(/BRAND MONOGRAM END CARD/gi, brand)
      .replace(/Accent crest outro slam/gi, brand)
      .replace(/Save \+ Follow My Brand/gi, `Work with ${brand}`)
      .replace(/My Brand/g, brand)
      .trim();

  const rawScenes = cr.production_kit?.video_script?.scenes?.length
    ? cr.production_kit.video_script.scenes
    : [
        { timecode: "0:00", beat: "Hook", spoken_line: cr.hook_line_1, on_screen_text: cr.hook_line_1, broll_cue: niche },
        { timecode: "0:04", beat: "Problem", spoken_line: cr.hook_line_2, on_screen_text: `Why ${niche} stalls`, broll_cue: niche },
        { timecode: "0:12", beat: "Solution", spoken_line: goals?.what_we_do || brand, on_screen_text: `${brand} Workflow`, broll_cue: brand },
        { timecode: "0:22", beat: "CTA", spoken_line: `Explore ${brand}`, on_screen_text: `Work with ${brand}`, broll_cue: brand },
      ];
  const scenes = rawScenes.map((s) => ({
    ost: cleanTxt(s.on_screen_text || s.spoken_line || cr.title),
    spoken: cleanTxt(s.spoken_line || ""),
    cue: cleanTxt(s.broll_cue || niche),
  }));

  let logoImg: HTMLImageElement | undefined;
  if (logoUrl) {
    logoImg = await new Promise<HTMLImageElement | undefined>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(undefined);
      img.src = logoUrl;
    });
  }

  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";
  if (!mime) throw new Error("No WebM MediaRecorder codec available in this browser.");

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });

  const sceneMs = 2600;
  const totalMs = scenes.length * sceneMs;
  recorder.start(200);
  const t0 = performance.now();

  const drawFrame = (elapsed: number) => {
    const sIdx = Math.min(scenes.length - 1, Math.floor(elapsed / sceneMs));
    const localT = Math.min(1, (elapsed - sIdx * sceneMs) / sceneMs);
    const ease = 1 - Math.pow(1 - Math.min(1, localT * 3.2), 3);
    const sc = scenes[sIdx];
    const isLast = sIdx === scenes.length - 1 && scenes.length >= 2;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    const orbX = W * (0.78 - 0.16 * Math.sin(elapsed / 1200));
    const orbY = H * (0.2 + 0.1 * Math.cos(elapsed / 1500));
    const grad = ctx.createRadialGradient(orbX, orbY, 20, orbX, orbY, 540);
    grad.addColorStop(0, `${accent}44`);
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const padX = 56;
    const barGap = 16;
    const barW = (W - padX * 2 - (scenes.length - 1) * barGap) / Math.max(1, scenes.length);
    for (let i = 0; i < scenes.length; i++) {
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.roundRect(padX + i * (barW + barGap), 64, barW, 10, 5);
      ctx.fill();
      const fillRatio = i < sIdx ? 1 : i === sIdx ? localT : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(padX + i * (barW + barGap), 64, barW * fillRatio, 10, 5);
        ctx.fill();
      }
    }

    if (logoImg) {
      ctx.drawImage(logoImg, padX, 112, 64, 64);
    } else {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(padX, 112, 64, 64, 18);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 32px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(brand.slice(0, 1).toUpperCase(), padX + 32, 155);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = pal.title;
    ctx.font = "700 32px Inter, system-ui, sans-serif";
    ctx.fillText(brand, padX + 84, 155);
    ctx.fillStyle = pal.body;
    ctx.font = "600 26px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`@${handle}`, W - padX, 155);
    ctx.textAlign = "left";

    ctx.save();
    ctx.globalAlpha = ease;
    ctx.translate(0, (1 - ease) * 48);

    if (sIdx === 0) {
      ctx.fillStyle = `${accent}33`;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(padX, 460, Math.min(540, niche.length * 16 + 70), 54, 27);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e0e7ff";
      ctx.font = "800 24px Inter, system-ui, sans-serif";
      ctx.fillText(niche.toUpperCase(), padX + 28, 496);

      ctx.fillStyle = pal.title;
      ctx.font = "900 78px Inter, system-ui, sans-serif";
      const nextY = wrapCanvasText(ctx, sc.ost, padX, 620, W - padX * 2, 94, 4);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(padX, nextY + 24, 180 * ease, 10, 5);
      ctx.fill();
      ctx.fillStyle = pal.body;
      ctx.font = "500 38px Inter, system-ui, sans-serif";
      wrapCanvasText(ctx, sc.spoken, padX, nextY + 96, W - padX * 2, 54, 4);
    } else if (isLast) {
      const cx = W / 2;
      if (logoImg) {
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.beginPath();
        ctx.roundRect(cx - 104, 520, 208, 208, 44);
        ctx.fill();
        ctx.drawImage(logoImg, cx - 80, 544, 160, 160);
      } else {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(cx - 90, 540, 180, 180, 40);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 84px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(brand.slice(0, 1).toUpperCase(), cx, 658);
      }
      ctx.textAlign = "center";
      ctx.fillStyle = pal.title;
      ctx.font = "900 56px Inter, system-ui, sans-serif";
      ctx.fillText(brand, cx, 810);
      ctx.font = "800 52px Inter, system-ui, sans-serif";
      wrapCanvasText(ctx, sc.ost || `Connect with ${brand}`, cx, 920, W - 160, 68, 3);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(cx - 210, 1150, 420, 74, 37);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 30px Inter, system-ui, sans-serif";
      ctx.fillText(`@${handle}`, cx, 1197);
      ctx.textAlign = "left";
    } else if (sIdx % 3 === 1) {
      ctx.fillStyle = pal.title;
      ctx.font = "800 62px Inter, system-ui, sans-serif";
      wrapCanvasText(ctx, sc.ost, padX, 500, W - padX * 2, 76, 3);

      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(padX, 820, W - padX * 2, 400, 36);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = "800 24px Inter, system-ui, sans-serif";
      ctx.fillText("LIVE DIAGNOSTIC", padX + 44, 886);
      ctx.fillStyle = pal.body;
      ctx.font = "600 30px Inter, system-ui, sans-serif";
      ctx.fillText("Buyer Friction", padX + 44, 960);
      ctx.fillStyle = "#fb7185";
      ctx.textAlign = "right";
      ctx.fillText("Detected", W - padX - 44, 960);
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(padX + 44, 985, W - padX * 2 - 88, 20, 10);
      ctx.fill();
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.roundRect(padX + 44, 985, (W - padX * 2 - 88) * 0.68 * ease, 20, 10);
      ctx.fill();

      ctx.fillStyle = pal.body;
      ctx.fillText(sc.cue.slice(0, 34), padX + 44, 1085);
      ctx.fillStyle = "#34d399";
      ctx.textAlign = "right";
      ctx.fillText("Actionable", W - padX - 44, 1085);
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(padX + 44, 1110, W - padX * 2 - 88, 20, 10);
      ctx.fill();
      ctx.fillStyle = "#34d399";
      ctx.beginPath();
      ctx.roundRect(padX + 44, 1110, (W - padX * 2 - 88) * 0.92 * ease, 20, 10);
      ctx.fill();
    } else {
      ctx.fillStyle = pal.title;
      ctx.font = "800 62px Inter, system-ui, sans-serif";
      wrapCanvasText(ctx, sc.ost, padX, 500, W - padX * 2, 76, 3);

      const cols = ["Signal", brand, "Impact"];
      const boxW = (W - padX * 2 - 48) / 3;
      cols.forEach((lbl, idx) => {
        const bx = padX + idx * (boxW + 24);
        ctx.fillStyle = idx === 1 ? `${accent}33` : pal.cardBg;
        ctx.strokeStyle = idx === 1 ? accent : pal.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, 840, boxW, 240, 28);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.font = "700 24px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`0${idx + 1}`, bx + boxW / 2, 920);
        ctx.fillStyle = pal.title;
        ctx.font = "700 30px Inter, system-ui, sans-serif";
        ctx.fillText(lbl.slice(0, 12), bx + boxW / 2, 995);
        ctx.textAlign = "left";
      });
    }
    ctx.restore();

    if (!isLast && sc.spoken) {
      ctx.fillStyle = "rgba(7,8,13,0.86)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(padX, H - 300, W - padX * 2, 180, 28);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fafafa";
      ctx.font = "600 32px Inter, system-ui, sans-serif";
      wrapCanvasText(ctx, sc.spoken, padX + 36, H - 230, W - padX * 2 - 72, 46, 3);
    }
  };

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - t0;
      if (elapsed >= totalMs) {
        drawFrame(totalMs - 1);
        recorder.stop();
        resolve();
        return;
      }
      drawFrame(elapsed);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const videoBlob = await donePromise;
  const dlUrl = URL.createObjectURL(videoBlob);
  const a = document.createElement("a");
  a.href = dlUrl;
  a.download = `${cr.platform}-reel-${cr.id}.webm`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(dlUrl);
}

function PlatformIconBadge({ platform }: { platform: string }) {
  const p = String(platform || "linkedin").toLowerCase();
  if (p === "linkedin") {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-sky-600 text-[10px] font-bold text-white">
        in
      </span>
    );
  }
  if (p === "instagram" || p === "meta") {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-gradient-to-tr from-amber-500 via-rose-500 to-fuchsia-600 text-[9px] font-bold text-white">
        IG
      </span>
    );
  }
  if (p === "youtube") {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-rose-600 text-[9px] font-bold text-white">
        YT
      </span>
    );
  }
  if (p === "facebook") {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-blue-600 text-[10px] font-bold text-white">
        f
      </span>
    );
  }
  if (p === "google") {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-zinc-700 text-[10px] font-bold text-white">
        G
      </span>
    );
  }
  return (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-zinc-800 text-[10px] font-bold text-white">
      X
    </span>
  );
}

function ScoreRing({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, score));
  const r = 16;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const stroke = pct >= 75 ? "#10b981" : pct >= 65 ? "#f59e0b" : "#f43f5e";
  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeWidth="3.5" className="text-zinc-200 dark:text-zinc-800" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="3.5"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-xs font-bold text-zinc-900 dark:text-zinc-100">{pct}</span>
    </div>
  );
}

function categoryPillClass(cat: string) {
  const c = String(cat || "").toLowerCase();
  if (c.includes("news")) return "bg-sky-500/15 text-sky-400 border-sky-500/30";
  if (c.includes("rival") || c.includes("ad")) return "bg-amber-500/15 text-amber-400 border-amber-500/30";
  if (c.includes("teach")) return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  if (c.includes("ref")) return "bg-indigo-500/15 text-indigo-400 border-indigo-500/30";
  return "bg-rose-500/15 text-rose-400 border-rose-500/30";
}

function startOfWeekMonday(d: Date): Date {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function SocialAiPage({ onNavigateSettings }: { onNavigateSettings?: () => void } = {}) {
  const [tab, setTab] = useState<SocialTab>(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("ig_oauth")) {
      return "goals";
    }
    return "board";
  });
  const [state, setState] = useState<SocialAiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Header Popovers & Ask-for-an-idea inline prompt bar (matches screen recording)
  const [askBarOpen, setAskBarOpen] = useState(false);
  const [askPrompt, setAskPrompt] = useState("");
  const [voicesOpen, setVoicesOpen] = useState(false);
  const [addingVoice, setAddingVoice] = useState(false);
  const [voiceName, setVoiceName] = useState("");
  const [voiceRoleTitle, setVoiceRoleTitle] = useState("");
  const [voiceToneNotes, setVoiceToneNotes] = useState("");
  const [voicesList, setVoicesList] = useState<SocialVoice[]>([]);
  const [activeVoiceId, setActiveVoiceId] = useState("");
  const [activityExpanded, setActivityExpanded] = useState(false);

  // Board expand toggles
  const [expandIdeasCol, setExpandIdeasCol] = useState(false);
  const [expandApprovalCol, setExpandApprovalCol] = useState(false);

  // Ideas Tab filters
  const [ideaTimeFilter, setIdeaTimeFilter] = useState<"today" | "7d" | "all">("today");
  const [ideaStatusFilter, setIdeaStatusFilter] = useState<"any" | "new" | "picked" | "written" | "dropped">("any");
  const [expandedIdeaId, setExpandedIdeaId] = useState<string | null>(null);
  const [ideaFormatMap, setIdeaFormatMap] = useState<Record<string, "Image" | "Carousel" | "Video">>({});

  // Ads Tab filters
  const [adCompFilter, setAdCompFilter] = useState("all");
  const [adChannelFilter, setAdChannelFilter] = useState<"all" | "linkedin" | "meta" | "google">("all");
  const [adStatusFilter, setAdStatusFilter] = useState<"running" | "stopped" | "all">("running");
  const [adFormatFilter, setAdFormatFilter] = useState("all");
  const [adThemeFilter, setAdThemeFilter] = useState<string | null>(null);
  const [adSort, setAdSort] = useState<"longest" | "newest">("longest");

  // Competitor Posts filters & viewer
  const [postCompFilter, setPostCompFilter] = useState("all");
  const [postPlatformFilter, setPostPlatformFilter] = useState<"all" | "linkedin" | "instagram" | "facebook" | "youtube" | "references">("all");
  const [postSort, setPostSort] = useState<"newest" | "likes">("newest");
  const [previewRefModal, setPreviewRefModal] = useState<SocialReferenceAsset | SocialCompetitorPost | null>(null);

  // Drafts 3-column approval workspace
  const [draftShowFilter, setDraftShowFilter] = useState<"waiting" | "approved" | "posted" | "rejected" | "all">("waiting");
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editMap, setEditMap] = useState<Record<string, { h1: string; h2: string; caption: string }>>({});
  const [themeMap, setThemeMap] = useState<Record<string, CarouselTheme>>({});
  const [studioTabMap, setStudioTabMap] = useState<Record<string, "image" | "preview" | "html" | "video">>({});
  const [htmlOverrideMap, setHtmlOverrideMap] = useState<Record<string, { image_html?: string; carousel_html?: string; video_html?: string }>>({});
  const [inlineLogoDataUrl, setInlineLogoDataUrl] = useState<string>("");
  const [videoExporting, setVideoExporting] = useState(false);
  const [showQualityTip, setShowQualityTip] = useState(false);

  // Calendar Tab pagination & selected date
  const [calOffsetWeeks, setCalOffsetWeeks] = useState(0);
  const [selectedCalDate, setSelectedCalDate] = useState<string>(() => new Date().toISOString().slice(0, 10));

  // Add Brand Modal + Goals Draft
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [newBrandNiche, setNewBrandNiche] = useState("");
  const [newBrandStage, setNewBrandStage] = useState("Early-Stage Startup");
  const [newBrandOverview, setNewBrandOverview] = useState("");
  const [goalsDraft, setGoalsDraft] = useState<Partial<SocialGoals> & { linkedin_access_token?: string; instagram_access_token?: string }>({});

  const loadState = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await api.getSocialAiState();
      setState(s);
      setGoalsDraft(s.goals);
      setVoicesList(s.voices || s.goals.voices || []);
      setActiveVoiceId(s.goals.active_voice_id || "");
    } catch (e: any) {
      setError(e?.message || "Failed to load Social AI workspace.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (state?.goals?.autopilot_enabled) {
        api
          .runAutopilotTick(false)
          .then((res) => {
            if (res.due_published_count > 0 || res.generated_creatives > 0) loadState();
          })
          .catch(() => {});
      }
    }, 60000);
    return () => clearInterval(id);
  }, [state?.goals?.autopilot_enabled]);

  const goals = state?.goals;
  const profiles = state?.profiles || [];
  const competitors = useMemo(() => profiles.filter((p) => p.role === "leader"), [profiles]);
  const trends = state?.trends || [];
  const ideas = state?.ideas || [];
  const competitorAds = state?.competitor_ads || [];
  const competitorPosts = useMemo(() => (state?.competitor_posts || []).filter((p) => !p.hidden), [state?.competitor_posts]);
  const references = state?.references || [];
  const creatives = state?.creatives || [];

  // Draft categories
  const waitingDrafts = useMemo(() => creatives.filter((c) => c.status === "pending_approval"), [creatives]);
  const approvedDrafts = useMemo(() => creatives.filter((c) => c.status === "scheduled"), [creatives]);
  const postedDrafts = useMemo(() => creatives.filter((c) => c.status === "published"), [creatives]);
  const rejectedDrafts = useMemo(() => creatives.filter((c) => c.status === "rejected"), [creatives]);
  const allNonDeletedDrafts = creatives;

  const filteredDrafts = useMemo(() => {
    if (draftShowFilter === "waiting") return waitingDrafts;
    if (draftShowFilter === "approved") return approvedDrafts;
    if (draftShowFilter === "posted") return postedDrafts;
    if (draftShowFilter === "rejected") return rejectedDrafts;
    return allNonDeletedDrafts;
  }, [draftShowFilter, waitingDrafts, approvedDrafts, postedDrafts, rejectedDrafts, allNonDeletedDrafts]);

  const activeDraft = useMemo(() => {
    return filteredDrafts.find((d) => d.id === selectedDraftId) || filteredDrafts[0] || null;
  }, [filteredDrafts, selectedDraftId]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const ideasTodayCount = ideas.filter((i) => (i.created_at || "").slice(0, 10) === todayIso).length || ideas.length;
  const pickedTodayCount = ideas.filter((i) => i.status === "picked").length;
  const writtenTodayCount = ideas.filter((i) => i.status === "written").length || creatives.filter((c) => (c.created_at || "").slice(0, 10) === todayIso).length;
  const droppedTodayCount = ideas.filter((i) => i.status === "dropped").length;

  // Handlers
  const handleAskIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const promptTxt = askPrompt.trim() || `Give me today's social post ideas for ${goals?.brand_name || "my brand"}`;
    setBusyMsg("Generating grounded social post ideas from your brand overview, competitors & uploaded references...");
    setError(null);
    try {
      await api.generateSocialIdeas(promptTxt, 6);
      setAskBarOpen(false);
      setAskPrompt("");
      await loadState();
      setTab("ideas");
    } catch (e: any) {
      setError(e?.message || "Failed to generate ideas.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveVoices = async () => {
    setBusyMsg("Saving voice persona settings...");
    setError(null);
    try {
      await api.saveSocialVoices(voicesList, activeVoiceId);
      setVoicesOpen(false);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to save voices.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAddVoiceItem = () => {
    if (!voiceName.trim()) return;
    const nv: SocialVoice = {
      id: `v_${Date.now().toString(36)}`,
      name: voiceName.trim(),
      role_title: voiceRoleTitle.trim() || "Founder",
      handle: voiceName.trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
      platform: "linkedin",
      tone_notes: voiceToneNotes.trim() || "Authentic, direct operator perspective",
      created_at: new Date().toISOString(),
    };
    const next = [...voicesList, nv];
    setVoicesList(next);
    setActiveVoiceId(nv.id);
    setVoiceName("");
    setVoiceRoleTitle("");
    setVoiceToneNotes("");
    setAddingVoice(false);
  };

  const handleWriteIdea = async (idea: SocialIdea, formatOverride?: "Image" | "Carousel" | "Video") => {
    const chosenFmt = formatOverride || ideaFormatMap[idea.id] || (idea.format === "Video" ? "Video" : idea.format === "Image" ? "Image" : "Carousel");
    setBusyMsg(`Approving & building ready ${chosenFmt} creative + Content DNA voice caption...`);
    setError(null);
    try {
      const res = await api.writeIdeaToDraft(idea, chosenFmt);
      await loadState();
      if (res.creative) {
        setSelectedDraftId(res.creative.id);
        setStudioTabMap((p) => ({
          ...p,
          [res.creative!.id]: chosenFmt === "Video" ? "video" : chosenFmt === "Image" ? "image" : "preview",
        }));
        setDraftShowFilter("waiting");
        setTab("drafts");
      }
    } catch (e: any) {
      setError(e?.message || "Failed to draft idea.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRunDailyBrief = async () => {
    setBusyMsg("Running 08:00 AM Daily Intelligence Brief (Competitor Posts + Trends + What To Post)...");
    setError(null);
    try {
      await api.runDaily8amBrief();
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to run 08:00 AM daily brief.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDropIdea = async (ideaId: string) => {
    setError(null);
    try {
      await api.dropSocialIdea(ideaId);
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to drop idea.");
    }
  };

  const handleScanCompetitors = async () => {
    setBusyMsg("Scanning tracked competitors for live running ads & recent social posts...");
    setError(null);
    try {
      await api.scanCompetitorIntelligence();
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Competitor scan failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSelectHook = async (cr: SocialCreative, hookText: string) => {
    setError(null);
    try {
      const res = await api.selectCreativeHook(cr.id, hookText);
      setEditMap((prev) => ({
        ...prev,
        [cr.id]: {
          h1: res.creative.hook_line_1,
          h2: res.creative.hook_line_2,
          caption: res.creative.caption,
        },
      }));
      await loadState();
    } catch (e: any) {
      setError(e?.message || "Failed to swap hook.");
    }
  };

  const handleCreativeAction = async (
    cr: SocialCreative,
    action: "approve_schedule" | "post_now" | "reject" | "build_kit",
    customIso?: string
  ) => {
    const edited = editMap[cr.id];
    setBusyMsg(
      action === "post_now"
        ? "Dispatching post to connected channel..."
        : action === "reject"
          ? "Moving draft to Rejected..."
          : action === "build_kit"
            ? "Building HTML Carousel Deck & Motion Reel Studio..."
            : "Approving draft & scheduling for peak reach slot..."
    );
    setError(null);
    try {
      await api.actionSocialCreative(cr, {
        action,
        custom_scheduled_for: customIso,
        edited_caption: edited?.caption,
        edited_hook_1: edited?.h1,
        edited_hook_2: edited?.h2,
      });
      await loadState();
      if (action === "approve_schedule") setDraftShowFilter("approved");
      if (action === "post_now") setDraftShowFilter("posted");
    } catch (e: any) {
      setError(e?.message || "Draft action failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRunSocialPipeline = async (
    platform: SocialCreative["platform"] = "linkedin",
    formatType: "carousel" | "post" | "reel_script" | "infographic" = "carousel",
    topicOverride?: string
  ) => {
    setBusyMsg("Running 14-Stage Social Intelligence & Creative Workflow using your Settings brand context...");
    setError(null);
    try {
      const res = await api.runSocialPipeline({
        platform,
        format_type: formatType,
        topic_override: topicOverride,
      });
      await loadState();
      if (res.creative) {
        setSelectedDraftId(res.creative.id);
        setStudioTabMap((p) => ({
          ...p,
          [res.creative.id]: formatType === "reel_script" ? "video" : formatType === "infographic" ? "image" : "preview",
        }));
        setDraftShowFilter("waiting");
        setTab("drafts");
      }
    } catch (e: any) {
      setError(e?.message || "14-stage workflow failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleGenerateFromTopic = async (topic: string, platform: SocialCreative["platform"] = "linkedin", formatType: "carousel" | "post" | "reel_script" = "carousel") => {
    setBusyMsg(`Creating ${platform.toUpperCase()} draft inspired by '${topic.slice(0, 45)}'...`);
    setError(null);
    try {
      const res = await api.generateSocialCreatives({
        platform,
        format_type: formatType,
        topic_override: topic,
        count: 1,
      });
      await loadState();
      if (res.creatives?.[0]) {
        setSelectedDraftId(res.creatives[0].id);
        setDraftShowFilter("waiting");
        setTab("drafts");
      }
    } catch (e: any) {
      setError(e?.message || "Draft generation failed.");
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg("Saving Monthly Goals & Connections...");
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

  const copyText = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Derived data for Ads Tab
  const filteredAds = useMemo(() => {
    return competitorAds
      .filter((a) => (adCompFilter === "all" ? true : a.competitor_name === adCompFilter))
      .filter((a) => (adChannelFilter === "all" ? true : a.platform === adChannelFilter))
      .filter((a) => (adStatusFilter === "all" ? true : a.status === adStatusFilter))
      .filter((a) => (adFormatFilter === "all" ? true : a.format.toLowerCase() === adFormatFilter))
      .filter((a) => (!adThemeFilter ? true : a.theme === adThemeFilter))
      .sort((a, b) =>
        adSort === "longest"
          ? b.running_days - a.running_days
          : (b.created_at || "").localeCompare(a.created_at || "")
      );
  }, [competitorAds, adCompFilter, adChannelFilter, adStatusFilter, adFormatFilter, adThemeFilter, adSort]);

  const runningByCompetitor = useMemo(() => {
    const counts = new Map<string, number>();
    competitors.forEach((c) => counts.set(c.name, counts.get(c.name) || 0));
    competitorAds
      .filter((a) => a.status === "running")
      .forEach((a) => counts.set(a.competitor_name, (counts.get(a.competitor_name) || 0) + 1));
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [competitors, competitorAds]);

  const topAdThemes = useMemo(() => {
    const map = new Map<string, number>();
    competitorAds.forEach((a) => {
      if (a.theme) map.set(a.theme, (map.get(a.theme) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([theme, count]) => ({ theme, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [competitorAds]);

  // Derived data for Ideas Tab
  const filteredIdeas = useMemo(() => {
    const cutoff7d = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
    return ideas
      .filter((i) => {
        if (ideaTimeFilter === "today") return (i.created_at || "").slice(0, 10) === todayIso;
        if (ideaTimeFilter === "7d") return (i.created_at || "") >= cutoff7d;
        return true;
      })
      .filter((i) => (ideaStatusFilter === "any" ? true : i.status === ideaStatusFilter));
  }, [ideas, ideaTimeFilter, ideaStatusFilter, todayIso]);

  // Derived data for Competitor Posts Tab
  const filteredCompPosts = useMemo(() => {
    if (postPlatformFilter === "references") return [];
    return competitorPosts
      .filter((p) => (postCompFilter === "all" ? true : p.competitor_name === postCompFilter))
      .filter((p) => (postPlatformFilter === "all" ? true : p.platform === postPlatformFilter))
      .sort((a, b) =>
        postSort === "likes" ? b.likes_count - a.likes_count : (b.published_at || "").localeCompare(a.published_at || "")
      );
  }, [competitorPosts, postCompFilter, postPlatformFilter, postSort]);

  // Derived calendar days (14 days Mon..Sun)
  const calendarDays = useMemo(() => {
    const start = startOfWeekMonday(new Date());
    start.setDate(start.getDate() + calOffsetWeeks * 14);
    return Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      const iso = d.toISOString().slice(0, 10);
      return {
        iso,
        dayLabel: d.getDate() === 1 ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : String(d.getDate()),
        fullLabel: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
        isToday: iso === todayIso,
      };
    });
  }, [calOffsetWeeks, todayIso]);

  const resolvedLogoUrl = goals?.brand_logo_url
    ? goals.brand_logo_url.startsWith("/api/") && getApiBaseUrl()
      ? `${getApiBaseUrl().replace(/\/+$/, "")}${goals.brand_logo_url}`
      : goals.brand_logo_url
    : "";
  const effectiveLogoUrl = inlineLogoDataUrl || resolvedLogoUrl;
  const goalsForRender = useMemo(
    () => (goals ? { ...goals, brand_logo_url: effectiveLogoUrl || goals.brand_logo_url } : undefined),
    [goals, effectiveLogoUrl]
  );

  // Auto-inline /api/... brand logos so sandboxed preview iframes & Canvas exports render crisply without cookies
  useEffect(() => {
    const raw = goals?.brand_logo_url || "";
    if (!raw) {
      setInlineLogoDataUrl("");
      return;
    }
    if (raw.startsWith("data:image/")) {
      setInlineLogoDataUrl(raw);
      return;
    }
    if (raw.startsWith("/api/") || raw.startsWith("http")) {
      let cancelled = false;
      const url = raw.startsWith("/api/") && getApiBaseUrl() ? `${getApiBaseUrl().replace(/\/+$/, "")}${raw}` : raw;
      fetch(url, { credentials: "include" })
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => {
          if (!blob || cancelled) return;
          const fr = new FileReader();
          fr.onload = () => {
            if (!cancelled && typeof fr.result === "string" && fr.result.startsWith("data:image/")) {
              setInlineLogoDataUrl(fr.result);
            }
          };
          fr.readAsDataURL(blob);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
  }, [goals?.brand_logo_url]);

  // Automatically re-render stale draft HTML that contains old @mybrand/My Brand/SCENE 05/cookie logo URLs
  useEffect(() => {
    if (!activeDraft || !goalsForRender) return;
    const kit = activeDraft.production_kit;
    const combined = `${kit?.image_html || ""}\n${kit?.carousel_html || ""}\n${kit?.video_html || ""}`;
    const looksStale =
      !kit?.video_html ||
      !kit?.image_html ||
      /@mybrand\b|Save \+ Follow My Brand|BRAND MONOGRAM END CARD|Accent crest outro slam|SCENE 0\d|\/api\/social-ai\/references\/media/i.test(combined);
    if (!looksStale || htmlOverrideMap[activeDraft.id]) return;
    let cancelled = false;
    const th = themeMap[activeDraft.id] || kit?.design_theme || "dark_editorial";
    api
      .renderCreativeHtml(activeDraft, th, goalsForRender)
      .then((rendered) => {
        if (!cancelled && rendered) {
          setHtmlOverrideMap((p) => ({ ...p, [activeDraft.id]: rendered }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeDraft?.id, goalsForRender?.brand_name, goalsForRender?.brand_logo_url]);

  if (loading && !state) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-12 text-xs text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" /> Loading Social AI Studio...
      </div>
    );
  }

  const brandInitials = (goals?.brand_name || "R").slice(0, 2).toUpperCase();
  const latestBrief: DailySocialBrief | null = state?.daily_briefs?.[0] || null;
  const followerPct = goals?.monthly_followers_goal
    ? Math.min(100, Math.round((goals.current_followers / goals.monthly_followers_goal) * 100))
    : 0;
  const reachPct = goals?.monthly_reach_goal ? Math.min(100, Math.round((goals.current_reach / goals.monthly_reach_goal) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* TOP HEADER BAR (Matches Screenshot Layout in Reach Intelligence Colors) */}
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Social AI</h1>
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
              className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-500"
            >
              {(state?.brands || []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.brand_name} ({b.niche})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setBrandModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-medium text-indigo-400 hover:bg-indigo-500/20"
          >
            <Plus className="h-3.5 w-3.5" /> Add Brand
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={() => handleRunSocialPipeline("linkedin", "carousel")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50 transition"
          >
            <Rocket className="h-3.5 w-3.5" />
            Run 14-Agent Workflow
          </button>
          <button
            type="button"
            onClick={() => {
              setVoicesOpen(false);
              setAskBarOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask for an idea
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setVoicesOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <Mic className="h-3.5 w-3.5 text-indigo-400" />
              Voices {voicesList.length ? `(${voicesList.length})` : ""}
            </button>

            {voicesOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-2xl space-y-3 text-xs">
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">Who the posts speak as</div>
                {voicesList.length === 0 ? (
                  <p className="text-zinc-500">No voices yet. Posts use the company voice ({goals?.brand_name}).</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => setActiveVoiceId("")}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left ${
                        !activeVoiceId
                          ? "border-indigo-500 bg-indigo-500/10 text-indigo-300"
                          : "border-zinc-200 dark:border-zinc-800"
                      }`}
                    >
                      <span>Company page ({goals?.brand_name})</span>
                      {!activeVoiceId && <Check className="h-3.5 w-3.5" />}
                    </button>
                    {voicesList.map((v) => (
                      <div
                        key={v.id}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                          activeVoiceId === v.id
                            ? "border-indigo-500 bg-indigo-500/10 text-indigo-300"
                            : "border-zinc-200 dark:border-zinc-800"
                        }`}
                      >
                        <button type="button" onClick={() => setActiveVoiceId(v.id)} className="text-left flex-1">
                          <div className="font-medium">{v.name}</div>
                          <div className="text-[10px] text-zinc-500">{v.role_title}</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoicesList((prev) => prev.filter((x) => x.id !== v.id))}
                          className="text-zinc-500 hover:text-rose-400 p-1"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {addingVoice && (
                  <div className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-2.5">
                    <input
                      value={voiceName}
                      onChange={(e) => setVoiceName(e.target.value)}
                      placeholder="Speaker name (e.g. Riya · Founder)"
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={voiceRoleTitle}
                      onChange={(e) => setVoiceRoleTitle(e.target.value)}
                      placeholder="Role / Title (e.g. Co-founder & CEO)"
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={voiceToneNotes}
                      onChange={(e) => setVoiceToneNotes(e.target.value)}
                      placeholder="Tone cue (e.g. crisp, contrarian)"
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddVoiceItem}
                      className="w-full rounded-lg bg-zinc-800 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-700"
                    >
                      Add to List
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAddingVoice((a) => !a)}
                    className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add a voice
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveVoices}
                    className="rounded-xl bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* WHAT I DID TODAY BANNER */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">WHAT I DID TODAY</div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                <span>
                  Tracked {competitors.length} rivals ({competitorAds.length} ads, {competitorPosts.length} posts) &amp; {references.length} reference creatives/videos
                </span>
                <button
                  type="button"
                  onClick={() => setActivityExpanded((x) => !x)}
                  className="rounded-full border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300"
                >
                  +{Math.max(1, trends.length > 0 ? 2 : 1)}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {askBarOpen && (
              <form
                onSubmit={handleAskIdeaSubmit}
                className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-zinc-50 dark:bg-zinc-950 p-1 pl-3"
              >
                <input
                  value={askPrompt}
                  onChange={(e) => setAskPrompt(e.target.value)}
                  placeholder={`Give me today's social post ideas for ${goals?.brand_name || "brand"}`}
                  className="w-64 sm:w-80 bg-transparent text-xs outline-none text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={Boolean(busyMsg)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  Do it now
                </button>
              </form>
            )}

            <div className="flex items-center gap-3">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-zinc-900 dark:text-zinc-50">{waitingDrafts.length}</span>
                <span className="text-xs text-zinc-500">Needs approval</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftShowFilter("waiting");
                  setTab("drafts");
                }}
                className="rounded-xl bg-zinc-900 dark:bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:hover:bg-indigo-500"
              >
                Open
              </button>
            </div>
          </div>
        </div>

        {activityExpanded && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-2.5 text-[11px] text-zinc-500">
            <div className="flex flex-wrap gap-3">
              <span>• {trends.length} live viral trends scanned</span>
              <span>• {ideas.length} scored ideas ready</span>
              <span>• {references.length} uploaded reference assets active in AI prompt memory</span>
            </div>
            <div className="flex items-center gap-2">
              {onNavigateSettings && (
                <button type="button" onClick={onNavigateSettings} className="text-indigo-400 hover:underline">
                  Manage Competitors &amp; Reference Uploads in Settings →
                </button>
              )}
              <button
                type="button"
                onClick={() => api.runAutopilotTick(true).then(loadState)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <RefreshCw className="h-3 w-3" /> Sync Autopilot
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Busy / Error Notices */}
      {busyMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>{busyMsg}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* HORIZONTAL UNDERLINE TAB NAVIGATION */}
      <div className="flex items-center gap-6 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800 px-1 text-xs">
        {(
          [
            { id: "board", label: "Board" },
            { id: "ideas", label: "Ideas" },
            { id: "ads", label: "Ads" },
            { id: "posts", label: "Competitor posts" },
            { id: "drafts", label: "Drafts", badge: waitingDrafts.length },
            { id: "calendar", label: "Calendar" },
            { id: "results", label: "Results" },
            { id: "goals", label: "Goals & Channels" },
          ] as Array<{ id: SocialTab; label: string; badge?: number }>
        ).map((t) => {
          const isAct = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative flex items-center gap-1.5 whitespace-nowrap pb-3 pt-1 font-medium transition ${
                isAct
                  ? "text-zinc-950 dark:text-white font-semibold"
                  : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              }`}
            >
              <span>{t.label}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {t.badge}
                </span>
              )}
              {isAct && <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-t bg-indigo-500" />}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BOARD (KANBAN PIPELINE) */}
      {tab === "board" && (
        <div className="space-y-5">
          {/* Daily 8:00 AM Intelligence Brief Card */}
          <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-zinc-900/75 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    08:00 AM Daily Social Brief · Competitors, Trends &amp; Today&apos;s Posts
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {latestBrief
                      ? `Last run ${latestBrief.date} (${latestBrief.scheduled_label}) — ${latestBrief.summary}`
                      : "Runs automatically every day at 08:00 AM IST to brief you on competitor channel posts, trends, and what to post today."}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunDailyBrief}
                disabled={Boolean(busyMsg)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Run 08:00 AM Brief Now
              </button>
            </div>

            {latestBrief && (
              <div className="grid gap-3 md:grid-cols-3 text-xs pt-1">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-2">
                  <div className="font-semibold text-zinc-800 dark:text-zinc-200">What Competitors Posted</div>
                  {latestBrief.competitor_updates.length === 0 ? (
                    <div className="text-[11px] text-zinc-500">Add competitors in Settings to track their daily channel posts.</div>
                  ) : (
                    latestBrief.competitor_updates.slice(0, 4).map((cu, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-2 text-[11px]">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <PlatformIconBadge platform={cu.platform} />
                          <a href={cu.url} target="_blank" rel="noreferrer" className="truncate hover:text-indigo-400">
                            <span className="font-semibold">{cu.competitor_name}:</span> {cu.title}
                          </a>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-2">
                  <div className="font-semibold text-zinc-800 dark:text-zinc-200">Trends Today</div>
                  {latestBrief.trend_updates.slice(0, 4).map((tu, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <PlatformIconBadge platform={tu.platform} />
                        <span className="truncate">{tu.topic}</span>
                      </div>
                      <span className="font-mono text-emerald-400 shrink-0">{tu.virality_score}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3 space-y-2">
                  <div className="font-semibold text-zinc-800 dark:text-zinc-200">What You Should Post</div>
                  {latestBrief.recommended_posts.slice(0, 3).map((rp) => {
                    const matchedIdea = ideas.find((i) => i.id === rp.idea_id) || {
                      id: rp.idea_id,
                      title: rp.title,
                      summary: rp.title,
                      score: rp.score,
                      category: "Trend",
                      status: "new" as const,
                      format: rp.format,
                      platforms: rp.platforms,
                      voice_name: "Company page",
                      slide_count: 1,
                      created_at: latestBrief.ran_at,
                    };
                    return (
                      <div key={rp.idea_id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate flex-1">{rp.title}</span>
                        <button
                          type="button"
                          onClick={() => handleWriteIdea(matchedIdea)}
                          className="shrink-0 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-600/30"
                        >
                          Approve →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4 Metric Pills */}
          <div className="flex flex-wrap gap-3">
            {[
              { dot: "bg-emerald-500", label: "Ideas today", val: ideasTodayCount },
              { dot: "bg-indigo-500", label: "Picked today", val: pickedTodayCount },
              { dot: "bg-teal-400", label: "Written today", val: writtenTodayCount },
              { dot: "bg-rose-500", label: "Dropped today", val: droppedTodayCount },
            ].map((m) => (
              <div
                key={m.label}
                className="inline-flex items-center gap-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 px-4 py-2 text-xs shadow-sm"
              >
                <span className={`h-2 w-2 rounded-full ${m.dot}`} />
                <span className="text-zinc-500">{m.label}</span>
                <span className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{m.val}</span>
              </div>
            ))}
          </div>

          {/* 5-Column Kanban Pipeline */}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
            {/* Col 1: Ideas */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Ideas</span>
                </div>
                <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">
                  {ideas.filter((i) => i.status === "new").length}
                </span>
              </div>
              {ideas.filter((i) => i.status === "new").length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-4 text-center text-[11px] text-zinc-500 space-y-2">
                  <div>No new ideas yet.</div>
                  <button
                    type="button"
                    onClick={() => api.generateSocialIdeas("", 6).then(loadState)}
                    className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
                  >
                    + Generate Ideas
                  </button>
                </div>
              ) : (
                <>
                  {(expandIdeasCol ? ideas.filter((i) => i.status === "new") : ideas.filter((i) => i.status === "new").slice(0, 6)).map((idCard) => (
                    <button
                      key={idCard.id}
                      type="button"
                      onClick={() => setTab("ideas")}
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/80 p-3 text-left transition hover:border-indigo-500/50 space-y-2.5"
                    >
                      <div className="line-clamp-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                        {idCard.title}
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          {(idCard.platforms || ["linkedin"]).slice(0, 3).map((p) => (
                            <PlatformIconBadge key={p} platform={p} />
                          ))}
                        </div>
                        <span className="text-[11px] font-semibold text-zinc-500">{idCard.score}</span>
                      </div>
                    </button>
                  ))}
                  {ideas.filter((i) => i.status === "new").length > 6 && (
                    <button
                      type="button"
                      onClick={() => setExpandIdeasCol((v) => !v)}
                      className="px-1 text-[11px] font-medium text-indigo-400 hover:underline"
                    >
                      {expandIdeasCol ? "Show fewer" : `+${ideas.filter((i) => i.status === "new").length - 6} more`}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Col 2: Writing */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" />
                  <span>Writing</span>
                </div>
                <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">
                  {ideas.filter((i) => i.status === "picked").length}
                </span>
              </div>
              {ideas.filter((i) => i.status === "picked").length === 0 ? (
                <div className="px-1 py-3 text-xs text-zinc-500">Nothing picked</div>
              ) : (
                ideas
                  .filter((i) => i.status === "picked")
                  .map((pCard) => (
                    <div key={pCard.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/80 p-3 space-y-2">
                      <div className="line-clamp-2 text-xs font-medium">{pCard.title}</div>
                      <button
                        type="button"
                        onClick={() => handleWriteIdea(pCard)}
                        className="text-[11px] font-semibold text-indigo-400 hover:underline"
                      >
                        Finish Draft →
                      </button>
                    </div>
                  ))
              )}
            </div>

            {/* Col 3: Needs approval */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span>Needs approval</span>
                </div>
                <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">
                  {waitingDrafts.length}
                </span>
              </div>
              {waitingDrafts.length === 0 ? (
                <div className="px-1 py-3 text-xs text-zinc-500">No drafts waiting</div>
              ) : (
                <>
                  {(expandApprovalCol ? waitingDrafts : waitingDrafts.slice(0, 6)).map((cr) => (
                    <button
                      key={cr.id}
                      type="button"
                      onClick={() => {
                        setSelectedDraftId(cr.id);
                        setDraftShowFilter("waiting");
                        setTab("drafts");
                      }}
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/80 p-3 text-left transition hover:border-indigo-500/50 space-y-2.5"
                    >
                      <div className="line-clamp-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                        {cr.title}
                      </div>
                      <div className="flex items-center justify-between">
                        <PlatformIconBadge platform={cr.platform} />
                        <span className="text-[11px] font-semibold text-zinc-500">{cr.viral_score}</span>
                      </div>
                    </button>
                  ))}
                  {waitingDrafts.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setExpandApprovalCol((v) => !v)}
                      className="px-1 text-[11px] font-medium text-indigo-400 hover:underline"
                    >
                      {expandApprovalCol ? "Show fewer" : `+${waitingDrafts.length - 6} more`}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Col 4: Approved */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Approved</span>
                </div>
                <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">
                  {approvedDrafts.length}
                </span>
              </div>
              {approvedDrafts.length === 0 ? (
                <div className="px-1 py-3 text-xs text-zinc-500">Nothing approved yet</div>
              ) : (
                approvedDrafts.slice(0, 6).map((cr) => (
                  <button
                    key={cr.id}
                    type="button"
                    onClick={() => {
                      setSelectedDraftId(cr.id);
                      setDraftShowFilter("approved");
                      setTab("drafts");
                    }}
                    className="w-full rounded-xl border border-emerald-500/30 bg-white dark:bg-zinc-950/80 p-3 text-left transition hover:border-emerald-400 space-y-2"
                  >
                    <div className="line-clamp-2 text-xs font-medium">{cr.title}</div>
                    <div className="flex items-center justify-between text-[10px] text-emerald-400">
                      <PlatformIconBadge platform={cr.platform} />
                      <span>{cr.scheduled_for ? cr.scheduled_for.slice(0, 10) : "Scheduled"}</span>
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Col 5: Posted */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span>Posted</span>
                </div>
                <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">
                  {postedDrafts.length}
                </span>
              </div>
              {postedDrafts.length === 0 ? (
                <div className="px-1 py-3 text-xs text-zinc-500">Nothing posted lately</div>
              ) : (
                postedDrafts.slice(0, 6).map((cr) => (
                  <button
                    key={cr.id}
                    type="button"
                    onClick={() => setTab("results")}
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/80 p-3 text-left space-y-2"
                  >
                    <div className="line-clamp-2 text-xs font-medium">{cr.title}</div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <PlatformIconBadge platform={cr.platform} />
                      <span>{cr.published_at?.slice(0, 10)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: IDEAS */}
      {tab === "ideas" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5 text-xs">
                {[
                  { id: "today", label: "Today" },
                  { id: "7d", label: "Last 7 days" },
                  { id: "all", label: "All" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setIdeaTimeFilter(f.id as any)}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      ideaTimeFilter === f.id ? "bg-zinc-900 dark:bg-indigo-600 text-white" : "text-zinc-500"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5 text-xs">
                {[
                  { id: "any", label: "Any" },
                  { id: "new", label: "New" },
                  { id: "picked", label: "Picked" },
                  { id: "written", label: "Written" },
                  { id: "dropped", label: "Dropped" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setIdeaStatusFilter(f.id as any)}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      ideaStatusFilter === f.id ? "bg-zinc-900 dark:bg-indigo-600 text-white" : "text-zinc-500"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <span className="text-xs text-zinc-500">{filteredIdeas.length} ideas</span>
            </div>

            <button
              type="button"
              onClick={() => api.generateSocialIdeas("", 6).then(loadState)}
              disabled={Boolean(busyMsg)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Sparkles className="h-3.5 w-3.5" /> Generate Fresh Ideas
            </button>
          </div>

          {filteredIdeas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-xs text-zinc-500 space-y-2">
              <p>No scored ideas match this filter yet.</p>
              <button
                type="button"
                onClick={() => api.generateSocialIdeas("", 6).then(loadState)}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                Generate Ideas Now
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredIdeas.map((idea) => {
                const isExp = expandedIdeaId === idea.id;
                return (
                  <div
                    key={idea.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 px-4 py-3.5 transition hover:border-indigo-500/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <ScoreRing score={idea.score} />
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                            {idea.title}
                          </div>
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold ${categoryPillClass(
                              idea.category
                            )}`}
                          >
                            {idea.category}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <span className="w-16 text-zinc-500">{idea.format}</span>
                        <div className="flex items-center gap-1 w-16">
                          {(idea.platforms || ["linkedin"]).map((p) => (
                            <PlatformIconBadge key={p} platform={p} />
                          ))}
                        </div>
                        <span className="w-28 truncate text-zinc-500">{idea.voice_name || "Company page"}</span>
                        <span className="inline-flex items-center gap-1 text-zinc-500 w-10">
                          <FileText className="h-3.5 w-3.5" /> {idea.slide_count || 1}
                        </span>

                        {idea.status === "written" && idea.draft_id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDraftId(idea.draft_id!);
                              setDraftShowFilter("all");
                              setTab("drafts");
                            }}
                            className="rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            Open draft
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={ideaFormatMap[idea.id] || (idea.format === "Video" ? "Video" : idea.format === "Image" ? "Image" : "Carousel")}
                              onChange={(e) => setIdeaFormatMap((p) => ({ ...p, [idea.id]: e.target.value as any }))}
                              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[11px]"
                              title="Select creative format when approved"
                            >
                              <option value="Image">Image</option>
                              <option value="Carousel">Carousel</option>
                              <option value="Video">Video</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleWriteIdea(idea)}
                              disabled={Boolean(busyMsg)}
                              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                            >
                              Approve &amp; Build
                            </button>
                            {idea.status !== "dropped" && (
                              <button
                                type="button"
                                onClick={() => handleDropIdea(idea.id)}
                                className="rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                Drop
                              </button>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setExpandedIdeaId(isExp ? null : idea.id)}
                          className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <ChevronDown className={`h-4 w-4 transition ${isExp ? "rotate-180" : ""}`} />
                        </button>
                      </div>
                    </div>

                    {isExp && (
                      <div className="mt-3 border-t border-zinc-200 dark:border-zinc-800 pt-3 text-xs text-zinc-500 space-y-1.5">
                        <p className="text-zinc-700 dark:text-zinc-300">{idea.summary}</p>
                        {idea.inspiration_label && (
                          <div>
                            <span className="font-semibold text-indigo-400">Inspiration source:</span> {idea.inspiration_label}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ADS (COMPETITOR AD INTELLIGENCE) */}
      {tab === "ads" && (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Running Now Bar Chart */}
            <div className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Running now</h2>
                <button
                  type="button"
                  onClick={handleScanCompetitors}
                  disabled={Boolean(busyMsg)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  <RefreshCw className="h-3 w-3" /> Scan Rivals&apos; Ads ({competitors.length})
                </button>
              </div>
              {runningByCompetitor.length === 0 ? (
                <div className="py-6 text-xs text-zinc-500">
                  No competitors configured yet. Add competitor names/IDs in{" "}
                  {onNavigateSettings ? (
                    <button type="button" onClick={onNavigateSettings} className="text-indigo-400 underline">
                      Settings → Social AI
                    </button>
                  ) : (
                    "Settings → Social AI"
                  )}{" "}
                  then click Scan Rivals&apos; Ads.
                </div>
              ) : (
                <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 text-xs">
                  {runningByCompetitor.map((row) => {
                    const maxVal = Math.max(1, runningByCompetitor[0]?.count || 1);
                    const pct = Math.max(row.count > 0 ? 6 : 0, Math.round((row.count / maxVal) * 100));
                    return (
                      <button
                        key={row.name}
                        type="button"
                        onClick={() => setAdCompFilter(adCompFilter === row.name ? "all" : row.name)}
                        className="flex items-center gap-2.5 text-left group"
                      >
                        <span className="w-28 truncate font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-indigo-400">
                          {row.name}
                        </span>
                        <div className="h-2 flex-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-8 text-right font-semibold text-zinc-600 dark:text-zinc-300">{row.count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right KPIs + Top Themes */}
            <div className="lg:col-span-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4">
                  <div className="text-xs text-zinc-500">New in 7 days</div>
                  <div className="mt-1 text-3xl font-bold text-emerald-500">
                    {competitorAds.filter((a) => a.status === "running").length}
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4">
                  <div className="text-xs text-zinc-500">Stopped in 7 days</div>
                  <div className="mt-1 text-3xl font-bold text-rose-500">
                    {competitorAds.filter((a) => a.status === "stopped").length}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4 space-y-2.5">
                <div className="text-xs font-medium text-zinc-500">Top themes</div>
                <div className="flex flex-wrap gap-1.5">
                  {topAdThemes.length === 0 ? (
                    <span className="text-xs text-zinc-500">Run Scan Rivals&apos; Ads to cluster winning ad themes.</span>
                  ) : (
                    topAdThemes.map((th) => (
                      <button
                        key={th.theme}
                        type="button"
                        onClick={() => setAdThemeFilter(adThemeFilter === th.theme ? null : th.theme)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          adThemeFilter === th.theme
                            ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                            : "border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        {th.theme} <span className="text-zinc-500">{th.count}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={adCompFilter}
                onChange={(e) => setAdCompFilter(e.target.value)}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
              >
                <option value="all">Competitors: All</option>
                {runningByCompetitor.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5">
                {[
                  { id: "all", label: "All" },
                  { id: "linkedin", label: `LinkedIn ${competitorAds.filter((a) => a.platform === "linkedin").length}` },
                  { id: "meta", label: `Meta ${competitorAds.filter((a) => a.platform === "meta").length}` },
                  { id: "google", label: `Google ${competitorAds.filter((a) => a.platform === "google").length}` },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setAdChannelFilter(c.id as any)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      adChannelFilter === c.id ? "bg-zinc-900 dark:bg-indigo-600 text-white" : "text-zinc-500"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5">
                {[
                  { id: "running", label: `Running ${competitorAds.filter((a) => a.status === "running").length}` },
                  { id: "stopped", label: `Stopped ${competitorAds.filter((a) => a.status === "stopped").length}` },
                  { id: "all", label: `All ${competitorAds.length}` },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setAdStatusFilter(s.id as any)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      adStatusFilter === s.id ? "bg-zinc-900 dark:bg-indigo-600 text-white" : "text-zinc-500"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <select
                value={adFormatFilter}
                onChange={(e) => setAdFormatFilter(e.target.value)}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
              >
                <option value="all">Format: All formats</option>
                <option value="image">Image</option>
                <option value="document">Document</option>
                <option value="video">Video</option>
              </select>
            </div>

            <select
              value={adSort}
              onChange={(e) => setAdSort(e.target.value as any)}
              className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs"
            >
              <option value="longest">Sort: Longest running</option>
              <option value="newest">Sort: Newest</option>
            </select>
          </div>

          {/* Ads Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredAds.map((ad) => (
              <div
                key={ad.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PlatformIconBadge platform={ad.platform} />
                      <span className="text-xs font-semibold">{ad.competitor_name}</span>
                    </div>
                    <span className="rounded-md border border-zinc-300 dark:border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-500">
                      {ad.format}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">{ad.headline}</div>
                  {ad.body && <p className="text-[11px] text-zinc-500 line-clamp-3">{ad.body}</p>}
                </div>
                <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-2.5 text-[11px]">
                  <span className="text-emerald-400 font-medium">Running {ad.running_days}d</span>
                  <div className="flex items-center gap-2">
                    {ad.source_url && (
                      <a href={ad.source_url} target="_blank" rel="noreferrer" className="text-zinc-400 hover:text-indigo-400">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleGenerateFromTopic(`Counter-angle to ${ad.competitor_name} ad: ${ad.headline}`, "linkedin", "carousel")}
                      className="font-semibold text-indigo-400 hover:underline"
                    >
                      Write Counter →
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: COMPETITOR POSTS & UPLOADED REFERENCES */}
      {tab === "posts" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={postCompFilter}
                onChange={(e) => setPostCompFilter(e.target.value)}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
              >
                <option value="all">Competitor: All competitors</option>
                {competitors.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5">
                {[
                  { id: "all", label: "All" },
                  { id: "linkedin", label: `LinkedIn ${competitorPosts.filter((p) => p.platform === "linkedin").length}` },
                  { id: "instagram", label: `Instagram ${competitorPosts.filter((p) => p.platform === "instagram").length}` },
                  { id: "facebook", label: `Facebook ${competitorPosts.filter((p) => p.platform === "facebook").length}` },
                  { id: "youtube", label: `YouTube ${competitorPosts.filter((p) => p.platform === "youtube").length}` },
                  { id: "references", label: `Uploaded Refs ${references.length}` },
                ].map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => setPostPlatformFilter(pf.id as any)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      postPlatformFilter === pf.id ? "bg-zinc-900 dark:bg-indigo-600 text-white" : "text-zinc-500"
                    }`}
                  >
                    {pf.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={postSort}
                onChange={(e) => setPostSort(e.target.value as any)}
                className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
              >
                <option value="newest">Sort: Newest first</option>
                <option value="likes">Sort: Most engaged</option>
              </select>
              <button
                type="button"
                onClick={handleScanCompetitors}
                disabled={Boolean(busyMsg)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Scan Competitors
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Uploaded Reference Creatives & Videos shown when All or Uploaded Refs selected */}
            {(postPlatformFilter === "all" || postPlatformFilter === "references") &&
              references.map((ref) => (
                <div
                  key={ref.id}
                  className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-zinc-900/75 p-3.5 flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-400">
                        {ref.media_type === "video" ? <Video className="h-3.5 w-3.5" /> : <Palette className="h-3.5 w-3.5" />}
                        {ref.competitor_name || "Reference Upload"}
                      </span>
                      <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-300">
                        {ref.media_type.toUpperCase()} REF
                      </span>
                    </div>
                    <div className="aspect-video overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 flex items-center justify-center">
                      {ref.media_type === "video" ? (
                        <video src={ref.media_url} controls className="h-full w-full object-cover" />
                      ) : (
                        <img src={ref.media_url} alt={ref.title} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="text-xs font-semibold line-clamp-2">{ref.title}</div>
                    {ref.extracted_dna?.hook_pattern && (
                      <p className="text-[11px] text-zinc-500 line-clamp-2">{ref.extracted_dna.hook_pattern}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewRefModal(ref)}
                      className="text-indigo-400 font-medium hover:underline"
                    >
                      Inspect DNA
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleGenerateFromTopic(
                          `Emulate reference creative '${ref.title}': ${ref.notes || ref.extracted_dna?.hook_pattern || ""}`,
                          ref.media_type === "video" ? "instagram" : "linkedin",
                          ref.media_type === "video" ? "reel_script" : "carousel"
                        )
                      }
                      className="font-semibold text-emerald-400 hover:underline"
                    >
                      Model Draft →
                    </button>
                  </div>
                </div>
              ))}

            {filteredCompPosts.map((cp) => (
              <div
                key={cp.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-3.5 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-semibold">
                      <PlatformIconBadge platform={cp.platform} />
                      <span>{cp.competitor_name}</span>
                    </div>
                    <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-500">
                      {cp.published_label}
                    </span>
                  </div>

                  <div className="relative aspect-video overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 flex items-center justify-center">
                    {cp.thumbnail_url ? (
                      <img src={cp.thumbnail_url} alt={cp.title} className="h-full w-full object-cover opacity-85" />
                    ) : (
                      <div className="px-4 text-center text-[11px] text-zinc-400 line-clamp-3">{cp.hook_summary || cp.title}</div>
                    )}
                    {cp.media_type === "video" && (
                      <a
                        href={cp.url}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute flex h-11 w-11 items-center justify-center rounded-full bg-zinc-900/80 text-white border border-white/20 hover:bg-indigo-600"
                      >
                        <Play className="h-4 w-4 fill-white ml-0.5" />
                      </a>
                    )}
                  </div>

                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">{cp.title}</div>
                </div>

                <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-zinc-500">{cp.engagement_label}</span>
                    <a href={cp.url} target="_blank" rel="noreferrer" className="font-medium text-indigo-400 hover:underline">
                      Open post
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateFromTopic(`Fresh take inspired by ${cp.competitor_name}: ${cp.title}`, "linkedin", "carousel")}
                      className="text-emerald-400 font-semibold hover:underline"
                    >
                      Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => api.hideCompetitorPost(cp.id, true).then(loadState)}
                      className="rounded border border-zinc-300 dark:border-zinc-700 px-2 py-0.5 text-zinc-500 hover:text-zinc-200"
                    >
                      Hide
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: DRAFTS (3-COLUMN MASTER-DETAIL APPROVAL WORKSPACE) */}
      {tab === "drafts" && (
        <div className="space-y-4">
          {/* Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { id: "waiting", label: `Waiting ${waitingDrafts.length}` },
                { id: "approved", label: `Approved ${approvedDrafts.length}` },
                { id: "posted", label: `Posted ${postedDrafts.length}` },
                { id: "rejected", label: `Rejected ${rejectedDrafts.length}` },
                { id: "all", label: `All ${allNonDeletedDrafts.length}` },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraftShowFilter(st.id as any)}
                  className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
                    draftShowFilter === st.id
                      ? "bg-zinc-900 dark:bg-indigo-600 text-white"
                      : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyMsg)}
                onClick={() => handleRunSocialPipeline("linkedin", "carousel")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" /> 14-Agent Run
              </button>
              <button
                type="button"
                onClick={() => handleGenerateFromTopic(goals?.niche || "Growth Strategy", "linkedin", "carousel")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Sparkles className="h-3.5 w-3.5" /> + New Draft
              </button>
            </div>
          </div>

          {!activeDraft ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center text-xs text-zinc-500">
              No drafts in this status bucket yet. Click <span className="font-semibold text-indigo-400">Ask for an idea</span> or{" "}
              <span className="font-semibold text-indigo-400">+ New Draft</span> to create one.
            </div>
          ) : (
            (() => {
              const cr = activeDraft;
              const ed = editMap[cr.id] || { h1: cr.hook_line_1, h2: cr.hook_line_2, caption: cr.caption };
              const kit = cr.production_kit;
              const slides = kit?.carousel_slides || [];
              const activeTheme: CarouselTheme = themeMap[cr.id] || kit?.design_theme || "dark_editorial";
              const studioView =
                studioTabMap[cr.id] ||
                (cr.format === "reel_script" || cr.format === "video"
                  ? "video"
                  : cr.format === "infographic" || cr.format === "image"
                    ? "image"
                    : "preview");
              const htmlOverrides = htmlOverrideMap[cr.id] || {};
              const imageHtml = htmlOverrides.image_html || kit?.image_html || "";
              const carouselHtml = htmlOverrides.carousel_html || kit?.carousel_html || "";
              const videoHtml = htmlOverrides.video_html || kit?.video_html || "";
              const hooks = cr.hooks?.length ? cr.hooks : [cr.hook_line_1, cr.hook_line_2].filter(Boolean);
              const isEditing = editingDraftId === cr.id;

              return (
                <div className="grid gap-4 lg:grid-cols-12 items-start">
                  {/* LEFT COLUMN: DRAFTS LIST */}
                  <div className="lg:col-span-3 space-y-2.5 max-h-[820px] overflow-y-auto pr-1">
                    {filteredDrafts.map((item) => {
                      const sel = item.id === cr.id;
                      const dotColor =
                        item.status === "scheduled"
                          ? "text-emerald-400"
                          : item.status === "published"
                            ? "text-indigo-400"
                            : item.status === "rejected"
                              ? "text-rose-400"
                              : "text-amber-400";
                      const stLabel =
                        item.status === "pending_approval"
                          ? "Not approved"
                          : item.status === "scheduled"
                            ? "Approved"
                            : item.status === "published"
                              ? "Posted"
                              : item.status;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedDraftId(item.id)}
                          className={`w-full rounded-2xl border p-3.5 text-left transition space-y-2 ${
                            sel
                              ? "border-indigo-500 bg-indigo-500/10 shadow-sm"
                              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 hover:border-zinc-400 dark:hover:border-zinc-700"
                          }`}
                        >
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2">{item.title}</div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <PlatformIconBadge platform={item.platform} />
                            <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-zinc-500">
                              {item.source_mode || "Automatic"}
                            </span>
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-400">
                              {item.viral_score}
                            </span>
                          </div>
                          <div className={`text-[11px] font-medium ${dotColor}`}>● {stLabel}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* CENTER COLUMN: SOCIAL PREVIEW + SLIDES + ACTIONS */}
                  <div className="lg:col-span-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-5 space-y-4">
                    {/* Native Social Author Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {effectiveLogoUrl ? (
                          <img
                            src={effectiveLogoUrl}
                            alt={goals?.brand_name || "Brand"}
                            className="h-10 w-10 rounded-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 object-contain p-1"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                            {brandInitials}
                          </div>
                        )}
                        <div>
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {goals?.brand_name || "Reach Brand"}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {cr.voice_name || "Company page"} · {new Date(cr.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingDraftId(isEditing ? null : cr.id)}
                          className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          {isEditing ? "Done editing" : "Edit Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(`cap_${cr.id}`, ed.caption)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px]"
                        >
                          {copiedId === `cap_${cr.id}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          Copy
                        </button>
                      </div>
                    </div>

                    {/* Caption Body */}
                    {isEditing ? (
                      <textarea
                        rows={10}
                        value={ed.caption}
                        onChange={(e) => setEditMap((p) => ({ ...p, [cr.id]: { ...ed, caption: e.target.value } }))}
                        className="w-full rounded-xl border border-indigo-500/40 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs leading-relaxed outline-none"
                      />
                    ) : (
                      <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                        {ed.caption}
                      </div>
                    )}

                    {/* Carousel Slide Strip / HTML5 Studio / Motion Video Switcher */}
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 p-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              setStudioTabMap((p) => ({ ...p, [cr.id]: "image" }));
                              if (!imageHtml || /\/api\/social-ai\/references\/media/i.test(imageHtml)) {
                                const rendered = await api.renderCreativeHtml(cr, activeTheme, goalsForRender).catch(() => null);
                                if (rendered) setHtmlOverrideMap((p) => ({ ...p, [cr.id]: rendered }));
                              }
                            }}
                            className={`rounded-lg px-2.5 py-1 font-medium ${studioView === "image" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                          >
                            Image Graphic
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudioTabMap((p) => ({ ...p, [cr.id]: "preview" }))}
                            className={`rounded-lg px-2.5 py-1 font-medium ${studioView === "preview" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                          >
                            Carousel Slides ({slides.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudioTabMap((p) => ({ ...p, [cr.id]: "html" }))}
                            className={`rounded-lg px-2.5 py-1 font-medium ${studioView === "html" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                          >
                            Interactive HTML Deck
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudioTabMap((p) => ({ ...p, [cr.id]: "video" }))}
                            className={`rounded-lg px-2.5 py-1 font-medium ${studioView === "video" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                          >
                            Motion Reel ({kit?.video_script?.duration_seconds || 45}s)
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={activeTheme}
                            onChange={async (e) => {
                              const th = e.target.value as CarouselTheme;
                              setThemeMap((p) => ({ ...p, [cr.id]: th }));
                              const rendered = await api.renderCreativeHtml(cr, th, goalsForRender).catch(() => null);
                              if (rendered) {
                                setHtmlOverrideMap((p) => ({ ...p, [cr.id]: rendered }));
                              }
                            }}
                            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[10px]"
                          >
                            <option value="dark_editorial">Dark Editorial</option>
                            <option value="indigo_obsidian">Indigo Obsidian</option>
                            <option value="warm_editorial">Warm Editorial</option>
                            <option value="emerald_terminal">Emerald Terminal</option>
                          </select>
                        </div>
                      </div>

                      {studioView === "image" && (
                        <div className="space-y-2.5">
                          {imageHtml ? (
                            <iframe
                              title={`image-${cr.id}`}
                              srcDoc={imageHtml}
                              className="h-[460px] w-full rounded-xl border border-zinc-800 bg-zinc-950"
                              sandbox="allow-scripts"
                            />
                          ) : (
                            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                              Click &quot;Rebuild AI Kit&quot; or switch themes above to preview the branded Image Graphic.
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => downloadGraphicPng(cr, effectiveLogoUrl || undefined)}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              <Download className="h-3.5 w-3.5" /> Download Image PNG (1080×1350)
                            </button>
                            {imageHtml && (
                              <button
                                type="button"
                                onClick={() => downloadHtmlFile(`${cr.platform}-image-${cr.id}.html`, imageHtml)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium"
                              >
                                <Download className="h-3.5 w-3.5" /> HTML
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {studioView === "preview" && slides.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="flex gap-3 overflow-x-auto pb-1">
                            {slides.map((sl, sIdx) => (
                              <div
                                key={sIdx}
                                className="w-56 shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-950 to-indigo-950/60 p-4 text-zinc-100 flex flex-col justify-between min-h-[250px]"
                              >
                                <div className="space-y-2">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                                    {sl.kicker}
                                  </div>
                                  <div className="text-sm font-bold leading-snug">{sl.headline}</div>
                                  <p className="text-[11px] text-zinc-300 leading-relaxed">{sl.body}</p>
                                </div>
                                <div className="flex items-center justify-between pt-3 text-[10px] text-zinc-400 border-t border-white/10">
                                  <span>{goals?.brand_name}</span>
                                  <span>
                                    {sIdx + 1}/{slides.length}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => slides.forEach((_, sIdx) => downloadCarouselSlidePng(cr, sIdx, activeTheme, effectiveLogoUrl || undefined))}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            <Download className="h-3.5 w-3.5" /> Download all slides ({slides.length} PNGs)
                          </button>
                        </div>
                      )}

                      {studioView === "html" && carouselHtml && (
                        <div className="space-y-2">
                          <iframe
                            title={`carousel-${cr.id}`}
                            srcDoc={carouselHtml}
                            className="h-[460px] w-full rounded-xl border border-zinc-800 bg-zinc-950"
                            sandbox="allow-scripts"
                          />
                          <button
                            type="button"
                            onClick={() => downloadHtmlFile(`${cr.platform}-carousel-${cr.id}.html`, carouselHtml)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-[11px] text-zinc-300"
                          >
                            <Download className="h-3 w-3" /> Export Interactive HTML5 Deck
                          </button>
                        </div>
                      )}

                      {studioView === "video" && videoHtml && (
                        <div className="space-y-2">
                          <iframe
                            title={`video-${cr.id}`}
                            srcDoc={videoHtml}
                            className="h-[520px] w-full rounded-xl border border-zinc-800 bg-zinc-950"
                            sandbox="allow-scripts"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={videoExporting}
                              onClick={async () => {
                                setVideoExporting(true);
                                setError(null);
                                try {
                                  await downloadMotionReelVideo(cr, goalsForRender, activeTheme, effectiveLogoUrl || undefined);
                                } catch (e: any) {
                                  setError(e?.message || "Failed to export video.");
                                } finally {
                                  setVideoExporting(false);
                                }
                              }}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              {videoExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                              {videoExporting ? "Rendering 1080×1920 Reel..." : "Download Reel Video (1080×1920 .webm)"}
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadHtmlFile(`${cr.platform}-reel-${cr.id}.html`, videoHtml)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 px-3 py-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                            >
                              <Download className="h-3 w-3" /> HTML Reel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Social Actions Footer + First Comment */}
                    <div className="flex items-center justify-around border-y border-zinc-200 dark:border-zinc-800 py-2 text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1.5"><ThumbsUp className="h-3.5 w-3.5" /> Like</span>
                      <span className="inline-flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> Comment</span>
                      <span className="inline-flex items-center gap-1.5"><Share2 className="h-3.5 w-3.5" /> Share</span>
                    </div>

                    {cr.pinned_comment && (
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs space-y-1">
                        <div className="text-[11px] font-semibold text-zinc-500">First comment</div>
                        <p className="text-zinc-800 dark:text-zinc-200">{cr.pinned_comment}</p>
                      </div>
                    )}

                    {/* Primary Approval & Publish Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleCreativeAction(cr, "approve_schedule")}
                          disabled={Boolean(busyMsg)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Schedule
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCreativeAction(cr, "post_now")}
                          disabled={Boolean(busyMsg)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                        >
                          <Send className="h-3.5 w-3.5" /> Post Now
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCreativeAction(cr, "build_kit")}
                          disabled={Boolean(busyMsg)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Rebuild AI Kit
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCreativeAction(cr, "reject")}
                        disabled={Boolean(busyMsg)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>

                  {/* RIGHT COLUMN: QUALITY SCORE, SELECTABLE HOOKS, PROOF, NEEDS CHECKING */}
                  <div className="lg:col-span-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4 space-y-4">
                    {/* Quality Score */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                        <span>Quality score</span>
                        <button type="button" onClick={() => setShowQualityTip((s) => !s)} className="text-zinc-400 hover:text-indigo-400">
                          <Info className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">{cr.viral_score}</span>
                        <div className="h-2 flex-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${cr.viral_score}%` }} />
                        </div>
                      </div>
                      {showQualityTip && (
                        <div className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-[10px] text-zinc-400">
                          Hook: {cr.score_breakdown?.hook_strength ?? 9}/10 · Voice: {cr.score_breakdown?.founder_voice ?? 9}/10 · Value: {cr.score_breakdown?.value_density ?? 9}/10 · Shareability: {cr.score_breakdown?.shareability ?? 9}/10
                        </div>
                      )}
                    </div>

                    {/* Selectable Hooks */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">Hooks</div>
                      <div className="space-y-2">
                        {hooks.map((hk, hIdx) => {
                          const isCurHook = ed.h1 === hk || ed.caption.startsWith(hk);
                          return (
                            <button
                              key={hIdx}
                              type="button"
                              onClick={() => handleSelectHook(cr, hk)}
                              className={`flex w-full items-start gap-2 rounded-xl border p-2.5 text-left text-xs transition ${
                                isCurHook
                                  ? "border-indigo-500 bg-indigo-500/10 text-zinc-900 dark:text-zinc-100"
                                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/40"
                              }`}
                            >
                              {isCurHook && <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-indigo-400" />}
                              <span className="leading-snug">{hk}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Proof Section */}
                    <div className="space-y-1.5 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                      <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">Proof</div>
                      {(cr.proof_notes?.length ? cr.proof_notes : [{ text: cr.trend_topic || goals?.brand_name || "Brand proof", url: cr.trend_source_url || "" }]).map((pr, idx) => (
                        <div key={idx} className="text-[11px] leading-relaxed text-emerald-500 dark:text-emerald-400">
                          {pr.url ? (
                            <a href={pr.url} target="_blank" rel="noreferrer" className="hover:underline">
                              {pr.text}
                            </a>
                          ) : (
                            <span>{pr.text}</span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Automated Verification / Needs Checking Callout */}
                    {(() => {
                      const valIssues = ((cr as any).validation?.issues as string[] | undefined) || [];
                      const valWarnings = ((cr as any).validation?.warnings as string[] | undefined) || [];
                      const rawNc = String(cr.needs_checking || "").trim();
                      const isGenericBoilerplate =
                        /^Confirm factual claims for .+ before publishing\.?$/i.test(rawNc) ||
                        /^Verify any external stat, benchmark, or customer scenario cited for .+ before publishing\.?$/i.test(rawNc) ||
                        /^Verify any dates, cited statistics, or benchmark claims/i.test(rawNc);
                      const items = [...valIssues, ...valWarnings];
                      const specificText = !isGenericBoilerplate && rawNc && !items.length ? rawNc : "";

                      if (items.length > 0 || specificText) {
                        return (
                          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5">
                            <div className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                              <AlertTriangle className="h-3.5 w-3.5" /> Needs checking
                            </div>
                            {items.length > 0 ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] leading-relaxed text-amber-200/90">
                                {items.map((msg, idx) => (
                                  <li key={idx}>{msg}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-[11px] leading-relaxed text-amber-200/90">{specificText}</p>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1">
                          <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Checks passed
                          </div>
                          <p className="text-[11px] leading-relaxed text-emerald-200/90">
                            Platform limits, brand consistency, and automated claim scans passed with no unverified statistics or issues flagged.
                          </p>
                        </div>
                      );
                    })()}

                    {/* 14-Agent Pipeline Trace & 8-Dimension QA Report */}
                    {(cr.qa_report || cr.pipeline_trace?.length || cr.content_hash) && (
                      <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-indigo-300 flex items-center gap-1.5">
                            <Rocket className="h-3.5 w-3.5" /> 14-Agent QA Report
                          </span>
                          {cr.qa_report && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                cr.qa_report.total_score >= (cr.qa_report.threshold || 85)
                                  ? "bg-emerald-500/15 text-emerald-400"
                                  : "bg-amber-500/15 text-amber-400"
                              }`}
                            >
                              {cr.qa_report.total_score}/100 (min {cr.qa_report.threshold || 85})
                            </span>
                          )}
                        </div>

                        {cr.qa_report?.breakdown && (
                          <div className="grid grid-cols-2 gap-1 text-[10px] text-zinc-300">
                            <div>Relevance: <strong>{cr.qa_report.breakdown.strategic_relevance}/15</strong></div>
                            <div>Originality: <strong>{cr.qa_report.breakdown.originality}/15</strong></div>
                            <div>Usefulness: <strong>{cr.qa_report.breakdown.usefulness}/15</strong></div>
                            <div>Factual: <strong>{cr.qa_report.breakdown.factual_reliability}/15</strong></div>
                            <div>Brand voice: <strong>{cr.qa_report.breakdown.brand_voice}/10</strong></div>
                            <div>Creative: <strong>{cr.qa_report.breakdown.creative_quality}/15</strong></div>
                            <div>Platform fit: <strong>{cr.qa_report.breakdown.platform_fit}/10</strong></div>
                            <div>Accessibility: <strong>{cr.qa_report.breakdown.accessibility}/5</strong></div>
                          </div>
                        )}

                        {cr.qa_report?.gates && cr.qa_report.gates.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {cr.qa_report.gates.map((g, idx) => (
                              <span
                                key={idx}
                                title={g.note}
                                className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                                  g.passed ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"
                                }`}
                              >
                                {g.passed ? "✓" : "×"} {g.gate}
                              </span>
                            ))}
                          </div>
                        )}

                        {cr.search_keywords && cr.search_keywords.length > 0 && (
                          <div className="text-[10px] text-zinc-400">
                            <span className="font-semibold text-zinc-300">Keywords:</span> {cr.search_keywords.join(", ")}
                          </div>
                        )}
                        {cr.alt_text && (
                          <div className="text-[10px] text-zinc-400">
                            <span className="font-semibold text-zinc-300">Alt text:</span> {cr.alt_text}
                          </div>
                        )}
                        {cr.content_hash && (
                          <div className="font-mono text-[9.5px] text-zinc-500">
                            Hash: {cr.content_hash.slice(0, 16)}
                          </div>
                        )}

                        {cr.pipeline_trace && cr.pipeline_trace.length > 0 && (
                          <details className="pt-1 border-t border-indigo-500/20">
                            <summary className="cursor-pointer font-semibold text-indigo-300">
                              Pipeline trace ({cr.pipeline_trace.length} stages)
                            </summary>
                            <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto pr-1 text-[10px]">
                              {cr.pipeline_trace.map((st, idx) => (
                                <div key={idx} className="flex items-start justify-between gap-2 text-zinc-400">
                                  <span className="truncate font-mono text-zinc-200">{st.stage}</span>
                                  <span className="shrink-0 text-emerald-400">{st.status}</span>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* TAB 6: CALENDAR */}
      {tab === "calendar" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalOffsetWeeks((w) => w - 1)}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-1.5 font-semibold">
                {calendarDays[0]?.fullLabel} to {calendarDays[13]?.fullLabel}
              </span>
              <button
                type="button"
                onClick={() => setCalOffsetWeeks((w) => w + 1)}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-amber-400" /> Draft</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Approved</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Posted</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-zinc-500">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {calendarDays.map((day) => {
              const itemsForDay = creatives.filter(
                (c) =>
                  c.status !== "rejected" &&
                  ((c.scheduled_for || "").slice(0, 10) === day.iso || (c.published_at || "").slice(0, 10) === day.iso)
              );
              const isSelected = selectedCalDate === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedCalDate(day.iso)}
                  className={`min-h-[110px] rounded-2xl border p-2.5 text-left flex flex-col justify-between transition ${
                    day.isToday
                      ? "border-indigo-500/60 bg-indigo-500/10"
                      : isSelected
                        ? "border-indigo-400 bg-white dark:bg-zinc-900"
                        : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/65"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-semibold ${
                        day.isToday ? "rounded-full bg-indigo-600 px-2 py-0.5 text-white text-[10px]" : "text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      {day.dayLabel}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {itemsForDay.slice(0, 3).map((cr) => (
                      <div
                        key={cr.id}
                        className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          cr.status === "published"
                            ? "bg-indigo-500/20 text-indigo-300"
                            : cr.status === "scheduled"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {cr.title}
                      </div>
                    ))}
                    {itemsForDay.length > 3 && <div className="text-[10px] text-zinc-500">+{itemsForDay.length - 3} more</div>}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Not Scheduled Tray */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                Not scheduled (click any chip to Approve &amp; Schedule on {selectedCalDate})
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {waitingDrafts.map((cr) => (
                <button
                  key={cr.id}
                  type="button"
                  onClick={() => handleCreativeAction(cr, "approve_schedule", `${selectedCalDate}T09:00:00Z`)}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs hover:border-indigo-500"
                >
                  <PlatformIconBadge platform={cr.platform} />
                  <span className="max-w-[260px] truncate">{cr.title}</span>
                </button>
              ))}
              {waitingDrafts.length === 0 && <span className="text-xs text-zinc-500">All drafts are scheduled!</span>}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: RESULTS */}
      {tab === "results" && (
        <div className="space-y-4">
          {postedDrafts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 py-16 text-center space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
                <Bot className="h-6 w-6" />
              </div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">No posts marked as posted yet.</div>
              <p className="text-xs text-zinc-500 max-w-md">
                Once drafts are published via your connected channel or marked as posted from the Drafts tab, live delivery logs and results appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {postedDrafts.map((cr) => (
                <div key={cr.id} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold">
                      <PlatformIconBadge platform={cr.platform} />
                      <span>{cr.title}</span>
                    </div>
                    <span className="text-[11px] text-emerald-400">{cr.published_at?.slice(0, 10)}</span>
                  </div>
                  <p className="text-zinc-500 line-clamp-2">{cr.caption}</p>
                  {cr.publish_result && <div className="text-[11px] text-indigo-400">{cr.publish_result}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: GOALS & CHANNELS */}
      {tab === "goals" && (
        <form
          onSubmit={handleSaveGoals}
          className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/75 p-6 space-y-5 text-xs"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between font-medium">
                <span>Monthly Followers Goal</span>
                <span>
                  {goals?.current_followers?.toLocaleString() || 0} / {goals?.monthly_followers_goal?.toLocaleString() || "10,000"} ({followerPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full bg-indigo-500" style={{ width: `${followerPct}%` }} />
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between font-medium">
                <span>Monthly Reach Goal</span>
                <span>
                  {goals?.current_reach?.toLocaleString() || 0} / {goals?.monthly_reach_goal?.toLocaleString() || "250,000"} ({reachPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${reachPct}%` }} />
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-zinc-500">Brand Name</label>
              <input
                value={goalsDraft.brand_name || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, brand_name: e.target.value }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-500">Primary Niche</label>
              <input
                value={goalsDraft.niche || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, niche: e.target.value }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-500">Timezone (Peak Slot Optimizer)</label>
              <input
                value={goalsDraft.timezone || "Asia/Kolkata"}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, timezone: e.target.value }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-zinc-500">Monthly Followers Goal</label>
              <input
                type="number"
                value={goalsDraft.monthly_followers_goal ?? 10000}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, monthly_followers_goal: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-500">Current Followers</label>
              <input
                type="number"
                value={goalsDraft.current_followers ?? 0}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, current_followers: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-zinc-500">Monthly Reach Goal</label>
              <input
                type="number"
                value={goalsDraft.monthly_reach_goal ?? 250000}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, monthly_reach_goal: Number(e.target.value) }))}
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-2 w-full">
                <input
                  type="checkbox"
                  checked={Boolean(goalsDraft.autopilot_enabled)}
                  onChange={(e) => setGoalsDraft((g) => ({ ...g, autopilot_enabled: e.target.checked }))}
                  className="accent-indigo-500"
                />
                <span className="font-medium text-emerald-400">24/7 Trend &amp; Publish Autopilot</span>
              </label>
            </div>
          </div>

          <div className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <div className="font-semibold flex items-center gap-2">
              <Rocket className="h-4 w-4 text-emerald-400" />
              Auto-Publishing Connections
            </div>
            <InstagramOAuthPanel returnTab="social-ai" onStatusChange={() => loadState()} />
            <div className="grid gap-3 md:grid-cols-3">
              <input
                value={goalsDraft.publisher_webhook_url || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, publisher_webhook_url: e.target.value }))}
                placeholder="Social Publisher Webhook URL (n8n/Make/Zapier/Buffer)"
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
              <input
                value={goalsDraft.linkedin_author_urn || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, linkedin_author_urn: e.target.value }))}
                placeholder="LinkedIn Author URN (urn:li:person:...)"
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
              <input
                type="password"
                value={goalsDraft.linkedin_access_token || ""}
                onChange={(e) => setGoalsDraft((g) => ({ ...g, linkedin_access_token: e.target.value }))}
                placeholder={goals?.linkedin_token_configured ? "LinkedIn Token Saved" : "LinkedIn OAuth Access Token"}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {onNavigateSettings && (
              <button type="button" onClick={onNavigateSettings} className="text-indigo-400 hover:underline font-medium">
                Configure Unlimited Competitors &amp; Upload Reference Videos/Creatives in Settings →
              </button>
            )}
            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 font-semibold text-white hover:bg-indigo-500"
            >
              <Save className="h-4 w-4" /> Save Goals &amp; Connections
            </button>
          </div>
        </form>
      )}

      {/* Reference Inspection Modal */}
      {previewRefModal && "media_url" in previewRefModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-700 bg-zinc-900 p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-100">{previewRefModal.title}</div>
              <button type="button" onClick={() => setPreviewRefModal(null)} className="text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 flex items-center justify-center">
              {previewRefModal.media_type === "video" ? (
                <video src={previewRefModal.media_url} controls className="max-h-80 w-full" />
              ) : (
                <img src={previewRefModal.media_url} alt={previewRefModal.title} className="max-h-80 object-contain" />
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <div>
                <div className="text-[10px] font-semibold uppercase text-indigo-400">Hook Pattern</div>
                <p className="mt-0.5 text-zinc-300">{previewRefModal.extracted_dna?.hook_pattern || "-"}</p>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase text-emerald-400">Visual &amp; Pacing DNA</div>
                <p className="mt-0.5 text-zinc-300">{previewRefModal.extracted_dna?.visual_style || previewRefModal.extracted_dna?.pacing_notes || "-"}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Brand Modal */}
      {brandModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-100">Add Brand &amp; 200-Word Brand Overview</div>
              <button type="button" onClick={() => setBrandModalOpen(false)} className="text-zinc-400 hover:text-zinc-200">✕</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                placeholder="Brand Name"
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
              <input
                value={newBrandNiche}
                onChange={(e) => setNewBrandNiche(e.target.value)}
                placeholder="Niche / Industry"
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
            </div>
            <select
              value={newBrandStage}
              onChange={(e) => setNewBrandStage(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="Early-Stage Startup">Early-Stage Startup (0–1 Phase)</option>
              <option value="Bootstrapped SaaS / Agency">Bootstrapped SaaS / Agency</option>
              <option value="D2C Brand">D2C Consumer Brand</option>
              <option value="Personal Brand / Solo Founder">Solo Founder / Consultant</option>
            </select>
            <div>
              <div className="mb-1 flex justify-between text-zinc-400">
                <span>Brand Overview (Max 200 words)</span>
                <span>{newBrandOverview.trim() ? newBrandOverview.trim().split(/\s+/).length : 0} / 200 words</span>
              </div>
              <textarea
                rows={4}
                value={newBrandOverview}
                onChange={(e) => {
                  const txt = e.target.value;
                  const words = txt.trim().split(/\s+/).filter(Boolean);
                  setNewBrandOverview(words.length > 200 ? words.slice(0, 200).join(" ") : txt);
                }}
                placeholder="Describe who you serve, what problem you fix, and your real edge..."
                className="w-full rounded-lg border border-indigo-500/40 bg-zinc-950 p-3 text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBrandModalOpen(false)} className="rounded-xl border border-zinc-700 px-4 py-2 text-zinc-300">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newBrandName.trim()) return;
                  setBrandModalOpen(false);
                  setBusyMsg("Saving & analyzing brand overview...");
                  try {
                    const created = await api.upsertSocialBrand({
                      brand_name: newBrandName.trim(),
                      niche: newBrandNiche.trim() || "AI & Growth",
                      brand_stage: newBrandStage,
                      brand_overview: newBrandOverview.trim(),
                      activate: true,
                    });
                    await api.analyzeSocialBrand({ brand_id: created.brand.id, brand_overview: newBrandOverview.trim() });
                    setNewBrandName("");
                    setNewBrandNiche("");
                    setNewBrandOverview("");
                    await loadState();
                  } finally {
                    setBusyMsg(null);
                  }
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                Save &amp; Analyze Brand
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
