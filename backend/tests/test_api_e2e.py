"""End-to-end FastAPI TestClient integration tests across all Kosa HTTP routes with RBAC & DPDP consent."""

from __future__ import annotations

import os
import sys

from fastapi.testclient import TestClient
from moto import mock_aws

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import src.handlers.api as api_mod  # noqa: E402
from src.lib.db import ensure_tables, get_clients, seed_sample_data  # noqa: E402
from src.lib.security import reset_security_state  # noqa: E402


@mock_aws
def test_full_http_lifecycle_donate_claim_deliver_reroute(monkeypatch):
    monkeypatch.setenv("KOSA_DISABLE_OVERPASS", "1")
    monkeypatch.setenv("KOSA_DISABLE_WEATHER", "1")
    reset_security_state()

    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    seed_sample_data(ddb_res)
    api_mod._ddb_res = ddb_res
    api_mod._ddb_cli = ddb_cli

    client = TestClient(api_mod.app)

    # 1. Health, Security Headers & Shelters (never leaks PIN fields)
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.headers["X-Content-Type-Options"] == "nosniff"
    assert health_resp.headers["X-Frame-Options"] == "DENY"

    shelters_resp = client.get("/shelters?filter=all")
    assert shelters_resp.status_code == 200
    assert len(shelters_resp.json()["shelters"]) == 3
    for sh in shelters_resp.json()["shelters"]:
        assert "handoff_pin_hash" not in sh
        assert "handoff_pin_sealed" not in sh

    # Sign in as verified Volunteer & Shelter Manager
    vol_login = client.post("/auth/login", json={"email": "rohan@kosa.in", "password": "KosaVol#2026"})
    assert vol_login.status_code == 200
    vol_headers = {"Authorization": f"Bearer {vol_login.json()['access_token']}"}

    mgr_login = client.post("/auth/login", json={"email": "manager@kosa.in", "password": "KosaMgr#2026"})
    assert mgr_login.status_code == 200
    mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}

    # Shelter manager can retrieve the decrypted gate handoff PIN
    pin_resp = client.get("/shelters/sh-mori-gate/manager-pin", headers=mgr_headers)
    assert pin_resp.status_code == 200
    assert pin_resp.json()["handoff_pin"] == "4829"

    cs_resp = client.post(
        "/cold-spots",
        json={
            "landmark": "Ajmeri Gate Exit 2",
            "lat": 28.642,
            "lng": 77.221,
            "headcount": 7,
            "needs": ["blankets", "food"],
            "dpdp_consent": True,
        },
    )
    assert cs_resp.status_code == 200
    assert cs_resp.json()["cold_spot"]["headcount"] == 7

    # 2. Donate new bundle & check FOOD priority ordering
    post_b = client.post(
        "/bundles",
        json={
            "type": "GEAR",
            "title": "12 Thermal Jackets",
            "donor_name": "Hostel 2",
            "pickup_landmark": "North Gate",
            "total_qty": 12,
            "dpdp_consent": True,
        },
    )
    assert post_b.status_code == 200
    new_bid = post_b.json()["bundle"]["bundle_id"]

    bundles = client.get("/bundles").json()["bundles"]
    assert bundles[0]["type"] == "FOOD"  # Perishable food sorted first

    # 3. Partial claim (5 of 12) + 4-digit PIN handoff + Impact increment
    c_resp = client.post(
        f"/bundles/{new_bid}/claim",
        headers={**vol_headers, "Idempotency-Key": "e2e-partial-1"},
        json={
            "volunteer_id": "vol-e2e",
            "volunteer_name": "Aarav",
            "qty": 5,
            "target_shelter_id": "sh-mori-gate",
        },
    )
    assert c_resp.status_code == 200
    assert c_resp.json()["remaining_qty"] == 7
    claim_id = c_resp.json()["claim"]["claim_id"]

    deliv = client.post(f"/claims/{claim_id}/deliver", headers=vol_headers, json={"pin": "4829"})
    assert deliv.status_code == 200
    assert len(deliv.json()["claim"]["receipt_hash"]) == 64
    impact = client.get("/impact").json()
    assert impact["blankets_delivered"] == 30

    # 4. Audio endpoint returns text cleanly even when Polly isn't mocked
    audio_resp = client.get("/shelters/sh-mori-gate/audio")
    assert audio_resp.status_code == 200
    assert "Mori Gate" in audio_resp.json()["text"]
