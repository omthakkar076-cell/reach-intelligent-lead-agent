import React from "react";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  History,
  LayoutDashboard,
  Plug,
  Radar,
  Search,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import type { NavSection } from "../types";

const PRIMARY_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, accent: "from-indigo-500/25 to-violet-500/20" },
  { id: "lead-scraper", label: "Lead Scraper", icon: Target, accent: "from-cyan-500/25 to-indigo-500/20" },
  { id: "social-ai", label: "Social AI", icon: TrendingUp, accent: "from-fuchsia-500/25 to-violet-500/20" },
  { id: "seo-ai", label: "SEO AI", icon: Search, accent: "from-emerald-500/25 to-cyan-500/20" },
  { id: "performance-ai", label: "Performance AI", icon: BarChart3, accent: "from-cyan-500/25 to-fuchsia-500/20" },
  { id: "competitor-research", label: "Competitor Research", icon: Radar, accent: "from-amber-500/25 to-indigo-500/20" },
];

const SECONDARY_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "history", label: "Research History", icon: History },
  { id: "reports", label: "Saved Reports", icon: FileText },
  { id: "channels", label: "Channel Connections", icon: Plug },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  active,
  onSelect,
  collapsed,
  onToggleCollapse,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  hasFullAccountAccess?: boolean;
}) {
  const renderNavBtn = (item: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accent?: string;
  }) => {
    const Icon = item.icon;
    const isActive = active === item.id;
    return (
      <button
        key={item.id}
        onClick={() => onSelect(item.id)}
        title={collapsed ? item.label : undefined}
        className={`group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-all duration-200 ${
          isActive
            ? "bg-gradient-to-r from-indigo-500/20 via-violet-500/12 to-transparent text-zinc-950 ring-1 ring-indigo-500/35 shadow-[0_8px_24px_-12px_rgba(99,102,241,0.55)] dark:text-white"
            : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-100"
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-cyan-400 via-indigo-500 to-violet-500 shadow-[0_0_12px_rgba(99,102,241,0.9)]" />
        )}
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-all duration-200 ${
            isActive
              ? `bg-gradient-to-br ${item.accent || "from-indigo-500/25 to-violet-500/20"} text-indigo-500 ring-1 ring-indigo-400/40 dark:text-indigo-200`
              : "bg-zinc-100 text-zinc-400 group-hover:scale-105 group-hover:text-indigo-500 dark:bg-white/[0.04] dark:text-zinc-500 dark:group-hover:text-indigo-300"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        {!collapsed && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  return (
    <aside
      className={`sticky top-0 z-20 flex h-screen shrink-0 flex-col border-r border-zinc-200/70 bg-white/80 backdrop-blur-2xl transition-all duration-300 dark:border-white/[0.06] dark:bg-zinc-950/80 ${
        collapsed ? "w-[70px]" : "w-64"
      }`}
    >
      <div className="flex items-center justify-between border-b border-zinc-200/70 px-3.5 py-3.5 dark:border-white/[0.06]">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="live-halo flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/30">
            <Compass className="h-4.5 w-4.5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-bold tracking-tight text-zinc-950 dark:text-white">
                Reach Intelligence
              </div>
              <div className="flex items-center gap-1 truncate text-[10px] font-medium text-indigo-500 dark:text-indigo-300/80">
                <Sparkles className="h-2.5 w-2.5" />
                AI Growth OS · 2027
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-2.5 py-4">
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              AI Studio
            </div>
          )}
          {PRIMARY_ITEMS.map(renderNavBtn)}
        </div>

        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              Workspace
            </div>
          )}
          {SECONDARY_ITEMS.map(renderNavBtn)}
        </div>
      </nav>

      {!collapsed && (
        <div className="m-3 rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-500/10 via-violet-500/5 to-cyan-500/10 p-3.5 text-[11px] backdrop-blur-md">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            Research Anything.
          </div>
          <div className="mt-1 text-zinc-500 dark:text-zinc-400">
            Leads, competitors, SEO & viral content in one studio.
          </div>
        </div>
      )}
    </aside>
  );
}
