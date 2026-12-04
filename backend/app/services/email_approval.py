"""Opaque, expiring email credentials. Only SHA-256 digests are persisted."""
import asyncio
import hashlib
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import HTTPException
from sqlalchemy import select, update, text

from app.core.config import get_settings
from app.core.redis import rate_limit
from app.models.organization import EmailAction, Organization


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def email_throttle(email: str):
    if not await rate_limit(f"email:{digest(email)}", 5, 3600):
        raise HTTPException(429, "Too many email requests. Try again later.")


def send_mail(email: str, subject: str, content: str):
    settings = get_settings()
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = email
    message["Subject"] = subject
    message.set_content(content)
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        if settings.smtp_starttls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


async def issue_email(db, *, email, organization_id, purpose, role="member"):
    await email_throttle(email)
    # Serialize resends for the same address so only the newest link remains live.
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:email, 7))"), {"email": email})
    now = datetime.now(timezone.utc)
    await db.execute(update(EmailAction).where(
        EmailAction.email == email, EmailAction.purpose == purpose,
        EmailAction.organization_id == organization_id,
        EmailAction.consumed_at.is_(None)).values(consumed_at=now))
    token = secrets.token_urlsafe(32)
    action = EmailAction(token_hash=digest(token), purpose=purpose, email=email,
        organization_id=organization_id, role=role, expires_at=now + timedelta(hours=24))
    db.add(action)
    await db.flush()
    url = f"{get_settings().app_url.rstrip('/')}/verify-email#token={token}&purpose={purpose}"
    subject = "Your A.T.A. organization invitation" if purpose == "invite" else "Verify your A.T.A. email"
    organization = await db.get(Organization, organization_id)
    context = f"Organization: {organization.name}\n"
    if purpose == "invite":
        context += f"Assigned role: {role.replace('_', ' ')}\n"
    try:
        await asyncio.to_thread(send_mail, email, subject,
            f"{subject}\n\n{context}\nOpen this link to continue:\n{url}\n\nThis link expires in 24 hours and can only be used once. If you did not request this, ignore this email.")
    except (OSError, smtplib.SMTPException) as exc:
        raise HTTPException(503, "Email delivery is unavailable. Please try again.") from exc
    return action


async def get_action(db, token: str, purpose: str):
    action = (await db.execute(select(EmailAction).where(
        EmailAction.token_hash == digest(token), EmailAction.purpose == purpose).with_for_update())).scalar_one_or_none()
    if not action or action.consumed_at or action.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(400, "This email link is invalid, expired, or already used.")
    return action
