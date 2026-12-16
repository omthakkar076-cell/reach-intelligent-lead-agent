"""1-click bulk Email & WhatsApp marketing campaign dispatcher (Resend, SMTP, Meta WhatsApp Cloud API, Webhooks)."""

from __future__ import annotations

import asyncio
import os
import re
import smtplib
from email.message import EmailMessage
from typing import Any

import httpx

from .db import get_setting, utc_now
from .lead_scraper import is_safe_public_url


def normalize_phone_digits(raw: str) -> str:
    digits = re.sub(r"\D", "", str(raw or ""))
    if len(digits) < 7 or len(digits) > 15:
        return ""
    return digits


def render_campaign_template(template: str, lead: dict[str, Any], service_type: str) -> str:
    gaps = lead.get("gaps") or []
    signals = lead.get("buying_signals") or []
    replacements = {
        "{{company_name}}": str(lead.get("company_name") or lead.get("domain") or "there"),
        "{{domain}}": str(lead.get("domain") or ""),
        "{{website}}": str(lead.get("website") or ""),
        "{{top_gap}}": str(gaps[0] if gaps else f"unlocking higher {service_type.lower()} ROI"),
        "{{gaps}}": "; ".join(gaps[:3]) if gaps else f"Tailored {service_type} opportunities",
        "{{buying_signals}}": ", ".join(signals[:3]) if signals else "Online growth signals",
        "{{service_type}}": service_type,
    }
    out = template
    for key, val in replacements.items():
        out = out.replace(key, val)
    return out


def get_outreach_config(override: dict[str, Any] | None = None) -> dict[str, Any]:
    ov = override or {}
    return {
        "email_mode": (ov.get("email_mode") or get_setting("outreach_email_mode", "") or os.environ.get("OUTREACH_EMAIL_MODE", "none")).strip(),
        "resend_api_key": (ov.get("resend_api_key") or get_setting("resend_api_key", "") or os.environ.get("RESEND_API_KEY", "")).strip(),
        "from_email": (ov.get("from_email") or get_setting("outreach_from_email", "") or os.environ.get("OUTREACH_FROM_EMAIL", "")).strip(),
        "smtp_host": (ov.get("smtp_host") or get_setting("smtp_host", "") or os.environ.get("SMTP_HOST", "")).strip(),
        "smtp_port": int(ov.get("smtp_port") or get_setting("smtp_port", "587") or 587),
        "smtp_user": (ov.get("smtp_user") or get_setting("smtp_user", "") or os.environ.get("SMTP_USER", "")).strip(),
        "smtp_password": (ov.get("smtp_password") or get_setting("smtp_password", "") or os.environ.get("SMTP_PASSWORD", "")).strip(),
        "email_webhook_url": (ov.get("email_webhook_url") or get_setting("email_webhook_url", "") or os.environ.get("EMAIL_WEBHOOK_URL", "")).strip(),
        "whatsapp_mode": (ov.get("whatsapp_mode") or get_setting("outreach_whatsapp_mode", "") or os.environ.get("OUTREACH_WHATSAPP_MODE", "none")).strip(),
        "whatsapp_token": (ov.get("whatsapp_token") or get_setting("whatsapp_token", "") or os.environ.get("WHATSAPP_ACCESS_TOKEN", "")).strip(),
        "whatsapp_phone_id": (ov.get("whatsapp_phone_id") or get_setting("whatsapp_phone_id", "") or os.environ.get("WHATSAPP_PHONE_ID", "")).strip(),
        "whatsapp_webhook_url": (ov.get("whatsapp_webhook_url") or get_setting("whatsapp_webhook_url", "") or os.environ.get("WHATSAPP_WEBHOOK_URL", "")).strip(),
    }


def _send_smtp_sync(*, host: str, port: int, user: str, password: str, from_email: str, to_email: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = from_email or user
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15) as server:
            if user and password:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as server:
            server.starttls()
            if user and password:
                server.login(user, password)
            server.send_message(msg)


async def dispatch_email_campaign(
    *,
    leads: list[dict[str, Any]],
    service_type: str,
    subject_template: str,
    body_template: str,
    cfg: dict[str, Any],
) -> dict[str, Any]:
    mode = cfg["email_mode"]
    results: list[dict[str, Any]] = []

    if mode == "none" or (
        (mode == "resend" and not cfg["resend_api_key"])
        or (mode == "smtp" and not cfg["smtp_host"])
        or (mode == "webhook" and not cfg["email_webhook_url"])
    ):
        return {
            "channel": "email",
            "configured": False,
            "mode": mode,
            "sent_count": 0,
            "failed_count": 0,
            "skipped_count": len(leads),
            "message": "Email automation is not configured in Settings (connect Resend API, SMTP, or an n8n/Zapier Webhook, or use the Email Mailto Queue).",
            "results": [],
        }

    if mode == "webhook" and not is_safe_public_url(cfg["email_webhook_url"]):
        return {
            "channel": "email",
            "configured": False,
            "mode": mode,
            "sent_count": 0,
            "failed_count": len(leads),
            "skipped_count": 0,
            "message": "Email Webhook URL must be a valid public http(s) URL.",
            "results": [],
        }

    sem = asyncio.Semaphore(5)
    async with httpx.AsyncClient(timeout=20.0) as client:

        async def _send_one(lead: dict[str, Any]) -> dict[str, Any]:
            emails = lead.get("emails") or []
            company = lead.get("company_name") or lead.get("domain") or "Lead"
            if not emails:
                return {"company_name": company, "target": None, "status": "skipped", "detail": "No scraped email"}
            to_email = emails[0]
            subj = render_campaign_template(subject_template, lead, service_type)
            body = render_campaign_template(body_template, lead, service_type)

            async with sem:
                try:
                    if mode == "resend":
                        sender = cfg["from_email"] or "Reach Intelligence <onboarding@resend.dev>"
                        resp = await client.post(
                            "https://api.resend.com/emails",
                            headers={"Authorization": f"Bearer {cfg['resend_api_key']}", "Content-Type": "application/json"},
                            json={"from": sender, "to": [to_email], "subject": subj, "text": body},
                        )
                        if resp.status_code >= 400:
                            return {"company_name": company, "target": to_email, "status": "failed", "detail": f"Resend HTTP {resp.status_code}: {resp.text[:160]}"}
                        return {"company_name": company, "target": to_email, "status": "sent", "detail": "Dispatched via Resend"}
                    elif mode == "smtp":
                        await asyncio.to_thread(
                            _send_smtp_sync,
                            host=cfg["smtp_host"],
                            port=cfg["smtp_port"],
                            user=cfg["smtp_user"],
                            password=cfg["smtp_password"],
                            from_email=cfg["from_email"],
                            to_email=to_email,
                            subject=subj,
                            body=body,
                        )
                        return {"company_name": company, "target": to_email, "status": "sent", "detail": "Sent via SMTP"}
                    elif mode == "webhook":
                        resp = await client.post(
                            cfg["email_webhook_url"],
                            json={
                                "channel": "email",
                                "to_email": to_email,
                                "subject": subj,
                                "body": body,
                                "service_type": service_type,
                                "lead": lead,
                                "triggered_at": utc_now(),
                            },
                        )
                        if resp.status_code >= 400:
                            return {"company_name": company, "target": to_email, "status": "failed", "detail": f"Webhook HTTP {resp.status_code}"}
                        return {"company_name": company, "target": to_email, "status": "sent", "detail": f"Webhook HTTP {resp.status_code}"}
                except Exception as exc:
                    return {"company_name": company, "target": to_email, "status": "failed", "detail": str(exc)[:180]}

            return {"company_name": company, "target": to_email, "status": "failed", "detail": "Unsupported email mode"}

        results = await asyncio.gather(*(_send_one(l) for l in leads[:100]))

    sent = sum(1 for r in results if r["status"] == "sent")
    failed = sum(1 for r in results if r["status"] == "failed")
    skipped = sum(1 for r in results if r["status"] == "skipped")
    return {
        "channel": "email",
        "configured": True,
        "mode": mode,
        "sent_count": sent,
        "failed_count": failed,
        "skipped_count": skipped,
        "message": f"Email campaign finished via {mode}: {sent} sent, {failed} failed, {skipped} skipped.",
        "results": results,
    }


async def dispatch_whatsapp_campaign(
    *,
    leads: list[dict[str, Any]],
    service_type: str,
    message_template: str,
    cfg: dict[str, Any],
) -> dict[str, Any]:
    mode = cfg["whatsapp_mode"]
    if mode == "none" or (
        (mode == "whatsapp_cloud" and (not cfg["whatsapp_token"] or not cfg["whatsapp_phone_id"]))
        or (mode == "webhook" and not cfg["whatsapp_webhook_url"])
    ):
        return {
            "channel": "whatsapp",
            "configured": False,
            "mode": mode,
            "sent_count": 0,
            "failed_count": 0,
            "skipped_count": len(leads),
            "message": "WhatsApp API/Webhook is not configured in Settings (connect Meta WhatsApp Cloud API or n8n/Zapier/WATI Webhook, or use 1-Click WhatsApp Web Queue).",
            "results": [],
        }

    if mode == "webhook" and not is_safe_public_url(cfg["whatsapp_webhook_url"]):
        return {
            "channel": "whatsapp",
            "configured": False,
            "mode": mode,
            "sent_count": 0,
            "failed_count": len(leads),
            "skipped_count": 0,
            "message": "WhatsApp Webhook URL must be a valid public http(s) URL.",
            "results": [],
        }

    sem = asyncio.Semaphore(5)
    async with httpx.AsyncClient(timeout=20.0) as client:

        async def _send_one(lead: dict[str, Any]) -> dict[str, Any]:
            phones = lead.get("phones") or []
            company = lead.get("company_name") or lead.get("domain") or "Lead"
            digits = normalize_phone_digits(phones[0]) if phones else ""
            if not digits:
                return {"company_name": company, "target": None, "status": "skipped", "detail": "No scraped phone/WhatsApp number"}
            msg_text = render_campaign_template(message_template, lead, service_type)

            async with sem:
                try:
                    if mode == "whatsapp_cloud":
                        resp = await client.post(
                            f"https://graph.facebook.com/v21.0/{cfg['whatsapp_phone_id']}/messages",
                            headers={"Authorization": f"Bearer {cfg['whatsapp_token']}", "Content-Type": "application/json"},
                            json={
                                "messaging_product": "whatsapp",
                                "to": digits,
                                "type": "text",
                                "text": {"preview_url": False, "body": msg_text[:4096]},
                            },
                        )
                        if resp.status_code >= 400:
                            return {"company_name": company, "target": digits, "status": "failed", "detail": f"Meta API HTTP {resp.status_code}: {resp.text[:160]}"}
                        return {"company_name": company, "target": digits, "status": "sent", "detail": "Dispatched via WhatsApp Cloud API"}
                    elif mode == "webhook":
                        resp = await client.post(
                            cfg["whatsapp_webhook_url"],
                            json={
                                "channel": "whatsapp",
                                "to_phone": digits,
                                "message": msg_text,
                                "service_type": service_type,
                                "lead": lead,
                                "triggered_at": utc_now(),
                            },
                        )
                        if resp.status_code >= 400:
                            return {"company_name": company, "target": digits, "status": "failed", "detail": f"Webhook HTTP {resp.status_code}"}
                        return {"company_name": company, "target": digits, "status": "sent", "detail": f"Webhook HTTP {resp.status_code}"}
                except Exception as exc:
                    return {"company_name": company, "target": digits, "status": "failed", "detail": str(exc)[:180]}

            return {"company_name": company, "target": digits, "status": "failed", "detail": "Unsupported WhatsApp mode"}

        results = await asyncio.gather(*(_send_one(l) for l in leads[:100]))

    sent = sum(1 for r in results if r["status"] == "sent")
    failed = sum(1 for r in results if r["status"] == "failed")
    skipped = sum(1 for r in results if r["status"] == "skipped")
    return {
        "channel": "whatsapp",
        "configured": True,
        "mode": mode,
        "sent_count": sent,
        "failed_count": failed,
        "skipped_count": skipped,
        "message": f"WhatsApp campaign finished via {mode}: {sent} sent, {failed} failed, {skipped} skipped.",
        "results": results,
    }


async def trigger_outreach_campaign(
    *,
    leads: list[dict[str, Any]],
    channels: list[str],
    service_type: str,
    email_subject: str,
    email_body: str,
    whatsapp_message: str,
    override_cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    cfg = get_outreach_config(override_cfg)
    tasks = []
    if "email" in channels:
        tasks.append(
            dispatch_email_campaign(
                leads=leads,
                service_type=service_type,
                subject_template=email_subject,
                body_template=email_body,
                cfg=cfg,
            )
        )
    if "whatsapp" in channels:
        tasks.append(
            dispatch_whatsapp_campaign(
                leads=leads,
                service_type=service_type,
                message_template=whatsapp_message,
                cfg=cfg,
            )
        )
    reports = await asyncio.gather(*tasks) if tasks else []
    return {
        "triggered_at": utc_now(),
        "total_selected": len(leads),
        "channels": {r["channel"]: r for r in reports},
    }


def _mask_secret(val: str) -> str:
    if not val:
        return ""
    if len(val) <= 6:
        return "•" * len(val)
    return f"{val[:3]}{'•' * 8}{val[-4:]}"


def _test_smtp_sync(*, host: str, port: int, user: str, password: str) -> str:
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=12) as server:
            if user and password:
                server.login(user, password)
            server.noop()
    else:
        with smtplib.SMTP(host, port, timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            if user and password:
                server.login(user, password)
            server.noop()
    return f"SMTP authenticated & healthy on {host}:{port}"


def get_public_outreach_status(override_cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = get_outreach_config(override_cfg)
    em_mode = cfg["email_mode"] or "none"
    wa_mode = cfg["whatsapp_mode"] or "none"

    em_enabled = bool(
        (em_mode == "resend" and cfg["resend_api_key"])
        or (em_mode == "smtp" and cfg["smtp_host"] and cfg["smtp_user"] and cfg["smtp_password"])
        or (em_mode == "webhook" and is_safe_public_url(cfg["email_webhook_url"]))
    )
    if em_enabled:
        em_status_label = "Connected"
        em_raw = "ready"
        em_problems: list[str] = []
        if em_mode == "resend":
            em_detail = f"Resend API enabled (from: {cfg['from_email'] or 'onboarding@resend.dev'})"
        elif em_mode == "smtp":
            em_detail = f"SMTP enabled ({cfg['smtp_host']}:{cfg['smtp_port']})"
        else:
            em_detail = "Email Automation Webhook enabled"
    elif em_mode != "none":
        em_status_label = "Partially Working"
        em_raw = "broken"
        em_problems = [f"Email mode '{em_mode}' is missing required API key, SMTP credentials, or valid public webhook URL."]
        em_detail = em_problems[0]
    else:
        em_status_label = "Not Configured"
        em_raw = "needs_setup"
        em_problems = ["Email marketing API automation is currently NOT enabled (Manual Mailto Queue is still active)."]
        em_detail = em_problems[0]

    wa_enabled = bool(
        (wa_mode == "whatsapp_cloud" and cfg["whatsapp_token"] and cfg["whatsapp_phone_id"])
        or (wa_mode == "webhook" and is_safe_public_url(cfg["whatsapp_webhook_url"]))
    )
    if wa_enabled:
        wa_status_label = "Connected"
        wa_raw = "ready"
        wa_problems: list[str] = []
        wa_detail = (
            f"Meta WhatsApp Cloud API enabled (Phone ID {cfg['whatsapp_phone_id']})"
            if wa_mode == "whatsapp_cloud"
            else "WhatsApp Automation Webhook enabled"
        )
    elif wa_mode != "none":
        wa_status_label = "Partially Working"
        wa_raw = "broken"
        wa_problems = [f"WhatsApp mode '{wa_mode}' is missing Token, Phone Number ID, or valid public webhook URL."]
        wa_detail = wa_problems[0]
    else:
        wa_status_label = "Not Configured"
        wa_raw = "needs_setup"
        wa_problems = ["WhatsApp marketing API automation is currently NOT enabled (1-Click wa.me Web Queue is still active)."]
        wa_detail = wa_problems[0]

    return {
        "email": {
            "channel": "email_outreach",
            "label": "Email Marketing",
            "mode": em_mode,
            "enabled": em_enabled,
            "raw_status": em_raw,
            "status_label": em_status_label,
            "detail": em_detail,
            "problems": em_problems,
            "from_email": cfg["from_email"],
            "resend_configured": bool(cfg["resend_api_key"]),
            "resend_key_masked": _mask_secret(cfg["resend_api_key"]),
            "smtp_host": cfg["smtp_host"],
            "smtp_port": cfg["smtp_port"],
            "smtp_user": cfg["smtp_user"],
            "smtp_configured": bool(cfg["smtp_host"] and cfg["smtp_user"] and cfg["smtp_password"]),
            "email_webhook_url": cfg["email_webhook_url"],
        },
        "whatsapp": {
            "channel": "whatsapp_outreach",
            "label": "WhatsApp Marketing",
            "mode": wa_mode,
            "enabled": wa_enabled,
            "raw_status": wa_raw,
            "status_label": wa_status_label,
            "detail": wa_detail,
            "problems": wa_problems,
            "whatsapp_phone_id": cfg["whatsapp_phone_id"],
            "whatsapp_configured": bool(cfg["whatsapp_token"] and cfg["whatsapp_phone_id"]),
            "whatsapp_token_masked": _mask_secret(cfg["whatsapp_token"]),
            "whatsapp_webhook_url": cfg["whatsapp_webhook_url"],
        },
    }


def build_outreach_channel_cards(
    override_cfg: dict[str, Any] | None = None,
    cached_tests: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    st = get_public_outreach_status(override_cfg)
    cache = cached_tests or {}
    now = utc_now()
    em = st["email"]
    wa = st["whatsapp"]
    return [
        {
            "channel": "email_outreach",
            "label": "Email Marketing",
            "category": "outreach",
            "description": f"1-click bulk cold email campaigns via Resend API, SMTP, or Webhook ({em['detail']}).",
            "level": "outreach",
            "raw_status": em["raw_status"],
            "status_label": em["status_label"],
            "problems": em["problems"],
            "verified_actions": ["bulk_send", "template_merge"] if em["enabled"] else ["mailto_queue"],
            "actions": [
                {"name": "resend", "help": "Automated API send via Resend (3,000 free emails/mo)", "usage": "Configure API Key"},
                {"name": "smtp", "help": "Local PC SMTP / Gmail App Password sending", "usage": "Configure SMTP"},
                {"name": "webhook", "help": "Trigger n8n, Zapier, or Make workflow", "usage": "Configure Webhook"},
            ],
            "hint": em["detail"],
            "checked_at": now,
            "last_live_test": cache.get("email_outreach"),
            "supported_in_app": True,
            "setup_guide": {
                "login_command": "Click 'Configure Connection' -> Choose Resend API, SMTP, or Webhook",
                "verify_command": "Click 'Test Connection' to verify API authentication live",
                "notes": [
                    "Resend API offers 3,000 free automated emails/month and works on both Vercel Cloud and Localhost.",
                    "SMTP works directly from your Windows PC (start.bat) using Gmail / Workspace App Passwords.",
                    "Even without an API key, 1-Click Mailto Queue in Lead Scraper opens personalized drafts instantly.",
                ],
            },
        },
        {
            "channel": "whatsapp_outreach",
            "label": "WhatsApp Marketing",
            "category": "outreach",
            "description": f"1-click bulk WhatsApp campaigns via Meta Cloud API or Webhook ({wa['detail']}).",
            "level": "outreach",
            "raw_status": wa["raw_status"],
            "status_label": wa["status_label"],
            "problems": wa["problems"],
            "verified_actions": ["cloud_api_send", "template_merge"] if wa["enabled"] else ["wa_me_queue"],
            "actions": [
                {"name": "whatsapp_cloud", "help": "Official Meta WhatsApp Business Cloud API v21.0", "usage": "Phone ID + Token"},
                {"name": "webhook", "help": "Forward bulk WhatsApp jobs to WATI, Twilio, n8n, or Make", "usage": "Webhook URL"},
                {"name": "wa_me_queue", "help": "Zero-API 1-click WhatsApp Web launch queue", "usage": "Always Ready"},
            ],
            "hint": wa["detail"],
            "checked_at": now,
            "last_live_test": cache.get("whatsapp_outreach"),
            "supported_in_app": True,
            "setup_guide": {
                "login_command": "Click 'Configure Connection' -> Enter Meta WhatsApp Phone Number ID & Access Token (or Webhook)",
                "verify_command": "Click 'Test Connection' to verify Meta Graph API live",
                "notes": [
                    "Meta WhatsApp Cloud API gives 1,000 free business service conversations/month from developers.facebook.com.",
                    "You can also plug in WATI, Interakt, Twilio, Make, or n8n via Webhook URL.",
                    "Even before API setup, 1-Click WhatsApp links (wa.me) work instantly from every scraped lead.",
                ],
            },
        },
    ]


async def test_outreach_connection(channel: str, override_cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = get_outreach_config(override_cfg)
    started = utc_now()
    ok = False
    detail = ""

    if channel == "email_outreach":
        mode = cfg["email_mode"] or "none"
        if mode == "none":
            detail = "Email marketing API is NOT enabled yet (mode: none). Connect Resend API, SMTP, or Webhook."
        elif mode == "resend":
            if not cfg["resend_api_key"]:
                detail = "Resend API key is missing."
            else:
                try:
                    async with httpx.AsyncClient(timeout=12.0) as client:
                        resp = await client.get(
                            "https://api.resend.com/domains",
                            headers={"Authorization": f"Bearer {cfg['resend_api_key']}"},
                        )
                    if resp.status_code < 400:
                        data = resp.json()
                        doms = len(data.get("data") or [])
                        ok = True
                        detail = f"Resend API connected ({doms} domain(s) found on account)."
                    else:
                        detail = f"Resend authentication failed (HTTP {resp.status_code}): {resp.text[:160]}"
                except Exception as exc:
                    detail = f"Resend check error: {exc}"
        elif mode == "smtp":
            if not (cfg["smtp_host"] and cfg["smtp_user"] and cfg["smtp_password"]):
                detail = "SMTP host, username, or password is missing."
            else:
                try:
                    detail = await asyncio.to_thread(
                        _test_smtp_sync,
                        host=cfg["smtp_host"],
                        port=cfg["smtp_port"],
                        user=cfg["smtp_user"],
                        password=cfg["smtp_password"],
                    )
                    ok = True
                except Exception as exc:
                    detail = f"SMTP connection failed: {exc}"
        elif mode == "webhook":
            if not is_safe_public_url(cfg["email_webhook_url"]):
                detail = "Email Webhook URL must be a valid public http(s) URL."
            else:
                try:
                    async with httpx.AsyncClient(timeout=12.0) as client:
                        resp = await client.post(
                            cfg["email_webhook_url"],
                            json={"event": "reach_connection_test", "channel": "email", "dry_run": True, "tested_at": started},
                        )
                    ok = resp.status_code < 400
                    detail = f"Email Webhook responded HTTP {resp.status_code}" if ok else f"Email Webhook error HTTP {resp.status_code}"
                except Exception as exc:
                    detail = f"Email Webhook error: {exc}"
    elif channel == "whatsapp_outreach":
        mode = cfg["whatsapp_mode"] or "none"
        if mode == "none":
            detail = "WhatsApp marketing API is NOT enabled yet (mode: none). Connect Meta Cloud API or Webhook."
        elif mode == "whatsapp_cloud":
            if not cfg["whatsapp_token"] or not cfg["whatsapp_phone_id"]:
                detail = "Meta WhatsApp Access Token or Phone Number ID is missing."
            else:
                try:
                    async with httpx.AsyncClient(timeout=12.0) as client:
                        resp = await client.get(
                            f"https://graph.facebook.com/v21.0/{cfg['whatsapp_phone_id']}",
                            params={"fields": "display_phone_number,verified_name"},
                            headers={"Authorization": f"Bearer {cfg['whatsapp_token']}"},
                        )
                    if resp.status_code < 400:
                        d = resp.json()
                        ok = True
                        detail = f"WhatsApp Business connected: {d.get('verified_name') or 'Verified'} ({d.get('display_phone_number') or cfg['whatsapp_phone_id']})"
                    else:
                        detail = f"Meta Graph API failed (HTTP {resp.status_code}): {resp.text[:160]}"
                except Exception as exc:
                    detail = f"WhatsApp Cloud check error: {exc}"
        elif mode == "webhook":
            if not is_safe_public_url(cfg["whatsapp_webhook_url"]):
                detail = "WhatsApp Webhook URL must be a valid public http(s) URL."
            else:
                try:
                    async with httpx.AsyncClient(timeout=12.0) as client:
                        resp = await client.post(
                            cfg["whatsapp_webhook_url"],
                            json={"event": "reach_connection_test", "channel": "whatsapp", "dry_run": True, "tested_at": started},
                        )
                    ok = resp.status_code < 400
                    detail = f"WhatsApp Webhook responded HTTP {resp.status_code}" if ok else f"WhatsApp Webhook error HTTP {resp.status_code}"
                except Exception as exc:
                    detail = f"WhatsApp Webhook error: {exc}"
    else:
        detail = f"Unknown outreach channel '{channel}'."

    return {
        "channel": channel,
        "ok": ok,
        "passed_count": 1 if ok else 0,
        "total_count": 1,
        "results": [
            {
                "channel": channel,
                "action": "verify_connection",
                "passed": ok,
                "error": None if ok else detail,
                "detail": detail,
            }
        ],
        "error_message": None if ok else detail,
        "detail": detail,
        "tested_at": started,
    }
