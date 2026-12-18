"""SQLite persistence layer for Reach Intelligence."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import DATA_DIR, DB_PATH

_INIT_LOCK = threading.Lock()
_INITIALIZED = False


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def init_db() -> None:
    """Create SQLite tables if they do not exist."""
    global _INITIALIZED
    with _INIT_LOCK:
        if _INITIALIZED:
            return
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(DB_PATH)
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS research_tasks (
                    id TEXT PRIMARY KEY,
                    query TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    depth TEXT NOT NULL,
                    channels_json TEXT NOT NULL,
                    max_results INTEGER NOT NULL DEFAULT 5,
                    status TEXT NOT NULL,
                    current_step TEXT,
                    progress INTEGER NOT NULL DEFAULT 0,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT
                );

                CREATE TABLE IF NOT EXISTS research_steps (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL REFERENCES research_tasks(id) ON DELETE CASCADE,
                    step_key TEXT NOT NULL,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL,
                    detail TEXT,
                    started_at TEXT,
                    finished_at TEXT
                );

                CREATE TABLE IF NOT EXISTS research_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL REFERENCES research_tasks(id) ON DELETE CASCADE,
                    channel TEXT NOT NULL,
                    action TEXT NOT NULL,
                    backend TEXT,
                    title TEXT,
                    url TEXT,
                    author TEXT,
                    published_at TEXT,
                    text TEXT,
                    raw_json TEXT,
                    source_kind TEXT NOT NULL DEFAULT 'retrieved',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS channel_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL REFERENCES research_tasks(id) ON DELETE CASCADE,
                    channel TEXT NOT NULL,
                    action TEXT NOT NULL,
                    status TEXT NOT NULL,
                    backend TEXT,
                    elapsed_ms INTEGER,
                    item_count INTEGER NOT NULL DEFAULT 0,
                    error_code TEXT,
                    error_message TEXT,
                    limitation_note TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS reports (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL REFERENCES research_tasks(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    query TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    key_findings_json TEXT NOT NULL,
                    insights_json TEXT NOT NULL,
                    limitations_json TEXT NOT NULL,
                    ai_synthesis TEXT,
                    ai_provider TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chat_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL REFERENCES research_tasks(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    provider TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS channel_diagnostics (
                    channel TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    level TEXT NOT NULL,
                    problems_json TEXT NOT NULL,
                    verified_actions_json TEXT NOT NULL,
                    hint TEXT,
                    checked_at TEXT,
                    last_live_test_json TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_profiles (
                    id TEXT PRIMARY KEY,
                    role TEXT NOT NULL,
                    name TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    handle TEXT NOT NULL,
                    url TEXT,
                    followers_label TEXT,
                    niche TEXT,
                    bio_summary TEXT,
                    content_patterns_json TEXT NOT NULL,
                    top_hooks_json TEXT NOT NULL,
                    posting_cadence TEXT,
                    analysis_json TEXT NOT NULL,
                    verification_status TEXT NOT NULL,
                    last_analyzed_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_goals (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    brand_name TEXT NOT NULL,
                    niche TEXT NOT NULL,
                    brand_stage TEXT NOT NULL DEFAULT 'Early-Stage Startup',
                    what_we_do TEXT NOT NULL DEFAULT '',
                    real_proof_points TEXT NOT NULL DEFAULT '',
                    content_dna TEXT NOT NULL DEFAULT '',
                    brand_overview TEXT NOT NULL DEFAULT '',
                    brand_strategy_json TEXT NOT NULL DEFAULT '{}',
                    active_brand_id TEXT NOT NULL DEFAULT 'brand_default',
                    target_audience TEXT NOT NULL,
                    voice_persona TEXT NOT NULL,
                    brand_primary_hex TEXT NOT NULL,
                    brand_accent_hex TEXT NOT NULL,
                    monthly_followers_goal INTEGER NOT NULL DEFAULT 10000,
                    current_followers INTEGER NOT NULL DEFAULT 0,
                    monthly_reach_goal INTEGER NOT NULL DEFAULT 250000,
                    current_reach INTEGER NOT NULL DEFAULT 0,
                    posts_per_week INTEGER NOT NULL DEFAULT 7,
                    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
                    autopilot_enabled INTEGER NOT NULL DEFAULT 1,
                    trend_interval_hours INTEGER NOT NULL DEFAULT 6,
                    last_autopilot_run TEXT,
                    publisher_webhook_url TEXT,
                    instagram_ig_user_id TEXT,
                    instagram_access_token TEXT,
                    linkedin_author_urn TEXT,
                    linkedin_access_token TEXT,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_trends (
                    id TEXT PRIMARY KEY,
                    topic TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    hook_pattern TEXT,
                    why_viral TEXT,
                    brand_angle TEXT NOT NULL DEFAULT '',
                    source_title TEXT,
                    source_url TEXT,
                    published_at TEXT,
                    virality_score INTEGER NOT NULL DEFAULT 75,
                    discovered_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_creatives (
                    id TEXT PRIMARY KEY,
                    platform TEXT NOT NULL,
                    format TEXT NOT NULL,
                    status TEXT NOT NULL,
                    title TEXT NOT NULL,
                    hook_line_1 TEXT NOT NULL,
                    hook_line_2 TEXT NOT NULL,
                    caption TEXT NOT NULL,
                    pinned_comment TEXT,
                    story_angle TEXT,
                    viral_score INTEGER NOT NULL DEFAULT 80,
                    score_breakdown_json TEXT NOT NULL,
                    graphic_brief_json TEXT NOT NULL,
                    gemini_image_prompt TEXT NOT NULL,
                    production_kit_json TEXT NOT NULL DEFAULT '{}',
                    trend_source_url TEXT,
                    trend_topic TEXT,
                    best_post_time_label TEXT,
                    scheduled_for TEXT,
                    published_at TEXT,
                    publish_result TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS oauth_states (
                    nonce TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    used INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS oauth_deletion_requests (
                    confirmation_code TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    external_user_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS lead_scrape_reports (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    industry TEXT NOT NULL,
                    service_type TEXT NOT NULL,
                    location TEXT NOT NULL,
                    company_type TEXT NOT NULL,
                    accuracy_mode TEXT NOT NULL,
                    engine_used TEXT NOT NULL,
                    queries_json TEXT NOT NULL,
                    notes_json TEXT NOT NULL,
                    total_leads INTEGER NOT NULL DEFAULT 0,
                    hot_leads INTEGER NOT NULL DEFAULT 0,
                    leads_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_brands (
                    id TEXT PRIMARY KEY,
                    brand_name TEXT NOT NULL,
                    niche TEXT NOT NULL,
                    brand_stage TEXT NOT NULL DEFAULT 'Early-Stage Startup',
                    brand_overview TEXT NOT NULL DEFAULT '',
                    what_we_do TEXT NOT NULL DEFAULT '',
                    real_proof_points TEXT NOT NULL DEFAULT '',
                    content_dna TEXT NOT NULL DEFAULT '',
                    target_audience TEXT NOT NULL,
                    voice_persona TEXT NOT NULL,
                    brand_primary_hex TEXT NOT NULL,
                    brand_accent_hex TEXT NOT NULL,
                    brand_strategy_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS scraped_lead_history (
                    lead_key TEXT PRIMARY KEY,
                    domain TEXT NOT NULL,
                    company_key TEXT NOT NULL,
                    website TEXT,
                    company_name TEXT,
                    report_id TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS client_users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    company_name TEXT NOT NULL,
                    mobile TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'client',
                    access_level TEXT NOT NULL DEFAULT 'workspace',
                    permissions_json TEXT NOT NULL DEFAULT '[]',
                    email_verified INTEGER NOT NULL DEFAULT 0,
                    mobile_verified INTEGER NOT NULL DEFAULT 0,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_login_at TEXT
                );

                CREATE TABLE IF NOT EXISTS client_otp_challenges (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL,
                    mobile TEXT NOT NULL,
                    name TEXT NOT NULL,
                    company_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    email_otp_hash TEXT NOT NULL,
                    mobile_otp_hash TEXT NOT NULL,
                    email_verified INTEGER NOT NULL DEFAULT 0,
                    mobile_verified INTEGER NOT NULL DEFAULT 0,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    expires_at INTEGER NOT NULL,
                    consumed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                """
            )
            # Safe schema migrations for existing SQLite DBs
            for stmt in (
                "ALTER TABLE social_goals ADD COLUMN brand_stage TEXT NOT NULL DEFAULT 'Early-Stage Startup'",
                "ALTER TABLE social_goals ADD COLUMN what_we_do TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_goals ADD COLUMN real_proof_points TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_goals ADD COLUMN content_dna TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_goals ADD COLUMN brand_overview TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_goals ADD COLUMN brand_strategy_json TEXT NOT NULL DEFAULT '{}'",
                "ALTER TABLE social_goals ADD COLUMN active_brand_id TEXT NOT NULL DEFAULT 'brand_default'",
                "ALTER TABLE social_trends ADD COLUMN brand_angle TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_creatives ADD COLUMN production_kit_json TEXT NOT NULL DEFAULT '{}'",
                "ALTER TABLE client_users ADD COLUMN role TEXT NOT NULL DEFAULT 'client'",
                "ALTER TABLE client_users ADD COLUMN access_level TEXT NOT NULL DEFAULT 'workspace'",
                "ALTER TABLE client_users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '[]'",
            ):
                try:
                    conn.execute(stmt)
                except sqlite3.OperationalError:
                    pass
            conn.commit()
            _INITIALIZED = True
        finally:
            conn.close()


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    init_db()
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_setting(key: str, default: str = "") -> str:
    with get_conn() as conn:
        row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default


def set_setting(key: str, value: str) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO app_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (key, value, utc_now()),
        )


def json_dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False)
