"""Simulador UDP/OSC de una X32 para desarrollo y tests.

Mantiene el estado de los faders y envíos en memoria, responde a las
consultas (mensajes terminados en `?` o sin argumentos) y acepta escrituras.
Permite desarrollar y probar el lazo de ajuste sin tener la consola en red.

Uso rápido:
    python -m mixer.simulator --port 10023
"""

from __future__ import annotations

import argparse
import re
import socket
import threading
import time

from .fader import db_to_fader
from .osc import OscMessage, decode_packet, encode_message

_CHANNEL_FADER = re.compile(r"^/ch/(\d+)/mix/fader$")
_BUS_FADER = re.compile(r"^/bus/(\d+)/mix/fader$")
_SEND = re.compile(r"^/ch/(\d+)/mix/(\d+)/(level|on)$")


class X32Simulator:
    """Consola falsa con el subconjunto OSC que usa este proyecto."""

    def __init__(self, host: str = "127.0.0.1", port: int = 0) -> None:
        self._socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._socket.bind((host, port))
        self._socket.settimeout(0.1)
        self.host, self.port = self._socket.getsockname()[:2]

        self._levels: dict[tuple[str, int, int], float | int] = {}
        self._lock = threading.Lock()
        self._closed = False

        # Estado inicial: envíos a 0 dB (0.75) y activos; faders a 0 dB.
        for channel in range(1, 33):
            self._levels[("channel", channel, 0)] = 0.75
            for bus in range(1, 17):
                self._levels[("send", channel, bus)] = 0.75
                self._levels[("send_on", channel, bus)] = 1
        for bus in range(1, 17):
            self._levels[("bus", bus, 0)] = 0.75

        self._thread = threading.Thread(
            target=self._serve, name="x32-simulator", daemon=True
        )
        self._thread.start()

    # ------------------------------------------------------------------
    # Helpers para tests / demo
    # ------------------------------------------------------------------
    def set_send_db(self, channel: int, bus: int, db: float) -> None:
        with self._lock:
            self._levels[("send", channel, bus)] = db_to_fader(db)

    def set_send_level(self, channel: int, bus: int, level: float) -> None:
        with self._lock:
            self._levels[("send", channel, bus)] = float(level)

    def set_send_on(self, channel: int, bus: int, enabled: bool) -> None:
        with self._lock:
            self._levels[("send_on", channel, bus)] = int(bool(enabled))

    def get_send_level(self, channel: int, bus: int) -> float:
        with self._lock:
            return float(self._levels[("send", channel, bus)])

    def close(self) -> None:
        self._closed = True
        try:
            self._socket.close()
        except OSError:
            pass

    # ------------------------------------------------------------------
    # Servidor
    # ------------------------------------------------------------------
    def _serve(self) -> None:
        while not self._closed:
            try:
                data, sender = self._socket.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break

            try:
                messages = decode_packet(data)
            except Exception:  # un datagrama malformado no detiene el simulador
                continue

            for message in messages:
                try:
                    reply = self._handle(message)
                except Exception:
                    continue
                if reply is not None:
                    self._socket.sendto(reply, sender)

    def _handle(self, message: OscMessage) -> bytes | None:
        address = message.address.rstrip("?")
        args = message.args

        if address == "/xinfo":
            return encode_message("/xinfo", "X32", "1.0", "sim")

        match = _CHANNEL_FADER.match(address)
        if match:
            key = ("channel", int(match.group(1)), 0)
        else:
            match = _BUS_FADER.match(address)
            if match:
                key = ("bus", int(match.group(1)), 0)
            else:
                match = _SEND.match(address)
                if not match:
                    return None
                channel, bus = int(match.group(1)), int(match.group(2))
                key = ("send_on" if match.group(3) == "on" else "send", channel, bus)

        with self._lock:
            if args:
                # La X32 real no confirma las escrituras: solo responde a
                # consultas. Responder aquí dejaría ecos obsoletos en el
                # cliente y mezclaría valores al hacer read-back.
                value = args[0]
                if isinstance(value, (int, float)):
                    new_value = float(value)
                    if key[0] == "send_on":
                        new_value = int(bool(value))
                    elif key[0] in ("send", "channel", "bus"):
                        new_value = max(0.0, min(1.0, new_value))
                    self._levels[key] = new_value
                return None

            return encode_message(address, self._levels.get(key, 0.75))


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulador X32 por UDP/OSC")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=10023)
    args = parser.parse_args()

    simulator = X32Simulator(args.host, args.port)
    print(f"Simulador X32 escuchando en {simulator.host}:{simulator.port}")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        simulator.close()


if __name__ == "__main__":
    main()
