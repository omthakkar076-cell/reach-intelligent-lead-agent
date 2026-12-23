"""Real-time internet lead discovery (up to 100 leads), Google Search grounding, buying-intent scoring, and website contact/audit scraper."""

from __future__ import annotations

import asyncio
import html
import ipaddress
import json
import re
import socket
import uuid
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx

from .ai_provider import _call_anthropic, _call_gemini, _call_openai_compatible, get_ai_config
from .db import get_active_user_id, get_conn, json_dumps, utc_now
from .verification_engine import (
    detect_duplicates,
    evaluate_quality,
    validate_phone,
    verify_email_5tier,
)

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
    "trustpilot.com",
    "glassdoor.com",
    "foursquare.com",
)

SOCIAL_ONLY_HOSTS = (
    "linkedin.com",
    "instagram.com",
    "facebook.com",
    "fb.com",
    "linktr.ee",
    "bio.site",
    "beacons.ai",
    "carrd.co",
    "taplink.cc",
)

EDITORIAL_SKIP_HOSTS = (
    "wikipedia.org",
    "reddit.com",
    "quora.com",
    "medium.com",
    "forbes.com",
    "youtube.com",
    "youtu.be",
    "pinterest.com",
    "tiktok.com",
    "github.com",
)

PARKED_PHRASES = (
    "this domain is for sale",
    "domain is available for purchase",
    "buy this domain",
    "parked free",
    "courtesy of godaddy",
    "account suspended",
    "site is under construction",
    "coming soon",
    "website coming soon",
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


def _extract_json_ld(raw_html: str) -> dict[str, Any]:
    """Extract structured Schema.org JSON-LD facts (emails, phones, @type, location, official URL)."""
    emails: list[str] = []
    phones: list[str] = []
    types: list[str] = []
    same_as: list[str] = []
    city_parts: list[str] = []
    official_url = ""

    def _walk(node: Any) -> None:
        nonlocal official_url
        if isinstance(node, list):
            for item in node:
                _walk(item)
            return
        if not isinstance(node, dict):
            return
        t = node.get("@type")
        if isinstance(t, str) and t not in types:
            types.append(t)
        elif isinstance(t, list):
            for x in t:
                if isinstance(x, str) and x not in types:
                    types.append(x)
        em = node.get("email")
        if isinstance(em, str) and "@" in em:
            em_clean = em.replace("mailto:", "").strip()
            if em_clean not in emails:
                emails.append(em_clean)
        tel = node.get("telephone")
        if isinstance(tel, str) and len(re.sub(r"\D", "", tel)) >= 7 and tel.strip() not in phones:
            phones.append(tel.strip())
        u = node.get("url")
        if isinstance(u, str) and u.startswith("http") and not official_url:
            official_url = u.strip()
        sa = node.get("sameAs")
        if isinstance(sa, str) and sa.startswith("http"):
            same_as.append(sa)
        elif isinstance(sa, list):
            for s in sa:
                if isinstance(s, str) and s.startswith("http"):
                    same_as.append(s)
        addr = node.get("address")
        if isinstance(addr, dict):
            loc = addr.get("addressLocality") or addr.get("addressRegion") or ""
            country = addr.get("addressCountry") or ""
            label = ", ".join(p for p in (str(loc).strip(), str(country).strip()) if p)
            if label and label not in city_parts:
                city_parts.append(label)
        for v in node.values():
            if isinstance(v, (dict, list)):
                _walk(v)

    for block in re.findall(r'(?is)<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', raw_html):
        try:
            _walk(json.loads(block.strip()))
        except Exception:
            continue

    return {
        "emails": emails[:4],
        "phones": phones[:3],
        "types": types[:6],
        "same_as": same_as[:6],
        "location": city_parts[0] if city_parts else "",
        "official_url": official_url,
    }


def _classify_company_type(
    host: str,
    visible_text: str,
    snippet: str,
    tech: list[str],
    schema_types: list[str],
    is_social_or_dir: bool,
) -> str:
    """Classify business entity stage/type from verified observed text & structured signals only."""
    hay = f"{visible_text[:8000]} {snippet}".lower()
    st_low = " ".join(schema_types).lower()

    if any(k in tech for k in ("Shopify", "WooCommerce")) or any(
        k in hay for k in ("add to cart", "shop now", "free shipping", "checkout", "our collection")
    ):
        return "ecommerce"
    if any(
        k in hay
        for k in (
            "y combinator",
            "seed round",
            "series a",
            "series b",
            "product hunt",
            "venture-backed",
            "early access",
            "join waitlist",
            "saas platform",
            "startup",
            "founded in 202",
        )
    ) or (
        (host.endswith(".ai") or host.endswith(".io"))
        and any(k in hay for k in ("pricing", "book a demo", "get started", "api"))
    ):
        return "startup"
    if any(
        k in hay
        for k in (
            "digital agency",
            "marketing agency",
            "web agency",
            "design studio",
            "creative agency",
            "software agency",
            "development studio",
            "case studies",
            "our clients",
        )
    ):
        return "agency"
    if any(
        k in hay
        for k in ("fortune 500", "investor relations", "annual report", "global offices", "soc 2", "iso 27001", "enterprise")
    ):
        return "enterprise"
    if is_social_or_dir or any(
        k in st_low for k in ("localbusiness", "dentist", "restaurant", "clinic", "store", "legalservice")
    ) or any(
        k in hay for k in ("opening hours", "visit us", "book an appointment", "walk-ins", "clinic", "near me", "call us today")
    ):
        return "local_smb"
    return "company"


def _candidate_dedupe_key(url: str) -> str:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().lstrip("www.")
    if not host:
        return ""
    if any(h in host for h in SOCIAL_ONLY_HOSTS) or any(h in host for h in AGGREGATOR_HOSTS):
        path = "/".join(p for p in parsed.path.split("/") if p)[:80].lower()
        return f"{host}/{path}" if path else host
    return host


def normalize_company_key(name: str) -> str:
    """Normalize a company name for strict cross-run deduplication."""
    cleaned = re.sub(r"[^a-z0-9]", "", str(name or "").lower())
    return cleaned if len(cleaned) >= 3 else ""


def _normalize_exclude_entry(raw: str) -> str:
    s = str(raw or "").strip().lower()
    if not s:
        return ""
    if s.startswith("http://") or s.startswith("https://"):
        return _candidate_dedupe_key(s)
    return s.lstrip("www.").strip("/")


def get_excluded_lead_sets(
    extra_domains: list[str] | None = None,
    extra_companies: list[str] | None = None,
) -> tuple[set[str], set[str]]:
    """Return persistent per-profile sets of previously scraped domain/listing keys and normalized company keys."""
    uid = get_active_user_id()
    dom_keys: set[str] = set()
    comp_keys: set[str] = set()
    try:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT lead_key, domain, company_key FROM scraped_lead_history WHERE user_id = ?",
                (uid,),
            ).fetchall()
            for r in rows:
                if r["lead_key"]:
                    raw_lk = str(r["lead_key"]).lower()
                    dom_keys.add(raw_lk.split("::", 1)[1] if "::" in raw_lk else raw_lk)
                if r["domain"]:
                    dom_keys.add(str(r["domain"]).lower().lstrip("www."))
                if r["company_key"]:
                    comp_keys.add(str(r["company_key"]).lower())
    except Exception:
        pass
    for d in extra_domains or []:
        nd = _normalize_exclude_entry(d)
        if nd:
            dom_keys.add(nd)
    for c in extra_companies or []:
        nc = normalize_company_key(c)
        if nc:
            comp_keys.add(nc)
    return dom_keys, comp_keys


def get_excluded_lead_count() -> int:
    uid = get_active_user_id()
    try:
        with get_conn() as conn:
            row = conn.execute("SELECT COUNT(*) AS c FROM scraped_lead_history WHERE user_id = ?", (uid,)).fetchone()
            return int(row["c"] or 0)
    except Exception:
        return 0


def _is_excluded_lead(
    *,
    url: str = "",
    domain: str = "",
    company_name: str = "",
    dom_keys: set[str],
    comp_keys: set[str],
) -> bool:
    if url:
        k = _candidate_dedupe_key(url)
        if k and k in dom_keys:
            return True
    if domain:
        d = domain.lower().lstrip("www.")
        if d in dom_keys:
            return True
    if company_name:
        ck = normalize_company_key(company_name)
        if ck and ck in comp_keys:
            return True
    return False


def save_lead_scrape_report(payload: dict[str, Any]) -> dict[str, Any]:
    """Persist a Lead Scraper batch under Saved Reports -> Leads Scraper and register all scraped leads to exclude from future runs."""
    leads = list(payload.get("leads") or [])
    industry = str(payload.get("industry") or "General").strip() or "General"
    service_type = str(payload.get("service_type") or "Outreach").strip() or "Outreach"
    location = str(payload.get("location") or "Global").strip() or "Global"
    company_type = str(payload.get("company_type") or "all").strip() or "all"
    accuracy_mode = str(payload.get("accuracy_mode") or "deep").strip() or "deep"
    engine_used = str(payload.get("engine_used") or "Live Scraper").strip()
    queries = list(payload.get("queries_executed") or [])
    notes = list(payload.get("notes") or [])
    created_at = str(payload.get("scraped_at") or utc_now())
    report_id = str(payload.get("id") or f"leadrep_{uuid.uuid4().hex[:12]}")
    title = str(payload.get("title") or f"{industry} · {service_type} ({location})")
    hot_count = sum(1 for l in leads if l.get("heat_tier") == "hot")

    uid = get_active_user_id()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO lead_scrape_reports
            (id, user_id, title, industry, service_type, location, company_type, accuracy_mode, engine_used, queries_json, notes_json, total_leads, hot_leads, leads_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                report_id,
                uid,
                title,
                industry,
                service_type,
                location,
                company_type,
                accuracy_mode,
                engine_used,
                json_dumps(queries),
                json_dumps(notes),
                len(leads),
                hot_count,
                json_dumps(leads),
                created_at,
            ),
        )
        for lead in leads:
            website = str(lead.get("website") or lead.get("listing_url") or "").strip()
            domain = str(lead.get("domain") or "").lower().lstrip("www.")
            lkey = _candidate_dedupe_key(website) if website else domain
            if not lkey:
                lkey = normalize_company_key(str(lead.get("company_name") or ""))
            if not lkey:
                continue
            comp_key = normalize_company_key(str(lead.get("company_name") or domain))
            scoped_key = f"{uid}::{lkey}"
            conn.execute(
                """
                INSERT OR IGNORE INTO scraped_lead_history
                (lead_key, user_id, domain, company_key, website, company_name, report_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scoped_key,
                    uid,
                    domain or lkey,
                    comp_key,
                    website,
                    str(lead.get("company_name") or domain)[:120],
                    report_id,
                    created_at,
                ),
            )

    return {
        "id": report_id,
        "title": title,
        "industry": industry,
        "service_type": service_type,
        "location": location,
        "company_type": company_type,
        "accuracy_mode": accuracy_mode,
        "engine_used": engine_used,
        "queries_executed": queries,
        "notes": notes,
        "total_leads": len(leads),
        "hot_leads": hot_count,
        "leads": leads,
        "created_at": created_at,
    }


def list_lead_scrape_reports(q: str = "") -> list[dict[str, Any]]:
    uid = get_active_user_id()
    term = f"%{q.strip()}%"
    with get_conn() as conn:
        if q.strip():
            rows = conn.execute(
                """
                SELECT * FROM lead_scrape_reports
                WHERE user_id = ? AND (title LIKE ? OR industry LIKE ? OR service_type LIKE ? OR location LIKE ?)
                ORDER BY created_at DESC LIMIT 100
                """,
                (uid, term, term, term, term),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM lead_scrape_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
                (uid,),
            ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        out.append(
            {
                "id": r["id"],
                "title": r["title"],
                "industry": r["industry"],
                "service_type": r["service_type"],
                "location": r["location"],
                "company_type": r["company_type"],
                "accuracy_mode": r["accuracy_mode"],
                "engine_used": r["engine_used"],
                "queries_executed": json.loads(r["queries_json"]),
                "notes": json.loads(r["notes_json"]),
                "total_leads": int(r["total_leads"]),
                "hot_leads": int(r["hot_leads"]),
                "leads": json.loads(r["leads_json"]),
                "created_at": r["created_at"],
            }
        )
    return out


def delete_lead_scrape_report(report_id: str) -> bool:
    uid = get_active_user_id()
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM lead_scrape_reports WHERE id = ? AND user_id = ?", (report_id, uid))
        return cur.rowcount > 0


def _is_editorial_listicle(url: str, title: str) -> bool:
    low_u = url.lower()
    low_t = title.lower().strip()
    if any(h in low_u for h in EDITORIAL_SKIP_HOSTS):
        return True
    if re.search(r"/(?:top|best)-\d+-", low_u) or re.match(r"^(?:top|best)\s+\d+\b|\d+\s+best\b", low_t):
        return True
    return False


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
    company_type: str = "all",
    sources: list[str] | None = None,
    engine: str = "auto",
    max_results: int = 25,
    exclude_domains: list[str] | None = None,
    exclude_companies: list[str] | None = None,
) -> dict[str, Any]:
    """Discover up to 100 unique business candidates across Google Search (Gemini), Exa, and DuckDuckGo, excluding previously scraped leads."""
    sources = list(sources or ["web"])
    if company_type == "no_website":
        for extra_src in ("instagram", "directories"):
            if extra_src not in sources:
                sources.append(extra_src)
    max_results = max(3, min(100, int(max_results)))
    cfg = get_ai_config()
    gemini_key = cfg.get("gemini_api_key", "")
    gemini_model = cfg.get("gemini_model", "gemini-2.5-flash")

    queries_used: list[str] = []
    notes: list[str] = []
    raw_candidates: list[dict[str, Any]] = []

    loc_part = "" if location.strip().lower() in ("", "global", "worldwide", "all") else f" {location.strip()}"
    type_hint = {
        "startup": " startup OR SaaS OR seed",
        "ecommerce": " shop OR ecommerce OR online store",
        "local_smb": " local business contact",
        "agency": " agency OR consulting",
        "no_website": " instagram OR linktree OR whatsapp",
    }.get(company_type, "")
    profile_part = f" {client_profile.strip()}{type_hint}".rstrip() if (client_profile.strip() or type_hint) else ""
    intent_terms = _build_service_intent_terms(service_type)

    async with httpx.AsyncClient(timeout=25.0, follow_redirects=True) as client:
        use_gemini = engine in ("auto", "google_gemini") and bool(gemini_key)
        if engine == "google_gemini" and not gemini_key:
            notes.append("Gemini API key is not configured in Settings — switched to Live Web Search (DuckDuckGo + Exa).")

        if use_gemini:
            extra_profile = f"{client_profile} ({company_type})".strip() if company_type != "all" else client_profile
            g_cands, g_queries, g_err = await _search_google_via_gemini(
                client,
                industry=industry,
                service_type=service_type,
                location=location or "Global",
                client_profile=extra_profile,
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
            if company_type == "no_website":
                q_nw_1 = f"site:instagram.com {industry}{loc_part} whatsapp OR contact OR booking OR dm"
                q_nw_2 = f"site:facebook.com {industry}{loc_part} contact OR whatsapp OR hours"
                q_nw_3 = f"site:linktr.ee {industry}{loc_part}"
                q_nw_4 = f"{industry}{loc_part} \"coming soon\" OR \"under construction\" contact"
                for q, lbl in (
                    (q_nw_1, "Exa (IG No-Website)"),
                    (q_nw_2, "Exa (FB No-Website)"),
                    (q_nw_3, "Exa (Linktree)"),
                    (q_nw_4, "DuckDuckGo (Coming Soon)"),
                ):
                    queries_used.append(q)
                    if lbl.startswith("DuckDuckGo"):
                        search_jobs.append(_search_duckduckgo(client, q, per_q))
                    else:
                        search_jobs.append(_search_exa(client, q, per_q, label=lbl))
            elif "web" in sources:
                q_variants = [
                    f"{industry}{loc_part}{profile_part} official website contact",
                    f"{industry}{loc_part}{profile_part} {intent_terms}",
                    f"{industry}{loc_part}{profile_part} pricing OR book demo OR get quote",
                ]
                if company_type == "startup":
                    q_variants.append(f"site:ycombinator.com/companies OR producthunt {industry}{loc_part}")
                else:
                    q_variants.append(f"{industry} brands companies{loc_part}{profile_part}")
                for idx, q in enumerate(q_variants):
                    queries_used.append(q)
                    search_jobs.append(_search_exa(client, q, per_q))
                    if idx < 2:
                        search_jobs.append(_search_duckduckgo(client, q, per_q))

            if "linkedin" in sources:
                q_li = f"site:linkedin.com/company {industry}{loc_part}{profile_part}"
                queries_used.append(q_li)
                search_jobs.append(_search_exa(client, q_li, per_q, label="Exa (LinkedIn)"))

            if "instagram" in sources and company_type != "no_website":
                q_ig = f"site:instagram.com {industry}{loc_part}{profile_part} shop OR services"
                queries_used.append(q_ig)
                search_jobs.append(_search_exa(client, q_ig, per_q, label="Exa (Instagram)"))

            if "directories" in sources:
                q_dir = f"{industry}{loc_part} directory clutch OR goodfirms OR yelp OR justdial"
                queries_used.append(q_dir)
                search_jobs.append(_search_duckduckgo(client, q_dir, per_q))

            batches = await asyncio.gather(*search_jobs, return_exceptions=True)
            for batch in batches:
                if isinstance(batch, list):
                    raw_candidates.extend(batch)

    dom_excl, comp_excl = get_excluded_lead_sets(exclude_domains, exclude_companies)
    skipped_previous = 0
    deduped: list[dict[str, Any]] = []
    seen_keys: set[str] = set()
    for c in raw_candidates:
        url = str(c.get("url") or "")
        title = str(c.get("title") or "")
        if not is_safe_public_url(url):
            continue
        if _is_editorial_listicle(url, title):
            continue
        key = _candidate_dedupe_key(url)
        if not key or key in seen_keys:
            continue
        if _is_excluded_lead(url=url, company_name=title, dom_keys=dom_excl, comp_keys=comp_excl):
            skipped_previous += 1
            continue
        seen_keys.add(key)
        deduped.append(c)
        if len(deduped) >= max_results:
            break

    if skipped_previous > 0:
        notes.append(f"Excluded {skipped_previous} previously scraped lead(s) already saved in Reports.")

    return {
        "industry": industry,
        "service_type": service_type,
        "location": location,
        "company_type": company_type,
        "engine_used": "Google Search (Gemini) + Multi-Query Intent Search" if use_gemini else "Multi-Query Intent Search (Exa + DuckDuckGo)",
        "queries_executed": list(dict.fromkeys(queries_used)),
        "notes": notes,
        "candidates": deduped,
        "total_discovered": len(deduped),
        "excluded_count": skipped_previous,
    }


async def _enrich_lead_candidate(
    client: httpx.AsyncClient,
    cand: dict[str, Any],
    service_type: str,
    accuracy_mode: str = "deep",
) -> dict[str, Any] | None:
    url = cand["url"]
    if not is_safe_public_url(url):
        return None
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().lstrip("www.")
    is_aggregator = any(agg in host for agg in AGGREGATOR_HOSTS)
    is_social = any(soc in host for soc in SOCIAL_ONLY_HOSTS)
    is_listing_only = is_aggregator or is_social

    snippet_text = cand.get("snippet") or ""
    emails: list[str] = _extract_emails("", snippet_text)
    phones: list[str] = _extract_phones("", snippet_text)
    socials: dict[str, str] = {}
    if is_social:
        for key in ("linkedin", "instagram", "facebook"):
            if key in host:
                socials[key] = url
    description = snippet_text
    company_name = cand.get("title") or host
    gaps: list[str] = []
    tech: list[str] = []
    buying_signals: list[str] = []
    fit_score = 45
    heat_tier = "warm"
    scrape_status = "snippet_only"
    final_url = url
    listing_url: str | None = url if is_listing_only else None
    has_website = not is_listing_only
    website_status = "no_website" if is_listing_only else "has_website"
    verification_level = "snippet_verified" if is_listing_only else "unverified"
    schema_types: list[str] = []
    verified_location = ""

    primary_timeout = 9.5 if accuracy_mode == "deep" else 6.0
    subpage_timeout = 6.0 if accuracy_mode == "deep" else 4.0

    try:
        resp = await client.get(
            url,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
            follow_redirects=True,
            timeout=primary_timeout,
        )
        final_url = str(resp.url)
        final_host = (urlparse(final_url).hostname or host).lower().lstrip("www.")
        is_listing_only = any(agg in final_host for agg in AGGREGATOR_HOSTS) or any(soc in final_host for soc in SOCIAL_ONLY_HOSTS)

        if resp.status_code >= 400:
            if not is_listing_only:
                has_website = False
                website_status = "broken_or_parked"
                gaps = [f"Website returned HTTP {resp.status_code} (broken/inaccessible site — high Web Dev opportunity)"]
            scrape_status = f"http_{resp.status_code}"
        elif "text/html" in (resp.headers.get("content-type") or "").lower():
            raw_html = resp.text[:320000]
            visible = _clean_text(raw_html)
            vis_low = visible.lower()

            is_parked = (len(visible) < 1200) and any(p in vis_low for p in PARKED_PHRASES)
            page_title_m = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw_html)
            site_name = _extract_meta(raw_html, "og:site_name")
            if site_name and len(site_name) < 60:
                company_name = site_name
            elif page_title_m and (not company_name or len(company_name) < 3):
                company_name = _clean_text(page_title_m.group(1)).split("|")[0].split("—")[0].strip()[:70]

            meta_desc = _extract_meta(raw_html, "description")
            if meta_desc:
                description = meta_desc

            jld = _extract_json_ld(raw_html)
            schema_types = jld["types"]
            verified_location = jld["location"]

            for e in [*jld["emails"], *_extract_emails(raw_html, visible)]:
                if e.lower() not in {x.lower() for x in emails}:
                    emails.append(e)
            for p in [*jld["phones"], *_extract_phones(raw_html, visible)]:
                d_new = re.sub(r"\D", "", p)
                if d_new and d_new not in {re.sub(r"\D", "", x) for x in phones}:
                    phones.append(p)
            socials = {**socials, **_extract_socials(raw_html)}

            if is_listing_only:
                ext_url = jld["official_url"]
                if ext_url and not any(h in ext_url.lower() for h in (*AGGREGATOR_HOSTS, *SOCIAL_ONLY_HOSTS)):
                    has_website = True
                    website_status = "has_website"
                    final_url = ext_url
                else:
                    has_website = False
                    website_status = "no_website"
                verification_level = "snippet_verified"
                gaps = ["No standalone business website verified — operating via social/directory listing"]
                if "website" in service_type.lower() or "web" in service_type.lower():
                    fit_score = 88 if (emails or phones) else 72
                    heat_tier = "hot" if (emails or phones) else "warm"
                else:
                    fit_score = 62 if (emails or phones) else 50
                    heat_tier = "warm" if (emails or phones) else "cold"
                if emails:
                    buying_signals.append("Direct Email Available")
                if phones:
                    buying_signals.append("Direct Phone / WhatsApp Available")
                buying_signals.append("No Standalone Website")
            elif is_parked:
                has_website = False
                website_status = "broken_or_parked"
                verification_level = "verified_live"
                gaps = ["Domain is parked or 'Coming Soon / Under Construction' — ready for website launch"]
                buying_signals.append("Domain Registered · Site Not Built Yet")
                fit_score = 82 if (emails or phones) else 65
                heat_tier = "hot" if (emails or phones) else "warm"
            else:
                has_website = True
                website_status = "has_website"
                verification_level = "verified_live"
                if accuracy_mode == "deep" or not emails or not phones:
                    base_root = f"{urlparse(final_url).scheme}://{urlparse(final_url).netloc}"
                    subpaths = ("/contact", "/contact-us", "/about", "/about-us") if accuracy_mode == "deep" else ("/contact", "/contact-us")
                    for path_suffix in subpaths:
                        contact_url = urljoin(base_root, path_suffix)
                        if contact_url == final_url:
                            continue
                        try:
                            c_resp = await client.get(
                                contact_url,
                                headers={"User-Agent": USER_AGENT},
                                follow_redirects=True,
                                timeout=subpage_timeout,
                            )
                            if c_resp.status_code < 400 and "text/html" in (c_resp.headers.get("content-type") or "").lower():
                                c_html = c_resp.text[:200000]
                                c_vis = _clean_text(c_html)
                                c_jld = _extract_json_ld(c_html)
                                if not verified_location and c_jld["location"]:
                                    verified_location = c_jld["location"]
                                for e in [*c_jld["emails"], *_extract_emails(c_html, c_vis)]:
                                    if e.lower() not in {x.lower() for x in emails}:
                                        emails.append(e)
                                for p in [*c_jld["phones"], *_extract_phones(c_html, c_vis)]:
                                    d_new = re.sub(r"\D", "", p)
                                    if d_new and d_new not in {re.sub(r"\D", "", x) for x in phones}:
                                        phones.append(p)
                                if emails and phones:
                                    break
                        except Exception:
                            pass

                gaps, tech, buying_signals, fit_score, heat_tier = _audit_website_signals(
                    final_url, raw_html, visible, service_type, socials, emails, phones
                )
            scrape_status = "scraped"
    except Exception as exc:
        if is_listing_only:
            has_website = False
            website_status = "no_website"
            verification_level = "snippet_verified"
            gaps = ["No standalone business website verified — social/directory presence only"]
            if emails:
                buying_signals.append("Direct Email in Listing")
            if phones:
                buying_signals.append("Direct Phone/WhatsApp in Listing")
            fit_score = 78 if (emails or phones) else 56
            heat_tier = "hot" if (emails or phones) and ("web" in service_type.lower()) else "warm"
        else:
            has_website = False
            website_status = "broken_or_parked"
            verification_level = "unverified"
            heat_tier = "cold"
            fit_score = 40
            gaps = [f"Website unreachable ({type(exc).__name__}) — may need hosting/website rebuild"]
        scrape_status = f"unreachable ({type(exc).__name__})"

    visible_for_stage = description if scrape_status != "scraped" else f"{company_name} {description}"
    company_stage = _classify_company_type(host, visible_for_stage, snippet_text, tech, schema_types, is_listing_only)

    return {
        "company_name": company_name[:90] if company_name else host,
        "domain": host,
        "website": final_url,
        "listing_url": listing_url,
        "has_website": has_website,
        "website_status": website_status,
        "company_type": company_stage,
        "verification_level": verification_level,
        "verified_location": verified_location or None,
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


async def enrich_lead_batch(
    candidates: list[dict[str, Any]],
    service_type: str,
    accuracy_mode: str = "deep",
    exclude_domains: list[str] | None = None,
    exclude_companies: list[str] | None = None,
) -> list[dict[str, Any]]:
    """Scrape contact info, buying-intent signals, website status, and gaps for candidate URLs."""
    if not candidates:
        return []
    dom_excl, comp_excl = get_excluded_lead_sets(exclude_domains, exclude_companies)
    sem = asyncio.Semaphore(8 if accuracy_mode == "deep" else 12)
    async with httpx.AsyncClient(timeout=14.0, follow_redirects=True) as client:

        async def _guarded(c: dict[str, Any]):
            async with sem:
                return await _enrich_lead_candidate(client, c, service_type, accuracy_mode=accuracy_mode)

        rows = await asyncio.gather(*(_guarded(c) for c in candidates[:100]))
    leads = [
        r
        for r in rows
        if r is not None
        and not _is_excluded_lead(
            url=str(r.get("website") or ""),
            domain=str(r.get("domain") or ""),
            company_name=str(r.get("company_name") or ""),
            dom_keys=dom_excl,
            comp_keys=comp_excl,
        )
    ]

    # Stage 4: Deterministic Cross-Verification (5-tier email DNS/MX, phone format, duplicate detection)
    leads, _dup_count = detect_duplicates(leads)
    email_sem = asyncio.Semaphore(10)

    async def _verify_lead_contacts(lead: dict[str, Any]) -> dict[str, Any]:
        verified_emails: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=6.0) as dns_client:
            for em in (lead.get("emails") or [])[:3]:
                async with email_sem:
                    verified_emails.append(await verify_email_5tier(em, client=dns_client))
        phone_checks = [validate_phone(p) for p in (lead.get("phones") or [])[:3]]
        primary_ev = verified_emails[0] if verified_emails else None

        # Honest per-field verification status
        field_statuses = {
            "website": "Verified" if lead.get("scrape_status") == "scraped" else ("Needs Review" if lead.get("has_website") else "Unverified"),
            "email": primary_ev["verification_status"] if primary_ev else "Unverified",
            "phone": phone_checks[0]["verification_status"] if phone_checks else "Unverified",
            "company_name": "Verified" if lead.get("scrape_status") == "scraped" and lead.get("company_name") else "Partially Verified",
            "location": "Partially Verified" if lead.get("verified_location") else "Unverified",
        }
        lead["email_verifications"] = verified_emails
        lead["primary_email_verification"] = primary_ev
        lead["phone_validations"] = phone_checks
        lead["field_statuses"] = field_statuses
        lead["overall_verification_status"] = (
            "Needs Review"
            if lead.get("is_duplicate")
            else (
                "Partially Verified"
                if lead.get("scrape_status") == "scraped"
                else "Unverified"
            )
        )
        lead["retrieved_at"] = lead.get("scraped_at") or utc_now()
        return lead

    leads = await asyncio.gather(*(_verify_lead_contacts(l) for l in leads))
    leads = list(leads)
    leads.sort(key=lambda x: (1 if x.get("primary_email_verification", {}) and (x.get("primary_email_verification") or {}).get("mx_valid") else 0, 1 if x["emails"] else 0, x["fit_score"]), reverse=True)
    return leads


async def run_realtime_lead_scrape(
    *,
    industry: str,
    service_type: str,
    location: str = "Global",
    client_profile: str = "",
    company_type: str = "all",
    accuracy_mode: str = "deep",
    sources: list[str] | None = None,
    engine: str = "auto",
    max_results: int = 25,
    exclude_domains: list[str] | None = None,
    exclude_companies: list[str] | None = None,
) -> dict[str, Any]:
    """Single-call discovery + enrichment + 5-tier verification up to 100 leads."""
    disc = await discover_lead_candidates(
        industry=industry,
        service_type=service_type,
        location=location,
        client_profile=client_profile,
        company_type=company_type,
        sources=sources,
        engine=engine,
        max_results=max_results,
        exclude_domains=exclude_domains,
        exclude_companies=exclude_companies,
    )
    leads = await enrich_lead_batch(
        disc["candidates"],
        service_type,
        accuracy_mode=accuracy_mode,
        exclude_domains=exclude_domains,
        exclude_companies=exclude_companies,
    )
    leads.sort(key=lambda x: (1 if x["heat_tier"] == "hot" else 0, 1 if x["emails"] else 0, x["fit_score"]), reverse=True)

    # Honest quality assessment report (no fabricated accuracy %)
    mx_valid_count = sum(1 for l in leads if (l.get("primary_email_verification") or {}).get("mx_valid"))
    with_email_count = sum(1 for l in leads if l.get("emails"))
    scraped_ok_count = sum(1 for l in leads if l.get("scrape_status") == "scraped")
    dup_count = sum(1 for l in leads if l.get("is_duplicate"))
    quality_report = evaluate_quality(
        product="lead_scraper",
        checks=[
            {"name": "discovery_sources", "status": "passed" if leads else "failed", "detail": f"{len(leads)} leads retrieved via {disc['engine_used']}"},
            {"name": "website_reachability", "status": "passed" if scraped_ok_count else "warning", "detail": f"{scraped_ok_count}/{len(leads)} websites fetched live"},
            {"name": "email_mx_verification", "status": "passed" if mx_valid_count else ("warning" if with_email_count else "unverified"), "detail": f"{mx_valid_count}/{with_email_count} primary emails passed DNS/MX check (deliverability not confirmed without SMTP/API)"},
            {"name": "duplicate_detection", "status": "passed" if dup_count == 0 else "warning", "detail": f"{dup_count} duplicate(s) flagged"},
        ],
        has_errors=len(leads) == 0,
        notes=["Email MX verification confirms mail server existence only, not individual mailbox deliverability."],
        retrieved_at=utc_now(),
    )

    res_payload = {
        "industry": industry,
        "service_type": service_type,
        "location": location,
        "company_type": company_type,
        "accuracy_mode": accuracy_mode,
        "engine_used": f"{disc['engine_used']} + Live Scraper + 5-Tier DNS/MX Verifier",
        "queries_executed": disc["queries_executed"],
        "notes": disc["notes"],
        "total_leads": len(leads),
        "duplicate_count": dup_count,
        "mx_verified_emails": mx_valid_count,
        "verification_status": quality_report["verification_status"],
        "quality_report": quality_report,
        "leads": leads,
        "scraped_at": utc_now(),
    }
    if leads:
        saved = save_lead_scrape_report(res_payload)
        res_payload["saved_report_id"] = saved["id"]
    return res_payload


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
