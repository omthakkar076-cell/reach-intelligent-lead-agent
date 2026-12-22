"""End-to-end integration tests for Reach Intelligence using the real Agent Reach CLI."""

from __future__ import annotations

import time
import pytest
from fastapi.testclient import TestClient

from app.lead_scraper import is_safe_public_url
from app.main import app
from app.reach_runner import validate_args


def test_command_allowlist_blocks_injection_and_destructive_cmds():
    with pytest.raises(ValueError):
        validate_args(["login", "instagram"])
    with pytest.raises(ValueError):
        validate_args(["uninstall"])
    with pytest.raises(ValueError):
        validate_args(["web", "search", "hello\n&& whoami"])
    with pytest.raises(ValueError):
        validate_args(["read", "file:///C:/Windows/System32/drivers/etc/hosts"])
    validate_args(["doctor"])
    validate_args(["web", "search", "ai marketing", "--limit", "3"])


def _wait_for_task(client: TestClient, task_id: str, timeout_s: float = 75.0) -> dict:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        res = client.get(f"/api/research/{task_id}")
        assert res.status_code == 200
        bundle = res.json()
        if bundle["task"]["status"] in ("completed", "failed"):
            return bundle
        time.sleep(0.6)
    raise AssertionError(f"Task {task_id} did not finish within {timeout_s}s")


def test_health_and_diagnostics():
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        h_json = h.json()
        assert h_json["agent_reach_found"] is True
        assert h_json["agent_reach_version"] == "1.6.2"

        diag = client.post("/api/channels/diagnostics")
        assert diag.status_code == 200
        channels = {c["channel"]: c for c in diag.json()["channels"]}
        assert "web" in channels
        assert "github" in channels
        assert "youtube" in channels
        assert channels["instagram"]["status_label"] in ("Requires Login", "Connected")


def test_real_web_research_storage_and_exports():
    with TestClient(app) as client:
        start = client.post(
            "/api/research",
            json={
                "query": "AI marketing agency positioning",
                "mode": "web",
                "depth": "quick",
                "channels": ["web"],
                "max_results": 2,
                "allow_public_fallback": True,
            },
        )
        assert start.status_code == 200
        task_id = start.json()["task_id"]

        bundle = _wait_for_task(client, task_id)
        assert bundle["task"]["status"] == "completed"
        assert len(bundle["items"]) >= 1
        assert bundle["report"] is not None
        report_id = bundle["report"]["id"]

        # Verify history & report persistence
        hist = client.get("/api/history")
        assert any(t["id"] == task_id for t in hist.json()["tasks"])
        reps = client.get("/api/reports")
        assert any(r["id"] == report_id for r in reps.json()["reports"])

        # Verify Markdown, JSON, and PDF exports
        md = client.get(f"/api/reports/{report_id}/export?format=md")
        assert md.status_code == 200 and "# " in md.text
        js = client.get(f"/api/reports/{report_id}/export?format=json")
        assert js.status_code == 200 and "report" in js.json()
        pdf = client.get(f"/api/reports/{report_id}/export?format=pdf")
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")

        # Verify grounded AI assistant chat
        chat = client.post(
            "/api/assistant/chat",
            json={"task_id": task_id, "question": "What are the key takeaways?"},
        )
        assert chat.status_code == 200
        assert len(chat.json()["content"]) > 20

        # Cleanup test task
        del_res = client.delete(f"/api/history/{task_id}")
        assert del_res.status_code == 200


def test_real_youtube_and_github_queries():
    with TestClient(app) as client:
        yt = client.post(
            "/api/research",
            json={
                "query": "Python FastAPI tutorial",
                "mode": "youtube",
                "depth": "quick",
                "channels": ["youtube"],
                "max_results": 2,
                "allow_public_fallback": True,
            },
        )
        assert yt.status_code == 200
        yt_id = yt.json()["task_id"]
        yt_bundle = _wait_for_task(client, yt_id)
        assert yt_bundle["task"]["status"] == "completed"
        assert any(i["channel"] == "youtube" for i in yt_bundle["items"])

        gh = client.post(
            "/api/research",
            json={
                "query": "fastapi",
                "mode": "github",
                "depth": "quick",
                "channels": ["github"],
                "max_results": 2,
                "allow_public_fallback": True,
            },
        )
        assert gh.status_code == 200
        gh_id = gh.json()["task_id"]
        gh_bundle = _wait_for_task(client, gh_id)
        assert gh_bundle["task"]["status"] == "completed"
        assert any(i["channel"] == "github" for i in gh_bundle["items"])

        client.delete(f"/api/history/{yt_id}")
        client.delete(f"/api/history/{gh_id}")


def test_realtime_lead_scraper_and_ssrf_guard():
    assert is_safe_public_url("https://example.com/about") is True
    assert is_safe_public_url("http://127.0.0.1:8787/api/health") is False
    assert is_safe_public_url("http://169.254.169.254/latest/meta-data/") is False
    assert is_safe_public_url("file:///etc/passwd") is False

    with TestClient(app) as client:
        res = client.post(
            "/api/leads/scrape",
            json={
                "industry": "B2B SaaS",
                "service_type": "SEO",
                "location": "Global",
                "sources": ["web"],
                "engine": "live_web",
                "max_results": 4,
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["industry"] == "B2B SaaS"
        assert body["service_type"] == "SEO"
        assert len(body["leads"]) >= 1
        first_lead = body["leads"][0]
        assert first_lead["website"].startswith("http")

        pitch = client.post(
            "/api/leads/pitch",
            json={"lead": first_lead, "service_type": "SEO"},
        )
        assert pitch.status_code == 200
        assert len(pitch.json()["pitch"]) > 20

        # Test chunked discovery + enrichment (100-lead architecture) & 1-click outreach guardrails
        disc = client.post(
            "/api/leads/discover",
            json={
                "industry": "E-commerce",
                "service_type": "Performance Marketing",
                "location": "Global",
                "sources": ["web"],
                "engine": "live_web",
                "max_results": 30,
            },
        )
        assert disc.status_code == 200
        disc_json = disc.json()
        assert len(disc_json["candidates"]) >= 1

        batch = client.post(
            "/api/leads/enrich-batch",
            json={"candidates": disc_json["candidates"][:3], "service_type": "Performance Marketing"},
        )
        assert batch.status_code == 200
        assert len(batch.json()["leads"]) >= 1
        assert "heat_tier" in batch.json()["leads"][0]

        outreach = client.post(
            "/api/outreach/trigger",
            json={
                "leads": batch.json()["leads"],
                "channels": ["email", "whatsapp"],
                "service_type": "Performance Marketing",
                "email_subject": "Audit for {{company_name}}",
                "email_body": "Hi {{company_name}}, noticed {{top_gap}}",
                "whatsapp_message": "Hi {{company_name}}!",
                "outreach_config": {
                    "email_mode": "webhook",
                    "email_webhook_url": "http://127.0.0.1:9999/hook",
                    "whatsapp_mode": "none",
                },
            },
        )
        assert outreach.status_code == 200
        oj = outreach.json()
        assert oj["channels"]["email"]["configured"] is False
        assert "valid public http(s) URL" in oj["channels"]["email"]["message"]
        assert oj["channels"]["whatsapp"]["configured"] is False

        # Verify Channel Connections includes email_outreach & whatsapp_outreach + /api/outreach/status
        chs_res = client.get("/api/channels")
        assert chs_res.status_code == 200
        chs = {c["channel"]: c for c in chs_res.json()["channels"]}
        assert "email_outreach" in chs
        assert "whatsapp_outreach" in chs

        st_res = client.get("/api/outreach/status")
        assert st_res.status_code == 200
        st_json = st_res.json()
        assert st_json["email"]["enabled"] is False
        assert st_json["whatsapp"]["enabled"] is False

        st_enabled = client.get(
            "/api/outreach/status",
            headers={"X-Outreach-Config": '{"email_mode":"resend","resend_api_key":"re_test_123","whatsapp_mode":"whatsapp_cloud","whatsapp_token":"tok","whatsapp_phone_id":"123"}'},
        )
        assert st_enabled.status_code == 200
        assert st_enabled.json()["email"]["enabled"] is True
        assert st_enabled.json()["whatsapp"]["enabled"] is True

        em_test = client.post("/api/channels/email_outreach/test")
        assert em_test.status_code == 200
        assert em_test.json()["test"]["ok"] is False

        wa_test = client.post("/api/channels/whatsapp_outreach/test")
        assert wa_test.status_code == 200
        assert wa_test.json()["test"]["ok"] is False

        assert "has_website" in first_lead
        assert "website_status" in first_lead
        assert "company_type" in first_lead
        assert "verification_level" in first_lead


def test_social_ai_goals_trends_creatives_and_approval():
    with TestClient(app) as client:
        st = client.get("/api/social-ai/state")
        assert st.status_code == 200
        assert "goals" in st.json()
        assert "graphic-designer" in st.json()["skills_installed"]

        upd = client.put(
            "/api/social-ai/goals",
            json={
                "brand_name": "ReachTestBrand",
                "brand_stage": "Early-Stage Startup",
                "what_we_do": "We build WhatsApp appointment reminders for dental clinics",
                "monthly_followers_goal": 25000,
                "monthly_reach_goal": 500000,
            },
        )
        assert upd.status_code == 200
        assert upd.json()["goals"]["brand_name"] == "ReachTestBrand"
        assert upd.json()["goals"]["brand_stage"] == "Early-Stage Startup"
        assert upd.json()["goals"]["monthly_followers_goal"] == 25000

        prof = client.post(
            "/api/social-ai/profiles",
            json={"role": "self", "name": "ReachTestBrand", "platform": "linkedin", "handle": "reachtestbrand"},
        )
        assert prof.status_code == 200
        pid = prof.json()["profile"]["id"]

        gen = client.post(
            "/api/social-ai/creatives/generate",
            json={"platform": "linkedin", "format_type": "carousel", "topic_override": "Cutting dental clinic no-shows", "count": 1},
        )
        assert gen.status_code == 200
        cr = gen.json()["creatives"][0]
        assert cr["status"] == "pending_approval"
        assert "2 billion" not in cr["caption"].lower()
        assert "graphic_brief" in cr and "headline" in cr["graphic_brief"]

        app_res = client.post(
            f"/api/social-ai/creatives/{cr['id']}/action",
            json={"action": "approve_schedule"},
        )
        assert app_res.status_code == 200
        app_cr = app_res.json()["creative"]
        assert app_cr["status"] == "scheduled"
        assert app_cr["scheduled_for"]
        assert len(app_cr["production_kit"]["carousel_slides"]) >= 4
        assert len(app_cr["production_kit"]["video_script"]["scenes"]) >= 4

        pub_res = client.post(
            f"/api/social-ai/creatives/{cr['id']}/action",
            json={"action": "post_now"},
        )
        assert pub_res.status_code == 200
        # Honest fallback when no external publisher webhook or token is configured
        assert pub_res.json()["creative"]["status"] in ("needs_publisher", "published")

        client.delete(f"/api/social-ai/profiles/{pid}")
        client.delete(f"/api/social-ai/creatives/{cr['id']}")


def test_meta_instagram_unified_oauth_and_callbacks():
    import base64
    import hashlib
    import hmac
    import json
    from urllib.parse import parse_qs, urlparse

    from app.db import get_setting, set_setting
    from app.meta_oauth import PRODUCTION_BASE_URL, parse_signed_request, sanitize_return_to

    prev_id = get_setting("meta_app_id", "")
    prev_sec = get_setting("meta_app_secret", "")
    prev_cfg = get_setting("meta_login_config_id", "")

    def make_signed_request(payload: dict, secret: str) -> str:
        raw_p = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        p_b64 = base64.urlsafe_b64encode(raw_p).rstrip(b"=").decode("ascii")
        sig = hmac.new(secret.encode("utf-8"), p_b64.encode("ascii"), hashlib.sha256).digest()
        s_b64 = base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii")
        return f"{s_b64}.{p_b64}"

    try:
        test_secret = "unit_test_meta_secret_12345"
        with TestClient(app) as client:
            cfg_res = client.put(
                "/api/auth/instagram/config",
                json={
                    "meta_app_id": "999888777666",
                    "meta_app_secret": test_secret,
                    "meta_login_config_id": "111222333444",
                },
            )
            assert cfg_res.status_code == 200
            st = cfg_res.json()
            assert st["configured"] is True
            assert st["app_id_configured"] is True
            assert st["app_secret_configured"] is True
            assert st["config_id_configured"] is True
            assert test_secret not in cfg_res.text
            assert st["production_redirect_uri"] == f"{PRODUCTION_BASE_URL}/api/auth/instagram/callback"
            assert st["deauthorize_callback_url"] == f"{PRODUCTION_BASE_URL}/api/auth/instagram/deauthorize"
            assert st["data_deletion_callback_url"] == f"{PRODUCTION_BASE_URL}/api/auth/instagram/data-deletion"

            # Start OAuth flow -> returns Facebook Login for Business Unified Login URL & sets HttpOnly CSRF cookie
            start_res = client.get("/api/auth/instagram/start?format=json&return_to=/?tab=social-ai&mode=unified")
            assert start_res.status_code == 200
            auth_url = start_res.json()["authorize_url"]
            parsed = urlparse(auth_url)
            assert parsed.netloc == "www.facebook.com"
            qs = parse_qs(parsed.query)
            assert qs["client_id"] == ["999888777666"]
            assert qs["config_id"] == ["111222333444"]
            assert "state" in qs
            state_tok = qs["state"][0]
            assert "reach_ig_oauth_state" in start_res.cookies

            # Callback must reject tampered state signature without exposing tokens
            bad_cb = client.get(
                f"/api/auth/instagram/callback?code=abc&state={state_tok}tamper",
                follow_redirects=False,
            )
            assert bad_cb.status_code in (302, 307)
            assert "ig_oauth=error" in (bad_cb.headers.get("location") or "")

            # Open redirect sanitization guard
            assert sanitize_return_to("https://evil.example/steal") == "/"
            assert sanitize_return_to("//evil.example/steal") == "/"
            assert sanitize_return_to("/?tab=social-ai") == "/?tab=social-ai"

            # Signed request validation rejects invalid signatures
            bad_deauth = client.post("/api/auth/instagram/deauthorize", data={"signed_request": "bad.payload"})
            assert bad_deauth.status_code == 400

            valid_sr = make_signed_request({"algorithm": "HMAC-SHA256", "user_id": "1784140000001", "issued_at": 1700000000}, test_secret)
            decoded = parse_signed_request(valid_sr, test_secret)
            assert decoded["user_id"] == "1784140000001"

            deauth_res = client.post("/api/auth/instagram/deauthorize", data={"signed_request": valid_sr})
            assert deauth_res.status_code == 200
            assert deauth_res.json()["revoked"] is True
            assert deauth_res.json()["user_id"] == "1784140000001"

            del_res = client.post("/api/auth/instagram/data-deletion", data={"signed_request": valid_sr})
            assert del_res.status_code == 200
            del_json = del_res.json()
            assert del_json["confirmation_code"].startswith("del_")
            assert del_json["url"].startswith(f"{PRODUCTION_BASE_URL}/api/auth/instagram/data-deletion?id=") or "id=" in del_json["url"]

            status_page = client.get(
                f"/api/auth/instagram/data-deletion?id={del_json['confirmation_code']}",
                headers={"Accept": "application/json"},
            )
            assert status_page.status_code == 200
            assert status_page.json()["confirmation_code"] == del_json["confirmation_code"]
            assert status_page.json()["status"] == "completed"
    finally:
        set_setting("meta_app_id", prev_id)
        set_setting("meta_app_secret", prev_sec)
        set_setting("meta_login_config_id", prev_cfg)


def test_lead_scraper_autosave_and_exclusion():
    from app.db import get_conn
    from app.lead_scraper import get_excluded_lead_sets

    report_id = None
    try:
        with TestClient(app) as client:
            save_res = client.post(
                "/api/leads/reports",
                json={
                    "industry": "TestSaaS",
                    "service_type": "SEO",
                    "location": "India",
                    "company_type": "startup",
                    "accuracy_mode": "deep",
                    "engine_used": "UnitTest Scraper",
                    "queries_executed": ["test saas query"],
                    "notes": [],
                    "leads": [
                        {
                            "company_name": "UniqueAlphaExampleCo",
                            "domain": "unique-alpha-example-xyz123.com",
                            "website": "https://unique-alpha-example-xyz123.com",
                            "heat_tier": "hot",
                            "fit_score": 92,
                            "emails": ["hello@unique-alpha-example-xyz123.com"],
                            "phones": [],
                            "gaps": ["Missing analytics"],
                            "tech_stack": [],
                            "socials": {},
                            "description": "Test company",
                            "source_engine": "UnitTest",
                            "scrape_status": "scraped",
                            "scraped_at": "2026-12-18T18:00:00Z",
                        }
                    ],
                },
            )
            assert save_res.status_code == 200
            rep = save_res.json()["report"]
            report_id = rep["id"]
            assert rep["total_leads"] == 1
            assert rep["hot_leads"] == 1

            # Verify it appears under Saved Reports -> Leads Scraper API
            list_res = client.get("/api/leads/reports?q=TestSaaS")
            assert list_res.status_code == 200
            assert any(r["id"] == report_id for r in list_res.json()["reports"])

            # Verify persisted exclusion sets block that domain and company name from reappearing in enrich-batch
            dom_excl, comp_excl = get_excluded_lead_sets()
            assert "unique-alpha-example-xyz123.com" in dom_excl
            assert "uniquealphaexampleco" in comp_excl

            batch_res = client.post(
                "/api/leads/enrich-batch",
                json={
                    "candidates": [
                        {
                            "title": "UniqueAlphaExampleCo",
                            "url": "https://unique-alpha-example-xyz123.com",
                            "snippet": "Test company",
                            "source_engine": "UnitTest",
                        }
                    ],
                    "service_type": "SEO",
                },
            )
            assert batch_res.status_code == 200
            assert batch_res.json()["leads"] == []

            # Delete test report cleanly
            if report_id:
                del_res = client.delete(f"/api/leads/reports/{report_id}")
                assert del_res.status_code == 200
    finally:
        with get_conn() as conn:
            conn.execute("DELETE FROM scraped_lead_history WHERE domain = ?", ("unique-alpha-example-xyz123.com",))
            if report_id:
                conn.execute("DELETE FROM lead_scrape_reports WHERE id = ?", (report_id,))


def test_multi_brand_200w_overview_and_html_studio():
    from app.social_ai import get_social_goals, list_brands, switch_active_brand

    prev_goals = get_social_goals()
    prev_brand_id = prev_goals.get("active_brand_id") or "brand_default"
    created_brand_id = None
    created_creative_id = None

    try:
        over_200 = " ".join(f"word{i}" for i in range(240))
        with TestClient(app) as client:
            b_res = client.post(
                "/api/social-ai/brands",
                json={
                    "brand_name": "ClinicFlowAI",
                    "niche": "Dental SaaS",
                    "brand_stage": "Early-Stage Startup",
                    "brand_overview": over_200,
                    "activate": True,
                },
            )
            assert b_res.status_code == 200
            b_data = b_res.json()["brand"]
            created_brand_id = b_data["id"]
            assert len(b_data["brand_overview"].split()) == 200

            an_res = client.post(
                "/api/social-ai/brands/analyze",
                json={
                    "brand_id": created_brand_id,
                    "brand_overview": "ClinicFlowAI cuts missed dental appointments in Mumbai and Bengaluru via smart WhatsApp reminders and automated recall slots.",
                },
            )
            assert an_res.status_code == 200
            strat = an_res.json()["strategy"]
            assert strat["positioning_thesis"]
            assert len(strat["out_of_box_pillars"]) >= 3

            gen = client.post(
                "/api/social-ai/creatives/generate",
                json={
                    "platform": "instagram",
                    "format_type": "reel_script",
                    "topic_override": "Why patients forget dental follow-ups",
                    "count": 1,
                },
            )
            assert gen.status_code == 200
            cr = gen.json()["creatives"][0]
            created_creative_id = cr["id"]
            kit = cr["production_kit"]
            assert "<!doctype html>" in kit["carousel_html"].lower()
            assert "<!doctype html>" in kit["video_html"].lower()
            assert "@keyframes" in kit["video_html"]

            rnd = client.post(
                "/api/social-ai/creatives/render-html",
                json={"creative": cr, "theme": "emerald_terminal"},
            )
            assert rnd.status_code == 200
            assert "#10b981" in rnd.json()["carousel_html"]
            assert "#10b981" in rnd.json()["video_html"]

            # Cleanly restore previous active brand
            brands = list_brands()
            if any(b["id"] == prev_brand_id for b in brands):
                switch_active_brand(prev_brand_id)
            if created_brand_id and created_brand_id != prev_brand_id:
                client.delete(f"/api/social-ai/brands/{created_brand_id}")
            if created_creative_id:
                client.delete(f"/api/social-ai/creatives/{created_creative_id}")
    except Exception:
        if any(b["id"] == prev_brand_id for b in list_brands()):
            switch_active_brand(prev_brand_id)
        raise


def test_client_auth_signup_otp_and_login(monkeypatch):
    from app import client_auth
    from app.db import get_conn

    test_email = "auth_pytest_client@example.com"
    test_mobile = "+919876543219"
    sent_otps: dict[str, str] = {}

    def _cleanup():
        with get_conn() as conn:
            conn.execute("DELETE FROM client_users WHERE email = ? OR mobile = ?", (test_email, test_mobile))
            conn.execute("DELETE FROM client_otp_challenges WHERE email = ? OR mobile = ?", (test_email, test_mobile))

    _cleanup()
    try:
        with TestClient(app) as client:
            # 1. Unauthenticated session initially
            sess0 = client.get("/api/auth/session")
            assert sess0.status_code == 200
            assert sess0.json()["authenticated"] is False

            # 2. Login on unknown email returns 404 NO_PROFILE_FOUND ("No profile found")
            missing_login = client.post(
                "/api/auth/login",
                json={"email": test_email, "password": "SomePassword123"},
            )
            assert missing_login.status_code == 404
            assert "no profile found" in missing_login.json()["detail"].lower()

            # 3. Verify 503 if OTP providers are unconfigured
            monkeypatch.setattr(
                client_auth,
                "_resolve_otp_provider_config",
                lambda: {"email_provider": None, "mobile_provider": None},
            )
            unconf = client.post(
                "/api/auth/signup/request-otp",
                json={
                    "name": "Aarav Mehta",
                    "company_name": "GrowthMint Labs",
                    "mobile": test_mobile,
                    "email": test_email,
                    "password": "StrongPassword!99",
                },
            )
            assert unconf.status_code == 503

            # 4. Configure mocked live Email OTP dispatcher (Mobile OTP no longer required)
            monkeypatch.setattr(
                client_auth,
                "_resolve_otp_provider_config",
                lambda: {"email_provider": "smtp", "mobile_provider": None},
            )

            async def fake_email_otp(email: str, name: str, otp_code: str, cfg: dict) -> str:
                sent_otps["email"] = otp_code
                return "SMTP (smtp.gmail.com)"

            monkeypatch.setattr(client_auth, "_dispatch_email_otp", fake_email_otp)

            st_res = client.get("/api/auth/client/status")
            assert st_res.status_code == 200
            assert st_res.json()["ready"] is True
            assert st_res.json()["mobile_otp_required"] is False

            req_res = client.post(
                "/api/auth/signup/request-otp",
                json={
                    "name": "Aarav Mehta",
                    "company_name": "GrowthMint Labs",
                    "mobile": test_mobile,
                    "email": test_email,
                    "password": "StrongPassword!99",
                },
            )
            assert req_res.status_code == 200
            req_data = req_res.json()
            challenge_id = req_data["challenge_id"]
            assert "email_otp" not in req_data
            assert "mobile_otp" not in req_data
            assert len(sent_otps["email"]) == 6

            # Wrong Email OTP must fail and increment attempts in SQLite (must not silently authenticate)
            bad_otp = client.post(
                "/api/auth/signup/verify-otp",
                json={
                    "challenge_id": challenge_id,
                    "email_otp": "000000" if sent_otps["email"] != "000000" else "999999",
                },
            )
            assert bad_otp.status_code == 400
            with get_conn() as conn:
                row = conn.execute(
                    "SELECT attempts, consumed FROM client_otp_challenges WHERE id = ?", (challenge_id,)
                ).fetchone()
                assert row["attempts"] == 1
                assert row["consumed"] == 0

            # Correct Email OTP verifies, permanently saves profile + mobile number, and issues HttpOnly cookie
            good_otp = client.post(
                "/api/auth/signup/verify-otp",
                json={
                    "challenge_id": challenge_id,
                    "email_otp": sent_otps["email"],
                },
            )
            assert good_otp.status_code == 200
            user = good_otp.json()["user"]
            assert user["email"] == test_email
            assert user["mobile"] == test_mobile
            assert user["company_name"] == "GrowthMint Labs"
            assert user["email_verified"] is True
            assert user["mobile_verified"] is False
            assert "password_hash" not in user

            # Replay same OTP challenge must fail
            replay = client.post(
                "/api/auth/signup/verify-otp",
                json={
                    "challenge_id": challenge_id,
                    "email_otp": sent_otps["email"],
                },
            )
            assert replay.status_code == 400

            # Authenticated session persists via cookie
            sess1 = client.get("/api/auth/session")
            assert sess1.status_code == 200
            assert sess1.json()["authenticated"] is True
            assert sess1.json()["user"]["email"] == test_email

            # Logout clears cookie
            out = client.post("/api/auth/logout")
            assert out.status_code == 200
            assert client.get("/api/auth/session").json()["authenticated"] is False

            # Wrong password rejected (401), correct password logs in (200)
            bad_pw = client.post(
                "/api/auth/login",
                json={"email": test_email, "password": "WrongPassword123"},
            )
            assert bad_pw.status_code == 401

            ok_pw = client.post(
                "/api/auth/login",
                json={"email": test_email, "password": "StrongPassword!99"},
            )
            assert ok_pw.status_code == 200
            assert ok_pw.json()["user"]["name"] == "Aarav Mehta"
            assert client.get("/api/auth/session").json()["authenticated"] is True
    finally:
        _cleanup()


def test_owner_full_account_access_and_client_management(monkeypatch):
    from app import client_auth
    from app.db import get_conn

    # Primary owner omthakkar076@gmail.com must always resolve to owner + full_account permissions
    assert "omthakkar076@gmail.com" in client_auth.get_owner_emails()
    role, access_level, perms, is_owner = client_auth.resolve_access_profile("omthakkar076@gmail.com")
    assert role == "owner"
    assert access_level == "full_account"
    assert is_owner is True
    assert "*" in perms
    assert "clients:manage" in perms

    owner_email = "pytest_owner_admin@example.com"
    owner_mobile = "+919800000001"
    client_email = "pytest_std_client@example.com"
    client_mobile = "+919800000002"
    monkeypatch.setenv("OWNER_EMAILS", owner_email)

    sent_otps: dict[str, str] = {}
    monkeypatch.setattr(
        client_auth,
        "_resolve_otp_provider_config",
        lambda: {"email_provider": "smtp", "mobile_provider": None},
    )

    async def fake_email_otp(email: str, name: str, otp_code: str, cfg: dict) -> str:
        sent_otps["email"] = otp_code
        return "SMTP (smtp.gmail.com)"

    monkeypatch.setattr(client_auth, "_dispatch_email_otp", fake_email_otp)

    def _cleanup():
        with get_conn() as conn:
            rows = conn.execute("SELECT id FROM client_users WHERE email IN (?, ?)", (owner_email, client_email)).fetchall()
            uids = [r["id"] for r in rows]
            for uid in uids:
                conn.execute("DELETE FROM lead_scrape_reports WHERE user_id = ?", (uid,))
                conn.execute("DELETE FROM scraped_lead_history WHERE user_id = ?", (uid,))
                conn.execute("DELETE FROM user_social_goals WHERE user_id = ?", (uid,))
                conn.execute("DELETE FROM social_brands WHERE user_id = ?", (uid,))
                conn.execute("DELETE FROM client_task_usage WHERE user_id = ?", (uid,))
            conn.execute("DELETE FROM client_users WHERE email IN (?, ?)", (owner_email, client_email))
            conn.execute("DELETE FROM client_otp_challenges WHERE email IN (?, ?)", (owner_email, client_email))
            conn.execute("DELETE FROM system_error_logs WHERE user_email IN (?, ?)", (owner_email, client_email))

    _cleanup()
    try:
        # 1. Unauthenticated public auth status must NOT leak technical backend fields
        with TestClient(app) as anon:
            pub_st = anon.get("/api/auth/client/status").json()
            assert "storage_backend" not in pub_st
            assert "email_otp_provider" not in pub_st
            assert pub_st["ready"] is True

        # 2. Standard client signup gets strictly "member" access (never admin) and cannot view admin controls or technical endpoints
        with TestClient(app) as std_client:
            assert std_client.get("/api/auth/clients").status_code == 401
            assert std_client.get("/api/admin/controls").status_code == 401
            r1 = std_client.post(
                "/api/auth/signup/request-otp",
                json={
                    "name": "Standard Client",
                    "company_name": "Client Co",
                    "mobile": client_mobile,
                    "email": client_email,
                    "password": "ClientPassword!12",
                },
            )
            assert r1.status_code == 200
            assert r1.json()["email_sent_via"] == "Email"
            v1 = std_client.post(
                "/api/auth/signup/verify-otp",
                json={"challenge_id": r1.json()["challenge_id"], "email_otp": sent_otps["email"]},
            )
            assert v1.status_code == 200
            u1 = v1.json()["user"]
            assert u1["role"] == "member"
            assert u1["access_level"] == "workspace"
            assert u1["is_owner"] is False
            assert std_client.get("/api/auth/clients").status_code == 403
            assert std_client.get("/api/admin/controls").status_code == 403
            assert std_client.get("/api/channels").status_code == 403
            std_id = u1["id"]

            # Member saves private brand & private lead report in their isolated profile
            b_save = std_client.post(
                "/api/social-ai/brands",
                json={"brand_name": "SecretMemberBrand", "niche": "Fintech", "brand_overview": "Private member overview.", "activate": True},
            )
            assert b_save.status_code == 200
            l_save = std_client.post(
                "/api/leads/reports",
                json={
                    "id": f"leadrep_iso_{std_id[-6:]}",
                    "title": "Secret Member Leads",
                    "industry": "SaaS",
                    "service_type": "SEO",
                    "leads": [{"company_name": "SecretCo", "domain": "secretco.example.com", "heat_tier": "hot"}],
                },
            )
            assert l_save.status_code == 200

        # 3. Owner account signs up -> owner access + technical controls + complete profile isolation from Member
        with TestClient(app) as owner_client:
            r2 = owner_client.post(
                "/api/auth/signup/request-otp",
                json={
                    "name": "Om Thakkar",
                    "company_name": "Reach HQ",
                    "mobile": owner_mobile,
                    "email": owner_email,
                    "password": "OwnerPassword!99",
                },
            )
            assert r2.status_code == 200
            v2 = owner_client.post(
                "/api/auth/signup/verify-otp",
                json={"challenge_id": r2.json()["challenge_id"], "email_otp": sent_otps["email"]},
            )
            assert v2.status_code == 200
            u2 = v2.json()["user"]
            assert u2["role"] == "owner"
            assert u2["access_level"] == "full_account"
            assert u2["is_owner"] is True

            # Owner sees technical auth_status and admin controls
            adm = owner_client.get("/api/admin/controls")
            assert adm.status_code == 200
            assert adm.json()["auth_status"]["storage_backend"] == "sqlite_local"

            # Owner profile must NOT see Member's private leads or brands
            owner_leads = owner_client.get("/api/leads/reports").json()["reports"]
            assert all(rep["title"] != "Secret Member Leads" for rep in owner_leads)
            owner_brands = owner_client.get("/api/social-ai/brands").json()["brands"]
            assert all(b["brand_name"] != "SecretMemberBrand" for b in owner_brands)

            roster = owner_client.get("/api/auth/clients")
            assert roster.status_code == 200
            emails = {c["email"] for c in roster.json()["clients"]}
            assert client_email in emails
            assert owner_email in emails

            # Even if PATCH attempts role=admin on a non-owner, backend enforces strict "member" role
            prom = owner_client.patch(
                f"/api/auth/clients/{std_id}",
                json={"role": "admin", "access_level": "full_account"},
            )
            assert prom.status_code == 200
            assert prom.json()["client"]["role"] == "member"
            assert prom.json()["client"]["access_level"] == "workspace"

            # Owner sets strict per-task limit: ai_calls_per_day = 1
            prev_limits = adm.json()["limits"]
            lim_upd = owner_client.put("/api/admin/controls", json={"limits": {"ai_calls_per_day": 1}})
            assert lim_upd.status_code == 200
            assert lim_upd.json()["limits"]["ai_calls_per_day"] == 1

            # Owner account remains protected against deactivation/demotion
            prot = owner_client.patch(
                f"/api/auth/clients/{u2['id']}",
                json={"role": "member", "access_level": "workspace", "is_active": False},
            )
            assert prot.status_code == 200
            assert prot.json()["client"]["role"] == "owner"
            assert prot.json()["client"]["access_level"] == "full_account"
            assert prot.json()["client"]["is_active"] is True

        # 4. Member hits ai_calls_per_day limit on 2nd pitch call (429), and Owner sees it in error_logs
        with TestClient(app) as std_client2:
            lp = std_client2.post("/api/auth/login", json={"email": client_email, "password": "ClientPassword!12"})
            assert lp.status_code == 200
            p1 = std_client2.post("/api/leads/pitch", json={"lead": {"company_name": "Demo"}, "service_type": "SEO"})
            assert p1.status_code == 200
            p2 = std_client2.post("/api/leads/pitch", json={"lead": {"company_name": "Demo"}, "service_type": "SEO"})
            assert p2.status_code == 429

        with TestClient(app) as owner_client2:
            owner_client2.post("/api/auth/login", json={"email": owner_email, "password": "OwnerPassword!99"})
            adm2 = owner_client2.get("/api/admin/controls").json()
            assert any(e["code"] == "TASK_LIMIT_REACHED" for e in adm2["error_logs"])
            owner_client2.put("/api/admin/controls", json={"limits": prev_limits})
    finally:
        _cleanup()


def test_unlimited_competitors_references_ideas_and_hooks():
    import json

    from app.db import get_conn

    created_profiles: list[str] = []
    created_refs: list[str] = []
    created_ideas: list[str] = []
    created_creatives: list[str] = []
    try:
        with TestClient(app) as client:
            # 1. Unlimited competitors (add 6 distinct competitors without cap)
            for idx in range(6):
                res = client.post(
                    "/api/social-ai/profiles",
                    json={
                        "role": "leader",
                        "name": f"RivalOrg{idx}",
                        "platform": "linkedin" if idx % 2 == 0 else "instagram",
                        "handle": f"rival_handle_{idx}",
                        "niche": "AI Automation",
                    },
                )
                assert res.status_code == 200
                created_profiles.append(res.json()["profile"]["id"])

            # 2. Unlimited reference creatives (PNG) and reference videos (MP4)
            png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
            mp4_bytes = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
            r_img = client.post(
                "/api/social-ai/references/upload",
                files={"file": ("hook-carousel.png", png_bytes, "image/png")},
                data={
                    "title": "High Contrast Hook Slide",
                    "notes": "Bold 2-line contrast opener with clean whitespace",
                    "focus_tags": json.dumps(["Hook Pattern", "Visual Design"]),
                    "competitor_name": "RivalOrg0",
                },
            )
            assert r_img.status_code == 200
            img_ref = r_img.json()["reference"]
            created_refs.append(img_ref["id"])
            assert img_ref["media_type"] == "image"
            assert img_ref["extracted_dna"]["hook_pattern"]

            r_vid = client.post(
                "/api/social-ai/references/upload",
                files={"file": ("viral-reel-ref.mp4", mp4_bytes, "video/mp4")},
                data={
                    "title": "Fast-Paced Demo Reel",
                    "notes": "2s kinetic caption hook + quick product walkthrough",
                    "focus_tags": json.dumps(["Video Pacing", "Virality"]),
                },
            )
            assert r_vid.status_code == 200
            vid_ref = r_vid.json()["reference"]
            created_refs.append(vid_ref["id"])
            assert vid_ref["media_type"] == "video"

            # Verify file streaming endpoint serves uploaded bytes securely
            f_res = client.get(vid_ref["media_url"])
            assert f_res.status_code == 200
            assert f_res.content == mp4_bytes

            # 3. Generate scored Ideas + Write one Idea to Draft + swap active Hook
            ideas_res = client.post(
                "/api/social-ai/ideas/generate",
                json={"prompt_override": "Contrarian WhatsApp bot audit checklist", "count": 3},
            )
            assert ideas_res.status_code == 200
            ideas_list = ideas_res.json()["ideas"]
            assert len(ideas_list) >= 2
            created_ideas.extend(i["id"] for i in ideas_list)

            wr = client.post(f"/api/social-ai/ideas/{ideas_list[0]['id']}/write")
            assert wr.status_code == 200
            draft = wr.json()["creative"]
            assert draft is not None
            created_creatives.append(draft["id"])
            assert len(draft["hooks"]) == 3
            assert draft["needs_checking"]

            sw = client.put(
                f"/api/social-ai/creatives/{draft['id']}/hook",
                json={"hook": draft["hooks"][1]},
            )
            assert sw.status_code == 200
            assert sw.json()["creative"]["hook_line_1"] == draft["hooks"][1][:120]

            # 4. Brand Logo upload -> stamped onto image_html / carousel_html / video_html
            st0 = client.get("/api/social-ai/state").json()
            active_bid = st0["goals"].get("active_brand_id") or "brand_default"
            logo_res = client.post(
                f"/api/social-ai/brands/{active_bid}/logo",
                files={"file": ("brand-logo.png", png_bytes, "image/png")},
            )
            assert logo_res.status_code == 200
            logo_url = logo_res.json()["brand_logo_url"]
            assert f"/api/social-ai/brands/{active_bid}/logo/file" in logo_url

            rnd_html = client.post("/api/social-ai/creatives/render-html", json={"creative": draft}).json()
            assert "image_html" in rnd_html and logo_url in rnd_html["image_html"]
            assert logo_url in rnd_html["carousel_html"]
            assert logo_url in rnd_html["video_html"]

            # 5. Approve idea explicitly as Image format -> builds single image_html + Content DNA caption
            wr_img = client.post(
                f"/api/social-ai/ideas/{ideas_list[1]['id']}/write",
                json={"format": "Image"},
            )
            assert wr_img.status_code == 200
            cr_img = wr_img.json()["creative"]
            assert cr_img is not None
            created_creatives.append(cr_img["id"])
            assert "image_html" in cr_img["production_kit"]
            assert cr_img["caption"]

            # 6. Run 08:00 AM Daily Brief -> returns brief + updates state.daily_briefs
            brief_res = client.post("/api/social-ai/daily-brief/run")
            assert brief_res.status_code == 200
            brief_data = brief_res.json()
            assert brief_data["ran"] is True
            created_brief_id = brief_data["brief"]["id"]

            # 7. State returns voices, ideas, references, profiles, creatives, daily_briefs & logo
            st = client.get("/api/social-ai/state").json()
            assert len([r for r in st["references"] if r["id"] in created_refs]) == 2
            assert len([p for p in st["profiles"] if p["id"] in created_profiles]) == 6
            assert any(b["id"] == created_brief_id for b in st["daily_briefs"])
            assert st["goals"]["brand_logo_url"] == logo_url
    finally:
        with get_conn() as conn:
            for pid in created_profiles:
                conn.execute("DELETE FROM social_profiles WHERE id = ?", (pid,))
            for iid in created_ideas:
                conn.execute("DELETE FROM social_ideas WHERE id = ?", (iid,))
            for cid in created_creatives:
                conn.execute("DELETE FROM social_creatives WHERE id = ?", (cid,))
            conn.execute("DELETE FROM social_daily_briefs WHERE user_id = 'legacy_local' AND summary LIKE '%08:00 AM%'")
        with TestClient(app) as client:
            for rid in created_refs:
                client.delete(f"/api/social-ai/references/{rid}")
            st_end = client.get("/api/social-ai/state").json()
            active_bid = st_end["goals"].get("active_brand_id") or "brand_default"
            client.delete(f"/api/social-ai/brands/{active_bid}/logo")


def test_seo_ai_per_user_isolation_codes_and_blog_approval():
    import json
    from app.client_auth import CLIENT_SESSION_COOKIE, create_client_session_token
    from app.db import get_conn, utc_now
    from app.main import app

    now = utc_now()
    with get_conn() as conn:
        for uid, email, comp in (
            ("seo_test_user_a", "seo_a@example.com", "Ideawonder AI"),
            ("seo_test_user_b", "seo_b@example.com", "Other Agency"),
        ):
            conn.execute(
                """
                INSERT OR REPLACE INTO client_users (
                    id, name, company_name, mobile, email, password_hash,
                    email_verified, mobile_verified, is_active, role, access_level, permissions_json,
                    created_at, updated_at, last_login_at
                ) VALUES (?, ?, ?, '+910000000001', ?, 'hash', 1, 1, 1, 'member', 'workspace', '[]', ?, ?, ?)
                """,
                (uid, uid, comp, email, now, now, now),
            )

    tok_a = create_client_session_token({"id": "seo_test_user_a", "email": "seo_a@example.com", "role": "member", "access_level": "workspace"})
    tok_b = create_client_session_token({"id": "seo_test_user_b", "email": "seo_b@example.com", "role": "member", "access_level": "workspace"})

    try:
        with TestClient(app) as client_a:
            client_a.cookies.set(CLIENT_SESSION_COOKIE, tok_a)
            upd = client_a.put(
                "/api/seo-ai/settings",
                json={
                    "domain": "ideawonder.ai",
                    "brand_name": "Ideawonder AI",
                    "niche": "AI Agents",
                    "pagespeed_api_key": "AIza_secret_psi_1234",
                    "lightspeed_api_key": "ls_secret_key_9999",
                    "gsc_property": "sc-domain:ideawonder.ai",
                    "ga4_property_id": "properties/99887766",
                },
            )
            assert upd.status_code == 200
            st_a = upd.json()
            assert st_a["site"]["domain"] == "ideawonder.ai"
            assert st_a["site"]["pagespeed_configured"] is True
            assert st_a["site"]["lightspeed_configured"] is True
            assert "AIza_secret_psi_1234" not in json.dumps(st_a)
            assert "ls_secret_key_9999" not in json.dumps(st_a)
            code_a = st_a["site"]["verification"]["verification_code"]
            assert code_a.startswith("scv1-")

            gen = client_a.post(
                "/api/seo-ai/blogs/generate",
                json={"topic": "How AI agents qualify inbound leads", "target_keyword": "ai lead qualification"},
            )
            assert gen.status_code == 200
            blog = gen.json()["blog"]
            assert blog["status"] == "waiting_approval"

            app_res = client_a.post(
                "/api/seo-ai/blogs/action",
                json={"blog_id": blog["id"], "action": "approve"},
            )
            assert app_res.status_code == 200
            assert app_res.json()["blog"]["status"] == "approved"

            chat_res = client_a.post("/api/seo-ai/chat", json={"message": "What should I do today?"})
            assert chat_res.status_code == 200
            assert chat_res.json()["reply"]["role"] == "assistant"

        with TestClient(app) as client_b:
            client_b.cookies.set(CLIENT_SESSION_COOKIE, tok_b)
            upd_b = client_b.put("/api/seo-ai/settings", json={"domain": "ideawonder.ai"})
            assert upd_b.status_code == 200
            st_b = upd_b.json()
            assert st_b["site"]["verification"]["verification_code"] != code_a
            assert st_b["site"]["lightspeed_configured"] is False
            assert len(st_b["blogs"]) == 0
    finally:
        with get_conn() as conn:
            conn.execute("DELETE FROM seo_workspaces WHERE user_id IN ('seo_test_user_a', 'seo_test_user_b')")
            conn.execute("DELETE FROM client_users WHERE id IN ('seo_test_user_a', 'seo_test_user_b')")
