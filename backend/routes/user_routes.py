from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from auth import require_user
from database import SessionLocal, get_db
from models import (
    EmergencyIncident,
    IncidentCategory,
    IncidentStatus,
    IncidentStatusHistory,
    TrustedContact,
    User,
    utc_now,
)
from schemas import ContactInput, ContactOut, IncidentInput, IncidentOut
from services.notifications import notify_contacts


router = APIRouter(tags=["user"])


@router.get("/contacts", response_model=list[ContactOut])
def list_contacts(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return list(
        db.scalars(
            select(TrustedContact)
            .where(TrustedContact.user_id == user.id)
            .order_by(TrustedContact.created_at.desc())
        )
    )


@router.post("/contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def add_contact(
    payload: ContactInput,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    contact = TrustedContact(
        user_id=user.id,
        name=payload.name.strip(),
        email=str(payload.email).lower(),
        phone=payload.phone.strip() if payload.phone else None,
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return contact


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contact(
    contact_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)
):
    contact = db.scalar(
        select(TrustedContact).where(
            TrustedContact.id == contact_id, TrustedContact.user_id == user.id
        )
    )
    if contact is None:
        raise HTTPException(status_code=404, detail="Trusted contact not found.")
    db.delete(contact)
    db.commit()


@router.get("/incidents", response_model=list[IncidentOut])
def list_incidents(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return list(
        db.scalars(
            select(EmergencyIncident)
            .options(selectinload(EmergencyIncident.notifications))
            .where(EmergencyIncident.user_id == user.id)
            .order_by(EmergencyIncident.created_at.desc())
        )
    )


@router.post("/incidents", response_model=IncidentOut, status_code=status.HTTP_201_CREATED)
def create_incident(
    payload: IncidentInput,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    # Serialize alert creation per account so concurrent taps cannot create duplicate incidents.
    db.scalar(select(User).where(User.id == user.id).with_for_update())
    existing = db.scalar(
        select(EmergencyIncident.id).where(
            EmergencyIncident.user_id == user.id,
            EmergencyIncident.status.in_([IncidentStatus.ACTIVE, IncidentStatus.ACKNOWLEDGED]),
        ).limit(1)
    )
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="You already have an active emergency. Cancel or resolve it before creating another.",
        )
    incident = EmergencyIncident(
        user_id=user.id,
        category=payload.category,
        details=payload.details.strip() if payload.details else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        status=IncidentStatus.ACTIVE,
    )
    db.add(incident)
    db.flush()
    db.add(
        IncidentStatusHistory(
            incident_id=incident.id,
            old_status=None,
            new_status=IncidentStatus.ACTIVE,
            changed_by_user_id=user.id,
            note="Emergency alert created",
        )
    )
    contacts = list(
        db.scalars(select(TrustedContact).where(TrustedContact.user_id == user.id))
    )
    contact_payload = [(contact.email, contact.name) for contact in contacts]
    db.commit()
    db.refresh(incident)

    # Persist the emergency before trying SMTP; a mail failure cannot erase the incident.
    notify_contacts(db, incident.id, contact_payload)
    db.refresh(incident)
    return incident


@router.post("/incidents/{incident_id}/cancel", response_model=IncidentOut)
def cancel_incident(
    incident_id: int,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    incident = db.scalar(
        select(EmergencyIncident)
        .options(selectinload(EmergencyIncident.notifications))
        .where(EmergencyIncident.id == incident_id, EmergencyIncident.user_id == user.id)
    )
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found.")
    if incident.status not in (IncidentStatus.ACTIVE, IncidentStatus.ACKNOWLEDGED):
        raise HTTPException(status_code=409, detail="This incident can no longer be cancelled.")
    old_status = incident.status
    incident.status = IncidentStatus.CANCELLED
    incident.cancelled_at = utc_now()
    db.add(
        IncidentStatusHistory(
            incident_id=incident.id,
            old_status=old_status,
            new_status=IncidentStatus.CANCELLED,
            changed_by_user_id=user.id,
            note="Cancelled by account holder",
        )
    )
    db.commit()
    db.refresh(incident)
    return incident
