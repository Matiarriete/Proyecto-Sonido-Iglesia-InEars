"""Pruebas de autenticación por PIN, ocultación de PIN y auditoría."""

from conftest import make_ticket


def test_technician_login_with_valid_pin_returns_token(anon_client):
    response = anon_client.post(
        "/auth/login", json={"user_id": "user-tecnico", "pin": "1234"}
    )
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert body["token"]
    assert body["user"]["id"] == "user-tecnico"
    assert body["user"]["has_pin"] is True
    assert "pin" not in body["user"]

    me = anon_client.get(
        "/auth/me", headers={"Authorization": f"Bearer {body['token']}"}
    )
    assert me.status_code == 200
    assert me.json()["data"]["id"] == "user-tecnico"


def test_technician_login_with_wrong_pin_fails(anon_client):
    response = anon_client.post(
        "/auth/login", json={"user_id": "user-tecnico", "pin": "9999"}
    )
    assert response.status_code == 401


def test_performer_login_requires_no_pin(anon_client):
    response = anon_client.post("/auth/login", json={"user_id": "user-juan"})
    assert response.status_code == 200, response.text
    body = response.json()["data"]
    assert body["token"] is None
    assert body["user"]["id"] == "user-juan"
    assert body["user"]["has_pin"] is False
    assert "pin" not in body["user"]


def test_users_endpoint_never_exposes_pin(client):
    response = client.get("/users/")
    assert response.status_code == 200, response.text
    users = response.json()["data"]
    assert users
    for user in users:
        assert "pin" not in user
        assert isinstance(user["has_pin"], bool)


def test_protected_endpoints_reject_anonymous_requests(anon_client):
    # Crear un ticket sí está permitido para músicos.
    created = anon_client.post("/tickets/", json=make_ticket())
    assert created.status_code == 200

    assert (
        anon_client.post(
            "/mixers/",
            json={
                "id": "mixer-2",
                "name": "Extra",
                "ip_address": "127.0.0.1",
                "port": 10023,
                "auto_mode": False,
                "bus_available": 16,
                "model": "X32",
                "step_db": 0.5,
                "max_attempts": 3,
                "min_db": -50.0,
                "max_db": 10.0,
            },
        ).status_code
        == 401
    )
    assert anon_client.delete("/mixers/mixer-1").status_code == 401
    assert (
        anon_client.post(
            "/mixers/mixer-1/nudge", json={"channel": 1, "bus": 1, "db": 0.5}
        ).status_code
        == 401
    )
    assert anon_client.post("/tickets/ticket-1/undo").status_code == 401
    assert (
        anon_client.post(
            "/instruments/",
            json={"id": "inst-2", "name": "Bajo", "isActive": True, "channel": 2},
        ).status_code
        == 401
    )
    assert (
        anon_client.post(
            "/users/",
            json={"id": "user-2", "name": "Ana", "isActive": True, "role": "INTERPRETE"},
        ).status_code
        == 401
    )


def test_nudge_and_undo_record_audit_metadata(client):
    client.post("/tickets/", json=make_ticket())

    undo_res = client.post("/tickets/ticket-1/undo")
    assert undo_res.status_code == 200, undo_res.text
    reverted = undo_res.json()["actions"][0]
    assert reverted["meta_data"]["reverted_by_id"] == "user-tecnico"
    assert reverted["meta_data"]["reverted_by_name"] == "Técnico"

    nudge_res = client.post(
        "/mixers/mixer-1/nudge",
        json={"channel": 1, "bus": 1, "db": 0.5, "ticket_id": "ticket-1"},
    )
    assert nudge_res.status_code == 200, nudge_res.text
    action = nudge_res.json()["action"]
    assert action["actor"] == "tecnico"
    assert action["actor_id"] == "user-tecnico"
    assert action["meta_data"]["actor_name"] == "Técnico"
