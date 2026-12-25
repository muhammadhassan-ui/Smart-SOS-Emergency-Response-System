import os
import smtplib
import ssl
from datetime import timezone
from email.message import EmailMessage

from sqlalchemy.orm import Session

from models import (
    EmergencyIncident,
    Notification,
    NotificationStatus,
    TrustedContact,
    User,
)


def notify_contacts(db: Session, incident_id: int, contacts: list[tuple[str, str]]) -> None:
    incident = db.get(EmergencyIncident, incident_id)
    if incident is None:
        return
    user = db.get(User, incident.user_id)
    if user is None:
        return

    host = os.getenv("SMTP_HOST")
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM") or username
    configured = all((host, username, password, sender))

    for recipient, contact_name in contacts:
        status = NotificationStatus.SKIPPED
        error = "SMTP is not configured."
        if configured:
            try:
                location = (
                    f"https://www.google.com/maps?q={incident.latitude},{incident.longitude}"
                    if incident.latitude is not None
                    else "Location was not available when the alert was created."
                )
                message = EmailMessage()
                message["Subject"] = (
                    f"Mehfooz emergency alert: {incident.category.value.replace('_', ' ').title()}"
                )
                message["From"] = sender
                message["To"] = recipient
                incident_time = incident.created_at
                if incident_time.tzinfo is None:
                    incident_time = incident_time.replace(tzinfo=timezone.utc)
                message.set_content(
                    f"Hello {contact_name},\n\n"
                    f"{user.name} has requested help through Mehfooz.\n"
                    f"Category: {incident.category.value.replace('_', ' ').title()}\n"
                    f"Date and time (UTC): {incident_time.isoformat()}\n"
                    f"Details: {incident.details or 'None provided'}\n"
                    f"Coordinates: {incident.latitude}, {incident.longitude}\n"
                    f"Google Maps: {location}\n\n"
                    "This alert was sent by the Mehfooz prototype. It does not notify public emergency services."
                )
                port = int(os.getenv("SMTP_PORT", "587"))
                if port == 465:
                    with smtplib.SMTP_SSL(
                        host, port, timeout=8, context=ssl.create_default_context()
                    ) as server:
                        server.login(username, password)
                        server.send_message(message)
                else:
                    with smtplib.SMTP(host, port, timeout=8) as server:
                        server.starttls(context=ssl.create_default_context())
                        server.login(username, password)
                        server.send_message(message)
                status = NotificationStatus.SENT
                error = None
            except (OSError, smtplib.SMTPException, ValueError) as exc:
                status = NotificationStatus.FAILED
                error = str(exc)[:500] or exc.__class__.__name__

        db.add(
            Notification(
                incident_id=incident.id,
                recipient_email=recipient,
                status=status,
                error_message=error,
            )
        )
    db.commit()
