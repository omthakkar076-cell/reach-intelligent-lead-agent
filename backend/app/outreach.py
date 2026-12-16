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
