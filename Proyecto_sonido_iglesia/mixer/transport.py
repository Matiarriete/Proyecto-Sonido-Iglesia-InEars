"""Cliente UDP/OSC con escucha en segundo plano y consultas con respuesta.

La X32 responde a las consultas **al puerto UDP desde el que se envió**
el mensaje. Por eso nos enlazamos a un puerto efímero local y mantenemos un
hilo escuchando: sin eso solo podríamos escribir a ciegas, y no podríamos
calcular cambios relativos ("sube 0.5 dB desde donde esté ahora").
"""

from __future__ import annotations

import socket
import struct
import threading
import time
from typing import Any

from .errors import MixerTimeout
from .osc import decode_packet, encode_message


def _normalize(address: str) -> str:
    """Las respuestas pueden traer o no el sufijo '?' de consulta."""
    return address.rstrip("?")


class OscClient:
    """Cliente OSC sobre UDP, reutilizable para una mesa concreta."""

    def __init__(self, host: str, port: int, timeout: float = 0.6) -> None:
        self.host = host
        self.port = int(port)
        self.timeout = float(timeout)

        self._socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._socket.bind(("0.0.0.0", 0))
        self._socket.settimeout(0.2)
        self.local_port = self._socket.getsockname()[1]

        self._responses: dict[str, list[tuple[Any, ...]]] = {}
        self._condition = threading.Condition()
        self._closed = False
        self._thread = threading.Thread(
            target=self._listen, name=f"osc-listener-{host}:{port}", daemon=True
        )
        self._thread.start()

    # ------------------------------------------------------------------
    # API pública
    # ------------------------------------------------------------------
    def send(self, address: str, *args: Any) -> None:
        """Envía un mensaje OSC sin esperar respuesta."""
        if self._closed:
            raise RuntimeError("El cliente OSC está cerrado")
        data = encode_message(address, *args)
        self._socket.sendto(data, (self.host, self.port))

    def query(self, address: str, timeout: float | None = None) -> tuple[Any, ...]:
        """Envía una consulta y espera la respuesta de la mesa.

        `address` debe incluir el '?' cuando la consola lo requiera
        (por ejemplo `/ch/01/mix/fader?`). Se devuelven todos los
        argumentos del mensaje de respuesta.
        """
        if self._closed:
            raise RuntimeError("El cliente OSC está cerrado")
        key = _normalize(address)
        limit = self.timeout if timeout is None else timeout
        deadline = time.monotonic() + limit

        with self._condition:
            self._responses.pop(key, None)
        self.send(address)

        with self._condition:
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise MixerTimeout(
                        f"La mesa {self.host}:{self.port} no respondió a {address}"
                    )
                self._condition.wait(remaining)
                queued = self._responses.get(key)
                if queued:
                    return queued.pop(0)

    def close(self) -> None:
        """Detiene el hilo de escucha y libera el socket."""
        if self._closed:
            return
        self._closed = True
        try:
            self._socket.close()
        except OSError:
            pass

    # ------------------------------------------------------------------
    # Interno
    # ------------------------------------------------------------------
    def _listen(self) -> None:
        while not self._closed:
            try:
                data, _ = self._socket.recvfrom(65535)
            except socket.timeout:
                continue
            except (ConnectionResetError, InterruptedError):
                # En Windows, un UDP a un puerto cerrado genera ICMP Port Unreachable
                # (WSAECONNRESET) en el siguiente recvfrom; no debe matar el hilo.
                continue
            except OSError as exc:
                if not self._closed and getattr(exc, "winerror", None) == 10054:
                    continue
                break

            try:
                messages = decode_packet(data)
            except (ValueError, struct.error):
                continue

            with self._condition:
                for message in messages:
                    key = _normalize(message.address)
                    self._responses.setdefault(key, []).append(message.args)
                self._condition.notify_all()
