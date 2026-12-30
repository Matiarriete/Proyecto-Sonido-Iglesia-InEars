from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import Responses
from auth import create_token, hash_pin, is_hashed_pin, require_technician, verify_pin
from db import get_db
from Models import DBUser, LoginRequest, User

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
async def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Valida el acceso de un usuario; los técnicos requieren PIN si lo tienen configurado."""
    user = db.get(DBUser, payload.user_id)
    if user is None:
        raise HTTPException(
            status_code=404,
            detail=f"Usuario con ID '{payload.user_id}' no encontrado.",
        )
    if not user.isActive:
        raise HTTPException(status_code=403, detail="Este usuario está inactivo.")

    if user.role == "TECNICO":
        if user.pin:
            if not payload.pin or not verify_pin(payload.pin, user.pin):
                raise HTTPException(status_code=401, detail="PIN incorrecto.")
            # Migración transparente de PIN legado en texto plano a PBKDF2.
            if not is_hashed_pin(user.pin):
                user.pin = hash_pin(payload.pin)
                db.commit()
                db.refresh(user)
        token = create_token(user)
        return Responses.set_response_unique(
            {"user": User.model_validate(user).model_dump(), "token": token}
        )

    return Responses.set_response_unique(
        {"user": User.model_validate(user).model_dump(), "token": None}
    )


@router.get("/me")
async def me(tech: DBUser = Depends(require_technician)):
    """Comprueba la sesión activa del técnico."""
    return Responses.set_response_unique(User.model_validate(tech))
