"""Meta Instagram Unified Login OAuth, signed_request verification, and callbacks."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Request

from .db import get_conn, get_setting, set_setting, utc_now
from .social_ai import get_social_goals, mask_secret, update_social_goals, upsert_social_profile

PRODUCTION_BASE_URL = "https://reach-intelligent-lead-agent-two.vercel.app"
OAUTH_STATE_COOKIE = "reach_ig_oauth_state"
STATE_TTL_SECONDS = 900
DEFAULT_GRAPH_VERSION = "v22.0"

DEFAULT_UNIFIED_SCOPES = ",".join(
    [
        "instagram_basic",
        "instagram_content_publish",
        "pages_show_list",
        "pages_read_engagement",
        "business_management",
    ]
)
DEFAULT_IG_LOGIN_SCOPES = ",".join(
    [
        "instagram_business_basic",
        "instagram_business_content_publish",
    ]
)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    cleaned = val.strip().replace("-", "+").replace("_", "/")
    pad = (-len(cleaned)) % 4
    if pad:
        cleaned += "=" * pad
    return base64.b64decode(cleaned)


def get_graph_version() -> str:
    raw = (os.environ.get("META_GRAPH_VERSION") or DEFAULT_GRAPH_VERSION).strip()
    return raw if re.fullmatch(r"v\d+\.\d+", raw) else DEFAULT_GRAPH_VERSION


def get_meta_credentials() -> dict[str, str]:
    """Resolve Meta App credentials strictly on the server (env vars take precedence over local SQLite)."""
    app_id = (
        os.environ.get("META_APP_ID")
        or os.environ.get("INSTAGRAM_APP_ID")
        or get_setting("meta_app_id", "")
        or ""
    ).strip()
    app_secret = (
        os.environ.get("META_APP_SECRET")
        or os.environ.get("INSTAGRAM_APP_SECRET")
        or get_setting("meta_app_secret", "")
        or ""
    ).strip()
    config_id = (
        os.environ.get("META_LOGIN_CONFIG_ID")
        or get_setting("meta_login_config_id", "")
        or ""
    ).strip()
    return {
        "app_id": app_id,
        "app_secret": app_secret,
        "config_id": config_id,
        "graph_version": get_graph_version(),
    }


def save_local_meta_config(*, app_id: str | None = None, app_secret: str | None = None, config_id: str | None = None) -> None:
    """Persist local Meta OAuth configuration server-side in SQLite without returning raw secrets."""
    if app_id is not None:
        set_setting("meta_app_id", app_id.strip())
    if app_secret is not None:
        sec = app_secret.strip()
        if sec and "•" not in sec:
            set_setting("meta_app_secret", sec)
    if config_id is not None:
        set_setting("meta_login_config_id", config_id.strip())


def _get_state_signing_secret() -> str:
    explicit = (os.environ.get("OAUTH_STATE_SECRET") or "").strip()
    if explicit:
        return explicit
    creds = get_meta_credentials()
    if creds["app_secret"]:
        return creds["app_secret"]
    persisted = get_setting("oauth_state_secret", "").strip()
    if persisted:
        return persisted
    generated = secrets.token_hex(32)
    set_setting("oauth_state_secret", generated)
    return generated


def sanitize_return_to(raw_path: str | None) -> str:
    """Ensure post-OAuth redirects only target local same-origin relative paths."""
    val = (raw_path or "/").strip()
    if not val.startswith("/") or val.startswith("//") or "\\" in val or "\r" in val or "\n" in val:
        return "/"
    return val


def resolve_origin(request: Request | None = None) -> str:
    """Resolve the active origin from explicit PUBLIC_APP_URL or forwarded host headers."""
    explicit = (os.environ.get("PUBLIC_APP_URL") or os.environ.get("APP_PUBLIC_URL") or "").strip().rstrip("/")
    if explicit.startswith("https://") or explicit.startswith("http://"):
        return explicit
    if request is not None:
        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "http").split(",")[0].strip()
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc or "").split(",")[0].strip()
        if host:
            if "vercel.app" in host:
                proto = "https"
            return f"{proto}://{host}".rstrip("/")
    return PRODUCTION_BASE_URL


def build_callback_urls(request: Request | None = None) -> dict[str, str]:
    """Return canonical HTTPS production callback URLs plus the active runtime redirect URI."""
    origin = resolve_origin(request)
    override_redirect = (os.environ.get("INSTAGRAM_REDIRECT_URI") or os.environ.get("META_REDIRECT_URI") or "").strip()
    active_redirect = override_redirect or f"{origin}/api/auth/instagram/callback"
    return {
        "redirect_uri": active_redirect,
        "production_redirect_uri": f"{PRODUCTION_BASE_URL}/api/auth/instagram/callback",
        "deauthorize_callback_url": f"{PRODUCTION_BASE_URL}/api/auth/instagram/deauthorize",
        "data_deletion_callback_url": f"{PRODUCTION_BASE_URL}/api/auth/instagram/data-deletion",
        "active_origin": origin,
    }


def _compute_cookie_binding(nonce: str, secret: str) -> str:
    return hashlib.sha256(f"{secret}:{nonce}".encode("utf-8")).hexdigest()


def create_oauth_state(*, return_to: str = "/", mode: str = "unified") -> tuple[str, str]:
    """Generate a single-use HMAC-SHA256 signed OAuth state token and its HttpOnly cookie binding hash."""
    secret = _get_state_signing_secret()
    now_ts = int(time.time())
    exp_ts = now_ts + STATE_TTL_SECONDS
    nonce = secrets.token_hex(16)
    safe_return = sanitize_return_to(return_to)
    safe_mode = "instagram_login" if mode == "instagram_login" else "unified"

    with get_conn() as conn:
        conn.execute("DELETE FROM oauth_states WHERE expires_at < ?", (now_ts - 60,))
        conn.execute(
            "INSERT INTO oauth_states (nonce, provider, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)",
            (nonce, f"meta_{safe_mode}", exp_ts, utc_now()),
        )

    payload = {
        "n": nonce,
        "iat": now_ts,
        "exp": exp_ts,
        "m": safe_mode,
        "r": safe_return,
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    state_token = f"{payload_b64}.{_b64url_encode(sig)}"
    return state_token, _compute_cookie_binding(nonce, secret)


def verify_and_consume_oauth_state(state_token: str, cookie_binding: str | None) -> dict[str, Any]:
    """Validate HMAC signature, expiration, CSRF browser cookie binding, and single-use DB nonce."""
    if not state_token or "." not in state_token:
        raise ValueError("Missing or malformed OAuth state parameter.")
    payload_b64, sig_b64 = state_token.split(".", 1)
    secret = _get_state_signing_secret()
    expected_sig = _b64url_encode(
        hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(sig_b64, expected_sig):
        raise ValueError("Invalid OAuth state signature.")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise ValueError("Corrupted OAuth state payload.") from exc

    now_ts = int(time.time())
    exp_ts = int(payload.get("exp") or 0)
    iat_ts = int(payload.get("iat") or 0)
    nonce = str(payload.get("n") or "")
    if not nonce or exp_ts < now_ts or iat_ts > now_ts + 60:
        raise ValueError("OAuth state expired. Please retry Instagram login.")

    expected_cookie = _compute_cookie_binding(nonce, secret)
    if not cookie_binding or not hmac.compare_digest(cookie_binding.strip(), expected_cookie):
        raise ValueError("OAuth CSRF cookie mismatch. Ensure cookies are enabled and start login from the app.")

    with get_conn() as conn:
        row = conn.execute("SELECT nonce, used, expires_at FROM oauth_states WHERE nonce = ?", (nonce,)).fetchone()
        if not row:
            raise ValueError("Unknown or expired OAuth session nonce.")
        if int(row["used"]) != 0:
            raise ValueError("OAuth state already consumed (replay blocked).")
        if int(row["expires_at"]) < now_ts:
            raise ValueError("OAuth state expired.")
        conn.execute("UPDATE oauth_states SET used = 1 WHERE nonce = ?", (nonce,))

    return {
        "nonce": nonce,
        "mode": "instagram_login" if payload.get("m") == "instagram_login" else "unified",
        "return_to": sanitize_return_to(payload.get("r")),
    }


def build_authorize_url(request: Request, *, state_token: str, mode: str = "unified") -> tuple[str, str]:
    """Construct the official Meta Unified Login (or Instagram Login) authorization URL."""
    creds = get_meta_credentials()
    if not creds["app_id"] or not creds["app_secret"]:
        raise ValueError(
            "META_APP_ID and META_APP_SECRET are not configured on the backend server yet."
        )
    urls = build_callback_urls(request)
    redirect_uri = urls["redirect_uri"]

    if mode == "instagram_login":
        params = {
            "client_id": creds["app_id"],
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": DEFAULT_IG_LOGIN_SCOPES,
            "state": state_token,
            "enable_fb_login": "0",
        }
        return f"https://www.instagram.com/oauth/authorize?{urlencode(params)}", redirect_uri

    params: dict[str, str] = {
        "client_id": creds["app_id"],
        "redirect_uri": redirect_uri,
        "state": state_token,
        "response_type": "code",
    }
    if creds["config_id"]:
        params["config_id"] = creds["config_id"]
        params["override_default_response_type"] = "true"
    else:
        params["scope"] = DEFAULT_UNIFIED_SCOPES
    return f"https://www.facebook.com/{creds['graph_version']}/dialog/oauth?{urlencode(params)}", redirect_uri


async def _resolve_unified_ig_account(
    client: httpx.AsyncClient,
    *,
    access_token: str,
    app_id: str,
    app_secret: str,
    graph_version: str,
) -> dict[str, Any]:
    """Locate the authorized Instagram Business/Creator ID from /me/accounts or /debug_token granular_scopes."""
    base = f"https://graph.facebook.com/{graph_version}"

    # Path A: Connected Facebook Page -> instagram_business_account
    try:
        acc_res = await client.get(
            f"{base}/me/accounts",
            params={
                "fields": "id,name,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}",
                "access_token": access_token,
            },
        )
        if acc_res.status_code < 400:
            for page in acc_res.json().get("data") or []:
                ig_acc = page.get("instagram_business_account")
                if isinstance(ig_acc, dict) and ig_acc.get("id"):
                    return {
                        "ig_user_id": str(ig_acc["id"]),
                        "username": str(ig_acc.get("username") or ""),
                        "name": str(ig_acc.get("name") or ig_acc.get("username") or "Instagram Account"),
                        "profile_picture_url": str(ig_acc.get("profile_picture_url") or ""),
                        "followers_count": ig_acc.get("followers_count"),
                        "media_count": ig_acc.get("media_count"),
                        "linked_page_id": str(page.get("id") or ""),
                        "linked_page_name": str(page.get("name") or ""),
                    }
    except Exception:
        pass

    # Path B: Unified Login without Facebook Page via debug_token granular_scopes target_ids
    ig_target_id = ""
    meta_user_id = ""
    try:
        dbg_res = await client.get(
            f"{base}/debug_token",
            params={
                "input_token": access_token,
                "access_token": f"{app_id}|{app_secret}",
            },
        )
        if dbg_res.status_code < 400:
            data = dbg_res.json().get("data") or {}
            meta_user_id = str(data.get("user_id") or "")
            for gs in data.get("granular_scopes") or []:
                scope_name = str(gs.get("scope") or "")
                targets = gs.get("target_ids") or []
                if targets and "instagram" in scope_name:
                    ig_target_id = str(targets[0])
                    break
    except Exception:
        pass

    if ig_target_id:
        try:
            ig_res = await client.get(
                f"{base}/{ig_target_id}",
                params={
                    "fields": "id,username,name,profile_picture_url,followers_count,media_count",
                    "access_token": access_token,
                },
            )
            if ig_res.status_code < 400:
                ig = ig_res.json()
                return {
                    "ig_user_id": str(ig.get("id") or ig_target_id),
                    "username": str(ig.get("username") or ""),
                    "name": str(ig.get("name") or ig.get("username") or "Instagram Account"),
                    "profile_picture_url": str(ig.get("profile_picture_url") or ""),
                    "followers_count": ig.get("followers_count"),
                    "media_count": ig.get("media_count"),
                    "meta_user_id": meta_user_id,
                }
        except Exception:
            pass
        return {"ig_user_id": ig_target_id, "username": "", "name": "Instagram Business Account", "meta_user_id": meta_user_id}

    # Path C: Fallback to /me basic Meta profile
    try:
        me_res = await client.get(f"{base}/me", params={"fields": "id,name", "access_token": access_token})
        if me_res.status_code < 400:
            me = me_res.json()
            return {
                "ig_user_id": str(me.get("id") or meta_user_id),
                "username": "",
                "name": str(me.get("name") or "Connected Meta Account"),
                "meta_user_id": str(me.get("id") or meta_user_id),
            }
    except Exception:
        pass

    return {"ig_user_id": meta_user_id, "username": "", "name": "Connected Instagram Account", "meta_user_id": meta_user_id}


async def exchange_code_and_connect(request: Request, *, code: str, mode: str = "unified") -> dict[str, Any]:
    """Exchange OAuth authorization code server-side, resolve Instagram account, and store credentials securely."""
    creds = get_meta_credentials()
    if not creds["app_id"] or not creds["app_secret"]:
        raise ValueError("META_APP_ID and META_APP_SECRET must be set on the backend server.")

    clean_code = code.strip()
    if clean_code.endswith("#_"):
        clean_code = clean_code[:-2].strip()
    if not clean_code:
        raise ValueError("Missing authorization code.")

    urls = build_callback_urls(request)
    redirect_uri = urls["redirect_uri"]
    ver = creds["graph_version"]

    async with httpx.AsyncClient(timeout=20.0) as client:
        if mode == "instagram_login":
            tok_res = await client.post(
                "https://api.instagram.com/oauth/access_token",
                data={
                    "client_id": creds["app_id"],
                    "client_secret": creds["app_secret"],
                    "grant_type": "authorization_code",
                    "redirect_uri": redirect_uri,
                    "code": clean_code,
                },
            )
            if tok_res.status_code >= 400:
                raise ValueError(f"Instagram token exchange failed ({tok_res.status_code}): {tok_res.text[:220]}")
            tok_data = tok_res.json()
            access_token = str(tok_data.get("access_token") or "")
            expires_in = int(tok_data.get("expires_in") or 3600)
            ig_user_id = str(tok_data.get("user_id") or "")

            # Upgrade to 60-day long-lived token when possible
            try:
                ll_res = await client.get(
                    "https://graph.instagram.com/access_token",
                    params={
                        "grant_type": "ig_exchange_token",
                        "client_secret": creds["app_secret"],
                        "access_token": access_token,
                    },
                )
                if ll_res.status_code < 400 and ll_res.json().get("access_token"):
                    ll_data = ll_res.json()
                    access_token = str(ll_data["access_token"])
                    expires_in = int(ll_data.get("expires_in") or 5184000)
            except Exception:
                pass

            me_res = await client.get(
                f"https://graph.instagram.com/{ver}/me",
                params={
                    "fields": "id,user_id,username,name,account_type,profile_picture_url,followers_count,media_count",
                    "access_token": access_token,
                },
            )
            me_json = me_res.json() if me_res.status_code < 400 else {}
            account_info = {
                "ig_user_id": str(me_json.get("user_id") or me_json.get("id") or ig_user_id),
                "username": str(me_json.get("username") or ""),
                "name": str(me_json.get("name") or me_json.get("username") or "Instagram Account"),
                "account_type": str(me_json.get("account_type") or "BUSINESS"),
                "followers_count": me_json.get("followers_count"),
                "media_count": me_json.get("media_count"),
            }
        else:
            # Official Meta Unified Login (Facebook Login for Business -> Graph API)
            tok_res = await client.get(
                f"https://graph.facebook.com/{ver}/oauth/access_token",
                params={
                    "client_id": creds["app_id"],
                    "client_secret": creds["app_secret"],
                    "redirect_uri": redirect_uri,
                    "code": clean_code,
                },
            )
            if tok_res.status_code >= 400:
                raise ValueError(f"Meta Unified Login token exchange failed ({tok_res.status_code}): {tok_res.text[:240]}")
            tok_data = tok_res.json()
            access_token = str(tok_data.get("access_token") or "")
            if not access_token:
                raise ValueError("Meta OAuth response did not include an access_token.")
            expires_in = int(tok_data.get("expires_in") or 5184000)

            # Attempt long-lived exchange (User tokens upgrade to 60 days; SUAT tokens stay valid as-is)
            try:
                ll_res = await client.get(
                    f"https://graph.facebook.com/{ver}/oauth/access_token",
                    params={
                        "grant_type": "fb_exchange_token",
                        "client_id": creds["app_id"],
                        "client_secret": creds["app_secret"],
                        "fb_exchange_token": access_token,
                    },
                )
                if ll_res.status_code < 400 and ll_res.json().get("access_token"):
                    ll_data = ll_res.json()
                    access_token = str(ll_data["access_token"])
                    expires_in = int(ll_data.get("expires_in") or expires_in)
            except Exception:
                pass

            account_info = await _resolve_unified_ig_account(
                client,
                access_token=access_token,
                app_id=creds["app_id"],
                app_secret=creds["app_secret"],
                graph_version=ver,
            )

    expires_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(time.time()) + max(0, expires_in)))
    ig_id = str(account_info.get("ig_user_id") or "")
    username = str(account_info.get("username") or "")
    display_name = str(account_info.get("name") or username or "Instagram Business")

    # Persist credentials strictly server-side in SQLite (never sent to frontend)
    if ig_id:
        update_social_goals(
            {
                "instagram_ig_user_id": ig_id,
                "instagram_access_token": access_token,
            }
        )
    else:
        update_social_goals({"instagram_access_token": access_token})

    meta_record = {
        "mode": mode,
        "ig_user_id": ig_id,
        "meta_user_id": str(account_info.get("meta_user_id") or ""),
        "username": username,
        "name": display_name,
        "account_type": str(account_info.get("account_type") or "BUSINESS"),
        "followers_count": account_info.get("followers_count"),
        "media_count": account_info.get("media_count"),
        "expires_at": expires_at,
        "connected_at": utc_now(),
    }
    set_setting("ig_oauth_meta", json.dumps(meta_record))

    if username:
        prof = upsert_social_profile(
            role="self",
            name=display_name,
            platform="instagram",
            handle=username,
            niche=get_social_goals().get("niche", ""),
        )
        if account_info.get("followers_count") is not None:
            with get_conn() as conn:
                conn.execute(
                    "UPDATE social_profiles SET followers_label = ?, verification_status = 'oauth_connected' WHERE id = ?",
                    (f"{int(account_info['followers_count']):,} followers (OAuth)", prof["id"]),
                )

    return {
        "connected": True,
        "mode": mode,
        "instagram_ig_user_id": ig_id,
        "instagram_username": username,
        "instagram_name": display_name,
        "token_expires_at": expires_at,
    }


def parse_signed_request(signed_request: str, app_secret: str) -> dict[str, Any]:
    """Verify HMAC-SHA256 signature and decode Meta's signed_request payload."""
    if not app_secret:
        raise ValueError("META_APP_SECRET is not configured on the backend.")
    if not signed_request or "." not in signed_request:
        raise ValueError("Missing or malformed signed_request.")
    encoded_sig, payload_b64 = signed_request.split(".", 1)
    try:
        sig = _b64url_decode(encoded_sig)
        data = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise ValueError("Failed to decode signed_request.") from exc

    algo = str(data.get("algorithm") or "").upper()
    if algo != "HMAC-SHA256":
        raise ValueError(f"Unsupported signed_request algorithm: {algo or 'missing'}")

    expected_sig = hmac.new(app_secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    if not hmac.compare_digest(sig, expected_sig):
        raise ValueError("Invalid signed_request signature.")
    return data


def _clear_connected_instagram_data(external_user_id: str | None = None) -> None:
    """Clear stored Instagram OAuth tokens and metadata when disconnected, deauthorized, or deleted."""
    now = utc_now()
    meta_raw = get_setting("ig_oauth_meta", "")
    meta: dict[str, Any] = {}
    if meta_raw:
        try:
            meta = json.loads(meta_raw)
        except Exception:
            meta = {}

    should_clear = not external_user_id
    if external_user_id:
        if meta.get("ig_user_id") == external_user_id or meta.get("meta_user_id") == external_user_id:
            should_clear = True

    with get_conn() as conn:
        if should_clear:
            conn.execute(
                "UPDATE social_goals SET instagram_ig_user_id = '', instagram_access_token = '', updated_at = ? WHERE id = 1",
                (now,),
            )
            set_setting("ig_oauth_meta", "")
        elif external_user_id:
            conn.execute(
                """
                UPDATE social_goals
                SET instagram_ig_user_id = '', instagram_access_token = '', updated_at = ?
                WHERE id = 1 AND instagram_ig_user_id = ?
                """,
                (now, external_user_id),
            )


def handle_deauthorize_signed_request(signed_request: str) -> dict[str, Any]:
    """Validate Meta's Deauthorize signed_request and revoke local stored tokens for that user."""
    creds = get_meta_credentials()
    data = parse_signed_request(signed_request, creds["app_secret"])
    user_id = str(data.get("user_id") or "")
    _clear_connected_instagram_data(user_id or None)
    return {
        "ok": True,
        "revoked": True,
        "user_id": user_id,
        "revoked_at": utc_now(),
    }


def handle_data_deletion_signed_request(signed_request: str, request: Request | None = None) -> dict[str, str]:
    """Validate Meta's Data Deletion signed_request, purge user IG data, and return confirmation payload."""
    creds = get_meta_credentials()
    data = parse_signed_request(signed_request, creds["app_secret"])
    user_id = str(data.get("user_id") or "unknown")
    _clear_connected_instagram_data(user_id if user_id != "unknown" else None)
    confirmation_code = f"del_{secrets.token_hex(8)}"
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO oauth_deletion_requests (confirmation_code, provider, external_user_id, status, created_at) VALUES (?, 'meta_instagram', ?, 'completed', ?)",
            (confirmation_code, user_id, now),
        )
    urls = build_callback_urls(request)
    status_url = f"{urls['data_deletion_callback_url']}?id={confirmation_code}"
    return {
        "url": status_url,
        "confirmation_code": confirmation_code,
    }


def get_deletion_request_status(confirmation_code: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT confirmation_code, provider, external_user_id, status, created_at FROM oauth_deletion_requests WHERE confirmation_code = ?",
            (confirmation_code.strip(),),
        ).fetchone()
    return dict(row) if row else None


def disconnect_instagram_oauth() -> dict[str, Any]:
    _clear_connected_instagram_data(None)
    return {"ok": True, "connected": False}


def get_instagram_oauth_status(request: Request | None = None) -> dict[str, Any]:
    """Return safe public status, Meta Dashboard callback URLs, and masked token state (never secrets)."""
    creds = get_meta_credentials()
    goals = get_social_goals(include_secrets=True)
    urls = build_callback_urls(request)

    meta_raw = get_setting("ig_oauth_meta", "")
    meta_info: dict[str, Any] = {}
    if meta_raw:
        try:
            meta_info = json.loads(meta_raw)
        except Exception:
            meta_info = {}

    raw_tok = str(goals.get("instagram_access_token") or "").strip()
    ig_id = str(goals.get("instagram_ig_user_id") or meta_info.get("ig_user_id") or "").strip()

    missing: list[str] = []
    if not creds["app_id"]:
        missing.append("META_APP_ID")
    if not creds["app_secret"]:
        missing.append("META_APP_SECRET")

    return {
        "provider": "meta_instagram_unified",
        "configured": bool(creds["app_id"] and creds["app_secret"]),
        "app_id_configured": bool(creds["app_id"]),
        "app_secret_configured": bool(creds["app_secret"]),
        "config_id_configured": bool(creds["config_id"]),
        "graph_version": creds["graph_version"],
        "missing_env_vars": missing,
        "redirect_uri": urls["redirect_uri"],
        "production_redirect_uri": urls["production_redirect_uri"],
        "deauthorize_callback_url": urls["deauthorize_callback_url"],
        "data_deletion_callback_url": urls["data_deletion_callback_url"],
        "connected": bool(raw_tok),
        "instagram_ig_user_id": ig_id,
        "instagram_username": str(meta_info.get("username") or ""),
        "instagram_name": str(meta_info.get("name") or ""),
        "account_type": str(meta_info.get("account_type") or ""),
        "followers_count": meta_info.get("followers_count"),
        "token_expires_at": str(meta_info.get("expires_at") or ""),
        "connected_at": str(meta_info.get("connected_at") or ""),
        "token_masked": mask_secret(raw_tok),
    }
