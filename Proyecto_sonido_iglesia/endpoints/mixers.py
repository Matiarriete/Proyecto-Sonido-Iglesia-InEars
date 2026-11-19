from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from automation import AutomationBlocked
from automation import service as automation
from db import get_db
from mixer.errors import MixerError
from mixer.registry import invalidate
from Models import DBMixer, Mixer, MixerAction, MixerBase, NudgeRequest

router = APIRouter(prefix="/mixers", tags=["mixers"])

SUPPORTED_MODELS = {"X32", "M32"}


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
async def create_mixer(mixer: MixerBase, db: Session = Depends(get_db)):
    _validate_model(mixer.model)
    orm = DBMixer(**mixer.model_dump())
    db.add(orm)
    db.commit()
    db.refresh(orm)
    invalidate(orm.ip_address, orm.port)
    return Responses.set_response_unique(Mixer.model_validate(orm))


@router.put("/{mixer_id}")
async def update_mixer(
    mixer_id: str, mixer: MixerBase, db: Session = Depends(get_db)
):
    _validate_model(mixer.model)
    item = _get_or_404(mixer_id, db)
    old_address, old_port = item.ip_address, item.port
    for key, value in mixer.model_dump().items():
        setattr(item, key, value)
    db.commit()
    db.refresh(item)
    if (old_address, old_port) != (item.ip_address, item.port):
        invalidate(old_address, old_port)
        invalidate(item.ip_address, item.port)
    return Responses.set_response_unique(Mixer.model_validate(item))


@router.delete("/{mixer_id}")
async def delete_mixer(mixer_id: str, db: Session = Depends(get_db)):
    """Elimina una mesa concreta y cierra su driver OSC."""
    item = _get_or_404(mixer_id, db)
    deleted = Mixer.model_validate(item)
    address, port = item.ip_address, item.port
    db.delete(item)
    db.commit()
    invalidate(address, port)
    return Responses.set_response_unique(deleted)


@router.post("/{mixer_id}/test")
async def test_mixer(mixer_id: str, db: Session = Depends(get_db)):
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
        },
        "count": 1,
    }


@router.get("/{mixer_id}/state")
async def mixer_state(
    mixer_id: str,
    channel: int = 1,
    bus: int = 1,
    db: Session = Depends(get_db),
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
    mixer_id: str, payload: NudgeRequest, db: Session = Depends(get_db)
):
    """Ajuste manual del técnico (±0.5 / ±1 dB), también registrado."""
    item = _get_or_404(mixer_id, db)
    try:
        action, state = automation.nudge(
            item, payload.channel, payload.bus, payload.db, db, payload.ticket_id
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
