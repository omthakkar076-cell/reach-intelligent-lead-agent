"""Multi-step research orchestration engine with real-time SSE progress."""

from __future__ import annotations

import asyncio
import json
import re
import uuid
from collections import defaultdict
from typing import Any

from .ai_provider import synthesize_research
from .db import get_active_user_id, get_conn, json_dumps, utc_now
from .reach_runner import build_channel_command, run_agent_reach

# Live subscriber queues per task_id for SSE updates
_TASK_QUEUES: dict[str, list[asyncio.Queue[dict[str, Any]]]] = defaultdict(list)

# Channels that have a declared or practical public-web search fallback when native OpenCLI is blocked/needs login
_PUBLIC_WEB_SITE_FILTERS = {
    "instagram": "site:instagram.com",
    "linkedin": "site:linkedin.com",
    "reddit": "site:reddit.com",
}


def subscribe_task(task_id: str) -> asyncio.Queue[dict[str, Any]]:
    q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    _TASK_QUEUES[task_id].append(q)
    return q


def unsubscribe_task(task_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
    if task_id in _TASK_QUEUES and q in _TASK_QUEUES[task_id]:
        _TASK_QUEUES[task_id].remove(q)
        if not _TASK_QUEUES[task_id]:
            _TASK_QUEUES.pop(task_id, None)


def _emit(task_id: str, event: dict[str, Any]) -> None:
    for q in list(_TASK_QUEUES.get(task_id, [])):
        q.put_nowait(event)


def _update_task(
    task_id: str,
    *,
    status: str | None = None,
    current_step: str | None = None,
    progress: int | None = None,
    error_message: str | None = None,
    completed: bool = False,
) -> None:
    fields: list[str] = ["updated_at = ?"]
    vals: list[Any] = [utc_now()]
    if status is not None:
        fields.append("status = ?")
        vals.append(status)
    if current_step is not None:
        fields.append("current_step = ?")
        vals.append(current_step)
    if progress is not None:
        fields.append("progress = ?")
        vals.append(progress)
    if error_message is not None:
        fields.append("error_message = ?")
        vals.append(error_message)
    if completed:
        fields.append("completed_at = ?")
        vals.append(utc_now())
    vals.append(task_id)

    with get_conn() as conn:
        conn.execute(f"UPDATE research_tasks SET {', '.join(fields)} WHERE id = ?", vals)

    _emit(
        task_id,
        {
            "type": "task_update",
            "task_id": task_id,
            "status": status,
            "current_step": current_step,
            "progress": progress,
            "error_message": error_message,
        },
    )


def _upsert_step(
    task_id: str,
    step_key: str,
    title: str,
    status: str,
    detail: str = "",
) -> None:
    now = utc_now()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, started_at FROM research_steps WHERE task_id = ? AND step_key = ?",
            (task_id, step_key),
        ).fetchone()
        if row:
            finished_at = now if status in ("done", "failed", "skipped") else None
            conn.execute(
                """
                UPDATE research_steps
                SET title = ?, status = ?, detail = ?, finished_at = COALESCE(?, finished_at)
                WHERE id = ?
                """,
                (title, status, detail, finished_at, row["id"]),
            )
        else:
            conn.execute(
                """
                INSERT INTO research_steps (task_id, step_key, title, status, detail, started_at, finished_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    task_id,
                    step_key,
                    title,
                    status,
                    detail,
                    now,
                    now if status in ("done", "failed", "skipped") else None,
                ),
            )
    _emit(
        task_id,
        {
            "type": "step_update",
            "task_id": task_id,
            "step_key": step_key,
            "title": title,
            "status": status,
            "detail": detail,
        },
    )


def _record_channel_run(
    task_id: str,
    *,
    channel: str,
    action: str,
    status: str,
    backend: str | None = None,
    elapsed_ms: int | None = None,
    item_count: int = 0,
    error_code: str | None = None,
    error_message: str | None = None,
    limitation_note: str | None = None,
) -> dict[str, Any]:
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO channel_runs
            (task_id, channel, action, status, backend, elapsed_ms, item_count, error_code, error_message, limitation_note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task_id,
                channel,
                action,
                status,
                backend,
                elapsed_ms,
                item_count,
                error_code,
                error_message,
                limitation_note,
                now,
            ),
        )
    return {
        "channel": channel,
        "action": action,
        "status": status,
        "backend": backend,
        "elapsed_ms": elapsed_ms,
        "item_count": item_count,
        "error_code": error_code,
        "error_message": error_message,
        "limitation_note": limitation_note,
    }


def _save_items(
    task_id: str,
    *,
    channel: str,
    action: str,
    backend: str | None,
    items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    now = utc_now()
    saved: list[dict[str, Any]] = []
    with get_conn() as conn:
        for it in items:
            title = it.get("title")
            url = it.get("url")
            author = it.get("author")
            published_at = it.get("published_at")
            text = it.get("text")
            raw_json = json_dumps(it.get("raw")) if it.get("raw") is not None else None
            cur = conn.execute(
                """
                INSERT INTO research_items
                (task_id, channel, action, backend, title, url, author, published_at, text, raw_json, source_kind, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'retrieved', ?)
                """,
                (task_id, channel, action, backend, title, url, author, published_at, text, raw_json, now),
            )
            saved.append(
                {
                    "id": cur.lastrowid,
                    "channel": channel,
                    "action": action,
                    "backend": backend,
                    "title": title,
                    "url": url,
                    "author": author,
                    "published_at": published_at,
                    "text": text,
                    "raw": it.get("raw"),
                    "source_kind": "retrieved",
                }
            )
    return saved


def _clean_search_terms(query: str, channel: str) -> str:
    """Derive a focused query suitable for search-oriented channels like GitHub or YouTube."""
    cleaned = re.sub(r"https?://\S+", "", query).strip()
    if channel == "github":
        stop = {
            "analyse", "analyze", "research", "find", "identify", "their", "about",
            "top", "best", "and", "the", "for", "with", "from", "into", "what", "are",
            "companies", "services", "positioning", "target", "audience", "content",
            "strategies", "competitive", "advantages", "market", "india", "problems",
        }
        words = [w for w in re.findall(r"[A-Za-z0-9_+-]+", cleaned) if w.lower() not in stop]
        return " ".join(words[:5]) or cleaned[:100]
    if channel == "youtube":
        return cleaned[:120]
    return cleaned[:240]


async def _fetch_doctor_map() -> dict[str, dict[str, Any]]:
    res = await run_agent_reach(["doctor"], timeout=20.0)
    if not res.ok or not res.data:
        return {}
    channels = (res.data.get("result") or {}).get("channels") or []
    return {c["channel"]: c for c in channels if isinstance(c, dict) and "channel" in c}


async def execute_research_task(
    task_id: str,
    *,
    query: str,
    mode: str,
    depth: str,
    channels: list[str],
    max_results: int,
    allow_public_fallback: bool = True,
    target_url: str | None = None,
) -> None:
    """Execute a research task in the background and emit SSE progress events."""
    all_items: list[dict[str, Any]] = []
    channel_runs: list[dict[str, Any]] = []
    limitations: list[str] = []

    try:
        _update_task(task_id, status="running", current_step="Checking channel availability", progress=8)
        _upsert_step(task_id, "preflight", "Inspect live channel readiness", "in_progress", "Running agent-reach doctor")

        doctor_map = await _fetch_doctor_map()
        _upsert_step(
            task_id,
            "preflight",
            "Inspect live channel readiness",
            "done",
            f"Detected status for {len(doctor_map)} channels.",
        )

        # Normalize limit by depth
        limit = max_results
        if depth == "quick":
            limit = min(max_results, 3)
        elif depth == "deep":
            limit = max(max_results, 6)

        # Direct URL read if provided
        if target_url and target_url.strip():
            _upsert_step(task_id, "direct_read", "Read target URL", "in_progress", target_url.strip())
            _update_task(task_id, current_step=f"Reading {target_url.strip()}", progress=18)
            res = await run_agent_reach(["read", target_url.strip()], timeout=60.0)
            if res.ok and res.data:
                raw_items = res.data.get("items") or []
                backend = res.data.get("backend")
                ch = res.data.get("channel") or "web"
                saved = _save_items(task_id, channel=ch, action="read", backend=backend, items=raw_items)
                all_items.extend(saved)
                channel_runs.append(
                    _record_channel_run(
                        task_id,
                        channel=ch,
                        action="read",
                        status="success",
                        backend=backend,
                        elapsed_ms=(res.data.get("meta") or {}).get("elapsed_ms"),
                        item_count=len(saved),
                    )
                )
                _upsert_step(task_id, "direct_read", "Read target URL", "done", f"Extracted {len(saved)} item(s).")
            else:
                msg = res.error_message or "Failed to read target URL."
                limitations.append(f"Target URL read failed ({res.error_code or 'ERROR'}): {msg}")
                channel_runs.append(
                    _record_channel_run(
                        task_id,
                        channel="web",
                        action="read",
                        status="failed",
                        error_code=res.error_code,
                        error_message=msg,
                    )
                )
                _upsert_step(task_id, "direct_read", "Read target URL", "failed", msg)

        total_ch = max(1, len(channels))
        for idx, ch in enumerate(channels):
            pct = 20 + int((idx / total_ch) * 52)
            step_key = f"channel_{ch}"
            ch_info = doctor_map.get(ch, {})
            ch_status = ch_info.get("status", "unknown")

            _update_task(task_id, current_step=f"Researching {ch}", progress=pct)
            _upsert_step(task_id, step_key, f"Query {ch}", "in_progress", f"Channel status: {ch_status}")

            # Handle channels requiring login or broken natively
            if ch_status in ("needs_login", "broken", "not_added", "needs_setup"):
                reason = "; ".join(ch_info.get("problems") or []) or f"Channel status is {ch_status}"
                if allow_public_fallback and ch == "reddit":
                    cmd = build_channel_command("reddit", "search", query=query, limit=limit, backend="public-web", timeout=45)
                    res = await run_agent_reach(cmd, timeout=55.0)
                    if res.ok and res.data:
                        raw_items = res.data.get("items") or []
                        saved = _save_items(task_id, channel="reddit", action="search", backend="public-web", items=raw_items)
                        all_items.extend(saved)
                        lim = f"Reddit native OpenCLI is currently blocked ({reason}); used public-web search results (completeness not verified)."
                        limitations.append(lim)
                        channel_runs.append(
                            _record_channel_run(
                                task_id,
                                channel="reddit",
                                action="search",
                                status="partial",
                                backend="public-web",
                                elapsed_ms=(res.data.get("meta") or {}).get("elapsed_ms"),
                                item_count=len(saved),
                                limitation_note=lim,
                            )
                        )
                        _upsert_step(task_id, step_key, f"Query {ch} (public-web fallback)", "done", f"Retrieved {len(saved)} public search item(s).")
                        continue

                if allow_public_fallback and ch in _PUBLIC_WEB_SITE_FILTERS:
                    site_q = f"{_PUBLIC_WEB_SITE_FILTERS[ch]} {query}"
                    cmd = build_channel_command("web", "search", query=site_q, limit=limit, timeout=45)
                    res = await run_agent_reach(cmd, timeout=55.0)
                    if res.ok and res.data:
                        raw_items = res.data.get("items") or []
                        saved = _save_items(task_id, channel=ch, action="public-web-search", backend="exa (public-web fallback)", items=raw_items)
                        all_items.extend(saved)
                        lim = f"{ch} native channel status is '{ch_status}' ({reason}). Used public web search fallback; full in-app posts/comments require authentication."
                        limitations.append(lim)
                        channel_runs.append(
                            _record_channel_run(
                                task_id,
                                channel=ch,
                                action="public-web-search",
                                status="partial",
                                backend="exa",
                                elapsed_ms=(res.data.get("meta") or {}).get("elapsed_ms"),
                                item_count=len(saved),
                                limitation_note=lim,
                            )
                        )
                        _upsert_step(task_id, step_key, f"Query {ch} (public-web fallback)", "done", f"Retrieved {len(saved)} indexed public result(s).")
                        continue

                limitations.append(f"{ch} skipped/unavailable ({ch_status}): {reason}")
                channel_runs.append(
                    _record_channel_run(
                        task_id,
                        channel=ch,
                        action="search",
                        status="failed",
                        error_code=ch_status.upper(),
                        error_message=reason,
                    )
                )
                _upsert_step(task_id, step_key, f"Query {ch}", "failed", reason)
                continue

            # Native ready / unverified execution
            try:
                if ch == "v2ex":
                    cmd = build_channel_command("v2ex", "hot", limit=limit, timeout=35)
                    action_name = "hot"
                elif ch == "linkedin":
                    cmd = build_channel_command("linkedin", "jobs", query=_clean_search_terms(query, ch), limit=limit, timeout=60)
                    action_name = "jobs"
                else:
                    q_term = _clean_search_terms(query, ch) if ch in ("github", "youtube") else query
                    cmd = build_channel_command(ch, "search", query=q_term, limit=limit, timeout=50)
                    action_name = "search"
            except ValueError as exc:
                limitations.append(f"{ch}: {exc}")
                channel_runs.append(
                    _record_channel_run(task_id, channel=ch, action="search", status="failed", error_code="BAD_INPUT", error_message=str(exc))
                )
                _upsert_step(task_id, step_key, f"Query {ch}", "failed", str(exc))
                continue

            res = await run_agent_reach(cmd, timeout=65.0)
            if res.ok and res.data:
                raw_items = res.data.get("items") or []
                backend = res.data.get("backend")
                saved = _save_items(task_id, channel=ch, action=action_name, backend=backend, items=raw_items)
                all_items.extend(saved)
                channel_runs.append(
                    _record_channel_run(
                        task_id,
                        channel=ch,
                        action=action_name,
                        status="success",
                        backend=backend,
                        elapsed_ms=(res.data.get("meta") or {}).get("elapsed_ms"),
                        item_count=len(saved),
                    )
                )
                _upsert_step(task_id, step_key, f"Query {ch}", "done", f"Retrieved {len(saved)} item(s) via {backend or ch}.")

                # Deep/Standard enrichment on top Web or YouTube items
                if depth in ("standard", "deep") and saved:
                    if ch == "web":
                        top_urls = [it["url"] for it in saved[: (4 if depth == "deep" else 2)] if it.get("url")]
                        for u_idx, u in enumerate(top_urls):
                            read_cmd = build_channel_command("web", "read", target=u, timeout=45)
                            r_res = await run_agent_reach(read_cmd, timeout=55.0)
                            if r_res.ok and r_res.data and (r_res.data.get("items") or []):
                                r_saved = _save_items(
                                    task_id,
                                    channel="web",
                                    action="read",
                                    backend=r_res.data.get("backend"),
                                    items=r_res.data["items"],
                                )
                                all_items.extend(r_saved)
                                channel_runs.append(
                                    _record_channel_run(
                                        task_id,
                                        channel="web",
                                        action=f"read #{u_idx+1}",
                                        status="success",
                                        backend=r_res.data.get("backend"),
                                        elapsed_ms=(r_res.data.get("meta") or {}).get("elapsed_ms"),
                                        item_count=len(r_saved),
                                    )
                                )
                    elif ch == "youtube" and depth == "deep":
                        top_vid = next((it.get("url") for it in saved if it.get("url")), None)
                        if top_vid:
                            sub_cmd = build_channel_command("youtube", "subtitle", target=top_vid, lang="en,en-orig", timeout=60)
                            s_res = await run_agent_reach(sub_cmd, timeout=70.0)
                            if s_res.ok and s_res.data and (s_res.data.get("items") or []):
                                s_saved = _save_items(
                                    task_id,
                                    channel="youtube",
                                    action="subtitle",
                                    backend=s_res.data.get("backend"),
                                    items=s_res.data["items"],
                                )
                                all_items.extend(s_saved)
                                channel_runs.append(
                                    _record_channel_run(
                                        task_id,
                                        channel="youtube",
                                        action="subtitle",
                                        status="success",
                                        backend=s_res.data.get("backend"),
                                        elapsed_ms=(s_res.data.get("meta") or {}).get("elapsed_ms"),
                                        item_count=len(s_saved),
                                    )
                                )
                    elif ch == "github" and depth == "deep":
                        top_repo = next((it.get("url") for it in saved if it.get("url")), None)
                        if top_repo:
                            g_cmd = build_channel_command("github", "read", target=top_repo, timeout=45)
                            g_res = await run_agent_reach(g_cmd, timeout=55.0)
                            if g_res.ok and g_res.data and (g_res.data.get("items") or []):
                                g_saved = _save_items(
                                    task_id,
                                    channel="github",
                                    action="read",
                                    backend=g_res.data.get("backend"),
                                    items=g_res.data["items"],
                                )
                                all_items.extend(g_saved)
                                channel_runs.append(
                                    _record_channel_run(
                                        task_id,
                                        channel="github",
                                        action="read",
                                        status="success",
                                        backend=g_res.data.get("backend"),
                                        elapsed_ms=(g_res.data.get("meta") or {}).get("elapsed_ms"),
                                        item_count=len(g_saved),
                                    )
                                )
            else:
                err_msg = res.error_message or f"{ch} query failed"
                limitations.append(f"{ch} ({action_name}) failed [{res.error_code or 'ERROR'}]: {err_msg}")
                channel_runs.append(
                    _record_channel_run(
                        task_id,
                        channel=ch,
                        action=action_name,
                        status="failed",
                        error_code=res.error_code,
                        error_message=err_msg,
                    )
                )
                _upsert_step(task_id, step_key, f"Query {ch}", "failed", err_msg)

        # Synthesis step
        _update_task(task_id, current_step="Synthesizing findings & generating report", progress=85)
        _upsert_step(task_id, "synthesis", "Organize evidence & generate report", "in_progress", f"Analyzing {len(all_items)} retrieved items")

        synth = await synthesize_research(
            query=query,
            mode=mode,
            items=all_items,
            channel_runs=channel_runs,
            limitations=limitations,
        )

        report_id = f"rep_{uuid.uuid4().hex[:12]}"
        title = query if len(query) <= 84 else query[:81].rstrip() + "..."
        uid = get_active_user_id()
        with get_conn() as conn:
            t_owner = conn.execute("SELECT user_id FROM research_tasks WHERE id = ?", (task_id,)).fetchone()
            if t_owner and t_owner["user_id"]:
                uid = str(t_owner["user_id"])
            conn.execute(
                """
                INSERT INTO reports
                (id, user_id, task_id, title, query, mode, summary, key_findings_json, insights_json, limitations_json, ai_synthesis, ai_provider, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    uid,
                    task_id,
                    title,
                    query,
                    mode,
                    synth["summary"],
                    json_dumps(synth["key_findings"]),
                    json_dumps(synth["insights"]),
                    json_dumps(limitations),
                    synth["ai_synthesis"],
                    synth["ai_provider"],
                    utc_now(),
                ),
            )

        _upsert_step(task_id, "synthesis", "Organize evidence & generate report", "done", f"Report saved ({synth['ai_provider']}).")

        final_status = "completed" if all_items or not any(r["status"] == "failed" for r in channel_runs) else "failed"
        _update_task(
            task_id,
            status=final_status,
            current_step="Completed" if final_status == "completed" else "Completed with errors",
            progress=100,
            error_message=None if all_items else "No items could be retrieved from the selected channels.",
            completed=True,
        )
        _emit(task_id, {"type": "done", "task_id": task_id, "report_id": report_id, "status": final_status})
    except Exception as exc:
        _upsert_step(task_id, "error", "Unexpected error", "failed", str(exc))
        _update_task(task_id, status="failed", current_step="Failed", progress=100, error_message=str(exc), completed=True)
        _emit(task_id, {"type": "error", "task_id": task_id, "message": str(exc)})
