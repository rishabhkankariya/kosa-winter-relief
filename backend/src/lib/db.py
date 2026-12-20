"""DynamoDB repository, atomic TransactWriteItems claiming, and seed helpers."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import ClientError

from .geo import haversine_km
from .security import (
    clear_pin_failures,
    get_signing_secret,
    hash_password,
    is_pin_locked,
    record_pin_failure,
)

SHELTERS_TABLE = os.getenv("SHELTERS_TABLE", "Kosa_Shelters")
BUNDLES_TABLE = os.getenv("BUNDLES_TABLE", "Kosa_Bundles")
CLAIMS_TABLE = os.getenv("CLAIMS_TABLE", "Kosa_Claims")
COLDSPOTS_TABLE = os.getenv("COLDSPOTS_TABLE", "Kosa_ColdSpots")
IDEMPOTENCY_TABLE = os.getenv("IDEMPOTENCY_TABLE", "Kosa_Idempotency")
USERS_TABLE = os.getenv("USERS_TABLE", "Kosa_Users")
AUDIT_TABLE = os.getenv("AUDIT_TABLE", "Kosa_AuditLedger")
GRIEVANCES_TABLE = os.getenv("GRIEVANCES_TABLE", "Kosa_Grievances")
CONSENTS_TABLE = os.getenv("CONSENTS_TABLE", "Kosa_Consents")
VERIFICATIONS_TABLE = os.getenv("VERIFICATIONS_TABLE", "Kosa_Verifications")

TABLE_PKS: dict[str, str] = {
    SHELTERS_TABLE: "shelter_id",
    BUNDLES_TABLE: "bundle_id",
    CLAIMS_TABLE: "claim_id",
    COLDSPOTS_TABLE: "spot_id",
    IDEMPOTENCY_TABLE: "id",
    USERS_TABLE: "user_id",
    AUDIT_TABLE: "audit_id",
    GRIEVANCES_TABLE: "grievance_id",
    CONSENTS_TABLE: "consent_id",
    VERIFICATIONS_TABLE: "email",
}


def _to_ddb(val: Any) -> Any:
    if isinstance(val, float):
        return Decimal(str(val))
    if isinstance(val, dict):
        return {k: _to_ddb(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_to_ddb(v) for v in val]
    return val


def _from_ddb(val: Any) -> Any:
    if isinstance(val, Decimal):
        return int(val) if val % 1 == 0 else float(val)
    if isinstance(val, dict):
        return {k: _from_ddb(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_from_ddb(v) for v in val]
    return val


def hash_pin(pin: str) -> str:
    """Compute keyed HMAC-SHA256 digest of a shelter handoff PIN."""
    return hmac.new(get_signing_secret(), pin.encode("utf-8"), hashlib.sha256).hexdigest()


def seal_pin(pin: str, shelter_id: str) -> str:
    """Encrypt 4-digit shelter handoff PIN at rest keyed by server secret + shelter_id."""
    pad = hashlib.sha256(get_signing_secret() + shelter_id.encode("utf-8")).digest()
    raw = pin.encode("utf-8")
    return bytes(b ^ pad[i] for i, b in enumerate(raw)).hex()


def unseal_pin(sealed_hex: str, shelter_id: str) -> str:
    """Decrypt shelter handoff PIN for authenticated shelter manager display."""
    pad = hashlib.sha256(get_signing_secret() + shelter_id.encode("utf-8")).digest()
    raw = bytes.fromhex(sealed_hex)
    return bytes(b ^ pad[i] for i, b in enumerate(raw)).decode("utf-8")


def get_clients(endpoint_url: str | None = None):
    url = endpoint_url or os.getenv("AWS_ENDPOINT_URL") or None
    region = os.getenv("AWS_REGION", "ap-south-1")
    ddb_res = boto3.resource("dynamodb", region_name=region, endpoint_url=url)
    ddb_cli = boto3.client("dynamodb", region_name=region, endpoint_url=url)
    return ddb_res, ddb_cli


def ensure_tables(ddb_cli) -> None:
    """Create Kosa DynamoDB tables if missing (used in local dev & tests)."""
    existing = set(ddb_cli.list_tables().get("TableNames", []))
    specs = [
        (SHELTERS_TABLE, "shelter_id", [{"IndexName": "by_city", "Key": "shelter_id"}]),
        (BUNDLES_TABLE, "bundle_id", None),
        (
            CLAIMS_TABLE,
            "claim_id",
            [{"IndexName": "by_shelter", "Key": "target_shelter_id"}],
        ),
        (COLDSPOTS_TABLE, "spot_id", None),
        (IDEMPOTENCY_TABLE, "id", None),
        (USERS_TABLE, "user_id", None),
        (AUDIT_TABLE, "audit_id", None),
        (GRIEVANCES_TABLE, "grievance_id", None),
        (CONSENTS_TABLE, "consent_id", None),
        (VERIFICATIONS_TABLE, "email", None),
    ]
    for name, pk, gsis in specs:
        if name in existing:
            continue
        attr_defs = [{"AttributeName": pk, "AttributeType": "S"}]
        kwargs: dict[str, Any] = {
            "TableName": name,
            "BillingMode": "PAY_PER_REQUEST",
            "AttributeDefinitions": attr_defs,
            "KeySchema": [{"AttributeName": pk, "KeyType": "HASH"}],
        }
        if name == CLAIMS_TABLE and gsis:
            attr_defs.append({"AttributeName": "target_shelter_id", "AttributeType": "S"})
            kwargs["GlobalSecondaryIndexes"] = [
                {
                    "IndexName": "by_shelter",
                    "KeySchema": [{"AttributeName": "target_shelter_id", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ]
        ddb_cli.create_table(**kwargs)


def seed_sample_data(ddb_res) -> None:
    """Seed realistic Indian winter shelters (with Mappls eLocs) and relief bundles."""
    now = int(time.time())
    shelters_tbl = ddb_res.Table(SHELTERS_TABLE)
    claims_tbl = ddb_res.Table(CLAIMS_TABLE)
    if not claims_tbl.scan(Limit=1).get("Items"):
        seed_claims = [
            {
                "claim_id": "clm-rcpt-001",
                "bundle_id": "bd-hist-001",
                "bundle_title": "25 Thermal Wool Blankets",
                "bundle_type": "GEAR",
                "volunteer_id": "vol-rohan",
                "volunteer_name": "Rohan V.",
                "target_shelter_id": "sh-mori-gate",
                "target_shelter_name": "Rain Basera No. 4 · Mori Gate",
                "claimed_qty": 25,
                "status": "DELIVERED",
                "created_at": now - 7200,
                "delivered_at": now - 5400,
            },
            {
                "claim_id": "clm-rcpt-002",
                "bundle_id": "bd-hist-002",
                "bundle_title": "40 Hot Dal-Roti Meal Boxes",
                "bundle_type": "FOOD",
                "volunteer_id": "vol-rohan",
                "volunteer_name": "Priya K.",
                "target_shelter_id": "sh-gurudwara",
                "target_shelter_name": "Seva Gurudwara Night Shelter",
                "claimed_qty": 40,
                "status": "DELIVERED",
                "created_at": now - 5200,
                "delivered_at": now - 3600,
            },
        ]
        for sc in seed_claims:
            sc["receipt_hash"] = hashlib.sha256(
                f"{sc['claim_id']}|{sc['bundle_id']}|{sc['target_shelter_id']}|{sc['claimed_qty']}|{sc['delivered_at']}".encode(
                    "utf-8"
                )
            ).hexdigest()
            claims_tbl.put_item(Item=_to_ddb(sc))

    seed_pilot_users(ddb_res)
    if shelters_tbl.scan(Limit=1).get("Items"):
        return

    shelters = [
        {
            "shelter_id": "sh-mori-gate",
            "name": "Rain Basera No. 4 · Mori Gate",
            "eloc": "M4K8P2",
            "lat": 28.6675,
            "lng": 77.2273,
            "landmark": "Near Kashmere Gate Metro Gate 2 (200m)",
            "beds_open": 6,
            "blankets_needed": 20,
            "meals_needed": 40,
            "tags": ["men", "women", "family"],
            "shelter_type": "Permanent Rain Basera (DUSIB)",
            "helpline": "14461",
            "facilities": ["Blankets & Mattresses", "Drinking Water", "Clean Toilets", "First Aid"],
            "last_served_at": now - 2700,
            "handoff_pin_hash": hash_pin("4829"),
            "handoff_pin_sealed": seal_pin("4829", "sh-mori-gate"),
            "suh_norms": {
                "space_sqft_per_bed": 50,
                "separate_women_wing": True,
                "female_caregiver_on_duty": True,
                "free_24x7_entry": True,
                "grievance_resolution_days": 15,
                "no_unconsented_photo_policy": True,
            },
            "hindi_summary": "Sabse paas Rain Basera Mori Gate ke paas 200 meter door hai. Chheh bed khaali hain.",
            "version": 1,
        },
        {
            "shelter_id": "sh-gurudwara",
            "name": "Seva Gurudwara Night Shelter",
            "eloc": "G9R2T1",
            "lat": 28.6619,
            "lng": 77.2289,
            "landmark": "Opposite Old Delhi Railway Exit 1 (450m)",
            "beds_open": 14,
            "blankets_needed": 15,
            "meals_needed": 25,
            "tags": ["men", "women", "food"],
            "shelter_type": "Gurudwara Langar & Hall",
            "helpline": "14461",
            "facilities": ["Hot Langar Meals", "Blankets", "Drinking Water", "Clean Toilets"],
            "last_served_at": now - 14400,
            "handoff_pin_hash": hash_pin("1947"),
            "handoff_pin_sealed": seal_pin("1947", "sh-gurudwara"),
            "suh_norms": {
                "space_sqft_per_bed": 55,
                "separate_women_wing": True,
                "female_caregiver_on_duty": True,
                "free_24x7_entry": True,
                "grievance_resolution_days": 15,
                "no_unconsented_photo_policy": True,
            },
            "hindi_summary": "Seva Gurudwara shelter Old Delhi railway exit ke saamne hai. Chaudah bed aur garam khaana uplabdh hai.",
            "version": 1,
        },
        {
            "shelter_id": "sh-yamuna-bazar",
            "name": "Yamuna Bazar Winter Tent",
            "eloc": "Y7B3N5",
            "lat": 28.6604,
            "lng": 77.2392,
            "landmark": "Near Nigambodh Ghat Bus Stand (300m)",
            "beds_open": 9,
            "blankets_needed": 18,
            "meals_needed": 30,
            "tags": ["men", "family", "food"],
            "shelter_type": "Winter Relief Tent",
            "helpline": "011-23378789",
            "facilities": ["Blankets & Bedding", "Drinking Water", "Mobile Toilets", "Rescue Van"],
            "last_served_at": now - 21600,
            "handoff_pin_hash": hash_pin("7351"),
            "handoff_pin_sealed": seal_pin("7351", "sh-yamuna-bazar"),
            "suh_norms": {
                "space_sqft_per_bed": 50,
                "separate_women_wing": False,
                "female_caregiver_on_duty": False,
                "free_24x7_entry": True,
                "grievance_resolution_days": 15,
                "no_unconsented_photo_policy": True,
            },
            "hindi_summary": "Yamuna Bazar winter tent Nigambodh Ghat bus stand ke paas hai. Nau bed aur kambal zaroorat mein hain.",
            "version": 1,
        },
    ]
    for s in shelters:
        shelters_tbl.put_item(Item=_to_ddb(s))

    bundles_tbl = ddb_res.Table(BUNDLES_TABLE)
    bundles = [
        {
            "bundle_id": "bd-hot-meals-isbt",
            "type": "FOOD",
            "title": "30 Hot Veg Meal Boxes",
            "donor_name": "Community Kitchen · ISBT",
            "pickup_landmark": "ISBT Kashmere Gate Stall 2",
            "eloc": "K2S9M4",
            "lat": 28.6682,
            "lng": 77.2291,
            "total_qty": 30,
            "available_qty": 30,
            "best_before_epoch": now + 6000,
            "ttl_epoch": now + 10800,
            "target_shelter_id": "sh-mori-gate",
            "status": "OPEN",
            "version": 1,
        },
        {
            "bundle_id": "bd-blankets-gate4",
            "type": "GEAR",
            "title": "25 Heavy Wool Blankets",
            "donor_name": "North Campus Hostel Drive",
            "pickup_landmark": "Hostel Gate 4, Vishwavidyalaya",
            "eloc": "V4H8L2",
            "lat": 28.6881,
            "lng": 77.2116,
            "total_qty": 25,
            "available_qty": 25,
            "best_before_epoch": now + 86400,
            "ttl_epoch": now + 172800,
            "target_shelter_id": "sh-mori-gate",
            "status": "OPEN",
            "version": 1,
        },
        {
            "bundle_id": "bd-jackets-gate2",
            "type": "GEAR",
            "title": "18 Winter Jackets & Sweaters",
            "donor_name": "Civil Lines RWA",
            "pickup_landmark": "Civil Lines Metro Gate 2",
            "eloc": "C5L1Q8",
            "lat": 28.6769,
            "lng": 77.2248,
            "total_qty": 18,
            "available_qty": 18,
            "best_before_epoch": now + 86400,
            "ttl_epoch": now + 172800,
            "target_shelter_id": "sh-yamuna-bazar",
            "status": "OPEN",
            "version": 1,
        },
    ]
    for b in bundles:
        bundles_tbl.put_item(Item=_to_ddb(b))

    coldspots_tbl = ddb_res.Table(COLDSPOTS_TABLE)
    if not coldspots_tbl.scan(Limit=1).get("Items"):
        coldspots_tbl.put_item(
            Item=_to_ddb(
                {
                    "spot_id": "cs-metro-gate3",
                    "landmark": "Under Flyover Pillar 12 · Metro Gate 3 (~5 elderly)",
                    "lat": 28.6652,
                    "lng": 77.2314,
                    "headcount": 5,
                    "needs": ["blankets", "food"],
                    "status": "REPORTED",
                    "last_served_at": now - 18000,
                    "ttl_epoch": now + 14400,
                }
            )
        )

    claims_tbl = ddb_res.Table(CLAIMS_TABLE)
    if not claims_tbl.scan(Limit=1).get("Items"):
        seed_claims = [
            {
                "claim_id": "clm-rcpt-001",
                "bundle_id": "bd-hist-001",
                "bundle_title": "25 Thermal Wool Blankets",
                "bundle_type": "GEAR",
                "volunteer_id": "vol-rohan",
                "volunteer_name": "Rohan V.",
                "target_shelter_id": "sh-mori-gate",
                "target_shelter_name": "Rain Basera No. 4 · Mori Gate",
                "claimed_qty": 25,
                "status": "DELIVERED",
                "created_at": now - 7200,
                "delivered_at": now - 5400,
            },
            {
                "claim_id": "clm-rcpt-002",
                "bundle_id": "bd-hist-002",
                "bundle_title": "40 Hot Dal-Roti Meal Boxes",
                "bundle_type": "FOOD",
                "volunteer_id": "vol-rohan",
                "volunteer_name": "Priya K.",
                "target_shelter_id": "sh-gurudwara",
                "target_shelter_name": "Seva Gurudwara Night Shelter",
                "claimed_qty": 40,
                "status": "DELIVERED",
                "created_at": now - 5200,
                "delivered_at": now - 3600,
            },
        ]
        for sc in seed_claims:
            sc["receipt_hash"] = hashlib.sha256(
                f"{sc['claim_id']}|{sc['bundle_id']}|{sc['target_shelter_id']}|{sc['claimed_qty']}|{sc['delivered_at']}".encode(
                    "utf-8"
                )
            ).hexdigest()
            claims_tbl.put_item(Item=_to_ddb(sc))

    seed_pilot_users(ddb_res)


def seed_pilot_users(ddb_res) -> None:
    """Seed verified RBAC accounts (Volunteer + Shelter Manager) using PBKDF2-HMAC-SHA256."""
    users_tbl = ddb_res.Table(USERS_TABLE)
    if users_tbl.scan(Limit=1).get("Items"):
        return
    now = int(time.time())
    pilot_users = [
        {
            "user_id": "vol-rohan",
            "email": "rohan@kosa.in",
            "name": "Rohan (Verified Volunteer)",
            "role": "volunteer",
            "shelter_id": "",
            "password_hash": hash_password(os.getenv("KOSA_PILOT_VOL_PASS", "KosaVol#2026")),
            "email_verified": True,
            "dpdp_consent": True,
            "consent_at": now,
        },
        {
            "user_id": "mgr-morigate",
            "email": "manager@kosa.in",
            "name": "Mori Gate Shelter Manager",
            "role": "shelter_manager",
            "shelter_id": "sh-mori-gate",
            "password_hash": hash_password(os.getenv("KOSA_PILOT_MGR_PASS", "KosaMgr#2026")),
            "email_verified": True,
            "dpdp_consent": True,
            "consent_at": now,
        },
    ]
    for u in pilot_users:
        users_tbl.put_item(Item=_to_ddb(u))


def append_audit_event(
    ddb_res,
    *,
    actor_id: str,
    actor_role: str,
    action: str,
    resource_id: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Append a tamper-evident SHA-256 hash-chained log entry (CERT-In 180-day TTL, UTC+IST)."""
    tbl = ddb_res.Table(AUDIT_TABLE)
    existing = [_from_ddb(i) for i in tbl.scan().get("Items", [])]
    existing.sort(key=lambda x: int(x.get("seq", 0)))
    last = existing[-1] if existing else None
    seq = int(last["seq"]) + 1 if last else 1
    prev_hash = str(last["entry_hash"]) if last else "GENESIS"

    now_utc = datetime.now(timezone.utc)
    now_ist = now_utc.astimezone(timezone(timedelta(hours=5, minutes=30)))
    ts_utc = now_utc.isoformat()
    ts_ist = now_ist.isoformat()
    now_epoch = int(now_utc.timestamp())

    payload_json = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    payload_sha256 = hashlib.sha256(payload_json.encode("utf-8")).hexdigest()
    chain_input = f"{prev_hash}|{seq}|{ts_utc}|{actor_id}|{action}|{resource_id}|{payload_sha256}"
    entry_hash = hashlib.sha256(chain_input.encode("utf-8")).hexdigest()

    entry = {
        "audit_id": f"aud-{seq:06d}-{uuid.uuid4().hex[:6]}",
        "seq": seq,
        "timestamp_utc": ts_utc,
        "timestamp_ist": ts_ist,
        "ttl_epoch": now_epoch + (180 * 86400),  # CERT-In mandatory 180-day retention
        "actor_id": actor_id,
        "actor_role": actor_role,
        "action": action,
        "resource_id": resource_id,
        "payload_sha256": payload_sha256,
        "prev_hash": prev_hash,
        "entry_hash": entry_hash,
    }
    tbl.put_item(Item=_to_ddb(entry))
    return entry


def verify_audit_chain(ddb_res) -> dict[str, Any]:
    """Recompute the SHA-256 hash chain from GENESIS to detect tampering."""
    tbl = ddb_res.Table(AUDIT_TABLE)
    entries = [_from_ddb(i) for i in tbl.scan().get("Items", [])]
    entries.sort(key=lambda x: int(x.get("seq", 0)))

    expected_prev = "GENESIS"
    for entry in entries:
        if entry.get("prev_hash") != expected_prev:
            return {
                "chain_valid": False,
                "total_entries": len(entries),
                "broken_at_seq": entry.get("seq"),
                "entries": list(reversed(entries[-25:])),
            }
        chain_input = (
            f"{entry['prev_hash']}|{entry['seq']}|{entry['timestamp_utc']}|"
            f"{entry['actor_id']}|{entry['action']}|{entry['resource_id']}|{entry['payload_sha256']}"
        )
        recomputed = hashlib.sha256(chain_input.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(recomputed, str(entry.get("entry_hash", ""))):
            return {
                "chain_valid": False,
                "total_entries": len(entries),
                "broken_at_seq": entry.get("seq"),
                "entries": list(reversed(entries[-25:])),
            }
        expected_prev = recomputed

    return {
        "chain_valid": True,
        "total_entries": len(entries),
        "broken_at_seq": None,
        "entries": list(reversed(entries[-25:])),
    }


def erase_user_data_dpdp(ddb_res, *, actor_id: str, donor_name: str | None = None) -> dict[str, int]:
    """Execute DPDP Act 2023 Right to Erasure / Withdrawal by anonymizing PII records."""
    removed_consents = 0
    anonymized_bundles = 0
    deleted_users = 0

    consents_tbl = ddb_res.Table(CONSENTS_TABLE)
    for c in [_from_ddb(i) for i in consents_tbl.scan().get("Items", [])]:
        if c.get("actor_id") == actor_id or (donor_name and c.get("subject_label") == donor_name):
            consents_tbl.delete_item(Key={"consent_id": c["consent_id"]})
            removed_consents += 1

    bundles_tbl = ddb_res.Table(BUNDLES_TABLE)
    for b in [_from_ddb(i) for i in bundles_tbl.scan().get("Items", [])]:
        if b.get("created_by") == actor_id or (donor_name and b.get("donor_name") == donor_name):
            bundles_tbl.update_item(
                Key={"bundle_id": b["bundle_id"]},
                UpdateExpression="SET donor_name = :anon, created_by = :anon_id",
                ExpressionAttributeValues={
                    ":anon": "Anonymous Community Donor (Erased)",
                    ":anon_id": "erased-principal",
                },
            )
            anonymized_bundles += 1

    users_tbl = ddb_res.Table(USERS_TABLE)
    if actor_id not in {"vol-rohan", "mgr-morigate", "anonymous"}:
        if users_tbl.get_item(Key={"user_id": actor_id}).get("Item"):
            users_tbl.delete_item(Key={"user_id": actor_id})
            deleted_users = 1

    append_audit_event(
        ddb_res,
        actor_id=actor_id,
        actor_role="data_principal",
        action="DPDP_ERASURE",
        resource_id=actor_id,
        payload={
            "removed_consents": removed_consents,
            "anonymized_bundles": anonymized_bundles,
            "deleted_users": deleted_users,
        },
    )
    return {
        "removed_consents": removed_consents,
        "anonymized_bundles": anonymized_bundles,
        "deleted_users": deleted_users,
    }


def claim_bundle_atomic(
    ddb_res,
    ddb_cli,
    bundle_id: str,
    volunteer_id: str,
    volunteer_name: str,
    qty: int,
    target_shelter_id: str,
    idempotency_key: str | None = None,
) -> tuple[int, dict[str, Any]]:
    """
    Atomically claim a relief bundle using DynamoDB TransactWriteItems + optimistic locking.

    Returns (http_status, payload). On conflict (409), includes an alternate unclaimed bundle.
    """
    now = int(time.time())
    if idempotency_key:
        idem_tbl = ddb_res.Table(IDEMPOTENCY_TABLE)
        existing_idem = idem_tbl.get_item(Key={"id": f"claim:{idempotency_key}"}).get("Item")
        if existing_idem:
            cached = _from_ddb(existing_idem)
            return int(cached["status_code"]), cached["payload"]

    bundles_tbl = ddb_res.Table(BUNDLES_TABLE)
    bundle_item = bundles_tbl.get_item(Key={"bundle_id": bundle_id}).get("Item")
    if not bundle_item:
        return 404, {"error": "BUNDLE_NOT_FOUND", "message": "Bundle does not exist."}

    bundle = _from_ddb(bundle_item)
    expected_version = int(bundle["version"])
    available = int(bundle["available_qty"])
    if bundle["status"] != "OPEN" or available < qty:
        alt = _find_alternate_bundle(ddb_res, bundle_id, bundle["lat"], bundle["lng"])
        return 409, {
            "error": "ALREADY_CLAIMED",
            "message": f"Bundle '{bundle['title']}' was already claimed.",
            "alternate_bundle": alt,
        }

    new_available = available - qty
    new_status = "CLAIMED" if new_available == 0 else "OPEN"
    claim_id = f"clm-{uuid.uuid4().hex[:10]}"
    claim_record = {
        "claim_id": claim_id,
        "bundle_id": bundle_id,
        "bundle_title": bundle["title"],
        "bundle_type": bundle["type"],
        "volunteer_id": volunteer_id,
        "volunteer_name": volunteer_name,
        "target_shelter_id": target_shelter_id,
        "claimed_qty": qty,
        "status": "IN_TRANSIT",
        "created_at": now,
    }

    try:
        ddb_cli.transact_write_items(
            TransactItems=[
                {
                    "Update": {
                        "TableName": BUNDLES_TABLE,
                        "Key": {"bundle_id": {"S": bundle_id}},
                        "UpdateExpression": (
                            "SET available_qty = :new_qty, #st = :new_st, #ver = :new_ver"
                        ),
                        "ConditionExpression": (
                            "#st = :open_st AND available_qty >= :req AND #ver = :exp_ver"
                        ),
                        "ExpressionAttributeNames": {"#st": "status", "#ver": "version"},
                        "ExpressionAttributeValues": {
                            ":new_qty": {"N": str(new_available)},
                            ":new_st": {"S": new_status},
                            ":new_ver": {"N": str(expected_version + 1)},
                            ":open_st": {"S": "OPEN"},
                            ":req": {"N": str(qty)},
                            ":exp_ver": {"N": str(expected_version)},
                        },
                    }
                },
                {
                    "Put": {
                        "TableName": CLAIMS_TABLE,
                        "Item": {
                            "claim_id": {"S": claim_id},
                            "bundle_id": {"S": bundle_id},
                            "bundle_title": {"S": bundle["title"]},
                            "bundle_type": {"S": bundle["type"]},
                            "volunteer_id": {"S": volunteer_id},
                            "volunteer_name": {"S": volunteer_name},
                            "target_shelter_id": {"S": target_shelter_id},
                            "claimed_qty": {"N": str(qty)},
                            "status": {"S": "IN_TRANSIT"},
                            "created_at": {"N": str(now)},
                        },
                        "ConditionExpression": "attribute_not_exists(claim_id)",
                    }
                },
            ]
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "TransactionCanceledException":
            reasons = exc.response.get("CancellationReasons", [])
            alt = _find_alternate_bundle(ddb_res, bundle_id, bundle["lat"], bundle["lng"])
            return 409, {
                "error": "CONCURRENT_CLAIM_CONFLICT",
                "message": "Another volunteer claimed this bundle milliseconds earlier.",
                "cancellation_reasons": [r.get("Code", "None") for r in reasons],
                "alternate_bundle": alt,
            }
        raise

    payload = {
        "claim": claim_record,
        "bundle_version": expected_version + 1,
        "remaining_qty": new_available,
    }
    if idempotency_key:
        ddb_res.Table(IDEMPOTENCY_TABLE).put_item(
            Item=_to_ddb(
                {
                    "id": f"claim:{idempotency_key}",
                    "status_code": 200,
                    "payload": payload,
                    "expiration": now + 3600,
                }
            )
        )
    return 200, payload


def _find_alternate_bundle(
    ddb_res, exclude_id: str, lat: float, lng: float
) -> dict[str, Any] | None:
    items = [_from_ddb(i) for i in ddb_res.Table(BUNDLES_TABLE).scan().get("Items", [])]
    candidates = [i for i in items if i["bundle_id"] != exclude_id and i["status"] == "OPEN"]
    if not candidates:
        return None
    for c in candidates:
        c["distance_km"] = haversine_km(lat, lng, c["lat"], c["lng"])
    candidates.sort(key=lambda x: x["distance_km"])
    return candidates[0]


def verify_delivery_atomic(
    ddb_res, ddb_cli, claim_id: str, pin: str
) -> tuple[int, dict[str, Any]]:
    """Verify shelter 4-digit handoff PIN and update claim + shelter stock atomically."""
    claim_item = ddb_res.Table(CLAIMS_TABLE).get_item(Key={"claim_id": claim_id}).get("Item")
    if not claim_item:
        return 404, {"error": "CLAIM_NOT_FOUND"}
    claim = _from_ddb(claim_item)
    if claim["status"] == "DELIVERED":
        return 200, {"claim": claim, "already_delivered": True}

    shelter_item = (
        ddb_res.Table(SHELTERS_TABLE)
        .get_item(Key={"shelter_id": claim["target_shelter_id"]})
        .get("Item")
    )
    if not shelter_item:
        return 404, {"error": "SHELTER_NOT_FOUND"}
    shelter = _from_ddb(shelter_item)

    if is_pin_locked(claim_id):
        return 423, {
            "error": "PIN_LOCKED",
            "message": "Too many wrong shelter PIN attempts; contact the Shelter Manager.",
        }

    if not hmac.compare_digest(hash_pin(pin), shelter["handoff_pin_hash"]):
        locked = record_pin_failure(claim_id)
        return (423 if locked else 403), {
            "error": "PIN_LOCKED" if locked else "INVALID_HANDOFF_PIN",
            "message": "4-digit shelter PIN mismatch." if not locked else "PIN locked after 5 failed attempts.",
        }
    clear_pin_failures(claim_id)

    now = int(time.time())
    qty = int(claim["claimed_qty"])
    need_field = "meals_needed" if claim["bundle_type"] == "FOOD" else "blankets_needed"
    new_need = max(0, int(shelter.get(need_field, 0)) - qty)
    receipt_hash = hashlib.sha256(
        f"{claim_id}|{claim['bundle_id']}|{shelter['shelter_id']}|{qty}|{now}".encode("utf-8")
    ).hexdigest()
    shelter_name = str(shelter.get("name", claim["target_shelter_id"]))

    ddb_cli.transact_write_items(
        TransactItems=[
            {
                "Update": {
                    "TableName": CLAIMS_TABLE,
                    "Key": {"claim_id": {"S": claim_id}},
                    "UpdateExpression": "SET #st = :deliv, delivered_at = :now, receipt_hash = :rh, target_shelter_name = :sn",
                    "ConditionExpression": "#st <> :deliv",
                    "ExpressionAttributeNames": {"#st": "status"},
                    "ExpressionAttributeValues": {
                        ":deliv": {"S": "DELIVERED"},
                        ":now": {"N": str(now)},
                        ":rh": {"S": receipt_hash},
                        ":sn": {"S": shelter_name},
                    },
                }
            },
            {
                "Update": {
                    "TableName": SHELTERS_TABLE,
                    "Key": {"shelter_id": {"S": shelter["shelter_id"]}},
                    "UpdateExpression": (
                        f"SET {need_field} = :nn, last_served_at = :now, #ver = #ver + :one"
                    ),
                    "ExpressionAttributeNames": {"#ver": "version"},
                    "ExpressionAttributeValues": {
                        ":nn": {"N": str(new_need)},
                        ":now": {"N": str(now)},
                        ":one": {"N": "1"},
                    },
                }
            },
        ]
    )
    claim["status"] = "DELIVERED"
    claim["delivered_at"] = now
    claim["receipt_hash"] = receipt_hash
    claim["target_shelter_name"] = shelter_name
    return 200, {"claim": claim, "shelter_remaining_need": new_need}


def update_shelter_needs_and_reroute(
    ddb_res,
    shelter_id: str,
    beds_open: int | None = None,
    blankets_needed: int | None = None,
    meals_needed: int | None = None,
) -> tuple[int, dict[str, Any]]:
    """Update shelter capacities and compute mid-route re-route suggestions for en-route riders."""
    tbl = ddb_res.Table(SHELTERS_TABLE)
    item = tbl.get_item(Key={"shelter_id": shelter_id}).get("Item")
    if not item:
        return 404, {"error": "SHELTER_NOT_FOUND"}
    shelter = _from_ddb(item)

    if beds_open is not None:
        shelter["beds_open"] = max(0, beds_open)
    if blankets_needed is not None:
        shelter["blankets_needed"] = max(0, blankets_needed)
    if meals_needed is not None:
        shelter["meals_needed"] = max(0, meals_needed)
    shelter["version"] = int(shelter["version"]) + 1
    tbl.put_item(Item=_to_ddb(shelter))

    rerouted: list[dict[str, Any]] = []
    if shelter["blankets_needed"] == 0 or shelter["meals_needed"] == 0:
        all_shelters = [_from_ddb(s) for s in tbl.scan().get("Items", [])]
        claims = [
            _from_ddb(c)
            for c in ddb_res.Table(CLAIMS_TABLE).scan().get("Items", [])
            if c.get("target_shelter_id") == shelter_id and c.get("status") == "IN_TRANSIT"
        ]
        for clm in claims:
            need_key = "meals_needed" if clm["bundle_type"] == "FOOD" else "blankets_needed"
            if shelter[need_key] == 0:
                alts = [
                    s
                    for s in all_shelters
                    if s["shelter_id"] != shelter_id and int(s.get(need_key, 0)) > 0
                ]
                for a in alts:
                    a["distance_km"] = haversine_km(
                        shelter["lat"], shelter["lng"], a["lat"], a["lng"]
                    )
                alts.sort(key=lambda x: x["distance_km"])
                if alts:
                    best = alts[0]
                    ddb_res.Table(CLAIMS_TABLE).update_item(
                        Key={"claim_id": clm["claim_id"]},
                        UpdateExpression="SET #st = :rr, reroute_to_shelter_id = :alt",
                        ExpressionAttributeNames={"#st": "status"},
                        ExpressionAttributeValues={
                            ":rr": "REROUTED",
                            ":alt": best["shelter_id"],
                        },
                    )
                    rerouted.append(
                        {
                            "claim_id": clm["claim_id"],
                            "volunteer_name": clm["volunteer_name"],
                            "redirect_shelter": best["name"],
                            "distance_km": best["distance_km"],
                            "needed": best[need_key],
                        }
                    )

    return 200, {"shelter": shelter, "rerouted_claims": rerouted}
