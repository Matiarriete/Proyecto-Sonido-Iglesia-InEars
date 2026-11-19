import pytest

from conftest import make_ticket
from mixer.fader import fader_to_db
from Models import DBMixer, DBUser


def ticket_data(client, ticket_id="ticket-1"):
    response = client.get(f"/tickets/{ticket_id}")
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_create_ticket_applies_first_half_db_step(client, simulator):
    response = client.post("/tickets/", json=make_ticket())
    assert response.status_code == 200, response.text
    ticket = response.json()["data"]

    assert ticket["status"] == "Ajustando"
    assert ticket["auto_state"] == "adjusting"
    assert ticket["attempts"] == 1
    assert ticket["target_channel"] == 1
    assert ticket["target_bus"] == 1
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(0.5)

    actions = client.get("/tickets/ticket-1/actions").json()["data"]
    assert len(actions) == 1
    assert actions[0]["db_delta"] == pytest.approx(0.5)
    assert actions[0]["attempt"] == 1


def test_confirmed_improvement_resolves_ticket(client):
    client.post("/tickets/", json=make_ticket())
    response = client.post("/tickets/ticket-1/confirm", json={"improved": True})
    assert response.status_code == 200, response.text
    ticket = response.json()["data"]
    assert ticket["status"] == "Resuelto"
    assert ticket["auto_state"] == "resolved"


def test_three_failed_attempts_escalate_to_technician(client, simulator):
    client.post("/tickets/", json=make_ticket())

    for _ in range(2):
        response = client.post("/tickets/ticket-1/confirm", json={"improved": False})
        assert response.status_code == 200, response.text

    # Tercer "no": ya no hay más pasos, se escala.
    response = client.post("/tickets/ticket-1/confirm", json={"improved": False})
    assert response.status_code == 200, response.text
    ticket = response.json()["data"]

    assert ticket["status"] == "Escalado"
    assert ticket["auto_state"] == "escalated"
    assert ticket["priority"] == "alta"
    assert "3 intentos" in ticket["escalation_reason"]
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(1.5)

    actions = client.get("/tickets/ticket-1/actions").json()["data"]
    assert [a["attempt"] for a in actions] == [3, 2, 1]


def test_undo_reverts_every_automatic_step(client, simulator):
    client.post("/tickets/", json=make_ticket())
    for _ in range(3):
        client.post("/tickets/ticket-1/confirm", json={"improved": False})

    response = client.post("/tickets/ticket-1/undo")
    assert response.status_code == 200, response.text
    assert response.json()["count"] == 3
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(0.0)

    ticket = ticket_data(client)
    assert ticket["status"] == "Abierto"
    assert ticket["auto_state"] == "disabled"

    actions = client.get("/tickets/ticket-1/actions").json()["data"]
    assert all(a["reverted_at"] is not None for a in actions)


def test_requesting_technician_escalates_without_reverting(client, simulator):
    client.post("/tickets/", json=make_ticket())
    response = client.post("/tickets/ticket-1/takeover")
    assert response.status_code == 200, response.text
    ticket = response.json()["data"]
    assert ticket["status"] == "Escalado"
    assert ticket["auto_state"] == "escalated"
    assert ticket["priority"] == "alta"
    assert "técnico" in ticket["escalation_reason"]
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(0.5)

    # El músico ya no puede seguir confirmando el lazo.
    response = client.post("/tickets/ticket-1/confirm", json={"improved": False})
    assert response.status_code == 409


def test_muted_send_is_escalated_without_touching_mesa(client, simulator):
    simulator.set_send_on(1, 1, False)
    response = client.post("/tickets/", json=make_ticket())
    ticket = response.json()["data"]
    assert ticket["status"] == "Escalado"
    assert "muteado" in ticket["escalation_reason"]
    assert simulator.get_send_level(1, 1) == pytest.approx(0.75)
    assert client.get("/tickets/ticket-1/actions").json()["count"] == 0


def test_manual_change_aborts_loop(client, simulator):
    client.post("/tickets/", json=make_ticket())
    # Alguien mueve el envío a mano en la consola.
    simulator.set_send_db(1, 1, -6.0)
    response = client.post("/tickets/ticket-1/confirm", json={"improved": False})
    ticket = response.json()["data"]
    assert ticket["status"] == "Escalado"
    assert "a mano" in ticket["escalation_reason"]
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(-6.0)


def test_non_auto_problem_is_not_touched(client, simulator):
    response = client.post(
        "/tickets/", json=make_ticket(id="ticket-feedback", problem="Acople (feedback)")
    )
    ticket = response.json()["data"]
    assert ticket["status"] == "Abierto"
    assert ticket["auto_state"] in (None, "none")
    assert simulator.get_send_level(1, 1) == pytest.approx(0.75)


def test_missing_bus_assignment_is_escalated(client, test_db):
    session = test_db()
    user = session.get(DBUser, "user-juan")
    user.aux_bus = None
    session.commit()
    session.close()

    response = client.post("/tickets/", json=make_ticket())
    ticket = response.json()["data"]
    assert ticket["status"] == "Escalado"
    assert "bus de monitores" in ticket["escalation_reason"]


def test_no_me_oigo_uses_performer_instrument(client, simulator):
    response = client.post(
        "/tickets/",
        json=make_ticket(id="ticket-oin", problem="No me oigo", instrumentId=None),
    )
    ticket = response.json()["data"]
    assert ticket["status"] == "Ajustando"
    assert ticket["target_channel"] == 1
    assert ticket["target_bus"] == 1
    assert ticket["instrumentName"] == "Guitarra"


def test_lower_volume_lowers_fader(client, simulator):
    response = client.post(
        "/tickets/",
        json=make_ticket(id="ticket-bajar", problem="Bajar volumen"),
    )
    ticket = response.json()["data"]
    assert ticket["status"] == "Ajustando"
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(-0.5)

    actions = client.get("/tickets/ticket-bajar/actions").json()["data"]
    assert actions[0]["db_delta"] == pytest.approx(-0.5)

    for _ in range(2):
        client.post("/tickets/ticket-bajar/confirm", json={"improved": False})
    response = client.post("/tickets/ticket-bajar/confirm", json={"improved": False})
    ticket = response.json()["data"]
    assert ticket["status"] == "Escalado"
    assert "-1.5 dB" in ticket["escalation_reason"]
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(-1.5)


def test_auto_mode_disabled_mixer_is_skipped(client, test_db, simulator):
    session = test_db()
    session.add(
        DBMixer(
            id="mixer-0-off",
            name="Mesa desactivada",
            ip_address="127.0.0.1",
            port=simulator.port,
            auto_mode=False,
            bus_available=16,
            model="X32",
            step_db=0.5,
            max_attempts=3,
        )
    )
    session.commit()
    session.close()

    response = client.post("/tickets/", json=make_ticket())
    ticket = response.json()["data"]
    assert ticket["status"] == "Ajustando"
    assert ticket["mixer_id"] == "mixer-1"
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(0.5)


def test_undo_does_not_revert_technician_nudge(client, simulator):
    client.post("/tickets/", json=make_ticket())
    response = client.post(
        "/mixers/mixer-1/nudge",
        json={"channel": 1, "bus": 1, "db": 1.0, "ticket_id": "ticket-1"},
    )
    assert response.status_code == 200, response.text
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(1.5)

    response = client.post("/tickets/ticket-1/undo")
    assert response.status_code == 200, response.text
    assert fader_to_db(simulator.get_send_level(1, 1)) == pytest.approx(0.0)

    actions = client.get("/tickets/ticket-1/actions").json()["data"]
    nudge = next(action for action in actions if action["actor"] == "tecnico")
    assert nudge["reverted_at"] is None
