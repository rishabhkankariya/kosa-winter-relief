"""Concurrency, idempotency, PIN handoff, and mid-route rerouting tests on DynamoDB."""

from __future__ import annotations

import os
import sys
from concurrent.futures import ThreadPoolExecutor

import pytest
from moto import mock_aws

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.lib.db import (  # noqa: E402
    claim_bundle_atomic,
    ensure_tables,
    get_clients,
    seed_sample_data,
    update_shelter_needs_and_reroute,
    verify_delivery_atomic,
)


@mock_aws
def test_atomic_claim_and_conflict_handling():
    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    seed_sample_data(ddb_res)

    s1, p1 = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-blankets-gate4",
        volunteer_id="vol-1",
        volunteer_name="Rohan",
        qty=25,
        target_shelter_id="sh-mori-gate",
    )
    assert s1 == 200
    assert p1["remaining_qty"] == 0
    assert p1["bundle_version"] == 2

    # Second volunteer attempting to claim the same bundle gets 409 + alternate bundle
    s2, p2 = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-blankets-gate4",
        volunteer_id="vol-2",
        volunteer_name="Priya",
        qty=25,
        target_shelter_id="sh-mori-gate",
    )
    assert s2 == 409
    assert p2["error"] == "ALREADY_CLAIMED"
    assert p2["alternate_bundle"] is not None


@mock_aws
def test_idempotency_replay_returns_same_claim():
    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    seed_sample_data(ddb_res)

    s1, p1 = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-hot-meals-isbt",
        volunteer_id="vol-1",
        volunteer_name="Rohan",
        qty=30,
        target_shelter_id="sh-mori-gate",
        idempotency_key="retry-key-123",
    )
    s2, p2 = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-hot-meals-isbt",
        volunteer_id="vol-1",
        volunteer_name="Rohan",
        qty=30,
        target_shelter_id="sh-mori-gate",
        idempotency_key="retry-key-123",
    )
    assert s1 == 200 and s2 == 200
    assert p1["claim"]["claim_id"] == p2["claim"]["claim_id"]


@mock_aws
def test_handoff_pin_and_midroute_reroute():
    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    seed_sample_data(ddb_res)

    st, claim_payload = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-blankets-gate4",
        volunteer_id="vol-1",
        volunteer_name="Rohan",
        qty=25,
        target_shelter_id="sh-mori-gate",
    )
    assert st == 200
    claim_id = claim_payload["claim"]["claim_id"]

    # Shelter Mori Gate marks blankets_needed = 0 mid-route -> triggers reroute
    st_rr, rr_payload = update_shelter_needs_and_reroute(
        ddb_res, shelter_id="sh-mori-gate", blankets_needed=0
    )
    assert st_rr == 200
    assert len(rr_payload["rerouted_claims"]) == 1
    assert "Seva Gurudwara" in rr_payload["rerouted_claims"][0]["redirect_shelter"]

    # Wrong PIN fails, right PIN succeeds on another claim
    st_m, meal_claim = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-hot-meals-isbt",
        volunteer_id="vol-2",
        volunteer_name="Priya",
        qty=30,
        target_shelter_id="sh-mori-gate",
    )
    assert st_m == 200
    meal_cid = meal_claim["claim"]["claim_id"]

    bad_status, _ = verify_delivery_atomic(ddb_res, ddb_cli, meal_cid, "0000")
    assert bad_status == 403
    ok_status, ok_payload = verify_delivery_atomic(ddb_res, ddb_cli, meal_cid, "4829")
    assert ok_status == 200
    assert ok_payload["claim"]["status"] == "DELIVERED"
