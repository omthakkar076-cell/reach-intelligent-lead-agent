import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type { LeadScrapeResponse, LeadSearchEngine, ScrapedLead } from "../types";

const INDUSTRIES = [
  "SaaS & B2B Software",
  "E-commerce & D2C",
  "Real Estate & Builders",
  "Healthcare & Clinics",
  "Restaurants & Hospitality",
  "Fintech & Finance",
  "Education & EdTech",
  "Legal & Law Firms",
  "Fitness & Wellness",
  "Home Services & Contractors",
  "Manufacturing",
  "Automotive",
];

const SERVICE_TYPES = [
  "Website Development",
  "SEO (Search Engine Optimization)",
  "Performance Marketing (Google & Meta Ads)",
  "Social Media Marketing",
  "AI Automation & Chatbots",
  "Mobile App Development",
  "Branding & UI/UX Design",
  "B2B Lead Generation",
];

const SOURCE_OPTIONS = [
  { id: "web", label: "Company Websites (Google / Web)" },
  { id: "linkedin", label: "LinkedIn Companies" },
  { id: "instagram", label: "Instagram Businesses" },
  { id: "directories", label: "Business Directories (Clutch / Yelp)" },
];

const SAVED_LEADS_KEY = "reach_lead_runs_v1";

function csvCell(val: string): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

function downloadCsv(result: LeadScrapeResponse, leads: ScrapedLead[]) {
  const headers = [
    "Company Name",
    "Domain",
    "Website",
    "Fit Score",
    "Emails",
    "Phones",
    "LinkedIn",
    "Instagram",
    "Observed Gaps",
    "Tech Stack",
    "Description",
    "Source Engine",
    "Scrape Status",
  ];
  const rows = leads.map((l) => [
    csvCell(l.company_name),
    csvCell(l.domain),
    csvCell(l.website),
    csvCell(`${l.fit_score}%`),
    csvCell((l.emails || []).join("; ")),
    csvCell((l.phones || []).join("; ")),
    csvCell(l.socials?.linkedin || ""),
    csvCell(l.socials?.instagram || ""),
    csvCell((l.gaps || []).join(" | ")),
    csvCell((l.tech_stack || []).join(", ")),
    csvCell(l.description || ""),
    csvCell(l.source_engine || ""),
    csvCell(l.scrape_status || ""),
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leads-${result.industry.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadJson(result: LeadScrapeResponse, leads: ScrapedLead[]) {
  const blob = new Blob([JSON.stringify({ ...result, leads }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leads-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function LeadScraperPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [industry, setIndustry] = useState("E-commerce & D2C");
  const [serviceType, setServiceType] = useState("Website Development");
  const [location, setLocation] = useState("Global");
  const [clientProfile, setClientProfile] = useState("");
  const [sources, setSources] = useState<string[]>(["web", "linkedin", "instagram"]);
  const [engine, setEngine] = useState<LeadSearchEngine>("auto");
  const [maxResults, setMaxResults] = useState(10);

  const [scraping, setScraping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LeadScrapeResponse | null>(() => {
    try {
      const raw = localStorage.getItem(SAVED_LEADS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [filterMode, setFilterMode] = useState<"all" | "has_email" | "has_phone" | "high_fit">("all");
  const [searchFilter, setSearchFilter] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pitchByDomain, setPitchByDomain] = useState<Record<string, { pitch: string; provider: string }>>({});
  const [pitchLoading, setPitchLoading] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (result) {
      try {
        localStorage.setItem(SAVED_LEADS_KEY, JSON.stringify(result));
      } catch {
        // Ignore quota errors
      }
    }
  }, [result]);

  const toggleSource = (id: string) => {
    setSources((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleScrape = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!industry.trim() || !serviceType.trim()) {
      setError("Please select or enter both an Industry and a Client/Service Type.");
      return;
    }
    if (sources.length === 0) {
      setError("Select at least one search scope across the internet.");
      return;
    }
    setError(null);
    setScraping(true);
    setPitchByDomain({});
    try {
      const res = await api.scrapeLeads({
        industry: industry.trim(),
        service_type: serviceType.trim(),
        location: location.trim() || "Global",
        client_profile: clientProfile.trim(),
        sources,
        engine,
        max_results: maxResults,
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || "Failed to scrape leads.");
    } finally {
      setScraping(false);
    }
  };

  const copyValue = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleGeneratePitch = async (lead: ScrapedLead) => {
    setPitchLoading((p) => ({ ...p, [lead.domain]: true }));
    try {
      const res = await api.generateLeadPitch(lead, result?.service_type || serviceType);
      setPitchByDomain((p) => ({ ...p, [lead.domain]: res }));
    } catch (err: any) {
      setPitchByDomain((p) => ({
        ...p,
        [lead.domain]: { pitch: `Error: ${err.message}`, provider: "Error" },
      }));
    } finally {
      setPitchLoading((p) => ({ ...p, [lead.domain]: false }));
    }
  };

  const leads = result?.leads || [];
  const filteredLeads = leads.filter((l) => {
    if (filterMode === "has_email" && (!l.emails || l.emails.length === 0)) return false;
    if (filterMode === "has_phone" && (!l.phones || l.phones.length === 0)) return false;
    if (filterMode === "high_fit" && l.fit_score < 70) return false;
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      const hay = `${l.company_name} ${l.domain} ${l.description} ${(l.emails || []).join(" ")} ${(l.gaps || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const emailCount = leads.filter((l) => l.emails?.length > 0).length;
  const phoneCount = leads.filter((l) => l.phones?.length > 0).length;
  const highFitCount = leads.filter((l) => l.fit_score >= 70).length;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <form
        onSubmit={handleScrape}
        className="space-y-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
              <Target className="h-3 w-3" />
              Real-Time Internet Lead Scraper · Google Search + Gemini + Live HTML Audit
            </div>
            <h1 className="mt-2 text-xl font-semibold text-zinc-900 dark:text-zinc-50">
              Find & Scrape Live Client Leads
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Pick your target industry and service (Website Dev, SEO, Performance Marketing, etc.). Searches Google via Gemini or live web search, then scrapes real business pages for emails, phones, social profiles, and technical marketing gaps.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Configure Gemini Key (Free)
          </button>
        </div>

        {/* Industry Picker */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <Building2 className="h-3.5 w-3.5 text-indigo-400" />
            1. Select Target Industry
          </label>
          <div className="flex flex-wrap gap-1.5">
            {INDUSTRIES.map((ind) => (
              <button
                key={ind}
                type="button"
                onClick={() => setIndustry(ind)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  industry === ind
                    ? "bg-indigo-600 text-white"
                    : "border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-700 hover:border-indigo-500/50 dark:text-zinc-300"
                }`}
              >
                {ind}
              </button>
            ))}
          </div>
          <input
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="Or type any custom industry (e.g. Dental Clinics, Solar Installers, Luxury Watches)..."
            className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-indigo-500"
          />
        </div>

        {/* Service / Client Type Picker */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <Zap className="h-3.5 w-3.5 text-indigo-400" />
            2. Type of Clients You Want (Service You Are Pitching)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SERVICE_TYPES.map((svc) => (
              <button
                key={svc}
                type="button"
                onClick={() => setServiceType(svc)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  serviceType === svc
                    ? "bg-emerald-600 text-white"
                    : "border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 text-zinc-700 hover:border-emerald-500/50 dark:text-zinc-300"
                }`}
              >
                {svc}
              </button>
            ))}
          </div>
          <input
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
            placeholder="Or enter a custom client need (e.g. Shopify Speed Optimization, Local Google Ads)..."
            className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-indigo-500"
          />
        </div>

        {/* Location, Keywords, Engine, Count */}
        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-zinc-500">
              <MapPin className="h-3 w-3" /> Target Location / Market
            </label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Global, India, Mumbai, New York, UAE..."
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-500">
              Extra Client Keywords (Optional)
            </label>
            <input
              value={clientProfile}
              onChange={(e) => setClientProfile(e.target.value)}
              placeholder="e.g. B2B startup, skincare brand, high ticket"
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-500">
              Search Engine Backend
            </label>
            <select
              value={engine}
              onChange={(e) => setEngine(e.target.value as LeadSearchEngine)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            >
              <option value="auto">Auto (Google Search via Gemini + Web)</option>
              <option value="google_gemini">Google Search Grounding (Gemini Key)</option>
              <option value="live_web">Live Web Search (No API Key Needed)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-500">
              Leads Target ({maxResults})
            </label>
            <input
              type="range"
              min={5}
              max={20}
              value={maxResults}
              onChange={(e) => setMaxResults(Number(e.target.value))}
              className="mt-2.5 w-full accent-indigo-500"
            />
          </div>
        </div>

        {/* Internet Scopes */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-zinc-500">Search Across:</span>
            {SOURCE_OPTIONS.map((s) => (
              <label
                key={s.id}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                  sources.includes(s.id)
                    ? "border-indigo-500/60 bg-indigo-500/10 text-indigo-300"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                }`}
              >
                <input
                  type="checkbox"
                  checked={sources.includes(s.id)}
                  onChange={() => toggleSource(s.id)}
                  className="accent-indigo-500"
                />
                {s.label}
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={scraping}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {scraping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {scraping ? "Searching & Scraping Live Sites..." : "Scrape Live Leads"}
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
            {error}
          </div>
        )}
      </form>

      {/* Results Area */}
      {result && (
        <div className="space-y-4">
          {result.notes?.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>{result.notes.join(" ")}</div>
            </div>
          )}

          {/* KPI + Export Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-zinc-500">Found:</span>{" "}
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{leads.length} leads</span>
              </div>
              <div>
                <span className="text-zinc-500">With Email:</span>{" "}
                <span className="font-semibold text-emerald-400">{emailCount}</span>
              </div>
              <div>
                <span className="text-zinc-500">With Phone:</span>{" "}
                <span className="font-semibold text-indigo-400">{phoneCount}</span>
              </div>
              <div>
                <span className="text-zinc-500">High Fit (70%+):</span>{" "}
                <span className="font-semibold text-amber-400">{highFitCount}</span>
              </div>
              <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-400">
                Engine: {result.engine_used}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadCsv(result, filteredLeads)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV ({filteredLeads.length})
              </button>
              <button
                type="button"
                onClick={() => downloadJson(result, filteredLeads)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: `All (${leads.length})` },
                  { id: "has_email", label: `Has Email (${emailCount})` },
                  { id: "has_phone", label: `Has Phone (${phoneCount})` },
                  { id: "high_fit", label: `High Service Fit (${highFitCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    filterMode === f.id
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter scraped leads by domain, email, or gap..."
              className="w-64 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          {/* Lead Cards */}
          <div className="space-y-3">
            {filteredLeads.map((lead) => {
              const pitchState = pitchByDomain[lead.domain];
              return (
                <div
                  key={`${lead.domain}-${lead.website}`}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {lead.company_name}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            lead.fit_score >= 70
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-indigo-500/15 text-indigo-400"
                          }`}
                        >
                          {lead.fit_score}% Service Fit
                        </span>
                        <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-500">
                          {lead.source_engine}
                        </span>
                        <span className="text-[10px] text-zinc-500">{lead.scrape_status}</span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-indigo-400">
                        <Globe className="h-3 w-3 shrink-0" />
                        <a href={lead.website} target="_blank" rel="noreferrer" className="truncate hover:underline">
                          {lead.website}
                        </a>
                      </div>

                      {lead.description && (
                        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {lead.description}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGeneratePitch(lead)}
                        disabled={pitchLoading[lead.domain]}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        {pitchLoading[lead.domain] ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Generate Cold Pitch
                      </button>
                      <a
                        href={lead.website}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Visit <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  {/* Extracted Contacts + Gaps + Tech */}
                  <div className="mt-3 grid gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-3 md:grid-cols-2">
                    <div className="space-y-1.5 text-xs">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Scraped Direct Contacts
                      </div>
                      {lead.emails?.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {lead.emails.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => copyValue(em, em)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <Mail className="h-3 w-3" />
                              {em}
                              {copiedKey === em ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3 opacity-60" />}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-zinc-500">No public email exposed on homepage /contact.</div>
                      )}

                      {lead.phones?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {lead.phones.map((ph) => (
                            <button
                              key={ph}
                              type="button"
                              onClick={() => copyValue(ph, ph)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                            >
                              <Phone className="h-3 w-3" />
                              {ph}
                            </button>
                          ))}
                        </div>
                      )}

                      {Object.keys(lead.socials || {}).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {Object.entries(lead.socials).map(([k, u]) => (
                            <a
                              key={k}
                              href={u}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded border border-zinc-200 dark:border-zinc-700 px-2 py-0.5 text-[10px] uppercase text-indigo-400 hover:underline"
                            >
                              {k}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          Observed Gaps ({result.service_type})
                        </span>
                        {lead.tech_stack?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {lead.tech_stack.map((t) => (
                              <span key={t} className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      {lead.gaps?.length > 0 ? (
                        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-300">
                          {lead.gaps.map((g, i) => (
                            <li key={i}>{g}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="text-[11px] text-zinc-500">No major technical gaps detected automatically.</div>
                      )}
                    </div>
                  </div>

                  {/* Generated Cold Pitch */}
                  {pitchState && (
                    <div className="mt-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3 text-xs">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-semibold text-indigo-400">
                          Outreach Pitch · {pitchState.provider}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue(`pitch-${lead.domain}`, pitchState.pitch)}
                          className="inline-flex items-center gap-1 rounded border border-indigo-500/40 px-2 py-0.5 text-[11px] text-indigo-300 hover:bg-indigo-500/15"
                        >
                          {copiedKey === `pitch-${lead.domain}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          Copy Pitch
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans leading-relaxed text-zinc-700 dark:text-zinc-200">
                        {pitchState.pitch}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}

            {filteredLeads.length === 0 && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-500">
                No leads match the current filter.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
