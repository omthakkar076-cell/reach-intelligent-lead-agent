export type NavSection =
  | "overview"
  | "lead-scraper"
  | "social-ai"
  | "seo-ai"
  | "performance-ai"
  | "competitor-research"
  | "history"
  | "reports"
  | "channels"
  | "settings";

export type ResearchDepth = "quick" | "standard" | "deep";
export type ResearchMode =
  | "general"
  | "deep"
  | "competitor"
  | "youtube"
  | "github"
  | "pain_points"
  | "social"
  | "web";

export interface ChannelActionSpec {
  name: string;
  help: string;
  usage: string;
}

export interface ChannelLiveTest {
  channel: string;
  ok: boolean;
  passed_count: number;
  total_count: number;
  results: Array<{
    channel: string;
    action: string;
    backend?: string;
    passed: boolean;
    elapsed_ms?: number;
    error?: string | null;
    detail?: string | null;
    item_count?: number;
  }>;
  error_message?: string | null;
  tested_at: string;
}

export interface ChannelInfo {
  channel: string;
  label: string;
  category?: "research" | "outreach";
  description: string;
  level: string;
  raw_status: string;
  status_label: "Connected" | "Requires Login" | "Partially Working" | "Unavailable" | "Not Configured";
  problems: string[];
  verified_actions: string[];
  actions: ChannelActionSpec[];
  hint?: string | null;
  checked_at?: string | null;
  last_live_test?: ChannelLiveTest | null;
  supported_in_app: boolean;
  setup_guide?: {
    login_command: string;
    verify_command: string;
    notes: string[];
  } | null;
}

export interface ResearchStep {
  step_key: string;
  title: string;
  status: "pending" | "in_progress" | "done" | "failed" | "skipped";
  detail?: string;
  started_at?: string;
  finished_at?: string;
}

export interface ResearchItem {
  id: number;
  channel: string;
  action: string;
  backend?: string | null;
  title?: string | null;
  url?: string | null;
  author?: string | null;
  published_at?: string | null;
  text?: string | null;
  raw?: Record<string, any> | null;
  source_kind: string;
}

export interface ChannelRun {
  channel: string;
  action: string;
  status: "success" | "partial" | "failed";
  backend?: string | null;
  elapsed_ms?: number | null;
  item_count: number;
  error_code?: string | null;
  error_message?: string | null;
  limitation_note?: string | null;
}

export interface ReportInsight {
  title: string;
  detail: string;
  kind?: "pattern" | "opportunity" | "recommendation";
}

export interface ReportData {
  id: string;
  task_id: string;
  title: string;
  query: string;
  mode: string;
  summary: string;
  key_findings: string[];
  insights: ReportInsight[];
  limitations: string[];
  ai_synthesis?: string | null;
  ai_provider?: string | null;
  created_at: string;
}

export interface ChatMessage {
  id?: number;
  role: "user" | "assistant";
  content: string;
  provider?: string | null;
  created_at: string;
}

export interface ResearchTaskBundle {
  task: {
    id: string;
    query: string;
    mode: ResearchMode;
    depth: ResearchDepth;
    channels: string[];
    max_results: number;
    status: "queued" | "running" | "completed" | "failed";
    current_step?: string | null;
    progress: number;
    error_message?: string | null;
    created_at: string;
    updated_at: string;
    completed_at?: string | null;
  };
  steps: ResearchStep[];
  items: ResearchItem[];
  channel_runs: ChannelRun[];
  report: ReportData | null;
  chat: ChatMessage[];
}

export interface OverviewResponse {
  runtime?: "vercel-cloud" | "local";
  metrics: {
    total_tasks: number;
    completed_tasks: number;
    failed_tasks: number;
    connected_channels: number;
    available_channels: number;
    login_required_channels: number;
    partial_channels: number;
    saved_lead_reports?: number;
    total_scraped_leads?: number;
  };
  channels: ChannelInfo[];
  recent_tasks: Array<{
    id: string;
    query: string;
    mode: string;
    depth: string;
    channels: string[];
    status: string;
    progress: number;
    created_at: string;
  }>;
  recent_reports: ReportData[];
  ai_status: AIStatus;
}

export interface AIStatus {
  provider: "gemini" | "anthropic" | "openai_compatible";
  configured: boolean;
  gemini_configured: boolean;
  gemini_key_masked: string;
  gemini_model: string;
  anthropic_configured?: boolean;
  anthropic_key_masked?: string;
  anthropic_model?: string;
  openai_configured: boolean;
  openai_key_masked: string;
  openai_base_url: string;
  openai_model: string;
}

export interface AppSettings {
  runtime?: "vercel-cloud" | "local";
  ai: AIStatus;
  theme: "dark" | "light";
  default_max_results: number;
  agent_reach_bin: string | null;
  bind_host: string;
  bind_port: number;
}

export type LeadSearchEngine = "auto" | "google_gemini" | "jina_ai" | "live_web";
export type LeadCompanyType = "all" | "no_website" | "has_website" | "startup" | "ecommerce" | "local_smb" | "agency";
export type LeadAccuracyMode = "standard" | "deep";

export type VerificationStatus =
  | "Verified"
  | "Partially Verified"
  | "Needs Review"
  | "Unverified"
  | "Processing Failed";

export interface EmailVerificationResult {
  email: string;
  format_valid: boolean;
  domain_valid: boolean;
  mx_valid: boolean;
  smtp_checked: boolean;
  deliverability_confirmed: boolean;
  is_disposable?: boolean;
  is_placeholder?: boolean;
  mx_records?: string[];
  highest_tier: string;
  verification_status: VerificationStatus;
  notes?: string[];
  checked_at: string;
}

export interface QualityReport {
  product: string;
  verification_status: VerificationStatus;
  checks_passed: number;
  checks_warning: number;
  checks_failed: number;
  checks_unverified: number;
  total_checks: number;
  checks: Array<{ name: string; status: "passed" | "warning" | "failed" | "unverified"; detail: string }>;
  notes?: string[];
  retrieved_at: string;
}

export interface ProcessingStage {
  key: string;
  label: string;
  status: "pending" | "active" | "completed" | "failed";
  detail?: string;
}

export interface ProcessingJob {
  id: string;
  job_type: string;
  title: string;
  status: "queued" | "processing" | "completed" | "partially_completed" | "failed" | "cancelled";
  current_stage: string;
  stages: ProcessingStage[];
  total_records: number;
  processed_records: number;
  succeeded_records: number;
  failed_records: number;
  result?: any;
  quality_report?: QualityReport | null;
  error_message?: string | null;
  cancel_requested?: boolean;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface ScrapedLead {
  company_name: string;
  domain: string;
  website: string;
  listing_url?: string | null;
  has_website?: boolean;
  website_status?: "has_website" | "no_website" | "broken_or_parked";
  company_type?: "startup" | "ecommerce" | "agency" | "local_smb" | "enterprise" | "company";
  verification_level?: "verified_live" | "snippet_verified" | "unverified";
  overall_verification_status?: VerificationStatus;
  field_statuses?: Record<string, VerificationStatus>;
  email_verifications?: EmailVerificationResult[];
  primary_email_verification?: EmailVerificationResult | null;
  phone_validations?: Array<{ raw: string; normalized: string; valid: boolean; verification_status: VerificationStatus; note: string }>;
  is_duplicate?: boolean;
  duplicate_reasons?: string[];
  retrieved_at?: string;
  verified_location?: string | null;
  description: string;
  emails: string[];
  phones: string[];
  socials: Record<string, string>;
  gaps: string[];
  tech_stack: string[];
  buying_signals?: string[];
  fit_score: number;
  heat_tier?: "hot" | "warm" | "cold";
  source_engine: string;
  scrape_status: string;
  scraped_at: string;
}

export interface LeadCandidate {
  title: string;
  url: string;
  snippet: string;
  source_engine: string;
}

export interface LeadDiscoverResponse {
  industry: string;
  service_type: string;
  location: string;
  company_type?: string;
  engine_used: string;
  queries_executed: string[];
  notes: string[];
  candidates: LeadCandidate[];
  total_discovered: number;
}

export interface LeadScrapeResponse {
  id?: string;
  title?: string;
  saved_report_id?: string;
  industry: string;
  service_type: string;
  location: string;
  company_type?: string;
  accuracy_mode?: string;
  engine_used: string;
  queries_executed: string[];
  notes: string[];
  total_leads: number;
  hot_leads?: number;
  leads: ScrapedLead[];
  scraped_at: string;
  created_at?: string;
}

export interface SavedLeadReport extends LeadScrapeResponse {
  id: string;
  title: string;
  hot_leads: number;
  created_at: string;
}

export interface OutreachConfig {
  email_mode: "none" | "resend" | "smtp" | "webhook";
  resend_api_key?: string;
  from_email?: string;
  smtp_host?: string;
  smtp_port?: number;
  smtp_user?: string;
  smtp_password?: string;
  email_webhook_url?: string;
  whatsapp_mode: "none" | "whatsapp_cloud" | "webhook";
  whatsapp_token?: string;
  whatsapp_phone_id?: string;
  whatsapp_webhook_url?: string;
}

export interface OutreachChannelResult {
  channel: "email" | "whatsapp";
  configured: boolean;
  mode: string;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  message: string;
  results: Array<{
    company_name: string;
    target: string | null;
    status: "sent" | "failed" | "skipped";
    detail: string;
  }>;
}

export interface OutreachCampaignResponse {
  triggered_at: string;
  total_selected: number;
  channels: {
    email?: OutreachChannelResult;
    whatsapp?: OutreachChannelResult;
  };
}

export interface OutreachChannelStatus {
  channel: "email_outreach" | "whatsapp_outreach";
  label: string;
  mode: string;
  enabled: boolean;
  raw_status: string;
  status_label: string;
  detail: string;
  problems: string[];
}

export interface OutreachStatusResponse {
  email: OutreachChannelStatus;
  whatsapp: OutreachChannelStatus;
}

export interface BrandStrategy {
  analyzed_at?: string;
  ai_provider?: string;
  overview_word_count?: number;
  positioning_thesis?: string;
  audience_pain_triggers?: string[];
  out_of_box_pillars?: string[];
  unfair_angles?: string[];
  visual_direction?: string;
}

export interface DailySocialBrief {
  id: string;
  date: string;
  scheduled_label: string;
  ran_at: string;
  summary: string;
  competitor_updates: Array<{
    competitor_name: string;
    platform: string;
    title: string;
    url: string;
    published_label: string;
  }>;
  trend_updates: Array<{
    topic: string;
    platform: string;
    virality_score: number;
    brand_angle?: string;
    source_url?: string;
  }>;
  recommended_posts: Array<{
    idea_id: string;
    title: string;
    format: string;
    platforms: string[];
    score: number;
  }>;
}

export interface SocialBrand {
  id: string;
  brand_name: string;
  niche: string;
  brand_stage?: string;
  brand_overview?: string;
  brand_logo_url?: string;
  what_we_do?: string;
  real_proof_points?: string;
  content_dna?: string;
  target_audience: string;
  voice_persona: string;
  brand_primary_hex: string;
  brand_accent_hex: string;
  brand_strategy?: BrandStrategy;
  is_active?: boolean;
}

export interface SocialVoice {
  id: string;
  name: string;
  role_title: string;
  handle: string;
  platform: "linkedin" | "instagram" | "youtube" | "x" | "facebook";
  tone_notes: string;
  created_at: string;
}

export interface SocialIdea {
  id: string;
  title: string;
  summary: string;
  score: number;
  category: "News" | "Rival ad" | "Teach" | "Opinion" | "Trend" | "Reference" | string;
  status: "new" | "picked" | "written" | "dropped";
  format: "Carousel" | "Image" | "Text" | "Video" | string;
  platforms: Array<"linkedin" | "instagram" | "youtube" | "x" | "facebook" | string>;
  voice_name: string;
  slide_count: number;
  draft_id?: string | null;
  source_url?: string;
  inspiration_label?: string;
  created_at: string;
}

export interface SocialCompetitorAd {
  id: string;
  competitor_name: string;
  platform: "linkedin" | "meta" | "google";
  format: "Image" | "Document" | "Video" | "Carousel" | string;
  headline: string;
  body: string;
  theme: string;
  status: "running" | "stopped";
  running_days: number;
  first_seen: string;
  source_url?: string;
  thumbnail_url?: string;
  created_at: string;
}

export interface SocialCompetitorPost {
  id: string;
  competitor_name: string;
  platform: "linkedin" | "instagram" | "facebook" | "youtube";
  title: string;
  url: string;
  thumbnail_url?: string;
  media_type: "video" | "image" | "post";
  likes_count: number;
  engagement_label: string;
  published_label: string;
  published_at: string;
  hidden?: boolean;
  hook_summary?: string;
  created_at: string;
}

export interface SocialReferenceAsset {
  id: string;
  title: string;
  media_type: "image" | "video";
  mime_type: string;
  file_name: string;
  file_size: number;
  media_url: string;
  blob_path?: string;
  notes: string;
  focus_tags: string[];
  competitor_name?: string;
  extracted_dna?: {
    hook_pattern?: string;
    exact_opening_hook?: string;
    visual_style?: string;
    pacing_notes?: string;
    color_typography_vibe?: string;
    scene_blueprint?: string[];
    virality_triggers?: string[];
    copy_takeaway?: string;
    ai_provider?: string;
  };
  created_at: string;
}

export interface SocialGoals {
  brand_name: string;
  niche: string;
  brand_stage?: string;
  brand_overview?: string;
  brand_logo_url?: string;
  brand_strategy?: BrandStrategy;
  active_brand_id?: string;
  voices?: SocialVoice[];
  active_voice_id?: string;
  what_we_do?: string;
  real_proof_points?: string;
  content_dna?: string;
  target_audience: string;
  voice_persona: string;
  brand_primary_hex: string;
  brand_accent_hex: string;
  monthly_followers_goal: number;
  current_followers: number;
  monthly_reach_goal: number;
  current_reach: number;
  posts_per_week: number;
  timezone: string;
  autopilot_enabled: boolean;
  trend_interval_hours: number;
  last_autopilot_run?: string | null;
  last_daily_brief_date?: string | null;
  publisher_webhook_url?: string;
  instagram_ig_user_id?: string;
  instagram_token_configured?: boolean;
  linkedin_author_urn?: string;
  linkedin_token_configured?: boolean;
  publisher_configured?: boolean;
}

export interface SocialProfile {
  id: string;
  role: "self" | "leader";
  name: string;
  platform: "instagram" | "linkedin" | "youtube" | "x" | "facebook" | "web";
  handle: string;
  url: string;
  followers_label: string;
  niche: string;
  bio_summary: string;
  content_patterns: string[];
  top_hooks: string[];
  posting_cadence: string;
  analysis: { takeaway?: string; snippets_sampled?: number; ai_provider?: string };
  verification_status: string;
  last_analyzed_at?: string | null;
  created_at: string;
}

export interface SocialTrend {
  id: string;
  topic: string;
  platform: string;
  hook_pattern: string;
  why_viral: string;
  brand_angle?: string;
  source_title: string;
  source_url: string;
  published_at: string;
  virality_score: number;
  discovered_at: string;
}

export interface SocialCreative {
  id: string;
  platform: "linkedin" | "instagram" | "x" | "youtube";
  format: string;
  status: "pending_approval" | "scheduled" | "published" | "rejected" | "publish_failed" | "needs_publisher";
  title: string;
  hook_line_1: string;
  hook_line_2: string;
  caption: string;
  pinned_comment: string;
  story_angle: string;
  viral_score: number;
  score_breakdown: {
    hook_strength?: number;
    founder_voice?: number;
    value_density?: number;
    scroll_structure?: number;
    shareability?: number;
    total_50?: number;
    ai_provider?: string;
  };
  graphic_brief: {
    layout_type?: string;
    brand_name?: string;
    primary_hex?: string;
    accent_hex?: string;
    headline?: string;
    subheadline?: string;
    stat_callout?: string;
    key_points?: string[];
    footer?: string;
  };
  gemini_image_prompt: string;
  production_kit?: {
    design_theme?: "dark_editorial" | "indigo_obsidian" | "warm_editorial" | "emerald_terminal";
    generated_at?: string;
    ai_provider?: string;
    image_html?: string;
    carousel_html?: string;
    video_html?: string;
    carousel_slides?: Array<{
      slide_no: number;
      role: string;
      kicker: string;
      headline: string;
      body: string;
      highlight_chip?: string;
    }>;
    video_script?: {
      duration_seconds?: number;
      music_vibe?: string;
      cover_title?: string;
      scenes?: Array<{
        timecode: string;
        beat: string;
        spoken_line: string;
        on_screen_text: string;
        camera_shot: string;
        broll_cue: string;
      }>;
    };
  };
  trend_source_url?: string;
  trend_topic?: string;
  best_post_time_label?: string;
  content_hash?: string;
  alt_text?: string;
  search_keywords?: string[];
  qa_report?: {
    total_score: number;
    threshold: number;
    hard_gates_passed: boolean;
    gates: Array<{ gate: string; passed: boolean; note: string }>;
    breakdown: {
      strategic_relevance: number;
      originality: number;
      usefulness: number;
      factual_reliability: number;
      brand_voice: number;
      creative_quality: number;
      platform_fit: number;
      accessibility: number;
    };
  };
  pipeline_trace?: Array<{
    stage: string;
    label: string;
    status: "completed" | "warning" | "skipped";
    summary: string;
  }>;
  scheduled_for?: string | null;
  published_at?: string | null;
  publish_result?: string | null;
  hooks?: string[];
  proof_notes?: Array<{ text: string; url?: string }>;
  needs_checking?: string;
  voice_name?: string;
  source_mode?: string;
  created_at: string;
  updated_at: string;
}

export interface SocialAiState {
  runtime?: string;
  goals: SocialGoals;
  brands?: SocialBrand[];
  voices?: SocialVoice[];
  profiles: SocialProfile[];
  trends: SocialTrend[];
  ideas?: SocialIdea[];
  competitor_ads?: SocialCompetitorAd[];
  competitor_posts?: SocialCompetitorPost[];
  references?: SocialReferenceAsset[];
  daily_briefs?: DailySocialBrief[];
  creatives: SocialCreative[];
  skills_installed: string[];
}

export interface InstagramOAuthStatus {
  provider: string;
  configured: boolean;
  app_id_configured: boolean;
  app_secret_configured: boolean;
  config_id_configured: boolean;
  graph_version: string;
  missing_env_vars: string[];
  redirect_uri: string;
  production_redirect_uri: string;
  deauthorize_callback_url: string;
  data_deletion_callback_url: string;
  connected: boolean;
  instagram_ig_user_id: string;
  instagram_username: string;
  instagram_name: string;
  account_type: string;
  followers_count?: number | null;
  token_expires_at: string;
  connected_at: string;
  token_masked: string;
}

export interface ClientUser {
  id: string;
  name: string;
  company_name: string;
  mobile: string;
  email: string;
  role: "owner" | "member" | "admin";
  access_level: "full_account" | "workspace";
  permissions: string[];
  is_owner: boolean;
  is_active?: boolean;
  email_verified: boolean;
  mobile_verified: boolean;
  created_at: string;
  last_login_at: string;
}

export interface TaskControlLimits {
  lead_scrape_per_day: number;
  max_leads_per_scrape: number;
  research_per_day: number;
  social_ai_per_day: number;
  outreach_per_day: number;
  ai_calls_per_day: number;
}

export interface UserUsageSummary {
  date: string;
  is_owner: boolean;
  limits: TaskControlLimits;
  used: {
    lead_scrape: number;
    research: number;
    social_ai: number;
    outreach: number;
    ai_calls: number;
  };
}

export interface SystemErrorLog {
  id: string;
  source: string;
  code: string;
  message: string;
  user_email: string;
  created_at: string;
}

export interface AdminControlsResponse {
  limits: TaskControlLimits;
  auth_status: ClientAuthStatus;
  ai: AppSettings["ai"];
  outreach: OutreachStatusResponse;
  error_logs: SystemErrorLog[];
}

export interface ClientAuthStatus {
  storage_configured?: boolean;
  storage_backend?: string;
  email_otp_configured?: boolean;
  email_otp_provider?: string;
  mobile_otp_required?: boolean;
  mobile_otp_configured?: boolean;
  mobile_otp_provider?: string;
  ready: boolean;
  missing_setup?: string[];
}

export interface ClientSessionResponse {
  authenticated: boolean;
  user: ClientUser | null;
  auth_status?: ClientAuthStatus;
}

export interface ClientAuthSuccessResponse {
  authenticated: boolean;
  user: ClientUser;
}

export interface SignupOtpRequestResponse {
  challenge_id: string;
  email: string;
  mobile: string;
  email_sent_via: string;
  mobile_sent_via?: string;
  expires_in_seconds: number;
  message: string;
}

// ==================== SEO AI Studio Types ====================

export type SeoWindow = "28d" | "3m" | "6m";

export interface SeoVerificationSnippet {
  site_key_masked: string;
  verification_code: string;
  meta_tag: string;
  script_snippet: string;
  verified: boolean;
  last_checked_at?: string | null;
  last_check_detail?: string | null;
}

export interface SeoSiteConfig {
  id: string;
  domain: string;
  site_url: string;
  brand_name: string;
  products: string[];
  niche: string;
  country: string;
  writing_memory: string;
  verification: SeoVerificationSnippet;
  gsc_connected: boolean;
  gsc_property: string;
  ga4_connected: boolean;
  ga4_property_id: string;
  google_oauth_connected: boolean;
  google_oauth_available?: boolean;
  pagespeed_configured: boolean;
  pagespeed_key_masked?: string;
  lightspeed_configured: boolean;
  lightspeed_key_masked?: string;
  lightspeed_endpoint?: string;
  max_crawl_pages: number;
  auto_agent_enabled: boolean;
  schedule_time_label: string;
  last_audit_at?: string | null;
  last_google_sync_at?: string | null;
  created_at: string;
}

export interface SeoDailyPoint {
  date: string;
  label: string;
  clicks: number;
  prev_clicks: number;
  impressions: number;
  prev_impressions: number;
  visits: number;
  prev_visits: number;
  ai_views: number;
  prev_ai_views: number;
}

export interface SeoInsightItem {
  id: string;
  badge: string;
  title: string;
  summary: string;
  likely_reason: string;
  what_to_do: string;
  affected_url?: string;
  severity: "high" | "medium" | "low";
}

export interface SeoKeywordItem {
  id: string;
  keyword: string;
  product: string;
  position: number | null;
  clicks: number;
  impressions: number;
  ctr: number | null;
  searches: number | null;
  difficulty: number | null;
  top_rival: string;
  target: string;
  bucket: "top3" | "4to10" | "11to30" | "beyond30";
  sub_group: "close_p1" | "rising" | "questions" | "tracked";
  has_ai_answer?: boolean;
  source: "gsc" | "crawl_discovery" | "manual";
}

export interface SeoPageReadyFix {
  id: string;
  field: "title" | "meta_description" | "h1" | "intro" | "schema" | "internal_links" | string;
  current_value: string;
  suggested_value: string;
  reason: string;
  status: "ready" | "applied" | "dismissed";
}

export interface SeoPageItem {
  id: string;
  url: string;
  path: string;
  status_code: number;
  indexed_status: "Indexed" | "Indexable" | "Not indexed" | "Not checked" | string;
  index_reason?: string;
  title: string;
  title_len: number;
  meta_description: string;
  desc_len: number;
  h1: string;
  h1_count: number;
  word_count: number;
  canonical: string;
  schemas: string[];
  internal_links_in: number;
  internal_links_out: number;
  clicks: number;
  views: number;
  position: number | null;
  lcp_ms: number | null;
  cls: number | null;
  psi_score: number | null;
  is_slow: boolean;
  problems: Array<{
    code: string;
    severity: "high" | "medium" | "low";
    title: string;
    detail: string;
  }>;
  ready_fixes: SeoPageReadyFix[];
}

export interface SeoProblemBucket {
  code: string;
  severity: "high" | "medium" | "low";
  label: string;
  count: number;
}

export interface SeoGeoReport {
  overall_score: number;
  basis: "none" | "thin" | "partial" | "broad";
  pillars: {
    citability: number;
    structural_readability: number;
    entity_clarity: number;
    eeat_signals: number;
    ai_crawler_access: number;
  };
  ai_crawlers: Array<{
    crawler: string;
    vendor: string;
    purpose: string;
    status: "Allowed" | "Blocked" | "Unspecified";
  }>;
  ai_queries: Array<{
    query: string;
    intent: string;
    target_page: string;
    readiness: "Strong" | "Needs AEO Block" | "Missing Page";
  }>;
  cited_domains: Array<{ domain: string; citations: number }>;
  llms_txt_present: boolean;
}

export interface SeoSiteHealthReport {
  health_score: number;
  healthy_pages: number;
  total_pages: number;
  indexed_count: number;
  not_indexed_count: number;
  index_breakdown: Array<{ label: string; count: number }>;
  robots_found: boolean;
  sitemap_found: boolean;
  sitemap_urls_count: number;
  pagespeed_mobile_score: number | null;
  pagespeed_desktop_score: number | null;
  cwv: {
    lcp_ms: number | null;
    inp_ms: number | null;
    cls: number | null;
    ttfb_ms: number | null;
  };
  problems_by_type: SeoProblemBucket[];
  fix_first: Array<{ page_url: string; path: string; problem: string; severity: "high" | "medium" | "low" }>;
}

export interface SeoBlogDraft {
  id: string;
  title: string;
  topic: string;
  target_keyword: string;
  product: string;
  slug: string;
  status: "waiting_approval" | "approved" | "published" | "rejected";
  meta_title: string;
  meta_description: string;
  article_markdown: string;
  article_html: string;
  schema_jsonld: string;
  word_count: number;
  geo_score: number;
  ai_provider: string;
  saved_label: string;
  created_at: string;
  updated_at: string;
  primary_keywords?: string[];
  faqs?: Array<{ question: string; answer: string }>;
  internal_links?: Array<{ anchor_text: string; destination_url: string; relevance_reason?: string; status?: string }>;
  ai_search_summary?: string;
  image_brief?: { brief: string; alt_text: string };
  research_sources?: Array<{ title: string; url: string; note?: string }>;
  keyword_report?: Array<{ keyword: string; body_count: number; faq_count: number; body_density_pct: number }>;
  qa_score?: number;
  hard_gates_passed?: boolean;
  qa_gates?: Array<{ gate: string; passed: boolean; note: string }>;
  content_hash?: string;
  pipeline_trace?: Array<{
    stage: string;
    label: string;
    status: "completed" | "warning" | "skipped";
    summary: string;
  }>;
}

export interface SeoContentPlanTask {
  id: string;
  title: string;
  task_type: "Blog" | "Change a page" | "New page" | string;
  target_keyword: string;
  target_url?: string;
  product: string;
  due_label: string;
  status: "not_started" | "in_progress" | "done" | "skipped";
  skip_reason?: string;
}

export interface SeoRivalItem {
  id: string;
  domain: string;
  name: string;
  share_of_voice_pct: number;
  created_at: string;
}

export interface SeoRivalMove {
  id: string;
  rival_domain: string;
  keyword: string;
  title: string;
  url: string;
  their_position: number | null;
  day_label: string;
}

export interface SeoAgentLog {
  id: string;
  action: string;
  detail: string;
  cost_label?: string;
  status: "done" | "pending" | "error";
  time_label: string;
  created_at: string;
}

export interface SeoChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  created_at: string;
}

export interface SeoAiState {
  runtime?: "local" | "vercel-cloud";
  site: SeoSiteConfig;
  sites: SeoSiteConfig[];
  metrics: {
    clicks: number;
    clicks_delta_pct: number;
    impressions: number;
    impressions_delta_pct: number;
    search_visits: number;
    search_visits_delta_pct: number;
    ai_answer_views: number;
    ai_answer_views_delta_pct: number;
    ai_answer_clicks: number;
    visits_from_ai_tools: number;
    website_leads: number;
    demo_clicks_from_search: number;
    gsc_synced: boolean;
    ga4_synced: boolean;
    pagespeed_synced: boolean;
  };
  daily_series: SeoDailyPoint[];
  insights: SeoInsightItem[];
  keywords: SeoKeywordItem[];
  pages: SeoPageItem[];
  site_health: SeoSiteHealthReport;
  geo_report: SeoGeoReport;
  blogs: SeoBlogDraft[];
  content_plan: SeoContentPlanTask[];
  rivals: SeoRivalItem[];
  rival_moves: SeoRivalMove[];
  agent_logs: SeoAgentLog[];
  chat_history: SeoChatMessage[];
  weekly_note: {
    highlights: string[];
    focus: string;
    seasonal_tip: string;
    keywords_watched: number;
    tasks_this_week: number;
  };
  skills_loaded: string[];
}
