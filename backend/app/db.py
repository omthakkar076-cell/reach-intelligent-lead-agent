"""SQLite persistence layer for Reach Intelligence."""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar, Token
from datetime import datetime, timezone
import json
import sqlite3
import threading
from typing import Any, Iterator
import uuid

from .config import DATA_DIR, DB_PATH

_INIT_LOCK = threading.Lock()
_INITIALIZED = False
CURRENT_USER_ID: ContextVar[str] = ContextVar("reach_current_user_id", default="legacy_local")


def get_active_user_id() -> str:
    return CURRENT_USER_ID.get() or "legacy_local"


def set_active_user_id(user_id: str | None) -> Token[str]:
    clean = str(user_id or "").strip() or "legacy_local"
    return CURRENT_USER_ID.set(clean)


def reset_active_user_id(token: Token[str]) -> None:
    CURRENT_USER_ID.reset(token)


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

                CREATE TABLE IF NOT EXISTS user_social_goals (
                    user_id TEXT PRIMARY KEY,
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

                CREATE TABLE IF NOT EXISTS client_task_usage (
                    user_id TEXT NOT NULL,
                    usage_date TEXT NOT NULL,
                    task_type TEXT NOT NULL,
                    count INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, usage_date, task_type)
                );

                CREATE TABLE IF NOT EXISTS system_error_logs (
                    id TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    code TEXT NOT NULL,
                    message TEXT NOT NULL,
                    user_email TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_daily_briefs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    brief_date TEXT NOT NULL,
                    scheduled_label TEXT NOT NULL DEFAULT '08:00 AM',
                    summary TEXT NOT NULL DEFAULT '',
                    competitor_updates_json TEXT NOT NULL DEFAULT '[]',
                    trend_updates_json TEXT NOT NULL DEFAULT '[]',
                    recommended_posts_json TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_references (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    title TEXT NOT NULL,
                    media_type TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    file_name TEXT NOT NULL,
                    file_size INTEGER NOT NULL DEFAULT 0,
                    file_path TEXT NOT NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    focus_tags_json TEXT NOT NULL DEFAULT '[]',
                    competitor_name TEXT NOT NULL DEFAULT '',
                    extracted_dna_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_ideas (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    title TEXT NOT NULL,
                    summary TEXT NOT NULL DEFAULT '',
                    score INTEGER NOT NULL DEFAULT 75,
                    category TEXT NOT NULL DEFAULT 'Teach',
                    status TEXT NOT NULL DEFAULT 'new',
                    format_type TEXT NOT NULL DEFAULT 'Carousel',
                    platforms_json TEXT NOT NULL DEFAULT '["linkedin"]',
                    voice_name TEXT NOT NULL DEFAULT 'Company page',
                    slide_count INTEGER NOT NULL DEFAULT 1,
                    draft_id TEXT,
                    source_url TEXT NOT NULL DEFAULT '',
                    inspiration_label TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_competitor_ads (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    competitor_name TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    format_type TEXT NOT NULL DEFAULT 'Image',
                    headline TEXT NOT NULL,
                    body TEXT NOT NULL DEFAULT '',
                    theme TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'running',
                    running_days INTEGER NOT NULL DEFAULT 7,
                    first_seen TEXT NOT NULL,
                    source_url TEXT NOT NULL DEFAULT '',
                    thumbnail_url TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS social_competitor_posts (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    competitor_name TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    title TEXT NOT NULL,
                    url TEXT NOT NULL DEFAULT '',
                    thumbnail_url TEXT NOT NULL DEFAULT '',
                    media_type TEXT NOT NULL DEFAULT 'post',
                    likes_count INTEGER NOT NULL DEFAULT 0,
                    engagement_label TEXT NOT NULL DEFAULT '0 likes',
                    published_label TEXT NOT NULL DEFAULT '',
                    published_at TEXT NOT NULL,
                    hidden INTEGER NOT NULL DEFAULT 0,
                    hook_summary TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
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

                CREATE TABLE IF NOT EXISTS seo_workspaces (
                    user_id TEXT PRIMARY KEY,
                    data_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS processing_jobs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    job_type TEXT NOT NULL,
                    title TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'queued',
                    current_stage TEXT NOT NULL DEFAULT '',
                    stages_json TEXT NOT NULL DEFAULT '[]',
                    total_records INTEGER NOT NULL DEFAULT 0,
                    processed_records INTEGER NOT NULL DEFAULT 0,
                    succeeded_records INTEGER NOT NULL DEFAULT 0,
                    failed_records INTEGER NOT NULL DEFAULT 0,
                    idempotency_key TEXT,
                    result_json TEXT,
                    quality_report_json TEXT,
                    error_message TEXT,
                    cancel_requested INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT
                );

                CREATE TABLE IF NOT EXISTS ai_usage_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL DEFAULT 'legacy_local',
                    operation TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    model TEXT NOT NULL,
                    prompt_tokens INTEGER NOT NULL DEFAULT 0,
                    completion_tokens INTEGER NOT NULL DEFAULT 0,
                    estimated_cost_usd REAL NOT NULL DEFAULT 0.0,
                    latency_ms INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'ok',
                    error_message TEXT,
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
                "ALTER TABLE client_users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'",
                "ALTER TABLE client_users ADD COLUMN access_level TEXT NOT NULL DEFAULT 'workspace'",
                "ALTER TABLE client_users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '[]'",
                "ALTER TABLE research_tasks ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE reports ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE lead_scrape_reports ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE scraped_lead_history ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE social_brands ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE social_profiles ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE social_trends ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE social_creatives ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy_local'",
                "ALTER TABLE social_creatives ADD COLUMN hooks_json TEXT NOT NULL DEFAULT '[]'",
                "ALTER TABLE social_creatives ADD COLUMN proof_notes_json TEXT NOT NULL DEFAULT '[]'",
                "ALTER TABLE social_creatives ADD COLUMN needs_checking TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE social_creatives ADD COLUMN voice_name TEXT NOT NULL DEFAULT 'Company page'",
                "ALTER TABLE social_creatives ADD COLUMN source_mode TEXT NOT NULL DEFAULT 'Automatic'",
                "ALTER TABLE user_social_goals ADD COLUMN voices_json TEXT NOT NULL DEFAULT '[]'",
                "ALTER TABLE user_social_goals ADD COLUMN active_voice_id TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE user_social_goals ADD COLUMN brand_logo_url TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE user_social_goals ADD COLUMN last_daily_brief_date TEXT",
                "ALTER TABLE social_brands ADD COLUMN brand_logo_url TEXT NOT NULL DEFAULT ''",
            ):
                try:
                    conn.execute(stmt)
                except sqlite3.OperationalError:
                    pass
            try:
                has_legacy = conn.execute("SELECT 1 FROM user_social_goals WHERE user_id = 'legacy_local'").fetchone()
                if not has_legacy:
                    legacy_row = conn.execute("SELECT * FROM social_goals WHERE id = 1").fetchone()
                    if legacy_row:
                        d = dict(legacy_row)
                        conn.execute(
                            """
                            INSERT OR IGNORE INTO user_social_goals (
                                user_id, brand_name, niche, brand_stage, what_we_do, real_proof_points, content_dna,
                                brand_overview, brand_strategy_json, active_brand_id,
                                target_audience, voice_persona, brand_primary_hex, brand_accent_hex,
                                monthly_followers_goal, current_followers, monthly_reach_goal, current_reach, posts_per_week,
                                timezone, autopilot_enabled, trend_interval_hours, last_autopilot_run,
                                publisher_webhook_url, instagram_ig_user_id, instagram_access_token, linkedin_author_urn, linkedin_access_token, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                "legacy_local",
                                d.get("brand_name", "Reach Intelligence"),
                                d.get("niche", "AI Automation & Digital Growth"),
                                d.get("brand_stage", "Early-Stage Startup"),
                                d.get("what_we_do", ""),
                                d.get("real_proof_points", ""),
                                d.get("content_dna", ""),
                                d.get("brand_overview", ""),
                                d.get("brand_strategy_json", "{}"),
                                d.get("active_brand_id", "brand_default"),
                                d.get("target_audience", ""),
                                d.get("voice_persona", ""),
                                d.get("brand_primary_hex", "#6366f1"),
                                d.get("brand_accent_hex", "#10b981"),
                                d.get("monthly_followers_goal", 10000),
                                d.get("current_followers", 0),
                                d.get("monthly_reach_goal", 250000),
                                d.get("current_reach", 0),
                                d.get("posts_per_week", 7),
                                d.get("timezone", "Asia/Kolkata"),
                                d.get("autopilot_enabled", 1),
                                d.get("trend_interval_hours", 6),
                                d.get("last_autopilot_run"),
                                d.get("publisher_webhook_url", ""),
                                d.get("instagram_ig_user_id", ""),
                                d.get("instagram_access_token", ""),
                                d.get("linkedin_author_urn", ""),
                                d.get("linkedin_access_token", ""),
                                d.get("updated_at", utc_now()),
                            ),
                        )
            except Exception:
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


def log_system_error(source: str, code: str, message: str, user_email: str = "") -> None:
    """Persist technical errors exclusively for the owner admin console."""
    try:
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO system_error_logs (id, source, code, message, user_email, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    f"err_{uuid.uuid4().hex[:10]}",
                    str(source)[:64],
                    str(code)[:64],
                    str(message)[:600],
                    str(user_email or "")[:200],
                    utc_now(),
                ),
            )
            conn.execute(
                """
                DELETE FROM system_error_logs WHERE id NOT IN (
                    SELECT id FROM system_error_logs ORDER BY created_at DESC LIMIT 60
                )
                """
            )
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Deep-Processing Job Store & AI Usage Cost Tracking
# ---------------------------------------------------------------------------
def recover_interrupted_jobs() -> int:
    """Mark jobs left in 'processing' or 'queued' state after an unexpected restart."""
    try:
        with get_conn() as conn:
            cur = conn.execute(
                """
                UPDATE processing_jobs
                SET status = 'failed',
                    current_stage = 'interrupted_by_restart',
                    error_message = 'Server restarted before job completed. Partial results (if any) were preserved.',
                    updated_at = ?,
                    completed_at = ?
                WHERE status IN ('queued', 'processing')
                """,
                (utc_now(), utc_now()),
            )
            return int(cur.rowcount or 0)
    except Exception:
        return 0


def create_processing_job(
    *,
    job_type: str,
    title: str,
    stages: list[dict[str, Any]],
    total_records: int = 0,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    uid = get_active_user_id()
    now = utc_now()
    if idempotency_key:
        with get_conn() as conn:
            existing = conn.execute(
                """
                SELECT * FROM processing_jobs
                WHERE user_id = ? AND idempotency_key = ? AND status IN ('queued', 'processing', 'completed')
                ORDER BY created_at DESC LIMIT 1
                """,
                (uid, idempotency_key),
            ).fetchone()
            if existing:
                return _row_to_job(existing)

    jid = f"job_{uuid.uuid4().hex[:12]}"
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO processing_jobs
            (id, user_id, job_type, title, status, current_stage, stages_json, total_records,
             processed_records, succeeded_records, failed_records, idempotency_key,
             created_at, updated_at)
            VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, 0, 0, 0, ?, ?, ?)
            """,
            (
                jid,
                uid,
                job_type,
                title[:200],
                stages[0]["key"] if stages else "",
                json_dumps(stages),
                max(0, int(total_records)),
                idempotency_key,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM processing_jobs WHERE id = ?", (jid,)).fetchone()
    return _row_to_job(row)


def _row_to_job(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "job_type": row["job_type"],
        "title": row["title"],
        "status": row["status"],
        "current_stage": row["current_stage"],
        "stages": json.loads(row["stages_json"] or "[]"),
        "total_records": row["total_records"],
        "processed_records": row["processed_records"],
        "succeeded_records": row["succeeded_records"],
        "failed_records": row["failed_records"],
        "result": json.loads(row["result_json"]) if row["result_json"] else None,
        "quality_report": json.loads(row["quality_report_json"]) if row["quality_report_json"] else None,
        "error_message": row["error_message"],
        "cancel_requested": bool(row["cancel_requested"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "completed_at": row["completed_at"],
    }


def update_processing_job(
    job_id: str,
    *,
    status: str | None = None,
    current_stage: str | None = None,
    stages: list[dict[str, Any]] | None = None,
    total_records: int | None = None,
    processed_records: int | None = None,
    succeeded_records: int | None = None,
    failed_records: int | None = None,
    result: Any | None = None,
    quality_report: Any | None = None,
    error_message: str | None = None,
    completed: bool = False,
) -> None:
    fields: list[str] = ["updated_at = ?"]
    vals: list[Any] = [utc_now()]
    if status is not None:
        fields.append("status = ?")
        vals.append(status)
    if current_stage is not None:
        fields.append("current_stage = ?")
        vals.append(current_stage)
    if stages is not None:
        fields.append("stages_json = ?")
        vals.append(json_dumps(stages))
    if total_records is not None:
        fields.append("total_records = ?")
        vals.append(max(0, int(total_records)))
    if processed_records is not None:
        fields.append("processed_records = ?")
        vals.append(max(0, int(processed_records)))
    if succeeded_records is not None:
        fields.append("succeeded_records = ?")
        vals.append(max(0, int(succeeded_records)))
    if failed_records is not None:
        fields.append("failed_records = ?")
        vals.append(max(0, int(failed_records)))
    if result is not None:
        fields.append("result_json = ?")
        vals.append(json_dumps(result))
    if quality_report is not None:
        fields.append("quality_report_json = ?")
        vals.append(json_dumps(quality_report))
    if error_message is not None:
        fields.append("error_message = ?")
        vals.append(str(error_message)[:1000])
    if completed:
        fields.append("completed_at = ?")
        vals.append(utc_now())
    vals.append(job_id)
    with get_conn() as conn:
        conn.execute(f"UPDATE processing_jobs SET {', '.join(fields)} WHERE id = ?", vals)


def get_processing_job(job_id: str, include_any_user: bool = False) -> dict[str, Any] | None:
    uid = get_active_user_id()
    with get_conn() as conn:
        if include_any_user:
            row = conn.execute("SELECT * FROM processing_jobs WHERE id = ?", (job_id,)).fetchone()
        else:
            row = conn.execute("SELECT * FROM processing_jobs WHERE id = ? AND user_id = ?", (job_id, uid)).fetchone()
    return _row_to_job(row) if row else None


def is_job_cancel_requested(job_id: str) -> bool:
    with get_conn() as conn:
        row = conn.execute("SELECT cancel_requested FROM processing_jobs WHERE id = ?", (job_id,)).fetchone()
    return bool(row and row["cancel_requested"])


def request_job_cancel(job_id: str) -> dict[str, Any] | None:
    uid = get_active_user_id()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE processing_jobs
            SET cancel_requested = 1,
                status = CASE WHEN status = 'queued' THEN 'cancelled' ELSE status END,
                updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (utc_now(), job_id, uid),
        )
        row = conn.execute("SELECT * FROM processing_jobs WHERE id = ? AND user_id = ?", (job_id, uid)).fetchone()
    return _row_to_job(row) if row else None


def list_processing_jobs(limit: int = 25, job_type: str | None = None) -> list[dict[str, Any]]:
    uid = get_active_user_id()
    with get_conn() as conn:
        if job_type:
            rows = conn.execute(
                "SELECT * FROM processing_jobs WHERE user_id = ? AND job_type = ? ORDER BY created_at DESC LIMIT ?",
                (uid, job_type, max(1, min(100, limit))),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM processing_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
                (uid, max(1, min(100, limit))),
            ).fetchall()
    return [_row_to_job(r) for r in rows]


def log_ai_usage(
    *,
    operation: str,
    provider: str,
    model: str,
    prompt_chars: int = 0,
    completion_chars: int = 0,
    latency_ms: int = 0,
    status: str = "ok",
    error_message: str | None = None,
) -> None:
    """Estimate token count & cost transparently per user and operation."""
    try:
        ptok = max(0, prompt_chars // 4)
        ctok = max(0, completion_chars // 4)
        # Approximate list prices per 1K tokens (conservative estimates, clearly marked estimated_cost_usd)
        low = f"{provider} {model}".lower()
        if "flash" in low:
            rate_in, rate_out = 0.00015, 0.0006
        elif "haiku" in low:
            rate_in, rate_out = 0.0008, 0.004
        elif "gpt-4o-mini" in low:
            rate_in, rate_out = 0.00015, 0.0006
        else:
            rate_in, rate_out = 0.001, 0.003
        est_cost = round((ptok / 1000.0) * rate_in + (ctok / 1000.0) * rate_out, 6)
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO ai_usage_logs
                (id, user_id, operation, provider, model, prompt_tokens, completion_tokens,
                 estimated_cost_usd, latency_ms, status, error_message, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"aiu_{uuid.uuid4().hex[:10]}",
                    get_active_user_id(),
                    operation[:64],
                    provider[:64],
                    model[:64],
                    ptok,
                    ctok,
                    est_cost,
                    max(0, int(latency_ms)),
                    status[:24],
                    (error_message or "")[:400] or None,
                    utc_now(),
                ),
            )
    except Exception:
        pass


def get_ai_usage_summary() -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT COUNT(*) AS calls,
                   COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                   COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                   COALESCE(SUM(estimated_cost_usd), 0.0) AS estimated_cost_usd,
                   COALESCE(AVG(latency_ms), 0) AS avg_latency_ms
            FROM ai_usage_logs WHERE user_id = ?
            """,
            (uid,),
        ).fetchone()
        recent = conn.execute(
            "SELECT operation, provider, model, prompt_tokens, completion_tokens, estimated_cost_usd, latency_ms, status, created_at "
            "FROM ai_usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
            (uid,),
        ).fetchall()
    return {
        "total_calls": int(row["calls"] or 0),
        "prompt_tokens_est": int(row["prompt_tokens"] or 0),
        "completion_tokens_est": int(row["completion_tokens"] or 0),
        "estimated_cost_usd": round(float(row["estimated_cost_usd"] or 0.0), 6),
        "avg_latency_ms": int(row["avg_latency_ms"] or 0),
        "cost_basis": "estimated_from_chars",
        "recent": [dict(r) for r in recent],
    }
