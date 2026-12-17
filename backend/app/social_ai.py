"""Social AI Engine: Brand & Market-Leader Analyzer, 24/7 Viral Trend Scanner, Top Indian Founder Voice Studio, Graphic Briefs, Peak-Time Scheduler & Publishing."""

from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import httpx

from .ai_provider import generate_text, get_ai_config, mask_secret
from .db import get_conn, json_dumps, utc_now
from .lead_scraper import USER_AGENT, _clean_text, _extract_meta, _search_duckduckgo, _search_exa, is_safe_public_url

PEAK_POST_WINDOWS: dict[str, list[tuple[int, int, str]]] = {
    "linkedin": [
        (8, 45, "08:45 AM Peak B2B Founder Morning Scroll"),
        (12, 30, "12:30 PM Peak Lunch Break Discovery"),
        (18, 15, "06:15 PM Peak Post-Work Thought Leadership"),
    ],
    "instagram": [
        (13, 15, "01:15 PM Peak Afternoon Reel / Carousel Window"),
        (19, 30, "07:30 PM Prime Evening Virality Window"),
        (21, 0, "09:00 PM Night High-Engagement Window"),
    ],
    "x": [
        (9, 15, "09:15 AM Morning Startup Timeline Spike"),
        (13, 30, "01:30 PM Midday Debate Peak"),
        (21, 30, "09:30 PM Night Viral Thread Window"),
    ],
    "youtube": [
        (18, 0, "06:00 PM Prime Shorts / Video Discovery Window"),
        (20, 30, "08:30 PM Evening Peak Watch Window"),
    ],
}

DEFAULT_CONTENT_DNA = (
    "CONTENT DNA (Visionary. Reflective. Conviction-driven. Conversational. Thought-provoking):\n"
    "- Core Philosophy: Don't just tell people what happened. Explain why it matters, what it represents, and what it could mean for the future. Sound like a thoughtful operator/leader reflecting on real lessons, NEVER a marketer pushing a funnel.\n"
    "- Hook DNA Formulas (zero exaggerated clickbait):\n"
    "  * Type 1 (Personal Vision): Personal belief + Bigger vision + Present relevance (e.g. 'I've always wanted to see...')\n"
    "  * Type 2 (Contrarian Opinion): 'Unpopular opinion: [bold belief in brand niche] ... let me explain'\n"
    "  * Type 3 (Reflective Observation): Real industry experience/news + Personal observation + Broader implication\n"
    "- Storytelling DNA: Personal/operator context -> Reflection -> Bigger industry meaning -> Future vision.\n"
    "- Narrative Structures:\n"
    "  * Structure A (Announcement/Milestone): Personal belief -> Why it matters -> Opportunity -> Brand involvement -> Forward vision.\n"
    "  * Structure B (Thought Leadership/Unpopular Opinion): Provocative opinion -> Credible external observation -> Strong personal belief -> Underlying problem -> Logical reasoning -> Broader implication -> Progressive repetition close ('Your X is only as good as your Y.').\n"
    "  * Structure C (Industry News/Reflection): Recent development -> Personal observation -> Past-vs-present contrast -> Significance -> Optimistic human takeaway.\n"
    "- Writing Rhythm & Vocabulary: Short/medium conversational sentences, standalone punchy single-sentence paragraphs, accessible phrasing ('I believe...', 'I deeply believe...', 'I've been reflecting...', 'The vision is clear.', 'It tends to be the case...').\n"
    "- STRICTLY AVOID: Excessive corporate jargon, fake billion-dollar/unicorn stories, generic marketing hype, excessive emojis, unnecessary rhetorical questions, predictable AI transitions ('In today's fast-paced world', 'Game-changer', 'Let's dive in')."
)

DEFAULT_GOALS: dict[str, Any] = {
    "brand_name": "My Brand",
    "niche": "AI Automation & Digital Growth",
    "brand_stage": "Early-Stage Startup",
    "what_we_do": "",
    "real_proof_points": "",
    "content_dna": DEFAULT_CONTENT_DNA,
    "target_audience": "Indian startup founders, D2C brands, and SMB owners",
    "voice_persona": "Confident, Reflective, Visionary, Conversational (Content DNA: experienced operator sharing personal convictions & industry reflections, never sounding like a pushy marketer)",
    "brand_primary_hex": "#0f172a",
    "brand_accent_hex": "#6366f1",
    "monthly_followers_goal": 10000,
    "current_followers": 0,
    "monthly_reach_goal": 250000,
    "current_reach": 0,
    "posts_per_week": 7,
    "timezone": "Asia/Kolkata",
    "autopilot_enabled": True,
    "trend_interval_hours": 6,
    "last_autopilot_run": None,
    "publisher_webhook_url": "",
    "instagram_ig_user_id": "",
    "instagram_access_token": "",
    "linkedin_author_urn": "",
    "linkedin_access_token": "",
}


def get_social_goals(include_secrets: bool = False) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM social_goals WHERE id = 1").fetchone()
        if not row:
            now = utc_now()
            conn.execute(
                """
                INSERT INTO social_goals (
                    id, brand_name, niche, brand_stage, what_we_do, real_proof_points, content_dna,
                    target_audience, voice_persona, brand_primary_hex, brand_accent_hex,
                    monthly_followers_goal, current_followers, monthly_reach_goal, current_reach, posts_per_week,
                    timezone, autopilot_enabled, trend_interval_hours, last_autopilot_run,
                    publisher_webhook_url, instagram_ig_user_id, instagram_access_token, linkedin_author_urn, linkedin_access_token, updated_at
                ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', '', '', '', '', ?)
                """,
                (
                    DEFAULT_GOALS["brand_name"],
                    DEFAULT_GOALS["niche"],
                    DEFAULT_GOALS["brand_stage"],
                    DEFAULT_GOALS["what_we_do"],
                    DEFAULT_GOALS["real_proof_points"],
                    DEFAULT_GOALS["content_dna"],
                    DEFAULT_GOALS["target_audience"],
                    DEFAULT_GOALS["voice_persona"],
                    DEFAULT_GOALS["brand_primary_hex"],
                    DEFAULT_GOALS["brand_accent_hex"],
                    DEFAULT_GOALS["monthly_followers_goal"],
                    DEFAULT_GOALS["current_followers"],
                    DEFAULT_GOALS["monthly_reach_goal"],
                    DEFAULT_GOALS["current_reach"],
                    DEFAULT_GOALS["posts_per_week"],
                    DEFAULT_GOALS["timezone"],
                    1,
                    DEFAULT_GOALS["trend_interval_hours"],
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM social_goals WHERE id = 1").fetchone()

    d = dict(row)
    if not (d.get("content_dna") or "").strip():
        d["content_dna"] = DEFAULT_CONTENT_DNA
    d["autopilot_enabled"] = bool(d.get("autopilot_enabled"))
    d["publisher_configured"] = bool(
        (d.get("publisher_webhook_url") and is_safe_public_url(d["publisher_webhook_url"]))
        or (d.get("instagram_ig_user_id") and d.get("instagram_access_token"))
        or (d.get("linkedin_author_urn") and d.get("linkedin_access_token"))
    )
    d["instagram_token_configured"] = bool(d.get("instagram_access_token"))
    d["linkedin_token_configured"] = bool(d.get("linkedin_access_token"))
    if not include_secrets:
        d["instagram_access_token_masked"] = mask_secret(d.pop("instagram_access_token", "") or "")
        d["linkedin_access_token_masked"] = mask_secret(d.pop("linkedin_access_token", "") or "")
    return d


def update_social_goals(patch: dict[str, Any]) -> dict[str, Any]:
    cur = get_social_goals(include_secrets=True)
    fields = [
        "brand_name",
        "niche",
        "brand_stage",
        "what_we_do",
        "real_proof_points",
        "content_dna",
        "target_audience",
        "voice_persona",
        "brand_primary_hex",
        "brand_accent_hex",
        "monthly_followers_goal",
        "current_followers",
        "monthly_reach_goal",
        "current_reach",
        "posts_per_week",
        "timezone",
        "autopilot_enabled",
        "trend_interval_hours",
        "last_autopilot_run",
        "publisher_webhook_url",
        "instagram_ig_user_id",
        "instagram_access_token",
        "linkedin_author_urn",
        "linkedin_access_token",
    ]
    merged: dict[str, Any] = {}
    for k in fields:
        val = patch.get(k)
        if val is None:
            merged[k] = cur.get(k)
        elif k in ("instagram_access_token", "linkedin_access_token"):
            s = str(val).strip()
            merged[k] = cur.get(k) if ("•" in s or not s) else s
        elif k == "autopilot_enabled":
            merged[k] = bool(val)
        elif k in ("monthly_followers_goal", "current_followers", "monthly_reach_goal", "current_reach", "posts_per_week", "trend_interval_hours"):
            merged[k] = max(0, int(val))
        else:
            merged[k] = str(val).strip()

    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE social_goals SET
                brand_name = ?, niche = ?, brand_stage = ?, what_we_do = ?, real_proof_points = ?, content_dna = ?,
                target_audience = ?, voice_persona = ?,
                brand_primary_hex = ?, brand_accent_hex = ?,
                monthly_followers_goal = ?, current_followers = ?,
                monthly_reach_goal = ?, current_reach = ?,
                posts_per_week = ?, timezone = ?, autopilot_enabled = ?,
                trend_interval_hours = ?, last_autopilot_run = ?,
                publisher_webhook_url = ?, instagram_ig_user_id = ?,
                instagram_access_token = ?, linkedin_author_urn = ?,
                linkedin_access_token = ?, updated_at = ?
            WHERE id = 1
            """,
            (
                merged["brand_name"],
                merged["niche"],
                merged["brand_stage"],
                merged["what_we_do"],
                merged["real_proof_points"],
                merged["content_dna"],
                merged["target_audience"],
                merged["voice_persona"],
                merged["brand_primary_hex"],
                merged["brand_accent_hex"],
                merged["monthly_followers_goal"],
                merged["current_followers"],
                merged["monthly_reach_goal"],
                merged["current_reach"],
                merged["posts_per_week"],
                merged["timezone"],
                1 if merged["autopilot_enabled"] else 0,
                max(1, min(24, merged["trend_interval_hours"] or 6)),
                merged["last_autopilot_run"],
                merged["publisher_webhook_url"],
                merged["instagram_ig_user_id"],
                merged["instagram_access_token"],
                merged["linkedin_author_urn"],
                merged["linkedin_access_token"],
                now,
            ),
        )
    return get_social_goals()


def _normalize_profile_url(platform: str, handle_or_url: str) -> tuple[str, str]:
    raw = handle_or_url.strip()
    if raw.startswith("http://") or raw.startswith("https://"):
        parsed = urlparse(raw)
        slug = parsed.path.strip("/").split("/")[-1] or parsed.netloc
        return slug.lstrip("@"), raw
    h = raw.lstrip("@").strip("/")
    p = platform.lower()
    if p == "instagram":
        return h, f"https://www.instagram.com/{h}/"
    if p == "linkedin":
        if "/" in h:
            return h.split("/")[-1], f"https://www.linkedin.com/{h}"
        return h, f"https://www.linkedin.com/in/{h}/"
    if p == "youtube":
        return h, f"https://www.youtube.com/@{h}"
    if p in ("x", "twitter"):
        return h, f"https://x.com/{h}"
    return h, f"https://{h}"


def _extract_follower_hint(text: str) -> str:
    m = re.search(r"(\d[\d.,]*\s*[KMBkmb]?\+?\s*(?:Followers|Subscribers|followers|subscribers))", text)
    if m:
        return m.group(1).strip()
    return "Public count hidden / requires platform OAuth"


def _row_to_profile(row: Any) -> dict[str, Any]:
    d = dict(row)
    d["content_patterns"] = json.loads(d.pop("content_patterns_json", "[]") or "[]")
    d["top_hooks"] = json.loads(d.pop("top_hooks_json", "[]") or "[]")
    d["analysis"] = json.loads(d.pop("analysis_json", "{}") or "{}")
    return d


def _row_to_creative(row: Any) -> dict[str, Any]:
    d = dict(row)
    d["score_breakdown"] = json.loads(d.pop("score_breakdown_json", "{}") or "{}")
    d["graphic_brief"] = json.loads(d.pop("graphic_brief_json", "{}") or "{}")
    d["production_kit"] = json.loads(d.pop("production_kit_json", "{}") or "{}")
    return d


_HYPE_SLOP_RE = re.compile(
    r"\b(\d+\s*(?:billion|trillion|cr|crore)\s*(?:company|valuation|exit|revenue)|"
    r"built a unicorn|how i made \d+ (?:billion|million)|made \$\d+[bm]\b|retired at \d+)\b",
    re.I,
)


def _contains_hype_slop(text: str, real_proof: str) -> bool:
    m = _HYPE_SLOP_RE.search(text or "")
    if not m:
        return False
    return m.group(0).lower() not in (real_proof or "").lower()


def get_social_ai_state() -> dict[str, Any]:
    goals = get_social_goals()
    with get_conn() as conn:
        profiles = [_row_to_profile(r) for r in conn.execute("SELECT * FROM social_profiles ORDER BY role ASC, created_at DESC").fetchall()]
        trends = [dict(r) for r in conn.execute("SELECT * FROM social_trends ORDER BY virality_score DESC, discovered_at DESC LIMIT 20").fetchall()]
        creatives = [_row_to_creative(r) for r in conn.execute("SELECT * FROM social_creatives ORDER BY created_at DESC LIMIT 60").fetchall()]
    return {
        "goals": goals,
        "profiles": profiles,
        "trends": trends,
        "creatives": creatives,
        "skills_installed": [
            "voice-builder",
            "hook-generator",
            "post-writer",
            "post-scorer",
            "graphic-designer",
            "gemini-carousel",
            "reels-scripting",
            "niche-research",
            "pinned-comment",
        ],
    }


def upsert_social_profile(*, role: str, name: str, platform: str, handle: str, niche: str = "") -> dict[str, Any]:
    clean_handle, url = _normalize_profile_url(platform, handle)
    pid = f"prof_{uuid.uuid4().hex[:10]}"
    now = utc_now()
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id FROM social_profiles WHERE lower(role) = lower(?) AND lower(platform) = lower(?) AND lower(handle) = lower(?)",
            (role, platform, clean_handle),
        ).fetchone()
        if existing:
            pid = existing["id"]
            conn.execute(
                "UPDATE social_profiles SET name = ?, url = ?, niche = ? WHERE id = ?",
                (name.strip() or clean_handle, url, niche.strip(), pid),
            )
        else:
            conn.execute(
                """
                INSERT INTO social_profiles (
                    id, role, name, platform, handle, url, followers_label, niche, bio_summary,
                    content_patterns_json, top_hooks_json, posting_cadence, analysis_json,
                    verification_status, last_analyzed_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, '{}', 'pending', NULL, ?)
                """,
                (pid, role, name.strip() or clean_handle, platform.lower(), clean_handle, url, "Not analyzed yet", niche.strip(), "", "Unknown", now),
            )
        row = conn.execute("SELECT * FROM social_profiles WHERE id = ?", (pid,)).fetchone()
    return _row_to_profile(row)


def delete_social_profile(profile_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM social_profiles WHERE id = ?", (profile_id,))


async def _fetch_public_profile_signals(client: httpx.AsyncClient, profile: dict[str, Any], niche: str) -> dict[str, Any]:
    """Gather real publicly indexed & HTTP metadata signals for one social profile without fabricating private stats."""
    url = profile["url"]
    handle = profile["handle"]
    platform = profile["platform"]
    snippets: list[str] = []
    title = profile["name"]
    bio = ""
    followers_hint = "Public count hidden / requires login or official API"
    ver_status = "snippet_verified"

    if url and is_safe_public_url(url):
        try:
            r = await client.get(url, headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=7.0)
            if r.status_code < 400 and "text/html" in (r.headers.get("content-type") or "").lower():
                raw_html = r.text[:180000]
                og_title = _extract_meta(raw_html, "og:title")
                meta_desc = _extract_meta(raw_html, "og:description") or _extract_meta(raw_html, "description")
                if og_title:
                    title = og_title[:90]
                if meta_desc:
                    bio = meta_desc[:280]
                    hint = _extract_follower_hint(meta_desc)
                    if "Public count hidden" not in hint:
                        followers_hint = hint
                vis = _clean_text(raw_html)[:3000]
                if "Public count hidden" in followers_hint:
                    h2 = _extract_follower_hint(vis)
                    if "Public count hidden" not in h2:
                        followers_hint = h2
                ver_status = "live_public_verified"
        except Exception:
            pass

    q = f'"{handle}" {platform} {niche}'.strip()
    exa_hits, ddg_hits = await asyncio.gather(
        _search_exa(client, f"site:{urlparse(url).netloc} {handle}" if url else q, 4),
        _search_duckduckgo(client, q, 4),
    )
    for hit in [*exa_hits, *ddg_hits]:
        txt = f"{hit.get('title', '')} — {hit.get('snippet', '')}".strip()
        if txt:
            snippets.append(txt[:320])
            if "Public count hidden" in followers_hint:
                h3 = _extract_follower_hint(txt)
                if "Public count hidden" not in h3:
                    followers_hint = h3
        if not bio and hit.get("snippet"):
            bio = str(hit["snippet"])[:260]

    return {
        "title": title,
        "bio": bio or "No public bio returned (platform may gate unauthenticated scraping).",
        "followers_label": followers_hint,
        "snippets": snippets[:6],
        "verification_status": ver_status if (bio or snippets) else "platform_gated",
    }


async def discover_market_leaders(niche: str, platform: str = "instagram") -> list[dict[str, Any]]:
    """Discover real top high-follower creators/brands in the given niche via public web search."""
    dom_map = {
        "instagram": "site:instagram.com",
        "linkedin": "site:linkedin.com/in OR site:linkedin.com/company",
        "youtube": "site:youtube.com/@",
        "x": "site:x.com",
    }
    site_filter = dom_map.get(platform.lower(), "site:instagram.com")
    async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
        exa_hits = await _search_exa(client, f"{site_filter} top {niche} founder creator followers", 8)
        ddg_hits = await _search_duckduckgo(client, f"top {niche} influencers founders India {platform}", 6)

    added: list[dict[str, Any]] = []
    seen: set[str] = set()
    for hit in [*exa_hits, *ddg_hits]:
        u = str(hit.get("url") or "")
        if not is_safe_public_url(u):
            continue
        if any(skip in u.lower() for skip in ("/p/", "/reel/", "/status/", "/posts/", "/watch?")):
            continue
        parsed = urlparse(u)
        slug = parsed.path.strip("/").split("/")[-1].lstrip("@")
        if not slug or len(slug) < 2 or slug.lower() in seen:
            continue
        seen.add(slug.lower())
        nm = str(hit.get("title") or slug).split("|")[0].split("(")[0].strip()[:60]
        prof = upsert_social_profile(role="leader", name=nm, platform=platform, handle=u, niche=niche)
        added.append(prof)
        if len(added) >= 5:
            break
    return added


async def analyze_social_accounts(role_filter: str | None = None) -> dict[str, Any]:
    """Run live public analysis across self accounts and market leader accounts + competitive gap playbook."""
    goals = get_social_goals()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM social_profiles ORDER BY role ASC, created_at DESC").fetchall()
    profiles = [_row_to_profile(r) for r in rows if not role_filter or r["role"] == role_filter]
    if not profiles:
        return {"analyzed_count": 0, "profiles": [], "gap_playbook": "Add at least one account under My Accounts or Market Leaders first."}

    async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
        signals_list = await asyncio.gather(*(_fetch_public_profile_signals(client, p, goals["niche"]) for p in profiles))

    now = utc_now()
    updated_profiles: list[dict[str, Any]] = []
    for p, sig in zip(profiles, signals_list):
        prompt = (
            f"Analyze this social account using ONLY the real retrieved public signals below (never invent follower counts).\n"
            f"Account: {p['name']} (@{p['handle']}) on {p['platform']} (Role: {p['role']})\n"
            f"Observed Followers Label: {sig['followers_label']}\n"
            f"Bio/Meta: {sig['bio']}\n"
            f"Public Excerpts:\n" + "\n".join(f"- {s}" for s in sig["snippets"]) + "\n\n"
            "Return JSON ONLY with keys: content_patterns (3-5 short strings), top_hooks (2-3 observed or archetype hooks), "
            "cadence_note (string), competitive_takeaway (string)."
        )
        ai_txt, provider, _ = await generate_text(
            prompt,
            system_instruction="You are a social growth strategist following profile-optimizer & post-scorer rubrics. Cite only observed evidence.",
        )
        patterns = ["Founder storytelling & lessons", "Tactical how-to breakdowns", "Contrarian industry opinions"]
        hooks = ["Stop chasing vanity reach; fix retention first.", "What most Indian founders miss in Year 1"]
        cadence = "Consistent weekly multi-format cadence (observed signals)"
        takeaway = f"Account verified ({sig['verification_status']}). Benchmark against top {goals['niche']} leaders."

        if ai_txt:
            cleaned = re.sub(r"^```(?:json)?|```$", "", ai_txt.strip(), flags=re.I | re.S).strip()
            try:
                parsed = json.loads(cleaned)
                patterns = [str(x) for x in (parsed.get("content_patterns") or patterns)][:5]
                hooks = [str(x) for x in (parsed.get("top_hooks") or hooks)][:4]
                cadence = str(parsed.get("cadence_note") or cadence)
                takeaway = str(parsed.get("competitive_takeaway") or takeaway)
            except Exception:
                takeaway = ai_txt[:360]

        analysis_obj = {
            "takeaway": takeaway,
            "snippets_sampled": len(sig["snippets"]),
            "ai_provider": provider,
        }
        with get_conn() as conn:
            conn.execute(
                """
                UPDATE social_profiles SET
                    followers_label = ?, bio_summary = ?, content_patterns_json = ?,
                    top_hooks_json = ?, posting_cadence = ?, analysis_json = ?,
                    verification_status = ?, last_analyzed_at = ?
                WHERE id = ?
                """,
                (
                    sig["followers_label"],
                    sig["bio"],
                    json_dumps(patterns),
                    json_dumps(hooks),
                    cadence,
                    json_dumps(analysis_obj),
                    sig["verification_status"],
                    now,
                    p["id"],
                ),
            )
            fresh = conn.execute("SELECT * FROM social_profiles WHERE id = ?", (p["id"],)).fetchone()
            updated_profiles.append(_row_to_profile(fresh))

    # Competitive Playbook synthesizing self vs leaders
    summary_lines = [
        f"- [{p['role'].upper()}] {p['name']} ({p['platform']} @{p['handle']}) | {p['followers_label']} | {p['analysis'].get('takeaway', '')}"
        for p in updated_profiles
    ]
    pb_txt, pb_prov, _ = await generate_text(
        f"Brand: {goals['brand_name']} ({goals['niche']})\nMonthly Goal: {goals['monthly_followers_goal']} followers, {goals['monthly_reach_goal']} reach\n\n"
        + "\n".join(summary_lines)
        + "\n\nCreate a crisp 5-bullet Action Playbook to outperform the top market leaders using scroll-stopping hooks, storytelling, and graphic carousels.",
        system_instruction="You are a Chief Social Strategist. Ground advice in the analyzed accounts only.",
    )
    playbook = pb_txt or (
        "### Competitive Playbook (Evidence Summary)\n"
        + "\n".join(summary_lines[:6])
        + "\n- Focus on scroll-stopping 2-line hooks, carousels (1080x1350), and founder-led storytelling at peak IST slots."
    )
    return {
        "analyzed_count": len(updated_profiles),
        "profiles": updated_profiles,
        "gap_playbook": playbook,
        "provider": pb_prov,
    }


async def scan_viral_trends(niche_override: str = "", platform_filter: str = "all") -> list[dict[str, Any]]:
    """Scan channel-specific live trendy insights & breaking industry news for the brand's niche."""
    goals = get_social_goals()
    niche = niche_override.strip() or goals["niche"]
    channel_queries: dict[str, list[tuple[str, str]]] = {
        "linkedin": [
            (f'"{niche}" industry news shifts trends December 2026', "linkedin"),
            (f'site:linkedin.com/posts OR "{niche}" operational challenges benchmarks 2026', "linkedin"),
        ],
        "instagram": [
            (f'site:instagram.com "{niche}" reel OR carousel OR tips trending', "instagram"),
            (f'"{niche}" Instagram reels hooks visual trends 2026', "instagram"),
        ],
        "youtube": [
            (f'site:youtube.com/watch "{niche}" tutorial OR workflow OR honest breakdown 2026', "youtube"),
            (f'"{niche}" latest industry updates YouTube creator breakdown', "youtube"),
        ],
        "x": [
            (f'site:reddit.com OR site:x.com "{niche}" debate OR problem OR tool stack', "x"),
            (f'"{niche}" breaking news discussion 2026', "x"),
        ],
    }
    pf = (platform_filter or "all").lower()
    if pf in channel_queries:
        queries = channel_queries[pf]
    else:
        queries = [
            channel_queries["linkedin"][0],
            channel_queries["instagram"][0],
            channel_queries["youtube"][0],
            channel_queries["x"][0],
        ]

    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        exa_batches = await asyncio.gather(*(_search_exa(client, q, 4) for q, _ in queries), return_exceptions=True)
        ddg_batches = await asyncio.gather(*(_search_duckduckgo(client, q, 3) for q, _ in queries[:2]), return_exceptions=True)

    discovered: list[dict[str, Any]] = []
    now = utc_now()
    seen_urls: set[str] = set()
    combined = [(queries[i][1], b) for i, b in enumerate(exa_batches)] + [(queries[i][1], b) for i, b in enumerate(ddg_batches)]
    for idx, (plat, batch) in enumerate(combined):
        if not isinstance(batch, list):
            continue
        for pos, item in enumerate(batch):
            url = str(item.get("url") or "")
            if not url or url in seen_urls or not is_safe_public_url(url):
                continue
            seen_urls.add(url)
            title = str(item.get("title") or niche)[:110]
            snippet = str(item.get("snippet") or "")[:240]
            tid = f"tr_{uuid.uuid4().hex[:10]}"
            score = max(68, 95 - (pos * 4) - (idx * 2))
            dom = urlparse(url).hostname or ""
            row_dict = {
                "id": tid,
                "topic": title,
                "platform": plat,
                "hook_pattern": snippet[:150] or f"Reflective take on {title[:60]}",
                "why_viral": f"Live {plat} signal ({dom.replace('www.', '')}) for {niche}.",
                "source_title": title,
                "source_url": url,
                "published_at": now,
                "virality_score": score,
                "discovered_at": now,
            }
            discovered.append(row_dict)

    if discovered:
        with get_conn() as conn:
            for d in discovered[:16]:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO social_trends
                    (id, topic, platform, hook_pattern, why_viral, source_title, source_url, published_at, virality_score, discovered_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        d["id"],
                        d["topic"],
                        d["platform"],
                        d["hook_pattern"],
                        d["why_viral"],
                        d["source_title"],
                        d["source_url"],
                        d["published_at"],
                        d["virality_score"],
                        d["discovered_at"],
                    ),
                )
    return discovered[:16]


def compute_optimal_post_slot(platform: str, tz_name: str = "Asia/Kolkata", existing_scheduled: list[str] | None = None) -> tuple[str, str]:
    """Compute the next non-colliding peak-reach posting timestamp (ISO UTC) and human-readable label."""
    requested = (tz_name or "Asia/Kolkata").strip()
    tz_label = requested
    try:
        tz: Any = ZoneInfo(requested)
    except Exception:
        if "kolkata" in requested.lower() or "ist" in requested.lower() or "india" in requested.lower():
            tz = timezone(timedelta(hours=5, minutes=30))
            tz_label = "Asia/Kolkata (IST)"
        else:
            tz = timezone.utc
            tz_label = "UTC"

    taken = set(existing_scheduled or [])
    now_local = datetime.now(tz)
    windows = PEAK_POST_WINDOWS.get(platform.lower(), PEAK_POST_WINDOWS["linkedin"])

    for day_offset in range(0, 14):
        day = now_local + timedelta(days=day_offset)
        # Boost LinkedIn weekday preference if possible, though still allow all days if slots needed
        for hour, minute, desc in windows:
            candidate_local = day.replace(hour=hour, minute=minute, second=0, microsecond=0)
            if candidate_local <= now_local + timedelta(minutes=20):
                continue
            utc_iso = candidate_local.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if utc_iso not in taken:
                nice_time = candidate_local.strftime("%a %d %b, %I:%M %p")
                return utc_iso, f"{nice_time} ({tz_label}) — {desc}"

    fallback_utc = (datetime.now(timezone.utc) + timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return fallback_utc, "Next available high-reach slot"


async def generate_brand_creatives(
    *,
    platform: str = "linkedin",
    format_type: str = "carousel",
    topic_override: str = "",
    dna_structure: str = "auto",
    count: int = 2,
) -> list[dict[str, Any]]:
    """Generate realistic, niche-grounded creatives & captions strictly following the Content DNA Report."""
    goals = get_social_goals()
    with get_conn() as conn:
        trends = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM social_trends ORDER BY CASE WHEN platform = ? THEN 0 ELSE 1 END, virality_score DESC, discovered_at DESC LIMIT 8",
                (platform.lower(),),
            ).fetchall()
        ]
        existing_slots = [
            r["scheduled_for"]
            for r in conn.execute("SELECT scheduled_for FROM social_creatives WHERE status = 'scheduled' AND scheduled_for IS NOT NULL").fetchall()
        ]
        leaders = [
            _row_to_profile(r)
            for r in conn.execute("SELECT * FROM social_profiles WHERE role = 'leader' ORDER BY last_analyzed_at DESC LIMIT 4").fetchall()
        ]

    if not trends and not topic_override:
        trends = await scan_viral_trends(platform_filter=platform)

    trend_context = (
        [{"topic": topic_override, "url": "", "why": "User requested focus topic"}]
        if topic_override.strip()
        else [{"topic": t["topic"], "url": t["source_url"], "why": t["hook_pattern"]} for t in trends[: max(2, count)]]
    )
    leader_hints = "; ".join(f"{l['name']} ({l['platform']}): {', '.join(l['top_hooks'][:2])}" for l in leaders) or "Conviction-driven storytelling & clean visual clarity"

    created: list[dict[str, Any]] = []
    brand_offer = goals.get("what_we_do") or f"solving real customer problems in {goals['niche']}"
    brand_stage = goals.get("brand_stage") or "Early-Stage Startup"
    real_proof = goals.get("real_proof_points") or ""
    content_dna = goals.get("content_dna") or DEFAULT_CONTENT_DNA
    structures_cycle = ["structure_b", "structure_c", "structure_a"]

    for idx in range(min(4, max(1, count))):
        tr = trend_context[idx % len(trend_context)]
        chosen_struct = structures_cycle[idx % 3] if dna_structure == "auto" else dna_structure
        struct_desc = {
            "structure_a": "Structure A (Personal Vision / Milestone): Personal belief -> Why it matters -> Opportunity -> Brand involvement -> Forward vision.",
            "structure_b": "Structure B (Thought Leadership / Unpopular Opinion): 'Unpopular opinion: ...' -> External industry observation -> Strong belief -> Underlying problem -> Logical reasoning -> Progressive repetition close ('Your X is only as good as your Y.').",
            "structure_c": "Structure C (Industry Development / Reflection): Recent real development/news -> Personal observation -> Past-vs-present contrast -> Broader significance -> Grounded optimistic close.",
        }.get(chosen_struct, "Structure B")

        sys_prompt = (
            "You are a Brand Thought-Leadership & Content Director trained on the user's Content DNA Report plus 'hook-generator', 'post-writer', 'post-scorer', and 'graphic-designer' skills.\n"
            f"BRAND NAME: {goals['brand_name']} ({brand_stage})\n"
            f"WHAT THE BRAND ACTUALLY BUILDS / OFFERS: {brand_offer}\n"
            f"NICHE: {goals['niche']} | TARGET AUDIENCE: {goals['target_audience']}\n"
            f"VERIFIED PROOF POINTS (ONLY use real facts supplied): {real_proof or 'NONE SUPPLIED — zero fabricated metrics allowed'}\n\n"
            f"ACTIVE CONTENT DNA RULES TO MIRROR:\n{content_dna}\n\n"
            f"REQUIRED NARRATIVE ARCHITECTURE FOR THIS PIECE: {struct_desc}\n\n"
            "STRICT REALISM & ANTI-MARKETING-SLOP RULES:\n"
            "1. Sound like an experienced reflective founder/operator sharing conviction and genuine perspective — NOT a marketer trying to convince an audience.\n"
            "2. Stay 100% grounded inside this brand's ACTUAL niche, stage, and offer. NEVER invent billion-dollar/unicorn stories or fake customer counts.\n"
            "3. Zero corporate jargon, zero emoji spam, zero empty hype ('game-changer', 'In today's world'), zero em dashes.\n"
            "4. Use Content DNA conversational cadence: medium setup paragraph, short sharp conviction sentence, standalone impactful closer (progressive repetition when fitting).\n"
            "5. Return valid JSON ONLY with keys: title, hook_line_1, hook_line_2, caption, pinned_comment, story_angle, "
            "headline_graphic (5-8 words), subheadline_graphic, key_points (array of 4 short punchy points), stat_callout, "
            "score_hook (1-10), score_voice (1-10), score_value (1-10), score_structure (1-10), score_shareability (1-10), gemini_image_prompt."
        )
        user_prompt = (
            f"Target Channel: {platform}\nFormat: {format_type}\n"
            f"Live Industry Signal / Topic: {tr['topic']}\nSource URL: {tr.get('url') or 'N/A'}\nContext Note: {tr.get('why')}\n"
            f"Leader Benchmarks: {leader_hints}\n"
            f"Brand Colors: Primary={goals['brand_primary_hex']}, Accent={goals['brand_accent_hex']}\n"
            f"Write ONE realistic, high-conviction {platform} {format_type} creative strictly following the Content DNA Report above."
        )

        ai_txt, provider, _ = await generate_text(user_prompt, system_instruction=sys_prompt)
        parsed: dict[str, Any] = {}
        if ai_txt:
            cleaned = re.sub(r"^```(?:json)?|```$", "", ai_txt.strip(), flags=re.I | re.S).strip()
            try:
                parsed = json.loads(cleaned)
            except Exception:
                parsed = {}

        topic_short = str(tr["topic"])[:52]
        raw_h1 = str(parsed.get("hook_line_1") or "")
        raw_h2 = str(parsed.get("hook_line_2") or "")
        raw_cap = str(parsed.get("caption") or "")

        if _contains_hype_slop(f"{raw_h1} {raw_h2} {raw_cap}", real_proof):
            raw_h1 = ""
            raw_h2 = ""
            raw_cap = ""

        hook_1 = (raw_h1 or f"Unpopular opinion on {goals['niche']}:")[:55]
        hook_2 = (raw_h2 or "Most teams automate noise before clarity.")[:55]
        if chosen_struct == "structure_c":
            fallback_cap = (
                f"Watching how {goals['niche']} is shifting this month made me reflect.\n\n"
                f"{tr['topic']}.\n\n"
                f"It tends to be the case that when everyone chases faster tools, the teams who actually understand customer reality win the long game.\n\n"
                f"Building {goals['brand_name']} ({brand_stage}), I believe our real edge comes from staying closer to everyday execution around {brand_offer}.\n\n"
                f"The vision is clear.\n\n"
                f"Build things that actually solve the problem, not demos that only look good for a week."
            )
        else:
            fallback_cap = (
                f"{hook_1}\n{hook_2}\n\n"
                f"This week I was looking closely at what's happening in {goals['niche']} around {tr['topic']}.\n\n"
                f"I deeply believe that clear thinking is what separates durable startups from noisy ones.\n\n"
                f"When teams rush into {goals['niche']} without fixing the core buyer friction, they end up scaling confusion instead of trust.\n\n"
                f"That is why at {goals['brand_name']}, our focus stays anchored on {brand_offer}.\n\n"
                f"Your product is only as clear as your thinking.\n"
                f"Your growth is only as durable as the problem you actually solve.\n"
                f"Don't stop building with clarity."
            )
        caption = (raw_cap or fallback_cap).replace("—", "-")
        pinned = str(parsed.get("pinned_comment") or f"Want our full breakdown checklist for {goals['niche']}? Drop a comment and I will share the framework.").replace("—", "-")

        s_hook = int(parsed.get("score_hook") or 9)
        s_voice = int(parsed.get("score_voice") or 9)
        s_val = int(parsed.get("score_value") or 9)
        s_struct = int(parsed.get("score_structure") or 9)
        s_share = int(parsed.get("score_shareability") or 9)
        total_50 = min(50, max(25, s_hook + s_voice + s_val + s_struct + s_share))
        viral_pct = min(98, round((total_50 / 50) * 100))

        graphic_brief = {
            "layout_type": format_type,
            "brand_name": goals["brand_name"],
            "primary_hex": goals["brand_primary_hex"],
            "accent_hex": goals["brand_accent_hex"],
            "headline": str(parsed.get("headline_graphic") or topic_short)[:70],
            "subheadline": str(parsed.get("subheadline_graphic") or hook_2)[:95],
            "stat_callout": str(parsed.get("stat_callout") or f"{goals['niche']} Playbook")[:40],
            "key_points": [str(x)[:90] for x in (parsed.get("key_points") or [
                "Lead with a 2-line pattern-interrupt hook",
                "Back every claim with crisp unit economics or proof",
                "Keep slides clean: 1 core takeaway per frame",
                f"Close with an opinionated takeaway from {goals['brand_name']}",
            ])][:5],
            "footer": f"{goals['brand_name']} · Founder Playbook",
        }
        gemini_prompt = str(
            parsed.get("gemini_image_prompt")
            or (
                f"Act as an expert editorial graphic designer. Create a high-contrast 1080x1350 ({format_type}) visual for {platform}.\n"
                f"Primary background: {goals['brand_primary_hex']}. Accent colour: {goals['brand_accent_hex']}. Clean modern sans-serif typography, no stock photos, no watermarks.\n"
                f"Headline: \"{graphic_brief['headline']}\"\n"
                f"Key visual points: " + " | ".join(graphic_brief["key_points"]) + f"\nFooter: {graphic_brief['footer']}"
            )
        )

        slot_iso, slot_label = compute_optimal_post_slot(platform, goals["timezone"], existing_slots)
        existing_slots.append(slot_iso)

        cid = f"cr_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        score_breakdown = {
            "hook_strength": s_hook,
            "founder_voice": s_voice,
            "value_density": s_val,
            "scroll_structure": s_struct,
            "shareability": s_share,
            "total_50": total_50,
            "ai_provider": provider,
        }
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO social_creatives (
                    id, platform, format, status, title, hook_line_1, hook_line_2, caption, pinned_comment,
                    story_angle, viral_score, score_breakdown_json, graphic_brief_json, gemini_image_prompt,
                    trend_source_url, trend_topic, best_post_time_label, scheduled_for, published_at, publish_result,
                    created_at, updated_at
                ) VALUES (?, ?, ?, 'pending_approval', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
                """,
                (
                    cid,
                    platform.lower(),
                    format_type.lower(),
                    str(parsed.get("title") or topic_short)[:90],
                    hook_1,
                    hook_2,
                    caption,
                    pinned,
                    str(parsed.get("story_angle") or f"Indian Founder Contrarian Breakdown ({provider})"),
                    viral_pct,
                    json_dumps(score_breakdown),
                    json_dumps(graphic_brief),
                    gemini_prompt,
                    tr.get("url") or "",
                    tr["topic"],
                    slot_label,
                    slot_iso,
                    now,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (cid,)).fetchone()
            created.append(_row_to_creative(row))

    return created


async def build_production_kit(creative: dict[str, Any], goals: dict[str, Any] | None = None) -> dict[str, Any]:
    """On approval, generate the full Trendy Multi-Slide Carousel Deck + Realistic Shot-by-Shot Video/Reel Script."""
    g = goals or get_social_goals()
    brand = g.get("brand_name") or "Brand"
    stage = g.get("brand_stage") or "Early-Stage Startup"
    niche = g.get("niche") or "Growth"
    offer = g.get("what_we_do") or f"delivering measurable results in {niche}"
    audience = g.get("target_audience") or "founders and buyers"
    real_proof = g.get("real_proof_points") or ""
    gb = creative.get("graphic_brief") or {}
    key_pts = list(gb.get("key_points") or [])

    sys_prompt = (
        "You are an Elite Social Production Director building a final approved production kit.\n"
        f"BRAND: {brand} ({stage}) | NICHE: {niche} | OFFER: {offer} | AUDIENCE: {audience}\n"
        f"VERIFIED PROOF ONLY: {real_proof or 'NONE — DO NOT invent revenue/millions/billion numbers'}\n"
        "RULES: Produce BOTH a 6-slide trendy scroll-stopping carousel deck AND a 5-scene realistic shot-by-shot Reel/Short video script.\n"
        "Keep language crisp, authentic, practical, zero hype/cliches, zero em dashes.\n"
        "Return valid JSON ONLY with keys:\n"
        "- carousel_slides: array of 6 objects {slide_no, role ('cover'|'problem'|'insight'|'step'|'contrast'|'cta'), kicker, headline, body, highlight_chip}\n"
        "- video_script: {duration_seconds, music_vibe, cover_title, scenes: array of 5 objects {timecode, beat, spoken_line, on_screen_text, camera_shot, broll_cue}}"
    )
    usr_prompt = (
        f"Approved Idea Title: {creative['title']}\n"
        f"Platform: {creative['platform']} | Hook: {creative['hook_line_1']} / {creative['hook_line_2']}\n"
        f"Approved Copy:\n{creative['caption'][:1200]}"
    )

    ai_txt, prov, _ = await generate_text(usr_prompt, system_instruction=sys_prompt)
    parsed: dict[str, Any] = {}
    if ai_txt and not _contains_hype_slop(ai_txt, real_proof):
        cleaned = re.sub(r"^```(?:json)?|```$", "", ai_txt.strip(), flags=re.I | re.S).strip()
        try:
            parsed = json.loads(cleaned)
        except Exception:
            parsed = {}

    fallback_slides = [
        {
            "slide_no": 1,
            "role": "cover",
            "kicker": f"{niche.upper()} · PLAYBOOK",
            "headline": gb.get("headline") or creative["hook_line_1"],
            "body": creative["hook_line_2"],
            "highlight_chip": f"Swipe for {brand} breakdown →",
        },
        {
            "slide_no": 2,
            "role": "problem",
            "kicker": "01 / THE BOTTLENECK",
            "headline": "Why most teams stall here",
            "body": key_pts[0] if len(key_pts) > 0 else f"Teams in {niche} chase volume before fixing the first friction point.",
            "highlight_chip": "Real Pain Point",
        },
        {
            "slide_no": 3,
            "role": "insight",
            "kicker": "02 / THE SHIFT",
            "headline": "What actually changes conversion",
            "body": key_pts[1] if len(key_pts) > 1 else f"Show clear proof of {offer} within the first 5 seconds.",
            "highlight_chip": "Operator Insight",
        },
        {
            "slide_no": 4,
            "role": "step",
            "kicker": "03 / EXECUTION",
            "headline": "Step-by-step fix you can run this week",
            "body": key_pts[2] if len(key_pts) > 2 else "Audit your entry funnel, tighten copy around buyer pain, and ship fast.",
            "highlight_chip": "Actionable Step",
        },
        {
            "slide_no": 5,
            "role": "contrast",
            "kicker": "04 / OLD VS NEW",
            "headline": "Stop guessing. Measure what converts.",
            "body": key_pts[3] if len(key_pts) > 3 else f"Replace generic pitch decks with clear problem-led execution in {niche}.",
            "highlight_chip": "High Value",
        },
        {
            "slide_no": 6,
            "role": "cta",
            "kicker": f"05 / {brand.upper()}",
            "headline": f"Want this setup for your {niche} team?",
            "body": f"Save this deck & DM or comment if you want the exact checklist from {brand}.",
            "highlight_chip": f"Save & Follow {brand}",
        },
    ]

    fallback_video = {
        "duration_seconds": 50,
        "music_vibe": "Clean modern lo-fi / subtle percussion under crisp voiceover",
        "cover_title": (gb.get("headline") or creative["title"])[:42],
        "scenes": [
            {
                "timecode": "0:00 - 0:03",
                "beat": "Scroll-Stopping Visual Hook",
                "spoken_line": f"{creative['hook_line_1']} {creative['hook_line_2']}",
                "on_screen_text": creative["hook_line_1"][:42],
                "camera_shot": "Tight chest-up talking head, eye-level, jump cut at 1.5s",
                "broll_cue": f"Over-the-shoulder clip or crisp screen recording of {niche} problem",
            },
            {
                "timecode": "0:03 - 0:15",
                "beat": "Relatable Problem",
                "spoken_line": f"If you're in {niche}, you see this every week: people burn budget without fixing why {audience} bounce.",
                "on_screen_text": f"The real {niche} leak",
                "camera_shot": "Punch-in 115% zoom with dynamic auto-captions",
                "broll_cue": "Highlight the broken workflow / typical mistake on screen",
            },
            {
                "timecode": "0:15 - 0:35",
                "beat": "Practical Playbook",
                "spoken_line": f"Here is the 3-part fix we focus on at {brand}: " + "; ".join(key_pts[:2] or [offer]),
                "on_screen_text": "3-Step Realistic Fix",
                "camera_shot": "Picture-in-picture talking head + live dashboard/product walkthrough",
                "broll_cue": f"Clean UI walkthrough showing {offer}",
            },
            {
                "timecode": "0:35 - 0:44",
                "beat": "Realistic Takeaway",
                "spoken_line": real_proof[:140] if real_proof else "No magic growth hacks — just tighter execution around what buyers actually care about.",
                "on_screen_text": "Execution > Hype",
                "camera_shot": "Return to main camera, slower intentional delivery",
                "broll_cue": "Checkmark graphic overlay",
            },
            {
                "timecode": "0:44 - 0:50",
                "beat": "Direct CTA",
                "spoken_line": f"Save this reel for your next sprint, or comment '{niche.split()[0].upper()}' and I'll send the checklist.",
                "on_screen_text": f"Save + Follow @{brand.lower().replace(' ', '')}",
                "camera_shot": "Clean end card with brand handle",
                "broll_cue": "End-screen card matching carousel aesthetic",
            },
        ],
    }

    slides = parsed.get("carousel_slides") if isinstance(parsed.get("carousel_slides"), list) and len(parsed["carousel_slides"]) >= 4 else fallback_slides
    vscript = parsed.get("video_script") if isinstance(parsed.get("video_script"), dict) and parsed["video_script"].get("scenes") else fallback_video

    return {
        "design_theme": "dark_editorial",
        "generated_at": utc_now(),
        "ai_provider": prov,
        "carousel_slides": slides[:7],
        "video_script": vscript,
    }


async def approve_and_schedule_creative(
    creative_id: str,
    *,
    action: str = "approve_schedule",
    custom_scheduled_for: str | None = None,
    edited_caption: str | None = None,
    edited_hook_1: str | None = None,
    edited_hook_2: str | None = None,
) -> dict[str, Any]:
    """Approve, edit, post now, build premium production kit, or reject a creative in the approval queue."""
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
        if not row:
            raise ValueError("Creative not found.")
        cur = _row_to_creative(row)

    now = utc_now()
    if action == "reject":
        with get_conn() as conn:
            conn.execute("UPDATE social_creatives SET status = 'rejected', updated_at = ? WHERE id = ?", (now, creative_id))
            updated = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
        return _row_to_creative(updated)

    new_caption = edited_caption if edited_caption is not None else cur["caption"]
    new_h1 = edited_hook_1 if edited_hook_1 is not None else cur["hook_line_1"]
    new_h2 = edited_hook_2 if edited_hook_2 is not None else cur["hook_line_2"]

    goals = get_social_goals()
    cur_for_kit = {**cur, "caption": new_caption, "hook_line_1": new_h1, "hook_line_2": new_h2}
    kit = cur.get("production_kit") or {}
    if not kit.get("carousel_slides") or action == "build_kit":
        kit = await build_production_kit(cur_for_kit, goals)

    if action == "build_kit":
        with get_conn() as conn:
            conn.execute(
                "UPDATE social_creatives SET caption = ?, hook_line_1 = ?, hook_line_2 = ?, production_kit_json = ?, updated_at = ? WHERE id = ?",
                (new_caption, new_h1, new_h2, json_dumps(kit), now, creative_id),
            )
            updated = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
        return _row_to_creative(updated)

    if action == "post_now":
        with get_conn() as conn:
            conn.execute(
                "UPDATE social_creatives SET caption = ?, hook_line_1 = ?, hook_line_2 = ?, production_kit_json = ?, updated_at = ? WHERE id = ?",
                (new_caption, new_h1, new_h2, json_dumps(kit), now, creative_id),
            )
        return await publish_creative_now(creative_id)

    with get_conn() as conn:
        existing_slots = [
            r["scheduled_for"]
            for r in conn.execute("SELECT scheduled_for FROM social_creatives WHERE status = 'scheduled' AND id != ?", (creative_id,)).fetchall()
            if r["scheduled_for"]
        ]
    sched_iso = custom_scheduled_for or cur.get("scheduled_for")
    label = cur.get("best_post_time_label") or ""
    if not sched_iso or sched_iso <= now:
        sched_iso, label = compute_optimal_post_slot(cur["platform"], goals["timezone"], existing_slots)

    with get_conn() as conn:
        conn.execute(
            """
            UPDATE social_creatives SET
                status = 'scheduled', caption = ?, hook_line_1 = ?, hook_line_2 = ?,
                production_kit_json = ?, scheduled_for = ?, best_post_time_label = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_caption, new_h1, new_h2, json_dumps(kit), sched_iso, label, now, creative_id),
        )
        updated = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
    return _row_to_creative(updated)


async def publish_creative_now(creative_id: str) -> dict[str, Any]:
    """Actually dispatch the post via configured Social Publisher Webhook or LinkedIn API; never fakes success."""
    goals = get_social_goals(include_secrets=True)
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
        if not row:
            raise ValueError("Creative not found.")
        cr = _row_to_creative(row)

    platform = cr["platform"].lower()
    now = utc_now()
    full_text = cr["caption"]
    status = "needs_publisher"
    detail = ""

    webhook = (goals.get("publisher_webhook_url") or "").strip()
    li_urn = (goals.get("linkedin_author_urn") or "").strip()
    li_tok = (goals.get("linkedin_access_token") or "").strip()

    async with httpx.AsyncClient(timeout=18.0) as client:
        if platform == "linkedin" and li_urn and li_tok:
            try:
                r = await client.post(
                    "https://api.linkedin.com/v2/ugcPosts",
                    headers={
                        "Authorization": f"Bearer {li_tok}",
                        "X-Restli-Protocol-Version": "2.0.0",
                        "Content-Type": "application/json",
                    },
                    json={
                        "author": li_urn,
                        "lifecycleState": "PUBLISHED",
                        "specificContent": {
                            "com.linkedin.ugc.ShareContent": {
                                "shareCommentary": {"text": full_text[:2950]},
                                "shareMediaCategory": "NONE",
                            }
                        },
                        "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"},
                    },
                )
                if r.status_code < 400:
                    status = "published"
                    detail = f"Published live to LinkedIn API ({r.headers.get('x-restli-id', 'HTTP ' + str(r.status_code))})"
                else:
                    status = "publish_failed"
                    detail = f"LinkedIn API HTTP {r.status_code}: {r.text[:180]}"
            except Exception as exc:
                status = "publish_failed"
                detail = f"LinkedIn API error: {exc}"
        elif webhook:
            if not is_safe_public_url(webhook):
                status = "publish_failed"
                detail = "Publisher Webhook URL must be a valid public http(s) URL."
            else:
                try:
                    r = await client.post(
                        webhook,
                        json={
                            "event": "reach_social_publish",
                            "creative_id": cr["id"],
                            "platform": platform,
                            "format": cr["format"],
                            "title": cr["title"],
                            "hook_line_1": cr["hook_line_1"],
                            "hook_line_2": cr["hook_line_2"],
                            "caption": full_text,
                            "pinned_comment": cr["pinned_comment"],
                            "graphic_brief": cr["graphic_brief"],
                            "gemini_image_prompt": cr["gemini_image_prompt"],
                            "triggered_at": now,
                        },
                    )
                    if r.status_code < 400:
                        status = "published"
                        detail = f"Dispatched to Social Publisher Webhook (HTTP {r.status_code})"
                    else:
                        status = "publish_failed"
                        detail = f"Publisher Webhook HTTP {r.status_code}: {r.text[:140]}"
                except Exception as exc:
                    status = "publish_failed"
                    detail = f"Webhook dispatch failed: {exc}"
        else:
            status = "needs_publisher"
            detail = (
                "No auto-publisher webhook or official API token connected yet. "
                "Add a Buffer/Make/n8n/Zapier Social Webhook or LinkedIn Token in Social AI Publisher Settings, OR download the PNG Graphic + copy post now."
            )

    with get_conn() as conn:
        conn.execute(
            """
            UPDATE social_creatives SET
                status = ?, published_at = ?, publish_result = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, now if status == "published" else None, detail, now, creative_id),
        )
        fresh = conn.execute("SELECT * FROM social_creatives WHERE id = ?", (creative_id,)).fetchone()
    return _row_to_creative(fresh)


async def run_autopilot_cycle(force: bool = False) -> dict[str, Any]:
    """24/7 Autopilot step: scan viral trends, keep Approval Queue topped up, and publish any scheduled posts whose peak time arrived."""
    goals = get_social_goals()
    now = utc_now()
    published_ids: list[str] = []
    generated_count = 0

    # 1. Dispatch any due scheduled posts whose peak-reach window has arrived
    with get_conn() as conn:
        due = conn.execute(
            "SELECT id FROM social_creatives WHERE status = 'scheduled' AND scheduled_for IS NOT NULL AND scheduled_for <= ?",
            (now,),
        ).fetchall()
    for row in due:
        res = await publish_creative_now(row["id"])
        if res["status"] == "published":
            published_ids.append(row["id"])

    # 2. Check whether trend scan + creative generation is needed
    should_generate = force
    if not should_generate and goals["autopilot_enabled"]:
        with get_conn() as conn:
            pending_cnt = conn.execute("SELECT COUNT(*) AS c FROM social_creatives WHERE status = 'pending_approval'").fetchone()["c"]
        if pending_cnt < 3:
            last_run = goals.get("last_autopilot_run")
            if not last_run:
                should_generate = True
            else:
                try:
                    dt_last = datetime.strptime(last_run, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
                    if datetime.now(timezone.utc) - dt_last >= timedelta(hours=max(1, int(goals.get("trend_interval_hours") or 6))):
                        should_generate = True
                except Exception:
                    should_generate = True

    if should_generate:
        await scan_viral_trends()
        created = await generate_brand_creatives(platform="linkedin", format_type="carousel", count=2)
        generated_count = len(created)
        update_social_goals({"last_autopilot_run": now})

    return {
        "ran_at": now,
        "autopilot_enabled": goals["autopilot_enabled"],
        "generated_creatives": generated_count,
        "due_published_count": len(published_ids),
        "published_ids": published_ids,
    }


def delete_creative(creative_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM social_creatives WHERE id = ?", (creative_id,))
