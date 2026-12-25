"""FastAPI entrypoint for Reach Intelligence."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from urllib.parse import urlencode
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .ai_provider import chat_with_research_context, get_public_ai_status, test_ai_connection
from .client_auth import (
    CLIENT_SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    AuthFlowError,
    authenticate_client_login,
    check_and_consume_task_limit,
    get_client_auth_status,
    get_owner_control_limits,
    get_user_daily_usage,
    list_client_accounts,
    list_system_error_logs,
    request_signup_otps,
    require_full_account_session,
    save_owner_control_limits,
    update_client_account_access,
    verify_client_session_token,
    verify_signup_otps,
)
from .config import APP_HOST, APP_PORT, FRONTEND_DIST_DIR, resolve_agent_reach_bin
from .db import (
    create_processing_job,
    get_active_user_id,
    get_ai_usage_summary,
    get_conn,
    get_processing_job,
    get_setting,
    init_db,
    is_job_cancel_requested,
    json_dumps,
    list_processing_jobs,
    log_system_error,
    recover_interrupted_jobs,
    request_job_cancel,
    reset_active_user_id,
    set_active_user_id,
    set_setting,
    update_processing_job,
    utc_now,
)
from .exporter import export_json, export_markdown, export_pdf
from .lead_scraper import (
    delete_lead_scrape_report,
    discover_lead_candidates,
    enrich_lead_batch,
    generate_lead_pitch,
    get_excluded_lead_count,
    list_lead_scrape_reports,
    run_realtime_lead_scrape,
    save_lead_scrape_report,
)
from .meta_oauth import (
    OAUTH_STATE_COOKIE,
    STATE_TTL_SECONDS,
    build_authorize_url,
    create_oauth_state,
    disconnect_instagram_oauth,
    exchange_code_and_connect,
    get_deletion_request_status,
    get_instagram_oauth_status,
    handle_data_deletion_signed_request,
    handle_deauthorize_signed_request,
    sanitize_return_to,
    save_local_meta_config,
    verify_and_consume_oauth_state,
)
from .outreach import (
    build_outreach_channel_cards,
    get_public_outreach_status,
    test_outreach_connection,
    trigger_outreach_campaign,
)
from .reach_runner import ALLOWED_CHANNELS, build_channel_command, run_agent_reach
from .research_engine import execute_research_task, subscribe_task, unsubscribe_task
from .creative_renderer import render_carousel_deck_html, render_motion_video_html, render_single_image_html
from .seo_ai import (
    act_on_page_fix,
    act_on_seo_blog,
    add_seo_keyword,
    ask_seo_agent,
    generate_seo_blog_draft,
    get_seo_ai_state,
    run_realtime_seo_audit,
    scan_seo_rivals,
    sync_google_seo_data,
    upsert_seo_site_settings,
    verify_site_code,
)
from .social_ai import (
    analyze_brand_strategy,
    analyze_social_accounts,
    approve_and_schedule_creative,
    delete_brand,
    delete_brand_logo,
    delete_creative,
    delete_reference_asset,
    delete_social_profile,
    discover_market_leaders,
    drop_idea,
    generate_brand_creatives,
    generate_social_ideas,
    get_brand_logo_file,
    get_reference_file_path,
    get_social_ai_state,
    get_social_goals,
    hide_competitor_post,
    list_brands,
    list_reference_assets,
    run_autopilot_cycle,
    run_daily_8am_brief,
    run_due_daily_8am_briefs,
    run_social_pipeline,
    save_brand_logo,
    save_reference_asset,
    scan_competitor_intelligence,
    scan_viral_trends,
    select_creative_hook,
    switch_active_brand,
    update_social_goals,
    upsert_brand,
    upsert_social_profile,
    write_idea_to_draft,
)

CHANNEL_SETUP_GUIDES: dict[str, dict[str, Any]] = {
    "instagram": {
        "login_command": "agent-reach login instagram",
        "verify_command": "agent-reach check instagram --text",
        "notes": [
            "Open a local PowerShell / Terminal window on your desktop and run `agent-reach login instagram`.",
            "Sign in manually inside the dedicated CloakBrowser window that opens (personal Chrome is never touched).",
            "Once logged in, click 'Test Connection' here to verify search, profile, and posts.",
            "Until authenticated, Reach Intelligence can still search publicly indexed Instagram pages via Web fallback.",
        ],
    },
    "linkedin": {
        "login_command": "agent-reach login linkedin",
        "verify_command": "agent-reach check linkedin --text",
        "notes": [
            "Open a local PowerShell / Terminal window on your desktop and run `agent-reach login linkedin`.",
            "Sign in manually inside the dedicated CloakBrowser window.",
            "LinkedIn native actions cover job search and job description reads; public industry Pulse articles can also be researched via Web fallback.",
        ],
    },
    "reddit": {
        "login_command": "agent-reach login reddit",
        "verify_command": "agent-reach check reddit --text",
        "notes": [
            "Reddit sometimes blocks unauthenticated JSON endpoints with HTTP 403 network security blocks.",
            "Reach Intelligence automatically uses `--backend public-web` search as a safe fallback for Reddit discussions.",
            "You can optionally run `agent-reach login reddit` in a local PowerShell window and re-test.",
        ],
    },
    "bilibili": {
        "login_command": "agent-reach login bilibili",
        "verify_command": "agent-reach check bilibili --text",
        "notes": [
            "Bilibili search and hot rankings work without login; subtitle reading may require signing in via `agent-reach login bilibili`.",
        ],
    },
}


class CreateResearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=1000)
    mode: Literal["general", "deep", "competitor", "youtube", "github", "pain_points", "social", "web"] = "general"
    depth: Literal["quick", "standard", "deep"] = "standard"
    channels: list[str] = Field(default_factory=lambda: ["web"])
    max_results: int = Field(default=5, ge=1, le=15)
    allow_public_fallback: bool = True
    target_url: str | None = None


class ChatRequest(BaseModel):
    task_id: str = Field(..., min_length=3, max_length=64)
    question: str = Field(..., min_length=2, max_length=1500)


class SettingsUpdateRequest(BaseModel):
    ai_provider: Literal["gemini", "anthropic", "openai_compatible"] | None = None
    gemini_api_key: str | None = None
    gemini_model: str | None = None
    anthropic_api_key: str | None = None
    anthropic_model: str | None = None
    openai_api_key: str | None = None
    openai_base_url: str | None = None
    openai_model: str | None = None
    theme: Literal["dark", "light"] | None = None
    default_max_results: int | None = Field(default=None, ge=1, le=15)
    email_mode: Literal["none", "resend", "smtp", "webhook"] | None = None
    resend_api_key: str | None = None
    from_email: str | None = None
    smtp_host: str | None = None
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    smtp_user: str | None = None
    smtp_password: str | None = None
    email_webhook_url: str | None = None
    whatsapp_mode: Literal["none", "whatsapp_cloud", "webhook"] | None = None
    whatsapp_token: str | None = None
    whatsapp_phone_id: str | None = None
    whatsapp_webhook_url: str | None = None


class DirectToolRequest(BaseModel):
    target: str = Field(..., min_length=1, max_length=2048)
    lang: str | None = "en,en-orig"


class LeadScrapeRequest(BaseModel):
    industry: str = Field(..., min_length=2, max_length=200)
    service_type: str = Field(..., min_length=2, max_length=200)
    location: str = Field(default="Global", max_length=120)
    client_profile: str = Field(default="", max_length=300)
    company_type: Literal["all", "no_website", "has_website", "startup", "ecommerce", "local_smb", "agency"] = "all"
    accuracy_mode: Literal["standard", "deep"] = "deep"
    sources: list[str] = Field(default_factory=lambda: ["web"])
    engine: Literal["auto", "google_gemini", "live_web"] = "auto"
    max_results: int = Field(default=25, ge=3, le=100)
    exclude_domains: list[str] = Field(default_factory=list)
    exclude_companies: list[str] = Field(default_factory=list)


class LeadEnrichBatchRequest(BaseModel):
    candidates: list[dict[str, Any]]
    service_type: str = Field(..., min_length=2, max_length=200)
    accuracy_mode: Literal["standard", "deep"] = "deep"
    exclude_domains: list[str] = Field(default_factory=list)
    exclude_companies: list[str] = Field(default_factory=list)


class OutreachTriggerRequest(BaseModel):
    leads: list[dict[str, Any]] = Field(..., min_length=1, max_length=100)
    channels: list[Literal["email", "whatsapp"]] = Field(..., min_length=1)
    service_type: str = Field(..., min_length=2, max_length=200)
    email_subject: str = Field(default="Quick {{service_type}} audit for {{company_name}}")
    email_body: str = Field(default="")
    whatsapp_message: str = Field(default="")
    outreach_config: dict[str, Any] | None = None


class LeadPitchRequest(BaseModel):
    lead: dict[str, Any]
    service_type: str = Field(..., min_length=2, max_length=200)


class SocialProfileRequest(BaseModel):
    role: Literal["self", "leader"]
    name: str = Field(..., min_length=1, max_length=120)
    platform: Literal["instagram", "linkedin", "youtube", "x", "facebook", "web"]
    handle: str = Field(..., min_length=1, max_length=300)
    niche: str = Field(default="", max_length=200)


class SocialDiscoverLeadersRequest(BaseModel):
    niche: str = Field(..., min_length=2, max_length=200)
    platform: Literal["instagram", "linkedin", "youtube", "x"] = "instagram"


class SocialAnalyzeRequest(BaseModel):
    role: Literal["self", "leader"] | None = None


class SocialTrendsRequest(BaseModel):
    niche: str = Field(default="", max_length=200)
    platform: Literal["all", "linkedin", "instagram", "youtube", "x"] = "all"


class SocialGenerateCreativesRequest(BaseModel):
    platform: Literal["linkedin", "instagram", "x", "youtube"] = "linkedin"
    format_type: Literal["carousel", "post", "reel_script", "thread", "infographic"] = "carousel"
    topic_override: str = Field(default="", max_length=300)
    dna_structure: Literal["auto", "structure_a", "structure_b", "structure_c"] = "auto"
    count: int = Field(default=2, ge=1, le=4)


class SocialApproveRequest(BaseModel):
    action: Literal["approve_schedule", "post_now", "reject", "build_kit"] = "approve_schedule"
    custom_scheduled_for: str | None = None
    edited_caption: str | None = None
    edited_hook_1: str | None = None
    edited_hook_2: str | None = None


async def _social_ai_scheduler_loop() -> None:
    """24/7 background loop: dispatches due scheduled posts and triggers daily 8:00 AM Intelligence Briefs."""
    while True:
        try:
            await asyncio.sleep(60)
            await run_due_daily_8am_briefs()
            goals = get_social_goals()
            if goals.get("autopilot_enabled"):
                await run_autopilot_cycle(force=False)
        except asyncio.CancelledError:
            break
        except Exception:
            await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    recover_interrupted_jobs()
    scheduler = asyncio.create_task(_social_ai_scheduler_loop())
    try:
        yield
    finally:
        scheduler.cancel()
        try:
            await scheduler
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Reach Intelligence API", version="1.0.0", lifespan=lifespan)

_extra_cors = [
    o.strip().rstrip("/")
    for o in os.environ.get("REACH_CORS_ORIGINS", "").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "https://reach-intelligent-lead-agent-two.vercel.app",
        f"http://{APP_HOST}:{APP_PORT}",
        f"http://localhost:{APP_PORT}",
        *_extra_cors,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def client_context_and_pna_middleware(request: Request, call_next):
    user = verify_client_session_token(request.cookies.get(CLIENT_SESSION_COOKIE))
    request.state.client_user = user
    tok = set_active_user_id(user["id"] if user else "legacy_local")
    try:
        response = await call_next(request)
    except Exception as exc:
        log_system_error("fastapi", type(exc).__name__, str(exc), str((user or {}).get("email") or ""))
        raise
    finally:
        reset_active_user_id(tok)
    if request.headers.get("access-control-request-private-network") == "true":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


def _require_owner_if_member(request: Request) -> None:
    user = getattr(request.state, "client_user", None)
    require_auth = os.environ.get("REQUIRE_AUTH", "").strip().lower() in ("1", "true", "yes")
    if require_auth and not user:
        raise HTTPException(status_code=401, detail="Authentication required.")
    if user and not user.get("is_owner"):
        raise HTTPException(status_code=403, detail="Admin settings are restricted to the account owner.")


def _enforce_member_task_limit(request: Request, task_type: str) -> None:
    user = getattr(request.state, "client_user", None)
    try:
        check_and_consume_task_limit(user, task_type)
    except AuthFlowError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


def _map_status_label(raw_status: str) -> str:
    return {
        "ready": "Connected",
        "needs_login": "Requires Login",
        "broken": "Partially Working",
        "not_added": "Not Configured",
        "needs_setup": "Not Configured",
        "unverified": "Connected",
    }.get(raw_status, "Unavailable")


def _row_to_report(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "task_id": row["task_id"],
        "title": row["title"],
        "query": row["query"],
        "mode": row["mode"],
        "summary": row["summary"],
        "key_findings": json.loads(row["key_findings_json"] or "[]"),
        "insights": json.loads(row["insights_json"] or "[]"),
        "limitations": json.loads(row["limitations_json"] or "[]"),
        "ai_synthesis": row["ai_synthesis"],
        "ai_provider": row["ai_provider"],
        "created_at": row["created_at"],
    }


def _load_task_bundle(task_id: str) -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        t_row = conn.execute("SELECT * FROM research_tasks WHERE id = ? AND user_id = ?", (task_id, uid)).fetchone()
        if not t_row:
            raise HTTPException(status_code=404, detail="Research task not found")
        steps = [
            dict(r)
            for r in conn.execute(
                "SELECT step_key, title, status, detail, started_at, finished_at FROM research_steps WHERE task_id = ? ORDER BY id ASC",
                (task_id,),
            ).fetchall()
        ]
        items = []
        for r in conn.execute(
            "SELECT id, channel, action, backend, title, url, author, published_at, text, raw_json, source_kind FROM research_items WHERE task_id = ? ORDER BY id ASC",
            (task_id,),
        ).fetchall():
            d = dict(r)
            d["raw"] = json.loads(d.pop("raw_json")) if d.get("raw_json") else None
            items.append(d)
        runs = [
            dict(r)
            for r in conn.execute(
                "SELECT channel, action, status, backend, elapsed_ms, item_count, error_code, error_message, limitation_note FROM channel_runs WHERE task_id = ? ORDER BY id ASC",
                (task_id,),
            ).fetchall()
        ]
        rep_row = conn.execute("SELECT * FROM reports WHERE task_id = ? ORDER BY created_at DESC LIMIT 1", (task_id,)).fetchone()
        chat = [
            dict(r)
            for r in conn.execute(
                "SELECT id, role, content, provider, created_at FROM chat_messages WHERE task_id = ? ORDER BY id ASC",
                (task_id,),
            ).fetchall()
        ]

    return {
        "task": {
            "id": t_row["id"],
            "query": t_row["query"],
            "mode": t_row["mode"],
            "depth": t_row["depth"],
            "channels": json.loads(t_row["channels_json"]),
            "max_results": t_row["max_results"],
            "status": t_row["status"],
            "current_step": t_row["current_step"],
            "progress": t_row["progress"],
            "error_message": t_row["error_message"],
            "created_at": t_row["created_at"],
            "updated_at": t_row["updated_at"],
            "completed_at": t_row["completed_at"],
        },
        "steps": steps,
        "items": items,
        "channel_runs": runs,
        "report": _row_to_report(rep_row) if rep_row else None,
        "chat": chat,
    }


def _parse_outreach_header(request: Request) -> dict[str, Any] | None:
    raw_hdr = request.headers.get("x-outreach-config")
    if not raw_hdr:
        return None
    try:
        parsed = json.loads(raw_hdr)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


async def _refresh_diagnostics(override_outreach: dict[str, Any] | None = None) -> dict[str, Any]:
    doc_res, ch_res, br_res, ver_res = await asyncio.gather(
        run_agent_reach(["doctor"], timeout=25.0),
        run_agent_reach(["channels"], timeout=20.0),
        run_agent_reach(["browser", "status"], timeout=15.0),
        run_agent_reach(["version"], timeout=10.0),
    )

    doc_channels = (doc_res.data or {}).get("result", {}).get("channels", []) if doc_res.ok else []
    tools = (doc_res.data or {}).get("result", {}).get("tools", []) if doc_res.ok else []
    spec_channels = {c["name"]: c for c in ((ch_res.data or {}).get("channels", []) if ch_res.ok else [])}

    now = utc_now()
    with get_conn() as conn:
        for c in doc_channels:
            ch = c["channel"]
            conn.execute(
                """
                INSERT INTO channel_diagnostics
                (channel, status, level, problems_json, verified_actions_json, hint, checked_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(channel) DO UPDATE SET
                    status = excluded.status,
                    level = excluded.level,
                    problems_json = excluded.problems_json,
                    verified_actions_json = excluded.verified_actions_json,
                    hint = excluded.hint,
                    checked_at = excluded.checked_at,
                    updated_at = excluded.updated_at
                """,
                (
                    ch,
                    c.get("status", "unknown"),
                    c.get("level", "optional"),
                    json_dumps(c.get("problems") or []),
                    json_dumps(c.get("verified_actions") or []),
                    c.get("hint"),
                    c.get("checked_at"),
                    now,
                ),
            )
        cached_tests = {
            r["channel"]: json.loads(r["last_live_test_json"]) if r["last_live_test_json"] else None
            for r in conn.execute("SELECT channel, last_live_test_json FROM channel_diagnostics").fetchall()
        }

    merged: list[dict[str, Any]] = []
    for c in doc_channels:
        ch = c["channel"]
        spec = spec_channels.get(ch, {})
        raw_status = c.get("status", "unknown")
        merged.append(
            {
                "channel": ch,
                "label": ALLOWED_CHANNELS.get(ch, {}).get("label", ch.title()),
                "category": "research",
                "description": spec.get("description") or "",
                "level": c.get("level", "optional"),
                "raw_status": raw_status,
                "status_label": _map_status_label(raw_status),
                "problems": c.get("problems") or [],
                "verified_actions": c.get("verified_actions") or [],
                "actions": spec.get("actions") or [],
                "hint": c.get("hint"),
                "checked_at": c.get("checked_at"),
                "last_live_test": cached_tests.get(ch),
                "supported_in_app": ch in ALLOWED_CHANNELS,
                "setup_guide": CHANNEL_SETUP_GUIDES.get(ch),
            }
        )

    outreach_cards = build_outreach_channel_cards(override_outreach, cached_tests)
    merged.extend(outreach_cards)

    return {
        "agent_reach_bin": resolve_agent_reach_bin(),
        "version": ((ver_res.data or {}).get("result") or {}).get("version") if ver_res.ok else None,
        "install_method": ((ver_res.data or {}).get("result") or {}).get("install_method") if ver_res.ok else None,
        "tools": tools,
        "browser": (br_res.data or {}).get("result") if br_res.ok else {"error": br_res.error_message},
        "channels": merged,
    }


@app.get("/api/health")
async def health() -> dict[str, Any]:
    exe = resolve_agent_reach_bin()
    ver = await run_agent_reach(["version"], timeout=10.0) if exe else None
    return {
        "ok": True,
        "agent_reach_found": bool(exe),
        "agent_reach_bin": exe,
        "agent_reach_version": ((ver.data or {}).get("result") or {}).get("version") if ver and ver.ok else None,
    }


@app.get("/api/overview")
async def overview(request: Request) -> dict[str, Any]:
    user = getattr(request.state, "client_user", None)
    is_member = bool(user and not user.get("is_owner"))
    uid = get_active_user_id()
    channels: list[dict[str, Any]] = []
    if not is_member:
        diag = await _refresh_diagnostics(_parse_outreach_header(request))
        channels = diag["channels"]
    with get_conn() as conn:
        totals = conn.execute(
            """
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
            FROM research_tasks
            WHERE user_id = ?
            """,
            (uid,),
        ).fetchone()
        recent_tasks = [
            {
                "id": r["id"],
                "query": r["query"],
                "mode": r["mode"],
                "depth": r["depth"],
                "channels": json.loads(r["channels_json"]),
                "status": r["status"],
                "progress": r["progress"],
                "created_at": r["created_at"],
            }
            for r in conn.execute(
                "SELECT id, query, mode, depth, channels_json, status, progress, created_at FROM research_tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 6",
                (uid,),
            ).fetchall()
        ]
        recent_reports = [
            _row_to_report(r)
            for r in conn.execute("SELECT * FROM reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 5", (uid,)).fetchall()
        ]
        lead_totals = conn.execute(
            "SELECT COUNT(*) AS batches, COALESCE(SUM(total_leads), 0) AS leads FROM lead_scrape_reports WHERE user_id = ?",
            (uid,),
        ).fetchone()

    connected = [c for c in channels if c["raw_status"] in ("ready", "unverified")]
    login_req = [c for c in channels if c["raw_status"] == "needs_login"]
    partial = [c for c in channels if c["raw_status"] == "broken"]
    return {
        "metrics": {
            "total_tasks": int(totals["total"] or 0),
            "completed_tasks": int(totals["completed"] or 0),
            "failed_tasks": int(totals["failed"] or 0),
            "connected_channels": len(connected),
            "available_channels": len([c for c in channels if c["raw_status"] != "not_added"]),
            "login_required_channels": len(login_req),
            "partial_channels": len(partial),
            "saved_lead_reports": int(lead_totals["batches"] or 0),
            "total_scraped_leads": int(lead_totals["leads"] or 0),
        },
        "channels": channels,
        "recent_tasks": recent_tasks,
        "recent_reports": recent_reports,
        "ai_status": {"configured": bool(get_public_ai_status().get("configured")), "provider": "managed"} if is_member else get_public_ai_status(),
    }


@app.get("/api/channels")
async def list_channels(request: Request) -> dict[str, Any]:
    _require_owner_if_member(request)
    return await _refresh_diagnostics(_parse_outreach_header(request))


@app.post("/api/channels/diagnostics")
async def run_full_diagnostics(request: Request) -> dict[str, Any]:
    _require_owner_if_member(request)
    diag = await _refresh_diagnostics(_parse_outreach_header(request))
    text_res = await run_agent_reach(["doctor"], timeout=20.0)
    return {
        **diag,
        "raw_doctor": text_res.data,
    }


@app.post("/api/channels/{channel}/test")
async def test_channel(channel: str, request: Request) -> dict[str, Any]:
    _require_owner_if_member(request)
    hdr_outreach = _parse_outreach_header(request)
    if channel in ("email_outreach", "whatsapp_outreach"):
        summary = await test_outreach_connection(channel, hdr_outreach)
        now = utc_now()
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO channel_diagnostics (channel, status, level, problems_json, verified_actions_json, last_live_test_json, checked_at, updated_at)
                VALUES (?, ?, 'outreach', '[]', '[]', ?, ?, ?)
                ON CONFLICT(channel) DO UPDATE SET last_live_test_json = excluded.last_live_test_json, updated_at = excluded.updated_at
                """,
                (channel, "ready" if summary["ok"] else "needs_setup", json_dumps(summary), now, now),
            )
        diag = await _refresh_diagnostics(hdr_outreach)
        return {"test": summary, "diagnostics": diag}

    if channel not in ALLOWED_CHANNELS:
        raise HTTPException(status_code=400, detail=f"Unsupported channel '{channel}'.")
    res = await run_agent_reach(["check", channel], timeout=75.0)
    results = (res.data or {}).get("results") or []
    passed_count = sum(1 for r in results if r.get("passed"))
    summary = {
        "channel": channel,
        "ok": res.ok,
        "passed_count": passed_count,
        "total_count": len(results),
        "results": results,
        "error_message": res.error_message,
        "tested_at": utc_now(),
    }
    with get_conn() as conn:
        conn.execute(
            "UPDATE channel_diagnostics SET last_live_test_json = ?, updated_at = ? WHERE channel = ?",
            (json_dumps(summary), utc_now(), channel),
        )
    diag = await _refresh_diagnostics(hdr_outreach)
    return {"test": summary, "diagnostics": diag}


@app.get("/api/outreach/status")
async def outreach_status_route(request: Request) -> dict[str, Any]:
    return get_public_outreach_status(_parse_outreach_header(request))


@app.post("/api/research")
async def start_research(req: CreateResearchRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "research")
    valid_channels = [c for c in req.channels if c in ALLOWED_CHANNELS]
    if not valid_channels:
        raise HTTPException(status_code=400, detail="Select at least one supported channel.")
    task_id = f"task_{uuid.uuid4().hex[:12]}"
    uid = get_active_user_id()
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO research_tasks
            (id, user_id, query, mode, depth, channels_json, max_results, status, current_step, progress, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 'Queued', 2, ?, ?)
            """,
            (task_id, uid, req.query.strip(), req.mode, req.depth, json_dumps(valid_channels), req.max_results, now, now),
        )
    asyncio.create_task(
        execute_research_task(
            task_id,
            query=req.query.strip(),
            mode=req.mode,
            depth=req.depth,
            channels=valid_channels,
            max_results=req.max_results,
            allow_public_fallback=req.allow_public_fallback,
            target_url=req.target_url,
        )
    )
    return {"task_id": task_id, "status": "queued"}


@app.get("/api/research/{task_id}")
async def get_research(task_id: str) -> dict[str, Any]:
    return _load_task_bundle(task_id)


@app.get("/api/research/{task_id}/events")
async def stream_research_events(task_id: str):
    bundle = _load_task_bundle(task_id)
    q = subscribe_task(task_id)

    async def event_stream():
        try:
            yield f"data: {json.dumps({'type': 'snapshot', 'bundle': bundle}, ensure_ascii=False)}\n\n"
            if bundle["task"]["status"] in ("completed", "failed"):
                return
            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
                    if ev.get("type") in ("done", "error"):
                        break
                except asyncio.TimeoutError:
                    yield f": keepalive\n\n"
        finally:
            unsubscribe_task(task_id, q)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@app.get("/api/history")
async def get_history(q: str = Query(default="")) -> dict[str, Any]:
    uid = get_active_user_id()
    term = f"%{q.strip()}%"
    with get_conn() as conn:
        if q.strip():
            rows = conn.execute(
                "SELECT * FROM research_tasks WHERE user_id = ? AND (query LIKE ? OR mode LIKE ?) ORDER BY created_at DESC LIMIT 100",
                (uid, term, term),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM research_tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", (uid,)).fetchall()
        reports_by_task = {
            r["task_id"]: r["id"]
            for r in conn.execute("SELECT id, task_id FROM reports WHERE user_id = ?", (uid,)).fetchall()
        }
    return {
        "tasks": [
            {
                "id": r["id"],
                "query": r["query"],
                "mode": r["mode"],
                "depth": r["depth"],
                "channels": json.loads(r["channels_json"]),
                "status": r["status"],
                "progress": r["progress"],
                "report_id": reports_by_task.get(r["id"]),
                "created_at": r["created_at"],
                "completed_at": r["completed_at"],
            }
            for r in rows
        ]
    }


@app.delete("/api/history/{task_id}")
async def delete_history(task_id: str) -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM research_tasks WHERE id = ? AND user_id = ?", (task_id, uid))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
    return {"ok": True, "deleted": task_id}


@app.get("/api/reports")
async def list_reports(q: str = Query(default="")) -> dict[str, Any]:
    uid = get_active_user_id()
    term = f"%{q.strip()}%"
    with get_conn() as conn:
        if q.strip():
            rows = conn.execute(
                "SELECT * FROM reports WHERE user_id = ? AND (title LIKE ? OR query LIKE ? OR summary LIKE ?) ORDER BY created_at DESC LIMIT 100",
                (uid, term, term, term),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", (uid,)).fetchall()
    return {"reports": [_row_to_report(r) for r in rows]}


@app.get("/api/reports/{report_id}")
async def get_report(report_id: str) -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        r = conn.execute("SELECT * FROM reports WHERE id = ? AND user_id = ?", (report_id, uid)).fetchone()
        if not r:
            raise HTTPException(status_code=404, detail="Report not found")
    bundle = _load_task_bundle(r["task_id"])
    return bundle


@app.delete("/api/reports/{report_id}")
async def delete_report(report_id: str) -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM reports WHERE id = ? AND user_id = ?", (report_id, uid))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Report not found")
    return {"ok": True, "deleted": report_id}


@app.get("/api/reports/{report_id}/export")
async def export_report(report_id: str, format: Literal["md", "json", "pdf"] = "md"):
    uid = get_active_user_id()
    with get_conn() as conn:
        r = conn.execute("SELECT * FROM reports WHERE id = ? AND user_id = ?", (report_id, uid)).fetchone()
        if not r:
            raise HTTPException(status_code=404, detail="Report not found")
    bundle = _load_task_bundle(r["task_id"])
    report = _row_to_report(r)
    items = bundle["items"]
    runs = bundle["channel_runs"]

    if format == "json":
        content = export_json(report, items, runs)
        return Response(
            content=content,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{report_id}.json"'},
        )
    if format == "pdf":
        pdf_bytes = export_pdf(report, items, runs)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{report_id}.pdf"'},
        )
    md = export_markdown(report, items, runs)
    return PlainTextResponse(
        content=md,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{report_id}.md"'},
    )


@app.post("/api/assistant/chat")
async def assistant_chat(req: ChatRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "ai_calls")
    bundle = _load_task_bundle(req.task_id)
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO chat_messages (task_id, role, content, provider, created_at) VALUES (?, 'user', ?, NULL, ?)",
            (req.task_id, req.question.strip(), now),
        )

    reply, provider = await chat_with_research_context(
        question=req.question.strip(),
        query=bundle["task"]["query"],
        report_summary=(bundle["report"] or {}).get("summary", ""),
        items=bundle["items"],
        channel_runs=bundle["channel_runs"],
        chat_history=bundle["chat"],
    )

    reply_time = utc_now()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO chat_messages (task_id, role, content, provider, created_at) VALUES (?, 'assistant', ?, ?, ?)",
            (req.task_id, reply, provider, reply_time),
        )
    return {"role": "assistant", "content": reply, "provider": provider, "created_at": reply_time}


@app.post("/api/tools/youtube/subtitle")
async def fetch_youtube_subtitle(req: DirectToolRequest) -> dict[str, Any]:
    try:
        cmd = build_channel_command("youtube", "subtitle", target=req.target, lang=req.lang or "en,en-orig", timeout=60)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    res = await run_agent_reach(cmd, timeout=70.0)
    if not res.ok or not res.data:
        raise HTTPException(status_code=502, detail=res.error_message or "Failed to extract subtitles")
    return res.data


@app.post("/api/tools/github/read")
async def fetch_github_repo(req: DirectToolRequest) -> dict[str, Any]:
    try:
        cmd = build_channel_command("github", "read", target=req.target, timeout=45)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    res = await run_agent_reach(cmd, timeout=55.0)
    if not res.ok or not res.data:
        raise HTTPException(status_code=502, detail=res.error_message or "Failed to read repository")
    return res.data


@app.post("/api/tools/web/read")
async def fetch_web_page(req: DirectToolRequest) -> dict[str, Any]:
    try:
        cmd = build_channel_command("web", "read", target=req.target, timeout=45)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    res = await run_agent_reach(cmd, timeout=55.0)
    if not res.ok or not res.data:
        raise HTTPException(status_code=502, detail=res.error_message or "Failed to read web page")
    return res.data


@app.post("/api/leads/discover")
async def discover_leads_route(req: LeadScrapeRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "lead_scrape")
    user = getattr(request.state, "client_user", None)
    max_cap = req.max_results
    if user and not user.get("is_owner"):
        max_cap = min(req.max_results, max(1, get_owner_control_limits().get("max_leads_per_scrape", 50)))
    return await discover_lead_candidates(
        industry=req.industry.strip(),
        service_type=req.service_type.strip(),
        location=req.location.strip() or "Global",
        client_profile=req.client_profile.strip(),
        company_type=req.company_type,
        sources=req.sources,
        engine=req.engine,
        max_results=max_cap,
        exclude_domains=req.exclude_domains,
        exclude_companies=req.exclude_companies,
    )


@app.post("/api/leads/enrich-batch")
async def enrich_leads_batch_route(req: LeadEnrichBatchRequest) -> dict[str, Any]:
    leads = await enrich_lead_batch(
        req.candidates,
        req.service_type.strip(),
        accuracy_mode=req.accuracy_mode,
        exclude_domains=req.exclude_domains,
        exclude_companies=req.exclude_companies,
    )
    return {"leads": leads, "count": len(leads)}


@app.post("/api/leads/scrape")
async def scrape_leads_route(req: LeadScrapeRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "lead_scrape")
    user = getattr(request.state, "client_user", None)
    max_cap = req.max_results
    if user and not user.get("is_owner"):
        max_cap = min(req.max_results, max(1, get_owner_control_limits().get("max_leads_per_scrape", 50)))
    return await run_realtime_lead_scrape(
        industry=req.industry.strip(),
        service_type=req.service_type.strip(),
        location=req.location.strip() or "Global",
        client_profile=req.client_profile.strip(),
        company_type=req.company_type,
        accuracy_mode=req.accuracy_mode,
        sources=req.sources,
        engine=req.engine,
        max_results=max_cap,
        exclude_domains=req.exclude_domains,
        exclude_companies=req.exclude_companies,
    )


# ==================== ACCURACY-FIRST JOBS, VERIFICATION & AI COST ROUTES ====================
@app.post("/api/verify/email")
async def verify_email_route(request: Request) -> dict[str, Any]:
    from .verification_engine import verify_email_5tier

    body = await request.json()
    email = str(body.get("email") or "").strip()
    if not email:
        raise HTTPException(status_code=400, detail="email is required")
    return await verify_email_5tier(email)


@app.get("/api/usage/ai-cost")
async def ai_cost_usage_route() -> dict[str, Any]:
    return get_ai_usage_summary()


@app.get("/api/jobs")
async def list_jobs_route(limit: int = Query(default=25), job_type: str | None = Query(default=None)) -> dict[str, Any]:
    return {"jobs": list_processing_jobs(limit=limit, job_type=job_type)}


@app.get("/api/jobs/{job_id}")
async def get_job_route(job_id: str) -> dict[str, Any]:
    job = get_processing_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"job": job}


@app.post("/api/jobs/{job_id}/cancel")
async def cancel_job_route(job_id: str) -> dict[str, Any]:
    job = request_job_cancel(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"job": job}


@app.post("/api/leads/jobs")
async def start_lead_scrape_job_route(req: LeadScrapeRequest, request: Request) -> dict[str, Any]:
    """Start an accuracy-first multi-stage background lead scrape job with real progress & cancellation."""
    _enforce_member_task_limit(request, "lead_scrape")
    user = getattr(request.state, "client_user", None)
    active_uid = getattr(request.state, "client_user_id", None) or "legacy_local"
    max_cap = req.max_results
    if user and not user.get("is_owner"):
        max_cap = min(req.max_results, max(1, get_owner_control_limits().get("max_leads_per_scrape", 50)))

    stages = [
        {"key": "input_validation", "label": "Validating search criteria", "status": "completed", "detail": f"{req.industry} · {req.service_type} · {req.location}"},
        {"key": "discovery", "label": "Discovering candidate businesses", "status": "active", "detail": "Querying live search engines"},
        {"key": "enrichment", "label": "Scraping websites & contact signals", "status": "pending", "detail": ""},
        {"key": "verification", "label": "Cross-verifying emails (DNS/MX), phones & duplicates", "status": "pending", "detail": ""},
        {"key": "quality_check", "label": "Running quality assurance & saving report", "status": "pending", "detail": ""},
    ]
    job = create_processing_job(
        job_type="lead_scrape",
        title=f"Lead Scrape: {req.industry} · {req.service_type}",
        stages=stages,
        total_records=max_cap,
    )
    job_id = job["id"]

    async def _run_job() -> None:
        tok = set_active_user_id(active_uid)
        try:
            update_processing_job(job_id, status="processing", current_stage="discovery", stages=stages)
            disc = await discover_lead_candidates(
                industry=req.industry.strip(),
                service_type=req.service_type.strip(),
                location=req.location.strip() or "Global",
                client_profile=req.client_profile.strip(),
                company_type=req.company_type,
                sources=req.sources,
                engine=req.engine,
                max_results=max_cap,
                exclude_domains=req.exclude_domains,
                exclude_companies=req.exclude_companies,
            )
            candidates = disc.get("candidates") or []
            if is_job_cancel_requested(job_id):
                update_processing_job(job_id, status="cancelled", current_stage="cancelled", completed=True)
                return

            stages[1]["status"] = "completed"
            stages[1]["detail"] = f"{len(candidates)} candidates found via {disc.get('engine_used')}"
            stages[2]["status"] = "active"
            stages[2]["detail"] = f"Processing {len(candidates)} candidate websites in batches"
            update_processing_job(job_id, current_stage="enrichment", stages=stages, total_records=len(candidates))

            batch_size = 10
            all_leads: list[dict[str, Any]] = []
            failed_count = 0
            processed = 0
            for start in range(0, len(candidates), batch_size):
                if is_job_cancel_requested(job_id):
                    update_processing_job(
                        job_id,
                        status="cancelled",
                        current_stage="cancelled",
                        processed_records=processed,
                        succeeded_records=len(all_leads),
                        failed_records=failed_count,
                        result={"leads": all_leads, "partial": True},
                        completed=True,
                    )
                    return
                chunk = candidates[start : start + batch_size]
                try:
                    enriched = await enrich_lead_batch(
                        chunk,
                        req.service_type.strip(),
                        accuracy_mode=req.accuracy_mode,
                        exclude_domains=req.exclude_domains,
                        exclude_companies=req.exclude_companies,
                    )
                    all_leads.extend(enriched)
                    failed_count += max(0, len(chunk) - len(enriched))
                except Exception:
                    failed_count += len(chunk)
                processed += len(chunk)
                update_processing_job(
                    job_id,
                    processed_records=processed,
                    succeeded_records=len(all_leads),
                    failed_records=failed_count,
                    stages=stages,
                )

            stages[2]["status"] = "completed"
            stages[2]["detail"] = f"{len(all_leads)} enriched ({failed_count} skipped/unreachable)"
            stages[3]["status"] = "completed"
            mx_ok = sum(1 for l in all_leads if (l.get("primary_email_verification") or {}).get("mx_valid"))
            dups = sum(1 for l in all_leads if l.get("is_duplicate"))
            stages[3]["detail"] = f"{mx_ok} MX-verified emails · {dups} duplicate(s) flagged"
            stages[4]["status"] = "active"
            update_processing_job(job_id, current_stage="quality_check", stages=stages)

            from .verification_engine import evaluate_quality

            q_report = evaluate_quality(
                product="lead_scraper",
                checks=[
                    {"name": "discovery_sources", "status": "passed" if candidates else "failed", "detail": f"{len(candidates)} discovered"},
                    {"name": "enrichment_batch", "status": "passed" if all_leads else "failed", "detail": f"{len(all_leads)} succeeded / {failed_count} failed"},
                    {"name": "email_mx_verification", "status": "passed" if mx_ok else "warning", "detail": f"{mx_ok} passed DNS/MX check"},
                    {"name": "duplicate_detection", "status": "passed" if dups == 0 else "warning", "detail": f"{dups} flagged"},
                ],
                has_errors=len(all_leads) == 0,
            )
            payload = {
                "industry": req.industry.strip(),
                "service_type": req.service_type.strip(),
                "location": req.location.strip() or "Global",
                "company_type": req.company_type,
                "accuracy_mode": req.accuracy_mode,
                "engine_used": f"{disc['engine_used']} + Deep Job + 5-Tier DNS/MX Verifier",
                "queries_executed": disc["queries_executed"],
                "notes": disc["notes"],
                "total_leads": len(all_leads),
                "duplicate_count": dups,
                "mx_verified_emails": mx_ok,
                "verification_status": q_report["verification_status"],
                "quality_report": q_report,
                "leads": all_leads,
                "scraped_at": utc_now(),
            }
            if all_leads:
                saved = save_lead_scrape_report(payload)
                payload["saved_report_id"] = saved["id"]

            stages[4]["status"] = "completed"
            stages[4]["detail"] = f"Status: {q_report['verification_status']}"
            final_status = "partially_completed" if (all_leads and failed_count > 0) else ("completed" if all_leads else "failed")
            update_processing_job(
                job_id,
                status=final_status,
                current_stage="done",
                stages=stages,
                processed_records=processed,
                succeeded_records=len(all_leads),
                failed_records=failed_count,
                result=payload,
                quality_report=q_report,
                completed=True,
            )
        except Exception as exc:
            update_processing_job(job_id, status="failed", error_message=str(exc), completed=True)
        finally:
            reset_active_user_id(tok)

    asyncio.create_task(_run_job())
    return {"job": job}


@app.get("/api/leads/excluded")
async def lead_excluded_status_route() -> dict[str, Any]:
    return {"excluded_count": get_excluded_lead_count()}


@app.get("/api/leads/reports")
async def list_lead_reports_route(q: str = Query(default="")) -> dict[str, Any]:
    return {"reports": list_lead_scrape_reports(q), "excluded_count": get_excluded_lead_count()}


@app.post("/api/leads/reports")
async def save_lead_report_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid lead report payload.")
    saved = save_lead_scrape_report(body)
    return {"report": saved, "excluded_count": get_excluded_lead_count()}


@app.delete("/api/leads/reports/{report_id}")
async def delete_lead_report_route(report_id: str) -> dict[str, Any]:
    ok = delete_lead_scrape_report(report_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Lead report not found")
    return {"ok": True, "deleted": report_id}


@app.post("/api/outreach/trigger")
async def outreach_trigger_route(req: OutreachTriggerRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "outreach")
    user = getattr(request.state, "client_user", None)
    header_cfg = None
    if not user or user.get("is_owner"):
        raw_hdr = request.headers.get("x-outreach-config")
        if raw_hdr:
            try:
                header_cfg = json.loads(raw_hdr)
            except Exception:
                header_cfg = None
    merged_cfg = {**(header_cfg or {}), **(req.outreach_config or {})} if (not user or user.get("is_owner")) else None
    return await trigger_outreach_campaign(
        leads=req.leads,
        channels=list(req.channels),
        service_type=req.service_type.strip(),
        email_subject=req.email_subject,
        email_body=req.email_body,
        whatsapp_message=req.whatsapp_message,
        override_cfg=merged_cfg,
    )


@app.post("/api/leads/pitch")
async def lead_pitch_route(req: LeadPitchRequest, request: Request) -> dict[str, str]:
    _enforce_member_task_limit(request, "ai_calls")
    return await generate_lead_pitch(req.lead, req.service_type.strip())


@app.get("/api/settings")
async def get_settings(request: Request) -> dict[str, Any]:
    user = getattr(request.state, "client_user", None)
    if user and not user.get("is_owner"):
        return {
            "theme": get_setting("theme", "dark"),
            "default_max_results": int(get_setting("default_max_results", "5") or "5"),
            "restricted": True,
        }
    return {
        "ai": get_public_ai_status(),
        "outreach": get_public_outreach_status(_parse_outreach_header(request)),
        "theme": get_setting("theme", "dark"),
        "default_max_results": int(get_setting("default_max_results", "5") or "5"),
        "agent_reach_bin": resolve_agent_reach_bin(),
        "bind_host": APP_HOST,
        "bind_port": APP_PORT,
    }


@app.put("/api/settings")
async def update_settings(req: SettingsUpdateRequest, request: Request) -> dict[str, Any]:
    user = getattr(request.state, "client_user", None)
    if user and not user.get("is_owner"):
        if req.theme is not None:
            set_setting("theme", req.theme)
            return await get_settings(request)
        raise HTTPException(status_code=403, detail="Technical settings are restricted to the account owner.")
    if req.ai_provider is not None:
        set_setting("ai_provider", req.ai_provider)
    if req.gemini_api_key is not None and req.gemini_api_key.strip() and "•" not in req.gemini_api_key:
        set_setting("gemini_api_key", req.gemini_api_key.strip())
    if req.gemini_model is not None and req.gemini_model.strip():
        set_setting("gemini_model", req.gemini_model.strip())
    if req.anthropic_api_key is not None and req.anthropic_api_key.strip() and "•" not in req.anthropic_api_key:
        set_setting("anthropic_api_key", req.anthropic_api_key.strip())
    if req.anthropic_model is not None and req.anthropic_model.strip():
        set_setting("anthropic_model", req.anthropic_model.strip())
    if req.openai_api_key is not None and req.openai_api_key.strip() and "•" not in req.openai_api_key:
        set_setting("openai_api_key", req.openai_api_key.strip())
    if req.openai_base_url is not None and req.openai_base_url.strip():
        set_setting("openai_base_url", req.openai_base_url.strip())
    if req.openai_model is not None and req.openai_model.strip():
        set_setting("openai_model", req.openai_model.strip())
    if req.theme is not None:
        set_setting("theme", req.theme)
    if req.default_max_results is not None:
        set_setting("default_max_results", str(req.default_max_results))
    if req.email_mode is not None:
        set_setting("outreach_email_mode", req.email_mode)
    if req.resend_api_key is not None and req.resend_api_key.strip() and "•" not in req.resend_api_key:
        set_setting("resend_api_key", req.resend_api_key.strip())
    if req.from_email is not None:
        set_setting("outreach_from_email", req.from_email.strip())
    if req.smtp_host is not None:
        set_setting("smtp_host", req.smtp_host.strip())
    if req.smtp_port is not None:
        set_setting("smtp_port", str(req.smtp_port))
    if req.smtp_user is not None:
        set_setting("smtp_user", req.smtp_user.strip())
    if req.smtp_password is not None and req.smtp_password.strip() and "•" not in req.smtp_password:
        set_setting("smtp_password", req.smtp_password.strip())
    if req.email_webhook_url is not None:
        set_setting("email_webhook_url", req.email_webhook_url.strip())
    if req.whatsapp_mode is not None:
        set_setting("outreach_whatsapp_mode", req.whatsapp_mode)
    if req.whatsapp_token is not None and req.whatsapp_token.strip() and "•" not in req.whatsapp_token:
        set_setting("whatsapp_token", req.whatsapp_token.strip())
    if req.whatsapp_phone_id is not None:
        set_setting("whatsapp_phone_id", req.whatsapp_phone_id.strip())
    if req.whatsapp_webhook_url is not None:
        set_setting("whatsapp_webhook_url", req.whatsapp_webhook_url.strip())
    return await get_settings(request)


@app.post("/api/settings/test-ai")
async def test_ai_route(request: Request) -> dict[str, Any]:
    _require_owner_if_member(request)
    return await test_ai_connection()


@app.get("/api/social-ai/state")
async def social_ai_state_route() -> dict[str, Any]:
    return get_social_ai_state()


@app.put("/api/social-ai/goals")
async def social_ai_goals_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    return {"goals": update_social_goals(body if isinstance(body, dict) else {})}


@app.post("/api/social-ai/profiles")
async def social_ai_add_profile_route(req: SocialProfileRequest) -> dict[str, Any]:
    prof = upsert_social_profile(
        role=req.role,
        name=req.name,
        platform=req.platform,
        handle=req.handle,
        niche=req.niche,
    )
    return {"profile": prof}


@app.delete("/api/social-ai/profiles/{profile_id}")
async def social_ai_delete_profile_route(profile_id: str) -> dict[str, Any]:
    delete_social_profile(profile_id)
    return {"ok": True}


@app.post("/api/social-ai/discover-leaders")
async def social_ai_discover_leaders_route(req: SocialDiscoverLeadersRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    profiles = await discover_market_leaders(req.niche.strip(), req.platform)
    return {"profiles": profiles, "count": len(profiles)}


@app.post("/api/social-ai/analyze")
async def social_ai_analyze_route(req: SocialAnalyzeRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    return await analyze_social_accounts(req.role)


@app.post("/api/social-ai/trends/scan")
async def social_ai_trends_route(req: SocialTrendsRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    trends = await scan_viral_trends(req.niche.strip(), platform_filter=req.platform)
    return {"trends": trends, "count": len(trends)}


@app.post("/api/social-ai/creatives/generate")
async def social_ai_generate_creatives_route(req: SocialGenerateCreativesRequest, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    creatives = await generate_brand_creatives(
        platform=req.platform,
        format_type=req.format_type,
        topic_override=req.topic_override.strip(),
        dna_structure=req.dna_structure,
        count=req.count,
    )
    return {"creatives": creatives, "count": len(creatives)}


@app.post("/api/social-ai/creatives/{creative_id}/action")
async def social_ai_creative_action_route(creative_id: str, req: SocialApproveRequest) -> dict[str, Any]:
    try:
        cr = await approve_and_schedule_creative(
            creative_id,
            action=req.action,
            custom_scheduled_for=req.custom_scheduled_for,
            edited_caption=req.edited_caption,
            edited_hook_1=req.edited_hook_1,
            edited_hook_2=req.edited_hook_2,
        )
        return {"creative": cr}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.delete("/api/social-ai/creatives/{creative_id}")
async def social_ai_delete_creative_route(creative_id: str) -> dict[str, Any]:
    delete_creative(creative_id)
    return {"ok": True}


@app.post("/api/social-ai/autopilot-tick")
async def social_ai_autopilot_tick_route(force: bool = Query(default=True)) -> dict[str, Any]:
    return await run_autopilot_cycle(force=force)


@app.get("/api/social-ai/brands")
async def social_ai_list_brands_route() -> dict[str, Any]:
    return {"brands": list_brands()}


@app.post("/api/social-ai/brands")
async def social_ai_upsert_brand_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid brand payload.")
    brand = upsert_brand(body, activate=bool(body.get("activate", True)))
    return {"brand": brand, "goals": get_social_goals(), "brands": list_brands()}


@app.post("/api/social-ai/brands/{brand_id}/activate")
async def social_ai_activate_brand_route(brand_id: str) -> dict[str, Any]:
    try:
        goals = switch_active_brand(brand_id)
        return {"goals": goals, "brands": list_brands()}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.delete("/api/social-ai/brands/{brand_id}")
async def social_ai_delete_brand_route(brand_id: str) -> dict[str, Any]:
    try:
        delete_brand(brand_id)
        return {"ok": True, "goals": get_social_goals(), "brands": list_brands()}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/social-ai/brands/analyze")
async def social_ai_analyze_brand_route(request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    body = await request.json()
    if not isinstance(body, dict):
        body = {}
    return await analyze_brand_strategy(
        brand_id=body.get("brand_id"),
        brand_overview_override=body.get("brand_overview"),
    )


@app.post("/api/social-ai/creatives/render-html")
async def social_ai_render_html_route(request: Request) -> dict[str, Any]:
    body = await request.json()
    cr = body.get("creative") if isinstance(body, dict) else None
    if not isinstance(cr, dict):
        raise HTTPException(status_code=400, detail="Missing creative payload.")
    goals = get_social_goals()
    kit = cr.get("production_kit") or {}
    theme = str(body.get("theme") or kit.get("design_theme") or "dark_editorial")
    return {
        "image_html": render_single_image_html(cr, goals, theme=theme),
        "carousel_html": render_carousel_deck_html(cr, kit, goals, theme=theme),
        "video_html": render_motion_video_html(cr, kit, goals, theme=theme),
    }


@app.post("/api/social-ai/brands/{brand_id}/logo")
async def social_ai_upload_brand_logo_route(brand_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Logo file is empty.")
    return save_brand_logo(brand_id, file.filename or "logo.png", file.content_type or "image/png", raw)


@app.get("/api/social-ai/brands/{brand_id}/logo/file")
async def social_ai_get_brand_logo_route(brand_id: str) -> Any:
    info = get_brand_logo_file(brand_id)
    if not info:
        raise HTTPException(status_code=404, detail="Brand logo not found.")
    fpath, mime = info
    return FileResponse(path=str(fpath), media_type=mime)


@app.delete("/api/social-ai/brands/{brand_id}/logo")
async def social_ai_delete_brand_logo_route(brand_id: str) -> dict[str, Any]:
    return delete_brand_logo(brand_id)


@app.post("/api/social-ai/daily-brief/run")
async def social_ai_daily_brief_run_route(request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    return await run_daily_8am_brief(force=True)


@app.get("/api/social-ai/references")
async def social_ai_list_references_route() -> dict[str, Any]:
    return {"references": list_reference_assets()}


@app.post("/api/social-ai/references/upload")
async def social_ai_upload_reference_route(
    file: UploadFile = File(...),
    title: str = Form(default=""),
    notes: str = Form(default=""),
    focus_tags: str = Form(default="[]"),
    competitor_name: str = Form(default=""),
) -> dict[str, Any]:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        tags = json.loads(focus_tags or "[]")
        if not isinstance(tags, list):
            tags = []
    except Exception:
        tags = [x.strip() for x in str(focus_tags).split(",") if x.strip()]
    asset = await save_reference_asset(
        file_name=file.filename or "reference.bin",
        mime_type=file.content_type or "application/octet-stream",
        file_bytes=raw,
        title=title,
        notes=notes,
        focus_tags=tags,
        competitor_name=competitor_name,
    )
    return {"reference": asset}


@app.get("/api/social-ai/references/{ref_id}/file")
async def social_ai_get_reference_file_route(ref_id: str) -> Any:
    info = get_reference_file_path(ref_id)
    if not info:
        raise HTTPException(status_code=404, detail="Reference media not found.")
    fpath, mime_type, fname = info
    return FileResponse(path=str(fpath), media_type=mime_type, filename=fname)


@app.delete("/api/social-ai/references/{ref_id}")
async def social_ai_delete_reference_route(ref_id: str) -> dict[str, Any]:
    delete_reference_asset(ref_id)
    return {"ok": True}


@app.post("/api/social-ai/competitors/scan")
async def social_ai_scan_competitors_route(request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    return await scan_competitor_intelligence()


@app.post("/api/social-ai/competitor-posts/{post_id}/hide")
async def social_ai_hide_comp_post_route(post_id: str, request: Request) -> dict[str, Any]:
    body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
    hide_competitor_post(post_id, hidden=bool(body.get("hidden", True)))
    return {"ok": True}


@app.post("/api/social-ai/ideas/generate")
async def social_ai_generate_ideas_route(request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    body = await request.json()
    prompt_override = str((body or {}).get("prompt_override") or "")
    count = int((body or {}).get("count") or 6)
    ideas = await generate_social_ideas(prompt_override=prompt_override, count=count)
    return {"ideas": ideas, "count": len(ideas)}


@app.post("/api/social-ai/ideas/{idea_id}/write")
async def social_ai_write_idea_route(idea_id: str, request: Request) -> dict[str, Any]:
    _enforce_member_task_limit(request, "social_ai")
    body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
    fmt_override = str((body or {}).get("format") or "").strip() or None
    try:
        return await write_idea_to_draft(idea_id, format_override=fmt_override)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/social-ai/ideas/{idea_id}/drop")
async def social_ai_drop_idea_route(idea_id: str) -> dict[str, Any]:
    try:
        return {"idea": drop_idea(idea_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.put("/api/social-ai/creatives/{creative_id}/hook")
async def social_ai_select_hook_route(creative_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    try:
        cr = select_creative_hook(creative_id, str((body or {}).get("hook") or ""))
        return {"creative": cr}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


class ClientSignupOtpRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    company_name: str = Field(..., min_length=2, max_length=160)
    mobile: str = Field(..., min_length=7, max_length=24)
    email: str = Field(..., min_length=5, max_length=200)
    password: str = Field(..., min_length=8, max_length=128)


class ClientVerifyOtpRequest(BaseModel):
    challenge_id: str = Field(..., min_length=6, max_length=64)
    email_otp: str = Field(..., min_length=6, max_length=12)
    mobile_otp: str = Field(default="", max_length=12)


class ClientLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=128)


@app.get("/api/auth/client/status")
async def client_auth_status_route(request: Request) -> dict[str, Any]:
    user = getattr(request.state, "client_user", None)
    return get_client_auth_status(include_technical=bool(user and user.get("is_owner")))


@app.get("/api/auth/session")
async def client_auth_session_route(request: Request) -> dict[str, Any]:
    user = verify_client_session_token(request.cookies.get(CLIENT_SESSION_COOKIE))
    is_owner = bool(user and user.get("is_owner"))
    return {
        "authenticated": bool(user),
        "user": user,
        "auth_status": get_client_auth_status(include_technical=is_owner),
    }


@app.get("/api/usage/me")
async def client_usage_me_route(request: Request) -> JSONResponse:
    user = getattr(request.state, "client_user", None)
    if not user:
        return JSONResponse(status_code=401, content={"detail": "Please sign in first.", "code": "AUTH_REQUIRED"})
    return JSONResponse(status_code=200, content=get_user_daily_usage(user["id"], is_owner=bool(user.get("is_owner"))))


@app.get("/api/admin/controls")
async def admin_get_controls_route(request: Request) -> JSONResponse:
    try:
        require_full_account_session(request.cookies.get(CLIENT_SESSION_COOKIE))
        return JSONResponse(
            status_code=200,
            content={
                "limits": get_owner_control_limits(),
                "auth_status": get_client_auth_status(include_technical=True),
                "ai": get_public_ai_status(),
                "outreach": get_public_outreach_status(_parse_outreach_header(request)),
                "error_logs": list_system_error_logs(50),
            },
        )
    except AuthFlowError as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


@app.put("/api/admin/controls")
async def admin_update_controls_route(request: Request) -> JSONResponse:
    try:
        require_full_account_session(request.cookies.get(CLIENT_SESSION_COOKIE))
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
        limits = save_owner_control_limits(body.get("limits") if isinstance(body.get("limits"), dict) else body)
        return JSONResponse(status_code=200, content={"limits": limits})
    except AuthFlowError as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


@app.post("/api/auth/signup/request-otp")
async def client_signup_request_otp_route(req: ClientSignupOtpRequest) -> JSONResponse:
    try:
        res = await request_signup_otps(
            name=req.name,
            company_name=req.company_name,
            mobile=req.mobile,
            email=req.email,
            password=req.password,
        )
        return JSONResponse(status_code=200, content=res)
    except AuthFlowError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code, **exc.detail},
        )


@app.post("/api/auth/signup/verify-otp")
async def client_signup_verify_otp_route(req: ClientVerifyOtpRequest, request: Request) -> JSONResponse:
    try:
        res = verify_signup_otps(
            challenge_id=req.challenge_id,
            email_otp=req.email_otp,
            mobile_otp=req.mobile_otp,
        )
    except AuthFlowError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code, **exc.detail},
        )
    is_https = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower().startswith("https")
    resp = JSONResponse(status_code=200, content={"authenticated": True, "user": res["user"]})
    resp.set_cookie(
        key=CLIENT_SESSION_COOKIE,
        value=res["session_token"],
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/api",
    )
    return resp


@app.post("/api/auth/login")
async def client_login_route(req: ClientLoginRequest, request: Request) -> JSONResponse:
    try:
        res = authenticate_client_login(email=req.email, password=req.password)
    except AuthFlowError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code, **exc.detail},
        )
    is_https = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower().startswith("https")
    resp = JSONResponse(status_code=200, content={"authenticated": True, "user": res["user"]})
    resp.set_cookie(
        key=CLIENT_SESSION_COOKIE,
        value=res["session_token"],
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/api",
    )
    return resp


@app.post("/api/auth/logout")
async def client_logout_route() -> JSONResponse:
    resp = JSONResponse(status_code=200, content={"ok": True, "authenticated": False})
    resp.delete_cookie(key=CLIENT_SESSION_COOKIE, path="/api")
    return resp


class ClientAccessUpdateRequest(BaseModel):
    role: str | None = None
    access_level: str | None = None
    is_active: bool | None = None


@app.get("/api/auth/clients")
async def client_auth_list_clients_route(request: Request) -> JSONResponse:
    try:
        acting = require_full_account_session(request.cookies.get(CLIENT_SESSION_COOKIE))
        clients = list_client_accounts(acting)
        return JSONResponse(status_code=200, content={"clients": clients, "count": len(clients)})
    except AuthFlowError as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


@app.patch("/api/auth/clients/{client_id}")
async def client_auth_update_client_route(
    client_id: str,
    req: ClientAccessUpdateRequest,
    request: Request,
) -> JSONResponse:
    try:
        acting = require_full_account_session(request.cookies.get(CLIENT_SESSION_COOKIE))
        updated = update_client_account_access(
            acting,
            target_user_id=client_id,
            role=req.role,
            access_level=req.access_level,
            is_active=req.is_active,
        )
        return JSONResponse(status_code=200, content={"client": updated})
    except AuthFlowError as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


class MetaOAuthConfigRequest(BaseModel):
    meta_app_id: str | None = None
    meta_app_secret: str | None = None
    meta_login_config_id: str | None = None


async def _extract_signed_request(request: Request) -> str:
    content_type = (request.headers.get("content-type") or "").lower()
    if "application/json" in content_type:
        body = await request.json()
        if isinstance(body, dict) and body.get("signed_request"):
            return str(body["signed_request"])
    try:
        form = await request.form()
        val = form.get("signed_request")
        if val:
            return str(val)
    except Exception:
        pass
    raw = (await request.body()).decode("utf-8", errors="ignore").strip()
    if raw.startswith("{"):
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict) and obj.get("signed_request"):
                return str(obj["signed_request"])
        except Exception:
            pass
    return ""


def _append_query_param(path: str, params: dict[str, str]) -> str:
    sep = "&" if "?" in path else "?"
    return f"{path}{sep}{urlencode(params)}"


@app.get("/api/auth/instagram/status")
async def instagram_oauth_status_route(request: Request) -> dict[str, Any]:
    return get_instagram_oauth_status(request)


@app.put("/api/auth/instagram/config")
async def instagram_oauth_config_route(req: MetaOAuthConfigRequest, request: Request) -> dict[str, Any]:
    save_local_meta_config(
        app_id=req.meta_app_id,
        app_secret=req.meta_app_secret,
        config_id=req.meta_login_config_id,
    )
    return get_instagram_oauth_status(request)


@app.get("/api/auth/instagram/start")
async def instagram_oauth_start_route(
    request: Request,
    return_to: str = Query(default="/"),
    mode: Literal["unified", "instagram_login"] = Query(default="unified"),
    format: Literal["redirect", "json"] = Query(default="redirect"),
):
    safe_return = sanitize_return_to(return_to)
    state_token, cookie_binding = create_oauth_state(return_to=safe_return, mode=mode)
    try:
        authorize_url, redirect_uri = build_authorize_url(request, state_token=state_token, mode=mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    is_https = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower().startswith("https")
    resp: Response = (
        JSONResponse({"authorize_url": authorize_url, "redirect_uri": redirect_uri, "mode": mode})
        if format == "json"
        else RedirectResponse(url=authorize_url, status_code=302)
    )
    resp.set_cookie(
        key=OAUTH_STATE_COOKIE,
        value=cookie_binding,
        max_age=STATE_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/api/auth/instagram",
    )
    return resp


@app.get("/api/auth/instagram/callback")
async def instagram_oauth_callback_route(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
    error_reason: str | None = Query(default=None),
):
    cookie_binding = request.cookies.get(OAUTH_STATE_COOKIE)
    return_to = "/"

    if error:
        if state:
            try:
                verified = verify_and_consume_oauth_state(state, cookie_binding)
                return_to = verified["return_to"]
            except Exception:
                pass
        msg = (error_description or error_reason or error or "Instagram authorization cancelled")[:180]
        resp = RedirectResponse(url=_append_query_param(return_to, {"ig_oauth": "error", "ig_error": msg}), status_code=302)
        resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/api/auth/instagram")
        return resp

    try:
        verified = verify_and_consume_oauth_state(state or "", cookie_binding)
        return_to = verified["return_to"]
    except ValueError as exc:
        resp = RedirectResponse(url=_append_query_param("/", {"ig_oauth": "error", "ig_error": str(exc)[:180]}), status_code=302)
        resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/api/auth/instagram")
        return resp

    if not code:
        resp = RedirectResponse(url=_append_query_param(return_to, {"ig_oauth": "error", "ig_error": "Missing authorization code"}), status_code=302)
        resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/api/auth/instagram")
        return resp

    try:
        await exchange_code_and_connect(request, code=code, mode=verified["mode"])
        resp = RedirectResponse(url=_append_query_param(return_to, {"ig_oauth": "connected"}), status_code=302)
    except Exception as exc:
        resp = RedirectResponse(url=_append_query_param(return_to, {"ig_oauth": "error", "ig_error": str(exc)[:180]}), status_code=302)

    resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/api/auth/instagram")
    return resp


@app.post("/api/auth/instagram/disconnect")
async def instagram_oauth_disconnect_route() -> dict[str, Any]:
    return disconnect_instagram_oauth()


@app.get("/api/auth/instagram/deauthorize")
async def instagram_deauthorize_get_route() -> dict[str, Any]:
    return {"ok": True, "endpoint": "meta_deauthorize_callback", "status": "ready"}


@app.post("/api/auth/instagram/deauthorize")
async def instagram_deauthorize_post_route(request: Request) -> dict[str, Any]:
    sr = await _extract_signed_request(request)
    try:
        return handle_deauthorize_signed_request(sr)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/auth/instagram/data-deletion")
async def instagram_data_deletion_get_route(request: Request, id: str | None = Query(default=None)):
    if id:
        rec = get_deletion_request_status(id)
        status_label = rec["status"] if rec else "completed"
        accept = (request.headers.get("accept") or "").lower()
        if "application/json" in accept:
            return {"confirmation_code": id, "status": status_label, "record": rec}
        safe_id = id.replace("<", "").replace(">", "")[:48]
        return HTMLResponse(
            f"<!doctype html><html><head><title>Instagram Data Deletion Status</title></head>"
            f"<body style='font-family:system-ui;max-width:600px;margin:40px auto;padding:20px'>"
            f"<h2>Reach Intelligence — Data Deletion Confirmation</h2>"
            f"<p>Confirmation Code: <code>{safe_id}</code></p>"
            f"<p>Status: <strong>{status_label}</strong></p>"
            f"<p>All Instagram OAuth tokens and connected account metadata associated with this request have been removed.</p>"
            f"</body></html>"
        )
    return {"ok": True, "endpoint": "meta_data_deletion_callback", "status": "ready"}


@app.post("/api/auth/instagram/data-deletion")
async def instagram_data_deletion_post_route(request: Request) -> dict[str, str]:
    sr = await _extract_signed_request(request)
    try:
        return handle_data_deletion_signed_request(sr, request=request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# -------------------- SEO AI Workspace Routes (Per-User Isolated) --------------------


@app.get("/api/seo-ai/state")
async def get_seo_ai_state_route(site_id: str | None = Query(default=None)) -> dict[str, Any]:
    return get_seo_ai_state(site_id)


@app.post("/api/social-ai/pipeline/run")
async def run_social_pipeline_route(payload: dict[str, Any]) -> dict[str, Any]:
    return await run_social_pipeline(
        platform=str(payload.get("platform") or "linkedin"),
        format_type=str(payload.get("format_type") or "carousel"),
        topic_override=str(payload.get("topic_override") or ""),
    )


@app.put("/api/seo-ai/settings")
async def update_seo_settings_route(payload: dict[str, Any]) -> dict[str, Any]:
    return upsert_seo_site_settings(payload)


@app.post("/api/seo-ai/verify-code")
async def verify_seo_code_route(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return await verify_site_code(payload.get("site_id"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/seo-ai/google/sync")
async def sync_google_seo_route(payload: dict[str, Any]) -> dict[str, Any]:
    return await sync_google_seo_data(payload.get("site_id"), str(payload.get("window") or "28d"))


@app.post("/api/seo-ai/audit")
async def run_seo_audit_route(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return await run_realtime_seo_audit(payload.get("site_id"), payload.get("url"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/seo-ai/pages/fix")
async def act_seo_page_fix_route(payload: dict[str, Any]) -> dict[str, Any]:
    return act_on_page_fix(
        payload.get("site_id"),
        str(payload.get("page_id") or ""),
        str(payload.get("fix_id") or ""),
        str(payload.get("action") or "done"),
    )


@app.post("/api/seo-ai/blogs/generate")
async def generate_seo_blog_route(payload: dict[str, Any]) -> dict[str, Any]:
    return await generate_seo_blog_draft(
        site_id=payload.get("site_id"),
        topic=str(payload.get("topic") or ""),
        target_keyword=str(payload.get("target_keyword") or ""),
        product=str(payload.get("product") or ""),
        revision_notes=str(payload.get("revision_notes") or ""),
        existing_blog_id=str(payload.get("existing_blog_id") or ""),
    )


@app.post("/api/seo-ai/blogs/action")
async def act_seo_blog_route(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return act_on_seo_blog(
            site_id=payload.get("site_id"),
            blog_id=str(payload.get("blog_id") or ""),
            action=str(payload.get("action") or "approve"),
            edited_title=payload.get("edited_title"),
            edited_markdown=payload.get("edited_markdown"),
            edited_meta_title=payload.get("edited_meta_title"),
            edited_meta_description=payload.get("edited_meta_description"),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/seo-ai/keywords")
async def add_seo_keyword_route(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return add_seo_keyword(payload.get("site_id"), str(payload.get("keyword") or ""), str(payload.get("product") or ""))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/seo-ai/rivals/scan")
async def scan_seo_rivals_route(payload: dict[str, Any]) -> dict[str, Any]:
    add_doms = payload.get("add_domains") if isinstance(payload.get("add_domains"), list) else []
    return await scan_seo_rivals(payload.get("site_id"), [str(x) for x in add_doms])


@app.post("/api/seo-ai/chat")
async def chat_seo_agent_route(payload: dict[str, Any]) -> dict[str, Any]:
    msg = str(payload.get("message") or "").strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message is required.")
    return await ask_seo_agent(payload.get("site_id"), msg)


# Serve built Vite SPA when present
if FRONTEND_DIST_DIR.is_dir():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_DIST_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
