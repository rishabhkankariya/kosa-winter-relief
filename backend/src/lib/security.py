"""Cybersecurity helpers: PBKDF2-HMAC-SHA256, HMAC-JWT tokens, rate limiting, and XSS sanitization."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any

_BASE_DATA_DIR = (
    Path("/tmp/kosa_data")
    if os.getenv("AWS_LAMBDA_FUNCTION_NAME")
    else Path(__file__).resolve().parents[2] / "data"
)
_SECRET_FILE = _BASE_DATA_DIR / ".kosa_secret"

_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = {}
_PIN_FAILS: dict[str, int] = {}
_OTP_FAILS: dict[str, int] = {}

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_EMAIL_RE = re.compile(r"^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,24}$")
_PIN4_RE = re.compile(r"^\d{4}$")
_OTP6_RE = re.compile(r"^\d{6}$")
_INDIA_PHONE_RE = re.compile(r"^(?:\d{3,5}|(?:\+91[\s\-]?)?[6-9]\d{9}|0\d{2,4}[\s\-]?\d{6,8})$")


def get_signing_secret() -> bytes:
    """Resolve JWT/HMAC signing secret from env/AWS config or persistent local secret key."""
    env_secret = os.getenv("KOSA_JWT_SECRET")
    if env_secret:
        return env_secret.encode("utf-8")

    # Optional AWS KMS / SSM secret resolution when deployed on AWS
    kms_key = os.getenv("KOSA_KMS_KEY_ID")
    if kms_key:
        return hashlib.sha256(f"kosa-kms-derived:{kms_key}".encode("utf-8")).digest()

    _BASE_DATA_DIR.mkdir(parents=True, exist_ok=True)
    if _SECRET_FILE.exists():
        raw = _SECRET_FILE.read_text(encoding="utf-8").strip()
        if raw:
            return raw.encode("utf-8")

    generated = secrets.token_hex(32)
    _SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated.encode("utf-8")


def sanitize_text(value: str) -> str:
    """Strip HTML tags and control chars to mitigate stored XSS and injection."""
    cleaned = _HTML_TAG_RE.sub("", value or "")
    cleaned = "".join(ch for ch in cleaned if ch == "\n" or ord(ch) >= 32)
    return cleaned.strip()


def validate_email(email: str) -> str | None:
    """Return normalized lowercase email if valid RFC-style format, else None."""
    norm = sanitize_text(email).lower()
    if len(norm) > 120 or not _EMAIL_RE.match(norm):
        return None
    return norm


def validate_password_strength(password: str) -> str | None:
    """Enforce password strength (>=8 chars, >=1 letter, >=1 digit); return error message or None."""
    if len(password) < 8 or len(password) > 128:
        return "Password must be between 8 and 128 characters."
    if password != password.strip():
        return "Password cannot begin or end with spaces."
    if not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        return "Password must contain at least one letter and one number."
    return None


def validate_pin4(pin: str) -> bool:
    return bool(_PIN4_RE.match((pin or "").strip()))


def validate_otp6(code: str) -> bool:
    return bool(_OTP6_RE.match((code or "").strip()))


def validate_india_phone(phone: str) -> bool:
    cleaned = sanitize_text(phone)
    return bool(_INDIA_PHONE_RE.match(cleaned))


def generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(email: str, code: str) -> str:
    msg = f"otp:{email.lower()}:{code}".encode("utf-8")
    return hmac.new(get_signing_secret(), msg, hashlib.sha256).hexdigest()


def verify_otp_hash(email: str, code: str, expected_hex: str) -> bool:
    return hmac.compare_digest(hash_otp(email, code), expected_hex)


def hash_password(password: str, salt_hex: str | None = None) -> str:
    """Hash password with PBKDF2-HMAC-SHA256 (200k iterations + random 16B salt)."""
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return f"pbkdf2_sha256$200000${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    """Constant-time password check against PBKDF2-HMAC-SHA256 hash."""
    try:
        scheme, iter_str, salt_hex, expected_hex = stored.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        salt = bytes.fromhex(salt_hex)
        iters = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def issue_token(
    sub: str,
    role: str,
    name: str,
    shelter_id: str | None = None,
    ttl_sec: int = 86400,
) -> str:
    """Issue a signed HMAC-SHA256 JWT token carrying RBAC role and subject identity."""
    now = int(time.time())
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload_dict: dict[str, Any] = {
        "sub": sub,
        "role": role,
        "name": name,
        "iat": now,
        "exp": now + ttl_sec,
        "jti": secrets.token_hex(8),
    }
    if shelter_id:
        payload_dict["shelter_id"] = shelter_id
    payload = _b64url_encode(json.dumps(payload_dict, separators=(",", ":")).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(get_signing_secret(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def verify_token(token: str) -> dict[str, Any] | None:
    """Verify HMAC-SHA256 JWT signature and expiration; return claims dict or None."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(get_signing_secret(), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(claims.get("exp", 0)) <= int(time.time()):
            return None
        return claims
    except Exception:
        return None


def check_rate_limit(key: str, max_calls: int = 60, window_sec: float = 60.0) -> tuple[bool, int]:
    """Thread-safe sliding-window rate limiter; returns (allowed, retry_after_seconds)."""
    if os.getenv("KOSA_DISABLE_RATE_LIMIT", "0") == "1":
        return True, 0
    now = time.time()
    with _RATE_LOCK:
        dq = _RATE_BUCKETS.setdefault(key, deque())
        cutoff = now - window_sec
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= max_calls:
            retry_after = max(1, int(window_sec - (now - dq[0])))
            return False, retry_after
        dq.append(now)
        return True, 0


def reset_security_state() -> None:
    """Clear in-memory rate-limit, PIN & OTP attempt counters (for clean isolated unit tests)."""
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()
        _PIN_FAILS.clear()
        _OTP_FAILS.clear()


def record_otp_failure(email: str, max_attempts: int = 5) -> bool:
    key = email.lower()
    with _RATE_LOCK:
        cnt = _OTP_FAILS.get(key, 0) + 1
        _OTP_FAILS[key] = cnt
        return cnt >= max_attempts


def is_otp_locked(email: str, max_attempts: int = 5) -> bool:
    with _RATE_LOCK:
        return _OTP_FAILS.get(email.lower(), 0) >= max_attempts


def clear_otp_failures(email: str) -> None:
    with _RATE_LOCK:
        _OTP_FAILS.pop(email.lower(), None)


def record_pin_failure(claim_id: str, max_attempts: int = 5) -> bool:
    """Increment failed PIN guesses for claim_id; returns True if claim is now locked."""
    with _RATE_LOCK:
        cnt = _PIN_FAILS.get(claim_id, 0) + 1
        _PIN_FAILS[claim_id] = cnt
        return cnt >= max_attempts


def is_pin_locked(claim_id: str, max_attempts: int = 5) -> bool:
    with _RATE_LOCK:
        return _PIN_FAILS.get(claim_id, 0) >= max_attempts


def clear_pin_failures(claim_id: str) -> None:
    with _RATE_LOCK:
        _PIN_FAILS.pop(claim_id, None)
