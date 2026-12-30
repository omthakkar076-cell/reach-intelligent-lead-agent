-- 004_performance_ai_agency.sql
-- Multi-Brand Performance Marketing AI Agency Schema (strict read-only + strict tenant isolation).
-- Safe & additive. Apply to Neon dev first.

CREATE TABLE IF NOT EXISTS pm_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  workspace_id UUID,
  business_name TEXT NOT NULL,
  website_url TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  monthly_budget NUMERIC(14,2),
  primary_goal TEXT NOT NULL DEFAULT 'lead_generation',
  primary_kpi TEXT NOT NULL DEFAULT 'CPL',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pm_clients_org ON pm_clients (organization_id);

CREATE TABLE IF NOT EXISTS pm_ad_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES pm_clients(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('google_ads', 'meta_ads', 'linkedin_ads', 'tiktok_ads', 'microsoft_ads')),
  platform_account_id TEXT NOT NULL DEFAULT '',
  account_label TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'read_only' CHECK (mode = 'read_only'),
  connection_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (connection_status IN ('not_configured', 'pending_approval', 'connected', 'error')),
  encrypted_credentials TEXT,
  missing_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_sync_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pm_ad_accounts_client ON pm_ad_accounts (organization_id, client_id);

CREATE TABLE IF NOT EXISTS pm_metric_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES pm_clients(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('google_ads', 'meta_ads', 'linkedin_ads', 'tiktok_ads', 'microsoft_ads')),
  platform_account_id TEXT NOT NULL DEFAULT '',
  campaign_id TEXT NOT NULL DEFAULT '',
  campaign_name TEXT NOT NULL DEFAULT '',
  metric_date DATE NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  impressions BIGINT,
  reach BIGINT,
  clicks BIGINT,
  spend NUMERIC(14,4),
  conversions NUMERIC(14,4),
  leads NUMERIC(14,4),
  attributed_revenue NUMERIC(14,4),
  attribution_definition TEXT NOT NULL DEFAULT '',
  raw_metric_names_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  completeness TEXT NOT NULL DEFAULT 'partial' CHECK (completeness IN ('complete', 'partial', 'unknown')),
  source_type TEXT NOT NULL DEFAULT 'csv_import',
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pm_snapshots_lookup ON pm_metric_snapshots (organization_id, client_id, metric_date DESC);

CREATE TABLE IF NOT EXISTS pm_analysis_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES pm_clients(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  reporting_start DATE,
  reporting_end DATE,
  confidence_label TEXT NOT NULL DEFAULT 'insufficient_data' CHECK (confidence_label IN ('confirmed', 'likely', 'possible', 'insufficient_data')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
  summary TEXT NOT NULL DEFAULT '',
  findings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pm_runs_client ON pm_analysis_runs (organization_id, client_id, retrieved_at DESC);

CREATE TABLE IF NOT EXISTS pm_policy_logs (
  id BIGSERIAL PRIMARY KEY,
  organization_id UUID,
  client_id UUID,
  action TEXT NOT NULL,
  allowed BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
