"""Autenticación ligera por PIN para el rol TECNICO (solo stdlib).

- Los PIN se almacenan con PBKDF2-HMAC-SHA256 y salt aleatorio.
- Por compatibilidad con bases de datos anteriores, `verify_pin` también
  acepta PINs legados en texto plano para poder migrarlos al iniciar sesión.
- Los tokens de sesión son HMAC-SHA256 firmados con `AUTH_SECRET` o un secreto
  local persistido en `.auth_secret` (o efímero cuando se usa SQLite en memoria).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Optional

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from db import DATABASE_URL, get_db
from Models import DBUser

_PBKDF2_ITERATIONS = 100_000
_TOKEN_TTL_SECONDS = 12 * 3600
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
_SECRET_FILE = os.path.join(_BACKEND_DIR, ".auth_secret")
_CACHED_SECRET: Optional[bytes] = None


def _get_secret() -> bytes:
    """Devuelve el secreto HMAC de forma determinista dentro del proceso."""
    global _CACHED_SECRET
    env_secret = os.getenv("AUTH_SECRET")
    if env_secret:
        return env_secret.encode("utf-8")

    if _CACHED_SECRET is not None:
        return _CACHED_SECRET

    # En tests con BD en memoria evitamos crear archivos en el repositorio.
    if DATABASE_URL in ("sqlite://", "sqlite:///:memory:"):
        _CACHED_SECRET = secrets.token_bytes(32)
        return _CACHED_SECRET

    if os.path.exists(_SECRET_FILE):
        with open(_SECRET_FILE, "r", encoding="utf-8") as fh:
            raw = fh.read().strip()
        if raw:
            _CACHED_SECRET = raw.encode("utf-8")
            return _CACHED_SECRET

    generated = secrets.token_urlsafe(32)
    with open(_SECRET_FILE, "w", encoding="utf-8") as fh:
        fh.write(generated)
    try:
        os.chmod(_SECRET_FILE, 0o600)
    except OSError:
        pass
    _CACHED_SECRET = generated.encode("utf-8")
    return _CACHED_SECRET


def is_hashed_pin(stored: Optional[str]) -> bool:
    return bool(stored) and stored.startswith("pbkdf2$")


def hash_pin(pin: str) -> str:
    """Genera un hash PBKDF2-HMAC-SHA256 con salt aleatorio de 16 bytes."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", pin.encode("utf-8"), salt, _PBKDF2_ITERATIONS
    )
    return f"pbkdf2${salt.hex()}${digest.hex()}"


def verify_pin(pin: str, stored: Optional[str]) -> bool:
    """Comprueba un PIN frente a su hash PBKDF2 o a un valor legado en claro."""
    if not stored or not pin:
        return False

    if is_hashed_pin(stored):
        parts = stored.split("$")
        if len(parts) != 3:
            return False
        _, salt_hex, expected_hex = parts
        try:
            salt = bytes.fromhex(salt_hex)
            expected = bytes.fromhex(expected_hex)
        except ValueError:
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", pin.encode("utf-8"), salt, _PBKDF2_ITERATIONS
        )
        return hmac.compare_digest(actual, expected)

    return hmac.compare_digest(pin.encode("utf-8"), stored.encode("utf-8"))


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_token(user: DBUser, ttl_seconds: int = _TOKEN_TTL_SECONDS) -> str:
    """Crea un token firmado HMAC-SHA256 con caducidad."""
    payload = {
        "uid": user.id,
        "role": user.role,
        "name": user.name,
        "exp": int(time.time()) + int(ttl_seconds),
    }
    encoded_payload = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signature = hmac.new(
        _get_secret(), encoded_payload.encode("ascii"), hashlib.sha256
    ).digest()
    return f"{encoded_payload}.{_b64url_encode(signature)}"


def decode_token(token: str) -> dict:
    """Valida firma y caducidad del token; lanza HTTPException(401) si falla."""
    if not token or "." not in token:
        raise HTTPException(status_code=401, detail="Token de sesión inválido.")
    parts = token.split(".")
    if len(parts) != 2:
        raise HTTPException(status_code=401, detail="Token de sesión inválido.")

    encoded_payload, encoded_sig = parts
    expected_sig = _b64url_encode(
        hmac.new(
            _get_secret(), encoded_payload.encode("ascii"), hashlib.sha256
        ).digest()
    )
    if not hmac.compare_digest(encoded_sig, expected_sig):
        raise HTTPException(status_code=401, detail="Token de sesión inválido.")

    try:
        payload = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as error:
        raise HTTPException(
            status_code=401, detail="Token de sesión inválido."
        ) from error

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or time.time() > exp:
        raise HTTPException(status_code=401, detail="La sesión ha caducado.")

    return payload


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def get_optional_technician(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[DBUser]:
    """Devuelve el técnico autenticado si hay token válido; None en caso contrario."""
    token = _extract_bearer(authorization)
    if not token:
        return None
    try:
        payload = decode_token(token)
    except HTTPException:
        return None
    user_id = payload.get("uid")
    if not user_id:
        return None
    user = db.get(DBUser, user_id)
    if user is None or not user.isActive or user.role != "TECNICO":
        return None
    return user


def require_technician(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> DBUser:
    """Exige cabecera Bearer válida perteneciente a un técnico activo."""
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Se requiere iniciar sesión como técnico.",
        )

    payload = decode_token(token)
    user_id = payload.get("uid")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token de sesión inválido.")

    user = db.get(DBUser, user_id)
    if user is None or not user.isActive:
        raise HTTPException(status_code=401, detail="Usuario no válido o inactivo.")

    if user.role != "TECNICO":
        raise HTTPException(
            status_code=403,
            detail="Solo los técnicos pueden realizar esta acción.",
        )

    return user
