"""Pruebas del canal WebSocket en tiempo real (`/ws`)."""

from conftest import make_ticket


def test_websocket_receives_ticket_created_event(client):
    with client.websocket_connect("/ws") as websocket:
        hello = websocket.receive_json()
        assert hello == {"type": "connected"}

        websocket.send_text("ping")
        assert websocket.receive_json() == {"type": "pong"}

        response = client.post("/tickets/", json=make_ticket(id="ticket-ws"))
        assert response.status_code == 200, response.text

        event = websocket.receive_json()
        assert event["type"] == "ticket.created"
        assert event["data"]["id"] == "ticket-ws"
        assert event["data"]["status"] == "Ajustando"
