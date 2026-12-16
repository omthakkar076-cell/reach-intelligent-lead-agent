import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Target,
  Zap,
} from "lucide-react";
import { api, getOutreachConfig } from "../api";
import type { LeadScrapeResponse, LeadSearchEngine, OutreachCampaignResponse, ScrapedLead } from "../types";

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
    "Heat Tier",
    "Fit Score",
    "Domain",
    "Website",
    "Emails",
    "Phones",
    "Buying Signals",
    "Observed Gaps",
    "Tech Stack",
    "LinkedIn",
    "Instagram",
    "Description",
    "Source Engine",
  ];
  const rows = leads.map((l) => [
    csvCell(l.company_name),
    csvCell((l.heat_tier || "warm").toUpperCase()),
    csvCell(`${l.fit_score}%`),
    csvCell(l.domain),
    csvCell(l.website),
    csvCell((l.emails || []).join("; ")),
    csvCell((l.phones || []).join("; ")),
    csvCell((l.buying_signals || []).join(" | ")),
    csvCell((l.gaps || []).join(" | ")),
    csvCell((l.tech_stack || []).join(", ")),
    csvCell(l.socials?.linkedin || ""),
    csvCell(l.socials?.instagram || ""),
    csvCell(l.description || ""),
    csvCell(l.source_engine || ""),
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

function renderTemplate(template: string, lead: ScrapedLead, serviceType: string): string {
  const topGap = lead.gaps?.[0] || `boosting ${serviceType.toLowerCase()} ROI`;
  const signals = lead.buying_signals?.slice(0, 3).join(", ") || "your online presence";
  return template
    .split("{{company_name}}")
    .join(lead.company_name || lead.domain || "there")
    .split("{{domain}}")
    .join(lead.domain || "")
    .split("{{website}}")
    .join(lead.website || "")
    .split("{{top_gap}}")
    .join(topGap)
    .split("{{gaps}}")
    .join((lead.gaps || []).slice(0, 3).join("; ") || topGap)
    .split("{{buying_signals}}")
    .join(signals)
    .split("{{service_type}}")
    .join(serviceType);
}

function cleanPhoneDigits(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  return d.length >= 7 && d.length <= 15 ? d : "";
}

export function LeadScraperPage({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [industry, setIndustry] = useState("E-commerce & D2C");
  const [serviceType, setServiceType] = useState("Website Development");
  const [location, setLocation] = useState("Global");
  const [clientProfile, setClientProfile] = useState("");
  const [sources, setSources] = useState<string[]>(["web", "linkedin", "instagram"]);
  const [engine, setEngine] = useState<LeadSearchEngine>("auto");
  const [maxResults, setMaxResults] = useState(50);

  const [scraping, setScraping] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LeadScrapeResponse | null>(() => {
    try {
      const raw = localStorage.getItem(SAVED_LEADS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [filterMode, setFilterMode] = useState<"all" | "hot" | "qualified" | "has_email" | "has_phone">("all");
  const [searchFilter, setSearchFilter] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pitchByDomain, setPitchByDomain] = useState<Record<string, { pitch: string; provider: string }>>({});
  const [pitchLoading, setPitchLoading] = useState<Record<string, boolean>>({});

  // Bulk Selection & 1-Click Outreach State
  const [selectedDomains, setSelectedDomains] = useState<Set<string>>(new Set());
  const [showCampaignDrawer, setShowCampaignDrawer] = useState(false);
  const [emailSubject, setEmailSubject] = useState("Quick {{service_type}} idea for {{company_name}}");
  const [emailBody, setEmailBody] = useState(
    "Hi {{company_name}} team,\n\nI was reviewing {{website}} and spotted an immediate opportunity around: {{top_gap}}.\n\nWe specialize in {{service_type}} for high-growth teams and can send a free 2-minute video audit showing how to fix this.\n\nOpen to taking a look?"
  );
  const [whatsappMsg, setWhatsappMsg] = useState(
    "Hi {{company_name}} team! Saw {{website}} and noticed: {{top_gap}}. We help businesses with {{service_type}} — want a quick 2-min free audit?"
  );
  const [triggeringOutreach, setTriggeringOutreach] = useState<string | null>(null);
  const [campaignReport, setCampaignReport] = useState<OutreachCampaignResponse | null>(null);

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
    setSelectedDomains(new Set());
    setCampaignReport(null);
    setProgressMsg(`Searching Google & internet sources for up to ${maxResults} high-intent leads...`);

    try {
      const disc = await api.discoverLeads({
        industry: industry.trim(),
        service_type: serviceType.trim(),
        location: location.trim() || "Global",
        client_profile: clientProfile.trim(),
        sources,
        engine,
        max_results: maxResults,
      });

      const candidates = disc.candidates || [];
      if (candidates.length === 0) {
        setResult({
          industry: disc.industry,
          service_type: disc.service_type,
          location: disc.location,
          engine_used: disc.engine_used,
          queries_executed: disc.queries_executed,
          notes: disc.notes,
          total_leads: 0,
          leads: [],
          scraped_at: new Date().toISOString(),
        });
        return;
      }

      const chunkSize = 15;
      const totalChunks = Math.ceil(candidates.length / chunkSize);
      const accumulated: ScrapedLead[] = [];

      for (let i = 0; i < candidates.length; i += chunkSize) {
        const batchIdx = Math.floor(i / chunkSize) + 1;
        setProgressMsg(
          `Found ${candidates.length} websites — scraping contacts & buying signals (batch ${batchIdx}/${totalChunks})...`
        );
        const batch = candidates.slice(i, i + chunkSize);
        const res = await api.enrichLeadBatch(batch, serviceType.trim());
        accumulated.push(...(res.leads || []));
        const sorted = [...accumulated].sort((a, b) => {
          const ah = a.heat_tier === "hot" ? 1 : 0;
          const bh = b.heat_tier === "hot" ? 1 : 0;
          if (ah !== bh) return bh - ah;
          const ae = a.emails?.length ? 1 : 0;
          const be = b.emails?.length ? 1 : 0;
          if (ae !== be) return be - ae;
          return (b.fit_score || 0) - (a.fit_score || 0);
        });
        setResult({
          industry: disc.industry,
          service_type: disc.service_type,
          location: disc.location,
          engine_used: `${disc.engine_used} + Live Scraper`,
          queries_executed: disc.queries_executed,
          notes: disc.notes,
          total_leads: sorted.length,
          leads: sorted,
          scraped_at: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      setError(err?.message || "Failed to scrape leads.");
    } finally {
      setScraping(false);
      setProgressMsg(null);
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
    if (filterMode === "hot" && l.heat_tier !== "hot") return false;
    if (filterMode === "qualified" && l.fit_score < 58 && l.heat_tier === "cold") return false;
    if (filterMode === "has_email" && (!l.emails || l.emails.length === 0)) return false;
    if (filterMode === "has_phone" && (!l.phones || l.phones.length === 0)) return false;
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      const hay = `${l.company_name} ${l.domain} ${l.description} ${(l.emails || []).join(" ")} ${(l.gaps || []).join(" ")} ${(l.buying_signals || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const hotCount = leads.filter((l) => l.heat_tier === "hot").length;
  const qualifiedCount = leads.filter((l) => l.fit_score >= 58).length;
  const emailCount = leads.filter((l) => l.emails?.length > 0).length;
  const phoneCount = leads.filter((l) => l.phones?.length > 0).length;

  const selectedLeads = leads.filter((l) => selectedDomains.has(l.domain));
  const selectedEmailCount = selectedLeads.filter((l) => l.emails?.length > 0).length;
  const selectedPhoneCount = selectedLeads.filter((l) => l.phones?.length > 0).length;

  const toggleDomain = (domain: string) => {
    setSelectedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  };

  const selectBulk = (mode: "visible" | "hot" | "qualified" | "email" | "phone" | "clear") => {
    if (mode === "clear") {
      setSelectedDomains(new Set());
      return;
    }
    let subset: ScrapedLead[] = [];
    if (mode === "visible") subset = filteredLeads;
    else if (mode === "hot") subset = leads.filter((l) => l.heat_tier === "hot");
    else if (mode === "qualified") subset = leads.filter((l) => l.fit_score >= 58);
    else if (mode === "email") subset = leads.filter((l) => l.emails?.length > 0);
    else if (mode === "phone") subset = leads.filter((l) => l.phones?.length > 0);
    setSelectedDomains(new Set(subset.map((l) => l.domain)));
  };

  const handleTriggerCampaign = async (channels: Array<"email" | "whatsapp">) => {
    if (selectedLeads.length === 0) return;
    const key = channels.join("+");
    setTriggeringOutreach(key);
    setCampaignReport(null);
    setShowCampaignDrawer(true);
    try {
      const res = await api.triggerOutreachCampaign({
        leads: selectedLeads,
        channels,
        service_type: result?.service_type || serviceType,
        email_subject: emailSubject,
        email_body: emailBody,
        whatsapp_message: whatsappMsg,
      });
      setCampaignReport(res);
    } catch (err: any) {
      setError(err?.message || "Failed to trigger outreach campaign.");
    } finally {
      setTriggeringOutreach(null);
    }
  };

  const outreachCfg = getOutreachConfig();
  const activeSvc = result?.service_type || serviceType;

  return (
    <div className="space-y-6">
      {/* Search Configuration Form */}
      <form
        onSubmit={handleScrape}
        className="space-y-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
              <Target className="h-3 w-3" />
              Up to 100 Hot & Qualified Leads · Google Search (Gemini) + Buying-Intent Scraper
            </div>
            <h1 className="mt-2 text-xl font-semibold text-zinc-900 dark:text-zinc-50">
              High-Volume Lead Scraper & 1-Click Outreach
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500">
              Discover up to 100 businesses across the internet, qualify Hot leads using real buying-intent & service-gap signals, bulk-select, and trigger Email & WhatsApp marketing in 1 click.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Configure Gemini / Email / WhatsApp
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

        {/* Location, Keywords, Engine, 100-Lead Volume */}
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
              placeholder="e.g. B2B startup, D2C skincare, high ticket"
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
              <option value="auto">Auto (Google Search via Gemini + Multi-Web)</option>
              <option value="google_gemini">Google Search Grounding (Gemini Key)</option>
              <option value="live_web">Live Multi-Web Search (No API Key Needed)</option>
            </select>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-zinc-500">
              <span>Leads Target ({maxResults})</span>
              <div className="flex gap-1">
                {[15, 30, 60, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMaxResults(v)}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      maxResults === v
                        ? "bg-indigo-600 text-white"
                        : "border border-zinc-300 dark:border-zinc-700 text-zinc-400"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={maxResults}
              onChange={(e) => setMaxResults(Number(e.target.value))}
              className="mt-2 w-full accent-indigo-500"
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
            {scraping ? "Scraping Up to " + maxResults + " Leads..." : `Scrape ${maxResults} Live Leads`}
          </button>
        </div>

        {progressMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{progressMsg}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
            {error}
          </div>
        )}
      </form>

      {/* Results & Bulk Automation Area */}
      {result && (
        <div className="space-y-4">
          {result.notes?.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>{result.notes.join(" ")}</div>
            </div>
          )}

          {/* KPI + Bulk Select + Export Bar */}
          <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <span className="text-zinc-500">Scraped:</span>{" "}
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{leads.length} leads</span>
                </div>
                <div>
                  <span className="text-zinc-500">Hot Leads:</span>{" "}
                  <span className="font-semibold text-rose-400">{hotCount}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Qualified:</span>{" "}
                  <span className="font-semibold text-amber-400">{qualifiedCount}</span>
                </div>
                <div>
                  <span className="text-zinc-500">With Email:</span>{" "}
                  <span className="font-semibold text-emerald-400">{emailCount}</span>
                </div>
                <div>
                  <span className="text-zinc-500">With Phone:</span>{" "}
                  <span className="font-semibold text-indigo-400">{phoneCount}</span>
                </div>
                <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-400">
                  {result.engine_used}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCsv(result, selectedLeads.length ? selectedLeads : filteredLeads)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV ({selectedLeads.length || filteredLeads.length})
                </button>
                <button
                  type="button"
                  onClick={() => downloadJson(result, selectedLeads.length ? selectedLeads : filteredLeads)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </button>
              </div>
            </div>

            {/* Bulk Selection Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-3">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-zinc-500">Bulk Select:</span>
                {[
                  { id: "visible", label: `Select All Visible (${filteredLeads.length})` },
                  { id: "hot", label: `Select Hot (${hotCount})` },
                  { id: "qualified", label: `Select Qualified (${qualifiedCount})` },
                  { id: "email", label: `With Email (${emailCount})` },
                  { id: "phone", label: `With Phone (${phoneCount})` },
                  { id: "clear", label: "Clear" },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => selectBulk(b.id as any)}
                    className="rounded-md border border-zinc-300 dark:border-zinc-700 px-2 py-1 font-medium text-zinc-700 hover:border-indigo-500 hover:text-indigo-400 dark:text-zinc-300"
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <span className="text-xs font-medium text-indigo-400">
                Selected: {selectedLeads.length} ({selectedEmailCount} email · {selectedPhoneCount} phone)
              </span>
            </div>
          </div>

          {/* 1-Click Bulk Outreach Trigger Bar */}
          {selectedLeads.length > 0 && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold text-emerald-300">
                    1-Click Outreach Automation · {selectedLeads.length} Leads Selected
                  </div>
                  <div className="text-zinc-400">
                    Email: <span className="font-mono">{outreachCfg.email_mode}</span> ({selectedEmailCount} reachable) ·
                    WhatsApp: <span className="font-mono">{outreachCfg.whatsapp_mode}</span> ({selectedPhoneCount} reachable)
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(triggeringOutreach)}
                    onClick={() => handleTriggerCampaign(["email"])}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {triggeringOutreach === "email" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                    1-Click Email Marketing
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(triggeringOutreach)}
                    onClick={() => handleTriggerCampaign(["whatsapp"])}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {triggeringOutreach === "whatsapp" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <MessageCircle className="h-3.5 w-3.5" />
                    )}
                    1-Click WhatsApp Marketing
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(triggeringOutreach)}
                    onClick={() => handleTriggerCampaign(["email", "whatsapp"])}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-50"
                  >
                    {triggeringOutreach === "email+whatsapp" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Trigger Both (Email + WhatsApp)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCampaignDrawer((s) => !s)}
                    className="rounded-lg border border-zinc-400/40 px-3 py-2 text-xs font-medium hover:bg-zinc-800/40"
                  >
                    {showCampaignDrawer ? "Hide Templates & Queue" : "Templates & Direct Queue"}
                  </button>
                </div>
              </div>

              {/* Campaign Templates, Dispatch Report, and 1-Click Browser Queue */}
              {showCampaignDrawer && (
                <div className="mt-4 space-y-4 border-t border-emerald-500/30 pt-4 text-xs">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <div className="font-semibold text-zinc-200">
                        Email Campaign Template (supports {"{{company_name}}, {{website}}, {{top_gap}}, {{service_type}}"})
                      </div>
                      <input
                        value={emailSubject}
                        onChange={(e) => setEmailSubject(e.target.value)}
                        placeholder="Subject line..."
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs outline-none"
                      />
                      <textarea
                        rows={4}
                        value={emailBody}
                        onChange={(e) => setEmailBody(e.target.value)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-xs outline-none"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold text-zinc-200">
                        WhatsApp Message Template (supports {"{{company_name}}, {{website}}, {{top_gap}}, {{service_type}}"})
                      </div>
                      <textarea
                        rows={5}
                        value={whatsappMsg}
                        onChange={(e) => setWhatsappMsg(e.target.value)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-xs outline-none"
                      />
                    </div>
                  </div>

                  {/* API Dispatch Results */}
                  {campaignReport && (
                    <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5">
                      <div className="font-semibold text-zinc-100">
                        Campaign Trigger Report ({campaignReport.total_selected} leads)
                      </div>
                      {(["email", "whatsapp"] as const).map((ch) => {
                        const r = campaignReport.channels[ch];
                        if (!r) return null;
                        return (
                          <div key={ch} className="rounded-lg border border-zinc-800 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold uppercase text-indigo-400">{ch}</span>
                              <span className={r.configured ? "text-emerald-400" : "text-amber-400"}>{r.message}</span>
                            </div>
                            {!r.configured && (
                              <div className="mt-1.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={onOpenSettings}
                                  className="rounded border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-[11px] text-indigo-300"
                                >
                                  Connect {ch === "email" ? "Resend / SMTP / Webhook" : "WhatsApp Cloud API / Webhook"} in Settings
                                </button>
                              </div>
                            )}
                            {r.results?.length > 0 && (
                              <div className="mt-2 max-h-36 space-y-1 overflow-y-auto text-[11px]">
                                {r.results.map((item, idx) => (
                                  <div key={idx} className="flex items-center justify-between gap-2 text-zinc-400">
                                    <span className="truncate">
                                      {item.company_name} ({item.target || "missing contact"})
                                    </span>
                                    <span
                                      className={
                                        item.status === "sent"
                                          ? "text-emerald-400"
                                          : item.status === "failed"
                                            ? "text-rose-400"
                                            : "text-zinc-500"
                                      }
                                    >
                                      {item.status}: {item.detail}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Instant Browser Launch Queue (Zero API Needed) */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                    <div className="mb-2 font-semibold text-zinc-200">
                      Instant 1-Click Direct Queue (WhatsApp Web & Default Mail App — Works Without Any API Key)
                    </div>
                    <div className="max-h-48 space-y-1.5 overflow-y-auto">
                      {selectedLeads.slice(0, 30).map((lead) => {
                        const em = lead.emails?.[0];
                        const digits = cleanPhoneDigits(lead.phones?.[0] || "");
                        const renderedWa = encodeURIComponent(renderTemplate(whatsappMsg, lead, activeSvc));
                        const renderedSubj = encodeURIComponent(renderTemplate(emailSubject, lead, activeSvc));
                        const renderedBody = encodeURIComponent(renderTemplate(emailBody, lead, activeSvc));
                        return (
                          <div
                            key={lead.domain}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 px-3 py-1.5"
                          >
                            <span className="truncate font-medium text-zinc-200">{lead.company_name}</span>
                            <div className="flex items-center gap-2">
                              {em && (
                                <a
                                  href={`mailto:${em}?subject=${renderedSubj}&body=${renderedBody}`}
                                  className="inline-flex items-center gap-1 rounded bg-indigo-600/20 px-2 py-0.5 text-[11px] text-indigo-300 hover:bg-indigo-600/35"
                                >
                                  <Mail className="h-3 w-3" /> Send Email ({em})
                                </a>
                              )}
                              {digits && (
                                <a
                                  href={`https://wa.me/${digits}?text=${renderedWa}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-600/35"
                                >
                                  <MessageCircle className="h-3 w-3" /> Open WhatsApp (+{digits})
                                </a>
                              )}
                              {!em && !digits && <span className="text-[11px] text-zinc-500">No direct email/phone scraped</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: `All (${leads.length})` },
                  { id: "hot", label: `Hot Leads (${hotCount})` },
                  { id: "qualified", label: `Qualified (${qualifiedCount})` },
                  { id: "has_email", label: `Has Email (${emailCount})` },
                  { id: "has_phone", label: `Has Phone (${phoneCount})` },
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
              placeholder="Filter leads by domain, email, signal, or gap..."
              className="w-64 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
            />
          </div>

          {/* Lead Cards */}
          <div className="space-y-3">
            {filteredLeads.map((lead) => {
              const pitchState = pitchByDomain[lead.domain];
              const isSelected = selectedDomains.has(lead.domain);
              return (
                <div
                  key={`${lead.domain}-${lead.website}`}
                  className={`rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-indigo-500 bg-indigo-500/5"
                      : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleDomain(lead.domain)}
                        className="mt-0.5 text-indigo-400 hover:text-indigo-300"
                        title={isSelected ? "Deselect lead" : "Select lead for bulk outreach"}
                      >
                        {isSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-zinc-500" />}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {lead.company_name}
                          </h3>
                          {lead.heat_tier === "hot" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-400">
                              <Flame className="h-3 w-3" /> HOT LEAD
                            </span>
                          )}
                          {lead.heat_tier === "warm" && (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-400">
                              WARM
                            </span>
                          )}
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

                        {lead.buying_signals && lead.buying_signals.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {lead.buying_signals.map((sig) => (
                              <span
                                key={sig}
                                className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                              >
                                {sig}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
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

                  {/* Contacts & Gaps */}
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
                          {lead.phones.map((ph) => {
                            const digits = cleanPhoneDigits(ph);
                            return (
                              <span key={ph} className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => copyValue(ph, ph)}
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                                >
                                  <Phone className="h-3 w-3" />
                                  {ph}
                                </button>
                                {digits && (
                                  <a
                                    href={`https://wa.me/${digits}?text=${encodeURIComponent(
                                      renderTemplate(whatsappMsg, lead, activeSvc)
                                    )}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                                  >
                                    WhatsApp
                                  </a>
                                )}
                              </span>
                            );
                          })}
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
