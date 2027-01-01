from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from auth import hash_pin, require_technician
from db import get_db
from Models import DBUser, User, UserBase
from realtime import hub

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/")
def get_users(
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    items_orm = db.query(DBUser).order_by(DBUser.id.desc()).all()
    items = [User.model_validate(o) for o in items_orm]
    return Responses.set_response_items(items)


@router.get("/{user_id}")
async def get_user(
    user_id: str,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    item_orm = db.query(DBUser).filter(DBUser.id == user_id).first()
    if item_orm:
        item = User.model_validate(item_orm)
        return Responses.set_response_unique(item)
    raise HTTPException(
        status_code=404, detail=f"Item con ID '{user_id}' no encontrado."
    )


@router.post("/")
async def create_user(
    user: UserBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    data = user.model_dump()
    raw_pin = data.pop("pin", None)
    if raw_pin:
        data["pin"] = hash_pin(raw_pin)
    else:
        data["pin"] = None

    orm_inst = DBUser(**data)
    db.add(orm_inst)
    db.commit()
    db.refresh(orm_inst)
    payload = User.model_validate(orm_inst)
    await hub.broadcast_technicians("user.updated", payload.model_dump())
    return Responses.set_response_unique(payload)


@router.put("/{user_id}")
async def update_user(
    user_id: str,
    user: UserBase,
    db: Session = Depends(get_db),
    _tech: DBUser = Depends(require_technician),
):
    item_orm = db.query(DBUser).filter(DBUser.id == user_id).first()
    if not item_orm:
        raise HTTPException(
            status_code=404, detail=f"Item con ID '{user_id}' no encontrado."
        )

    data = user.model_dump()
    raw_pin = data.pop("pin", None)
    for key, value in data.items():
        setattr(item_orm, key, value)

    # None conserva el PIN actual; cadena vacía lo elimina; texto nuevo lo hashea.
    if raw_pin is not None:
        item_orm.pin = hash_pin(raw_pin) if raw_pin else None

    db.commit()
    db.refresh(item_orm)
    payload = User.model_validate(item_orm)
    await hub.broadcast_technicians("user.updated", payload.model_dump())
    return Responses.set_response_unique(payload)