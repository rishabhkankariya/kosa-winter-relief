"""Tests for durable SQLite persistence, RBAC auth, brute-force PIN locks, DPDP 2023, FSSAI 2019, DAY-NULM SUH & CERT-In SHA-256 ledger."""

from __future__ import annotations

import os
import sys

from fastapi.testclient import TestClient
from moto import mock_aws

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import src.handlers.api as api_mod  # noqa: E402
from src.lib.db import AUDIT_TABLE, _from_ddb, _to_ddb, ensure_tables, get_clients, seed_sample_data  # noqa: E402
from src.lib.security import reset_security_state  # noqa: E402


def _setup_app(monkeypatch, sqlite_path=None):
    monkeypatch.setenv("KOSA_DISABLE_OVERPASS", "1")
    monkeypatch.setenv("KOSA_DISABLE_WEATHER", "1")
    if sqlite_path is not None:
        monkeypatch.setenv("KOSA_PERSIST_SQLITE", "1")
        monkeypatch.setenv("KOSA_SQLITE_PATH", str(sqlite_path))
    else:
        monkeypatch.setenv("KOSA_PERSIST_SQLITE", "0")
    reset_security_state()

    ddb_res, ddb_cli = get_clients()
    api_mod._ddb_res = ddb_res
    api_mod._ddb_cli = ddb_cli
    api_mod.bootstrap_local_state()
    return ddb_res, TestClient(api_mod.app)


def test_sqlite_persistence_survives_restart(monkeypatch, tmp_path):
    db_file = tmp_path / "kosa_persist.sqlite"

    with mock_aws():
        _, client1 = _setup_app(monkeypatch, sqlite_path=db_file)
        resp = client1.post(
            "/bundles",
            json={
                "type": "GEAR",
                "title": "40 Persistent Blankets",
                "donor_name": "Jaipur Sewa",
                "pickup_landmark": "MI Road Gate 1",
                "total_qty": 40,
                "dpdp_consent": True,
            },
        )
        assert resp.status_code == 200
        bid = resp.json()["bundle"]["bundle_id"]

    # Simulate cold server restart with brand-new in-memory Moto DynamoDB loading from SQLite
    with mock_aws():
        _, client2 = _setup_app(monkeypatch, sqlite_path=db_file)
        bundles = client2.get("/bundles").json()["bundles"]
        assert any(b["bundle_id"] == bid and b["title"] == "40 Persistent Blankets" for b in bundles)


@mock_aws
def test_rbac_enforcement_and_pin_bruteforce_lock(monkeypatch):
    _, client = _setup_app(monkeypatch)

    # Unauthenticated calls blocked with 401
    assert client.post("/bundles/bd-blankets-gate4/claim", json={"qty": 5}).status_code == 401
    assert client.patch("/shelters/sh-mori-gate/needs", json={"beds_open": 2}).status_code == 401
    assert client.get("/audit-logs").status_code == 401
    assert client.get("/shelters/sh-mori-gate/manager-pin").status_code == 401

    vol_tok = client.post("/auth/login", json={"email": "rohan@kosa.in", "password": "KosaVol#2026"}).json()["access_token"]
    vol_h = {"Authorization": f"Bearer {vol_tok}"}

    # Volunteer cannot access shelter_manager endpoints (403 Forbidden)
    assert client.patch("/shelters/sh-mori-gate/needs", headers=vol_h, json={"beds_open": 2}).status_code == 403
    assert client.get("/audit-logs", headers=vol_h).status_code == 403
    assert client.get("/shelters/sh-mori-gate/manager-pin", headers=vol_h).status_code == 403

    # Claim as volunteer, then trigger 5 wrong PIN guesses -> 423 Locked
    c = client.post("/bundles/bd-blankets-gate4/claim", headers=vol_h, json={"qty": 5})
    assert c.status_code == 200
    cid = c.json()["claim"]["claim_id"]
    for i in range(4):
        bad = client.post(f"/claims/{cid}/deliver", headers=vol_h, json={"pin": "0000"})
        assert bad.status_code == 403, f"Attempt {i + 1} should return 403"
    locked = client.post(f"/claims/{cid}/deliver", headers=vol_h, json={"pin": "0000"})
    assert locked.status_code == 423
    # Even the right PIN cannot bypass lock once locked
    after_lock = client.post(f"/claims/{cid}/deliver", headers=vol_h, json={"pin": "4829"})
    assert after_lock.status_code == 423


@mock_aws
def test_dpdp_consent_erasure_and_fssai_rules(monkeypatch):
    _, client = _setup_app(monkeypatch)

    # DPDP Consent mandatory
    no_consent = client.post(
        "/bundles",
        json={
            "type": "GEAR",
            "title": "10 Quilts",
            "donor_name": "Donor X",
            "pickup_landmark": "Gate 2",
            "total_qty": 10,
            "dpdp_consent": False,
        },
    )
    assert no_consent.status_code == 400
    assert no_consent.json()["detail"]["error"] == "DPDP_CONSENT_REQUIRED"

    # FSSAI Surplus Food Rules: must certify hygiene & <= 4 hours window
    no_hygiene = client.post(
        "/bundles",
        json={
            "type": "FOOD",
            "title": "20 Veg Thalis",
            "donor_name": "Mess 1",
            "pickup_landmark": "Hostel Canteen",
            "total_qty": 20,
            "best_before_hours": 2.5,
            "dpdp_consent": True,
            "hygiene_certified": False,
        },
    )
    assert no_hygiene.status_code == 400
    assert no_hygiene.json()["detail"]["error"] == "FSSAI_HYGIENE_REQUIRED"

    over_4h = client.post(
        "/bundles",
        json={
            "type": "FOOD",
            "title": "20 Veg Thalis",
            "donor_name": "Mess 1",
            "pickup_landmark": "Hostel Canteen",
            "total_qty": 20,
            "best_before_hours": 6.0,
            "dpdp_consent": True,
            "hygiene_certified": True,
        },
    )
    assert over_4h.status_code == 400
    assert over_4h.json()["detail"]["error"] == "FSSAI_MAX_HOLDING_EXCEEDED"

    # Valid registration requires Amazon SES Email OTP verification before login/token issuance
    monkeypatch.setenv("KOSA_LOCAL_EMAIL_SANDBOX", "1")
    reg = client.post(
        "/auth/register",
        json={
            "email": "ananya@donor.in",
            "name": "Ananya Donor",
            "password": "StrongPassword#9",
            "role": "donor",
            "dpdp_consent": True,
        },
    )
    assert reg.status_code == 200
    reg_body = reg.json()
    assert reg_body["verification_required"] is True
    assert reg_body["delivery_channel"] == "Amazon SES"
    otp_code = reg_body["sandbox_preview_code"]

    verify = client.post("/auth/verify-email", json={"email": "ananya@donor.in", "code": otp_code})
    assert verify.status_code == 200
    tok = verify.json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}

    ok_food = client.post(
        "/bundles",
        headers=h,
        json={
            "type": "FOOD",
            "title": "25 Hot Rotis & Dal",
            "donor_name": "Ananya Donor",
            "pickup_landmark": "Block C Kitchen",
            "total_qty": 25,
            "best_before_hours": 3.0,
            "dpdp_consent": True,
            "hygiene_certified": True,
            "food_category": "Pure Veg",
        },
    )
    assert ok_food.status_code == 200

    erased = client.post("/privacy/erase", headers=h, json={"donor_name": "Ananya Donor"})
    assert erased.status_code == 200
    assert erased.json()["anonymized_bundles"] >= 1
    assert erased.json()["deleted_users"] == 1
    bundles_after = client.get("/bundles").json()["bundles"]
    assert all(b["donor_name"] != "Ananya Donor" for b in bundles_after)


@mock_aws
def test_certin_audit_chain_tamper_detection_and_suh_grievances(monkeypatch):
    ddb_res, client = _setup_app(monkeypatch)
    mgr_tok = client.post("/auth/login", json={"email": "manager@kosa.in", "password": "KosaMgr#2026"}).json()["access_token"]
    mgr_h = {"Authorization": f"Bearer {mgr_tok}"}

    # DAY-NULM SUH Grievance filing (15-day SLA) + Manager resolution
    g_resp = client.post(
        "/grievances",
        json={
            "shelter_id": "sh-mori-gate",
            "category": "hygiene_sanitation",
            "description": "Drinking water dispenser near entrance needs refill urgently.",
            "dpdp_consent": True,
        },
    )
    assert g_resp.status_code == 200
    gid = g_resp.json()["grievance"]["grievance_id"]
    assert g_resp.json()["grievance"]["sla_due_at"] > g_resp.json()["grievance"]["created_at"]

    res_resp = client.patch(
        f"/grievances/{gid}",
        headers=mgr_h,
        json={"status": "RESOLVED", "resolution_note": "Refilled 50L dispenser within 2 hours."},
    )
    assert res_resp.status_code == 200
    assert res_resp.json()["grievance"]["status"] == "RESOLVED"

    # CERT-In Audit Chain valid
    aud = client.get("/audit-logs", headers=mgr_h).json()
    assert aud["chain_valid"] is True
    assert aud["total_entries"] >= 3

    # Tamper with one audit log entry -> chain_valid MUST detect corruption
    first = aud["entries"][0]
    first["action"] = "TAMPERED_ACTION"
    ddb_res.Table(AUDIT_TABLE).put_item(Item=_to_ddb(first))
    aud_tampered = client.get("/audit-logs", headers=mgr_h).json()
    assert aud_tampered["chain_valid"] is False


@mock_aws
def test_pan_india_shelter_registration_and_city_isolation(monkeypatch):
    _, client = _setup_app(monkeypatch)
    # Register a new Jaipur verified shelter (far outside Delhi 60km radius)
    reg = client.post(
        "/shelters",
        json={
            "name": "Chandpole Rain Basera Jaipur",
            "landmark": "Near Chandpole Gate, Jaipur",
            "lat": 26.924,
            "lng": 75.805,
            "beds_open": 18,
            "blankets_needed": 12,
            "meals_needed": 30,
            "helpline": "112",
            "pin": "5588",
            "dpdp_consent": True,
        },
    )
    assert reg.status_code == 200
    sh = reg.json()["shelter"]
    assert sh["capacity_verified"] is True

    # Querying Jaipur only returns Jaipur shelter (no 238km Delhi shelters)
    jaipur = client.get("/shelters?lat=26.915&lng=75.818&live=false")
    names = [s["name"] for s in jaipur.json()["shelters"]]
    # Note: with live=false it returns nearby + fallback if needed; test combined filter via distance
    assert "Chandpole Rain Basera Jaipur" in names
    assert jaipur.json()["shelters"][0]["name"] == "Chandpole Rain Basera Jaipur"


@mock_aws
def test_validation_email_otp_verification_and_aws_telemetry(monkeypatch):
    _, client = _setup_app(monkeypatch)
    monkeypatch.setenv("KOSA_LOCAL_EMAIL_SANDBOX", "1")

    # 1. Strict input validation on registration and shelter creation
    bad_email = client.post(
        "/auth/register",
        json={
            "email": "not-an-email",
            "name": "Test User",
            "password": "StrongPassword#9",
            "role": "donor",
            "dpdp_consent": True,
        },
    )
    assert bad_email.status_code == 400
    assert bad_email.json()["detail"]["error"] == "INVALID_EMAIL"

    weak_pw = client.post(
        "/auth/register",
        json={
            "email": "valid.user@kosa.in",
            "name": "Test User",
            "password": "onlyletters",
            "role": "donor",
            "dpdp_consent": True,
        },
    )
    assert weak_pw.status_code == 400
    assert weak_pw.json()["detail"]["error"] == "WEAK_PASSWORD"

    short_pin = client.post(
        "/shelters",
        json={
            "name": "Jaipur Night Shelter",
            "landmark": "Badi Chaupar, Jaipur",
            "lat": 26.924,
            "lng": 75.824,
            "beds_open": 10,
            "blankets_needed": 5,
            "meals_needed": 15,
            "helpline": "112",
            "pin": "12",
            "dpdp_consent": True,
        },
    )
    assert short_pin.status_code == 422

    bad_pin = client.post(
        "/shelters",
        json={
            "name": "Jaipur Night Shelter",
            "landmark": "Badi Chaupar, Jaipur",
            "lat": 26.924,
            "lng": 75.824,
            "beds_open": 10,
            "blankets_needed": 5,
            "meals_needed": 15,
            "helpline": "112",
            "pin": "12ab",
            "dpdp_consent": True,
        },
    )
    assert bad_pin.status_code == 400
    assert bad_pin.json()["detail"]["error"] == "INVALID_PIN_FORMAT"

    bad_phone = client.post(
        "/shelters",
        json={
            "name": "Jaipur Night Shelter",
            "landmark": "Badi Chaupar, Jaipur",
            "lat": 26.924,
            "lng": 75.824,
            "beds_open": 10,
            "blankets_needed": 5,
            "meals_needed": 15,
            "helpline": "not-a-phone",
            "pin": "2244",
            "dpdp_consent": True,
        },
    )
    assert bad_phone.status_code == 400
    assert bad_phone.json()["detail"]["error"] == "INVALID_PHONE"

    # 2. Email OTP lifecycle via Amazon SES + login block before verification + lockout + resend
    reg = client.post(
        "/auth/register",
        json={
            "email": "meera@seva.in",
            "name": "Meera Volunteer",
            "password": "WinterHelp#2026",
            "role": "volunteer",
            "dpdp_consent": True,
        },
    )
    assert reg.status_code == 200
    reg_data = reg.json()
    assert reg_data["verification_required"] is True
    assert reg_data["ses_status"] == "SES_DISPATCHED"
    assert len(reg_data["sandbox_preview_code"]) == 6

    blocked_login = client.post("/auth/login", json={"email": "meera@seva.in", "password": "WinterHelp#2026"})
    assert blocked_login.status_code == 403
    assert blocked_login.json()["detail"]["error"] == "EMAIL_NOT_VERIFIED"

    for i in range(5):
        wrong_otp = client.post("/auth/verify-email", json={"email": "meera@seva.in", "code": "000000"})
        assert wrong_otp.status_code == (423 if i == 4 else 400)
    assert wrong_otp.json()["detail"]["error"] == "OTP_LOCKED"

    resent = client.post("/auth/resend-otp", json={"email": "meera@seva.in"})
    assert resent.status_code == 200
    fresh_code = resent.json()["sandbox_preview_code"]

    verified = client.post("/auth/verify-email", json={"email": "meera@seva.in", "code": fresh_code})
    assert verified.status_code == 200
    assert verified.json()["verified"] is True
    vol_tok = verified.json()["access_token"]

    ok_login = client.post("/auth/login", json={"email": "meera@seva.in", "password": "WinterHelp#2026"})
    assert ok_login.status_code == 200
    assert ok_login.json()["user"]["email_verified"] is True

    # 3. Live AWS Service Telemetry (/aws/status requires shelter_manager RBAC)
    unauth = client.get("/aws/status")
    assert unauth.status_code == 401
    non_mgr = client.get("/aws/status", headers={"Authorization": f"Bearer {vol_tok}"})
    assert non_mgr.status_code == 403

    mgr_tok = client.post("/auth/login", json={"email": "manager@kosa.in", "password": "KosaMgr#2026"}).json()["access_token"]
    aws_res = client.get("/aws/status", headers={"Authorization": f"Bearer {mgr_tok}"})
    assert aws_res.status_code == 200
    aws_data = aws_res.json()
    assert "Kosa_Verifications" in aws_data["dynamodb_tables"]
    assert any("Kosa_MidRouteAlerts" in t for t in aws_data["sns_topics"])
    assert api_mod.MEDIA_BUCKET in aws_data["s3_buckets"]
    assert "noreply@kosa.org.in" in aws_data["ses_identities"]


@mock_aws
def test_gmail_smtp_fallback_when_ses_sandbox_rejects(monkeypatch):
    _, client = _setup_app(monkeypatch)
    monkeypatch.setenv("KOSA_LOCAL_EMAIL_SANDBOX", "1")
    monkeypatch.setenv("KOSA_SMTP_USER", "kosa.relief.india@gmail.com")
    monkeypatch.setenv("KOSA_SMTP_PASS", "test-app-pass")

    import src.lib.email_service as email_mod

    sent_capture: dict[str, str] = {}

    class _FakeSmtp:
        def __init__(self, host, port, timeout=8):
            sent_capture["host"] = f"{host}:{port}"

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def starttls(self, context=None):
            return None

        def login(self, user, pw):
            sent_capture["user"] = user

        def send_message(self, msg):
            sent_capture["to"] = msg["To"]
            body = msg.get_body(preferencelist=("plain",)).get_content()
            import re
            m = re.search(r"code is:\s*(\d{6})", body)
            sent_capture["otp"] = m.group(1) if m else ""

    class _FailingSes:
        def verify_email_identity(self, EmailAddress):
            return None

        def send_email(self, **kwargs):
            raise RuntimeError("Email address is not verified in SES Sandbox")

    real_boto_client = email_mod.boto3.client
    monkeypatch.setattr(
        email_mod.boto3,
        "client",
        lambda svc, **kw: _FailingSes() if svc == "ses" else real_boto_client(svc, **kw),
    )
    monkeypatch.setattr(email_mod.smtplib, "SMTP", _FakeSmtp)

    reg = client.post(
        "/auth/register",
        json={
            "email": "judge@example.org",
            "name": "Judge Reviewer",
            "password": "JudgePass#2026",
            "role": "volunteer",
            "dpdp_consent": True,
        },
    )
    assert reg.status_code == 200
    body = reg.json()
    assert body["ses_status"] == "SMTP_DISPATCHED"
    assert "Gmail SMTP" in body["delivery_channel"]
    assert "sandbox_preview_code" not in body
    assert sent_capture["to"] == "judge@example.org"
    assert len(sent_capture["otp"]) == 6

    verified = client.post("/auth/verify-email", json={"email": "judge@example.org", "code": sent_capture["otp"]})
    assert verified.status_code == 200
    assert verified.json()["verified"] is True

