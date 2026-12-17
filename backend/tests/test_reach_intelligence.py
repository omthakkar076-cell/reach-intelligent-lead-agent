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
