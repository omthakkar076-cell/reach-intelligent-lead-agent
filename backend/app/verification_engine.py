"""Shared deterministic verification, cross-checking, TTL caching, and honest quality assessment engine.

Strictly adheres to Accuracy-First principles:
- Never fabricates verification results, MX records, SMTP checks, or deliverability confirmations.
- Never produces arbitrary numerical accuracy percentages — assigns defensible statuses:
  Verified | Partially Verified | Needs Review | Unverified | Processing Failed.
"""

from __future__ import annotations

import asyncio
import hashlib
import re
import socket
import threading
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from .db import utc_now

# ---------------------------------------------------------------------------
# Thread-safe TTL Cache (for reusable DNS / MX / domain lookups)
# ---------------------------------------------------------------------------
_CACHE_LOCK = threading.Lock()
_TTL_CACHE: dict[str, tuple[float, Any]] = {}
DEFAULT_DNS_TTL_SEC = 1800  # 30 minutes


def cache_get(key: str) -> Any | None:
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _TTL_CACHE.get(key)
        if not entry:
            return None
        expires_at, val = entry
        if now >= expires_at:
            _TTL_CACHE.pop(key, None)
            return None
        return val


def cache_set(key: str, value: Any, ttl_sec: int = DEFAULT_DNS_TTL_SEC) -> None:
    with _CACHE_LOCK:
        if len(_TTL_CACHE) > 2000:
            # Prune expired entries first
            now = time.monotonic()
            expired = [k for k, (exp, _) in _TTL_CACHE.items() if now >= exp]
            for k in expired:
                _TTL_CACHE.pop(k, None)
            if len(_TTL_CACHE) > 2000:
                _TTL_CACHE.clear()
        _TTL_CACHE[key] = (time.monotonic() + max(10, ttl_sec), value)


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
STRICT_EMAIL_RE = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
)

DISPOSABLE_DOMAINS = frozenset({
    "mailinator.com", "guerrillamail.com", "tempmail.com", "temp-mail.org",
    "10minutemail.com", "yopmail.com", "throwawaymail.com", "sharklasers.com",
    "getnada.com", "trashmail.com", "dispostable.com", "fakeinbox.com",
})

PLACEHOLDER_EMAIL_DOMAINS = frozenset({
    "example.com", "example.org", "example.net", "yourdomain.com",
    "domain.com", "email.com", "test.com", "sentry.io", "wixpress.com",
    "googleapis.com", "schema.org", "w3.org", "cloudflare.com",
})

PLATFORM_CHAR_LIMITS: dict[str, int] = {
    "linkedin": 3000,
    "instagram": 2200,
    "facebook": 63206,
    "x": 280,
    "twitter": 280,
    "youtube": 5000,
}

PROHIBITED_FILLER_PHRASES = (
    "in today's fast-paced digital world",
    "in today's digital landscape",
    "in today's rapidly evolving",
    "unlock your full potential",
    "take your business to the next level",
    "game-changer alert",
    "let's dive right in",
)

UNVERIFIED_CLAIM_PATTERNS = (
    re.compile(r"\b\d{1,3}%\s+(?:of|more|higher|increase|growth|roi|conversion|guaranteed)\b", re.I),
    re.compile(r"\bguaranteed\s+(?:results|roi|leads|rankings|sales|traffic)\b", re.I),
    re.compile(r"\b#1\s+(?:in the world|agency|platform|tool|solution)\b", re.I),
    re.compile(r"\$\d+(?:\.\d+)?\s*(?:million|billion|m|b)\b", re.I),
)


# ---------------------------------------------------------------------------
# DNS-over-HTTPS Lookup Helpers (real DNS A & MX records, cached)
# ---------------------------------------------------------------------------
async def _doh_query(client: httpx.AsyncClient, domain: str, rtype: str) -> dict[str, Any]:
    """Query public DNS-over-HTTPS (Google DNS JSON API, fallback to Cloudflare DoH)."""
    cache_key = f"doh:{rtype}:{domain.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    endpoints = [
        ("https://dns.google/resolve", {"name": domain, "type": rtype}, {}),
        ("https://cloudflare-dns.com/dns-query", {"name": domain, "type": rtype}, {"Accept": "application/dns-json"}),
    ]
    last_err = ""
    for url, params, headers in endpoints:
        try:
            resp = await client.get(url, params=params, headers=headers, timeout=6.0)
            if resp.status_code == 200:
                data = resp.json()
                status = int(data.get("Status", -1))
                answers = data.get("Answer") or []
                result = {
                    "ok": True,
                    "status": status,  # 0 = NOERROR, 3 = NXDOMAIN
                    "answers": answers,
                    "source": url,
                    "checked_at": utc_now(),
                    "error": None,
                }
                cache_set(cache_key, result, DEFAULT_DNS_TTL_SEC)
                return result
            last_err = f"HTTP {resp.status_code}"
        except Exception as exc:
            last_err = str(exc)

    return {
        "ok": False,
        "status": -1,
        "answers": [],
        "source": "doh_unavailable",
        "checked_at": utc_now(),
        "error": last_err or "DNS lookup unavailable",
    }


async def verify_domain_dns(domain: str, client: httpx.AsyncClient | None = None) -> dict[str, Any]:
    """Check whether a domain resolves via DNS (A/AAAA/CNAME) and has MX records."""
    clean = domain.strip().lower().rstrip(".")
    if not clean or "." not in clean or " " in clean:
        return {
            "domain": clean,
            "domain_valid": False,
            "mx_valid": False,
            "mx_records": [],
            "dns_status": "invalid_domain",
            "checked_at": utc_now(),
            "error": "Invalid domain syntax",
        }

    own_client = client is None
    if own_client:
        client = httpx.AsyncClient(timeout=6.0)
    try:
        mx_res, a_res = await asyncio.gather(
            _doh_query(client, clean, "MX"),
            _doh_query(client, clean, "A"),
        )
        mx_records: list[str] = []
        if mx_res["ok"] and mx_res["status"] == 0:
            for ans in mx_res["answers"]:
                if int(ans.get("type", 0)) == 15:  # MX
                    raw = str(ans.get("data", "")).strip()
                    parts = raw.split()
                    host = parts[-1].rstrip(".") if parts else raw.rstrip(".")
                    if host and host != ".":
                        mx_records.append(host)

        has_a = False
        if a_res["ok"] and a_res["status"] == 0:
            has_a = any(int(ans.get("type", 0)) in (1, 5, 28) for ans in a_res["answers"])

        # Local socket fallback if DoH was unreachable
        if not a_res["ok"] and not has_a:
            try:
                await asyncio.to_thread(socket.getaddrinfo, clean, None, proto=socket.IPPROTO_TCP)
                has_a = True
            except Exception:
                pass

        nxdomain = (a_res["ok"] and a_res["status"] == 3) and (mx_res["ok"] and mx_res["status"] == 3)
        domain_valid = bool(has_a or mx_records)
        if not mx_res["ok"] and not a_res["ok"] and not has_a:
            dns_status = "lookup_failed"
        elif nxdomain:
            dns_status = "nxdomain"
        elif mx_records:
            dns_status = "mx_verified"
        elif has_a:
            dns_status = "domain_only_no_mx"
        else:
            dns_status = "unresolved"

        return {
            "domain": clean,
            "domain_valid": domain_valid,
            "mx_valid": len(mx_records) > 0,
            "mx_records": mx_records[:5],
            "dns_status": dns_status,
            "checked_at": utc_now(),
            "error": None if (mx_res["ok"] or a_res["ok"] or has_a) else (mx_res["error"] or a_res["error"]),
        }
    finally:
        if own_client and client is not None:
            await client.aclose()


# ---------------------------------------------------------------------------
# 5-Tier Email Verification (strictly honest, zero fabrication)
# ---------------------------------------------------------------------------
async def verify_email_5tier(
    email: str,
    *,
    client: httpx.AsyncClient | None = None,
    allow_smtp_probe: bool = False,
) -> dict[str, Any]:
    """Verify an email across the 5 mandatory tiers without fabricating results.

    Tiers:
      1. format_valid: strict syntax check (+ disposable/placeholder check)
      2. domain_valid: real DNS A/AAAA/MX existence check
      3. mx_valid: real DNS MX record check
      4. smtp_checked: only true if an actual SMTP check ran
      5. deliverability_confirmed: only true if genuinely confirmed by a verification API
    """
    raw = str(email or "").strip()
    low = raw.lower()
    checked_at = utc_now()

    base: dict[str, Any] = {
        "email": raw,
        "format_valid": False,
        "domain_valid": False,
        "mx_valid": False,
        "smtp_checked": False,
        "deliverability_confirmed": False,
        "is_disposable": False,
        "is_placeholder": False,
        "mx_records": [],
        "highest_tier": "Invalid Format",
        "verification_status": "Unverified",
        "notes": [],
        "checked_at": checked_at,
    }

    if not raw or len(raw) > 254 or ".." in raw or not STRICT_EMAIL_RE.match(raw):
        base["notes"].append("Email failed strict syntax validation.")
        return base

    domain = low.rsplit("@", 1)[-1]
    base["format_valid"] = True
    base["highest_tier"] = "Format Valid"

    if domain in PLACEHOLDER_EMAIL_DOMAINS:
        base["is_placeholder"] = True
        base["verification_status"] = "Unverified"
        base["notes"].append(f"Placeholder or infrastructure domain ({domain}).")
        return base

    if domain in DISPOSABLE_DOMAINS:
        base["is_disposable"] = True
        base["verification_status"] = "Needs Review"
        base["notes"].append(f"Disposable email domain detected ({domain}).")

    dns_info = await verify_domain_dns(domain, client=client)
    base["domain_valid"] = bool(dns_info["domain_valid"])
    base["mx_valid"] = bool(dns_info["mx_valid"])
    base["mx_records"] = dns_info.get("mx_records") or []

    if dns_info["dns_status"] == "nxdomain":
        base["verification_status"] = "Unverified"
        base["notes"].append(f"Domain {domain} does not exist (NXDOMAIN).")
        return base

    if dns_info["dns_status"] == "lookup_failed":
        base["verification_status"] = "Needs Review"
        base["notes"].append(f"DNS lookup failed: {dns_info.get('error') or 'unavailable'}. Only syntax is validated.")
        return base

    if base["domain_valid"]:
        base["highest_tier"] = "Domain Valid"
    if base["mx_valid"]:
        base["highest_tier"] = "Mail Server / MX Valid"
        base["verification_status"] = "Partially Verified" if not base["is_disposable"] else "Needs Review"
        base["notes"].append(
            f"MX records verified ({', '.join(base['mx_records'][:2])}). Mailbox existence/deliverability is NOT confirmed without SMTP or email-verification API."
        )
    elif base["domain_valid"]:
        base["verification_status"] = "Needs Review"
        base["notes"].append("Domain resolves, but no MX records were found for receiving mail.")
    else:
        base["verification_status"] = "Unverified"
        base["notes"].append("Domain could not be resolved in DNS.")

    # Optional real SMTP check is intentionally off by default on cloud/residential networks
    # because port 25 outbound is commonly blocked and false negatives are frequent.
    if allow_smtp_probe and base["mx_records"]:
        base["notes"].append("SMTP port-25 probe skipped in safe mode to avoid false negatives; configure an email-verification API for confirmed deliverability.")

    return base


# ---------------------------------------------------------------------------
# Phone & Website Validation
# ---------------------------------------------------------------------------
def validate_phone(phone: str) -> dict[str, Any]:
    raw = str(phone or "").strip()
    digits = re.sub(r"\D", "", raw)
    if not raw:
        return {"raw": "", "normalized": "", "valid": False, "verification_status": "Unverified", "note": "No phone provided"}
    if len(digits) < 7 or len(digits) > 15:
        return {"raw": raw, "normalized": digits, "valid": False, "verification_status": "Needs Review", "note": f"Unusual digit length ({len(digits)})"}
    if re.match(r"^(0{7,}|1{7,}|9{7,}|1234567|9876543)", digits):
        return {"raw": raw, "normalized": digits, "valid": False, "verification_status": "Unverified", "note": "Looks like a placeholder number"}
    prefix = "+" if raw.startswith("+") or len(digits) >= 11 else ""
    return {
        "raw": raw,
        "normalized": f"{prefix}{digits}",
        "valid": True,
        "verification_status": "Partially Verified",
        "note": "Format valid; live carrier/WhatsApp reachability not verified",
    }


def normalize_domain_key(raw_url: str) -> str:
    txt = str(raw_url or "").strip().lower()
    if not txt:
        return ""
    if not txt.startswith(("http://", "https://")):
        txt = "https://" + txt
    try:
        host = (urlparse(txt).hostname or "").lower().strip()
    except Exception:
        return ""
    return host[4:] if host.startswith("www.") else host


def detect_duplicates(records: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Flag duplicate leads deterministically by normalized domain, company name, or primary email."""
    seen_domains: dict[str, int] = {}
    seen_emails: dict[str, int] = {}
    seen_names: dict[str, int] = {}
    dup_count = 0
    out: list[dict[str, Any]] = []

    for idx, rec in enumerate(records):
        item = dict(rec)
        reasons: list[str] = []
        dom = normalize_domain_key(item.get("website") or item.get("domain") or "")
        emails = item.get("emails") or []
        primary_email = str(emails[0]).strip().lower() if emails else str(item.get("email") or "").strip().lower()
        name_key = re.sub(r"[^a-z0-9]+", "", str(item.get("company_name") or "").lower())

        if dom and dom in seen_domains:
            reasons.append(f"duplicate_domain:{dom}")
        if primary_email and primary_email in seen_emails:
            reasons.append(f"duplicate_email:{primary_email}")
        if len(name_key) >= 4 and name_key in seen_names:
            reasons.append(f"duplicate_company:{name_key}")

        if reasons:
            dup_count += 1
            item["is_duplicate"] = True
            item["duplicate_reasons"] = reasons
        else:
            item["is_duplicate"] = False
            item["duplicate_reasons"] = []
            if dom:
                seen_domains[dom] = idx
            if primary_email:
                seen_emails[primary_email] = idx
            if len(name_key) >= 4:
                seen_names[name_key] = idx
        out.append(item)

    return out, dup_count


# ---------------------------------------------------------------------------
# Social Content Deterministic Validator
# ---------------------------------------------------------------------------
def validate_social_content(
    *,
    platform: str,
    caption: str,
    hook_line_1: str = "",
    brand_name: str = "",
    hashtags: list[str] | None = None,
) -> dict[str, Any]:
    """Run deterministic platform-fit, filler, repetition, and unverified-claim checks."""
    plat = str(platform or "linkedin").strip().lower()
    cap = str(caption or "").strip()
    limit = PLATFORM_CHAR_LIMITS.get(plat, 3000)
    issues: list[str] = []
    warnings: list[str] = []

    if not cap:
        issues.append("Caption is empty.")
    elif len(cap) > limit:
        issues.append(f"Caption length ({len(cap)}) exceeds {plat} limit ({limit} chars).")

    # Extract hashtags from caption if not provided
    found_tags = hashtags if hashtags is not None else re.findall(r"#([A-Za-z0-9_]+)", cap)
    if plat == "linkedin" and len(found_tags) > 5:
        warnings.append(f"LinkedIn recommends 3–5 focused hashtags (found {len(found_tags)}).")
    if plat in ("x", "twitter") and len(found_tags) > 2:
        warnings.append(f"X/Twitter performs better with 0–2 hashtags (found {len(found_tags)}).")
    if plat == "instagram" and len(found_tags) > 20:
        warnings.append(f"Too many Instagram hashtags ({len(found_tags)}); keep focused and relevant.")

    # Filler phrase check
    low = cap.lower()
    for phrase in PROHIBITED_FILLER_PHRASES:
        if phrase in low:
            warnings.append(f"Generic filler phrase detected: '{phrase}'.")

    # Em dash check (user style rules)
    if "—" in cap:
        warnings.append("Em dash (—) detected in copy; prefer short crisp sentences.")

    # Duplicate sentence check
    sentences = [re.sub(r"\s+", " ", s.strip().lower()) for s in re.split(r"[.!?\n]+", cap) if len(s.strip()) > 20]
    if len(sentences) != len(set(sentences)):
        warnings.append("Repeated sentence detected inside caption.")

    # Unverified numerical/superlative claim check
    flagged_claims: list[str] = []
    for rx in UNVERIFIED_CLAIM_PATTERNS:
        for m in rx.findall(cap):
            if m not in flagged_claims:
                flagged_claims.append(m)
    if flagged_claims:
        warnings.append(
            f"Verify numerical/superlative claims against real proof before publishing: {', '.join(flagged_claims[:4])}."
        )

    # Brand alignment check
    if brand_name and brand_name.strip().lower() not in ("my brand", "reach brand", ""):
        if brand_name.strip().lower() not in low and brand_name.strip().lower() not in str(hook_line_1).lower():
            warnings.append(f"Brand name '{brand_name}' does not appear in the caption or hook.")

    if issues:
        status = "Needs Review"
    elif flagged_claims or len(warnings) >= 2:
        status = "Partially Verified"
    elif warnings:
        status = "Partially Verified"
    else:
        status = "Verified"

    return {
        "platform": plat,
        "char_count": len(cap),
        "char_limit": limit,
        "hashtag_count": len(found_tags),
        "issues": issues,
        "warnings": warnings,
        "flagged_claims": flagged_claims,
        "verification_status": status,
        "checked_at": utc_now(),
    }


# ---------------------------------------------------------------------------
# Honest Platform-Wide Quality Assessment Engine (NO arbitrary percentages)
# ---------------------------------------------------------------------------
def evaluate_quality(
    *,
    product: str,
    checks: list[dict[str, Any]],
    has_errors: bool = False,
    notes: list[str] | None = None,
    retrieved_at: str | None = None,
) -> dict[str, Any]:
    """Produce a transparent, defensible quality report without arbitrary accuracy percentages.

    Each item in `checks`: {name, status: "passed"|"warning"|"failed"|"unverified", detail}
    """
    passed = sum(1 for c in checks if c.get("status") == "passed")
    warnings = sum(1 for c in checks if c.get("status") == "warning")
    failed = sum(1 for c in checks if c.get("status") == "failed")
    unverified = sum(1 for c in checks if c.get("status") == "unverified")

    if has_errors and passed == 0:
        overall = "Processing Failed"
    elif failed > 0:
        overall = "Needs Review"
    elif unverified > 0 and passed == 0:
        overall = "Unverified"
    elif warnings > 0 or unverified > 0:
        overall = "Partially Verified"
    elif checks:
        overall = "Verified"
    else:
        overall = "Unverified"

    return {
        "product": product,
        "verification_status": overall,
        "checks_passed": passed,
        "checks_warning": warnings,
        "checks_failed": failed,
        "checks_unverified": unverified,
        "total_checks": len(checks),
        "checks": checks,
        "notes": notes or [],
        "retrieved_at": retrieved_at or utc_now(),
    }
