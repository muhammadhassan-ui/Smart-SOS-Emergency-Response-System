from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from auth import require_admin
from database import get_db
from models import (
    EmergencyIncident,
    IncidentCategory,
    IncidentStatus,
    IncidentStatusHistory,
    User,
    utc_now,
)
from schemas import AdminIncidentOut, IncidentStatusInput, OverviewOut


router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/overview", response_model=OverviewOut)
def overview(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    counts = dict(
        db.execute(
            select(EmergencyIncident.status, func.count(EmergencyIncident.id)).group_by(
                EmergencyIncident.status
            )
        ).all()
    )
    return OverviewOut(
        active_count=counts.get(IncidentStatus.ACTIVE, 0),
        acknowledged_count=counts.get(IncidentStatus.ACKNOWLEDGED, 0),
        resolved_count=counts.get(IncidentStatus.RESOLVED, 0),
        cancelled_count=counts.get(IncidentStatus.CANCELLED, 0),
    )


@router.get("/incidents", response_model=list[AdminIncidentOut])
def incidents(
    status_filter: IncidentStatus | None = None,
    category: IncidentCategory | None = None,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    statement = (
        select(EmergencyIncident)
        .options(
            joinedload(EmergencyIncident.user),
            selectinload(EmergencyIncident.notifications),
        )
        .order_by(EmergencyIncident.created_at.desc())
        .limit(250)
    )
    if status_filter is not None:
        statement = statement.where(EmergencyIncident.status == status_filter)
    if category is not None:
        statement = statement.where(EmergencyIncident.category == category)
    return list(db.scalars(statement).unique())


@router.patch("/incidents/{incident_id}/status", response_model=AdminIncidentOut)
def update_status(
    incident_id: int,
    payload: IncidentStatusInput,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    incident = db.scalar(
        select(EmergencyIncident)
        .options(
            joinedload(EmergencyIncident.user),
            selectinload(EmergencyIncident.notifications),
        )
        .where(EmergencyIncident.id == incident_id)
    )
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found.")

    allowed = {
        IncidentStatus.ACTIVE: {IncidentStatus.ACKNOWLEDGED, IncidentStatus.RESOLVED},
        IncidentStatus.ACKNOWLEDGED: {IncidentStatus.RESOLVED},
    }
    if payload.status not in allowed.get(incident.status, set()):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot change an incident from {incident.status.value} to {payload.status.value}.",
        )
    old_status = incident.status
    now = utc_now()
    incident.status = payload.status
    if payload.status == IncidentStatus.ACKNOWLEDGED:
        incident.acknowledged_at = now
    if payload.status == IncidentStatus.RESOLVED:
        incident.resolved_at = now
    db.add(
        IncidentStatusHistory(
            incident_id=incident.id,
            old_status=old_status,
            new_status=payload.status,
            changed_by_user_id=admin.id,
            note=f"Updated by admin {admin.email}",
        )
    )
    db.commit()
    db.refresh(incident)
    return incident
