"""Borrado de la mesa seleccionada, sin afectar a las demás."""


def make_mixer(mixer_id: str, name: str) -> dict:
    return {
        "id": mixer_id,
        "name": name,
        "ip_address": "127.0.0.1",
        "port": 10023,
        "auto_mode": False,
        "bus_available": 16,
        "model": "X32",
        "step_db": 0.5,
        "max_attempts": 3,
        "min_db": -50.0,
        "max_db": 10.0,
    }


def test_delete_only_selected_mixer(client):
    created = client.post("/mixers/", json=make_mixer("mixer-2", "Segunda mesa"))
    assert created.status_code == 200, created.text
    assert len(client.get("/mixers/").json()["data"]) == 2

    response = client.delete("/mixers/mixer-1")
    assert response.status_code == 200, response.text
    assert response.json()["data"]["id"] == "mixer-1"

    remaining = client.get("/mixers/").json()["data"]
    assert [item["id"] for item in remaining] == ["mixer-2"]
    assert client.get("/mixers/mixer-1").status_code == 404
    assert client.delete("/mixers/mixer-1").status_code == 404
