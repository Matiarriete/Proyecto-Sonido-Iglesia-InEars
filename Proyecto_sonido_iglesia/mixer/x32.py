"""Driver para Behringer X32 y Midas M32.

Ambas consolas comparten el mismo protocolo OSC; la única diferencia
relevante para este proyecto es el número de buses. Las direcciones se
mantienen aquí, en una única tabla, para que un cambio de firmware o de
modelo no obligue a tocar la lógica de automatización.

IMPORTANTE: las correcciones de in-ears se hacen siempre sobre el **envío**
de un canal a un bus (`/ch/XX/mix/YY/level`), nunca sobre el fader del canal
(`/ch/XX/mix/fader`). Así un cambio en la mezcla de un músico no afecta al
FOH ni a las mezclas de los demás.
"""

from __future__ import annotations

import time

from .errors import MixerError, MixerRejected
from .fader import db_to_fader, fader_to_db
from .transport import OscClient


class X32Driver:
    """Acceso de lectura/escritura a envíos y faders de una X32/M32."""

    MAX_CHANNELS = 32
    MAX_BUSES = 16

    def __init__(
        self,
        host: str,
        port: int = 10023,
        timeout: float = 0.6,
        client: OscClient | None = None,
    ) -> None:
        self.host = host
        self.port = int(port)
        self._client = client or OscClient(host, port, timeout=timeout)

    # ------------------------------------------------------------------
    # Direcciones OSC
    # ------------------------------------------------------------------
    @staticmethod
    def channel_fader_address(channel: int) -> str:
        return f"/ch/{channel:02d}/mix/fader"

    @staticmethod
    def bus_fader_address(bus: int) -> str:
        return f"/bus/{bus:02d}/mix/fader"

    @staticmethod
    def channel_name_address(channel: int) -> str:
        return f"/ch/{channel:02d}/config/name"

    @staticmethod
    def bus_name_address(bus: int) -> str:
        return f"/bus/{bus:02d}/config/name"

    @staticmethod
    def send_address(channel: int, bus: int) -> str:
        return f"/ch/{channel:02d}/mix/{bus:02d}/level"

    @staticmethod
    def send_on_address(channel: int, bus: int) -> str:
        return f"/ch/{channel:02d}/mix/{bus:02d}/on"

    @staticmethod
    def _validate(channel: int, bus: int | None = None) -> None:
        if not 1 <= int(channel) <= X32Driver.MAX_CHANNELS:
            raise MixerRejected(f"Canal {channel} fuera de rango (1..32)")
        if bus is not None:
            X32Driver._validate_bus(bus)

    @staticmethod
    def _validate_bus(bus: int) -> None:
        if not 1 <= int(bus) <= X32Driver.MAX_BUSES:
            raise MixerRejected(f"Bus {bus} fuera de rango (1..16)")

    # ------------------------------------------------------------------
    # Lectura
    # ------------------------------------------------------------------
    def _query_one(self, address: str) -> float | int:
        args = self._client.query(f"{address}?")
        if not args:
            raise MixerRejected(f"Respuesta vacía de la mesa para {address}")
        value = args[0]
        if not isinstance(value, (int, float)):
            raise MixerRejected(
                f"Respuesta inesperada de la mesa para {address}: {value!r}"
            )
        return value

    def _query_str(self, address: str) -> str:
        args = self._client.query(f"{address}?")
        if not args:
            return ""
        value = args[0]
        return value.strip() if isinstance(value, str) else ""

    def read_channel_name(self, channel: int) -> str:
        """Nombre configurado en el scribble strip del canal."""
        self._validate(channel)
        return self._query_str(self.channel_name_address(channel))

    def read_bus_name(self, bus: int) -> str:
        """Nombre configurado en el scribble strip del bus."""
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
        """True si el envío está activo; False si está muteado."""
        self._validate(channel, bus)
        return bool(self._query_one(self.send_on_address(channel, bus)))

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

    def write_send_on(self, channel: int, bus: int, enabled: bool) -> None:
        self._validate(channel, bus)
        # En X32: 1 = activo, 0 = muteado.
        self._client.send(self.send_on_address(channel, bus), int(bool(enabled)))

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
            self._client.query("/xinfo?")
        except MixerError:
            # Algunas versiones de firmware no responden a /xinfo?;
            # intentamos con un fader antes de declarar la mesa caída.
            started = time.monotonic()
            self._client.query(f"{self.channel_fader_address(1)}?")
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
