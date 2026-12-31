"""Simuladores UDP/OSC de consolas X32/M32 y XR18/MR18 para desarrollo y tests.

Mantienen el estado de los faders y envíos en memoria, responden a las
consultas y aceptan escrituras. Permiten desarrollar y probar el lazo de ajuste
sin tener la consola en red.

Uso rápido:
    python -m mixer.simulator --model X32 --port 10023
    python -m mixer.simulator --model XR18 --port 10024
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
_CHANNEL_ON = re.compile(r"^/ch/(\d+)/mix/on$")
_CHANNEL_NAME = re.compile(r"^/ch/(\d+)/config/name$")
_BUS_FADER = re.compile(r"^/bus/(\d+)/mix/fader$")
_BUS_ON = re.compile(r"^/bus/(\d+)/mix/on$")
_BUS_NAME = re.compile(r"^/bus/(\d+)/config/name$")
_SEND = re.compile(r"^/ch/(\d+)/mix/(\d+)/(level|on)$")


class X32Simulator:
    """Consola falsa X32/M32 con el subconjunto OSC que usa este proyecto."""

    def __init__(self, host: str = "127.0.0.1", port: int = 0) -> None:
        self._socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._socket.bind((host, port))
        self._socket.settimeout(0.1)
        self.host, self.port = self._socket.getsockname()[:2]

        self._levels: dict[tuple[str, int, int], float | int] = {}
        self._names: dict[tuple[str, int], str] = {}
        self._lock = threading.Lock()
        self._closed = False

        # Estado inicial: envíos a 0 dB (0.75) y activos; faders a 0 dB.
        for channel in range(1, 33):
            self._levels[("channel", channel, 0)] = 0.75
            self._names[("channel", channel)] = ""
            for bus in range(1, 17):
                self._levels[("send", channel, bus)] = 0.75
                self._levels[("send_on", channel, bus)] = 1
        for bus in range(1, 17):
            self._levels[("bus", bus, 0)] = 0.75
            self._names[("bus", bus)] = ""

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

    def set_channel_name(self, channel: int, name: str) -> None:
        with self._lock:
            self._names[("channel", channel)] = str(name)

    def set_bus_name(self, bus: int, name: str) -> None:
        with self._lock:
            self._names[("bus", bus)] = str(name)

    def get_channel_name(self, channel: int) -> str:
        with self._lock:
            return self._names.get(("channel", channel), "")

    def get_bus_name(self, bus: int) -> str:
        with self._lock:
            return self._names.get(("bus", bus), "")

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

        match = _CHANNEL_NAME.match(address)
        if match:
            ch = int(match.group(1))
            if not 1 <= ch <= 32:
                return None
            with self._lock:
                if args:
                    self._names[("channel", ch)] = str(args[0])
                    return None
                return encode_message(address, self._names.get(("channel", ch), ""))

        match = _BUS_NAME.match(address)
        if match:
            bus = int(match.group(1))
            if not 1 <= bus <= 16:
                return None
            with self._lock:
                if args:
                    self._names[("bus", bus)] = str(args[0])
                    return None
                return encode_message(address, self._names.get(("bus", bus), ""))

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


class XAirSimulator:
    """Consola falsa XR18/MR18 con el subconjunto OSC de la familia X-Air."""

    MAX_CHANNELS = 16
    MAX_BUSES = 6

    def __init__(
        self, host: str = "127.0.0.1", port: int = 0, model: str = "XR18"
    ) -> None:
        self.model = model.upper()
        self._socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._socket.bind((host, port))
        self._socket.settimeout(0.1)
        self.host, self.port = self._socket.getsockname()[:2]

        self._levels: dict[tuple[str, int, int], float | int] = {}
        self._names: dict[tuple[str, int], str] = {}
        self._lock = threading.Lock()
        self._closed = False

        for channel in range(1, self.MAX_CHANNELS + 1):
            self._levels[("channel", channel, 0)] = 0.75
            self._levels[("channel_on", channel, 0)] = 1
            self._names[("channel", channel)] = ""
            for bus in range(1, self.MAX_BUSES + 1):
                self._levels[("send", channel, bus)] = 0.75
        for bus in range(1, self.MAX_BUSES + 1):
            self._levels[("bus", bus, 0)] = 0.75
            self._levels[("bus_on", bus, 0)] = 1
            self._names[("bus", bus)] = ""

        self._thread = threading.Thread(
            target=self._serve, name="xair-simulator", daemon=True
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

    def set_channel_on(self, channel: int, enabled: bool) -> None:
        with self._lock:
            self._levels[("channel_on", channel, 0)] = int(bool(enabled))

    def set_bus_on(self, bus: int, enabled: bool) -> None:
        with self._lock:
            self._levels[("bus_on", bus, 0)] = int(bool(enabled))

    def get_send_level(self, channel: int, bus: int) -> float:
        with self._lock:
            return float(self._levels[("send", channel, bus)])

    def set_channel_name(self, channel: int, name: str) -> None:
        with self._lock:
            self._names[("channel", channel)] = str(name)

    def set_bus_name(self, bus: int, name: str) -> None:
        with self._lock:
            self._names[("bus", bus)] = str(name)

    def get_channel_name(self, channel: int) -> str:
        with self._lock:
            return self._names.get(("channel", channel), "")

    def get_bus_name(self, bus: int) -> str:
        with self._lock:
            return self._names.get(("bus", bus), "")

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
            except Exception:
                continue

            for message in messages:
                try:
                    reply = self._handle(message)
                except Exception:
                    continue
                if reply is not None:
                    self._socket.sendto(reply, sender)

    def _handle(self, message: OscMessage) -> bytes | None:
        # X-Air consulta sin '?', pero no fallamos si llega sin argumentos.
        address = message.address
        args = message.args

        if address == "/xinfo":
            return encode_message("/xinfo", self.model, "1.0", "sim")

        match = _CHANNEL_NAME.match(address)
        if match:
            ch = int(match.group(1))
            if not 1 <= ch <= self.MAX_CHANNELS:
                return None
            with self._lock:
                if args:
                    self._names[("channel", ch)] = str(args[0])
                    return None
                return encode_message(address, self._names.get(("channel", ch), ""))

        match = _BUS_NAME.match(address)
        if match:
            bus = int(match.group(1))
            if not 1 <= bus <= self.MAX_BUSES:
                return None
            with self._lock:
                if args:
                    self._names[("bus", bus)] = str(args[0])
                    return None
                return encode_message(address, self._names.get(("bus", bus), ""))

        key: tuple[str, int, int] | None = None
        match = _CHANNEL_FADER.match(address)
        if match:
            ch = int(match.group(1))
            if 1 <= ch <= self.MAX_CHANNELS:
                key = ("channel", ch, 0)
        elif (match := _CHANNEL_ON.match(address)):
            ch = int(match.group(1))
            if 1 <= ch <= self.MAX_CHANNELS:
                key = ("channel_on", ch, 0)
        elif (match := _BUS_FADER.match(address)):
            bus = int(match.group(1))
            if 1 <= bus <= self.MAX_BUSES:
                key = ("bus", bus, 0)
        elif (match := _BUS_ON.match(address)):
            bus = int(match.group(1))
            if 1 <= bus <= self.MAX_BUSES:
                key = ("bus_on", bus, 0)
        elif (match := _SEND.match(address)) and match.group(3) == "level":
            ch, bus = int(match.group(1)), int(match.group(2))
            if 1 <= ch <= self.MAX_CHANNELS and 1 <= bus <= self.MAX_BUSES:
                key = ("send", ch, bus)

        if key is None:
            return None

        with self._lock:
            if args:
                value = args[0]
                if isinstance(value, (int, float)):
                    if key[0] in ("channel_on", "bus_on"):
                        self._levels[key] = int(bool(value))
                    else:
                        self._levels[key] = max(0.0, min(1.0, float(value)))
                return None

            default = 1 if key[0] in ("channel_on", "bus_on") else 0.75
            return encode_message(address, self._levels.get(key, default))


def _load_demo_names(simulator: X32Simulator | XAirSimulator) -> None:
    for ch, name in {
        1: "Guitarra",
        2: "Voz 1",
        3: "Batería",
        4: "Bajo",
        5: "Teclado",
    }.items():
        simulator.set_channel_name(ch, name)
    for bus, name in {
        1: "Matias",
        2: "Samuel",
        3: "Ana",
        4: "Carlos",
    }.items():
        simulator.set_bus_name(bus, name)


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulador OSC X32/M32/XR18/MR18")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument(
        "--model",
        default="X32",
        choices=["X32", "M32", "XR18", "MR18"],
        help="Modelo de consola a simular",
    )
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument(
        "--demo-names",
        action="store_true",
        help="Precarga nombres de ejemplo en canales y buses (Matias, Samuel, Guitarra...)",
    )
    args = parser.parse_args()

    model = args.model.upper()
    if model in ("XR18", "MR18"):
        port = args.port if args.port is not None else 10024
        simulator = XAirSimulator(args.host, port, model=model)
    else:
        port = args.port if args.port is not None else 10023
        simulator = X32Simulator(args.host, port)

    if args.demo_names:
        _load_demo_names(simulator)

    print(f"Simulador {model} escuchando en {simulator.host}:{simulator.port}")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        simulator.close()


if __name__ == "__main__":
    main()
