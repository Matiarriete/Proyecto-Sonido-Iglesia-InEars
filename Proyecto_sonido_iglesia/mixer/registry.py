"""Registro de drivers activos, uno por (IP, puerto).

Reutilizar el driver evita crear un socket y un hilo por petición HTTP.
La configuración de la mesa puede cambiar desde la interfaz, por eso
existe `invalidate()` para reconstruir el driver cuando cambia IP/puerto.
"""

from __future__ import annotations

import threading
from typing import Optional

from .x32 import X32Driver

_lock = threading.Lock()
_drivers: dict[tuple[str, int], X32Driver] = {}


def get_driver(host: str, port: int, timeout: float = 0.6) -> X32Driver:
    key = (str(host), int(port))
    with _lock:
        driver = _drivers.get(key)
        if driver is None:
            driver = X32Driver(host, port, timeout=timeout)
            _drivers[key] = driver
        return driver


def invalidate(host: Optional[str] = None, port: Optional[int] = None) -> None:
    """Cierra y elimina los drivers que coincidan con la configuración."""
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
