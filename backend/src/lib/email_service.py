"""Amazon SES email verification OTP delivery + Gmail SMTP relay + local sandbox outbox."""

from __future__ import annotations

import os
import smtplib
import ssl
from email.message import EmailMessage
from typing import Any

import boto3

_SMTP_CACHE: tuple[str, str] | None = None


def ensure_ses_sender(region: str, sender: str) -> None:
    """Verify the SES sender identity in local Moto mock or dev sandbox."""
    if os.getenv("KOSA_LOCAL_BOOTSTRAP", "1") != "1":
        return
    try:
        ses = boto3.client("ses", region_name=region)
        ses.verify_email_identity(EmailAddress=sender)
    except Exception:
        pass


def _resolve_smtp_credentials(region: str) -> tuple[str | None, str | None]:
    """Resolve optional Gmail SMTP user & App Password from env or AWS SSM SecureString."""
    global _SMTP_CACHE
    env_user = os.getenv("KOSA_SMTP_USER", "").strip()
    env_pass = os.getenv("KOSA_SMTP_PASS", "").strip()
    if env_user and env_pass:
        return env_user, env_pass

    if _SMTP_CACHE is not None:
        return _SMTP_CACHE

    prefix = os.getenv("KOSA_SMTP_PARAM_PREFIX", "").strip().rstrip("/")
    if not prefix or os.getenv("KOSA_LOCAL_BOOTSTRAP", "1") == "1":
        return None, None

    try:
        ssm = boto3.client("ssm", region_name=region)
        resp = ssm.get_parameters(
            Names=[f"{prefix}/smtp-user", f"{prefix}/smtp-pass"],
            WithDecryption=True,
        )
        vals = {p["Name"]: str(p["Value"]).strip() for p in resp.get("Parameters", [])}
        u = vals.get(f"{prefix}/smtp-user")
        p = vals.get(f"{prefix}/smtp-pass")
        if u and p:
            _SMTP_CACHE = (u, p)
            return _SMTP_CACHE
    except Exception:
        pass
    return None, None


def _send_via_smtp(
    region: str,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> bool:
    if os.getenv("KOSA_DISABLE_SMTP", "0") == "1":
        return False
    smtp_user, smtp_pass = _resolve_smtp_credentials(region)
    if not smtp_user or not smtp_pass:
        return False

    host = os.getenv("KOSA_SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("KOSA_SMTP_PORT", "587"))

    msg = EmailMessage()
    msg["From"] = f"Kosa (कोसा) Relief <{smtp_user}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    ctx = ssl.create_default_context()
    with smtplib.SMTP(host, port, timeout=8) as server:
        server.starttls(context=ctx)
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    return True


def send_verification_email(to_email: str, name: str, otp_code: str) -> dict[str, Any]:
    """Send 6-digit OTP via Amazon SES first, then Gmail SMTP relay if SES Sandbox blocks unverified recipients."""
    region = os.getenv("AWS_REGION", "ap-south-1")
    sender = os.getenv("KOSA_SES_SENDER", "noreply@kosa.org.in")
    subject = "कोसा (Kosa) · Verify Your Email Code"
    text_body = (
        f"Namaste {name},\n\n"
        f"Your Kosa verification code is: {otp_code}\n"
        f"Valid for 10 minutes. Never share this code with anyone.\n\n"
        "Kosa Community Relief Network (https://kosa.projectsbyrishabh.xyz)"
    )
    html_body = (
        f"<div style='font-family:sans-serif;max-width:480px;padding:24px;border:1px solid #ece7f8;border-radius:16px'>"
        f"<p style='color:#2a1150;font-size:15px'>Namaste <strong>{name}</strong>,</p>"
        f"<p style='color:#4b3b6b;font-size:14px'>Your Kosa email verification code is:</p>"
        f"<div style='font-size:30px;font-weight:800;letter-spacing:6px;color:#2a1150;background:#f7f5fc;padding:14px 18px;border-radius:12px;display:inline-block'>{otp_code}</div>"
        f"<p style='color:#6b5b8c;font-size:12px;margin-top:16px'>Valid for 10 minutes under DPDP Act 2023 &amp; CERT-In security norms.</p>"
        f"</div>"
    )

    ses_message_id: str | None = None
    ses_status = "LOCAL_FALLBACK"
    delivery_channel = "Amazon SES"
    sent_via_smtp = False

    # 1. Primary: Amazon SES
    try:
        ses = boto3.client("ses", region_name=region)
        ensure_ses_sender(region, sender)
        resp = ses.send_email(
            Source=sender,
            Destination={"ToAddresses": [to_email]},
            Message={
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {
                    "Text": {"Data": text_body, "Charset": "UTF-8"},
                    "Html": {"Data": html_body, "Charset": "UTF-8"},
                },
            },
        )
        ses_message_id = resp.get("MessageId")
        ses_status = "SES_DISPATCHED"
    except Exception:
        # 2. Live Gmail SMTP fallback when AWS SES Sandbox rejects unverified recipient emails
        try:
            if _send_via_smtp(region, to_email, subject, text_body, html_body):
                ses_status = "SMTP_DISPATCHED"
                delivery_channel = "Gmail SMTP (Kosa Mail)"
                sent_via_smtp = True
            else:
                ses_status = "LOCAL_FALLBACK"
        except Exception:
            ses_status = "LOCAL_FALLBACK"

    result: dict[str, Any] = {
        "delivery_channel": delivery_channel,
        "ses_status": ses_status,
        "ses_message_id": ses_message_id,
    }
    # Only expose local sandbox preview when real SMTP email was NOT delivered
    if os.getenv("KOSA_LOCAL_EMAIL_SANDBOX", "0") == "1" and not sent_via_smtp:
        result["sandbox_preview_code"] = otp_code
    return result
