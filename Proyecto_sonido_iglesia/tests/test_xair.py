"""Pruebas del driver y lazo automático para consolas Behringer XR18 / Midas MR18."""

import pytest

from conftest import make_ticket
from mixer.errors import MixerRejected
from mixer.fader import fader_to_db
from mixer.xair import XAirDriver
from Models import DBMixer


def _xair_mixer_payload(mixer_id: str, port: int, model: str = "XR18", auto_mode: bool = False):
    return {
        "id": mixer_id,
        "name": f"{model} simulada",
        "ip_address": "127.0.0.1",
        "port": port,
        "auto_mode": auto_mode,
        "bus_available": 6,
        "model": model,
        "step_db": 0.5,
        "max_attempts": 3,
        "min_db": -50.0,
        "max_db": 10.0,
    }


def test_xair_driver_reads_writes_and_validates_ranges(xair_simulator):
    driver = XAirDriver("127.0.0.1", xair_simulator.port)
    try:
        latency = driver.test_connection()
        assert latency >= 0

        driver.write_send_db(1, 2, -3.0)
        assert driver.read_send_db(1, 2) == pytest.approx(-3.0, abs=0.2)
        assert driver.read_send_on(1, 2) is True

        # Mute de canal o de bus se refleja en read_send_on.
        xair_simulator.set_channel_on(1, False)
        assert driver.read_send_on(1, 2) is False
        xair_simulator.set_channel_on(1, True)
        xair_simulator.set_bus_on(2, False)
        assert driver.read_send_on(1, 2) is False

        with pytest.raises(MixerRejected):
            driver.read_send(17, 1)
        with pytest.raises(MixerRejected):
            driver.read_send(1, 7)
    finally:
        driver.close()


def test_xr18_and_mr18_api_and_auto_loop(client, test_db, xair_simulator):
    # Desactivar modo auto en la X32 por defecto y registrar la XR18 como activa.
    session = test_db()
    x32 = session.get(DBMixer, "mixer-1")
    x32.auto_mode = False
    session.commit()
    session.close()

    res = client.post(
        "/mixers/",
        json=_xair_mixer_payload("mixer-xr18", xair_simulator.port, "XR18", auto_mode=True),
    )
    assert res.status_code == 200, res.text

    mr18 = client.post(
        "/mixers/",
        json=_xair_mixer_payload("mixer-mr18", xair_simulator.port, "MR18", auto_mode=False),
    )
    assert mr18.status_code == 200, mr18.text

    test_res = client.post("/mixers/mixer-xr18/test")
    assert test_res.status_code == 200
    assert test_res.json()["data"]["ok"] is True

    # Lazo automático completo sobre XR18.
    ticket_res = client.post("/tickets/", json=make_ticket(id="ticket-xr18"))
    assert ticket_res.status_code == 200, ticket_res.text
    ticket = ticket_res.json()["data"]
    assert ticket["status"] == "Ajustando"
    assert ticket["attempts"] == 1
    assert fader_to_db(xair_simulator.get_send_level(1, 1)) == pytest.approx(0.5)

    undo_res = client.post("/tickets/ticket-xr18/undo")
    assert undo_res.status_code == 200, undo_res.text
    assert fader_to_db(xair_simulator.get_send_level(1, 1)) == pytest.approx(0.0)


def test_xr18_muted_bus_escalates_without_touching_send(client, test_db, xair_simulator):
    session = test_db()
    x32 = session.get(DBMixer, "mixer-1")
    x32.auto_mode = False
    session.commit()
    session.close()

    client.post(
        "/mixers/",
        json=_xair_mixer_payload("mixer-xr18", xair_simulator.port, "XR18", auto_mode=True),
    )
    xair_simulator.set_bus_on(1, False)

    ticket_res = client.post("/tickets/", json=make_ticket(id="ticket-xr18-mute"))
    assert ticket_res.status_code == 200
    ticket = ticket_res.json()["data"]
    assert ticket["status"] == "Escalado"
    assert "muteado" in ticket["escalation_reason"]
    assert xair_simulator.get_send_level(1, 1) == pytest.approx(0.75)
