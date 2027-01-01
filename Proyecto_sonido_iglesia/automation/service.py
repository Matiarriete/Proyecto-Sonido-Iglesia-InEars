"""Motor del lazo automático.

Un ticket elegible se resuelve con pasos de 0.5 dB sobre el envío del
canal al bus de monitores del músico. Después de cada paso el músico
confirma. El técnico solo recibe aviso cuando el lazo se escala, y puede
deshacer todos los ajustes automáticos de un ticket.

El estado vive en la base de datos y cada intento se dispara desde el
endpoint `/confirm`, no desde un temporizador: no hay hilos que esperar
y el lazo sobrevive a un reinicio del backend.
"""

from __future__ import annotations

import json
import math
import re
import time
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from mixer.errors import MixerError
from mixer.fader import DB_EPSILON, clamp_db, db_to_fader, fader_to_db
from mixer.registry import XAIR_MODELS, MixerDriver, get_driver
from Models import DBInstrument, DBMixer, DBMixerAction, DBTicket, DBUser

# Estados de ticket compartidos con el frontend.
STATUS_OPEN = "Abierto"
STATUS_ASSIGNED = "Asignado"
STATUS_ADJUSTING = "Ajustando"
STATUS_ESCALATED = "Escalado"
STATUS_RESOLVED = "Resuelto"
STATUS_CLOSED = "Cerrado"

AUTO_NONE = "none"
AUTO_ADJUSTING = "adjusting"
AUTO_RESOLVED = "resolved"
AUTO_ESCALATED = "escalated"
AUTO_WAITING_CONNECTION = "waiting_connection"
AUTO_DISABLED = "disabled"

CONNECTION_TICKET_PERFORMER_ID = "system-mixer-connection"
CONNECTION_TICKET_PERFORMER_NAME = "Sistema"
CONNECTION_TICKET_PROBLEM = "Fallo de conexión con la mesa"

# Etiquetas exactas de `constants.ts` que se pueden ajustar automáticamente.
AUTO_PROBLEMS: dict[str, int] = {
    "Subir volumen": 1,
    "Bajar volumen": -1,
    "No me oigo": 1,
}


class AutomationBlocked(Exception):
    """El lazo no puede continuar de forma segura; contiene el motivo."""


def now_ms() -> int:
    return int(time.time() * 1000)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def get_mixer(db: Session, mixer_id: Optional[str] = None) -> Optional[DBMixer]:
    if mixer_id:
        return db.get(DBMixer, mixer_id)
    # Con varias mesas configuradas, solo puede automatizar una que tenga
    # el modo automático activado.
    return (
        db.query(DBMixer)
        .filter(DBMixer.auto_mode.is_(True))
        .order_by(DBMixer.id)
        .first()
    )


def driver_for(mixer: DBMixer) -> MixerDriver:
    model = (mixer.model or "X32").upper()
    default_port = 10024 if model in XAIR_MODELS else 10023
    return get_driver(mixer.ip_address, mixer.port or default_port, model=model)


def _last_action(db: Session, ticket_id: str) -> Optional[DBMixerAction]:
    """Último cambio del ticket, incluidos los ajustes manuales (attempt=0)."""
    return (
        db.query(DBMixerAction)
        .filter(DBMixerAction.ticket_id == ticket_id)
        .order_by(DBMixerAction.applied_at.desc(), DBMixerAction.id.desc())
        .first()
    )


def _direction(ticket: DBTicket) -> int:
    """+1 para subir el volumen, -1 para bajarlo."""
    return AUTO_PROBLEMS.get((ticket.problem or "").strip(), 1)


def _resolve_target(
    ticket: DBTicket, db: Session
) -> tuple[Optional[int], Optional[int], Optional[str]]:
    """Devuelve (canal, bus de monitores, nombre del instrumento)."""
    performer = db.get(DBUser, ticket.performerId) if ticket.performerId else None
    bus = performer.aux_bus if performer else None

    instrument_id = ticket.instrumentId
    if not instrument_id and performer:
        instrument_id = performer.instrumentId

    instrument = None
    if instrument_id:
        instrument = db.get(DBInstrument, instrument_id)
    if instrument is None and performer and performer.instrumentId:
        instrument = db.get(DBInstrument, performer.instrumentId)

    channel = instrument.channel if instrument is not None else None
    return channel, bus, instrument.name if instrument is not None else None


def is_connection_ticket(ticket: DBTicket) -> bool:
    """Indica si el ticket es la alerta de sistema por fallo de conexión."""
    return ticket.performerId == CONNECTION_TICKET_PERFORMER_ID


def escalate(ticket: DBTicket, db: Session, reason: str) -> DBTicket:
    """Pasa el ticket al técnico con el motivo y lo ya aplicado."""
    ticket.status = STATUS_ESCALATED
    ticket.auto_state = AUTO_ESCALATED
    ticket.priority = "alta"
    ticket.escalation_reason = reason
    ticket.updatedAt = now_ms()
    db.commit()
    return ticket


def _handle_connection_failure(
    ticket: DBTicket, mixer: DBMixer, error: Exception, db: Session
) -> Optional[DBTicket]:
    """Marca el ticket en espera de conexión y crea un único aviso al técnico por mesa."""
    now = now_ms()
    ticket.status = STATUS_ESCALATED
    ticket.auto_state = AUTO_WAITING_CONNECTION
    ticket.priority = "alta"
    ticket.mixer_id = mixer.id
    ticket.escalation_reason = (
        f"Sin conexión con la mesa {mixer.name} ({mixer.ip_address}:{mixer.port}). "
        "En espera de reconexión."
    )
    ticket.updatedAt = now

    alert_ticket: Optional[DBTicket] = None
    if (mixer.connection_alert_flag or 0) == 0:
        mixer.connection_alert_flag = 1
        alert_ticket = DBTicket(
            id=_new_id("ticket-conn"),
            performerId=CONNECTION_TICKET_PERFORMER_ID,
            performerName=CONNECTION_TICKET_PERFORMER_NAME,
            problem=CONNECTION_TICKET_PROBLEM,
            instrumentId=None,
            instrumentName=f"{mixer.name} ({mixer.ip_address}:{mixer.port})",
            status=STATUS_ESCALATED,
            createdAt=now,
            updatedAt=now,
            assignedTo="",
            auto_state=AUTO_NONE,
            attempts=0,
            max_attempts=0,
            step_db=0.0,
            escalation_reason=(
                f"No se pudo conectar con la mesa {mixer.name} "
                f"({mixer.ip_address}:{mixer.port}). Revisa la conexión de red "
                "o que la mesa esté encendida."
            ),
            priority="alta",
            mixer_id=mixer.id,
        )
        db.add(alert_ticket)
        db.commit()
        db.refresh(alert_ticket)
        db.refresh(mixer)
    else:
        db.commit()

    return alert_ticket


def start_auto_if_eligible(
    ticket: DBTicket, db: Session
) -> tuple[DBTicket, Optional[DBTicket]]:
    """Decide si un ticket recién creado entra en el lazo automático."""
    mixer = get_mixer(db)
    if mixer is None or not mixer.auto_mode:
        return ticket, None
    if ticket.problem.strip() not in AUTO_PROBLEMS:
        return ticket, None

    channel, bus, instrument_name = _resolve_target(ticket, db)
    if not channel or not bus:
        missing = []
        if not bus:
            missing.append("bus de monitores del músico")
        if not channel:
            missing.append("canal del instrumento")
        return escalate(ticket, db, "Falta configurar: " + " y ".join(missing)), None

    ticket.mixer_id = mixer.id
    ticket.target_channel = channel
    ticket.target_bus = bus
    ticket.step_db = mixer.step_db if mixer.step_db is not None else 0.5
    ticket.max_attempts = mixer.max_attempts if mixer.max_attempts else 3
    ticket.instrumentName = ticket.instrumentName or instrument_name

    alert_ticket: Optional[DBTicket] = None
    try:
        apply_step(ticket, db)
    except (MixerError, OSError) as error:
        alert_ticket = _handle_connection_failure(ticket, mixer, error, db)
    except AutomationBlocked as error:
        escalate(ticket, db, str(error))
    return ticket, alert_ticket


def apply_step(ticket: DBTicket, db: Session) -> DBMixerAction:
    """Aplica un paso de 0.5 dB y lo registra. Puede lanzar AutomationBlocked."""
    if not ticket.target_channel or not ticket.target_bus:
        raise AutomationBlocked("El ticket no tiene canal o bus de destino")

    mixer = get_mixer(db, ticket.mixer_id)
    if mixer is None:
        raise AutomationBlocked("No hay ninguna mesa configurada")

    channel, bus = int(ticket.target_channel), int(ticket.target_bus)
    step = abs(float(ticket.step_db or 0.5)) * _direction(ticket)
    driver = driver_for(mixer)

    current_level = driver.read_send(channel, bus)
    if not driver.read_send_on(channel, bus):
        raise AutomationBlocked(
            f"El envío ch{channel} → bus {bus} está muteado; "
            "el sistema no desmutea automáticamente"
        )

    current_db = fader_to_db(current_level)
    if current_db == -math.inf:
        raise AutomationBlocked("El envío está totalmente silenciado")

    previous = _last_action(db, ticket.id)
    if previous is not None and not math.isinf(previous.level_after):
        expected_db = fader_to_db(previous.level_after)
        if abs(current_db - expected_db) > DB_EPSILON:
            raise AutomationBlocked(
                "El fader cambió a mano desde el último ajuste automático"
            )

    new_db = clamp_db(
        current_db + step,
        mixer.min_db if mixer.min_db is not None else -50.0,
        mixer.max_db if mixer.max_db is not None else 10.0,
    )
    if abs(new_db - current_db) < 0.01:
        raise AutomationBlocked(
            f"Se alcanzó el límite de la mesa ({new_db:+.1f} dB)"
        )

    new_level = db_to_fader(new_db)
    driver.write_send(channel, bus, new_level)

    read_back = driver.read_send(channel, bus)
    if abs(fader_to_db(read_back) - new_db) > DB_EPSILON:
        error_action = _record_action(
            ticket.id,
            mixer,
            channel,
            bus,
            current_level,
            read_back,
            driver,
            attempt=(ticket.attempts or 0) + 1,
            error="No se pudo verificar el nuevo nivel en la mesa",
        )
        db.add(error_action)
        db.commit()
        raise AutomationBlocked("No se pudo verificar el ajuste en la mesa")

    action = _record_action(
        ticket.id,
        mixer,
        channel,
        bus,
        current_level,
        new_level,
        driver,
        attempt=(ticket.attempts or 0) + 1,
    )
    ticket.attempts = (ticket.attempts or 0) + 1
    ticket.status = STATUS_ADJUSTING
    ticket.auto_state = AUTO_ADJUSTING
    ticket.last_action_at = now_ms()
    ticket.updatedAt = now_ms()
    db.add(action)
    db.commit()
    return action


def _record_action(
    ticket_id: Optional[str],
    mixer: DBMixer,
    channel: int,
    bus: int,
    level_before: float,
    level_after: float,
    driver: MixerDriver,
    attempt: Optional[int] = None,
    error: Optional[str] = None,
    actor: str = "auto",
    actor_id: Optional[str] = None,
    meta_data: Optional[dict] = None,
) -> DBMixerAction:
    return DBMixerAction(
        id=_new_id("act"),
        ticket_id=ticket_id,
        mixer_id=mixer.id,
        channel=channel,
        bus=bus,
        address=driver.send_address(channel, bus),
        level_before=float(level_before),
        level_after=float(level_after),
        db_delta=round(fader_to_db(level_after) - fader_to_db(level_before), 3)
        if not (math.isinf(fader_to_db(level_after)) or math.isinf(fader_to_db(level_before)))
        else 0.0,
        attempt=attempt if attempt is not None else 1,
        applied_at=now_ms(),
        error=error,
        actor=actor,
        actor_id=actor_id,
        meta_data=json.dumps(meta_data, ensure_ascii=False) if meta_data else None,
    )


def confirm(
    ticket: DBTicket, improved: bool, db: Session
) -> tuple[DBTicket, Optional[DBTicket]]:
    """Procesa la respuesta del músico a un intento."""
    if ticket.auto_state != AUTO_ADJUSTING:
        raise AutomationBlocked("El ticket no está esperando confirmación")

    if improved:
        ticket.status = STATUS_RESOLVED
        ticket.auto_state = AUTO_RESOLVED
        ticket.updatedAt = now_ms()
        db.commit()
        return ticket, None

    maximum = ticket.max_attempts or 3
    if (ticket.attempts or 0) >= maximum:
        applied_db = sum(
            action.db_delta or 0.0
            for action in db.query(DBMixerAction)
            .filter(
                DBMixerAction.ticket_id == ticket.id,
                DBMixerAction.reverted_at.is_(None),
            )
            .all()
        )
        return (
            escalate(
                ticket,
                db,
                f"Sin mejora tras {maximum} intentos automáticos "
                f"({applied_db:+.1f} dB). Se requiere intervención del técnico.",
            ),
            None,
        )

    alert_ticket: Optional[DBTicket] = None
    try:
        apply_step(ticket, db)
    except (MixerError, OSError) as error:
        mixer = get_mixer(db, ticket.mixer_id)
        if mixer is not None:
            alert_ticket = _handle_connection_failure(ticket, mixer, error, db)
        else:
            escalate(ticket, db, str(error))
    except AutomationBlocked as error:
        escalate(ticket, db, str(error))
    return ticket, alert_ticket


def resolve_connection_ticket(
    ticket: DBTicket, db: Session
) -> tuple[list[DBTicket], Optional[DBMixer], Optional[DBTicket]]:
    """Cierra la alerta de conexión, baja la flag a 0 y reintenta tickets en cola."""
    mixer = get_mixer(db, ticket.mixer_id)
    if mixer is not None:
        try:
            driver_for(mixer).test_connection()
        except (MixerError, OSError) as error:
            raise AutomationBlocked(
                f"La mesa {mixer.name} ({mixer.ip_address}:{mixer.port}) sigue sin responder. "
                "Revisa la conexión antes de marcar este aviso como solucionado."
            ) from error
        mixer.connection_alert_flag = 0

    ticket.status = STATUS_CLOSED
    ticket.updatedAt = now_ms()
    db.commit()

    if mixer is None or not mixer.auto_mode:
        return [], mixer, None

    waiting = (
        db.query(DBTicket)
        .filter(
            DBTicket.mixer_id == mixer.id,
            DBTicket.auto_state == AUTO_WAITING_CONNECTION,
            DBTicket.status.in_([STATUS_ESCALATED, STATUS_OPEN, STATUS_ASSIGNED]),
            DBTicket.performerId != CONNECTION_TICKET_PERFORMER_ID,
        )
        .order_by(DBTicket.createdAt.asc())
        .all()
    )

    replayed: list[DBTicket] = []
    new_alert: Optional[DBTicket] = None
    for queued in waiting:
        if (queued.problem or "").strip() not in AUTO_PROBLEMS:
            continue
        queued.escalation_reason = None
        queued.priority = "normal"
        try:
            apply_step(queued, db)
        except (MixerError, OSError) as error:
            created_alert = _handle_connection_failure(queued, mixer, error, db)
            if new_alert is None and created_alert is not None:
                new_alert = created_alert
        except AutomationBlocked as error:
            escalate(queued, db, str(error))
        replayed.append(queued)

    return replayed, mixer, new_alert


def takeover(ticket: DBTicket, db: Session) -> DBTicket:
    """El músico pide al técnico: escala el ticket sin deshacer los ajustes."""
    return escalate(
        ticket, db, "El músico ha pedido que venga el técnico."
    )


def undo(
    ticket: DBTicket,
    db: Session,
    actor_id: Optional[str] = None,
    actor_name: Optional[str] = None,
) -> list[DBMixerAction]:
    """Revierte en orden inverso todos los ajustes automáticos del ticket."""
    actions = (
        db.query(DBMixerAction)
        .filter(
            DBMixerAction.ticket_id == ticket.id,
            DBMixerAction.actor == "auto",
            DBMixerAction.reverted_at.is_(None),
        )
        .order_by(DBMixerAction.applied_at.desc(), DBMixerAction.id.desc())
        .all()
    )
    if not actions:
        return []

    mixer = get_mixer(db, ticket.mixer_id)
    if mixer is None:
        raise AutomationBlocked("No hay ninguna mesa configurada")
    driver = driver_for(mixer)

    for action in actions:
        driver.write_send(action.channel, action.bus, action.level_before)
        read_back = driver.read_send(action.channel, action.bus)
        if abs(read_back - action.level_before) > 0.005:
            raise AutomationBlocked(
                f"No se pudo revertir {action.address}; "
                "revisa la mesa antes de continuar"
            )
        action.reverted_at = now_ms()
        if actor_id or actor_name:
            meta: dict = {}
            if action.meta_data:
                try:
                    parsed = json.loads(action.meta_data)
                    if isinstance(parsed, dict):
                        meta = parsed
                except ValueError:
                    pass
            if actor_id:
                meta["reverted_by_id"] = actor_id
            if actor_name:
                meta["reverted_by_name"] = actor_name
            action.meta_data = json.dumps(meta, ensure_ascii=False)
        # Confirmar cada reversión: si falla una posterior, las anteriores
        # no se pierden y el técnico puede ver lo que ya se deshizo.
        db.commit()

    ticket.status = STATUS_OPEN
    ticket.auto_state = AUTO_DISABLED
    ticket.priority = "normal"
    ticket.escalation_reason = "Ajustes automáticos deshechos"
    ticket.updatedAt = now_ms()
    db.commit()
    return actions


def nudge(
    mixer: DBMixer,
    channel: int,
    bus: int,
    delta_db: float,
    db: Session,
    ticket_id: Optional[str] = None,
    actor_id: Optional[str] = None,
    meta_data: Optional[dict] = None,
) -> tuple[DBMixerAction, dict]:
    """Ajuste manual del técnico sobre un envío, también auditado."""
    driver = driver_for(mixer)
    if abs(float(delta_db)) < 0.01:
        raise AutomationBlocked("El cambio es demasiado pequeño para registrarse")
    if not driver.read_send_on(channel, bus):
        raise AutomationBlocked(
            f"El envío ch{channel} → bus {bus} está muteado; desmútalo en la mesa"
        )
    current = driver.read_send(channel, bus)
    current_db = fader_to_db(current)
    if current_db == -math.inf:
        raise AutomationBlocked("El envío está totalmente silenciado")

    new_db = clamp_db(
        current_db + float(delta_db),
        mixer.min_db if mixer.min_db is not None else -50.0,
        mixer.max_db if mixer.max_db is not None else 10.0,
    )
    new_level = db_to_fader(new_db)
    driver.write_send(channel, bus, new_level)
    read_back = driver.read_send(channel, bus)
    if abs(fader_to_db(read_back) - new_db) > DB_EPSILON:
        raise AutomationBlocked("No se pudo verificar el ajuste en la mesa")

    action = _record_action(
        ticket_id,
        mixer,
        channel,
        bus,
        current,
        new_level,
        driver,
        attempt=0,
        actor="tecnico",
        actor_id=actor_id,
        meta_data=meta_data,
    )
    db.add(action)
    db.commit()

    state = {
        "channel": channel,
        "bus": bus,
        "level": round(read_back, 4),
        "db": round(fader_to_db(read_back), 2),
        "send_on": driver.read_send_on(channel, bus),
    }
    return action, state


_PLACEHOLDER_NAME_RE = re.compile(
    r"^(ch|channel|canal|bus|mixbus|aux|in|return|fx)\s*\d+$", re.IGNORECASE
)


def is_placeholder_name(name: str) -> bool:
    """True si el nombre está vacío o coincide con una etiqueta genérica de fábrica."""
    cleaned = (name or "").strip()
    return not cleaned or bool(_PLACEHOLDER_NAME_RE.match(cleaned))


def sync_names_from_mixer(
    mixer: DBMixer, db: Session
) -> tuple[dict, list[DBInstrument], list[DBUser]]:
    """Lee los nombres de canales y buses de la mesa y los sincroniza con BD.

    - Canales → `DBInstrument` (`channel`).
    - Buses → `DBUser` con rol `INTERPRETE` (`aux_bus`).

    Crea los instrumentos/usuarios que no existan y reasigna los existentes
    (comparación sin distinguir mayúsculas/minúsculas). Nunca modifica técnicos.
    """
    driver = driver_for(mixer)
    names = driver.read_all_names(max_buses=mixer.bus_available)
    raw_channels: dict[int, str] = names.get("channels", {})
    raw_buses: dict[int, str] = names.get("buses", {})

    existing_instruments = db.query(DBInstrument).all()
    inst_by_key = {
        (inst.name or "").strip().casefold(): inst
        for inst in existing_instruments
        if (inst.name or "").strip()
    }
    touched_instruments: dict[str, DBInstrument] = {}
    instruments_created: list[dict] = []
    instruments_updated: list[dict] = []
    unassigned_instruments: list[dict] = []
    seen_inst_keys: set[str] = set()

    for ch in sorted(raw_channels):
        name = raw_channels[ch].strip()
        if is_placeholder_name(name):
            continue
        key = name.casefold()
        if key in seen_inst_keys:
            continue
        seen_inst_keys.add(key)

        target = inst_by_key.get(key)
        for other in existing_instruments:
            if other is not target and other.channel == ch:
                unassigned_instruments.append(
                    {"id": other.id, "name": other.name, "previous_channel": ch}
                )
                other.channel = None
                touched_instruments[other.id] = other

        if target is None:
            new_inst = DBInstrument(
                id=_new_id("inst"),
                name=name,
                isActive=True,
                channel=ch,
            )
            db.add(new_inst)
            existing_instruments.append(new_inst)
            inst_by_key[key] = new_inst
            touched_instruments[new_inst.id] = new_inst
            instruments_created.append({"id": new_inst.id, "name": name, "channel": ch})
        elif target.channel != ch or not target.isActive:
            target.channel = ch
            target.isActive = True
            touched_instruments[target.id] = target
            instruments_updated.append({"id": target.id, "name": target.name, "channel": ch})

    existing_users = db.query(DBUser).all()
    performer_by_key = {
        (user.name or "").strip().casefold(): user
        for user in existing_users
        if user.role == "INTERPRETE" and (user.name or "").strip()
    }
    tech_keys = {
        (user.name or "").strip().casefold()
        for user in existing_users
        if user.role == "TECNICO" and (user.name or "").strip()
    }
    touched_users: dict[str, DBUser] = {}
    users_created: list[dict] = []
    users_updated: list[dict] = []
    unassigned_users: list[dict] = []
    seen_user_keys: set[str] = set()

    for bus in sorted(raw_buses):
        name = raw_buses[bus].strip()
        if is_placeholder_name(name):
            continue
        key = name.casefold()
        if key in tech_keys or key in seen_user_keys:
            continue
        seen_user_keys.add(key)

        target = performer_by_key.get(key)
        for other in existing_users:
            if (
                other.role == "INTERPRETE"
                and other is not target
                and other.aux_bus == bus
            ):
                unassigned_users.append(
                    {"id": other.id, "name": other.name, "previous_bus": bus}
                )
                other.aux_bus = None
                touched_users[other.id] = other

        if target is None:
            new_user = DBUser(
                id=_new_id("user"),
                name=name,
                isActive=True,
                role="INTERPRETE",
                aux_bus=bus,
            )
            db.add(new_user)
            existing_users.append(new_user)
            performer_by_key[key] = new_user
            touched_users[new_user.id] = new_user
            users_created.append({"id": new_user.id, "name": name, "aux_bus": bus})
        elif target.aux_bus != bus or not target.isActive:
            target.aux_bus = bus
            target.isActive = True
            touched_users[target.id] = target
            users_updated.append({"id": target.id, "name": target.name, "aux_bus": bus})

    if touched_instruments or touched_users:
        db.commit()
        for inst in touched_instruments.values():
            db.refresh(inst)
        for user in touched_users.values():
            db.refresh(user)

    summary = {
        "channels_found": len(seen_inst_keys),
        "buses_found": len(seen_user_keys),
        "instruments_created": instruments_created,
        "instruments_updated": instruments_updated,
        "users_created": users_created,
        "users_updated": users_updated,
        "unassigned_instruments": unassigned_instruments,
        "unassigned_users": unassigned_users,
    }
    return summary, list(touched_instruments.values()), list(touched_users.values())

