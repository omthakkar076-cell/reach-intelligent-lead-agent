import React from "react";
import {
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

const PRIMARY_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "lead-scraper", label: "Lead Scraper", icon: Target },
  { id: "social-ai", label: "Social AI", icon: TrendingUp },
  { id: "seo-ai", label: "SEO AI", icon: Search },
  { id: "competitor-research", label: "Competitor Research", icon: Radar },
];

const SECONDARY_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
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
  hasFullAccountAccess = false,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  hasFullAccountAccess?: boolean;
}) {
  const renderNavBtn = (item: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }) => {
    const Icon = item.icon;
    const isActive = active === item.id;
    return (
      <button
        key={item.id}
        onClick={() => onSelect(item.id)}
        title={collapsed ? item.label : undefined}
        className={`group relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-all duration-150 ${
          isActive
            ? "bg-gradient-to-r from-indigo-500/15 via-indigo-500/10 to-transparent text-zinc-950 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] ring-1 ring-indigo-500/30 dark:text-white"
            : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900/80 dark:hover:text-zinc-100"
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-indigo-500" />
        )}
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            isActive ? "text-indigo-500 dark:text-indigo-400" : "text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300"
          }`}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  return (
    <aside
      className={`flex shrink-0 flex-col border-r border-zinc-200/80 dark:border-zinc-800/80 bg-white/95 dark:bg-zinc-950 transition-all duration-200 ${
        collapsed ? "w-[68px]" : "w-64"
      }`}
    >
      <div className="flex h-15 items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 px-3.5 py-3">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
            <Compass className="h-4.5 w-4.5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Reach Intelligence
              </div>
              <div className="flex items-center gap-1 truncate text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                <Sparkles className="h-2.5 w-2.5 text-indigo-400" />
                Growth Suite v1.6.2
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Workspace
            </div>
          )}
          {PRIMARY_ITEMS.map(renderNavBtn)}
        </div>

        <div className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Library & System
            </div>
          )}
          {SECONDARY_ITEMS.filter((item) => hasFullAccountAccess || item.id !== "channels").map(renderNavBtn)}
        </div>
      </nav>

      {!collapsed && (
        <div className="m-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/80 dark:bg-zinc-900/50 p-3 text-[11px]">
          <div className="font-semibold text-zinc-800 dark:text-zinc-200">Research Anything.</div>
          <div className="mt-0.5 text-zinc-500">Discover leads, competitors & viral growth.</div>
        </div>
      )}
    </aside>
  );
}
