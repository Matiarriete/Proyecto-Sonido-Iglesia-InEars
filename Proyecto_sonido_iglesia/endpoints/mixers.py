from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from auth import require_technician
from automation import AutomationBlocked
from automation import service as automation
from db import get_db
from mixer.errors import MixerError
from mixer.registry import invalidate
from Models import DBMixer, DBUser, Mixer, MixerAction, MixerBase, NudgeRequest
from realtime import hub

router = APIRouter(prefix="/mixers", tags=["mixers"])

SUPPORTED_MODELS = {"X32", "M32", "XR18", "MR18"}


def _get_or_404(mixer_id: str, db: Session) -> DBMixer:
    item = db.get(DBMixer, mixer_id)
    if item is None:
        raise HTTPException(
            status_code=404, detail=f"Mesa con ID '{mixer_id}' no encontrada."
        )
    return item


def _validate_model(value: str) -> None:
    if value.upper() not in SUPPORTED_MODELS:
        raise HTTPException(
            status_code=400,
            detail=f"Modelo '{value}' no soportado. Modelos: {', '.join(sorted(SUPPORTED_MODELS))}.",
        )


@router.get("/")
def get_mixers(db: Session = Depends(get_db)):
    items_orm = db.query(DBMixer).order_by(DBMixer.id).all()
    return Responses.set_response_items(
        [Mixer.model_validate(item) for item in items_orm]
    )


@router.get("/{mixer_id}")
async def get_mixer(mixer_id: str, db: Session = Depends(get_db)):
    return Responses.set_response_unique(
        Mixer.model_validate(_get_or_404(mixer_id, db))
    )


@router.post("/")
async def create_mixer(
    mixer: MixerBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    _validate_model(mixer.model)
    orm = DBMixer(**mixer.model_dump())
    orm.model = orm.model.upper()
    db.add(orm)
    db.commit()
    db.refresh(orm)
    invalidate(orm.ip_address, orm.port)
    payload = Mixer.model_validate(orm)
    await hub.broadcast("mixer.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.put("/{mixer_id}")
async def update_mixer(
    mixer_id: str,
    mixer: MixerBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    _validate_model(mixer.model)
    item = _get_or_404(mixer_id, db)
    old_address, old_port, old_model = (
        item.ip_address,
        item.port,
        (item.model or "X32").upper(),
    )
    for key, value in mixer.model_dump().items():
        setattr(item, key, value)
    item.model = (item.model or "X32").upper()
    db.commit()
    db.refresh(item)
    if (old_address, old_port, old_model) != (
        item.ip_address,
        item.port,
        item.model,
    ):
        invalidate(old_address, old_port)
        invalidate(item.ip_address, item.port)
    payload = Mixer.model_validate(item)
    await hub.broadcast("mixer.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.delete("/{mixer_id}")
async def delete_mixer(
    mixer_id: str,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    """Elimina una mesa concreta y cierra su driver OSC."""
    item = _get_or_404(mixer_id, db)
    deleted = Mixer.model_validate(item)
    address, port = item.ip_address, item.port
    db.delete(item)
    db.commit()
    invalidate(address, port)
    await hub.broadcast("mixer.deleted", {"id": mixer_id})
    return Responses.set_response_unique(deleted)


@router.post("/{mixer_id}/test")
async def test_mixer(
    mixer_id: str,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    """Comprueba que la mesa responde por OSC."""
    item = _get_or_404(mixer_id, db)
    try:
        latency = automation.driver_for(item).test_connection()
    except MixerError as error:
        return {
            "data": {"ok": False, "latency_ms": None, "error": str(error)},
            "count": 1,
        }
    return {
        "data": {
            "ok": True,
            "latency_ms": latency,
            "ip": item.ip_address,
            "port": item.port,
            "model": item.model,
        },
        "count": 1,
    }


@router.get("/{mixer_id}/state")
async def mixer_state(
    mixer_id: str,
    channel: int = 1,
    bus: int = 1,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    """Lee el estado actual de un envío canal → bus."""
    item = _get_or_404(mixer_id, db)
    try:
        state = automation.driver_for(item).read_state(channel, bus)
    except MixerError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return Responses.set_response_unique(state)


@router.post("/{mixer_id}/nudge")
async def nudge_mixer(
    mixer_id: str,
    payload: NudgeRequest,
    db: Session = Depends(get_db),
    tech: DBUser = Depends(require_technician),
):
    """Ajuste manual del técnico (±0.5 / ±1 dB), también registrado y auditado."""
    item = _get_or_404(mixer_id, db)
    try:
        action, state = automation.nudge(
            item,
            payload.channel,
            payload.bus,
            payload.db,
            db,
            payload.ticket_id,
            actor_id=tech.id,
            meta_data={"actor_name": tech.name},
        )
    except AutomationBlocked as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except MixerError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return {
        "data": state,
        "action": MixerAction.model_validate(action).model_dump(),
        "count": 1,
    }
