-- Reach Intelligence — Centralized Research Gateway Migration (002)
-- Strict sequential monthly-credit waterfall: #1 Crawl4AI -> #2 Jina Reader -> #3 Firecrawl
-- 7-day managed free trial (Admin master keys) -> Day 8+ BYOK (user's own keys only)

-- 1. Add 7-day trial & managed-plan fields to organizations
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  ADD COLUMN IF NOT EXISTS managed_plan BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS daily_research_limit INTEGER NOT NULL DEFAULT 30;

-- 2. Admin Master Provider Configs (encrypted API keys; NEVER sent to customer frontend)
CREATE TABLE IF NOT EXISTS platform_provider_configs (
  provider TEXT PRIMARY KEY CHECK (provider IN ('crawl4ai', 'jina', 'firecrawl')),
  label TEXT NOT NULL,
  priority_order INTEGER NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  base_url TEXT NOT NULL DEFAULT '',
  encrypted_api_key TEXT NOT NULL DEFAULT '',
  monthly_credit_limit INTEGER NOT NULL DEFAULT 1000,
  monthly_credits_used INTEGER NOT NULL DEFAULT 0,
  usage_month TEXT NOT NULL DEFAULT TO_CHAR(NOW(), 'YYYY-MM'),
  health_status TEXT NOT NULL DEFAULT 'unconfigured',
  last_error TEXT,
  last_checked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_provider_configs (provider, label, priority_order, base_url, monthly_credit_limit, health_status) VALUES
  ('crawl4ai', 'Crawl4AI (Self-Hosted Primary)', 1, '', 50000, 'unconfigured'),
  ('jina', 'Jina Reader (Fallback #2)', 2, 'https://r.jina.ai', 1000, 'unconfigured'),
  ('firecrawl', 'Firecrawl (Cloud Fallback #3)', 3, 'https://api.firecrawl.dev/v1', 500, 'unconfigured')
ON CONFLICT (provider) DO NOTHING;

-- 3. Intelligent Research Cache (avoids duplicate fetches & preserves free monthly credits)
CREATE TABLE IF NOT EXISTS research_cache (
  cache_key TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'extract',
  provider_used TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_research_cache_expires ON research_cache (expires_at);

-- 4. Per-Provider Usage, Latency, Failures & Cost Logs
CREATE TABLE IF NOT EXISTS research_gateway_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  key_source TEXT NOT NULL CHECK (key_source IN ('admin_trial', 'user_byok', 'cache', 'none')),
  provider TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'extract',
  target_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'cache_hit', 'rate_limited', 'quota_exhausted', 'skipped', 'failed')),
  latency_ms INTEGER NOT NULL DEFAULT 0,
  credits_used INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rg_logs_time ON research_gateway_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rg_logs_provider ON research_gateway_logs (provider, created_at DESC);
