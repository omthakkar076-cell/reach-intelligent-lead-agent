-- 003_security_rbac_mfa_ratelimit.sql
-- Additive, non-destructive free-first security hardening migration (Neon dev ONLY first).
-- 1. Distributed DB-backed rate limiter table (survives serverless cold starts; zero extra cost).
-- 2. Granular Admin RBAC role column + TOTP MFA columns on users.

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_updated_at ON rate_limits (updated_at);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS admin_role TEXT NOT NULL DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mfa_totp_secret_enc TEXT;

UPDATE users
SET admin_role = 'super_admin'
WHERE is_super_admin = TRUE AND (admin_role IS NULL OR admin_role = 'member');
