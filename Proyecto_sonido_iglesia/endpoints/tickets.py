from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from auth import require_technician
from automation import AutomationBlocked
from automation import service as automation
from db import get_db
from Models import (
    ConfirmRequest,
    DBMixer,
    DBMixerAction,
    DBTicket,
    DBUser,
    Mixer,
    MixerAction,
    Ticket,
    TicketBase,
)
from realtime import hub

router = APIRouter(prefix="/tickets", tags=["tickets"])

# Estos campos los gestiona el lazo automático. Un PUT con datos capturados
# por el polling no debe sobrescribirlos con valores desactualizados.
_AUTO_FIELDS = {
    "auto_state",
    "attempts",
    "max_attempts",
    "step_db",
    "target_channel",
    "target_bus",
    "escalation_reason",
    "last_action_at",
    "priority",
    "mixer_id",
}


def _get_or_404(ticket_id: str, db: Session) -> DBTicket:
    item = db.get(DBTicket, ticket_id)
    if item is None:
        raise HTTPException(
            status_code=404, detail=f"Ticket con ID '{ticket_id}' no encontrado."
        )
    return item


@router.get("/")
def get_tickets(db: Session = Depends(get_db)):
    items_orm = db.query(DBTicket).order_by(DBTicket.createdAt.desc()).all()
    items = [Ticket.model_validate(item) for item in items_orm]
    return Responses.set_response_items(items)


@router.get("/{ticket_id}")
async def get_ticket(ticket_id: str, db: Session = Depends(get_db)):
    return Responses.set_response_unique(
        Ticket.model_validate(_get_or_404(ticket_id, db))
    )


@router.get("/{ticket_id}/actions")
async def get_ticket_actions(ticket_id: str, db: Session = Depends(get_db)):
    _get_or_404(ticket_id, db)
    actions = (
        db.query(DBMixerAction)
        .filter(DBMixerAction.ticket_id == ticket_id)
        .order_by(DBMixerAction.applied_at.desc())
        .all()
    )
    return Responses.set_response_items(
        [MixerAction.model_validate(action) for action in actions]
    )


@router.post("/")
async def create_ticket(ticket: TicketBase, db: Session = Depends(get_db)):
    orm = DBTicket(**ticket.model_dump())
    db.add(orm)
    db.commit()
    db.refresh(orm)

    # Aquí arranca el lazo automático, si el ticket es elegible.
    _, alert_ticket = automation.start_auto_if_eligible(orm, db)
    if alert_ticket is not None:
        alert_payload = Ticket.model_validate(alert_ticket)
        await hub.broadcast("ticket.created", alert_payload.model_dump())
        if alert_ticket.mixer_id:
            mixer = db.get(DBMixer, alert_ticket.mixer_id)
            if mixer is not None:
                await hub.broadcast("mixer.updated", Mixer.model_validate(mixer).model_dump())
    db.refresh(orm)
    payload = Ticket.model_validate(orm)
    await hub.broadcast("ticket.created", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.put("/{ticket_id}")
async def update_ticket(
    ticket_id: str, ticket: TicketBase, db: Session = Depends(get_db)
):
    item = _get_or_404(ticket_id, db)
    if (
        automation.is_connection_ticket(item)
        and ticket.status in (automation.STATUS_RESOLVED, automation.STATUS_CLOSED)
        and item.status != automation.STATUS_CLOSED
    ):
        for key, value in ticket.model_dump().items():
            if key in _AUTO_FIELDS or key == "status":
                continue
            setattr(item, key, value)
        try:
            replayed, mixer, new_alert = automation.resolve_connection_ticket(item, db)
        except AutomationBlocked as error:
            db.rollback()
            raise HTTPException(status_code=409, detail=str(error)) from error
        db.refresh(item)
        payload = Ticket.model_validate(item)
        await hub.broadcast("ticket.updated", payload.model_dump())
        if mixer is not None:
            db.refresh(mixer)
            await hub.broadcast("mixer.updated", Mixer.model_validate(mixer).model_dump())
        for queued in replayed:
            db.refresh(queued)
            await hub.broadcast("ticket.updated", Ticket.model_validate(queued).model_dump())
        if new_alert is not None:
            db.refresh(new_alert)
            await hub.broadcast("ticket.created", Ticket.model_validate(new_alert).model_dump())
        return Responses.set_response_unique(payload)

    for key, value in ticket.model_dump().items():
        if key in _AUTO_FIELDS:
            continue
        setattr(item, key, value)
    item.updatedAt = automation.now_ms()
    db.commit()
    db.refresh(item)
    payload = Ticket.model_validate(item)
    await hub.broadcast("ticket.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.post("/{ticket_id}/confirm")
async def confirm_ticket(
    ticket_id: str, payload: ConfirmRequest, db: Session = Depends(get_db)
):
    """Respuesta del músico: ¿ha mejorado después del último ajuste?"""
    item = _get_or_404(ticket_id, db)
    try:
        _, alert_ticket = automation.confirm(item, payload.improved, db)
    except AutomationBlocked as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if alert_ticket is not None:
        await hub.broadcast("ticket.created", Ticket.model_validate(alert_ticket).model_dump())
        if alert_ticket.mixer_id:
            mixer = db.get(DBMixer, alert_ticket.mixer_id)
            if mixer is not None:
                await hub.broadcast("mixer.updated", Mixer.model_validate(mixer).model_dump())
    db.refresh(item)
    ticket_payload = Ticket.model_validate(item)
    await hub.broadcast("ticket.updated", ticket_payload.model_dump())
    return Responses.set_response_unique(ticket_payload)


@router.post("/{ticket_id}/takeover")
async def takeover_ticket(ticket_id: str, db: Session = Depends(get_db)):
    """El músico pide intervención: escala sin deshacer los ajustes."""
    item = _get_or_404(ticket_id, db)
    automation.takeover(item, db)
    db.refresh(item)
    payload = Ticket.model_validate(item)
    await hub.broadcast("ticket.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.post("/{ticket_id}/undo")
async def undo_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    tech: DBUser = Depends(require_technician),
):
    """Revierte todos los ajustes automáticos aplicados al ticket."""
    item = _get_or_404(ticket_id, db)
    try:
        actions = automation.undo(item, db, actor_id=tech.id, actor_name=tech.name)
    except AutomationBlocked as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    db.refresh(item)
    payload = Ticket.model_validate(item)
    await hub.broadcast("ticket.updated", payload.model_dump())
    return {
        "data": payload.model_dump(),
        "actions": [MixerAction.model_validate(a).model_dump() for a in actions],
        "count": len(actions),
    }
