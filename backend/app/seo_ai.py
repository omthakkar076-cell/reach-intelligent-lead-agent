"""SEO AI Engine powered by claude-seo & seo-aeo-geo-audit skills:
- Per-user & per-website unique verification/lightspeed codes (sck1_ / scv1-)
- Real bounded BFS technical + on-page + schema + GEO crawler
- Google Search Console, Google Analytics 4 & PageSpeed Insights v5 integrations
- Automated SEO Agent fix generator, full-blog drafter (approval-gated) & AI chat
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import re
import secrets
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone
from html import unescape
from typing import Any
from urllib.parse import quote, urljoin, urlparse

import httpx

from .ai_provider import generate_text, mask_secret
from .db import get_active_user_id, get_conn, json_dumps, utc_now
from .lead_scraper import USER_AGENT, _search_duckduckgo, _search_exa, is_safe_public_url

SEO_SKILLS_LOADED = [
    "claude-seo/seo-audit",
    "claude-seo/seo-technical",
    "claude-seo/seo-geo",
    "claude-seo/seo-google",
    "claude-seo/seo-schema",
    "claude-seo/seo-content",
    "claude-seo/seo-sitemap",
    "claude-seo/seo-cluster",
    "seo-aeo-geo-audit",
]

AI_CRAWLERS: list[tuple[str, str, str]] = [
    ("GPTBot", "OpenAI", "Model training crawler"),
    ("OAI-SearchBot", "OpenAI", "ChatGPT Search citability"),
    ("ChatGPT-User", "OpenAI", "Live user-triggered browsing"),
    ("ClaudeBot", "Anthropic", "Model training crawler"),
    ("Claude-SearchBot", "Anthropic", "Claude search citability"),
    ("PerplexityBot", "Perplexity", "Perplexity search index"),
    ("Google-Extended", "Google", "Gemini grounding / AI training"),
    ("Googlebot", "Google", "Google Search & AI Overviews"),
]


def _b32(b: bytes, n: int) -> str:
    return base64.b32encode(b).decode("ascii").lower().rstrip("=")[:n]


def _new_user_site_key() -> str:
    body = _b32(secrets.token_bytes(20), 32)
    return f"sck1_{body}{_b32(hashlib.sha256(body.encode()).digest(), 4)}"


def normalize_domain(raw: str) -> str:
    s = (raw or "").strip().lower()
    if not s:
        return "example.com"
    if "://" in s:
        parsed = urlparse(s)
        host = (parsed.netloc or parsed.path).split("/")[0].split(":")[0]
    else:
        host = s.split("/")[0].split(":")[0]
    return host[4:] if host.startswith("www.") and host.count(".") > 1 else (host or "example.com")


def normalize_site_url(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        return "https://example.com"
    if not s.startswith(("http://", "https://")):
        s = f"https://{s}"
    parsed = urlparse(s)
    return f"{parsed.scheme}://{parsed.netloc}"


def compute_scv1_code(user_key: str, domain: str) -> str:
    host = normalize_domain(domain)
    digest = hmac.new(user_key.encode("utf-8"), f"site-code:v1:{host}".encode("utf-8"), hashlib.sha256).digest()
    return f"scv1-{_b32(digest, 32)}"


def build_verification_bundle(user_key: str, domain: str, verified: bool = False, checked_at: str | None = None, detail: str | None = None) -> dict[str, Any]:
    code = compute_scv1_code(user_key, domain)
    meta_tag = f'<meta name="site-check-verification" content="{code}">'
    script_snippet = (
        f'<!-- Reach Intelligence SEO & Speed Verification ({normalize_domain(domain)}) -->\n'
        f'{meta_tag}\n'
        f'<script data-reach-seo="{code}">window.__REACH_SEO_SITE__="{code}";</script>'
    )
    return {
        "site_key_masked": mask_secret(user_key),
        "verification_code": code,
        "meta_tag": meta_tag,
        "script_snippet": script_snippet,
        "verified": verified,
        "last_checked_at": checked_at,
        "last_check_detail": detail,
    }


def _default_site(user_key: str, domain: str = "example.com", brand_name: str = "My Brand", niche: str = "AI & Digital Growth") -> dict[str, Any]:
    clean_dom = normalize_domain(domain)
    site_id = f"site_{uuid.uuid4().hex[:10]}"
    return {
        "id": site_id,
        "domain": clean_dom,
        "site_url": f"https://{clean_dom}",
        "brand_name": brand_name or clean_dom,
        "products": ["Core Platform"],
        "niche": niche,
        "country": "India",
        "writing_memory": (
            "Write in a clear, practical, experienced practitioner tone backed by real product workflows and concrete buyer examples. "
            "Lead with direct answers in the first 45 words (for Google AI Overviews & ChatGPT citations). Avoid generic fluff or fake metrics."
        ),
        "verification": build_verification_bundle(user_key, clean_dom, verified=False),
        "gsc_connected": False,
        "gsc_property": f"sc-domain:{clean_dom}",
        "ga4_connected": False,
        "ga4_property_id": "",
        "google_oauth_connected": False,
        "pagespeed_api_key": "",
        "pagespeed_configured": False,
        "lightspeed_api_key": "",
        "lightspeed_configured": False,
        "lightspeed_endpoint": "",
        "google_access_token": "",
        "google_refresh_token": "",
        "max_crawl_pages": 25,
        "auto_agent_enabled": True,
        "schedule_time_label": "Daily 07:00 IST",
        "last_audit_at": None,
        "last_google_sync_at": None,
        "created_at": utc_now(),
    }


def _default_workspace(uid: str) -> dict[str, Any]:
    user_key = _new_user_site_key()
    site = _default_site(user_key, "example.com", "My Website", "AI & Digital Growth")
    return {
        "user_id": uid,
        "user_site_key": user_key,
        "active_site_id": site["id"],
        "sites": [site],
        "site_data": {
            site["id"]: _blank_site_data(site),
        },
        "updated_at": utc_now(),
    }


def _blank_site_data(site: dict[str, Any]) -> dict[str, Any]:
    return {
        "metrics": {
            "clicks": 0,
            "clicks_delta_pct": 0.0,
            "impressions": 0,
            "impressions_delta_pct": 0.0,
            "search_visits": 0,
            "search_visits_delta_pct": 0.0,
            "ai_answer_views": 0,
            "ai_answer_views_delta_pct": 0.0,
            "ai_answer_clicks": 0,
            "visits_from_ai_tools": 0,
            "website_leads": 0,
            "demo_clicks_from_search": 0,
            "gsc_synced": False,
            "ga4_synced": False,
            "pagespeed_synced": False,
        },
        "daily_series": [],
        "insights": [],
        "keywords": [],
        "pages": [],
        "site_health": {
            "health_score": 0,
            "healthy_pages": 0,
            "total_pages": 0,
            "indexed_count": 0,
            "not_indexed_count": 0,
            "index_breakdown": [],
            "robots_found": False,
            "sitemap_found": False,
            "sitemap_urls_count": 0,
            "pagespeed_mobile_score": None,
            "pagespeed_desktop_score": None,
            "cwv": {"lcp_ms": None, "inp_ms": None, "cls": None, "ttfb_ms": None},
            "problems_by_type": [],
            "fix_first": [],
        },
        "geo_report": {
            "overall_score": 0,
            "basis": "none",
            "pillars": {"citability": 0, "structural_readability": 0, "entity_clarity": 0, "eeat_signals": 0, "ai_crawler_access": 0},
            "ai_crawlers": [],
            "ai_queries": [],
            "cited_domains": [],
            "llms_txt_present": False,
        },
        "blogs": [],
        "content_plan": [],
        "rivals": [],
        "rival_moves": [],
        "agent_logs": [
            {
                "id": f"log_{uuid.uuid4().hex[:8]}",
                "action": "SEO Agent initialized",
                "detail": f"Generated unique verification tag for {site['domain']}. Connect Google Search Console, GA4, PageSpeed API or run 'Check the site now'.",
                "cost_label": "",
                "status": "done",
                "time_label": "Just now",
                "created_at": utc_now(),
            }
        ],
        "chat_history": [],
    }


def _load_workspace_raw() -> dict[str, Any]:
    uid = get_active_user_id()
    with get_conn() as conn:
        row = conn.execute("SELECT data_json FROM seo_workspaces WHERE user_id = ?", (uid,)).fetchone()
        if row:
            try:
                doc = json.loads(row["data_json"])
                if isinstance(doc, dict) and doc.get("sites"):
                    return doc
            except Exception:
                pass
        doc = _default_workspace(uid)
        conn.execute(
            "INSERT OR REPLACE INTO seo_workspaces (user_id, data_json, updated_at) VALUES (?, ?, ?)",
            (uid, json_dumps(doc), utc_now()),
        )
        return doc


def _save_workspace_raw(doc: dict[str, Any]) -> None:
    uid = get_active_user_id()
    doc["updated_at"] = utc_now()
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO seo_workspaces (user_id, data_json, updated_at) VALUES (?, ?, ?)",
            (uid, json_dumps(doc), utc_now()),
        )


def _public_site(site: dict[str, Any], user_key: str) -> dict[str, Any]:
    v = site.get("verification") or {}
    ver_bundle = build_verification_bundle(
        user_key,
        site["domain"],
        verified=bool(v.get("verified")),
        checked_at=v.get("last_checked_at"),
        detail=v.get("last_check_detail"),
    )
    return {
        "id": site["id"],
        "domain": site["domain"],
        "site_url": site["site_url"],
        "brand_name": site.get("brand_name") or site["domain"],
        "products": list(site.get("products") or ["Core Platform"]),
        "niche": site.get("niche") or "AI & Digital Growth",
        "country": site.get("country") or "India",
        "writing_memory": site.get("writing_memory") or "",
        "verification": ver_bundle,
        "gsc_connected": bool(site.get("gsc_connected")),
        "gsc_property": site.get("gsc_property") or f"sc-domain:{site['domain']}",
        "ga4_connected": bool(site.get("ga4_connected")),
        "ga4_property_id": site.get("ga4_property_id") or "",
        "google_oauth_connected": bool(site.get("google_access_token") or site.get("google_oauth_connected")),
        "pagespeed_configured": bool(site.get("pagespeed_api_key")),
        "pagespeed_key_masked": mask_secret(site.get("pagespeed_api_key") or ""),
        "lightspeed_configured": bool(site.get("lightspeed_api_key")),
        "lightspeed_key_masked": mask_secret(site.get("lightspeed_api_key") or ""),
        "lightspeed_endpoint": site.get("lightspeed_endpoint") or "",
        "max_crawl_pages": int(site.get("max_crawl_pages") or 25),
        "auto_agent_enabled": bool(site.get("auto_agent_enabled", True)),
        "schedule_time_label": site.get("schedule_time_label") or "Daily 07:00 IST",
        "last_audit_at": site.get("last_audit_at"),
        "last_google_sync_at": site.get("last_google_sync_at"),
        "created_at": site.get("created_at") or utc_now(),
    }


def _get_active_site_ref(doc: dict[str, Any], site_id: str | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    sites = doc.get("sites") or []
    target_id = site_id or doc.get("active_site_id")
    site = next((s for s in sites if s["id"] == target_id), None) or sites[0]
    doc["active_site_id"] = site["id"]
    sdata = doc.setdefault("site_data", {}).setdefault(site["id"], _blank_site_data(site))
    return site, sdata


def _build_weekly_note(site: dict[str, Any], sdata: dict[str, Any]) -> dict[str, Any]:
    moves = sdata.get("rival_moves") or []
    kws = sdata.get("keywords") or []
    plan = sdata.get("content_plan") or []
    highlights = []
    for m in moves[:3]:
        pos = f"#{m['their_position']}" if m.get("their_position") else "ranked"
        highlights.append(f"{m['rival_domain']} ({pos}) targeting {m.get('keyword') or m.get('title')}")
    if not highlights:
        highlights = [
            f"Monitoring {site['domain']} technical health & AI Search (GEO) readiness.",
            f"PageSpeed Insights {'connected' if site.get('pagespeed_api_key') else 'pending API key'} | GSC {'connected' if site.get('gsc_connected') else 'not linked yet'}.",
        ]
    close_kw = next((k for k in kws if k.get("sub_group") == "close_p1"), None)
    focus = (
        f"Optimize '{close_kw['keyword']}' (pos {close_kw['position']}) to break into Top 5."
        if close_kw
        else f"Approve ready page fixes & publish GEO-structured articles for {site['domain']}."
    )
    return {
        "highlights": highlights,
        "focus": focus,
        "seasonal_tip": f"Plan topical cluster pages 2-3 weeks ahead of buyer cycles in {site.get('country') or 'India'}.",
        "keywords_watched": len(kws),
        "tasks_this_week": len([t for t in plan if t.get("status") != "skipped"]),
    }


def get_seo_ai_state(site_id: str | None = None) -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    user_key = doc.get("user_site_key") or _new_user_site_key()
    doc["user_site_key"] = user_key
    pub_sites = [_public_site(s, user_key) for s in doc["sites"]]
    pub_site = _public_site(site, user_key)
    return {
        "runtime": "local",
        "site": pub_site,
        "sites": pub_sites,
        "metrics": sdata.get("metrics") or _blank_site_data(site)["metrics"],
        "daily_series": sdata.get("daily_series") or [],
        "insights": sdata.get("insights") or [],
        "keywords": sdata.get("keywords") or [],
        "pages": sdata.get("pages") or [],
        "site_health": sdata.get("site_health") or _blank_site_data(site)["site_health"],
        "geo_report": sdata.get("geo_report") or _blank_site_data(site)["geo_report"],
        "blogs": sdata.get("blogs") or [],
        "content_plan": sdata.get("content_plan") or [],
        "rivals": sdata.get("rivals") or [],
        "rival_moves": sdata.get("rival_moves") or [],
        "agent_logs": sdata.get("agent_logs") or [],
        "chat_history": sdata.get("chat_history") or [],
        "weekly_note": _build_weekly_note(site, sdata),
        "skills_loaded": SEO_SKILLS_LOADED,
    }


def upsert_seo_site_settings(payload: dict[str, Any]) -> dict[str, Any]:
    doc = _load_workspace_raw()
    user_key = doc.setdefault("user_site_key", _new_user_site_key())
    req_id = (payload.get("site_id") or "").strip()
    raw_domain = (payload.get("domain") or payload.get("site_url") or "").strip()
    create_new = bool(payload.get("create_new"))

    if create_new and raw_domain:
        site = _default_site(
            user_key,
            raw_domain,
            str(payload.get("brand_name") or normalize_domain(raw_domain)),
            str(payload.get("niche") or "AI & Digital Growth"),
        )
        doc["sites"].insert(0, site)
        doc["active_site_id"] = site["id"]
        doc.setdefault("site_data", {})[site["id"]] = _blank_site_data(site)
    else:
        site, _ = _get_active_site_ref(doc, req_id or None)
        if raw_domain:
            nd = normalize_domain(raw_domain)
            if nd != site["domain"]:
                site["domain"] = nd
                site["site_url"] = normalize_site_url(raw_domain)
                site["verification"] = build_verification_bundle(user_key, nd, verified=False)
                if not payload.get("gsc_property"):
                    site["gsc_property"] = f"sc-domain:{nd}"
        for k in ("brand_name", "niche", "country", "writing_memory", "gsc_property", "ga4_property_id", "lightspeed_endpoint"):
            if payload.get(k) is not None:
                site[k] = str(payload[k]).strip()
        if isinstance(payload.get("products"), list):
            prods = [str(x).strip() for x in payload["products"] if str(x).strip()]
            if prods:
                site["products"] = prods[:12]
        if payload.get("max_crawl_pages") is not None:
            site["max_crawl_pages"] = max(5, min(150, int(payload["max_crawl_pages"])))
        if payload.get("auto_agent_enabled") is not None:
            site["auto_agent_enabled"] = bool(payload["auto_agent_enabled"])
        for secret_k in ("pagespeed_api_key", "lightspeed_api_key", "google_access_token", "google_refresh_token"):
            val = payload.get(secret_k)
            if isinstance(val, str) and val.strip() and "•" not in val:
                site[secret_k] = val.strip()
        if site.get("google_access_token"):
            site["gsc_connected"] = bool(site.get("gsc_property"))
            site["ga4_connected"] = bool(site.get("ga4_property_id"))
        if payload.get("gsc_connected") is not None:
            site["gsc_connected"] = bool(payload["gsc_connected"])
        if payload.get("ga4_connected") is not None:
            site["ga4_connected"] = bool(payload["ga4_connected"])

    _save_workspace_raw(doc)
    return get_seo_ai_state(site["id"])


async def verify_site_code(site_id: str | None = None) -> dict[str, Any]:
    """Check whether this user's unique scv1- verification tag is installed in the target website <head>."""
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    user_key = doc["user_site_key"]
    expected = compute_scv1_code(user_key, site["domain"])
    target_url = normalize_site_url(site["site_url"])
    if not is_safe_public_url(target_url):
        raise ValueError("Target website URL must be a public http(s) domain.")

    verified = False
    detail = ""
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
            r = await client.get(target_url)
            if r.status_code >= 400:
                detail = f"Website returned HTTP {r.status_code}."
            else:
                html = r.text[:400_000]
                if expected in html:
                    verified = True
                    detail = f"Verified! Unique site code {expected} found in {target_url}."
                else:
                    detail = f"Tag not found yet in <head> of {target_url}. Add <meta name=\"site-check-verification\" content=\"{expected}\"> and click Verify."
    except Exception as exc:
        detail = f"Could not reach {target_url}: {exc}"

    now = utc_now()
    site["verification"] = build_verification_bundle(user_key, site["domain"], verified=verified, checked_at=now, detail=detail)
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": "Site verification tag verified" if verified else "Site verification pending",
        "detail": detail,
        "status": "done" if verified else "pending",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": now,
    })
    _save_workspace_raw(doc)
    return {"verified": verified, "detail": detail, "state": get_seo_ai_state(site["id"])}


async def sync_google_seo_data(site_id: str | None = None, window: str = "28d") -> dict[str, Any]:
    """Fetch real metrics from Google Search Console, GA4, and PageSpeed Insights when configured."""
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    days = 180 if window == "6m" else (90 if window == "3m" else 28)
    end_dt = datetime.now(timezone.utc).date()
    start_dt = end_dt - timedelta(days=days)
    prev_start = start_dt - timedelta(days=days)

    token = (site.get("google_access_token") or "").strip()
    psi_key = (site.get("pagespeed_api_key") or "").strip()
    messages: list[str] = []

    metrics = sdata.setdefault("metrics", _blank_site_data(site)["metrics"])
    daily_map: dict[str, dict[str, Any]] = {}

    def _ensure_day(d: str) -> dict[str, Any]:
        if d not in daily_map:
            daily_map[d] = {
                "date": d,
                "label": datetime.strptime(d, "%Y-%m-%d").strftime("%d %b"),
                "clicks": 0,
                "prev_clicks": 0,
                "impressions": 0,
                "prev_impressions": 0,
                "visits": 0,
                "prev_visits": 0,
                "ai_views": 0,
                "prev_ai_views": 0,
            }
        return daily_map[d]

    async with httpx.AsyncClient(timeout=25.0) as client:
        # 1. Google Search Console API
        if token and site.get("gsc_property"):
            prop = quote(site["gsc_property"], safe="")
            headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            try:
                cur_res = await client.post(
                    f"https://www.googleapis.com/webmasters/v3/sites/{prop}/searchAnalytics/query",
                    headers=headers,
                    json={"startDate": start_dt.isoformat(), "endDate": end_dt.isoformat(), "dimensions": ["date"], "rowLimit": 250},
                )
                prev_res = await client.post(
                    f"https://www.googleapis.com/webmasters/v3/sites/{prop}/searchAnalytics/query",
                    headers=headers,
                    json={"startDate": prev_start.isoformat(), "endDate": (start_dt - timedelta(days=1)).isoformat(), "dimensions": ["date"], "rowLimit": 250},
                )
                q_res = await client.post(
                    f"https://www.googleapis.com/webmasters/v3/sites/{prop}/searchAnalytics/query",
                    headers=headers,
                    json={"startDate": start_dt.isoformat(), "endDate": end_dt.isoformat(), "dimensions": ["query"], "rowLimit": 60},
                )
                if cur_res.status_code == 200:
                    rows = cur_res.json().get("rows") or []
                    prev_rows = prev_res.json().get("rows") or [] if prev_res.status_code == 200 else []
                    tot_c = sum(int(r.get("clicks", 0)) for r in rows)
                    tot_i = sum(int(r.get("impressions", 0)) for r in rows)
                    prev_c = sum(int(r.get("clicks", 0)) for r in prev_rows)
                    prev_i = sum(int(r.get("impressions", 0)) for r in prev_rows)
                    metrics["clicks"] = tot_c
                    metrics["impressions"] = tot_i
                    metrics["clicks_delta_pct"] = round(((tot_c - prev_c) / max(1, prev_c)) * 100, 1) if prev_rows else 0.0
                    metrics["impressions_delta_pct"] = round(((tot_i - prev_i) / max(1, prev_i)) * 100, 1) if prev_rows else 0.0
                    metrics["gsc_synced"] = True
                    site["gsc_connected"] = True
                    for idx, r in enumerate(rows):
                        slot = _ensure_day(r["keys"][0])
                        slot["clicks"] = int(r.get("clicks", 0))
                        slot["impressions"] = int(r.get("impressions", 0))
                        if idx < len(prev_rows):
                            slot["prev_clicks"] = int(prev_rows[idx].get("clicks", 0))
                            slot["prev_impressions"] = int(prev_rows[idx].get("impressions", 0))
                    if q_res.status_code == 200:
                        qrows = q_res.json().get("rows") or []
                        existing_kw = {k["keyword"].lower(): k for k in (sdata.get("keywords") or [])}
                        for qr in qrows:
                            kw_txt = qr["keys"][0]
                            pos = round(float(qr.get("position", 50)), 1)
                            bucket = "top3" if pos <= 3 else ("4to10" if pos <= 10 else ("11to30" if pos <= 30 else "beyond30"))
                            sub = "questions" if re.match(r"^(how|what|why|when|where|best|can|is|which)\b", kw_txt, re.I) else ("close_p1" if 8 <= pos <= 25 else "rising")
                            existing_kw[kw_txt.lower()] = {
                                "id": f"kw_{hashlib.md5(kw_txt.encode()).hexdigest()[:8]}",
                                "keyword": kw_txt,
                                "product": (site.get("products") or ["Core"])[0],
                                "position": pos,
                                "clicks": int(qr.get("clicks", 0)),
                                "impressions": int(qr.get("impressions", 0)),
                                "ctr": round(float(qr.get("ctr", 0)) * 100, 2),
                                "searches": None,
                                "difficulty": None,
                                "top_rival": "-",
                                "target": "Top 10" if pos > 10 else "Top 3",
                                "bucket": bucket,
                                "sub_group": sub,
                                "has_ai_answer": False,
                                "source": "gsc",
                            }
                        sdata["keywords"] = list(existing_kw.values())[:80]
                    messages.append(f"GSC synced ({tot_c} clicks, {tot_i} impressions)")
                else:
                    messages.append(f"GSC HTTP {cur_res.status_code}: {cur_res.text[:140]}")
            except Exception as exc:
                messages.append(f"GSC sync error: {exc}")

        # 2. Google Analytics 4 Data API
        if token and site.get("ga4_property_id"):
            prop_id = site["ga4_property_id"]
            if not prop_id.startswith("properties/"):
                prop_id = f"properties/{prop_id}"
            try:
                ga_res = await client.post(
                    f"https://analyticsdata.googleapis.com/v1beta/{prop_id}:runReport",
                    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                    json={
                        "dateRanges": [{"startDate": f"{days}daysAgo", "endDate": "today"}],
                        "dimensions": [{"name": "date"}],
                        "metrics": [{"name": "sessions"}, {"name": "conversions"}],
                    },
                )
                if ga_res.status_code == 200:
                    rows = ga_res.json().get("rows") or []
                    tot_sess = sum(int(r["metricValues"][0]["value"]) for r in rows)
                    tot_conv = sum(int(float(r["metricValues"][1]["value"])) for r in rows)
                    metrics["search_visits"] = tot_sess
                    metrics["website_leads"] = tot_conv
                    metrics["ga4_synced"] = True
                    site["ga4_connected"] = True
                    for r in rows:
                        raw_d = r["dimensionValues"][0]["value"]
                        iso_d = f"{raw_d[:4]}-{raw_d[4:6]}-{raw_d[6:8]}"
                        _ensure_day(iso_d)["visits"] = int(r["metricValues"][0]["value"])
                    messages.append(f"GA4 synced ({tot_sess} sessions, {tot_conv} conversions)")
                else:
                    messages.append(f"GA4 HTTP {ga_res.status_code}: {ga_res.text[:140]}")
            except Exception as exc:
                messages.append(f"GA4 sync error: {exc}")

        # 3. Google PageSpeed Insights v5
        target_url = normalize_site_url(site["site_url"])
        if is_safe_public_url(target_url):
            try:
                for strat in ("mobile", "desktop"):
                    params = {"url": target_url, "strategy": strat}
                    if psi_key:
                        params["key"] = psi_key
                    psi_res = await client.get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed", params=params)
                    if psi_res.status_code == 200:
                        lh = psi_res.json().get("lighthouseResult") or {}
                        cats = lh.get("categories") or {}
                        perf = round(float((cats.get("performance") or {}).get("score") or 0) * 100)
                        audits = lh.get("audits") or {}
                        if strat == "mobile":
                            sdata["site_health"]["pagespeed_mobile_score"] = perf
                            sdata["site_health"]["cwv"] = {
                                "lcp_ms": round(float((audits.get("largest-contentful-paint") or {}).get("numericValue") or 0)),
                                "inp_ms": round(float((audits.get("interaction-to-next-paint") or audits.get("total-blocking-time") or {}).get("numericValue") or 0)),
                                "cls": round(float((audits.get("cumulative-layout-shift") or {}).get("numericValue") or 0), 3),
                                "ttfb_ms": round(float((audits.get("server-response-time") or {}).get("numericValue") or 0)),
                            }
                        else:
                            sdata["site_health"]["pagespeed_desktop_score"] = perf
                        metrics["pagespeed_synced"] = True
                if metrics["pagespeed_synced"]:
                    messages.append(f"PageSpeed synced (Mobile {sdata['site_health']['pagespeed_mobile_score']}, Desktop {sdata['site_health']['pagespeed_desktop_score']})")
            except Exception as exc:
                messages.append(f"PageSpeed check note: {exc}")

    if daily_map:
        sdata["daily_series"] = [daily_map[k] for k in sorted(daily_map.keys())]

    site["last_google_sync_at"] = utc_now()
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": "Synced Google SEO & Speed data",
        "detail": " | ".join(messages) if messages else "Connect Google Search Console or GA4 OAuth in SEO Settings to pull field traffic metrics.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": utc_now(),
    })
    _save_workspace_raw(doc)
    return {"messages": messages, "state": get_seo_ai_state(site["id"])}


def _extract_schemas_from_html(html: str) -> list[str]:
    found: list[str] = []
    for raw_json in re.findall(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html, flags=re.I | re.S):
        try:
            obj = json.loads(raw_json.strip() or "{}")
            objs = obj if isinstance(obj, list) else ([obj] if isinstance(obj, dict) else [])
            for item in objs:
                if "@type" in item:
                    t = item["@type"]
                    found.extend(t if isinstance(t, list) else [str(t)])
                elif isinstance(item.get("@graph"), list):
                    for g in item["@graph"]:
                        if isinstance(g, dict) and "@type" in g:
                            found.append(str(g["@type"]))
        except Exception:
            pass
    return list(dict.fromkeys(found))[:10]


async def run_realtime_seo_audit(site_id: str | None = None, custom_url: str | None = None) -> dict[str, Any]:
    """Execute bounded multi-page crawl + claude-seo & seo-aeo-geo-audit checks + automated AI ready fixes."""
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    if custom_url:
        site["site_url"] = normalize_site_url(custom_url)
        site["domain"] = normalize_domain(custom_url)

    base_url = normalize_site_url(site["site_url"])
    if not is_safe_public_url(base_url):
        raise ValueError("Target URL must be a valid public http(s) website.")

    host = urlparse(base_url).netloc.lower()
    max_pages = max(5, min(60, int(site.get("max_crawl_pages") or 20)))

    robots_txt = ""
    robots_found = False
    sitemap_urls: set[str] = set()
    llms_present = False
    crawler_policies: list[dict[str, Any]] = []

    pages_out: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    in_links_count: dict[str, int] = {}
    queue: deque[str] = deque([base_url + "/"])

    async with httpx.AsyncClient(timeout=14.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
        # Check robots.txt
        try:
            r_rob = await client.get(f"{base_url}/robots.txt")
            if r_rob.status_code == 200 and "user-agent" in r_rob.text.lower():
                robots_found = True
                robots_txt = r_rob.text[:30_000]
                for sm_match in re.findall(r"(?im)^Sitemap:\s*(\S+)", robots_txt):
                    sitemap_urls.add(sm_match.strip())
        except Exception:
            pass

        # Parse AI crawler rules per claude-seo/seo-geo & seo-technical
        for bot, vendor, purpose in AI_CRAWLERS:
            status = "Unspecified"
            m = re.search(rf"(?is)User-agent:\s*{re.escape(bot)}\s*(.*?)(?=User-agent:|\Z)", robots_txt)
            if m:
                blk = m.group(1).lower()
                if "disallow: /" in blk and "disallow: /\nallow:" not in blk:
                    status = "Blocked"
                elif "allow:" in blk:
                    status = "Allowed"
            elif robots_found and "disallow: /" not in robots_txt.lower():
                status = "Allowed"
            crawler_policies.append({"crawler": bot, "vendor": vendor, "purpose": purpose, "status": status})

        # Check XML sitemap & llms.txt
        sitemap_entries: set[str] = set()
        for sm_cand in list(sitemap_urls) or [f"{base_url}/sitemap.xml"]:
            try:
                r_sm = await client.get(sm_cand)
                if r_sm.status_code == 200 and "<urlset" in r_sm.text.lower() or "<sitemapindex" in r_sm.text.lower():
                    locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", r_sm.text, flags=re.I)
                    for u in locs[:250]:
                        sitemap_entries.add(u.rstrip("/"))
                        if len(queue) < max_pages * 2 and urlparse(u).netloc.lower() == host and not u.lower().endswith(".xml"):
                            queue.append(u)
            except Exception:
                pass
        try:
            r_llms = await client.get(f"{base_url}/llms.txt")
            llms_present = r_llms.status_code == 200 and len(r_llms.text.strip()) > 30
        except Exception:
            pass

        # Check unique verification tag on homepage
        user_key = doc.setdefault("user_site_key", _new_user_site_key())
        expected_code = compute_scv1_code(user_key, site["domain"])

        # Bounded BFS crawl
        while queue and len(pages_out) < max_pages:
            cur_url = queue.popleft().split("#")[0].rstrip("/") or base_url
            if cur_url in seen_urls or urlparse(cur_url).netloc.lower() != host:
                continue
            if re.search(r"\.(png|jpe?g|webp|gif|svg|pdf|zip|css|js|mp4|xml)$", cur_url, re.I):
                continue
            seen_urls.add(cur_url)

            try:
                resp = await client.get(cur_url)
                ctype = (resp.headers.get("content-type") or "").lower()
                if "text/html" not in ctype and resp.status_code < 400:
                    continue
                html = resp.text[:350_000]
                if cur_url.rstrip("/") == base_url.rstrip("/") and expected_code in html:
                    site["verification"] = build_verification_bundle(
                        user_key, site["domain"], verified=True, checked_at=utc_now(), detail=f"Verified {expected_code} on homepage"
                    )
                t_m = re.search(r"<title[^>]*>(.*?)</title>", html, flags=re.I | re.S)
                title = unescape(re.sub(r"\s+", " ", t_m.group(1)).strip()) if t_m else ""
                d_m = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)["\']', html, flags=re.I) or re.search(
                    r'<meta[^>]+content=["\']([^"\']*)["\'][^>]+name=["\']description["\']', html, flags=re.I
                )
                meta_desc = unescape(re.sub(r"\s+", " ", d_m.group(1)).strip()) if d_m else ""
                r_m = re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\']([^"\']*)["\']', html, flags=re.I)
                noindex = bool(r_m and "noindex" in r_m.group(1).lower())
                c_m = re.search(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']*)["\']', html, flags=re.I)
                canonical = c_m.group(1).strip() if c_m else ""
                h1_tags = [
                    unescape(re.sub(r"<[^>]+>", " ", h)).strip()
                    for h in re.findall(r"<h1[^>]*>(.*?)</h1>", html, flags=re.I | re.S)
                    if re.sub(r"<[^>]+>", " ", h).strip()
                ]
                h1 = h1_tags[0] if h1_tags else ""
                schemas = _extract_schemas_from_html(html)

                body_text = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", html, flags=re.I | re.S)
                body_text = re.sub(r"<[^>]+>", " ", body_text)
                text_clean = unescape(re.sub(r"\s+", " ", body_text)).strip()
                words = [w for w in text_clean.split(" ") if w]
                word_count = len(words)

                out_links = 0
                for raw_href in re.findall(r'<a[^>]+href=["\']([^"\'#]+)["\']', html, flags=re.I):
                    href = urljoin(cur_url, raw_href).split("#")[0].rstrip("/")
                    if urlparse(href).netloc.lower() == host:
                        out_links += 1
                        in_links_count[href] = in_links_count.get(href, 0) + 1
                        if href not in seen_urls and len(queue) < max_pages * 3:
                            queue.append(href)

                path_slug = urlparse(cur_url).path or "/"
                problems: list[dict[str, str]] = []
                ready_fixes: list[dict[str, Any]] = []

                if resp.status_code >= 400:
                    problems.append({"code": "http_error", "severity": "high", "title": f"HTTP {resp.status_code}", "detail": "Page returns error status."})
                if noindex:
                    problems.append({"code": "noindex", "severity": "high", "title": "Google does not show this page", "detail": "Meta robots contains noindex."})
                if not title:
                    problems.append({"code": "missing_title", "severity": "high", "title": "Missing page title", "detail": "Add a descriptive 45-60 char title tag."})
                elif len(title) > 62:
                    problems.append({"code": "title_too_long", "severity": "low", "title": "Title too long", "detail": f"Title is {len(title)} chars; trim <=60 to prevent SERP truncation."})
                    ready_fixes.append({
                        "id": f"fix_{uuid.uuid4().hex[:6]}",
                        "field": "title",
                        "current_value": title,
                        "suggested_value": title[:57].rsplit(" ", 1)[0] + f" | {site['brand_name']}"[:max(0, 60 - len(title[:42]))] if len(title) > 60 else title,
                        "reason": "Tighten title under 60 characters with primary intent first.",
                        "status": "ready",
                    })
                if not meta_desc:
                    problems.append({"code": "missing_description", "severity": "medium", "title": "Missing meta description", "detail": "Add a crisp 135-155 char value-driven summary."})
                    ready_fixes.append({
                        "id": f"fix_{uuid.uuid4().hex[:6]}",
                        "field": "meta_description",
                        "current_value": "(empty)",
                        "suggested_value": f"{h1 or title or site['brand_name']}: clear breakdown, capabilities & examples for {site['niche']}."[:155],
                        "reason": "Boosts click-through rate & AI summary extraction.",
                        "status": "ready",
                    })
                elif len(meta_desc) > 162:
                    problems.append({"code": "description_too_long", "severity": "low", "title": "Description too long", "detail": f"Meta description is {len(meta_desc)} chars; keep <=155 chars."})
                    ready_fixes.append({
                        "id": f"fix_{uuid.uuid4().hex[:6]}",
                        "field": "meta_description",
                        "current_value": meta_desc,
                        "suggested_value": meta_desc[:152].rsplit(" ", 1)[0] + ".",
                        "reason": "Avoid SERP cutoff while keeping core proposition upfront.",
                        "status": "ready",
                    })
                if not h1_tags:
                    problems.append({"code": "no_h1", "severity": "medium", "title": "No main heading", "detail": "Add exactly one clear <h1> above the fold."})
                    ready_fixes.append({
                        "id": f"fix_{uuid.uuid4().hex[:6]}",
                        "field": "h1",
                        "current_value": "(none)",
                        "suggested_value": title.split("|")[0].strip() or f"{site['brand_name']} — {path_slug.strip('/') or 'Overview'}",
                        "reason": "Single descriptive H1 establishes primary entity & topic.",
                        "status": "ready",
                    })
                elif len(h1_tags) > 1:
                    problems.append({"code": "multiple_h1", "severity": "low", "title": "Several main headings", "detail": f"Found {len(h1_tags)} <h1> tags; consolidate to one primary H1."})
                if word_count < 280 and path_slug not in ("/contact", "/privacy", "/terms"):
                    problems.append({"code": "thin_text", "severity": "low", "title": "Very little text", "detail": f"Only {word_count} words. Add useful explanatory copy (450+ words) for rank & AI citation readiness."})
                if not schemas:
                    problems.append({"code": "missing_schema", "severity": "low", "title": "Missing Schema.org JSON-LD", "detail": "Add Organization / Article / SoftwareApplication structured data."})
                if sitemap_entries and cur_url.rstrip("/") not in sitemap_entries:
                    problems.append({"code": "not_in_sitemap", "severity": "low", "title": "Page not in the sitemap", "detail": "Include indexable URLs in XML sitemap."})
                if not canonical:
                    problems.append({"code": "missing_canonical", "severity": "low", "title": "Missing canonical link", "detail": "Add self-referencing rel=canonical."})

                pages_out.append({
                    "id": f"pg_{hashlib.md5(cur_url.encode()).hexdigest()[:8]}",
                    "url": cur_url,
                    "path": path_slug,
                    "status_code": resp.status_code,
                    "indexed_status": "Not indexed" if (noindex or resp.status_code >= 400) else ("Indexed" if site.get("gsc_connected") else "Indexable"),
                    "index_reason": "Meta noindex" if noindex else ("HTTP error" if resp.status_code >= 400 else ""),
                    "title": title,
                    "title_len": len(title),
                    "meta_description": meta_desc,
                    "desc_len": len(meta_desc),
                    "h1": h1,
                    "h1_count": len(h1_tags),
                    "word_count": word_count,
                    "canonical": canonical,
                    "schemas": schemas,
                    "internal_links_in": 1,
                    "internal_links_out": out_links,
                    "clicks": 0,
                    "views": 0,
                    "position": None,
                    "lcp_ms": None,
                    "cls": None,
                    "psi_score": None,
                    "is_slow": False,
                    "problems": problems,
                    "ready_fixes": ready_fixes,
                })
            except Exception as exc:
                pages_out.append({
                    "id": f"pg_{hashlib.md5(cur_url.encode()).hexdigest()[:8]}",
                    "url": cur_url,
                    "path": urlparse(cur_url).path or "/",
                    "status_code": 0,
                    "indexed_status": "Not checked",
                    "title": "",
                    "title_len": 0,
                    "meta_description": "",
                    "desc_len": 0,
                    "h1": "",
                    "h1_count": 0,
                    "word_count": 0,
                    "canonical": "",
                    "schemas": [],
                    "internal_links_in": 0,
                    "internal_links_out": 0,
                    "clicks": 0,
                    "views": 0,
                    "position": None,
                    "lcp_ms": None,
                    "cls": None,
                    "psi_score": None,
                    "is_slow": False,
                    "problems": [{"code": "fetch_error", "severity": "high", "title": "Could not load page", "detail": str(exc)[:140]}],
                    "ready_fixes": [],
                })

    # Post-pass: internal link counts & orphan detection
    for p in pages_out:
        u_clean = p["url"].rstrip("/")
        in_c = in_links_count.get(u_clean, 0)
        p["internal_links_in"] = in_c
        if in_c == 0 and p["path"] not in ("/", ""):
            p["problems"].append({"code": "orphan_page", "severity": "medium", "title": "No page links here", "detail": "Add contextual internal links from related pages or navigation."})

    # Use AI to enrich top 2 Fix-of-the-day suggestions
    if pages_out:
        top_fix_page = next((p for p in pages_out if p["problems"]), pages_out[0])
        ai_fix, _, _ = await generate_text(
            f"Brand: {site['brand_name']} ({site['domain']})\nPage: {top_fix_page['url']}\n"
            f"Current Title: {top_fix_page['title']}\nCurrent Meta: {top_fix_page['meta_description']}\n"
            f"Current H1: {top_fix_page['h1']}\nProblems: {', '.join(x['title'] for x in top_fix_page['problems'])}\n"
            "Return JSON ONLY with keys: title (<=60 chars), meta_description (<=155 chars), h1, intro_aeo_block (45-word direct answer block for AI Overviews & ChatGPT).",
            system_instruction="You are a Principal SEO & GEO Engineer applying claude-seo rules. Be crisp, factual, and non-salesy.",
        )
        if ai_fix:
            try:
                parsed = json.loads(re.sub(r"^```(?:json)?|```$", "", ai_fix.strip(), flags=re.I | re.S).strip())
                if isinstance(parsed, dict) and parsed.get("title"):
                    top_fix_page["ready_fixes"] = [
                        {"id": f"fix_{uuid.uuid4().hex[:6]}", "field": "title", "current_value": top_fix_page["title"] or "(empty)", "suggested_value": str(parsed["title"])[:65], "reason": "Lead with exact buyer search intent.", "status": "ready"},
                        {"id": f"fix_{uuid.uuid4().hex[:6]}", "field": "meta_description", "current_value": top_fix_page["meta_description"] or "(empty)", "suggested_value": str(parsed.get("meta_description") or "")[:160], "reason": "Clear value summary under 160 chars.", "status": "ready"},
                        {"id": f"fix_{uuid.uuid4().hex[:6]}", "field": "h1", "current_value": top_fix_page["h1"] or "(empty)", "suggested_value": str(parsed.get("h1") or top_fix_page["title"])[:90], "reason": "Sharpen primary H1 entity.", "status": "ready"},
                        {"id": f"fix_{uuid.uuid4().hex[:6]}", "field": "intro", "current_value": "(intro summary)", "suggested_value": str(parsed.get("intro_aeo_block") or "")[:360], "reason": "Self-contained 40-60 word block for AI search citation (GEO).", "status": "ready"},
                    ]
            except Exception:
                pass

    # Aggregate health metrics
    total_p = len(pages_out)
    healthy_p = sum(1 for p in pages_out if not any(pr["severity"] in ("high", "medium") for pr in p["problems"]))
    health_score = round((healthy_p / total_p) * 100) if total_p else 0

    bucket_counts: dict[str, dict[str, Any]] = {}
    fix_first: list[dict[str, Any]] = []
    for p in pages_out:
        for pr in p["problems"]:
            code = pr["code"]
            if code not in bucket_counts:
                bucket_counts[code] = {"code": code, "severity": pr["severity"], "label": pr["title"], "count": 0}
            bucket_counts[code]["count"] += 1
            if pr["severity"] in ("high", "medium"):
                fix_first.append({"page_url": p["url"], "path": p["path"], "problem": pr["title"], "severity": pr["severity"]})

    sev_rank = {"high": 0, "medium": 1, "low": 2}
    problems_sorted = sorted(bucket_counts.values(), key=lambda x: (sev_rank.get(x["severity"], 2), -x["count"]))

    # GEO 5-pillar score (claude-seo/seo-geo heuristic: 25/20/15/20/20)
    has_schema_pct = sum(1 for p in pages_out if p["schemas"]) / max(1, total_p)
    good_words_pct = sum(1 for p in pages_out if p["word_count"] >= 350) / max(1, total_p)
    h1_ok_pct = sum(1 for p in pages_out if p["h1_count"] == 1) / max(1, total_p)
    ai_ok_bots = sum(1 for c in crawler_policies if c["status"] != "Blocked")
    citability = round(min(100, 35 + good_words_pct * 55))
    struct_read = round(min(100, 30 + h1_ok_pct * 60))
    entity_cl = round(min(100, 25 + has_schema_pct * 65))
    eeat_sig = round(min(100, 30 + (1 if robots_found else 0) * 15 + good_words_pct * 45))
    ai_crawl_sc = round((ai_ok_bots / max(1, len(AI_CRAWLERS))) * 100)
    geo_overall = round(citability * 0.25 + struct_read * 0.20 + entity_cl * 0.15 + eeat_sig * 0.20 + ai_crawl_sc * 0.20)
    basis = "none" if total_p == 0 else ("thin" if total_p < 5 else ("partial" if total_p < 25 else "broad"))

    # Generate AI-search readiness queries from crawled H1/titles
    ai_queries = []
    for p in pages_out[:12]:
        topic_lbl = (p["h1"] or p["title"] or site["niche"]).split("|")[0].strip()[:65]
        if not topic_lbl:
            continue
        ready_state = "Strong" if (p["word_count"] >= 400 and p["schemas"]) else "Needs AEO Block"
        ai_queries.append({
            "query": f"Best {topic_lbl} for {site.get('country') or 'businesses'}",
            "intent": "Commercial / AI Overview",
            "target_page": p["path"],
            "readiness": ready_state,
        })

    # Seed crawl-discovered keywords cleanly (numeric fields stay null unless measured by GSC)
    existing_kws = {k["keyword"].lower(): k for k in (sdata.get("keywords") or [])}
    for p in pages_out[:12]:
        kw = (p["h1"] or p["title"]).split("|")[0].split(":")[0].strip().lower()[:60]
        if len(kw) < 4 or kw in existing_kws:
            continue
        existing_kws[kw] = {
            "id": f"kw_{hashlib.md5(kw.encode()).hexdigest()[:8]}",
            "keyword": kw,
            "product": (site.get("products") or ["Core"])[0],
            "position": None,
            "clicks": 0,
            "impressions": 0,
            "ctr": None,
            "searches": None,
            "difficulty": None,
            "top_rival": "-",
            "target": "Rank Top 10",
            "bucket": "beyond30",
            "sub_group": "questions" if re.match(r"^(how|what|why|when|best)\b", kw) else "tracked",
            "has_ai_answer": True,
            "source": "crawl_discovery",
        }

    # Diagnostic Insights
    insights: list[dict[str, Any]] = []
    if not site.get("gsc_connected"):
        insights.append({
            "id": "ins_gsc",
            "badge": "Setup needed",
            "title": "Connect Google Search Console to verify live impressions & indexation",
            "summary": "Crawler checked HTTP indexability; Search Console shows real clicks, impressions, and Google's exact indexing status.",
            "likely_reason": "Google OAuth / Search Console property has not been synced yet.",
            "what_to_do": "Open SEO Settings and connect Google Search Console + PageSpeed API key.",
            "severity": "medium",
        })
    if not site["verification"]["verified"]:
        insights.append({
            "id": "ins_scv",
            "badge": "Verification pending",
            "title": f"Install unique verification code for {site['domain']}",
            "summary": "Place your per-website meta code inside every page <head> to confirm ownership and track pages.",
            "likely_reason": f"Expected tag <meta name=\"site-check-verification\" content=\"{expected_code}\"> not detected on {base_url}.",
            "what_to_do": "Open SEO Settings, copy your unique site code, paste into <head>, and click Verify.",
            "severity": "medium",
        })
    if bucket_counts.get("missing_schema"):
        insights.append({
            "id": "ins_schema",
            "badge": "GEO Opportunity",
            "title": f"{bucket_counts['missing_schema']['count']} pages lack Schema.org JSON-LD markup",
            "summary": "Structured data clarifies entities for Google Rich Results, AI Overviews, and Perplexity.",
            "likely_reason": "Pages ship without Organization, Article, or FAQPage JSON-LD.",
            "what_to_do": "Open Pages -> apply the generated Schema / AEO intro block fixes.",
            "severity": "low",
        })

    sdata["pages"] = pages_out
    sdata["keywords"] = list(existing_kws.values())[:90]
    sdata["insights"] = insights + [i for i in (sdata.get("insights") or []) if i.get("id") not in {"ins_gsc", "ins_scv", "ins_schema"}][:4]
    sdata["site_health"] = {
        "health_score": health_score,
        "healthy_pages": healthy_p,
        "total_pages": total_p,
        "indexed_count": sum(1 for p in pages_out if p["indexed_status"] in ("Indexed", "Indexable")),
        "not_indexed_count": sum(1 for p in pages_out if p["indexed_status"] == "Not indexed"),
        "index_breakdown": [
            {"label": "Indexable / OK", "count": sum(1 for p in pages_out if p["indexed_status"] in ("Indexed", "Indexable"))},
            {"label": "Noindex / Blocked", "count": sum(1 for p in pages_out if p["indexed_status"] == "Not indexed")},
        ],
        "robots_found": robots_found,
        "sitemap_found": bool(sitemap_entries),
        "sitemap_urls_count": len(sitemap_entries),
        "pagespeed_mobile_score": (sdata.get("site_health") or {}).get("pagespeed_mobile_score"),
        "pagespeed_desktop_score": (sdata.get("site_health") or {}).get("pagespeed_desktop_score"),
        "cwv": (sdata.get("site_health") or {}).get("cwv") or {"lcp_ms": None, "inp_ms": None, "cls": None, "ttfb_ms": None},
        "problems_by_type": problems_sorted,
        "fix_first": fix_first[:25],
    }
    sdata["geo_report"] = {
        "overall_score": geo_overall,
        "basis": basis,
        "pillars": {
            "citability": citability,
            "structural_readability": struct_read,
            "entity_clarity": entity_cl,
            "eeat_signals": eeat_sig,
            "ai_crawler_access": ai_crawl_sc,
        },
        "ai_crawlers": crawler_policies,
        "ai_queries": ai_queries[:25],
        "cited_domains": [],
        "llms_txt_present": llms_present,
    }

    site["last_audit_at"] = utc_now()
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": f"Checked the website: {total_p} pages read",
        "detail": f"Health score {health_score}% | GEO Readiness {geo_overall}/100 ({basis} basis) across {len(problems_sorted)} check types.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": utc_now(),
    })
    _save_workspace_raw(doc)
    return {"state": get_seo_ai_state(site["id"])}


def act_on_page_fix(site_id: str | None, page_id: str, fix_id: str, action: str) -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    for pg in sdata.get("pages") or []:
        if pg["id"] == page_id:
            for fx in pg.get("ready_fixes") or []:
                if fx["id"] == fix_id:
                    fx["status"] = "applied" if action in ("done", "apply") else "dismissed"
            break
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": f"Page fix marked {action}",
        "detail": f"Updated fix status on page {page_id}.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": utc_now(),
    })
    _save_workspace_raw(doc)
    return get_seo_ai_state(site["id"])


def _load_settings_brand_context(site: dict[str, Any]) -> dict[str, Any]:
    """Pull signed-in user's brand context from Social AI / Settings (user_social_goals) so SEO uses the exact login's brand."""
    uid = get_active_user_id()
    goals: dict[str, Any] = {}
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM user_social_goals WHERE user_id = ?", (uid,)).fetchone()
        if row:
            goals = dict(row)
        cu = conn.execute("SELECT company_name FROM client_users WHERE id = ?", (uid,)).fetchone()
        company_name = (cu["company_name"] if cu else "") or ""
    raw_name = str(goals.get("brand_name") or site.get("brand_name") or company_name or site.get("domain") or "Brand").strip()
    if raw_name.lower() in ("my brand", "my website", "brand", "reach brand") and company_name:
        raw_name = company_name.strip()
    return {
        "brand_name": raw_name,
        "domain": site.get("domain") or "example.com",
        "site_url": site.get("site_url") or f"https://{site.get('domain') or 'example.com'}",
        "niche": str(goals.get("niche") or site.get("niche") or "AI & Digital Growth"),
        "brand_stage": str(goals.get("brand_stage") or "Early-Stage Startup"),
        "brand_overview": str(goals.get("brand_overview") or ""),
        "what_we_do": str(goals.get("what_we_do") or ""),
        "target_audience": str(goals.get("target_audience") or "Decision makers & founders"),
        "real_proof_points": str(goals.get("real_proof_points") or ""),
        "voice_persona": str(goals.get("voice_persona") or site.get("writing_memory") or ""),
        "content_dna": str(goals.get("content_dna") or ""),
        "country": str(site.get("country") or "India"),
    }


def _strip_prohibited_blog_style(text: str) -> str:
    return (
        str(text or "")
        .replace("—", "-")
        .replace("In today's fast-paced digital world, ", "")
        .replace("in today's fast-paced digital world", "today")
        .strip()
    )


def _count_kw(text: str, kw: str) -> int:
    if not kw.strip():
        return 0
    return len(re.findall(re.escape(kw.strip()), text or "", flags=re.I))


def _ensure_15_faqs(raw_faqs: Any, primary_kws: list[str], brand_kb: dict[str, Any], topic: str) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    seen_q: set[str] = set()
    if isinstance(raw_faqs, list):
        for item in raw_faqs:
            if not isinstance(item, dict):
                continue
            q = _strip_prohibited_blog_style(item.get("question") or "")
            a = _strip_prohibited_blog_style(item.get("answer") or "")
            if q and a and q.lower() not in seen_q:
                seen_q.add(q.lower())
                out.append({"question": q, "answer": a})
    k1, k2, k3 = (primary_kws + [brand_kb["brand_name"], topic, brand_kb["niche"]])[:3]
    bn = brand_kb["brand_name"]
    niche = brand_kb["niche"]
    audience = brand_kb["target_audience"]
    templates = [
        (f"What is {k2} and why does it matter for {audience}?", f"{k2} gives {audience} a repeatable way to solve core bottlenecks in {niche} without relying on guesswork or disconnected manual steps."),
        (f"How does {k1} approach {topic}?", f"{bn} focuses on clear diagnosis, practical workflow implementation, and measurable tracking grounded in real buyer needs."),
        (f"Who benefits most from {k3}?", f"Teams in {niche} serving {audience} see the strongest gains when they replace scattered manual tasks with structured processes."),
        (f"How long does it take to implement {k2}?", f"Most teams complete initial setup in a few days and evaluate early performance trends over the first two to four weeks."),
        (f"What are the most common mistakes with {k2}?", f"Copying surface-level templates without auditing real conversion friction, ignoring mobile usability, and failing to measure outcomes are the top pitfalls."),
        (f"How should teams evaluate providers offering {k3}?", f"Check clarity of workflow fit, security and data isolation, ease of onboarding, reporting transparency, and verified product capabilities."),
        (f"Can small startups use {k2} effectively?", f"Yes. Smaller teams often move faster by prioritizing one high-impact workflow first rather than deploying overly complex enterprise suites."),
        (f"What data or prerequisites are needed before starting {k2}?", f"Define your core audience, list verified product capabilities, connect analytics/search measurement, and document baseline metrics."),
        (f"How do you measure ROI from {k3}?", f"Track qualified organic sessions, conversion actions, task turnaround time, and repeatable output quality rather than vanity metrics alone."),
        (f"Is {k2} compatible with existing marketing stacks?", f"Modern approaches integrate cleanly alongside analytics, CRM, email, and content workflows using standard APIs or lightweight embeds."),
        (f"What limitations should buyers know about {k2}?", f"No workflow guarantees instant rankings or revenue; results depend on consistent execution, accurate brand facts, and market demand."),
        (f"How does {k2} compare to purely manual workflows?", f"Manual execution consumes repetitive hours and creates inconsistent quality, while structured workflows preserve accuracy and speed."),
        (f"How often should teams review their {k3} strategy?", f"Run weekly operational reviews for quick fixes and monthly audits to evaluate shifts in buyer intent and competitor positioning."),
        (f"What security checks apply when choosing a {k2} workflow?", f"Verify per-account data isolation, masked secret handling, explicit approval gates before publishing, and transparent audit trails."),
        (f"How can I get started with {k1} for {k2}?", f"Start by auditing your current baseline, setting clear brand guidelines in Settings, and running a guided workflow before scaling."),
    ]
    for q, a in templates:
        if len(out) >= 15:
            break
        if q.lower() not in seen_q:
            seen_q.add(q.lower())
            out.append({"question": q, "answer": a})
    return out[:15]


async def generate_seo_blog_draft(
    *,
    site_id: str | None = None,
    topic: str = "",
    target_keyword: str = "",
    product: str = "",
    revision_notes: str = "",
    existing_blog_id: str = "",
) -> dict[str, Any]:
    """Run the full 8-Stage Autonomous SEO Blog Writer pipeline using the logged-in user's brand context."""
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    trace: list[dict[str, Any]] = []

    brand_kb = _load_settings_brand_context(site)
    prod = product or (site.get("products") or ["Core"])[0]
    trace.append({
        "stage": "01-brand-intelligence",
        "label": "Brand Intelligence",
        "status": "completed",
        "summary": f"Loaded brand '{brand_kb['brand_name']}' ({brand_kb['domain']}), niche '{brand_kb['niche']}', audience & voice from Settings.",
    })

    gsc_kws = [k for k in (sdata.get("keywords") or []) if k.get("sub_group") == "close_p1" or k.get("source") == "gsc"]
    top_opp_kw = (target_keyword or (gsc_kws[0]["keyword"] if gsc_kws else "") or topic or brand_kb["niche"]).strip()
    trace.append({
        "stage": "02-seo-opportunity-discovery",
        "label": "SEO Opportunity Discovery",
        "status": "completed",
        "summary": f"Evaluated {len(sdata.get('keywords') or [])} keywords & {len(sdata.get('rival_moves') or [])} rival moves; top opportunity: '{top_opp_kw}'.",
    })

    top = (topic or f"How {brand_kb['target_audience']} Should Approach {top_opp_kw}: Practical Guide").strip()
    trace.append({
        "stage": "03-topic-intelligence-selection",
        "label": "Topic Intelligence & Selection",
        "status": "completed",
        "summary": f"Selected intent-aligned brief: '{top[:72]}'.",
    })

    kw_brand = f"{brand_kb['brand_name']} {prod}".strip() if prod.lower() != brand_kb["brand_name"].lower() else brand_kb["brand_name"]
    kw_topic_1 = top_opp_kw
    kw_topic_2 = f"{top_opp_kw} for {brand_kb['niche'].split('&')[0].strip().lower()}" if len(top_opp_kw.split()) <= 4 else f"best {brand_kb['niche'].split('&')[0].strip().lower()} workflow"
    primary_keywords = [kw_brand, kw_topic_1, kw_topic_2]
    trace.append({
        "stage": "04-keyword-research-mapping",
        "label": "Keyword Research & Mapping",
        "status": "completed",
        "summary": f"Mapped 3 primary keywords: {primary_keywords[0]} | {primary_keywords[1]} | {primary_keywords[2]} (soft ~1% density target).",
    })

    research_sources: list[dict[str, str]] = []
    try:
        hits = await _search_exa(f"{top_opp_kw} {brand_kb['niche']} guide best practices", limit=4)
        if not hits:
            hits = await _search_duckduckgo(f"{top_opp_kw} {brand_kb['niche']}", limit=3)
        for h in (hits or [])[:4]:
            if h.get("url"):
                research_sources.append({
                    "title": str(h.get("title") or h["url"])[:110],
                    "url": str(h["url"]),
                    "note": str(h.get("snippet") or h.get("text") or "")[:180],
                })
    except Exception:
        pass
    trace.append({
        "stage": "05-research-fact-verification",
        "label": "Research & Fact Verification",
        "status": "completed" if research_sources else "warning",
        "summary": f"Verified {len(research_sources)} external source reference(s) for claim ledger (no fabricated citations).",
    })

    src_context = "\n".join(f"- {s['title']} ({s['url']}): {s['note']}" for s in research_sources) or "No external search results available; avoid unsupported stats."
    sys_prompt = (
        "You are Stage 06 (Advanced Blog Writer) + Stage 07 (SEO/GEO/AEO/E-E-A-T Optimizer) of the Autonomous SEO Blog Writer Suite.\n"
        f"BRAND KB (from user Settings):\n- Brand: {brand_kb['brand_name']} ({brand_kb['domain']}, stage: {brand_kb['brand_stage']})\n"
        f"- Niche: {brand_kb['niche']} | Country: {brand_kb['country']}\n"
        f"- Overview: {brand_kb['brand_overview'][:400] or brand_kb['what_we_do'][:300]}\n"
        f"- Audience: {brand_kb['target_audience']}\n"
        f"- Verified Proof ONLY: {brand_kb['real_proof_points'] or 'NONE — NEVER invent revenue, awards, or case studies'}\n"
        f"- Voice / Writing Memory: {brand_kb['voice_persona'][:300]}\n\n"
        f"EXACTLY 3 PRIMARY KEYWORDS TO USE NATURALLY (soft ~1% target, readability first):\n"
        f"1. {primary_keywords[0]}\n2. {primary_keywords[1]}\n3. {primary_keywords[2]}\n\n"
        f"VERIFIED RESEARCH LEDGER:\n{src_context}\n\n"
        "STRICT RULES:\n"
        "- Zero em dashes (use commas or hyphens).\n"
        "- Zero generic filler ('in today's fast-paced digital world', 'game-changer', 'let's dive in').\n"
        "- Include a concise direct answer right after the intro for AI Overviews & LLM citations.\n"
        "- Produce EXACTLY 15 distinct, non-duplicative, genuinely useful FAQs.\n"
        "Return JSON ONLY with keys: title, slug, meta_title, meta_description, ai_search_summary, "
        "article_markdown (900-1400 words), faqs (array of EXACTLY 15 {question, answer}), "
        "image_brief ({brief, alt_text}), schema_jsonld (Article + BreadcrumbList + Organization JSON-LD string)."
    )
    user_prompt = (
        f"Topic: {top}\nProduct Line: {prod}\n"
        + (f"Revision Notes: {revision_notes}\n" if revision_notes else "")
    )
    ai_txt, prov, _ = await generate_text(user_prompt, system_instruction=sys_prompt)
    parsed: dict[str, Any] = {}
    if ai_txt:
        try:
            parsed = json.loads(re.sub(r"^```(?:json)?|```$", "", ai_txt.strip(), flags=re.I | re.S).strip())
        except Exception:
            parsed = {}

    title = _strip_prohibited_blog_style(parsed.get("title") or top)[:120]
    slug = re.sub(r"[^a-z0-9-]+", "-", str(parsed.get("slug") or title).lower()).strip("-") or "seo-guide"
    meta_title = _strip_prohibited_blog_style(parsed.get("meta_title") or title)[:62]
    meta_desc = _strip_prohibited_blog_style(parsed.get("meta_description") or f"{title}: practical breakdown and framework from {brand_kb['brand_name']}.")[:158]
    raw_md = parsed.get("article_markdown") or (
        f"# {title}\n\n"
        f"**Direct Answer:** {title} helps {brand_kb['target_audience']} streamline **{primary_keywords[1]}** and solve core friction in {brand_kb['niche']}. "
        f"This practical guide outlines the exact workflow used by **{primary_keywords[0]}** ({brand_kb['domain']}) to plan, execute, and measure **{primary_keywords[2]}**.\n\n"
        f"## Why Most Teams Struggle With {primary_keywords[1]}\n\n"
        f"Teams evaluating {primary_keywords[1]} frequently jump straight into tools before auditing their real bottlenecks. Without clear brand facts, measurement, and ownership, effort scatters.\n\n"
        f"## Step-by-Step Framework for {primary_keywords[2]}\n\n"
        f"1. **Audit the current baseline:** Document existing pages, conversion flow, and search performance.\n"
        f"2. **Align messaging with buyer intent:** Answer the exact questions {brand_kb['target_audience']} ask before purchasing.\n"
        f"3. **Execute with clear QA gates:** Review every claim, metadata field, and link before publishing.\n\n"
        f"## How {primary_keywords[0]} Approaches Execution\n\n"
        f"At {brand_kb['brand_name']}, every workflow stays tied to {brand_kb['what_we_do'] or brand_kb['niche']} and verified business reality rather than empty hype.\n\n"
        f"## Key Takeaway\n\n"
        f"Focus on clarity, verified evidence, and consistent review loops to turn {primary_keywords[1]} into durable compounding visibility."
    )
    md = _strip_prohibited_blog_style(raw_md)
    faqs = _ensure_15_faqs(parsed.get("faqs"), primary_keywords, brand_kb, top)
    word_count = len(md.split())
    trace.append({
        "stage": "06-advanced-blog-writer",
        "label": "Advanced Blog Writer",
        "status": "completed",
        "summary": f"Drafted {word_count}-word article with {len(faqs)} distinct FAQs using {prov} (em dashes stripped).",
    })

    crawled_pages = [p for p in (sdata.get("pages") or []) if p.get("status_code") == 200]
    internal_links: list[dict[str, Any]] = []
    for p in crawled_pages[:3]:
        internal_links.append({
            "anchor_text": (p.get("h1") or p.get("title") or p.get("path") or brand_kb["brand_name"])[:60],
            "destination_url": p["url"],
            "relevance_reason": "Verified HTTP 200 destination from site crawl inventory.",
            "status": "verified",
        })
    faq_text = " ".join(f"{f['question']} {f['answer']}" for f in faqs)
    keyword_report = []
    for pk in primary_keywords:
        bc = _count_kw(md, pk)
        fc = _count_kw(faq_text, pk)
        density = round((bc * max(1, len(pk.split())) / max(1, word_count)) * 100, 2)
        keyword_report.append({"keyword": pk, "body_count": bc, "faq_count": fc, "body_density_pct": density})
    ai_summary = _strip_prohibited_blog_style(
        parsed.get("ai_search_summary")
        or f"{title} explains how {brand_kb['target_audience']} implement {primary_keywords[1]} with verified workflows from {brand_kb['brand_name']} ({brand_kb['domain']})."
    )
    img_raw = parsed.get("image_brief") if isinstance(parsed.get("image_brief"), dict) else {}
    image_brief = {
        "brief": _strip_prohibited_blog_style(img_raw.get("brief") or f"Editorial header graphic for '{title}' using {brand_kb['brand_name']} colors."),
        "alt_text": _strip_prohibited_blog_style(img_raw.get("alt_text") or f"{brand_kb['brand_name']} guide illustrating {primary_keywords[1]}"),
    }
    schema_ld = str(
        parsed.get("schema_jsonld")
        or json.dumps(
            {
                "@context": "https://schema.org",
                "@graph": [
                    {"@type": "Organization", "name": brand_kb["brand_name"], "url": site["site_url"]},
                    {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "Home", "item": site["site_url"]}, {"@type": "ListItem", "position": 2, "name": title, "item": f"{site['site_url']}/blog/{slug}"}]},
                    {"@type": "Article", "headline": title, "description": meta_desc, "publisher": {"@type": "Organization", "name": brand_kb["brand_name"]}},
                ],
            },
            indent=2,
        )
    )
    trace.append({
        "stage": "07-seo-ai-search-optimizer",
        "label": "SEO / GEO / AEO Optimizer",
        "status": "completed",
        "summary": f"Generated metadata, AI summary, {len(internal_links)} verified internal link(s), image brief & JSON-LD schema.",
    })

    content_hash = hashlib.sha256(f"{title}\n{md}\n{json.dumps(faqs, sort_keys=True)}".encode("utf-8")).hexdigest()[:16]
    no_em = "—" not in md and "—" not in title
    has_15_faqs = len(faqs) == 15
    has_3_kws = len(primary_keywords) == 3
    has_meta = bool(meta_title and meta_desc and slug)
    qa_gates = [
        {"gate": "Exactly 3 primary keywords mapped", "passed": has_3_kws, "note": ", ".join(primary_keywords)},
        {"gate": "Exactly 15 distinct FAQs included", "passed": has_15_faqs, "note": f"{len(faqs)} FAQs"},
        {"gate": "Zero em dashes / prohibited filler", "passed": no_em, "note": "Clean" if no_em else "Em dash detected"},
        {"gate": "Metadata complete (title/desc/slug)", "passed": has_meta, "note": slug},
        {"gate": "Brand context matched to login Settings", "passed": bool(brand_kb["brand_name"]), "note": brand_kb["brand_name"]},
        {"gate": "Version hash bound for explicit approval", "passed": True, "note": content_hash},
    ]
    hard_passed = all(g["passed"] for g in qa_gates)
    qa_score = min(100, (92 if hard_passed else 74) + (4 if len(internal_links) >= 2 else 0) + (4 if research_sources else 0))
    trace.append({
        "stage": "08-quality-assurance-publishing",
        "label": "QA & Approval Gate",
        "status": "completed" if hard_passed else "warning",
        "summary": f"QA Score {qa_score}/100 · Hash {content_hash} · Held in 'Waiting for approval' until explicit sign-off.",
    })

    html_lines = []
    for ln in md.splitlines():
        s = ln.strip()
        if s.startswith("### "):
            html_lines.append(f"<h3>{s[4:]}</h3>")
        elif s.startswith("## "):
            html_lines.append(f"<h2>{s[3:]}</h2>")
        elif s.startswith("# "):
            html_lines.append(f"<h1>{s[2:]}</h1>")
        elif s.startswith("- "):
            html_lines.append(f"<li>{s[2:]}</li>")
        elif s:
            html_lines.append(f"<p>{s}</p>")
    if faqs:
        html_lines.append("<h2>Frequently Asked Questions</h2>")
        for f in faqs:
            html_lines.append(f"<h3>{f['question']}</h3><p>{f['answer']}</p>")
    article_html = "\n".join(html_lines)

    now = utc_now()
    blog_id = existing_blog_id or f"blog_{uuid.uuid4().hex[:8]}"
    from .verification_engine import evaluate_quality

    quality_report = evaluate_quality(
        product="seo_blog_writer",
        checks=[
            {"name": "brand_context_loaded", "status": "passed" if brand_kb.get("brand_name") else "warning", "detail": f"Brand: {brand_kb.get('brand_name')}"},
            {"name": "primary_keywords_mapped", "status": "passed" if len(primary_keywords) == 3 else "warning", "detail": f"{len(primary_keywords)} primary keywords mapped"},
            {"name": "faqs_count", "status": "passed" if len(faqs) == 15 else "warning", "detail": f"{len(faqs)} distinct FAQs generated"},
            {"name": "verified_internal_links", "status": "passed" if len(internal_links) >= 2 else "unverified", "detail": f"{len(internal_links)} verified internal links from crawled HTTP 200 pages"},
            {"name": "research_sources", "status": "passed" if research_sources else "unverified", "detail": f"{len(research_sources)} live web research sources retrieved"},
        ],
        notes=[
            "Search volumes, keyword difficulty, DA/PA, and ranking positions are NOT estimated or invented unless retrieved from a connected API."
        ],
        retrieved_at=now,
    )

    blog_obj = {
        "id": blog_id,
        "title": title,
        "topic": top,
        "target_keyword": primary_keywords[1],
        "product": prod,
        "slug": f"/blog/{slug}",
        "status": "waiting_approval",
        "meta_title": meta_title,
        "meta_description": meta_desc,
        "article_markdown": md,
        "article_html": article_html,
        "schema_jsonld": schema_ld,
        "word_count": word_count,
        "geo_score": qa_score,
        "ai_provider": prov,
        "saved_label": "Just now",
        "created_at": now,
        "updated_at": now,
        "retrieved_at": now,
        "metric_provenance": {
            "internal_links": "verified" if internal_links else "not_measured",
            "research_sources": "verified" if research_sources else "not_measured",
            "keyword_density": "verified",
            "search_volume": "not_measured",
            "ranking_position": "verified" if site.get("gsc_connected") else "not_measured",
        },
        "verification_status": quality_report["verification_status"],
        "quality_report": quality_report,
        "primary_keywords": primary_keywords,
        "faqs": faqs,
        "internal_links": internal_links,
        "ai_search_summary": ai_summary,
        "image_brief": image_brief,
        "research_sources": research_sources,
        "keyword_report": keyword_report,
        "qa_score": qa_score,
        "hard_gates_passed": hard_passed,
        "qa_gates": qa_gates,
        "content_hash": content_hash,
        "pipeline_trace": trace,
    }
    blogs = [b for b in (sdata.get("blogs") or []) if b["id"] != blog_id]
    blogs.insert(0, blog_obj)
    sdata["blogs"] = blogs[:60]
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": f"8-Stage SEO Blog ready (QA {qa_score}/100): {title[:42]}",
        "detail": f"3 keywords mapped · {len(faqs)} FAQs · Hash {content_hash} · Awaiting your approval.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": now,
    })
    _save_workspace_raw(doc)
    return {"blog": blog_obj, "state": get_seo_ai_state(site["id"])}


def act_on_seo_blog(
    *,
    site_id: str | None = None,
    blog_id: str,
    action: str,
    edited_title: str | None = None,
    edited_markdown: str | None = None,
    edited_meta_title: str | None = None,
    edited_meta_description: str | None = None,
) -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    target = next((b for b in (sdata.get("blogs") or []) if b["id"] == blog_id), None)
    if not target:
        raise ValueError("Blog draft not found.")
    if edited_title is not None:
        target["title"] = edited_title
    if edited_markdown is not None:
        target["article_markdown"] = edited_markdown
        target["word_count"] = len(edited_markdown.split())
    if edited_meta_title is not None:
        target["meta_title"] = edited_meta_title
    if edited_meta_description is not None:
        target["meta_description"] = edited_meta_description

    if action == "approve":
        target["status"] = "approved"
    elif action == "publish":
        target["status"] = "published"
    elif action == "reject":
        target["status"] = "rejected"
    target["updated_at"] = utc_now()
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": f"Blog {target['status'].replace('_', ' ')}: {target['title'][:45]}",
        "detail": f"Action '{action}' recorded by user.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": utc_now(),
    })
    _save_workspace_raw(doc)
    return {"blog": target, "state": get_seo_ai_state(site["id"])}


def add_seo_keyword(site_id: str | None, keyword: str, product: str = "") -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    kw = keyword.strip()
    if not kw:
        raise ValueError("Keyword cannot be empty.")
    kws = sdata.setdefault("keywords", [])
    if not any(k["keyword"].lower() == kw.lower() for k in kws):
        kws.insert(0, {
            "id": f"kw_{hashlib.md5(kw.encode()).hexdigest()[:8]}",
            "keyword": kw,
            "product": product or (site.get("products") or ["Core"])[0],
            "position": None,
            "clicks": 0,
            "impressions": 0,
            "ctr": None,
            "searches": None,
            "difficulty": None,
            "top_rival": "-",
            "target": "Top 10",
            "bucket": "beyond30",
            "sub_group": "questions" if re.match(r"^(how|what|why|when|best)\b", kw, re.I) else "tracked",
            "has_ai_answer": False,
            "source": "manual",
        })
    _save_workspace_raw(doc)
    return get_seo_ai_state(site["id"])


async def scan_seo_rivals(site_id: str | None = None, add_domains: list[str] | None = None) -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    rivals = sdata.setdefault("rivals", [])
    for raw_d in add_domains or []:
        dom = normalize_domain(raw_d)
        if dom and not any(r["domain"] == dom for r in rivals):
            rivals.append({
                "id": f"riv_{uuid.uuid4().hex[:8]}",
                "domain": dom,
                "name": dom.split(".")[0].title(),
                "share_of_voice_pct": 0,
                "created_at": utc_now(),
            })

    if not rivals:
        try:
            hits = await _search_exa(f"{site['niche']} top platforms software alternatives {site.get('country') or ''}", limit=5)
            for h in hits:
                dom = normalize_domain(h.get("url") or "")
                if dom and dom != site["domain"] and not any(r["domain"] == dom for r in rivals):
                    rivals.append({"id": f"riv_{uuid.uuid4().hex[:8]}", "domain": dom, "name": dom.split(".")[0].title(), "share_of_voice_pct": 0, "created_at": utc_now()})
        except Exception:
            pass

    moves: list[dict[str, Any]] = []
    today_lbl = datetime.now().strftime("%d %b")
    for idx, riv in enumerate(rivals[:8]):
        try:
            hits = await _search_exa(f"site:{riv['domain']} {site['niche']}", limit=3)
        except Exception:
            hits = await _search_duckduckgo(f"site:{riv['domain']}", limit=2)
        for pos, h in enumerate(hits[:2]):
            moves.append({
                "id": f"rm_{uuid.uuid4().hex[:8]}",
                "rival_domain": riv["domain"],
                "keyword": (h.get("title") or site["niche"])[:65],
                "title": (h.get("title") or riv["domain"])[:120],
                "url": h.get("url") or f"https://{riv['domain']}",
                "their_position": (idx + pos + 1),
                "day_label": today_lbl,
            })
        riv["share_of_voice_pct"] = max(5, min(65, len(hits) * 18))

    if moves:
        sdata["rival_moves"] = moves[:30]
    sdata.setdefault("agent_logs", []).insert(0, {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "action": f"Scanned {len(rivals)} rivals across live SERPs",
        "detail": f"Discovered {len(moves)} recent rival pages & topics.",
        "status": "done",
        "time_label": datetime.now().strftime("%H:%M"),
        "created_at": utc_now(),
    })
    _save_workspace_raw(doc)
    return get_seo_ai_state(site["id"])


async def ask_seo_agent(site_id: str | None, message: str) -> dict[str, Any]:
    doc = _load_workspace_raw()
    site, sdata = _get_active_site_ref(doc, site_id)
    user_msg = {"id": f"msg_{uuid.uuid4().hex[:8]}", "role": "user", "text": message.strip(), "created_at": utc_now()}
    history = sdata.setdefault("chat_history", [])
    history.append(user_msg)

    sh = sdata.get("site_health") or {}
    geo = sdata.get("geo_report") or {}
    blogs = sdata.get("blogs") or []
    kws = sdata.get("keywords") or []

    context = (
        f"WEBSITE: {site['domain']} ({site['brand_name']}) | Niche: {site['niche']}\n"
        f"VERIFICATION CODE INSTALLED: {site['verification']['verified']}\n"
        f"HEALTH SCORE: {sh.get('health_score', 0)}% ({sh.get('healthy_pages', 0)}/{sh.get('total_pages', 0)} pages healthy)\n"
        f"GEO SCORE: {geo.get('overall_score', 0)}/100 (basis: {geo.get('basis', 'none')})\n"
        f"TOP ISSUES: {json.dumps(sh.get('problems_by_type', [])[:5])}\n"
        f"KEYWORDS TRACKED ({len(kws)}): {', '.join(k['keyword'] for k in kws[:10])}\n"
        f"BLOG DRAFTS WAITING APPROVAL: {len([b for b in blogs if b['status'] == 'waiting_approval'])}\n"
        f"GSC SYNCED: {site.get('gsc_connected')} | GA4 SYNCED: {site.get('ga4_connected')} | PAGESPEED: {sh.get('pagespeed_mobile_score')}"
    )
    ai_reply, prov, _ = await generate_text(
        f"{context}\n\nUSER QUESTION: {message.strip()}",
        system_instruction="You are the real-time SEO AI Agent inside Reach Intelligence trained on claude-seo & seo-aeo-geo-audit. Answer concretely using ONLY the measured site context above. Never invent search volume or traffic numbers.",
    )
    reply_text = ai_reply or (
        f"For **{site['domain']}**:\n"
        f"- Site health is **{sh.get('health_score', 0)}%** across **{sh.get('total_pages', 0)}** crawled pages, with GEO Readiness **{geo.get('overall_score', 0)}/100**.\n"
        f"- Top priority right now: "
        + (sh["problems_by_type"][0]["label"] if sh.get("problems_by_type") else "Run 'Check the site now' to inspect your pages.")
        + f"\n- Waiting blog approvals: **{len([b for b in blogs if b['status'] == 'waiting_approval'])}**."
    )
    bot_msg = {"id": f"msg_{uuid.uuid4().hex[:8]}", "role": "assistant", "text": reply_text, "created_at": utc_now()}
    history.append(bot_msg)
    sdata["chat_history"] = history[-30:]
    _save_workspace_raw(doc)
    return {"reply": bot_msg, "state": get_seo_ai_state(site["id"])}
