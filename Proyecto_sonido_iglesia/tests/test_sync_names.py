"""Pruebas de sincronización automática de nombres de canales y buses."""

from Models import DBMixer


def test_test_mixer_auto_syncs_bus_and_channel_names(client, simulator):
    simulator.set_bus_name(1, "Matias")
    simulator.set_bus_name(2, "Samuel")
    simulator.set_bus_name(3, "Bus 3")  # placeholder de fábrica -> ignorar
    simulator.set_bus_name(4, "Técnico")  # colisión con TECNICO -> proteger
    simulator.set_channel_name(1, "Guitarra")
    simulator.set_channel_name(2, "Voz 1")
    simulator.set_channel_name(3, "Ch 03")  # placeholder de fábrica -> ignorar

    res = client.post("/mixers/mixer-1/test")
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["ok"] is True

    sync = data["sync"]
    assert sync["channels_found"] == 2
    assert sync["buses_found"] == 2
    assert [(u["name"], u["aux_bus"]) for u in sync["users_created"]] == [
        ("Matias", 1),
        ("Samuel", 2),
    ]
    assert [(i["name"], i["channel"]) for i in sync["instruments_created"]] == [
        ("Voz 1", 2)
    ]
    # Juan tenía bus 1 y fue liberado porque Matias pasó al bus 1.
    assert any(u["name"] == "Juan" and u["previous_bus"] == 1 for u in sync["unassigned_users"])

    users = client.get("/users/").json()["data"]
    by_name = {u["name"]: u for u in users}
    assert by_name["Matias"]["aux_bus"] == 1
    assert by_name["Matias"]["role"] == "INTERPRETE"
    assert by_name["Samuel"]["aux_bus"] == 2
    assert by_name["Juan"]["aux_bus"] is None
    assert by_name["Técnico"]["role"] == "TECNICO"
    assert by_name["Técnico"]["aux_bus"] is None
    assert "Bus 3" not in by_name

    instruments = client.get("/instruments/").json()["data"]
    inst_by_name = {i["name"]: i for i in instruments}
    assert inst_by_name["Guitarra"]["channel"] == 1
    assert inst_by_name["Voz 1"]["channel"] == 2
    assert "Ch 03" not in inst_by_name


def test_sync_names_is_idempotent_and_case_insensitive(client, simulator):
    simulator.set_bus_name(1, "Matias")
    simulator.set_channel_name(1, "guitarra")  # distinto casing

    first = client.post("/mixers/mixer-1/sync-names")
    assert first.status_code == 200, first.text
    assert len(first.json()["data"]["users_created"]) == 1
    assert len(first.json()["data"]["instruments_created"]) == 0

    second = client.post("/mixers/mixer-1/sync-names")
    assert second.status_code == 200, second.text
    s2 = second.json()["data"]
    assert s2["users_created"] == []
    assert s2["users_updated"] == []
    assert s2["instruments_created"] == []
    assert s2["instruments_updated"] == []

    # Reasignar Matias al bus 2 debe actualizar el mismo usuario sin duplicarlo.
    simulator.set_bus_name(1, "")
    simulator.set_bus_name(2, "matias")
    third = client.post("/mixers/mixer-1/sync-names")
    assert third.status_code == 200, third.text
    s3 = third.json()["data"]
    assert s3["users_created"] == []
    assert [(u["name"], u["aux_bus"]) for u in s3["users_updated"]] == [("Matias", 2)]


def test_sync_names_works_with_xr18_without_question_mark(
    client, test_db, xair_simulator
):
    session = test_db()
    x32 = session.get(DBMixer, "mixer-1")
    x32.auto_mode = False
    session.commit()
    session.close()

    client.post(
        "/mixers/",
        json={
            "id": "mixer-xr18",
            "name": "XR18 Test",
            "ip_address": "127.0.0.1",
            "port": xair_simulator.port,
            "auto_mode": True,
            "bus_available": 6,
            "model": "XR18",
            "step_db": 0.5,
            "max_attempts": 3,
            "min_db": -50.0,
            "max_db": 10.0,
        },
    )

    xair_simulator.set_bus_name(1, "Matias")
    xair_simulator.set_bus_name(2, "Samuel")
    xair_simulator.set_channel_name(2, "Voz Lead")

    res = client.post("/mixers/mixer-xr18/test")
    assert res.status_code == 200, res.text
    sync = res.json()["data"]["sync"]
    assert [(u["name"], u["aux_bus"]) for u in sync["users_created"]] == [
        ("Matias", 1),
        ("Samuel", 2),
    ]
    assert [(i["name"], i["channel"]) for i in sync["instruments_created"]] == [
        ("Voz Lead", 2)
    ]


def test_sync_names_endpoint_requires_auth_and_can_be_skipped(anon_client, client, simulator):
    simulator.set_bus_name(1, "Matias")
    assert anon_client.post("/mixers/mixer-1/sync-names").status_code == 401

    res = client.post("/mixers/mixer-1/test?sync_names=false")
    assert res.status_code == 200, res.text
    assert res.json()["data"]["sync"] is None
    users = client.get("/users/").json()["data"]
    assert all(u["name"] != "Matias" for u in users)
