"""Driver OSC para Behringer XR18 y Midas MR18 (familia X-Air).

Diferencias principales frente a X32/M32:
- Puerto UDP por defecto: 10024.
- Máximo 16 canales de entrada y 6 buses auxiliares (envíos).
- Las consultas se envían SIN sufijo `?` (X-Air responde a mensajes sin argumentos).
- Las direcciones de bus usan un solo dígito (`/bus/1/mix/on`), mientras que
  los envíos usan dos (`/ch/01/mix/01/level`).
- No existe mute individual por envío `/ch/XX/mix/YY/on`: comprobamos que ni el
  canal ni el bus destino estén muteados.
"""

from __future__ import annotations

import time

from .errors import MixerError, MixerRejected
from .fader import db_to_fader, fader_to_db
from .transport import OscClient


class XAirDriver:
    """Acceso de lectura/escritura a envíos y faders de una XR18/MR18."""

    MAX_CHANNELS = 16
    MAX_BUSES = 6
    DEFAULT_PORT = 10024

    def __init__(
        self,
        host: str,
        port: int = DEFAULT_PORT,
        timeout: float = 0.6,
        client: OscClient | None = None,
    ) -> None:
        self.host = host
        self.port = int(port)
        self._client = client or OscClient(host, port, timeout=timeout)

    # ------------------------------------------------------------------
    # Direcciones OSC X-Air
    # ------------------------------------------------------------------
    @staticmethod
    def channel_fader_address(channel: int) -> str:
        return f"/ch/{channel:02d}/mix/fader"

    @staticmethod
    def channel_on_address(channel: int) -> str:
        return f"/ch/{channel:02d}/mix/on"

    @staticmethod
    def bus_fader_address(bus: int) -> str:
        return f"/bus/{bus}/mix/fader"

    @staticmethod
    def bus_on_address(bus: int) -> str:
        return f"/bus/{bus}/mix/on"

    @staticmethod
    def channel_name_address(channel: int) -> str:
        return f"/ch/{channel:02d}/config/name"

    @staticmethod
    def bus_name_address(bus: int) -> str:
        return f"/bus/{bus}/config/name"

    @staticmethod
    def send_address(channel: int, bus: int) -> str:
        return f"/ch/{channel:02d}/mix/{bus:02d}/level"

    @staticmethod
    def _validate(channel: int, bus: int | None = None) -> None:
        if not 1 <= int(channel) <= XAirDriver.MAX_CHANNELS:
            raise MixerRejected(f"Canal {channel} fuera de rango (1..16)")
        if bus is not None:
            XAirDriver._validate_bus(bus)

    @staticmethod
    def _validate_bus(bus: int) -> None:
        if not 1 <= int(bus) <= XAirDriver.MAX_BUSES:
            raise MixerRejected(f"Bus {bus} fuera de rango (1..6)")

    # ------------------------------------------------------------------
    # Lectura
    # ------------------------------------------------------------------
    def _query_one(self, address: str) -> float | int:
        # En X-Air las consultas NO llevan '?'.
        args = self._client.query(address)
        if not args:
            raise MixerRejected(f"Respuesta vacía de la mesa para {address}")
        value = args[0]
        if not isinstance(value, (int, float)):
            raise MixerRejected(
                f"Respuesta inesperada de la mesa para {address}: {value!r}"
            )
        return value

    def _query_str(self, address: str) -> str:
        # En X-Air las consultas NO llevan '?'.
        args = self._client.query(address)
        if not args:
            return ""
        value = args[0]
        return value.strip() if isinstance(value, str) else ""

    def read_channel_name(self, channel: int) -> str:
        """Nombre configurado en el canal de la XR18/MR18."""
        self._validate(channel)
        return self._query_str(self.channel_name_address(channel))

    def read_bus_name(self, bus: int) -> str:
        """Nombre configurado en el bus de la XR18/MR18."""
        self._validate_bus(bus)
        return self._query_str(self.bus_name_address(bus))

    def read_all_names(
        self, max_channels: int | None = None, max_buses: int | None = None
    ) -> dict[str, dict[int, str]]:
        """Lee todos los nombres no vacíos de canales y buses de la mesa."""
        ch_limit = min(self.MAX_CHANNELS, int(max_channels)) if max_channels else self.MAX_CHANNELS
        bus_limit = min(self.MAX_BUSES, int(max_buses)) if max_buses else self.MAX_BUSES

        channels: dict[int, str] = {}
        buses: dict[int, str] = {}

        for ch in range(1, ch_limit + 1):
            try:
                name = self.read_channel_name(ch)
            except MixerError:
                continue
            if name:
                channels[ch] = name

        for bus in range(1, bus_limit + 1):
            try:
                name = self.read_bus_name(bus)
            except MixerError:
                continue
            if name:
                buses[bus] = name

        return {"channels": channels, "buses": buses}

    def read_send(self, channel: int, bus: int) -> float:
        """Nivel actual (0..1) del envío de `channel` al bus `bus`."""
        self._validate(channel, bus)
        return float(self._query_one(self.send_address(channel, bus)))

    def read_send_db(self, channel: int, bus: int) -> float:
        return fader_to_db(self.read_send(channel, bus))

    def read_send_on(self, channel: int, bus: int) -> bool:
        """True si tanto el canal como el bus destino están activos (sin mute)."""
        self._validate(channel, bus)
        channel_on = bool(self._query_one(self.channel_on_address(channel)))
        bus_on = bool(self._query_one(self.bus_on_address(bus)))
        return channel_on and bus_on

    def read_channel_fader(self, channel: int) -> float:
        self._validate(channel)
        return float(self._query_one(self.channel_fader_address(channel)))

    def read_bus_fader(self, bus: int) -> float:
        self._validate_bus(bus)
        return float(self._query_one(self.bus_fader_address(bus)))

    # ------------------------------------------------------------------
    # Escritura
    # ------------------------------------------------------------------
    def write_send(self, channel: int, bus: int, level: float) -> None:
        self._validate(channel, bus)
        if not 0.0 <= float(level) <= 1.0:
            raise MixerRejected(f"Nivel OSC fuera de rango: {level}")
        self._client.send(self.send_address(channel, bus), float(level))

    def write_send_db(self, channel: int, bus: int, db: float) -> float:
        """Escribe un nivel en dB y devuelve el valor OSC enviado."""
        level = db_to_fader(db)
        self.write_send(channel, bus, level)
        return level

    def write_channel_fader(self, channel: int, level: float) -> None:
        self._validate(channel)
        self._client.send(self.channel_fader_address(channel), float(level))

    def write_bus_fader(self, bus: int, level: float) -> None:
        self._validate_bus(bus)
        self._client.send(self.bus_fader_address(bus), float(level))

    # ------------------------------------------------------------------
    # Comprobación de conexión
    # ------------------------------------------------------------------
    def test_connection(self) -> float:
        """Devuelve la latencia en ms, o lanza MixerError si no responde."""
        started = time.monotonic()
        try:
            self._client.query("/xinfo")
        except MixerError:
            started = time.monotonic()
            self._client.query(self.channel_fader_address(1))
        return round((time.monotonic() - started) * 1000, 1)

    def read_state(self, channel: int, bus: int) -> dict[str, float | bool]:
        """Estado de un envío, para la vista del técnico."""
        level = self.read_send(channel, bus)
        return {
            "channel": channel,
            "bus": bus,
            "level": round(level, 4),
            "db": round(fader_to_db(level), 2),
            "send_on": self.read_send_on(channel, bus),
        }

    def close(self) -> None:
        self._client.close()
