"""Real-time internet lead discovery (up to 100 leads), Google Search grounding, buying-intent scoring, and website contact/audit scraper."""

from __future__ import annotations

import asyncio
import html
import ipaddress
import json
import re
import socket
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx

from .ai_provider import _call_anthropic, _call_gemini, _call_openai_compatible, get_ai_config
from .db import utc_now

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
EXA_MCP_URL = "https://mcp.exa.ai/mcp"

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,12}\b")
PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}")

IGNORE_EMAIL_DOMAINS = (
    "example.com",
    "sentry.io",
    "wixpress.com",
    "googleapis.com",
    "schema.org",
    "w3.org",
    "cloudflare.com",
    "yourdomain.com",
    "domain.com",
    "email.com",
)
IGNORE_EMAIL_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".css", ".js")

AGGREGATOR_HOSTS = (
    "clutch.co",
    "goodfirms.co",
    "g2.com",
    "capterra.com",
    "yelp.com",
    "yellowpages.com",
    "justdial.com",
    "indiamart.com",
    "sulekha.com",
    "sortlist.com",
    "upcity.com",
    "designrush.com",
    "wikipedia.org",
    "reddit.com",
    "trustpilot.com",
    "glassdoor.com",
)


def is_safe_public_url(raw_url: str) -> bool:
    """Reject non-http(s) URLs and loopback/private/link-local hosts to prevent SSRF."""
    try:
        parsed = urlparse(raw_url.strip())
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower().strip("[]")
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or host.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
            for info in infos[:3]:
                addr = info[4][0]
                ip = ipaddress.ip_address(addr)
                if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                    return False
        except Exception:
            pass
    return True


def _clean_text(raw_html: str) -> str:
    txt = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", raw_html)
    txt = re.sub(r"<[^>]+>", " ", txt)
    return re.sub(r"\s+", " ", html.unescape(txt)).strip()


def _extract_meta(raw_html: str, name: str) -> str | None:
    patterns = [
        rf'(?is)<meta[^>]+(?:name|property)=["\']{re.escape(name)}["\'][^>]+content=["\']([^"\']+)["\']',
        rf'(?is)<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:name|property)=["\']{re.escape(name)}["\']',
    ]
    for pat in patterns:
        m = re.search(pat, raw_html)
        if m:
            val = html.unescape(m.group(1)).strip()
            if val:
                return val
    return None


def _extract_emails(raw_html: str, visible_text: str) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for mailto in re.findall(r'(?i)mailto:([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,12})', raw_html):
        low = mailto.lower()
        if low in seen or any(low.endswith(ext) for ext in IGNORE_EMAIL_EXT) or any(dom in low for dom in IGNORE_EMAIL_DOMAINS):
            continue
        seen.add(low)
        found.append(mailto)
    for em in EMAIL_RE.findall(visible_text):
        low = em.lower()
        if low in seen or any(low.endswith(ext) for ext in IGNORE_EMAIL_EXT) or any(dom in low for dom in IGNORE_EMAIL_DOMAINS):
            continue
        seen.add(low)
        found.append(em)
        if len(found) >= 5:
            break
    return found[:5]


def _extract_phones(raw_html: str, visible_text: str) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for tel in re.findall(r'(?i)href=["\']tel:([^"\']+)["\']', raw_html):
        cleaned = re.sub(r"[^\d+\-() ]", "", unquote(tel)).strip()
        digits = re.sub(r"\D", "", cleaned)
        if 7 <= len(digits) <= 15 and digits not in seen:
            seen.add(digits)
            found.append(cleaned)
    for wa in re.findall(r'(?i)(?:wa\.me|api\.whatsapp\.com/send\?phone=)/?(\d{7,15})', raw_html):
        if wa not in seen:
            seen.add(wa)
            found.append(f"+{wa}")
    for match in PHONE_RE.findall(visible_text[:20000]):
        cleaned = match.strip()
        digits = re.sub(r"\D", "", cleaned)
        if 8 <= len(digits) <= 14 and not re.match(r"^(19|20)\d{6}$", digits) and digits not in seen:
            seen.add(digits)
            found.append(cleaned)
            if len(found) >= 3:
                break
    return found[:3]


def _extract_socials(raw_html: str) -> dict[str, str]:
    socials: dict[str, str] = {}
    patterns = {
        "linkedin": r'https?://(?:[a-z]+\.)?linkedin\.com/(?:company|in)/[A-Za-z0-9_.-]+',
        "instagram": r'https?://(?:www\.)?instagram\.com/[A-Za-z0-9_.]+',
        "facebook": r'https?://(?:www\.)?facebook\.com/[A-Za-z0-9_.]+',
        "x": r'https?://(?:www\.)?(?:twitter\.com|x\.com)/[A-Za-z0-9_]+',
        "youtube": r'https?://(?:www\.)?youtube\.com/(?:@|channel/|c/)[A-Za-z0-9_.-]+',
        "whatsapp": r'https?://(?:wa\.me|api\.whatsapp\.com)/\S+',
    }
    for key, pat in patterns.items():
        m = re.search(pat, raw_html, flags=re.I)
        if m:
            url = m.group(0).rstrip("/\"'>)")
            if not url.endswith(("/share", "/sharer", "/intent")):
                socials[key] = url
    return socials


def _audit_website_signals(
    final_url: str,
    raw_html: str,
    visible_text: str,
    service_type: str,
    socials: dict[str, str],
    emails: list[str],
    phones: list[str],
) -> tuple[list[str], list[str], list[str], int, str]:
    """Compute observed gaps, tech stack, buying-intent signals, score (0-99), and heat tier (hot/warm/cold)."""
    low = raw_html.lower()
    vis_low = visible_text.lower()
    gaps: list[str] = []
    tech: list[str] = []
    buying_signals: list[str] = []

    is_https = final_url.startswith("https://")
    if not is_https:
        gaps.append("Site is not using HTTPS")

    has_viewport = bool(re.search(r'<meta[^>]+name=["\']viewport["\']', low))
    if not has_viewport:
        gaps.append("Missing mobile viewport meta tag")

    meta_desc = _extract_meta(raw_html, "description") or ""
    has_h1 = bool(re.search(r"<h1[\s>]", low))
    has_schema = "application/ld+json" in low
    has_og = 'property="og:' in low or "property='og:" in low

    if not meta_desc:
        gaps.append("Missing SEO meta description")
    elif len(meta_desc) < 50:
        gaps.append("Short SEO meta description (<50 chars)")
    if not has_h1:
        gaps.append("No H1 heading detected on homepage")
    if not has_schema:
        gaps.append("No Schema.org JSON-LD structured data")
    if not has_og:
        gaps.append("Missing Open Graph social tags")

    has_gtm = "googletagmanager.com" in low
    has_ga = "gtag(" in low or "google-analytics.com" in low
    has_meta_pixel = "fbevents.js" in low or "connect.facebook.net" in low
    if not (has_gtm or has_ga):
        gaps.append("No Google Analytics / GTM tracking detected")
    if not has_meta_pixel:
        gaps.append("No Meta Pixel detected (untapped paid social retargeting)")

    if "wp-content" in low or "wp-includes" in low:
        tech.append("WordPress")
    elif "cdn.shopify.com" in low:
        tech.append("Shopify")
    elif "wixstatic.com" in low:
        tech.append("Wix")
    elif "webflow" in low:
        tech.append("Webflow")
    elif "squarespace" in low:
        tech.append("Squarespace")
    elif "_next/static" in low:
        tech.append("Next.js")

    if has_gtm:
        tech.append("GTM")
    if has_meta_pixel:
        tech.append("Meta Pixel")

    # Buying Intent / Commercial Activity Signals observed directly on page
    if any(k in vis_low for k in ("pricing", "plans", "packages", "get started")):
        buying_signals.append("Active Pricing / Plans")
    if any(k in vis_low for k in ("book a demo", "get a quote", "free consultation", "request a quote", "schedule a call")):
        buying_signals.append("Lead-Capture CTA (Quote / Demo)")
    if any(k in vis_low for k in ("add to cart", "shop now", "checkout", "free shipping")):
        buying_signals.append("Active E-commerce Revenue")
    if any(k in vis_low for k in ("careers", "we are hiring", "join our team", "open positions")):
        buying_signals.append("Hiring / Expanding Team")
    if emails:
        buying_signals.append("Direct Email Available")
    if phones:
        buying_signals.append("Direct Phone / WhatsApp Available")

    svc_low = service_type.lower()
    score = 40
    if emails:
        score += 15
    if phones:
        score += 10
    score += min(16, len(buying_signals) * 4)

    if any(k in svc_low for k in ("web", "design", "ui", "app")):
        if not is_https:
            score += 16
        if not has_viewport:
            score += 16
        if any(c in tech for c in ("Wix", "WordPress", "Squarespace")):
            score += 8
    elif "seo" in svc_low:
        if not meta_desc:
            score += 14
        if not has_h1:
            score += 10
        if not has_schema:
            score += 12
    elif any(k in svc_low for k in ("perf", "ads", "ppc", "marketing", "growth", "lead")):
        if not has_meta_pixel:
            score += 14
        if not has_gtm and not has_ga:
            score += 14
    elif "social" in svc_low:
        if not socials.get("instagram"):
            score += 12
        if not has_og:
            score += 10
        if not has_meta_pixel:
            score += 10
    else:
        score += min(25, len(gaps) * 5)

    final_score = min(99, max(25, score))
    if final_score >= 76 and (emails or phones) and len(gaps) >= 2:
        heat_tier = "hot"
    elif final_score >= 58:
        heat_tier = "warm"
    else:
        heat_tier = "cold"

    return gaps[:6], tech[:5], buying_signals[:5], final_score, heat_tier


def _build_service_intent_terms(service_type: str) -> str:
    svc = service_type.lower()
    if any(k in svc for k in ("web", "design", "ui", "app")):
        return "pricing services get a quote contact"
    if "seo" in svc:
        return "services blog locations contact"
    if any(k in svc for k in ("perf", "ads", "ppc", "marketing", "growth", "lead")):
        return "shop pricing book demo consultation"
    if "social" in svc:
        return "brand store instagram about contact"
    return "pricing services book demo contact"


async def _search_duckduckgo(client: httpx.AsyncClient, query: str, limit: int) -> list[dict[str, Any]]:
    try:
        resp = await client.post(
            "https://html.duckduckgo.com/html/",
            data={"q": query},
            headers={
                "User-Agent": USER_AGENT,
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        if resp.status_code >= 400:
            return []
        raw = resp.text
        results: list[dict[str, Any]] = []
        links = re.findall(
            r'(?is)<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>(.*?)</a>',
            raw,
        )
        snippets = re.findall(
            r'(?is)<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</div>',
            raw,
        )
        for idx, (href, raw_title) in enumerate(links):
            url = html.unescape(href)
            if "duckduckgo.com/l/?" in url:
                qs = parse_qs(urlparse(url).query)
                if "uddg" in qs:
                    url = unquote(qs["uddg"][0])
            if not url.startswith("http"):
                continue
            snip_raw = ""
            if idx < len(snippets):
                snip_raw = snippets[idx][0] or snippets[idx][1] or ""
            results.append(
                {
                    "title": _clean_text(raw_title),
                    "url": url,
                    "snippet": _clean_text(snip_raw),
                    "source_engine": "DuckDuckGo Web Search",
                }
            )
            if len(results) >= limit:
                break
        return results
    except Exception:
        return []


async def _search_exa(client: httpx.AsyncClient, query: str, limit: int, label: str = "Exa Semantic Search") -> list[dict[str, Any]]:
    try:
        resp = await client.post(
            EXA_MCP_URL,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "User-Agent": USER_AGENT,
            },
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": "web_search_exa", "arguments": {"query": query, "numResults": min(25, limit)}},
            },
        )
        if resp.status_code >= 400:
            return []
        raw = resp.text
        data_lines = [ln[5:].strip() for ln in raw.splitlines() if ln.startswith("data:")]
        payload = json.loads(data_lines[-1] if data_lines else raw)
        text_chunks = [c.get("text", "") for c in (payload.get("result") or {}).get("content", []) if c.get("type") == "text"]
        joined = "\n".join(text_chunks)
        items: list[dict[str, Any]] = []
        for block in re.split(r"\n(?=Title: )", "\n" + joined.strip()):
            block = block.strip()
            if not block.startswith("Title:"):
                continue
            title_m = re.search(r"(?m)^Title:\s*(.+)$", block)
            url_m = re.search(r"(?m)^URL:\s*(https?://\S+)", block)
            if not url_m:
                continue
            items.append(
                {
                    "title": title_m.group(1).strip() if title_m else url_m.group(1),
                    "url": url_m.group(1).strip(),
                    "snippet": block[:400],
                    "source_engine": label,
                }
            )
            if len(items) >= limit:
                break
        return items
    except Exception:
        return []


async def _search_google_via_gemini(
    client: httpx.AsyncClient,
    *,
    industry: str,
    service_type: str,
    location: str,
    client_profile: str,
    max_results: int,
    gemini_key: str,
    gemini_model: str,
) -> tuple[list[dict[str, Any]], list[str], str | None]:
    """Use Gemini API with native Google Search Grounding (`google_search` tool)."""
    if not gemini_key:
        return [], [], "Gemini API key not configured for Google Search Grounding."

    target_ask = min(35, max_results)
    prompt = (
        f"Use Google Search to find {target_ask} REAL high-intent commercial businesses / potential clients matching:\n"
        f"- Industry: {industry}\n"
        f"- Service we want to pitch them: {service_type}\n"
        f"- Location / Market: {location}\n"
        f"- Ideal client profile / keywords: {client_profile or 'active growing companies selling products/services with commercial intent'}\n\n"
        "IMPORTANT: Return REAL direct company websites (NOT digital marketing agencies, NOT generic blog listicles).\n"
        "Return a concise JSON array ONLY with keys: name, website, reason_for_fit, location."
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model}:generateContent"
    body_payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0.25, "maxOutputTokens": 4096},
    }
    resp = await client.post(url, params={"key": gemini_key}, json=body_payload)
    if resp.status_code >= 400:
        return [], [], f"Google Search Grounding HTTP {resp.status_code}: {resp.text[:220]}"

    data = resp.json()
    cand = (data.get("candidates") or [{}])[0]
    grounding = cand.get("groundingMetadata") or {}
    search_queries = grounding.get("webSearchQueries") or []
    chunks = grounding.get("groundingChunks") or []

    text_parts = "\n".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts", []) if p.get("text"))
    reason_by_domain: dict[str, tuple[str, str]] = {}
    cleaned = text_parts.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?|```$", "", cleaned, flags=re.I | re.S).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, list):
            for entry in parsed:
                site = str(entry.get("website") or "")
                dom = urlparse(site).hostname or ""
                dom = dom.lower().lstrip("www.")
                if dom:
                    reason_by_domain[dom] = (
                        str(entry.get("name") or ""),
                        str(entry.get("reason_for_fit") or ""),
                    )
    except Exception:
        pass

    async def resolve_chunk(ch: dict[str, Any]) -> dict[str, Any] | None:
        web = ch.get("web") or {}
        uri = web.get("uri") or ""
        title = web.get("title") or ""
        if not uri:
            return None
        resolved_url = uri
        if "grounding-api-redirect" in uri:
            try:
                head_r = await client.get(uri, follow_redirects=True, timeout=6.0)
                resolved_url = str(head_r.url)
            except Exception:
                return None
        dom = (urlparse(resolved_url).hostname or "").lower().lstrip("www.")
        name_hint, fit_reason = reason_by_domain.get(dom, (title, ""))
        return {
            "title": name_hint or title or dom,
            "url": resolved_url,
            "snippet": fit_reason or f"Discovered via live Google Search ({title})",
            "source_engine": "Google Search (Gemini Grounding)",
        }

    resolved_list = await asyncio.gather(*(resolve_chunk(c) for c in chunks[: target_ask * 2]))
    out = [r for r in resolved_list if r]
    for dom, (nm, rsn) in reason_by_domain.items():
        if len(out) >= target_ask:
            break
        if all(dom not in r["url"] for r in out):
            out.append(
                {
                    "title": nm or dom,
                    "url": f"https://{dom}",
                    "snippet": rsn,
                    "source_engine": "Google Search (Gemini Grounding)",
                }
            )
    return out[:target_ask], search_queries, None


async def discover_lead_candidates(
    *,
    industry: str,
    service_type: str,
    location: str = "Global",
    client_profile: str = "",
    sources: list[str] | None = None,
    engine: str = "auto",
    max_results: int = 25,
) -> dict[str, Any]:
    """Discover up to 100 unique domain candidates across Google Search (Gemini), Exa, and DuckDuckGo using buying-intent queries."""
    sources = sources or ["web"]
    max_results = max(3, min(100, int(max_results)))
    cfg = get_ai_config()
    gemini_key = cfg.get("gemini_api_key", "")
    gemini_model = cfg.get("gemini_model", "gemini-2.5-flash")

    queries_used: list[str] = []
    notes: list[str] = []
    raw_candidates: list[dict[str, Any]] = []

    loc_part = "" if location.strip().lower() in ("", "global", "worldwide", "all") else f" {location.strip()}"
    profile_part = f" {client_profile.strip()}" if client_profile.strip() else ""
    intent_terms = _build_service_intent_terms(service_type)

    async with httpx.AsyncClient(timeout=25.0, follow_redirects=True) as client:
        use_gemini = engine in ("auto", "google_gemini") and bool(gemini_key)
        if engine == "google_gemini" and not gemini_key:
            notes.append("Gemini API key is not configured in Settings — switched to Live Web Search (DuckDuckGo + Exa).")

        if use_gemini:
            g_cands, g_queries, g_err = await _search_google_via_gemini(
                client,
                industry=industry,
                service_type=service_type,
                location=location or "Global",
                client_profile=client_profile,
                max_results=max_results,
                gemini_key=gemini_key,
                gemini_model=gemini_model,
            )
            raw_candidates.extend(g_cands)
            queries_used.extend(g_queries)
            if g_err:
                notes.append(g_err)

        if engine != "google_gemini" or len(raw_candidates) < max_results:
            search_jobs = []
            per_q = 25 if max_results >= 40 else 15
            if "web" in sources:
                q_variants = [
                    f"{industry}{loc_part}{profile_part} official website contact",
                    f"{industry}{loc_part}{profile_part} {intent_terms}",
                    f"{industry}{loc_part} pricing OR book demo OR get quote",
                    f"best {industry} companies brands{loc_part}{profile_part}",
                ]
                for idx, q in enumerate(q_variants):
                    queries_used.append(q)
                    search_jobs.append(_search_exa(client, q, per_q))
                    if idx < 2:
                        search_jobs.append(_search_duckduckgo(client, q, per_q))

            if "linkedin" in sources:
                q_li = f"site:linkedin.com/company {industry}{loc_part}{profile_part}"
                queries_used.append(q_li)
                search_jobs.append(_search_exa(client, q_li, per_q, label="Exa (LinkedIn)"))

            if "instagram" in sources:
                q_ig = f"site:instagram.com {industry}{loc_part}{profile_part} shop OR services"
                queries_used.append(q_ig)
                search_jobs.append(_search_exa(client, q_ig, per_q, label="Exa (Instagram)"))

            if "directories" in sources:
                q_dir = f"{industry}{loc_part} directory clutch OR goodfirms OR yelp OR g2"
                queries_used.append(q_dir)
                search_jobs.append(_search_duckduckgo(client, q_dir, per_q))

            batches = await asyncio.gather(*search_jobs, return_exceptions=True)
            for batch in batches:
                if isinstance(batch, list):
                    raw_candidates.extend(batch)

    deduped: list[dict[str, Any]] = []
    seen_domains: set[str] = set()
    for c in raw_candidates:
        url = str(c.get("url") or "")
        if not is_safe_public_url(url):
            continue
        dom = (urlparse(url).hostname or "").lower().lstrip("www.")
        if not dom or dom in seen_domains:
            continue
        seen_domains.add(dom)
        deduped.append(c)
        if len(deduped) >= max_results:
            break

    return {
        "industry": industry,
        "service_type": service_type,
        "location": location,
        "engine_used": "Google Search (Gemini) + Multi-Query Intent Search" if use_gemini else "Multi-Query Intent Search (Exa + DuckDuckGo)",
        "queries_executed": list(dict.fromkeys(queries_used)),
        "notes": notes,
        "candidates": deduped,
        "total_discovered": len(deduped),
    }


async def _enrich_lead_candidate(client: httpx.AsyncClient, cand: dict[str, Any], service_type: str) -> dict[str, Any] | None:
    url = cand["url"]
    if not is_safe_public_url(url):
        return None
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().lstrip("www.")
    is_aggregator = any(agg in host for agg in AGGREGATOR_HOSTS)

    emails: list[str] = []
    phones: list[str] = []
    socials: dict[str, str] = {}
    description = cand.get("snippet") or ""
    company_name = cand.get("title") or host
    gaps: list[str] = []
    tech: list[str] = []
    buying_signals: list[str] = []
    fit_score = 45
    heat_tier = "warm"
    scrape_status = "snippet_only"
    final_url = url

    try:
        resp = await client.get(
            url,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
            follow_redirects=True,
            timeout=6.5,
        )
        final_url = str(resp.url)
        if resp.status_code < 400 and "text/html" in (resp.headers.get("content-type") or "").lower():
            raw_html = resp.text[:280000]
            visible = _clean_text(raw_html)
            page_title_m = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw_html)
            site_name = _extract_meta(raw_html, "og:site_name")
            if site_name and len(site_name) < 60:
                company_name = site_name
            elif page_title_m and (not company_name or len(company_name) < 3):
                company_name = _clean_text(page_title_m.group(1)).split("|")[0].split("—")[0].strip()[:70]

            meta_desc = _extract_meta(raw_html, "description")
            if meta_desc:
                description = meta_desc
            emails = _extract_emails(raw_html, visible)
            phones = _extract_phones(raw_html, visible)
            socials = _extract_socials(raw_html)

            if not emails and not is_aggregator and host not in ("linkedin.com", "instagram.com", "facebook.com"):
                base_root = f"{urlparse(final_url).scheme}://{urlparse(final_url).netloc}"
                for path_suffix in ("/contact", "/contact-us"):
                    contact_url = urljoin(base_root, path_suffix)
                    if contact_url == final_url:
                        continue
                    try:
                        c_resp = await client.get(
                            contact_url,
                            headers={"User-Agent": USER_AGENT},
                            follow_redirects=True,
                            timeout=4.5,
                        )
                        if c_resp.status_code < 400 and "text/html" in (c_resp.headers.get("content-type") or "").lower():
                            c_html = c_resp.text[:180000]
                            c_vis = _clean_text(c_html)
                            emails.extend(e for e in _extract_emails(c_html, c_vis) if e not in emails)
                            phones.extend(p for p in _extract_phones(c_html, c_vis) if p not in phones)
                            if emails:
                                break
                    except Exception:
                        pass

            if not is_aggregator and host not in ("linkedin.com", "instagram.com"):
                gaps, tech, buying_signals, fit_score, heat_tier = _audit_website_signals(
                    final_url, raw_html, visible, service_type, socials, emails, phones
                )
            else:
                fit_score = 52
                heat_tier = "cold"
                gaps = ["Directory / Social listing — verify company domain directly"]
            scrape_status = "scraped"
    except Exception as exc:
        heat_tier = "cold"
        scrape_status = f"unreachable ({type(exc).__name__})"

    return {
        "company_name": company_name[:90] if company_name else host,
        "domain": host,
        "website": final_url,
        "description": description[:320],
        "emails": emails[:5],
        "phones": phones[:3],
        "socials": socials,
        "gaps": gaps,
        "tech_stack": tech,
        "buying_signals": buying_signals,
        "fit_score": fit_score,
        "heat_tier": heat_tier,
        "source_engine": cand.get("source_engine", "Web Search"),
        "scrape_status": scrape_status,
        "scraped_at": utc_now(),
    }


async def enrich_lead_batch(candidates: list[dict[str, Any]], service_type: str) -> list[dict[str, Any]]:
    """Scrape contact info, buying-intent signals, and gaps for a batch of candidate URLs concurrently."""
    if not candidates:
        return []
    sem = asyncio.Semaphore(10)
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:

        async def _guarded(c: dict[str, Any]):
            async with sem:
                return await _enrich_lead_candidate(client, c, service_type)

        rows = await asyncio.gather(*(_guarded(c) for c in candidates[:100]))
    leads = [r for r in rows if r is not None]
    leads.sort(key=lambda x: (1 if x["emails"] else 0, x["fit_score"]), reverse=True)
    return leads


async def run_realtime_lead_scrape(
    *,
    industry: str,
    service_type: str,
    location: str = "Global",
    client_profile: str = "",
    sources: list[str] | None = None,
    engine: str = "auto",
    max_results: int = 25,
) -> dict[str, Any]:
    """Single-call discovery + enrichment up to 100 leads."""
    disc = await discover_lead_candidates(
        industry=industry,
        service_type=service_type,
        location=location,
        client_profile=client_profile,
        sources=sources,
        engine=engine,
        max_results=max_results,
    )
    leads = await enrich_lead_batch(disc["candidates"], service_type)
    leads.sort(key=lambda x: (1 if x["heat_tier"] == "hot" else 0, 1 if x["emails"] else 0, x["fit_score"]), reverse=True)
    return {
        "industry": industry,
        "service_type": service_type,
        "location": location,
        "engine_used": f"{disc['engine_used']} + Live Scraper",
        "queries_executed": disc["queries_executed"],
        "notes": disc["notes"],
        "total_leads": len(leads),
        "leads": leads,
        "scraped_at": utc_now(),
    }


async def generate_lead_pitch(lead: dict[str, Any], service_type: str) -> dict[str, str]:
    """Generate a tailored outreach message using verified website gaps & configured AI provider."""
    cfg = get_ai_config()
    gaps = lead.get("gaps") or []
    company = lead.get("company_name") or lead.get("domain") or "there"
    website = lead.get("website") or ""
    desc = lead.get("description") or ""

    sys_prompt = (
        "You write concise, high-converting B2B cold outreach emails for a digital agency. "
        "Reference ONLY the verified company details and observed website gaps provided. Never invent metrics or fake case studies."
    )
    user_prompt = (
        f"Target Business: {company}\nWebsite: {website}\nDescription: {desc}\n"
        f"Service We Offer: {service_type}\nObserved Website/Marketing Gaps: {', '.join(gaps) or 'General growth audit'}\n\n"
        "Write a crisp 100-130 word cold email (Subject + Body) offering a quick audit focused on those observed gaps."
    )

    provider = cfg["provider"]
    try:
        if provider == "gemini" and cfg["gemini_api_key"]:
            txt = await _call_gemini(user_prompt, system_instruction=sys_prompt, api_key=cfg["gemini_api_key"], model=cfg["gemini_model"])
            return {"pitch": txt, "provider": f"Gemini ({cfg['gemini_model']})"}
        if provider == "anthropic" and cfg["anthropic_api_key"]:
            txt = await _call_anthropic(user_prompt, system_instruction=sys_prompt, api_key=cfg["anthropic_api_key"], model=cfg["anthropic_model"])
            return {"pitch": txt, "provider": f"Claude ({cfg['anthropic_model']})"}
        if provider == "openai_compatible" and cfg["openai_api_key"]:
            txt = await _call_openai_compatible(
                [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                api_key=cfg["openai_api_key"],
                base_url=cfg["openai_base_url"],
                model=cfg["openai_model"],
            )
            return {"pitch": txt, "provider": f"OpenAI-Compatible ({cfg['openai_model']})"}
    except Exception as exc:
        fallback_gap = gaps[0] if gaps else f"improving {service_type.lower()} performance"
        return {
            "pitch": (
                f"Subject: Quick {service_type} idea for {company}\n\n"
                f"Hi {company} team,\n\n"
                f"I was reviewing {website} and noticed an immediate growth opportunity around: {fallback_gap}.\n\n"
                f"We specialize in {service_type} for companies in your space and put together a 2-minute breakdown "
                f"of what fixing this could unlock for conversions.\n\n"
                f"Want me to send over the short audit?"
            ),
            "provider": f"Template Fallback ({exc})",
        }

    gap_bullets = "\n".join(f"- {g}" for g in gaps[:3]) or f"- Tailored {service_type} audit"
    return {
        "pitch": (
            f"Subject: Quick {service_type} audit for {company}\n\n"
            f"Hi {company} team,\n\n"
            f"I just checked {website} and spotted a few specific opportunities:\n{gap_bullets}\n\n"
            f"We help teams with {service_type}. Happy to record a 2-minute walkthrough showing how to fix these—interested?"
        ),
        "provider": "Evidence Template (Add Gemini/ChatGPT/Claude key in Settings for AI rewrite)",
    }
