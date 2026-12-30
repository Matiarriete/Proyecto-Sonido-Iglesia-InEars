import socket

import pytest

from conftest import make_ticket
from mixer.fader import fader_to_db
from mixer.simulator import X32Simulator
from Models import DBInstrument, DBMixer, DBUser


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


def test_connection_failure_sets_flag_creates_single_alert_and_replays_auto_tickets(
    client, test_db
):
    # Reserva un puerto UDP libre y ciérralo para simular una mesa inalcanzable.
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("127.0.0.1", 0))
    dead_port = sock.getsockname()[1]
    sock.close()

    session = test_db()
    mixer = session.get(DBMixer, "mixer-1")
    mixer.port = dead_port
    mixer.connection_alert_flag = 0
    # Canales y buses distintos para verificar cada ajuste individual al reconectar.
    session.add(
        DBInstrument(id="inst-2", name="Bajo", isActive=True, channel=2)
    )
    session.add(
        DBInstrument(id="inst-3", name="Teclado", isActive=True, channel=3)
    )
    session.add(
        DBInstrument(id="inst-4", name="Voz", isActive=True, channel=4)
    )
    session.add(
        DBUser(
            id="user-2",
            name="Ana",
            isActive=True,
            role="INTERPRETE",
            instrumentId="inst-2",
            aux_bus=2,
        )
    )
    session.add(
        DBUser(
            id="user-3",
            name="Luis",
            isActive=True,
            role="INTERPRETE",
            instrumentId="inst-3",
            aux_bus=3,
        )
    )
    session.add(
        DBUser(
            id="user-4",
            name="Sara",
            isActive=True,
            role="INTERPRETE",
            instrumentId="inst-4",
            aux_bus=4,
        )
    )
    session.commit()
    session.close()

    # 3 de subir volumen, 1 de bajar volumen y 1 no automático.
    requests = [
        make_ticket(
            id="t-up-1",
            problem="Subir volumen",
            performerId="user-juan",
            performerName="Juan",
            instrumentId="inst-guitar",
            instrumentName="Guitarra",
            createdAt=1001,
        ),
        make_ticket(
            id="t-up-2",
            problem="Subir volumen",
            performerId="user-2",
            performerName="Ana",
            instrumentId="inst-2",
            instrumentName="Bajo",
            createdAt=1002,
        ),
        make_ticket(
            id="t-up-3",
            problem="Subir volumen",
            performerId="user-3",
            performerName="Luis",
            instrumentId="inst-3",
            instrumentName="Teclado",
            createdAt=1003,
        ),
        make_ticket(
            id="t-down-1",
            problem="Bajar volumen",
            performerId="user-4",
            performerName="Sara",
            instrumentId="inst-4",
            instrumentName="Voz",
            createdAt=1004,
        ),
        make_ticket(
            id="t-fb",
            problem="Acople (feedback)",
            createdAt=1005,
        ),
    ]
    for payload in requests:
        res = client.post("/tickets/", json=payload)
        assert res.status_code == 200, res.text

    # La flag sube a 1 y solo existe UN ticket de fallo de conexión.
    mixer_state = client.get("/mixers/mixer-1").json()["data"]
    assert mixer_state["connection_alert_flag"] == 1

    all_tickets = client.get("/tickets/").json()["data"]
    conn_tickets = [
        t for t in all_tickets if t["performerId"] == "system-mixer-connection"
    ]
    assert len(conn_tickets) == 1
    conn_ticket = conn_tickets[0]
    assert conn_ticket["status"] == "Escalado"
    assert conn_ticket["mixer_id"] == "mixer-1"

    for tid in ("t-up-1", "t-up-2", "t-up-3", "t-down-1"):
        t = ticket_data(client, tid)
        assert t["status"] == "Escalado"
        assert t["auto_state"] == "waiting_connection"
    assert ticket_data(client, "t-fb")["status"] == "Abierto"

    # Si la mesa sigue caída, no se puede cerrar la alerta de conexión.
    still_down = client.put(
        f"/tickets/{conn_ticket['id']}",
        json={**conn_ticket, "status": "Resuelto"},
    )
    assert still_down.status_code == 409
    assert client.get("/mixers/mixer-1").json()["data"]["connection_alert_flag"] == 1

    # Arranca la mesa en ese puerto y resuelve el ticket de conexión.
    recovered_sim = X32Simulator(port=dead_port)
    try:
        resolved = client.put(
            f"/tickets/{conn_ticket['id']}",
            json={**conn_ticket, "status": "Resuelto"},
        )
        assert resolved.status_code == 200, resolved.text
        assert resolved.json()["data"]["status"] == "Cerrado"
        assert client.get("/mixers/mixer-1").json()["data"]["connection_alert_flag"] == 0

        for tid in ("t-up-1", "t-up-2", "t-up-3", "t-down-1"):
            t = ticket_data(client, tid)
            assert t["status"] == "Ajustando"
            assert t["auto_state"] == "adjusting"
            assert t["attempts"] == 1
            assert t["escalation_reason"] is None

        assert fader_to_db(recovered_sim.get_send_level(1, 1)) == pytest.approx(0.5)
        assert fader_to_db(recovered_sim.get_send_level(2, 2)) == pytest.approx(0.5)
        assert fader_to_db(recovered_sim.get_send_level(3, 3)) == pytest.approx(0.5)
        assert fader_to_db(recovered_sim.get_send_level(4, 4)) == pytest.approx(-0.5)
        assert ticket_data(client, "t-fb")["status"] == "Abierto"
    finally:
        recovered_sim.close()

    # Una nueva caída posterior vuelve a poner la flag en 1 y crea un nuevo ticket.
    res = client.post(
        "/tickets/",
        json=make_ticket(id="t-after-drop", problem="Subir volumen", createdAt=2000),
    )
    assert res.status_code == 200, res.text
    assert client.get("/mixers/mixer-1").json()["data"]["connection_alert_flag"] == 1
    conn_tickets_after = [
        t
        for t in client.get("/tickets/").json()["data"]
        if t["performerId"] == "system-mixer-connection"
    ]
    assert len(conn_tickets_after) == 2
