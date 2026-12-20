"""FastAPI + Mangum AWS Lambda HTTP API for Kosa with RBAC, DPDP 2023, FSSAI, DAY-NULM SUH & CERT-In audit logging."""

from __future__ import annotations

import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any, Literal

import boto3
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum
from pydantic import BaseModel, Field

from src.handlers.audio import MEDIA_BUCKET, get_or_create_hindi_audio
from src.lib.db import (
    AUDIT_TABLE,
    BUNDLES_TABLE,
    CLAIMS_TABLE,
    COLDSPOTS_TABLE,
    CONSENTS_TABLE,
    GRIEVANCES_TABLE,
    SHELTERS_TABLE,
    TABLE_PKS,
    USERS_TABLE,
    VERIFICATIONS_TABLE,
    _from_ddb,
    _to_ddb,
    append_audit_event,
    claim_bundle_atomic,
    ensure_tables,
    erase_user_data_dpdp,
    get_clients,
    hash_pin,
    seal_pin,
    seed_sample_data,
    unseal_pin,
    update_shelter_needs_and_reroute,
    verify_audit_chain,
    verify_delivery_atomic,
)
from src.lib.email_service import ensure_ses_sender, send_verification_email
from src.lib.geo import haversine_km
from src.lib.overpass import fetch_live_osm_shelters
from src.lib.persistence import DEFAULT_SQLITE_PATH, load_tables_from_sqlite, save_tables_to_sqlite
from src.lib.routing import fetch_osrm_route
from src.lib.security import (
    check_rate_limit,
    clear_otp_failures,
    generate_otp,
    hash_otp,
    hash_password,
    is_otp_locked,
    issue_token,
    record_otp_failure,
    sanitize_text,
    validate_email,
    validate_india_phone,
    validate_otp6,
    validate_password_strength,
    validate_pin4,
    verify_otp_hash,
    verify_password,
    verify_token,
)
from src.lib.weather import fetch_live_weather

_ddb_res, _ddb_cli = get_clients()


def _persist_if_enabled() -> None:
    if os.getenv("KOSA_PERSIST_SQLITE", "0") == "1":
        db_path = os.getenv("KOSA_SQLITE_PATH") or DEFAULT_SQLITE_PATH
        save_tables_to_sqlite(_ddb_res, TABLE_PKS, _from_ddb, db_path=db_path)


def bootstrap_local_state() -> None:
    """Initialize DynamoDB tables, local AWS mock services (SNS/S3/SES), SQLite snapshot, and seed data."""
    ensure_tables(_ddb_cli)
    if os.getenv("KOSA_PERSIST_SQLITE", "0") == "1":
        db_path = os.getenv("KOSA_SQLITE_PATH") or DEFAULT_SQLITE_PATH
        load_tables_from_sqlite(_ddb_res, list(TABLE_PKS.keys()), _to_ddb, db_path=db_path)
    seed_sample_data(_ddb_res)
    if os.getenv("KOSA_LOCAL_BOOTSTRAP", "1") == "1":
        region = os.getenv("AWS_REGION", "ap-south-1")
        ensure_ses_sender(region, os.getenv("KOSA_SES_SENDER", "noreply@kosa.org.in"))
        try:
            sns = boto3.client("sns", region_name=region)
            existing_topics = {t["TopicArn"] for t in sns.list_topics().get("Topics", [])}
            cur_arn = os.getenv("ALERTS_TOPIC_ARN", "")
            if not cur_arn or cur_arn not in existing_topics:
                arn = sns.create_topic(Name="Kosa_MidRouteAlerts")["TopicArn"]
                os.environ["ALERTS_TOPIC_ARN"] = arn
        except Exception:
            pass
        try:
            s3 = boto3.client("s3", region_name=region)
            buckets = {b["Name"] for b in s3.list_buckets().get("Buckets", [])}
            if MEDIA_BUCKET not in buckets:
                s3.create_bucket(
                    Bucket=MEDIA_BUCKET,
                    CreateBucketConfiguration={"LocationConstraint": region},
                )
        except Exception:
            pass
    _persist_if_enabled()


def _ensure_cloud_seed_once() -> None:
    """Populate starter shelters and pilot roles once on fresh AWS DynamoDB deploy."""
    if os.getenv("KOSA_SEED_DEMO", "1") != "1":
        return
    try:
        existing = _ddb_res.Table(SHELTERS_TABLE).get_item(Key={"shelter_id": "sh-mori-gate"}).get("Item")
        if not existing:
            seed_sample_data(_ddb_res)
    except Exception:
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("KOSA_LOCAL_BOOTSTRAP", "1") == "1":
        bootstrap_local_state()
    else:
        _ensure_cloud_seed_once()
    yield


app = FastAPI(title="Kosa API", version="0.2.0", lifespan=lifespan)

_allowed_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
if os.getenv("KOSA_ALLOWED_ORIGIN"):
    _allowed_origins.extend(
        o.strip() for o in os.environ["KOSA_ALLOWED_ORIGIN"].split(",") if o.strip()
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)


@app.middleware("http")
async def security_headers_and_rate_limit(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    is_write = request.method in {"POST", "PATCH", "DELETE"} or request.url.path.startswith("/auth")
    limit = 45 if is_write else 140
    allowed, retry_after = check_rate_limit(f"{client_ip}:{int(is_write)}", max_calls=limit, window_sec=60.0)
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"detail": {"error": "RATE_LIMIT_EXCEEDED", "retry_after_sec": retry_after}},
            headers={"Retry-After": str(retry_after)},
        )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(self), microphone=(), camera=()"
    if is_write or request.url.path.startswith(("/auth", "/audit-logs", "/privacy")):
        response.headers["Cache-Control"] = "no-store"
    return response


def _get_optional_actor(authorization: str | None = Header(default=None)) -> dict[str, Any] | None:
    if not authorization:
        return None
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail={"error": "INVALID_AUTH_HEADER"})
    token = authorization.split(" ", 1)[1].strip()
    claims = verify_token(token)
    if not claims:
        raise HTTPException(status_code=401, detail={"error": "INVALID_OR_EXPIRED_TOKEN"})
    return claims


def require_roles(*roles: str):
    def _dep(actor: dict[str, Any] | None = Depends(_get_optional_actor)) -> dict[str, Any]:
        if not actor:
            raise HTTPException(status_code=401, detail={"error": "AUTHENTICATION_REQUIRED"})
        if actor.get("role") not in roles:
            raise HTTPException(
                status_code=403,
                detail={"error": "FORBIDDEN_ROLE", "required": list(roles)},
            )
        return actor

    return _dep


def _validate_coords(lat: float, lng: float) -> None:
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(status_code=400, detail={"error": "INVALID_COORDINATES"})


def _record_dpdp_consent(actor_id: str, subject_label: str, purpose: str) -> None:
    now = int(time.time())
    consent = {
        "consent_id": f"cns-{uuid.uuid4().hex[:10]}",
        "actor_id": actor_id,
        "subject_label": subject_label,
        "purpose": purpose,
        "law": "DPDP_ACT_2023",
        "granted_at": now,
    }
    _ddb_res.Table(CONSENTS_TABLE).put_item(Item=_to_ddb(consent))
    append_audit_event(
        _ddb_res,
        actor_id=actor_id,
        actor_role="data_principal",
        action="CONSENT_GRANTED",
        resource_id=consent["consent_id"],
        payload={"purpose": purpose},
    )


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class RegisterIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    name: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["volunteer", "donor"] = "volunteer"
    dpdp_consent: bool = False


class VerifyEmailIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    code: str = Field(min_length=6, max_length=6)


class ResendOtpIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)


class ColdSpotIn(BaseModel):
    landmark: str = Field(min_length=4, max_length=160)
    lat: float
    lng: float
    headcount: int = Field(ge=1, le=200)
    needs: list[Literal["blankets", "food", "medical"]] = ["blankets", "food"]
    dpdp_consent: bool = False


class ColdSpotStatusIn(BaseModel):
    status: Literal["REPORTED", "DISPATCHED", "SHELTERED"]


class BundleIn(BaseModel):
    type: Literal["FOOD", "GEAR"]
    title: str = Field(min_length=3, max_length=100)
    donor_name: str = Field(min_length=2, max_length=80)
    pickup_landmark: str = Field(min_length=4, max_length=140)
    eloc: str = Field(default="DEL001", max_length=10)
    lat: float = 28.6675
    lng: float = 77.2273
    total_qty: int = Field(ge=1, le=500)
    best_before_hours: float = Field(default=3.0, ge=0.5, le=72.0)
    target_shelter_id: str = "sh-mori-gate"
    dpdp_consent: bool = False
    hygiene_certified: bool = False
    food_category: Literal["Pure Veg", "Mixed", "Winter Gear"] = "Winter Gear"
    fssai_reg_no: str = Field(default="", max_length=32)


class ClaimIn(BaseModel):
    volunteer_id: str | None = None
    volunteer_name: str | None = None
    qty: int = Field(ge=1, le=500)
    target_shelter_id: str = "sh-mori-gate"


class DeliverIn(BaseModel):
    pin: str = Field(min_length=4, max_length=4)


class NeedsPatchIn(BaseModel):
    beds_open: int | None = None
    blankets_needed: int | None = None
    meals_needed: int | None = None


class ShelterCreateIn(BaseModel):
    name: str = Field(min_length=3, max_length=100)
    landmark: str = Field(min_length=4, max_length=160)
    lat: float
    lng: float
    beds_open: int = Field(default=6, ge=0, le=500)
    blankets_needed: int = Field(default=10, ge=0, le=500)
    meals_needed: int = Field(default=20, ge=0, le=500)
    shelter_type: str = Field(default="Verified Rain Basera", max_length=60)
    helpline: str = Field(default="112", max_length=24)
    facilities: list[str] = ["Drinking Water", "Clean Toilets", "Blankets"]
    tags: list[str] = ["men", "women", "family"]
    pin: str = Field(default="4829", min_length=4, max_length=4)
    dpdp_consent: bool = False


class GrievanceIn(BaseModel):
    shelter_id: str = "sh-mori-gate"
    category: Literal["shelter_access", "hygiene_sanitation", "food_safety", "women_safety", "other"] = "shelter_access"
    description: str = Field(min_length=10, max_length=500)
    reporter_name: str = Field(default="Anonymous Citizen", max_length=80)
    dpdp_consent: bool = False


class GrievancePatchIn(BaseModel):
    status: Literal["OPEN", "IN_REVIEW", "RESOLVED"]
    resolution_note: str = Field(default="", max_length=300)


class EraseDataIn(BaseModel):
    donor_name: str | None = None


@app.get("/health")
def health():
    return {"status": "ok", "service": "kosa-api", "compliance": ["DPDP-2023", "CERT-In-2022", "FSSAI-2019", "DAY-NULM-SUH"]}


@app.post("/auth/login")
def login(body: LoginIn):
    email = validate_email(body.email)
    if not email:
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_EMAIL", "message": "Enter a valid email address."},
        )
    users = [_from_ddb(u) for u in _ddb_res.Table(USERS_TABLE).scan().get("Items", [])]
    user = next((u for u in users if u.get("email", "").lower() == email), None)
    if not user or not verify_password(body.password, str(user.get("password_hash", ""))):
        append_audit_event(
            _ddb_res,
            actor_id=email,
            actor_role="anonymous",
            action="AUTH_FAILED",
            resource_id="auth/login",
            payload={"email": email},
        )
        _persist_if_enabled()
        raise HTTPException(status_code=401, detail={"error": "INVALID_CREDENTIALS"})

    if user.get("email_verified") is False:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "EMAIL_NOT_VERIFIED",
                "message": "Verify your email using the 6-digit OTP code before signing in.",
            },
        )

    token = issue_token(
        sub=user["user_id"],
        role=user["role"],
        name=user["name"],
        shelter_id=user.get("shelter_id") or None,
    )
    append_audit_event(
        _ddb_res,
        actor_id=user["user_id"],
        actor_role=user["role"],
        action="AUTH_LOGIN",
        resource_id=user["user_id"],
        payload={"role": user["role"]},
    )
    _persist_if_enabled()
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "name": user["name"],
            "role": user["role"],
            "shelter_id": user.get("shelter_id") or "",
            "email_verified": True,
        },
    }


def _issue_email_otp(email: str, user_id: str, name: str) -> dict[str, Any]:
    now = int(time.time())
    otp = generate_otp()
    _ddb_res.Table(VERIFICATIONS_TABLE).put_item(
        Item=_to_ddb(
            {
                "email": email,
                "user_id": user_id,
                "otp_hash": hash_otp(email, otp),
                "expires_at": now + 600,
                "ttl_epoch": now + 600,
            }
        )
    )
    return send_verification_email(email, name, otp)


@app.post("/auth/register")
def register(body: RegisterIn):
    if not body.dpdp_consent:
        raise HTTPException(
            status_code=400,
            detail={"error": "DPDP_CONSENT_REQUIRED", "message": "Explicit consent under DPDP Act 2023 is required."},
        )
    email = validate_email(body.email)
    if not email:
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_EMAIL", "message": "Provide a valid email address (e.g., name@domain.in)."},
        )
    pw_err = validate_password_strength(body.password)
    if pw_err:
        raise HTTPException(
            status_code=400,
            detail={"error": "WEAK_PASSWORD", "message": pw_err},
        )
    name = sanitize_text(body.name)
    if len(name) < 2:
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_NAME", "message": "Full name must be at least 2 valid characters."},
        )

    users_tbl = _ddb_res.Table(USERS_TABLE)
    existing = [_from_ddb(u) for u in users_tbl.scan().get("Items", [])]
    if any(u.get("email", "").lower() == email for u in existing):
        raise HTTPException(status_code=409, detail={"error": "EMAIL_ALREADY_REGISTERED"})

    now = int(time.time())
    user_id = f"usr-{uuid.uuid4().hex[:8]}"
    user = {
        "user_id": user_id,
        "email": email,
        "name": name,
        "role": body.role,
        "shelter_id": "",
        "password_hash": hash_password(body.password),
        "email_verified": False,
        "dpdp_consent": True,
        "consent_at": now,
    }
    users_tbl.put_item(Item=_to_ddb(user))
    _record_dpdp_consent(user_id, name, "volunteer_account_coordination")
    delivery = _issue_email_otp(email, user_id, name)
    append_audit_event(
        _ddb_res,
        actor_id=user_id,
        actor_role=body.role,
        action="USER_REGISTERED_PENDING_EMAIL",
        resource_id=user_id,
        payload={"role": body.role, "ses_status": delivery.get("ses_status")},
    )
    _persist_if_enabled()
    return {
        "verification_required": True,
        "email": email,
        "user_id": user_id,
        **delivery,
    }


@app.post("/auth/verify-email")
def verify_email(body: VerifyEmailIn):
    email = validate_email(body.email)
    if not email:
        raise HTTPException(status_code=400, detail={"error": "INVALID_EMAIL", "message": "Enter a valid email."})
    if not validate_otp6(body.code):
        raise HTTPException(status_code=400, detail={"error": "INVALID_OTP_FORMAT", "message": "Code must be 6 digits."})
    if is_otp_locked(email):
        raise HTTPException(status_code=423, detail={"error": "OTP_LOCKED", "message": "Too many wrong verification attempts. Request a new code."})

    ver_tbl = _ddb_res.Table(VERIFICATIONS_TABLE)
    rec = ver_tbl.get_item(Key={"email": email}).get("Item")
    if not rec:
        raise HTTPException(status_code=404, detail={"error": "VERIFICATION_NOT_FOUND", "message": "No pending OTP found for this email."})
    ver = _from_ddb(rec)
    if int(ver.get("expires_at", 0)) < int(time.time()):
        raise HTTPException(status_code=400, detail={"error": "OTP_EXPIRED", "message": "Verification code expired; click Resend."})

    if not verify_otp_hash(email, body.code.strip(), str(ver["otp_hash"])):
        locked = record_otp_failure(email)
        raise HTTPException(
            status_code=(423 if locked else 400),
            detail={
                "error": "OTP_LOCKED" if locked else "INVALID_OTP",
                "message": "Locked after 5 bad OTP tries." if locked else "Incorrect 6-digit verification code.",
            },
        )

    clear_otp_failures(email)
    users_tbl = _ddb_res.Table(USERS_TABLE)
    users = [_from_ddb(u) for u in users_tbl.scan().get("Items", [])]
    user = next((u for u in users if u.get("email", "").lower() == email), None)
    if not user:
        raise HTTPException(status_code=404, detail={"error": "USER_NOT_FOUND"})

    users_tbl.update_item(
        Key={"user_id": user["user_id"]},
        UpdateExpression="SET email_verified = :t, verified_at = :now",
        ExpressionAttributeValues={":t": True, ":now": int(time.time())},
    )
    ver_tbl.delete_item(Key={"email": email})
    append_audit_event(
        _ddb_res,
        actor_id=user["user_id"],
        actor_role=user["role"],
        action="EMAIL_VERIFIED",
        resource_id=user["user_id"],
        payload={"email_verified": True},
    )
    _persist_if_enabled()

    token = issue_token(
        sub=user["user_id"],
        role=user["role"],
        name=user["name"],
        shelter_id=user.get("shelter_id") or None,
    )
    return {
        "verified": True,
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "name": user["name"],
            "role": user["role"],
            "shelter_id": user.get("shelter_id") or "",
            "email_verified": True,
        },
    }


@app.post("/auth/resend-otp")
def resend_otp(body: ResendOtpIn):
    email = validate_email(body.email)
    if not email:
        raise HTTPException(status_code=400, detail={"error": "INVALID_EMAIL"})
    users = [_from_ddb(u) for u in _ddb_res.Table(USERS_TABLE).scan().get("Items", [])]
    user = next((u for u in users if u.get("email", "").lower() == email), None)
    if not user:
        raise HTTPException(status_code=404, detail={"error": "USER_NOT_FOUND"})
    if user.get("email_verified") is True:
        return {"already_verified": True}
    clear_otp_failures(email)
    delivery = _issue_email_otp(email, user["user_id"], user["name"])
    append_audit_event(
        _ddb_res,
        actor_id=user["user_id"],
        actor_role=user["role"],
        action="OTP_RESENT",
        resource_id=user["user_id"],
        payload={"ses_status": delivery.get("ses_status")},
    )
    _persist_if_enabled()
    return {"verification_required": True, "email": email, **delivery}


@app.get("/auth/me")
def whoami(actor: dict[str, Any] = Depends(require_roles("volunteer", "donor", "shelter_manager"))):
    return {"user": actor}


@app.get("/weather")
def current_weather(
    lat: float = Query(default=28.6675),
    lng: float = Query(default=77.2273),
):
    _validate_coords(lat, lng)
    return fetch_live_weather(lat, lng)


@app.get("/route")
def route_preview(
    origin_lat: float = Query(...),
    origin_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...),
):
    _validate_coords(origin_lat, origin_lng)
    _validate_coords(dest_lat, dest_lng)
    return fetch_osrm_route(origin_lat, origin_lng, dest_lat, dest_lng)


@app.get("/shelters")
def list_shelters(
    lat: float = Query(default=28.6675),
    lng: float = Query(default=77.2273),
    filter_by: str = Query(default="all", alias="filter"),
    live: bool = Query(default=True),
):
    _validate_coords(lat, lng)
    items = [_from_ddb(i) for i in _ddb_res.Table(SHELTERS_TABLE).scan().get("Items", [])]
    for s in items:
        s.pop("handoff_pin_hash", None)
        s.pop("handoff_pin_sealed", None)
        s["distance_km"] = haversine_km(lat, lng, s["lat"], s["lng"])
        s.setdefault("capacity_verified", True)
        s.setdefault("data_source", "Community Verified Shelter")

    nearby_db = [s for s in items if s["distance_km"] <= 60.0]

    if live and os.getenv("KOSA_DISABLE_OVERPASS", "0") != "1":
        live_places = fetch_live_osm_shelters(lat, lng)
        existing_names = {i["name"].lower() for i in nearby_db}
        combined = list(nearby_db)
        for lp in live_places:
            if lp["name"].lower() not in existing_names:
                combined.append(lp)
        # Only fall back to out-of-city DB records if zero local results exist
        items = combined if combined else items

    if filter_by == "beds":
        items = [s for s in items if (s.get("beds_open") or 0) > 0]
    elif filter_by == "women":
        items = [s for s in items if "women" in s.get("tags", [])]
    elif filter_by == "food":
        items = [s for s in items if "food" in s.get("tags", [])]

    items.sort(key=lambda x: x["distance_km"])

    now = int(time.time())
    cold_spots = [
        _from_ddb(c)
        for c in _ddb_res.Table(COLDSPOTS_TABLE).scan().get("Items", [])
        if int(c.get("ttl_epoch", 0)) > now
    ]
    for cs in cold_spots:
        cs["distance_km"] = haversine_km(lat, lng, cs["lat"], cs["lng"])
    local_cold_spots = [cs for cs in cold_spots if cs["distance_km"] <= 80.0]

    return {"shelters": items, "cold_spots": local_cold_spots}


@app.post("/shelters")
def register_shelter(
    body: ShelterCreateIn,
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    _validate_coords(body.lat, body.lng)
    if not body.dpdp_consent:
        raise HTTPException(
            status_code=400,
            detail={"error": "DPDP_CONSENT_REQUIRED", "message": "DPDP Act 2023 consent is required."},
        )
    if not validate_pin4(body.pin):
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_PIN_FORMAT", "message": "Gate handoff PIN must be exactly 4 numeric digits."},
        )
    if not validate_india_phone(body.helpline):
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_PHONE", "message": "Enter a valid helpline (112, 14461, 1916) or Indian phone number."},
        )
    now = int(time.time())
    sid = f"sh-{uuid.uuid4().hex[:8]}"
    name = sanitize_text(body.name)
    landmark = sanitize_text(body.landmark)
    shelter = {
        "shelter_id": sid,
        "name": name,
        "eloc": "",
        "lat": body.lat,
        "lng": body.lng,
        "landmark": landmark,
        "beds_open": body.beds_open,
        "blankets_needed": body.blankets_needed,
        "meals_needed": body.meals_needed,
        "tags": body.tags,
        "shelter_type": sanitize_text(body.shelter_type),
        "helpline": sanitize_text(body.helpline),
        "facilities": [sanitize_text(f) for f in body.facilities],
        "capacity_verified": True,
        "data_source": "Community Verified Shelter",
        "last_served_at": now,
        "handoff_pin_hash": hash_pin(body.pin),
        "handoff_pin_sealed": seal_pin(body.pin, sid),
        "suh_norms": {
            "space_sqft_per_bed": 50,
            "separate_women_wing": "women" in body.tags,
            "female_caregiver_on_duty": "women" in body.tags,
            "free_24x7_entry": True,
            "grievance_resolution_days": 15,
            "no_unconsented_photo_policy": True,
        },
        "hindi_summary": f"{name}, {landmark} par sthit hai. {body.beds_open} bed uplabdh hain.",
        "version": 1,
    }
    _ddb_res.Table(SHELTERS_TABLE).put_item(Item=_to_ddb(shelter))
    actor_id = actor["sub"] if actor else "citizen-organizer"
    _record_dpdp_consent(actor_id, name, "shelter_directory_registration")
    append_audit_event(
        _ddb_res,
        actor_id=actor_id,
        actor_role=actor["role"] if actor else "citizen",
        action="SHELTER_REGISTERED",
        resource_id=sid,
        payload={"name": name, "beds_open": body.beds_open},
    )
    _persist_if_enabled()
    public_view = dict(shelter)
    public_view.pop("handoff_pin_hash", None)
    public_view.pop("handoff_pin_sealed", None)
    return {"shelter": public_view}


@app.get("/shelters/{shelter_id}/manager-pin")
def get_shelter_manager_pin(
    shelter_id: str,
    actor: dict[str, Any] = Depends(require_roles("shelter_manager")),
):
    item = _ddb_res.Table(SHELTERS_TABLE).get_item(Key={"shelter_id": shelter_id}).get("Item")
    if not item:
        raise HTTPException(status_code=404, detail={"error": "SHELTER_NOT_FOUND"})
    sh = _from_ddb(item)
    sealed = sh.get("handoff_pin_sealed")
    pin = unseal_pin(sealed, shelter_id) if sealed else "****"
    append_audit_event(
        _ddb_res,
        actor_id=actor["sub"],
        actor_role=actor["role"],
        action="MANAGER_VIEW_PIN",
        resource_id=shelter_id,
        payload={"shelter_id": shelter_id},
    )
    _persist_if_enabled()
    return {"shelter_id": shelter_id, "handoff_pin": pin}


@app.get("/shelters/{shelter_id}/audio")
def shelter_hindi_audio(shelter_id: str):
    item = _ddb_res.Table(SHELTERS_TABLE).get_item(Key={"shelter_id": shelter_id}).get("Item")
    if not item:
        raise HTTPException(status_code=404, detail={"error": "SHELTER_NOT_FOUND"})
    shelter = _from_ddb(item)
    try:
        result = get_or_create_hindi_audio(shelter_id, shelter["hindi_summary"])
        return {"shelter_id": shelter_id, "text": shelter["hindi_summary"], **result}
    except Exception:
        return {
            "shelter_id": shelter_id,
            "text": shelter["hindi_summary"],
            "s3_key": None,
            "audio_url": None,
        }


@app.post("/cold-spots")
def create_cold_spot(
    body: ColdSpotIn,
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    _validate_coords(body.lat, body.lng)
    if not body.dpdp_consent:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "DPDP_CONSENT_REQUIRED",
                "message": "Consent under DPDP Act 2023 is required to report rescue landmarks.",
            },
        )
    now = int(time.time())
    actor_id = actor["sub"] if actor else "citizen-anon"
    landmark = sanitize_text(body.landmark)
    spot = {
        "spot_id": f"cs-{uuid.uuid4().hex[:8]}",
        "landmark": landmark,
        "lat": body.lat,
        "lng": body.lng,
        "headcount": body.headcount,
        "needs": body.needs,
        "status": "REPORTED",
        "last_served_at": None,
        "ttl_epoch": now + 14400,
    }
    _ddb_res.Table(COLDSPOTS_TABLE).put_item(Item=_to_ddb(spot))
    _record_dpdp_consent(actor_id, landmark, "street_rescue_dispatch")
    append_audit_event(
        _ddb_res,
        actor_id=actor_id,
        actor_role=actor["role"] if actor else "citizen",
        action="COLD_SPOT_REPORTED",
        resource_id=spot["spot_id"],
        payload={"headcount": body.headcount},
    )
    _persist_if_enabled()
    return {"cold_spot": spot}


@app.patch("/cold-spots/{spot_id}/status")
def update_cold_spot_status(
    spot_id: str,
    body: ColdSpotStatusIn,
    actor: dict[str, Any] = Depends(require_roles("shelter_manager", "volunteer")),
):
    tbl = _ddb_res.Table(COLDSPOTS_TABLE)
    resp = tbl.get_item(Key={"spot_id": spot_id})
    if "Item" not in resp:
        raise HTTPException(status_code=404, detail={"error": "COLDSPOT_NOT_FOUND"})
    tbl.update_item(
        Key={"spot_id": spot_id},
        UpdateExpression="SET #s = :s, last_served_at = :now",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":s": body.status, ":now": int(time.time())},
    )
    updated = _from_ddb(tbl.get_item(Key={"spot_id": spot_id})["Item"])
    append_audit_event(
        _ddb_res,
        actor_id=actor["sub"],
        actor_role=actor["role"],
        action="RESCUE_STATUS_UPDATED",
        resource_id=spot_id,
        payload={"status": body.status},
    )
    _persist_if_enabled()
    return {"cold_spot": updated}


@app.get("/bundles")
def list_bundles(lat: float = Query(default=28.6675), lng: float = Query(default=77.2273)):
    _validate_coords(lat, lng)
    now = int(time.time())
    items = [_from_ddb(i) for i in _ddb_res.Table(BUNDLES_TABLE).scan().get("Items", [])]
    active = [b for b in items if b["status"] == "OPEN" and int(b.get("ttl_epoch", 0)) > now]
    for b in active:
        b["distance_km"] = haversine_km(lat, lng, b["lat"], b["lng"])
    active.sort(
        key=lambda x: (
            0 if x["distance_km"] <= 60.0 else 1,
            0 if x["type"] == "FOOD" else 1,
            x["best_before_epoch"],
        )
    )
    return {"bundles": active}


@app.post("/bundles")
def create_bundle(
    body: BundleIn,
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    _validate_coords(body.lat, body.lng)
    if not body.dpdp_consent:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "DPDP_CONSENT_REQUIRED",
                "message": "Explicit donor consent under DPDP Act 2023 is required.",
            },
        )
    if body.type == "FOOD":
        if not body.hygiene_certified:
            raise HTTPException(
                status_code=400,
                detail={
                    "error": "FSSAI_HYGIENE_REQUIRED",
                    "message": "FSSAI Surplus Food Rules 2019 require untouched, hygienically stored food certification.",
                },
            )
        if body.best_before_hours > 4.0:
            raise HTTPException(
                status_code=400,
                detail={
                    "error": "FSSAI_MAX_HOLDING_EXCEEDED",
                    "message": "Cooked surplus food window cannot exceed 4 hours under FSSAI safety guidelines.",
                },
            )

    now = int(time.time())
    actor_id = actor["sub"] if actor else f"donor-{uuid.uuid4().hex[:6]}"
    donor_clean = sanitize_text(body.donor_name)
    bundle = {
        "bundle_id": f"bd-{uuid.uuid4().hex[:8]}",
        "type": body.type,
        "title": sanitize_text(body.title),
        "donor_name": donor_clean,
        "pickup_landmark": sanitize_text(body.pickup_landmark),
        "eloc": sanitize_text(body.eloc),
        "lat": body.lat,
        "lng": body.lng,
        "total_qty": body.total_qty,
        "available_qty": body.total_qty,
        "best_before_epoch": now + int(body.best_before_hours * 3600),
        "ttl_epoch": now + int(max(body.best_before_hours + 1, 24) * 3600),
        "target_shelter_id": body.target_shelter_id,
        "food_category": body.food_category,
        "hygiene_certified": body.hygiene_certified,
        "fssai_reg_no": sanitize_text(body.fssai_reg_no),
        "created_by": actor_id,
        "status": "OPEN",
        "version": 1,
    }
    _ddb_res.Table(BUNDLES_TABLE).put_item(Item=_to_ddb(bundle))
    _record_dpdp_consent(actor_id, donor_clean, "winter_relief_donation")
    append_audit_event(
        _ddb_res,
        actor_id=actor_id,
        actor_role=actor["role"] if actor else "donor",
        action="BUNDLE_DONATED",
        resource_id=bundle["bundle_id"],
        payload={"type": body.type, "qty": body.total_qty, "hygiene": body.hygiene_certified},
    )
    _persist_if_enabled()
    return {"bundle": bundle}


@app.post("/bundles/{bundle_id}/claim")
def claim_bundle(
    bundle_id: str,
    body: ClaimIn,
    actor: dict[str, Any] = Depends(require_roles("volunteer", "shelter_manager")),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    vol_id = actor["sub"]
    vol_name = actor.get("name") or sanitize_text(body.volunteer_name or "Volunteer")
    status, payload = claim_bundle_atomic(
        _ddb_res,
        _ddb_cli,
        bundle_id=bundle_id,
        volunteer_id=vol_id,
        volunteer_name=vol_name,
        qty=body.qty,
        target_shelter_id=body.target_shelter_id,
        idempotency_key=idempotency_key,
    )
    append_audit_event(
        _ddb_res,
        actor_id=vol_id,
        actor_role=actor["role"],
        action="BUNDLE_CLAIMED" if status == 200 else "CLAIM_CONFLICT",
        resource_id=bundle_id,
        payload={"status": status, "qty": body.qty},
    )
    _persist_if_enabled()
    if status >= 400:
        raise HTTPException(status_code=status, detail=payload)
    return payload


@app.post("/claims/{claim_id}/deliver")
def deliver_claim(
    claim_id: str,
    body: DeliverIn,
    actor: dict[str, Any] = Depends(require_roles("volunteer", "shelter_manager")),
):
    if not validate_pin4(body.pin):
        raise HTTPException(
            status_code=400,
            detail={"error": "INVALID_PIN_FORMAT", "message": "Handoff PIN must be 4 numeric digits."},
        )
    status, payload = verify_delivery_atomic(_ddb_res, _ddb_cli, claim_id, body.pin)
    append_audit_event(
        _ddb_res,
        actor_id=actor["sub"],
        actor_role=actor["role"],
        action="DELIVERY_VERIFIED" if status == 200 else "PIN_VERIFICATION_FAILED",
        resource_id=claim_id,
        payload={"status": status},
    )
    _persist_if_enabled()
    if status >= 400:
        raise HTTPException(status_code=status, detail=payload)
    return payload


@app.patch("/shelters/{shelter_id}/needs")
def patch_shelter_needs(
    shelter_id: str,
    body: NeedsPatchIn,
    actor: dict[str, Any] = Depends(require_roles("shelter_manager")),
):
    status, payload = update_shelter_needs_and_reroute(
        _ddb_res,
        shelter_id=shelter_id,
        beds_open=body.beds_open,
        blankets_needed=body.blankets_needed,
        meals_needed=body.meals_needed,
    )
    topic_arn = os.getenv("ALERTS_TOPIC_ARN")
    if status == 200 and topic_arn and payload.get("rerouted_claims"):
        try:
            boto3.client("sns", region_name=os.getenv("AWS_REGION", "ap-south-1")).publish(
                TopicArn=topic_arn,
                Subject=f"Kosa Reroute Alert ({shelter_id})",
                Message=str(payload["rerouted_claims"]),
            )
        except Exception:
            pass
    append_audit_event(
        _ddb_res,
        actor_id=actor["sub"],
        actor_role=actor["role"],
        action="SHELTER_NEEDS_UPDATED",
        resource_id=shelter_id,
        payload={
            "beds_open": body.beds_open,
            "blankets_needed": body.blankets_needed,
            "meals_needed": body.meals_needed,
        },
    )
    _persist_if_enabled()
    if status >= 400:
        raise HTTPException(status_code=status, detail=payload)
    return payload


@app.get("/claims/mine")
def my_claims(actor: dict[str, Any] = Depends(require_roles("volunteer", "shelter_manager"))):
    vol_id = actor["sub"]
    claims = [
        _from_ddb(c)
        for c in _ddb_res.Table(CLAIMS_TABLE).scan().get("Items", [])
        if c.get("volunteer_id") == vol_id
    ]
    claims.sort(key=lambda x: x["created_at"], reverse=True)
    return {"claims": claims}


@app.post("/grievances")
def file_grievance(
    body: GrievanceIn,
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    if not body.dpdp_consent:
        raise HTTPException(
            status_code=400,
            detail={"error": "DPDP_CONSENT_REQUIRED", "message": "DPDP consent is required to log a grievance."},
        )
    now = int(time.time())
    actor_id = actor["sub"] if actor else "citizen-anon"
    g = {
        "grievance_id": f"grv-{uuid.uuid4().hex[:8]}",
        "shelter_id": body.shelter_id,
        "category": body.category,
        "description": sanitize_text(body.description),
        "reporter_label": "Verified User" if actor else "Citizen",
        "status": "OPEN",
        "resolution_note": "",
        "created_at": now,
        "sla_due_at": now + (15 * 86400),  # DAY-NULM SUH mandatory 15-day resolution SLA
    }
    _ddb_res.Table(GRIEVANCES_TABLE).put_item(Item=_to_ddb(g))
    _record_dpdp_consent(actor_id, sanitize_text(body.reporter_name), "suh_grievance_redressal")
    append_audit_event(
        _ddb_res,
        actor_id=actor_id,
        actor_role=actor["role"] if actor else "citizen",
        action="GRIEVANCE_FILED",
        resource_id=g["grievance_id"],
        payload={"shelter_id": body.shelter_id, "category": body.category},
    )
    _persist_if_enabled()
    return {"grievance": g}


@app.get("/grievances")
def list_grievances():
    items = [_from_ddb(i) for i in _ddb_res.Table(GRIEVANCES_TABLE).scan().get("Items", [])]
    items.sort(key=lambda x: int(x.get("created_at", 0)), reverse=True)
    return {"grievances": items}


@app.patch("/grievances/{grievance_id}")
def resolve_grievance(
    grievance_id: str,
    body: GrievancePatchIn,
    actor: dict[str, Any] = Depends(require_roles("shelter_manager")),
):
    tbl = _ddb_res.Table(GRIEVANCES_TABLE)
    if "Item" not in tbl.get_item(Key={"grievance_id": grievance_id}):
        raise HTTPException(status_code=404, detail={"error": "GRIEVANCE_NOT_FOUND"})
    note = sanitize_text(body.resolution_note)
    tbl.update_item(
        Key={"grievance_id": grievance_id},
        UpdateExpression="SET #s = :s, resolution_note = :n, resolved_at = :now",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":s": body.status, ":n": note, ":now": int(time.time())},
    )
    append_audit_event(
        _ddb_res,
        actor_id=actor["sub"],
        actor_role=actor["role"],
        action="GRIEVANCE_UPDATED",
        resource_id=grievance_id,
        payload={"status": body.status},
    )
    _persist_if_enabled()
    return {"grievance": _from_ddb(tbl.get_item(Key={"grievance_id": grievance_id})["Item"])}


@app.get("/privacy/my-data")
def dpdp_my_data(
    donor_name: str | None = Query(default=None),
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    actor_id = actor["sub"] if actor else None
    if not actor_id and not donor_name:
        raise HTTPException(status_code=400, detail={"error": "SUBJECT_IDENTIFIER_REQUIRED"})
    consents = [
        _from_ddb(c)
        for c in _ddb_res.Table(CONSENTS_TABLE).scan().get("Items", [])
        if (actor_id and c.get("actor_id") == actor_id) or (donor_name and c.get("subject_label") == donor_name)
    ]
    bundles = [
        _from_ddb(b)
        for b in _ddb_res.Table(BUNDLES_TABLE).scan().get("Items", [])
        if (actor_id and b.get("created_by") == actor_id) or (donor_name and b.get("donor_name") == donor_name)
    ]
    return {"consents": consents, "donations": bundles}


@app.post("/privacy/erase")
def dpdp_erase(
    body: EraseDataIn,
    actor: dict[str, Any] | None = Depends(_get_optional_actor),
):
    actor_id = actor["sub"] if actor else "anonymous"
    if not actor and not body.donor_name:
        raise HTTPException(status_code=400, detail={"error": "SUBJECT_IDENTIFIER_REQUIRED"})
    summary = erase_user_data_dpdp(
        _ddb_res,
        actor_id=actor_id,
        donor_name=sanitize_text(body.donor_name) if body.donor_name else None,
    )
    _persist_if_enabled()
    return {"erased": True, **summary}


@app.get("/audit-logs")
def get_audit_logs(actor: dict[str, Any] = Depends(require_roles("shelter_manager"))):
    return verify_audit_chain(_ddb_res)


@app.get("/aws/status")
def aws_services_status(actor: dict[str, Any] = Depends(require_roles("shelter_manager"))):
    """Report live status of integrated AWS services (DynamoDB, SNS, S3, SES, KMS, Polly, EventBridge)."""
    region = os.getenv("AWS_REGION", "ap-south-1")
    tables = _ddb_cli.list_tables().get("TableNames", [])
    sns_topics: list[str] = []
    s3_buckets: list[str] = []
    ses_identities: list[str] = []
    try:
        sns_topics = [t["TopicArn"] for t in boto3.client("sns", region_name=region).list_topics().get("Topics", [])]
    except Exception:
        if os.getenv("ALERTS_TOPIC_ARN"):
            sns_topics = [os.environ["ALERTS_TOPIC_ARN"]]
    try:
        s3_buckets = [b["Name"] for b in boto3.client("s3", region_name=region).list_buckets().get("Buckets", [])]
    except Exception:
        if os.getenv("MEDIA_BUCKET"):
            s3_buckets = [os.environ["MEDIA_BUCKET"]]
    try:
        ses_identities = boto3.client("ses", region_name=region).list_identities().get("Identities", [])
    except Exception:
        pass

    if os.getenv("KOSA_KMS_KEY_ID"):
        kms_mode = "AWS KMS CMK"
    elif os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        kms_mode = "AWS-Managed Encryption (SSE)"
    else:
        kms_mode = "Local Envelope Key"

    return {
        "region": region,
        "dynamodb_tables": sorted(tables),
        "total_ddb_tables": len(tables),
        "sns_topics": sns_topics,
        "s3_buckets": s3_buckets,
        "ses_sender": os.getenv("KOSA_SES_SENDER", "noreply@kosa.org.in"),
        "ses_identities": ses_identities,
        "kms_mode": kms_mode,
        "polly_voice": "hi-IN (Aditi/Kajal)",
        "eventbridge_rule": "rate(15 minutes) · ExpirySweep",
        "audit_chain_entries": len(_ddb_res.Table(AUDIT_TABLE).scan().get("Items", [])),
    }


@app.get("/deliveries/recent")
def recent_verified_deliveries():
    claims = [_from_ddb(c) for c in _ddb_res.Table(CLAIMS_TABLE).scan().get("Items", [])]
    delivered = [c for c in claims if c.get("status") == "DELIVERED"]
    delivered.sort(key=lambda x: int(x.get("delivered_at", 0)), reverse=True)
    sanitized = []
    for c in delivered[:12]:
        vname = str(c.get("volunteer_name", "Volunteer")).strip()
        short_name = f"{vname.split()[0]}." if vname else "Volunteer"
        sanitized.append(
            {
                "claim_id": c["claim_id"],
                "bundle_title": c.get("bundle_title", "Relief Batch"),
                "bundle_type": c.get("bundle_type", "GEAR"),
                "claimed_qty": int(c.get("claimed_qty", 0)),
                "target_shelter_id": c.get("target_shelter_id", ""),
                "target_shelter_name": c.get("target_shelter_name", c.get("target_shelter_id", "")),
                "volunteer_label": short_name,
                "delivered_at": int(c.get("delivered_at", 0)),
                "receipt_hash": c.get("receipt_hash", ""),
            }
        )
    return {"deliveries": sanitized}


@app.get("/impact")
def impact_summary():
    now = int(time.time())
    claims = [_from_ddb(c) for c in _ddb_res.Table(CLAIMS_TABLE).scan().get("Items", [])]
    delivered = [c for c in claims if c.get("status") == "DELIVERED"]
    in_transit = [c for c in claims if c.get("status") in {"IN_TRANSIT", "REROUTED"}]
    blankets = sum(int(c.get("claimed_qty", 0)) for c in delivered if c.get("bundle_type") == "GEAR")
    meals = sum(int(c.get("claimed_qty", 0)) for c in delivered if c.get("bundle_type") == "FOOD")
    shelters = [_from_ddb(s) for s in _ddb_res.Table(SHELTERS_TABLE).scan().get("Items", [])]
    open_beds = sum(int(s.get("beds_open", 0)) for s in shelters)
    open_bundles = [
        _from_ddb(b)
        for b in _ddb_res.Table(BUNDLES_TABLE).scan().get("Items", [])
        if b.get("status") == "OPEN" and int(b.get("ttl_epoch", 0)) > now
    ]
    cold_spots = [
        _from_ddb(cs)
        for cs in _ddb_res.Table(COLDSPOTS_TABLE).scan().get("Items", [])
        if int(cs.get("ttl_epoch", 0)) > now
    ]
    return {
        "blankets_delivered": blankets,
        "meals_rescued": meals,
        "total_open_beds": open_beds,
        "verified_deliveries_count": len(delivered),
        "in_transit_claims": len(in_transit),
        "active_shelters": len(shelters),
        "open_bundles_qty": sum(int(b.get("available_qty", 0)) for b in open_bundles),
        "active_rescue_alerts": len(cold_spots),
    }


lambda_handler = Mangum(app)
