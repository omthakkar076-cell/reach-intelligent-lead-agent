import React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  GitBranch,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Plug,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Youtube,
} from "lucide-react";
import type { NavSection } from "../types";

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "lead-scraper", label: "Lead Scraper", icon: Target },
  { id: "social-ai", label: "Social AI", icon: TrendingUp },
  { id: "new-research", label: "New Research", icon: Sparkles },
  { id: "deep-research", label: "Deep Research", icon: Layers },
  { id: "social-research", label: "Social Media Research", icon: MessageSquare },
  { id: "youtube-research", label: "YouTube Research", icon: Youtube },
  { id: "github-research", label: "GitHub Research", icon: GitBranch },
  { id: "web-research", label: "Web Research", icon: Globe },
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
}) {
  return (
    <aside
      className={`flex flex-col border-r border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/80 dark:bg-zinc-950 transition-all duration-200 ${
        collapsed ? "w-16" : "w-64"
      }`}
    >
      <div className="flex h-14 items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 px-3">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
            <Compass className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Reach Intelligence
              </div>
              <div className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                Agent Reach v1.6.2
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              title={collapsed ? item.label : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                isActive
                  ? "bg-zinc-200/90 text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50"
                  : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-indigo-500 dark:text-indigo-400" : ""}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="border-t border-zinc-200 dark:border-zinc-800/80 p-3 text-[11px] text-zinc-500">
          <div className="font-medium text-zinc-700 dark:text-zinc-300">Research Anything.</div>
          <div>Discover Everything.</div>
        </div>
      )}
    </aside>
  );
}
