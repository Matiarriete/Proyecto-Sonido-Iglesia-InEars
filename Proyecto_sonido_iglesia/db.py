"""Configuración de la base de datos y migración ligera de esquema.

El proyecto usa SQLite local. `ensure_schema()` crea las tablas nuevas y
añade a las tablas antiguas solo las columnas que falten, para no perder
los instrumentos, usuarios y tickets ya guardados en `app.db`.
"""

import os
from typing import Dict

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

# La ruta es relativa al directorio del backend, no al CWD desde el que
# se lanza uvicorn, para que la BD sea siempre la misma.
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
DATABASE_URL = os.getenv(
    "DATABASE_URL", f"sqlite:///{os.path.join(_BACKEND_DIR, 'app.db')}"
)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


_EXTRA_COLUMNS: Dict[str, Dict[str, str]] = {
    "instruments": {"channel": "INTEGER"},
    "users": {"aux_bus": "INTEGER", "pin": "VARCHAR"},
    "tickets": {
        "auto_state": "VARCHAR DEFAULT 'none'",
        "attempts": "INTEGER DEFAULT 0",
        "max_attempts": "INTEGER DEFAULT 3",
        "step_db": "FLOAT DEFAULT 0.5",
        "target_channel": "INTEGER",
        "target_bus": "INTEGER",
        "escalation_reason": "VARCHAR",
        "last_action_at": "INTEGER",
        "priority": "VARCHAR DEFAULT 'normal'",
        "mixer_id": "VARCHAR",
    },
    "mixers": {
        "model": "VARCHAR DEFAULT 'X32'",
        "step_db": "FLOAT DEFAULT 0.5",
        "max_attempts": "INTEGER DEFAULT 3",
        "min_db": "FLOAT DEFAULT -50.0",
        "max_db": "FLOAT DEFAULT 10.0",
        "connection_alert_flag": "INTEGER DEFAULT 0",
    },
    "mixer_actions": {
        "actor_id": "VARCHAR",
        "meta_data": "TEXT",
    },
}


def ensure_schema(target_engine=None) -> None:
    """Crea tablas y añade columnas nuevas a una BD ya existente."""
    target = target_engine or engine
    # Importar aquí garantiza que todas las tablas estén registradas en
    # Base.metadata aunque se llame desde un script que solo importe db.
    import Models  # noqa: F401
    from scripts.init_admin import init_admin

    Base.metadata.create_all(bind=target)
    inspector = inspect(target)

    for table, columns in _EXTRA_COLUMNS.items():
        if not inspector.has_table(table):
            continue
        existing = {column["name"] for column in inspector.get_columns(table)}
        for name, definition in columns.items():
            if name not in existing:
                with target.begin() as connection:
                    connection.execute(
                        text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
                    )
    init_admin(target_engine=target)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
