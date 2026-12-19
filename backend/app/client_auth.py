"""Client Authentication, Dual Email + Mobile OTP Verification, and Permanent User Persistence."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from typing import Any

import httpx

from .db import get_conn, get_setting, log_system_error, set_setting, utc_now
from .lead_scraper import is_safe_public_url
from .outreach import _send_smtp_sync, get_outreach_config, normalize_phone_digits

CLIENT_SESSION_COOKIE = "reach_client_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days
OTP_TTL_SECONDS = 60 * 10  # 10 minutes
MAX_OTP_ATTEMPTS = 5
EMAIL_FORMAT_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
PRIMARY_OWNER_EMAIL = "omthakkar076@gmail.com"
FULL_ACCOUNT_PERMISSIONS = [
    "*",
    "workspace:read",
    "workspace:write",
    "reports:export",
    "settings:admin",
    "channels:admin",
    "clients:manage",
    "billing:admin",
]
WORKSPACE_PERMISSIONS = ["workspace:read", "workspace:write", "reports:export"]


def get_owner_emails() -> set[str]:
    owners = {PRIMARY_OWNER_EMAIL}
    extra = os.environ.get("OWNER_EMAILS", "").strip()
    for part in extra.split(","):
        cleaned = part.strip().lower()
        if cleaned:
            owners.add(cleaned)
    return owners


def resolve_access_profile(
    email: str,
    stored_role: str | None = None,
    stored_access_level: str | None = None,
) -> tuple[str, str, list[str], bool]:
    """Strict RBAC: ONLY owner emails (omthakkar076@gmail.com) get owner/admin access; all others get member access."""
    clean_email = str(email or "").strip().lower()
    if clean_email in get_owner_emails():
        return ("owner", "full_account", list(FULL_ACCOUNT_PERMISSIONS), True)
    return ("member", "workspace", list(WORKSPACE_PERMISSIONS), False)


class AuthFlowError(Exception):
    """Domain error with explicit HTTP status and machine code."""

    def __init__(self, status_code: int, code: str, message: str, detail: dict[str, Any] | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.detail = detail or {}


def _get_auth_secret() -> str:
    env_sec = (os.environ.get("AUTH_SESSION_SECRET") or os.environ.get("OAUTH_STATE_SECRET") or "").strip()
    if env_sec:
        return env_sec
    persisted = get_setting("client_auth_secret", "").strip()
    if persisted:
        return persisted
    generated = secrets.token_hex(32)
    set_setting("client_auth_secret", generated)
    return generated


def hash_password(password: str) -> str:
    """Hash password with per-user 16-byte random salt using scrypt."""
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify scrypt password hash in constant time."""
    try:
        scheme, salt_hex, dk_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _hash_otp(challenge_id: str, channel: str, otp_code: str) -> str:
    sec = _get_auth_secret()
    msg = f"{challenge_id}:{channel}:{otp_code.strip()}".encode("utf-8")
    return hmac.new(sec.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def normalize_email(raw: str) -> str:
    return str(raw or "").strip().lower()


def normalize_mobile(raw: str) -> str:
    s = str(raw or "").strip()
    digits = normalize_phone_digits(s)
    if not digits:
        return ""
    return f"+{digits}" if s.startswith("+") or len(digits) > 10 else digits


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    cleaned = val.strip().replace("-", "+").replace("_", "/")
    pad = (-len(cleaned)) % 4
    if pad:
        cleaned += "=" * pad
    return base64.b64decode(cleaned)


def create_client_session_token(user: dict[str, Any]) -> str:
    sec = _get_auth_secret()
    now_s = int(time.time())
    payload = {
        "uid": user["id"],
        "email": user["email"],
        "role": user.get("role", "client"),
        "access_level": user.get("access_level", "workspace"),
        "iat": now_s,
        "exp": now_s + SESSION_TTL_SECONDS,
    }
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(sec.encode("utf-8"), p_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{p_b64}.{_b64url_encode(sig)}"


def verify_client_session_token(token: str | None) -> dict[str, Any] | None:
    if not token or "." not in token:
        return None
    try:
        p_b64, s_b64 = token.split(".", 1)
        sec = _get_auth_secret()
        expected = _b64url_encode(hmac.new(sec.encode("utf-8"), p_b64.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(s_b64, expected):
            return None
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
        if int(payload.get("exp") or 0) < int(time.time()):
            return None
        uid = str(payload.get("uid") or "")
        if not uid:
            return None
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM client_users WHERE id = ? AND is_active = 1", (uid,)).fetchone()
            if not row:
                return None
            user_dict = dict(row)
            role, access_level, perms, _ = resolve_access_profile(
                user_dict["email"],
                user_dict.get("role"),
                user_dict.get("access_level"),
            )
            if user_dict.get("role") != role or user_dict.get("access_level") != access_level:
                conn.execute(
                    "UPDATE client_users SET role = ?, access_level = ?, permissions_json = ?, updated_at = ? WHERE id = ?",
                    (role, access_level, json.dumps(perms), utc_now(), uid),
                )
                row = conn.execute("SELECT * FROM client_users WHERE id = ?", (uid,)).fetchone()
                user_dict = dict(row)
        return sanitize_public_user(user_dict)
    except Exception:
        return None


def sanitize_public_user(row: dict[str, Any]) -> dict[str, Any]:
    role, access_level, perms, is_owner = resolve_access_profile(
        str(row.get("email") or ""),
        row.get("role"),
        row.get("access_level"),
    )
    return {
        "id": row["id"],
        "name": row["name"],
        "company_name": row["company_name"],
        "mobile": row["mobile"],
        "email": row["email"],
        "role": role,
        "access_level": access_level,
        "permissions": perms,
        "is_owner": is_owner,
        "is_active": bool(row.get("is_active", 1)),
        "email_verified": bool(row.get("email_verified")),
        "mobile_verified": bool(row.get("mobile_verified")),
        "created_at": row["created_at"],
        "last_login_at": row.get("last_login_at"),
    }


def _resolve_otp_provider_config() -> dict[str, Any]:
    outreach = get_outreach_config()
    twilio_sid = (os.environ.get("TWILIO_ACCOUNT_SID") or get_setting("twilio_account_sid", "")).strip()
    twilio_tok = (os.environ.get("TWILIO_AUTH_TOKEN") or get_setting("twilio_auth_token", "")).strip()
    twilio_from = (os.environ.get("TWILIO_FROM_NUMBER") or get_setting("twilio_from_number", "")).strip()
    msg91_key = (os.environ.get("MSG91_AUTH_KEY") or get_setting("msg91_auth_key", "")).strip()
    msg91_tpl = (os.environ.get("MSG91_TEMPLATE_ID") or get_setting("msg91_template_id", "")).strip()
    auth_email_hook = (os.environ.get("AUTH_EMAIL_WEBHOOK_URL") or outreach.get("email_webhook_url") or "").strip()
    auth_sms_hook = (os.environ.get("AUTH_SMS_WEBHOOK_URL") or outreach.get("whatsapp_webhook_url") or "").strip()

    email_provider = None
    if outreach.get("resend_api_key"):
        email_provider = "resend"
    elif outreach.get("smtp_host") and outreach.get("smtp_user") and outreach.get("smtp_password"):
        email_provider = "smtp"
    elif auth_email_hook and is_safe_public_url(auth_email_hook):
        email_provider = "webhook"

    mobile_provider = None
    if twilio_sid and twilio_tok and twilio_from:
        mobile_provider = "twilio"
    elif msg91_key and msg91_tpl:
        mobile_provider = "msg91"
    elif outreach.get("whatsapp_token") and outreach.get("whatsapp_phone_id"):
        mobile_provider = "whatsapp_cloud"
    elif auth_sms_hook and is_safe_public_url(auth_sms_hook):
        mobile_provider = "webhook"

    return {
        "email_provider": email_provider,
        "mobile_provider": mobile_provider,
        "resend_api_key": outreach.get("resend_api_key", ""),
        "from_email": (os.environ.get("AUTH_FROM_EMAIL") or outreach.get("from_email") or "Reach Intelligence <onboarding@resend.dev>").strip(),
        "smtp_host": outreach.get("smtp_host", ""),
        "smtp_port": int(outreach.get("smtp_port") or 587),
        "smtp_user": outreach.get("smtp_user", ""),
        "smtp_password": outreach.get("smtp_password", ""),
        "auth_email_hook": auth_email_hook,
        "twilio_sid": twilio_sid,
        "twilio_tok": twilio_tok,
        "twilio_from": twilio_from,
        "msg91_key": msg91_key,
        "msg91_tpl": msg91_tpl,
        "whatsapp_token": outreach.get("whatsapp_token", ""),
        "whatsapp_phone_id": outreach.get("whatsapp_phone_id", ""),
        "whatsapp_otp_template": (os.environ.get("WHATSAPP_OTP_TEMPLATE") or "").strip(),
        "auth_sms_hook": auth_sms_hook,
        "local_console_otp": os.environ.get("AUTH_LOCAL_CONSOLE_OTP", "").strip().lower() in ("1", "true", "yes"),
    }


def get_client_auth_status(*, include_technical: bool = False) -> dict[str, Any]:
    cfg = _resolve_otp_provider_config()
    ready = bool(cfg["email_provider"])
    if not include_technical:
        return {
            "ready": ready,
            "mobile_otp_required": False,
        }
    missing: list[str] = []
    if not cfg["email_provider"]:
        missing.append("Email OTP provider (RESEND_API_KEY, SMTP_*, or AUTH_EMAIL_WEBHOOK_URL)")
    return {
        "storage_configured": True,
        "storage_backend": "sqlite_local",
        "email_otp_configured": bool(cfg["email_provider"]),
        "email_otp_provider": cfg["email_provider"] or "none",
        "mobile_otp_required": False,
        "mobile_otp_configured": bool(cfg["mobile_provider"]),
        "mobile_otp_provider": cfg["mobile_provider"] or "none",
        "ready": ready,
        "missing_setup": missing,
    }


async def _dispatch_email_otp(email: str, name: str, otp_code: str, cfg: dict[str, Any]) -> str:
    prov = cfg["email_provider"]
    if not prov:
        raise AuthFlowError(
            503,
            "EMAIL_OTP_NOT_CONFIGURED",
            "Email OTP delivery is not configured on the backend. Add RESEND_API_KEY, SMTP credentials, or AUTH_EMAIL_WEBHOOK_URL in Settings / Environment Variables.",
        )

    subject = "Your Reach Intelligence verification code"
    body = (
        f"Hi {name},\n\n"
        f"Your Reach Intelligence Email verification OTP is: {otp_code}\n\n"
        "This code expires in 10 minutes. Never share it with anyone."
    )
    async with httpx.AsyncClient(timeout=15.0) as client:
        if prov == "resend":
            r = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {cfg['resend_api_key']}", "Content-Type": "application/json"},
                json={"from": cfg["from_email"], "to": [email], "subject": subject, "text": body},
            )
            if r.status_code >= 400:
                raise AuthFlowError(502, "EMAIL_OTP_FAILED", f"Resend email delivery failed (HTTP {r.status_code}).")
            return "Resend API"
        if prov == "smtp":
            await asyncio.to_thread(
                _send_smtp_sync,
                host=cfg["smtp_host"],
                port=cfg["smtp_port"],
                user=cfg["smtp_user"],
                password=cfg["smtp_password"],
                from_email=cfg["from_email"],
                to_email=email,
                subject=subject,
                body=body,
            )
            return "SMTP"
        if prov == "webhook":
            r = await client.post(
                cfg["auth_email_hook"],
                json={"event": "client_email_otp", "to_email": email, "name": name, "otp_code": otp_code, "expires_minutes": 10},
            )
            if r.status_code >= 400:
                raise AuthFlowError(502, "EMAIL_OTP_FAILED", f"Email OTP webhook failed (HTTP {r.status_code}).")
            return "Email Webhook"
    raise AuthFlowError(503, "EMAIL_OTP_NOT_CONFIGURED", "No email OTP provider available.")


async def _dispatch_mobile_otp(mobile: str, name: str, otp_code: str, cfg: dict[str, Any]) -> str:
    prov = cfg["mobile_provider"]
    if not prov:
        raise AuthFlowError(
            503,
            "MOBILE_OTP_NOT_CONFIGURED",
            "Mobile OTP delivery is not configured on the backend. Add Twilio (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER), MSG91, Meta WhatsApp Cloud API, or AUTH_SMS_WEBHOOK_URL.",
        )

    msg_text = f"Reach Intelligence OTP: {otp_code}. Valid for 10 minutes. Do not share this code."
    async with httpx.AsyncClient(timeout=15.0) as client:
        if prov == "twilio":
            to_e164 = mobile if mobile.startswith("+") else f"+{mobile}"
            r = await client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{cfg['twilio_sid']}/Messages.json",
                auth=(cfg["twilio_sid"], cfg["twilio_tok"]),
                data={"From": cfg["twilio_from"], "To": to_e164, "Body": msg_text},
            )
            if r.status_code >= 400:
                raise AuthFlowError(502, "MOBILE_OTP_FAILED", f"Twilio SMS delivery failed (HTTP {r.status_code}): {r.text[:140]}")
            return "Twilio SMS"
        if prov == "msg91":
            digits = re.sub(r"\D", "", mobile)
            r = await client.post(
                "https://control.msg91.com/api/v5/otp",
                headers={"authkey": cfg["msg91_key"], "Content-Type": "application/json"},
                json={"template_id": cfg["msg91_tpl"], "mobile": digits, "otp": otp_code},
            )
            if r.status_code >= 400:
                raise AuthFlowError(502, "MOBILE_OTP_FAILED", f"MSG91 OTP delivery failed (HTTP {r.status_code}).")
            return "MSG91 SMS"
        if prov == "whatsapp_cloud":
            digits = re.sub(r"\D", "", mobile)
            url = f"https://graph.facebook.com/v21.0/{cfg['whatsapp_phone_id']}/messages"
            headers = {"Authorization": f"Bearer {cfg['whatsapp_token']}", "Content-Type": "application/json"}
            if cfg["whatsapp_otp_template"]:
                payload: dict[str, Any] = {
                    "messaging_product": "whatsapp",
                    "to": digits,
                    "type": "template",
                    "template": {
                        "name": cfg["whatsapp_otp_template"],
                        "language": {"code": "en"},
                        "components": [{"type": "body", "parameters": [{"type": "text", "text": otp_code}]}],
                    },
                }
            else:
                payload = {"messaging_product": "whatsapp", "to": digits, "type": "text", "text": {"body": msg_text}}
            r = await client.post(url, headers=headers, json=payload)
            if r.status_code >= 400:
                raise AuthFlowError(502, "MOBILE_OTP_FAILED", f"WhatsApp Cloud OTP failed (HTTP {r.status_code}).")
            return "Meta WhatsApp Cloud"
        if prov == "webhook":
            r = await client.post(
                cfg["auth_sms_hook"],
                json={"event": "client_mobile_otp", "to_mobile": mobile, "name": name, "otp_code": otp_code, "expires_minutes": 10},
            )
            if r.status_code >= 400:
                raise AuthFlowError(502, "MOBILE_OTP_FAILED", f"Mobile OTP webhook failed (HTTP {r.status_code}).")
            return "SMS / WhatsApp Webhook"
    raise AuthFlowError(503, "MOBILE_OTP_NOT_CONFIGURED", "No mobile OTP provider available.")


async def request_signup_otps(
    *,
    name: str,
    company_name: str,
    mobile: str,
    email: str,
    password: str,
) -> dict[str, Any]:
    """Validate signup details, store hashed challenge, and send live 6-digit OTPs to Email + Mobile."""
    clean_name = name.strip()
    clean_company = company_name.strip()
    clean_email = normalize_email(email)
    clean_mobile = normalize_mobile(mobile)

    if len(clean_name) < 2:
        raise AuthFlowError(400, "INVALID_NAME", "Please enter your full name.")
    if len(clean_company) < 2:
        raise AuthFlowError(400, "INVALID_COMPANY", "Please enter your company name.")
    if not clean_mobile:
        raise AuthFlowError(400, "INVALID_MOBILE", "Enter a valid mobile number with country code (7–15 digits).")
    if not EMAIL_FORMAT_RE.match(clean_email):
        raise AuthFlowError(400, "INVALID_EMAIL", "Please enter a valid email address.")
    if len(password) < 8:
        raise AuthFlowError(400, "WEAK_PASSWORD", "Password must be at least 8 characters long.")

    with get_conn() as conn:
        exists = conn.execute("SELECT id FROM client_users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
        if exists:
            raise AuthFlowError(
                409,
                "PROFILE_ALREADY_EXISTS",
                "An account with this Email ID already exists. Please log in instead.",
            )

    cfg = _resolve_otp_provider_config()
    if not cfg["email_provider"]:
        missing = ["Email OTP (RESEND_API_KEY, SMTP_*, or AUTH_EMAIL_WEBHOOK_URL)"]
        log_system_error(
            "auth_signup",
            "OTP_PROVIDERS_NOT_CONFIGURED",
            f"Email OTP provider missing during signup request: {', '.join(missing)}",
            clean_email,
        )
        raise AuthFlowError(
            503,
            "OTP_PROVIDERS_NOT_CONFIGURED",
            "Email verification is temporarily unavailable. Please contact the administrator.",
        )

    challenge_id = f"otp_{uuid.uuid4().hex[:14]}"
    email_otp = f"{secrets.randbelow(900000) + 100000}"
    pw_hash = hash_password(password)
    email_otp_hash = _hash_otp(challenge_id, "email", email_otp)

    try:
        email_channel = await _dispatch_email_otp(clean_email, clean_name, email_otp, cfg)
    except AuthFlowError as exc:
        log_system_error("auth_email_otp", exc.code, exc.message, clean_email)
        raise AuthFlowError(
            exc.status_code,
            exc.code,
            "Unable to deliver verification email right now. Please try again shortly.",
        ) from exc

    now_s = int(time.time())
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO client_otp_challenges (
                id, email, mobile, name, company_name, password_hash,
                email_otp_hash, mobile_otp_hash, email_verified, mobile_verified,
                attempts, expires_at, consumed, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 0, 0, 0, ?, 0, ?)
            """,
            (
                challenge_id,
                clean_email,
                clean_mobile,
                clean_name,
                clean_company,
                pw_hash,
                email_otp_hash,
                now_s + OTP_TTL_SECONDS,
                utc_now(),
            ),
        )

    return {
        "challenge_id": challenge_id,
        "email": clean_email,
        "mobile": clean_mobile,
        "email_sent_via": "Email",
        "expires_in_seconds": OTP_TTL_SECONDS,
        "message": f"6-digit verification code sent to {clean_email}.",
    }


def verify_signup_otps(
    *,
    challenge_id: str,
    email_otp: str,
    mobile_otp: str = "",
) -> dict[str, Any]:
    """Verify Email OTP, permanently store user in SQLite, and issue session token."""
    cid = challenge_id.strip()
    e_code = re.sub(r"\s+", "", email_otp)
    if not cid or len(e_code) != 6:
        raise AuthFlowError(400, "INVALID_OTP_FORMAT", "Please enter the 6-digit Email OTP.")

    now_s = int(time.time())
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM client_otp_challenges WHERE id = ?", (cid,)).fetchone()
        if not row:
            raise AuthFlowError(404, "CHALLENGE_NOT_FOUND", "Verification session not found. Please request a new Email OTP.")
        ch = dict(row)
        if int(ch["consumed"]) != 0:
            raise AuthFlowError(400, "OTP_ALREADY_USED", "This Email OTP has already been used.")
        if int(ch["expires_at"]) < now_s:
            raise AuthFlowError(400, "OTP_EXPIRED", "Email OTP has expired (10 minute limit). Please resend a new OTP.")
        if int(ch["attempts"]) >= MAX_OTP_ATTEMPTS:
            raise AuthFlowError(429, "OTP_LOCKED", "Too many failed OTP attempts. Please request a new Email OTP.")

        e_ok = hmac.compare_digest(_hash_otp(cid, "email", e_code), str(ch["email_otp_hash"]))
        if not e_ok:
            conn.execute("UPDATE client_otp_challenges SET attempts = attempts + 1 WHERE id = ?", (cid,))

    if not e_ok:
        raise AuthFlowError(400, "INVALID_EMAIL_OTP", "Email OTP is incorrect.")

    with get_conn() as conn:
        # Re-check uniqueness right before permanent insert
        existing = conn.execute("SELECT id FROM client_users WHERE LOWER(email) = ?", (ch["email"],)).fetchone()
        if existing:
            raise AuthFlowError(409, "PROFILE_ALREADY_EXISTS", "This email is already registered. Please log in.")

        uid = f"usr_{uuid.uuid4().hex[:12]}"
        now_iso = utc_now()
        role, access_level, perms, _ = resolve_access_profile(ch["email"])
        conn.execute(
            """
            INSERT INTO client_users (
                id, name, company_name, mobile, email, password_hash,
                role, access_level, permissions_json,
                email_verified, mobile_verified, is_active, created_at, updated_at, last_login_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 1, ?, ?, ?)
            """,
            (
                uid,
                ch["name"],
                ch["company_name"],
                ch["mobile"],
                ch["email"],
                ch["password_hash"],
                role,
                access_level,
                json.dumps(perms),
                now_iso,
                now_iso,
                now_iso,
            ),
        )
        conn.execute(
            "UPDATE client_otp_challenges SET email_verified = 1, consumed = 1 WHERE id = ?",
            (cid,),
        )
        user_row = conn.execute("SELECT * FROM client_users WHERE id = ?", (uid,)).fetchone()

    user = sanitize_public_user(dict(user_row))
    token = create_client_session_token(user)
    return {"user": user, "session_token": token}


def authenticate_client_login(*, email: str, password: str) -> dict[str, Any]:
    """Authenticate an existing client against permanent backend user storage."""
    clean_email = normalize_email(email)
    if not clean_email or not password:
        raise AuthFlowError(400, "MISSING_CREDENTIALS", "Please enter both Email ID and Password.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM client_users WHERE LOWER(email) = ?", (clean_email,)).fetchone()
        if not row:
            raise AuthFlowError(
                404,
                "NO_PROFILE_FOUND",
                "No profile found for this Email ID. Please Sign Up to create your account.",
            )
        u = dict(row)
        if not verify_password(password, str(u["password_hash"])):
            raise AuthFlowError(401, "INVALID_PASSWORD", "Incorrect password. Please try again.")
        if not bool(u["email_verified"]):
            raise AuthFlowError(403, "VERIFICATION_INCOMPLETE", "Email OTP verification is incomplete.")
        if int(u.get("is_active", 1)) == 0 and clean_email not in get_owner_emails():
            raise AuthFlowError(403, "ACCOUNT_SUSPENDED", "This client account has been paused by the account owner.")

        role, access_level, perms, _ = resolve_access_profile(clean_email, u.get("role"), u.get("access_level"))
        now_iso = utc_now()
        conn.execute(
            """
            UPDATE client_users
            SET role = ?, access_level = ?, permissions_json = ?, is_active = 1, last_login_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (role, access_level, json.dumps(perms), now_iso, now_iso, u["id"]),
        )
        fresh = conn.execute("SELECT * FROM client_users WHERE id = ?", (u["id"],)).fetchone()

    user = sanitize_public_user(dict(fresh))
    token = create_client_session_token(user)
    return {"user": user, "session_token": token}


def require_full_account_session(token: str | None) -> dict[str, Any]:
    user = verify_client_session_token(token)
    if not user:
        raise AuthFlowError(401, "AUTH_REQUIRED", "Please sign in first.")
    if not user.get("is_owner"):
        raise AuthFlowError(
            403,
            "OWNER_ACCESS_REQUIRED",
            f"Admin settings and technical controls are restricted strictly to {PRIMARY_OWNER_EMAIL}.",
        )
    return user


def list_client_accounts(acting_user: dict[str, Any]) -> list[dict[str, Any]]:
    if not acting_user.get("is_owner"):
        raise AuthFlowError(403, "OWNER_ACCESS_REQUIRED", "Owner access required.")
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM client_users ORDER BY created_at DESC").fetchall()
    return [sanitize_public_user(dict(r)) for r in rows]


def update_client_account_access(
    acting_user: dict[str, Any],
    *,
    target_user_id: str,
    role: str | None = None,
    access_level: str | None = None,
    is_active: bool | None = None,
) -> dict[str, Any]:
    if not acting_user.get("is_owner"):
        raise AuthFlowError(403, "OWNER_ACCESS_REQUIRED", "Owner access required.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM client_users WHERE id = ?", (target_user_id,)).fetchone()
        if not row:
            raise AuthFlowError(404, "CLIENT_NOT_FOUND", "Client profile not found.")
        cur = dict(row)
        target_email = normalize_email(cur["email"])
        if target_email in get_owner_emails():
            next_role, next_access, perms, _ = resolve_access_profile(target_email)
            next_active = 1
        else:
            # Strict rule: non-owner accounts always stay member / workspace
            next_role, next_access, perms, _ = resolve_access_profile(target_email)
            next_active = cur.get("is_active", 1) if is_active is None else (1 if is_active else 0)

        conn.execute(
            """
            UPDATE client_users
            SET role = ?, access_level = ?, permissions_json = ?, is_active = ?, updated_at = ?
            WHERE id = ?
            """,
            (next_role, next_access, json.dumps(perms), next_active, utc_now(), target_user_id),
        )
        updated = conn.execute("SELECT * FROM client_users WHERE id = ?", (target_user_id,)).fetchone()
    return sanitize_public_user(dict(updated))


DEFAULT_TASK_LIMITS: dict[str, int] = {
    "lead_scrape_per_day": 10,
    "max_leads_per_scrape": 50,
    "research_per_day": 15,
    "social_ai_per_day": 25,
    "outreach_per_day": 10,
    "ai_calls_per_day": 60,
}


def get_owner_control_limits() -> dict[str, int]:
    raw = get_setting("owner_task_control_limits", "").strip()
    out = dict(DEFAULT_TASK_LIMITS)
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                for k, default_v in DEFAULT_TASK_LIMITS.items():
                    if k in parsed:
                        out[k] = max(0, min(10000, int(parsed[k])))
        except Exception:
            pass
    return out


def save_owner_control_limits(patch: dict[str, Any]) -> dict[str, int]:
    cur = get_owner_control_limits()
    for k in DEFAULT_TASK_LIMITS:
        if k in patch and patch[k] is not None:
            cur[k] = max(0, min(10000, int(patch[k])))
    set_setting("owner_task_control_limits", json.dumps(cur))
    return cur


def _today_utc() -> str:
    return utc_now()[:10]


def get_user_daily_usage(user_id: str, is_owner: bool = False) -> dict[str, Any]:
    day = _today_utc()
    limits = get_owner_control_limits()
    used = {"lead_scrape": 0, "research": 0, "social_ai": 0, "outreach": 0, "ai_calls": 0}
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT task_type, count FROM client_task_usage WHERE user_id = ? AND usage_date = ?",
            (user_id, day),
        ).fetchall()
        for r in rows:
            if r["task_type"] in used:
                used[r["task_type"]] = int(r["count"] or 0)
    return {
        "date": day,
        "is_owner": is_owner,
        "limits": limits,
        "used": used,
    }


def check_and_consume_task_limit(user: dict[str, Any] | None, task_type: str) -> None:
    """Enforce owner-configured per-task daily API limits for non-owner members."""
    if not user or user.get("is_owner"):
        return
    uid = str(user.get("id") or "")
    if not uid:
        return
    limits = get_owner_control_limits()
    limit_key_map = {
        "lead_scrape": "lead_scrape_per_day",
        "research": "research_per_day",
        "social_ai": "social_ai_per_day",
        "outreach": "outreach_per_day",
        "ai_calls": "ai_calls_per_day",
    }
    limit_key = limit_key_map.get(task_type)
    if not limit_key:
        return
    max_allowed = int(limits.get(limit_key, 0))
    day = _today_utc()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT count FROM client_task_usage WHERE user_id = ? AND usage_date = ? AND task_type = ?",
            (uid, day, task_type),
        ).fetchone()
        cur_count = int(row["count"] or 0) if row else 0
        if max_allowed <= 0 or cur_count >= max_allowed:
            log_system_error(
                "task_limit",
                "TASK_LIMIT_REACHED",
                f"Member reached daily limit for {task_type} ({cur_count}/{max_allowed})",
                str(user.get("email") or ""),
            )
            raise AuthFlowError(
                429,
                "TASK_LIMIT_REACHED",
                f"Daily limit reached for this task ({cur_count}/{max_allowed}). Please try again tomorrow.",
            )
        conn.execute(
            """
            INSERT INTO client_task_usage (user_id, usage_date, task_type, count, updated_at)
            VALUES (?, ?, ?, 1, ?)
            ON CONFLICT(user_id, usage_date, task_type) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
            """,
            (uid, day, task_type, utc_now()),
        )


def list_system_error_logs(limit: int = 50) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, source, code, message, user_email, created_at FROM system_error_logs ORDER BY created_at DESC LIMIT ?",
            (max(1, min(100, limit)),),
        ).fetchall()
    return [dict(r) for r in rows]
