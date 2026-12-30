import os
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

# `main` ejecuta ensure_schema() al importar: apuntar a una BD en memoria
# evita que correr los tests modifique el app.db real.
os.environ.setdefault("DATABASE_URL", "sqlite://")

import main  # noqa: E402
from auth import create_token, hash_pin  # noqa: E402
from db import Base, get_db  # noqa: E402
from mixer.registry import close_all  # noqa: E402
from mixer.simulator import X32Simulator, XAirSimulator  # noqa: E402
from Models import DBInstrument, DBMixer, DBUser  # noqa: E402


@pytest.fixture()
def simulator():
    sim = X32Simulator()
    yield sim
    sim.close()
    close_all()


@pytest.fixture()
def xair_simulator():
    sim = XAirSimulator(model="XR18")
    yield sim
    sim.close()
    close_all()


@pytest.fixture()
def test_db(simulator):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = session_factory()
    session.add_all(
        [
            DBInstrument(
                id="inst-guitar", name="Guitarra", isActive=True, channel=1
            ),
            DBUser(
                id="user-juan",
                name="Juan",
                isActive=True,
                role="INTERPRETE",
                instrumentId="inst-guitar",
                aux_bus=1,
            ),
            DBUser(
                id="user-tecnico",
                name="Técnico",
                isActive=True,
                role="TECNICO",
                pin=hash_pin("1234"),
            ),
            DBMixer(
                id="mixer-1",
                name="X32 simulada",
                ip_address="127.0.0.1",
                port=simulator.port,
                auto_mode=True,
                bus_available=16,
                model="X32",
                step_db=0.5,
                max_attempts=3,
                min_db=-50.0,
                max_db=10.0,
            ),
        ]
    )
    session.commit()
    session.close()

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[get_db] = override_get_db
    yield session_factory
    main.app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture()
def anon_client(test_db):
    return TestClient(main.app)


@pytest.fixture()
def client(test_db):
    session = test_db()
    tech = session.get(DBUser, "user-tecnico")
    token = create_token(tech)
    session.close()
    return TestClient(main.app, headers={"Authorization": f"Bearer {token}"})


def make_ticket(**overrides):
    """Ticket base válido, con los valores que envía el frontend."""
    payload = {
        "id": "ticket-1",
        "performerId": "user-juan",
        "performerName": "Juan",
        "problem": "Subir volumen",
        "instrumentId": "inst-guitar",
        "instrumentName": "Guitarra",
        "status": "Abierto",
        "createdAt": 1,
        "updatedAt": 1,
        "assignedTo": "",
        "auto_state": "none",
        "attempts": 0,
        "max_attempts": 3,
        "step_db": 0.5,
    }
    payload.update(overrides)
    return payload
