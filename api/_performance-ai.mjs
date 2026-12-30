/**
 * IdeaWonder Performance AI — Multi-Brand Agency Engine
 * Strictly implements:
 *   - policies/READ_ONLY_POLICY.md (zero ad mutation operations allowed)
 *   - policies/CLIENT_ISOLATION.md (strict organization_id + client_id scoping)
 *   - policies/AI_EVIDENCE_POLICY.md (confirmed/likely/possible/insufficient_data, never fabricates metrics)
 *   - config/metrics.yaml (deterministic null-safe KPI formulas; never merges mixed currencies)
 *   - config/platforms.yaml (5 read-only ad platform definitions)
 *   - skills/SKILL_INDEX.md (10 specialist skills)
 */

export const READ_ONLY_OPERATIONS = new Set([
  "health",
  "discover_accounts",
  "list_campaigns",
  "fetch_performance",
]);

export const PROHIBITED_MUTATION_KEYWORDS = [
  "create",
  "edit",
  "update",
  "pause",
  "activate",
  "delete",
  "remove",
  "budget",
  "bid",
  "targeting",
  "publish",
  "upload_ad",
  "pixel",
  "billing",
  "audience_create",
];

export const PLATFORM_SPECS = [
  {
    id: "google_ads",
    name: "Google Ads",
    auth: "oauth2",
    mode: "read_only",
    api_docs: "https://developers.google.com/google-ads/api/docs/start",
    required_access: ["developer_token", "oauth_client_id", "oauth_client_secret", "refresh_token", "approved_api_access"],
    capabilities: ["accounts", "campaigns", "ad_groups", "ads", "keywords", "search_terms", "reporting", "conversions"],
  },
  {
    id: "meta_ads",
    name: "Meta Ads",
    auth: "oauth2",
    mode: "read_only",
    api_docs: "https://developers.facebook.com/docs/marketing-apis/",
    required_access: ["developer_app", "marketing_api_permissions", "business_asset_access", "oauth_token"],
    capabilities: ["ad_accounts", "campaigns", "ad_sets", "ads", "insights", "creative_metadata", "breakdowns"],
  },
  {
    id: "linkedin_ads",
    name: "LinkedIn Ads",
    auth: "oauth2",
    mode: "read_only",
    api_docs: "https://learn.microsoft.com/linkedin/marketing/",
    required_access: ["developer_app", "marketing_developer_platform_approval", "ad_account_permissions"],
    capabilities: ["ad_accounts", "campaign_groups", "campaigns", "creatives", "reporting"],
  },
  {
    id: "tiktok_ads",
    name: "TikTok Ads",
    auth: "oauth2",
    mode: "read_only",
    api_docs: "https://business-api.tiktok.com/portal/docs",
    required_access: ["developer_app", "business_api_access", "advertiser_authorisation"],
    capabilities: ["advertisers", "campaigns", "ad_groups", "ads", "reporting", "video_metrics"],
  },
  {
    id: "microsoft_ads",
    name: "Microsoft Advertising",
    auth: "oauth2",
    mode: "read_only",
    api_docs: "https://learn.microsoft.com/advertising/guides/",
    required_access: ["developer_token", "oauth_app", "advertising_account_access", "refresh_token"],
    capabilities: ["accounts", "campaigns", "ad_groups", "ads", "keywords", "search_terms", "reporting"],
  },
];

export const SPECIALIST_SKILLS = [
  { id: "campaign-auditor", name: "Campaign Auditor", category: "Audit", description: "Audits structure, wasted spend, tracking gaps, and efficiency anomalies from verified snapshots." },
  { id: "performance-analytics", name: "Performance Analytics", category: "Analytics", description: "Calculates deterministic CTR, CPC, CPM, CPL, CPA, CVR, and ROAS with null-safe guards." },
  { id: "marketing-strategist", name: "Marketing Strategist", category: "Strategy", description: "Builds channel allocation & KPI strategy strictly grounded in the brand profile and goal." },
  { id: "audience-intelligence", name: "Audience Intelligence", category: "Audience", description: "Segments high-intent audiences and flags overlap or saturation indicators." },
  { id: "optimisation-advisor", name: "Optimisation Advisor", category: "Optimisation", description: "Ranks read-only recommendations by evidence strength, expected impact, and risk." },
  { id: "experiment-designer", name: "Experiment Designer", category: "Testing", description: "Designs statistically defensible A/B tests with clear hypotheses, guardrails, and stop rules." },
  { id: "creative-intelligence", name: "Creative Intelligence", category: "Creative", description: "Evaluates hook, format, and creative fatigue signals without inventing unseen asset scores." },
  { id: "conversion-optimisation", name: "Conversion Optimisation", category: "CRO", description: "Diagnoses click-to-lead and landing-page drop-off bottlenecks from funnel ratios." },
  { id: "competitor-intelligence", name: "Competitor Intelligence", category: "Market", description: "Structures messaging, offer, and positioning comparisons from verified public sources." },
  { id: "reporting-specialist", name: "Reporting Specialist", category: "Reporting", description: "Produces executive summaries separating confirmed facts, hypotheses, and data gaps." },
];

export function checkReadOnlyOperation(operation) {
  const op = String(operation || "").trim().toLowerCase();
  if (READ_ONLY_OPERATIONS.has(op)) {
    return { allowed: true, reason: "Allowed read-only operation." };
  }
  return {
    allowed: false,
    code: "READ_ONLY_POLICY_VIOLATION",
    reason: `Operation "${op || "unknown"}" is blocked by READ_ONLY_POLICY.md. Ad-account write/mutation actions are strictly prohibited.`,
  };
}

function toNullableNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round(v, d = 2) {
  return v === null || v === undefined ? null : Number(v.toFixed(d));
}

/**
 * Deterministic KPI calculator adhering strictly to config/metrics.yaml.
 * Preserves unknown/null values (never turns missing values into 0) and detects mixed currencies.
 */
export function calculateDeterministicMetrics(snapshots = []) {
  if (!Array.isArray(snapshots) || !snapshots.length) {
    return {
      has_data: false,
      mixed_currency: false,
      currencies: [],
      row_count: 0,
      completeness: "unknown",
      totals: {
        impressions: null,
        reach: null,
        clicks: null,
        spend: null,
        conversions: null,
        leads: null,
        attributed_revenue: null,
      },
      kpis: {
        ctr_pct: null,
        cpc: null,
        cpm: null,
        cpl: null,
        cpa: null,
        conversion_rate_pct: null,
        roas: null,
      },
      by_platform: {},
    };
  }

  const currencies = [...new Set(snapshots.map((s) => String(s.currency || "").toUpperCase()).filter(Boolean))];
  const mixed_currency = currencies.length > 1;

  const sumField = (rows, key) => {
    const vals = rows.map((r) => toNullableNum(r[key])).filter((x) => x !== null);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0);
  };

  const computeKpis = (t) => ({
    ctr_pct: t.impressions && t.impressions > 0 && t.clicks !== null ? round((t.clicks / t.impressions) * 100, 2) : null,
    cpc: t.clicks && t.clicks > 0 && t.spend !== null ? round(t.spend / t.clicks, 2) : null,
    cpm: t.impressions && t.impressions > 0 && t.spend !== null ? round((t.spend / t.impressions) * 1000, 2) : null,
    cpl: t.leads && t.leads > 0 && t.spend !== null ? round(t.spend / t.leads, 2) : null,
    cpa: t.conversions && t.conversions > 0 && t.spend !== null ? round(t.spend / t.conversions, 2) : null,
    conversion_rate_pct: t.clicks && t.clicks > 0 && t.conversions !== null ? round((t.conversions / t.clicks) * 100, 2) : null,
    roas: t.spend && t.spend > 0 && t.attributed_revenue !== null ? round(t.attributed_revenue / t.spend, 2) : null,
  });

  const totals = {
    impressions: sumField(snapshots, "impressions"),
    reach: sumField(snapshots, "reach"),
    clicks: sumField(snapshots, "clicks"),
    spend: mixed_currency ? null : round(sumField(snapshots, "spend"), 2),
    conversions: round(sumField(snapshots, "conversions"), 2),
    leads: round(sumField(snapshots, "leads"), 2),
    attributed_revenue: mixed_currency ? null : round(sumField(snapshots, "attributed_revenue"), 2),
  };

  const byPlatform = {};
  for (const s of snapshots) {
    const p = s.platform || "unknown";
    if (!byPlatform[p]) byPlatform[p] = [];
    byPlatform[p].push(s);
  }
  const platformSummary = {};
  for (const [p, rows] of Object.entries(byPlatform)) {
    const pCur = [...new Set(rows.map((r) => String(r.currency || "").toUpperCase()).filter(Boolean))];
    const pt = {
      currency: pCur.length === 1 ? pCur[0] : "MIXED",
      row_count: rows.length,
      impressions: sumField(rows, "impressions"),
      clicks: sumField(rows, "clicks"),
      spend: pCur.length === 1 ? round(sumField(rows, "spend"), 2) : null,
      leads: round(sumField(rows, "leads"), 2),
      conversions: round(sumField(rows, "conversions"), 2),
      attributed_revenue: pCur.length === 1 ? round(sumField(rows, "attributed_revenue"), 2) : null,
    };
    platformSummary[p] = { ...pt, kpis: computeKpis(pt) };
  }

  const completeCount = snapshots.filter((s) => s.completeness === "complete").length;
  const completeness =
    completeCount === snapshots.length ? "complete" : completeCount > 0 ? "partial" : "partial";

  return {
    has_data: true,
    mixed_currency,
    currencies,
    row_count: snapshots.length,
    completeness,
    totals,
    kpis: computeKpis(totals),
    by_platform: platformSummary,
  };
}

/**
 * Evidence-backed deterministic specialist analysis (never fabricates metrics or claims changes were executed).
 */
export function runDeterministicSkillAnalysis({ skillId, client, snapshots = [], customPrompt = "" }) {
  const skill = SPECIALIST_SKILLS.find((s) => s.id === skillId) || SPECIALIST_SKILLS[0];
  const calc = calculateDeterministicMetrics(snapshots);
  const retrievedAt = new Date().toISOString();

  if (!calc.has_data) {
    return {
      skill_id: skill.id,
      skill_name: skill.name,
      confidence_label: "insufficient_data",
      summary: `No verified ad performance snapshots are available for ${client?.business_name || "this client"} yet. Connect a read-only ad account or import a real platform CSV export to generate evidence-backed ${skill.name} findings.`,
      confirmed_facts: [
        `Client profile loaded: ${client?.business_name || "Unnamed"} (${client?.currency || "INR"}, ${client?.timezone || "Asia/Kolkata"}).`,
        `Primary goal: ${client?.primary_goal || "not_set"} | Primary KPI: ${client?.primary_kpi || "not_set"}.`,
        `Read-only policy active: zero write or mutation operations permitted.`,
      ],
      hypotheses_to_test: [
        "Import at least 7–30 days of campaign data to establish a reliable baseline.",
        "Verify conversion tracking and attribution window definitions across each platform before comparing CPA/ROAS.",
      ],
      missing_data: [
        "Platform performance snapshots (impressions, clicks, spend, conversions/leads, attributed revenue).",
        "OAuth read-only credentials / developer API approvals for connected ad platforms.",
      ],
      recommended_next_actions: [
        `Go to Ad Platforms → Import CSV Snapshot to load real metrics for ${client?.business_name || "this client"}.`,
        `Complete developer app approval steps from API_CREDENTIALS_CHECKLIST.md for automated read-only sync.`,
      ],
      calculation_snapshot: calc,
      user_prompt_context: customPrompt ? String(customPrompt).slice(0, 300) : null,
      retrieved_at: retrievedAt,
    };
  }

  const facts = [
    `Analyzed ${calc.row_count} verified snapshot row(s) across ${Object.keys(calc.by_platform).join(", ")} for ${client?.business_name}.`,
    `Currency check: ${calc.mixed_currency ? "MIXED CURRENCIES DETECTED — spend/revenue totals withheld to prevent invalid conversion." : `${calc.currencies[0] || client?.currency}`}.`,
  ];
  if (calc.totals.impressions !== null) facts.push(`Impressions: ${calc.totals.impressions.toLocaleString()}`);
  if (calc.totals.clicks !== null) facts.push(`Clicks: ${calc.totals.clicks.toLocaleString()}`);
  if (calc.totals.spend !== null) facts.push(`Spend: ${calc.currencies[0]} ${calc.totals.spend.toLocaleString()}`);
  if (calc.kpis.ctr_pct !== null) facts.push(`CTR (clicks/impressions*100): ${calc.kpis.ctr_pct}%`);
  if (calc.kpis.cpc !== null) facts.push(`CPC (spend/clicks): ${calc.currencies[0]} ${calc.kpis.cpc}`);
  if (calc.kpis.cpm !== null) facts.push(`CPM (spend/impressions*1000): ${calc.currencies[0]} ${calc.kpis.cpm}`);
  if (calc.kpis.cpl !== null) facts.push(`CPL (spend/leads): ${calc.currencies[0]} ${calc.kpis.cpl}`);
  if (calc.kpis.cpa !== null) facts.push(`CPA (spend/conversions): ${calc.currencies[0]} ${calc.kpis.cpa}`);
  if (calc.kpis.roas !== null) facts.push(`ROAS (attributed_revenue/spend): ${calc.kpis.roas}x`);

  const hypotheses = [];
  if (calc.kpis.ctr_pct !== null && calc.kpis.ctr_pct < 1.0) {
    hypotheses.push("CTR below 1.0% suggests potential hook/creative fatigue or broad targeting — verify ad-level CTR before concluding.");
  }
  if (calc.kpis.conversion_rate_pct !== null && calc.kpis.conversion_rate_pct < 2.0) {
    hypotheses.push("Click-to-conversion rate below 2.0% may indicate landing-page friction, slow load speed, or message mismatch.");
  }
  if (!hypotheses.length) {
    hypotheses.push("Segment performance by campaign, creative format, and attribution window to isolate top/bottom quartile drivers.");
  }

  const missing = [];
  if (calc.totals.attributed_revenue === null) missing.push("Attributed revenue (needed for deterministic ROAS).");
  if (calc.totals.leads === null) missing.push("Lead count (needed for deterministic CPL).");
  if (calc.totals.conversions === null) missing.push("Conversions (needed for deterministic CPA & CVR).");
  if (calc.mixed_currency) missing.push("Verified FX rate & timestamp to normalize mixed currencies.");

  const confidence = calc.mixed_currency
    ? "possible"
    : calc.row_count >= 5 && calc.totals.spend !== null && calc.totals.impressions !== null
      ? "confirmed"
      : "likely";

  return {
    skill_id: skill.id,
    skill_name: skill.name,
    confidence_label: confidence,
    summary: `[${skill.name}] Evaluated ${calc.row_count} real snapshot row(s) for ${client?.business_name} (${client?.primary_kpi} focus). ${
      calc.kpis.cpl !== null
        ? `Observed CPL: ${calc.currencies[0]} ${calc.kpis.cpl}.`
        : calc.kpis.roas !== null
          ? `Observed ROAS: ${calc.kpis.roas}x.`
          : "Primary conversion/revenue metric missing — review data gaps."
    } Analysis-only mode: no ad-account changes were executed.`,
    confirmed_facts: facts,
    hypotheses_to_test: hypotheses,
    missing_data: missing,
    recommended_next_actions: [
      "Validate attribution definitions and conversion windows inside the source ad manager before reallocating spend.",
      `Run a controlled 14-day test focusing on ${client?.primary_kpi || "primary KPI"} with pre-defined stop rules.`,
      "Note: Manual execution required in the ad platform — IdeaWonder Performance AI operates strictly read-only.",
    ],
    calculation_snapshot: calc,
    user_prompt_context: customPrompt ? String(customPrompt).slice(0, 300) : null,
    retrieved_at: retrievedAt,
  };
}
