from __future__ import annotations

import json
from typing import Optional

from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import Boolean, Column, Float, Integer, String

from db import Base


# ---------------------------------------------------------------------------
# Esquemas de API (Pydantic)
# ---------------------------------------------------------------------------
class InstrumentBase(BaseModel):
    id: str
    name: str
    isActive: bool
    channel: Optional[int] = None  # canal de la mesa al que corresponde


class MixerBase(BaseModel):
    id: str
    name: str
    ip_address: str
    port: int
    auto_mode: bool
    bus_available: int
    model: str = "X32"  # X32 | M32 | XR18 | MR18
    step_db: float = 0.5
    max_attempts: int = 3
    min_db: float = -60.0
    max_db: float = 0.0


class TicketBase(BaseModel):
    id: str
    performerId: str
    performerName: str
    problem: str
    instrumentId: Optional[str] = None
    instrumentName: Optional[str] = None
    status: str
    createdAt: int
    updatedAt: int
    assignedTo: Optional[str] = None

    # Estado del lazo automático
    auto_state: Optional[str] = None  # none|adjusting|resolved|escalated|waiting_connection|disabled
    attempts: int = 0
    max_attempts: int = 3
    step_db: float = 0.5
    target_channel: Optional[int] = None
    target_bus: Optional[int] = None
    escalation_reason: Optional[str] = None
    last_action_at: Optional[int] = None
    priority: str = "normal"
    mixer_id: Optional[str] = None


class UserFields(BaseModel):
    id: str
    name: str
    isActive: bool
    instrumentId: Optional[str] = None
    role: str
    aux_bus: Optional[int] = None  # bus de monitores / in-ear del músico


class UserBase(UserFields):
    pin: Optional[str] = None  # PIN de acceso para rol técnico (solo entrada)


class LoginRequest(BaseModel):
    user_id: Optional[str] = None
    name: Optional[str] = None
    pin: Optional[str] = None


class MixerActionBase(BaseModel):
    id: str
    ticket_id: Optional[str] = None
    mixer_id: str
    channel: int
    bus: int
    address: str
    level_before: float
    level_after: float
    db_delta: float
    attempt: int
    applied_at: int
    reverted_at: Optional[int] = None
    error: Optional[str] = None
    actor: str = "auto"  # auto | tecnico
    actor_id: Optional[str] = None
    meta_data: Optional[dict] = None

    @field_validator("meta_data", mode="before")
    @classmethod
    def _parse_meta_data(cls, value):
        if value is None or isinstance(value, dict):
            return value
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            try:
                parsed = json.loads(text)
            except ValueError:
                return None
            return parsed if isinstance(parsed, dict) else {"value": parsed}
        return None


class ConfirmRequest(BaseModel):
    improved: bool


class NudgeRequest(BaseModel):
    channel: int
    bus: int
    db: float
    ticket_id: Optional[str] = None


class Response(BaseModel):
    data: object
    count: int


# ---------------------------------------------------------------------------
# Modelos de respuesta (permiten construir desde ORM)
# ---------------------------------------------------------------------------
class Instrument(InstrumentBase):
    model_config = ConfigDict(from_attributes=True)


class Ticket(TicketBase):
    model_config = ConfigDict(from_attributes=True)


class User(UserFields):
    """Modelo de salida de usuario: nunca expone el campo `pin`."""

    has_pin: bool = False
    model_config = ConfigDict(from_attributes=True)


class Mixer(MixerBase):
    connection_alert_flag: int = 0
    model_config = ConfigDict(from_attributes=True)

    @field_validator("connection_alert_flag", mode="before")
    @classmethod
    def _coerce_alert_flag(cls, value):
        return 0 if value is None else int(value)


class MixerAction(MixerActionBase):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Tablas SQLAlchemy
# ---------------------------------------------------------------------------
class DBInstrument(Base):
    __tablename__ = "instruments"
    id = Column(String, primary_key=True, index=True)
    name = Column(String)
    isActive = Column(Boolean)
    channel = Column(Integer, nullable=True)


class DBTicket(Base):
    __tablename__ = "tickets"
    id = Column(String, primary_key=True, index=True)
    performerId = Column(String)
    performerName = Column(String)
    problem = Column(String)
    instrumentId = Column(String, nullable=True)
    instrumentName = Column(String, nullable=True)
    status = Column(String)
    createdAt = Column(Integer)
    updatedAt = Column(Integer)
    assignedTo = Column(String, nullable=True)
    auto_state = Column(String, nullable=True)
    attempts = Column(Integer, nullable=True)
    max_attempts = Column(Integer, nullable=True)
    step_db = Column(Float, nullable=True)
    target_channel = Column(Integer, nullable=True)
    target_bus = Column(Integer, nullable=True)
    escalation_reason = Column(String, nullable=True)
    last_action_at = Column(Integer, nullable=True)
    priority = Column(String, nullable=True)
    mixer_id = Column(String, nullable=True)


class DBUser(Base):
    __tablename__ = "users"
    id = Column(String, primary_key=True, index=True)
    name = Column(String)
    isActive = Column(Boolean)
    instrumentId = Column(String, nullable=True)
    role = Column(String)
    aux_bus = Column(Integer, nullable=True)
    pin = Column(String, nullable=True)

    @property
    def has_pin(self) -> bool:
        return bool(self.pin)


class DBMixer(Base):
    __tablename__ = "mixers"
    id = Column(String, primary_key=True, index=True)
    name = Column(String)
    auto_mode = Column(Boolean)
    port = Column(Integer)
    ip_address = Column(String)
    bus_available = Column(Integer)
    model = Column(String, nullable=True)
    step_db = Column(Float, nullable=True)
    max_attempts = Column(Integer, nullable=True)
    min_db = Column(Float, nullable=True)
    max_db = Column(Float, nullable=True)
    connection_alert_flag = Column(Integer, default=0, nullable=False)


class DBMixerAction(Base):
    __tablename__ = "mixer_actions"
    id = Column(String, primary_key=True, index=True)
    ticket_id = Column(String, nullable=True, index=True)
    mixer_id = Column(String, nullable=True)
    channel = Column(Integer)
    bus = Column(Integer)
    address = Column(String)
    level_before = Column(Float)
    level_after = Column(Float)
    db_delta = Column(Float)
    attempt = Column(Integer)
    applied_at = Column(Integer)
    reverted_at = Column(Integer, nullable=True)
    error = Column(String, nullable=True)
    actor = Column(String, nullable=True)
    actor_id = Column(String, nullable=True)
    meta_data = Column(String, nullable=True)  # JSON as string for SQLite simplicity
