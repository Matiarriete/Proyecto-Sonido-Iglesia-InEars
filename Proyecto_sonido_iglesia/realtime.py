"""Gestor de conexiones WebSocket para actualizaciones en tiempo real."""

from __future__ import annotations

from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    """Mantiene los sockets activos y difunde eventos JSON por rol."""

    def __init__(self) -> None:
        self.active: set[WebSocket] = set()
        self.technicians: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket, is_technician: bool = False) -> None:
        await websocket.accept()
        self.active.add(websocket)
        if is_technician:
            self.technicians.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active.discard(websocket)
        self.technicians.discard(websocket)

    async def _send_to(
        self, targets: set[WebSocket], event_type: str, data: Any
    ) -> None:
        if not targets:
            return
        payload = {"type": event_type, "data": data}
        stale: list[WebSocket] = []
        for websocket in list(targets):
            try:
                await websocket.send_json(payload)
            except Exception:
                stale.append(websocket)
        for websocket in stale:
            self.active.discard(websocket)
            self.technicians.discard(websocket)

    async def broadcast(self, event_type: str, data: Any) -> None:
        await self._send_to(self.active, event_type, data)

    async def broadcast_technicians(self, event_type: str, data: Any) -> None:
        await self._send_to(self.technicians, event_type, data)


hub = ConnectionManager()
