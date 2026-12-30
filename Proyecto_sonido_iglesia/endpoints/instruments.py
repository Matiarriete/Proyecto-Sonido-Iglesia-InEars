from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from auth import require_technician
from db import get_db
from Models import DBInstrument, DBUser, Instrument, InstrumentBase
from realtime import hub

router = APIRouter(prefix="/instruments", tags=["instruments"])


@router.get("/")
def get_instruments(db: Session = Depends(get_db)):
    items_orm = db.query(DBInstrument).all()
    items = [Instrument.model_validate(o) for o in items_orm]
    return Responses.set_response_items(items)


@router.get("/{instrument_id}")
async def get_instrument(instrument_id: str, db: Session = Depends(get_db)):
    item_orm = (
        db.query(DBInstrument).filter(DBInstrument.id == instrument_id).first()
    )
    if item_orm:
        item = Instrument.model_validate(item_orm)
        return Responses.set_response_unique(item)
    raise HTTPException(
        status_code=404, detail=f"Item con ID '{instrument_id}' no encontrado."
    )


@router.post("/")
async def create_instrument(
    instrument: InstrumentBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    orm_inst = DBInstrument(**instrument.model_dump())
    db.add(orm_inst)
    db.commit()
    db.refresh(orm_inst)
    payload = Instrument.model_validate(orm_inst)
    await hub.broadcast("instrument.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.put("/{instrument_id}")
async def update_instrument(
    instrument_id: str,
    instrument: InstrumentBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    item_orm = (
        db.query(DBInstrument).filter(DBInstrument.id == instrument_id).first()
    )
    if not item_orm:
        raise HTTPException(
            status_code=404, detail=f"Item con ID '{instrument_id}' no encontrado."
        )
    for key, value in instrument.model_dump().items():
        setattr(item_orm, key, value)
    db.commit()
    db.refresh(item_orm)
    payload = Instrument.model_validate(item_orm)
    await hub.broadcast("instrument.updated", payload.model_dump())
    return Responses.set_response_unique(payload)