"""Registro de drivers activos, uno por (IP, puerto, familia de consola).

Reutilizar el driver evita crear un socket y un hilo por petición HTTP.
La configuración de la mesa puede cambiar desde la interfaz, por eso
existe `invalidate()` para reconstruir el driver cuando cambia IP/puerto/modelo.
"""

from __future__ import annotations

import threading
from typing import Optional, Union

from .x32 import X32Driver
from .xair import XAirDriver

MixerDriver = Union[X32Driver, XAirDriver]

XAIR_MODELS = {"XR18", "MR18"}

_lock = threading.Lock()
_drivers: dict[tuple[str, int, str], MixerDriver] = {}


def model_family(model: Optional[str]) -> str:
    """Devuelve 'xair' para XR18/MR18 y 'x32' para X32/M32."""
    normalized = (model or "X32").strip().upper()
    return "xair" if normalized in XAIR_MODELS else "x32"


def get_driver(
    host: str, port: int, model: str = "X32", timeout: float = 0.6
) -> MixerDriver:
    family = model_family(model)
    key = (str(host), int(port), family)
    with _lock:
        driver = _drivers.get(key)
        if driver is None:
            if family == "xair":
                driver = XAirDriver(host, port, timeout=timeout)
            else:
                driver = X32Driver(host, port, timeout=timeout)
            _drivers[key] = driver
        return driver


def invalidate(host: Optional[str] = None, port: Optional[int] = None) -> None:
    """Cierra y elimina los drivers que coincidan con IP/puerto (cualquier familia)."""
    with _lock:
        keys = [
            key
            for key in _drivers
            if (host is None or key[0] == str(host))
            and (port is None or key[1] == int(port))
        ]
        for key in keys:
            _drivers.pop(key).close()


def close_all() -> None:
    with _lock:
        for driver in _drivers.values():
            driver.close()
        _drivers.clear()
