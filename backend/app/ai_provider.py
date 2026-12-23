"""AI synthesis and Research Assistant provider layer (Gemini / OpenAI-compatible + grounded local fallback)."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import time
from typing import Any

import httpx

from .db import get_setting, log_ai_usage


def get_ai_config() -> dict[str, str]:
    """Load AI configuration from SQLite settings with env var fallback. Never exposes full key to UI."""
    provider = get_setting("ai_provider", "") or os.environ.get("REACH_AI_PROVIDER", "gemini")
    gemini_key = get_setting("gemini_api_key", "") or os.environ.get("GEMINI_API_KEY", "") or os.environ.get("GOOGLE_API_KEY", "")
    gemini_model = get_setting("gemini_model", "") or os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    anthropic_key = get_setting("anthropic_api_key", "") or os.environ.get("ANTHROPIC_API_KEY", "")
    anthropic_model = get_setting("anthropic_model", "") or os.environ.get("ANTHROPIC_MODEL", "claude-3-5-haiku-latest")
    openai_key = get_setting("openai_api_key", "") or os.environ.get("OPENAI_API_KEY", "")
    openai_base_url = get_setting("openai_base_url", "") or os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")
    openai_model = get_setting("openai_model", "") or os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    return {
        "provider": provider or "gemini",
        "gemini_api_key": gemini_key.strip(),
        "gemini_model": gemini_model.strip() or "gemini-2.5-flash",
        "anthropic_api_key": anthropic_key.strip(),
        "anthropic_model": anthropic_model.strip() or "claude-3-5-haiku-latest",
        "openai_api_key": openai_key.strip(),
        "openai_base_url": openai_base_url.strip().rstrip("/") or "https://api.openai.com/v1",
        "openai_model": openai_model.strip() or "gpt-4o-mini",
    }


def mask_secret(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 6:
        return "•" * len(value)
    return f"{value[:3]}{'•' * 8}{value[-4:]}"


def get_public_ai_status() -> dict[str, Any]:
    cfg = get_ai_config()
    active = cfg["provider"]
    configured = bool(
        (active == "gemini" and cfg["gemini_api_key"])
        or (active == "anthropic" and cfg["anthropic_api_key"])
        or (active == "openai_compatible" and cfg["openai_api_key"])
    )
    return {
        "provider": active,
        "configured": configured,
        "gemini_configured": bool(cfg["gemini_api_key"]),
        "gemini_key_masked": mask_secret(cfg["gemini_api_key"]),
        "gemini_model": cfg["gemini_model"],
        "anthropic_configured": bool(cfg["anthropic_api_key"]),
        "anthropic_key_masked": mask_secret(cfg["anthropic_api_key"]),
        "anthropic_model": cfg["anthropic_model"],
        "openai_configured": bool(cfg["openai_api_key"]),
        "openai_key_masked": mask_secret(cfg["openai_api_key"]),
        "openai_base_url": cfg["openai_base_url"],
        "openai_model": cfg["openai_model"],
    }


async def _call_gemini(prompt: str, *, system_instruction: str, api_key: str, model: str) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload: dict[str, Any] = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2048},
    }
    async with httpx.AsyncClient(timeout=45.0) as client:
        resp = await client.post(url, params={"key": api_key}, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini HTTP {resp.status_code}: {resp.text[:300]}")
        body = resp.json()
        candidates = body.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini returned no candidates.")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        return "\n".join(p.get("text", "") for p in parts if p.get("text")).strip()


async def generate_multimodal_text(
    prompt: str,
    *,
    system_instruction: str,
    media_bytes: bytes,
    mime_type: str,
) -> tuple[str | None, str, str | None]:
    """Send image or video bytes to Gemini 2.5 Flash multimodal API when Gemini is configured."""
    cfg = get_ai_config()
    api_key = cfg["gemini_api_key"]
    if not api_key or not media_bytes or len(media_bytes) > 15 * 1024 * 1024:
        return None, "", None
    model = cfg["gemini_model"] if "gemini" in cfg["gemini_model"].lower() else "gemini-2.5-flash"
    b64 = base64.b64encode(media_bytes).decode("ascii")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload: dict[str, Any] = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inline_data": {"mime_type": mime_type or "video/mp4", "data": b64}},
                    {"text": prompt},
                ],
            }
        ],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2048},
    }
    try:
        async with httpx.AsyncClient(timeout=55.0) as client:
            resp = await client.post(url, params={"key": api_key}, json=payload)
            if resp.status_code >= 400:
                return None, f"Gemini Multimodal ({model})", f"Gemini HTTP {resp.status_code}: {resp.text[:200]}"
            body = resp.json()
            candidates = body.get("candidates") or []
            if not candidates:
                return None, f"Gemini Multimodal ({model})", "Empty candidates"
            parts = (candidates[0].get("content") or {}).get("parts") or []
            txt = "\n".join(p.get("text", "") for p in parts if p.get("text")).strip()
            return txt or None, f"Gemini Multimodal ({model})", None
    except Exception as exc:
        return None, f"Gemini Multimodal ({model})", str(exc)


async def _call_openai_compatible(
    messages: list[dict[str, str]],
    *,
    api_key: str,
    base_url: str,
    model: str,
) -> str:
    url = f"{base_url}/chat/completions"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {"model": model, "messages": messages, "temperature": 0.2, "max_tokens": 2048}
    async with httpx.AsyncClient(timeout=45.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Provider HTTP {resp.status_code}: {resp.text[:300]}")
        body = resp.json()
        choices = body.get("choices") or []
        if not choices:
            raise RuntimeError("Provider returned no choices.")
        return ((choices[0].get("message") or {}).get("content") or "").strip()


async def _call_anthropic(prompt: str, *, system_instruction: str, api_key: str, model: str) -> str:
    url = "https://api.anthropic.com/v1/messages"
    headers = {"x-api-key": api_key, "anthropic-version": "2023-06-01", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "max_tokens": 2048,
        "system": system_instruction,
        "messages": [{"role": "user", "content": prompt}],
    }
    async with httpx.AsyncClient(timeout=45.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Claude HTTP {resp.status_code}: {resp.text[:300]}")
        body = resp.json()
        blocks = body.get("content") or []
        return "\n".join(b.get("text", "") for b in blocks if b.get("text")).strip()


async def generate_text(
    prompt: str,
    *,
    system_instruction: str,
    operation: str = "generate_text",
    max_retries: int = 2,
) -> tuple[str | None, str, str | None]:
    """Call configured AI provider with exponential backoff retry & usage/cost tracking.

    Returns (text, provider_label, error_if_any).
    """
    cfg = get_ai_config()
    provider = cfg["provider"]

    async def _run_with_retry(provider_name: str, model_name: str, fn: Any) -> tuple[str | None, str, str | None]:
        label = f"{provider_name} ({model_name})"
        t0 = time.monotonic()
        last_err = ""
        for attempt in range(max_retries + 1):
            try:
                out = await fn()
                latency = int((time.monotonic() - t0) * 1000)
                log_ai_usage(
                    operation=operation,
                    provider=provider_name,
                    model=model_name,
                    prompt_chars=len(prompt) + len(system_instruction),
                    completion_chars=len(out or ""),
                    latency_ms=latency,
                    status="ok",
                )
                return out, label, None
            except Exception as exc:
                last_err = str(exc)
                transient = any(code in last_err for code in ("429", "502", "503", "504", "Timeout", "ReadTimeout", "ConnectTimeout"))
                if attempt < max_retries and transient:
                    await asyncio.sleep(0.8 * (2 ** attempt))
                    continue
                break
        latency = int((time.monotonic() - t0) * 1000)
        log_ai_usage(
            operation=operation,
            provider=provider_name,
            model=model_name,
            prompt_chars=len(prompt) + len(system_instruction),
            completion_chars=0,
            latency_ms=latency,
            status="error",
            error_message=last_err,
        )
        return None, label, last_err

    if provider == "gemini" and cfg["gemini_api_key"]:
        return await _run_with_retry(
            "Gemini",
            cfg["gemini_model"],
            lambda: _call_gemini(
                prompt,
                system_instruction=system_instruction,
                api_key=cfg["gemini_api_key"],
                model=cfg["gemini_model"],
            ),
        )

    if provider == "anthropic" and cfg["anthropic_api_key"]:
        return await _run_with_retry(
            "Claude",
            cfg["anthropic_model"],
            lambda: _call_anthropic(
                prompt,
                system_instruction=system_instruction,
                api_key=cfg["anthropic_api_key"],
                model=cfg["anthropic_model"],
            ),
        )

    if provider == "openai_compatible" and cfg["openai_api_key"]:
        return await _run_with_retry(
            "OpenAI-Compatible",
            cfg["openai_model"],
            lambda: _call_openai_compatible(
                [
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": prompt},
                ],
                api_key=cfg["openai_api_key"],
                base_url=cfg["openai_base_url"],
                model=cfg["openai_model"],
            ),
        )

    return None, "Local Evidence Synthesizer (No AI Key Configured)", None


async def test_ai_connection() -> dict[str, Any]:
    status = get_public_ai_status()
    if not status["configured"]:
        return {
            "ok": False,
            "provider": status["provider"],
            "message": "No API key configured for the selected AI provider.",
        }
    text, label, err = await generate_text(
        "Reply with exactly: REACH_AI_OK",
        system_instruction="You are a connectivity check. Reply concisely.",
    )
    if err or not text:
        return {"ok": False, "provider": label, "message": err or "Empty response"}
    return {"ok": True, "provider": label, "message": f"Connected ({text[:60]})"}


def _evidence_digest(items: list[dict[str, Any]], channel_runs: list[dict[str, Any]], max_items: int = 18) -> str:
    lines: list[str] = ["### Channel Execution Summary"]
    for run in channel_runs:
        lines.append(
            f"- {run['channel']} ({run['action']}): status={run['status']}, items={run.get('item_count', 0)}"
            + (f", error={run['error_message']}" if run.get("error_message") else "")
        )
    lines.append("\n### Retrieved Sources")
    for idx, item in enumerate(items[:max_items], 1):
        snippet = (item.get("text") or "").replace("\r", " ").strip()[:650]
        lines.append(
            f"[{idx}] ({item['channel']}/{item['action']}) {item.get('title') or 'Untitled'}\n"
            f"URL: {item.get('url') or 'N/A'}\n"
            f"Author: {item.get('author') or 'N/A'} | Published: {item.get('published_at') or 'N/A'}\n"
            f"Excerpt: {snippet}\n"
        )
    return "\n".join(lines)


async def synthesize_research(
    *,
    query: str,
    mode: str,
    items: list[dict[str, Any]],
    channel_runs: list[dict[str, Any]],
    limitations: list[str],
) -> dict[str, Any]:
    """Generate structured synthesis strictly grounded in retrieved items."""
    if not items:
        return {
            "summary": "No source items were retrieved for this query across the attempted channels.",
            "key_findings": [],
            "insights": [],
            "ai_synthesis": (
                "No AI synthesis was generated because 0 source items were retrieved. "
                "Review the channel status and error details below."
            ),
            "ai_provider": "Local Evidence Guard",
        }

    digest = _evidence_digest(items, channel_runs)
    sys_prompt = (
        "You are a 100% evidence-grounded research analyst inside Reach Intelligence. "
        "CRITICAL GROUNDING RULES (ZERO HALLUCINATION):\n"
        "1. Only state facts, numbers, prices, dates, or quotes explicitly present in the Retrieved Sources below.\n"
        "2. Every factual statement MUST end with an inline citation matching the source index, e.g. [1] or [2]. If multiple sources conflict, report both with their [n] citations.\n"
        "3. If information needed to answer the query is missing from Retrieved Sources, explicitly write 'Not verified in retrieved sources' — NEVER guess or extrapolate.\n"
        "4. Strictly separate Source-Backed Findings ([n] citations) from AI-Generated Interpretations/Opportunities.\n"
        "5. Return valid JSON ONLY with keys: summary (string), key_findings (array of strings with [n] citations), "
        "insights (array of objects with {title, detail, kind} where kind is 'pattern'|'opportunity'|'recommendation'), "
        "narrative (markdown string with two headings: '## Source-Backed Findings' and '## AI-Generated Strategic Insights')."
    )
    user_prompt = (
        f"Research Query: {query}\n"
        f"Research Mode: {mode}\n"
        f"Known Limitations: {json.dumps(limitations, ensure_ascii=False)}\n\n"
        f"{digest}"
    )

    ai_text, provider_label, err = await generate_text(user_prompt, system_instruction=sys_prompt)
    if ai_text:
        cleaned = ai_text.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.strip("`")
            if cleaned.lower().startswith("json"):
                cleaned = cleaned[4:].strip()
        try:
            parsed = json.loads(cleaned)
            return {
                "summary": str(parsed.get("summary") or ""),
                "key_findings": [str(x) for x in (parsed.get("key_findings") or [])][:12],
                "insights": list(parsed.get("insights") or [])[:10],
                "ai_synthesis": str(parsed.get("narrative") or ai_text),
                "ai_provider": provider_label,
            }
        except json.JSONDecodeError:
            return {
                "summary": f"Retrieved {len(items)} source items across {len({i['channel'] for i in items})} channel(s). AI synthesis attached.",
                "key_findings": [
                    f"[{idx}] {it.get('title') or 'Untitled'} ({it['channel']}) — {it.get('url') or 'no URL'}"
                    for idx, it in enumerate(items[:6], 1)
                ],
                "insights": [],
                "ai_synthesis": ai_text,
                "ai_provider": provider_label,
            }

    # Deterministic grounded synthesis when no AI key is configured (or provider call failed)
    channels_used = sorted({it["channel"] for it in items})
    key_findings = []
    for idx, it in enumerate(items[:8], 1):
        title = it.get("title") or "Untitled source"
        excerpt = " ".join((it.get("text") or "").split())[:220]
        key_findings.append(
            f"[{idx}] ({it['channel']}) {title}: {excerpt}{'...' if len(excerpt) >= 220 else ''}"
        )

    insights = [
        {
            "title": "Evidence Coverage Across Channels",
            "detail": (
                f"Collected {len(items)} real items from {', '.join(channels_used)}. "
                + (f"AI provider note: {err}" if err else "Configure a Gemini API key in Settings to enable generative synthesis.")
            ),
            "kind": "pattern",
        }
    ]
    if any(r["status"] != "success" for r in channel_runs):
        failed_names = [f"{r['channel']} ({r.get('error_code') or r['status']})" for r in channel_runs if r["status"] != "success"]
        insights.append(
            {
                "title": "Channel Gaps Requiring Attention",
                "detail": f"Some requested channel actions did not complete natively: {', '.join(failed_names)}.",
                "kind": "recommendation",
            }
        )

    summary = (
        f"Retrieved {len(items)} source items across {', '.join(channels_used)} for \"{query}\". "
        + (f"(AI key not configured — showing deterministic evidence summary.)" if not err else f"(AI fallback triggered: {err})")
    )
    narrative_lines = [
        "## Source-Backed Findings (Deterministic Extraction)",
        *[f"- {f}" for f in key_findings],
        "",
        "## Limitations & Next Steps",
        *[f"- {lim}" for lim in (limitations or ["All selected channels completed without reported errors."])],
    ]
    if not err:
        narrative_lines.append("- Add a Gemini API key in **Settings** to generate deep narrative synthesis and follow-up AI analysis.")

    return {
        "summary": summary,
        "key_findings": key_findings,
        "insights": insights,
        "ai_synthesis": "\n".join(narrative_lines),
        "ai_provider": provider_label,
    }


async def chat_with_research_context(
    *,
    question: str,
    query: str,
    report_summary: str,
    items: list[dict[str, Any]],
    channel_runs: list[dict[str, Any]],
    chat_history: list[dict[str, str]],
) -> tuple[str, str]:
    """Answer follow-up research questions grounded in collected sources."""
    digest = _evidence_digest(items, channel_runs, max_items=15)
    history_txt = "\n".join(
        f"{m['role'].upper()}: {m['content']}" for m in chat_history[-6:]
    )
    sys_prompt = (
        "You are the Reach Intelligence Research Assistant. "
        "Answer the user's question using ONLY the retrieved research sources and summary below. "
        "Explicitly separate:\n"
        "1) **Source-Backed Facts** (cite [n] and URLs when available)\n"
        "2) **AI-Generated Interpretation / Recommendations**\n"
        "If the retrieved sources do not contain enough evidence to answer part of the question, say so directly."
    )
    prompt = (
        f"Original Research Query: {query}\n"
        f"Report Summary: {report_summary}\n\n"
        f"{digest}\n\n"
        f"Recent Conversation:\n{history_txt}\n\n"
        f"User Question: {question}"
    )

    ai_text, provider_label, err = await generate_text(prompt, system_instruction=sys_prompt)
    if ai_text:
        return ai_text, provider_label

    # Grounded deterministic answer when no AI key is configured
    q_terms = [w.lower() for w in question.split() if len(w) > 3]
    matched: list[str] = []
    for idx, it in enumerate(items, 1):
        hay = f"{it.get('title') or ''} {it.get('text') or ''}".lower()
        score = sum(1 for t in q_terms if t in hay)
        if score > 0 or len(matched) < 3:
            excerpt = " ".join((it.get("text") or "").split())[:240]
            matched.append(f"- **[{idx}] {it.get('title') or 'Untitled'}** ({it['channel']}): {excerpt} ([source]({it.get('url') or '#'}))")
            if len(matched) >= 5:
                break

    note = (
        f"AI provider error: {err}. Showing source-matched excerpts instead."
        if err
        else "No Gemini / AI API key is configured in **Settings**. Below are the closest retrieved sources matching your question:"
    )
    reply = f"{note}\n\n### Source-Backed Matches\n" + ("\n".join(matched) if matched else "- No matching retrieved items found.")
    return reply, provider_label
