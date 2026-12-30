"""Gestor de conexiones WebSocket para actualizaciones en tiempo real."""

from __future__ import annotations

from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    """Mantiene los sockets activos y difunde eventos JSON a todos los clientes."""

    def __init__(self) -> None:
        self.active: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active.discard(websocket)

    async def broadcast(self, event_type: str, data: Any) -> None:
        if not self.active:
            return
        payload = {"type": event_type, "data": data}
        stale: list[WebSocket] = []
        for websocket in list(self.active):
            try:
                await websocket.send_json(payload)
            except Exception:
                stale.append(websocket)
        for websocket in stale:
            self.active.discard(websocket)


hub = ConnectionManager()
