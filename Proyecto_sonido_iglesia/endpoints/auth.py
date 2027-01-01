import re
import unicodedata
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

import Responses
from auth import create_token, hash_pin, is_hashed_pin, require_technician, verify_pin
from db import get_db
from Models import DBUser, LoginRequest, User

router = APIRouter(prefix="/auth", tags=["auth"])


def _normalize_name(value: str) -> str:
    """Normaliza espacios, mayúsculas y tildes para comparar nombres de usuario."""
    collapsed = re.sub(r"\s+", " ", (value or "").strip())
    decomposed = unicodedata.normalize("NFD", collapsed)
    without_accents = "".join(
        ch for ch in decomposed if unicodedata.category(ch) != "Mn"
    )
    return without_accents.casefold()


def _find_user_by_name(name: str, db: Session) -> Optional[DBUser]:
    """Busca un usuario priorizando coincidencia exacta activa y luego sin tildes."""
    exact_key = re.sub(r"\s+", " ", (name or "").strip()).casefold()
    norm_key = _normalize_name(name)
    if not norm_key:
        return None

    users = db.query(DBUser).all()
    exact_active: Optional[DBUser] = None
    norm_active: Optional[DBUser] = None
    exact_inactive: Optional[DBUser] = None
    norm_inactive: Optional[DBUser] = None

    for user in users:
        raw = re.sub(r"\s+", " ", (user.name or "").strip()).casefold()
        norm = _normalize_name(user.name or "")
        if raw == exact_key:
            if user.isActive and exact_active is None:
                exact_active = user
            elif not user.isActive and exact_inactive is None:
                exact_inactive = user
        elif norm == norm_key:
            if user.isActive and norm_active is None:
                norm_active = user
            elif not user.isActive and norm_inactive is None:
                norm_inactive = user

    return exact_active or norm_active or exact_inactive or norm_inactive


@router.post("/login")
async def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Valida el acceso por nombre o ID contra la BD; los técnicos con PIN deben aportarlo."""
    user_id = (payload.user_id or "").strip()
    name = (payload.name or "").strip()

    if not user_id and not name:
        raise HTTPException(
            status_code=400, detail="Introduce tu nombre para acceder."
        )

    user: Optional[DBUser]
    if user_id:
        user = db.get(DBUser, user_id)
    else:
        user = _find_user_by_name(name, db)

    if user is None:
        raise HTTPException(
            status_code=404,
            detail="No se pudo acceder ya que su nombre no está registrado.",
        )
    if not user.isActive:
        raise HTTPException(
            status_code=403,
            detail="No se pudo acceder porque este usuario está inactivo.",
        )

    if user.role == "TECNICO":
        if user.pin:
            if not payload.pin:
                return JSONResponse(
                    status_code=401,
                    content={
                        "detail": "Este perfil es de técnico. Introduce tu PIN para acceder.",
                        "pin_required": True,
                    },
                )
            if not verify_pin(payload.pin, user.pin):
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
