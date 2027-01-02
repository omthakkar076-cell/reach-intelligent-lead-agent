-- 005_security_control_center.sql
-- Persistent tables for Autonomous Security Monitoring, Bug Detection & Repair Tracking.
-- Additive & non-destructive. Apply to Neon dev first.

CREATE TABLE IF NOT EXISTS security_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_type TEXT NOT NULL DEFAULT 'live_full',
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'completed', 'failed')),
  triggered_by TEXT NOT NULL DEFAULT 'manual',
  severity_counts_json JSONB NOT NULL DEFAULT '{"CRITICAL":0,"HIGH":0,"MEDIUM":0,"LOW":0,"INFO":0}'::jsonb,
  findings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_scans_created ON security_scans (created_at DESC);

CREATE TABLE IF NOT EXISTS detected_bugs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component TEXT NOT NULL,
  title TEXT NOT NULL,
  root_cause TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  proposed_fix TEXT NOT NULL DEFAULT '',
  git_branch TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'proposed', 'approved', 'fixed', 'dismissed')),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_detected_bugs_status ON detected_bugs (status, detected_at DESC);

CREATE TABLE IF NOT EXISTS health_checks (
  id BIGSERIAL PRIMARY KEY,
  target TEXT NOT NULL,
  status_code INT,
  ok BOOLEAN NOT NULL DEFAULT FALSE,
  latency_ms INT NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_checks_checked ON health_checks (checked_at DESC);
