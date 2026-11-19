"""Conversión entre el valor OSC de un fader (0..1) y decibelios.

La X32/M32 usa una ley aproximadamente lineal por tramos:

===================  =========
Valor OSC            dB
===================  =========
0.0                  -inf
0.25                 -30 dB
0.5                  -10 dB
0.75                  0 dB
1.0                  +10 dB
===================  =========

Para `v >= 0.5`: dB = 40*v - 30. Para `v < 0.5`: dB = 80*v - 50.
Es la aproximación habitual del protocolo remoto de X32; el punto de
ganancia unitaria (0.75 -> 0 dB) y el rango superior son exactos.

Trabajar en dB es lo que permite aplicar pasos de 0.5 dB y registrar
cuánto se ha cambiado realmente un envío.
"""

from __future__ import annotations

import math

MIN_DB = -50.0
MAX_DB = 10.0
DB_EPSILON = 0.26  # margen para detectar cambios manuales / redondeo OSC


def fader_to_db(value: float) -> float:
    """Convierte un valor OSC de fader a dB."""
    value = float(value)
    if value <= 0.0:
        return -math.inf
    if value >= 0.5:
        return 40.0 * value - 30.0
    return 80.0 * value - 50.0


def db_to_fader(db: float) -> float:
    """Convierte dB a valor OSC de fader, recortando al rango útil."""
    db = float(db)
    if db <= MIN_DB:
        return 0.0
    if db >= MAX_DB:
        return 1.0
    if db >= -10.0:
        return (db + 30.0) / 40.0
    return (db + 50.0) / 80.0


def clamp_db(db: float, low: float = MIN_DB, high: float = MAX_DB) -> float:
    """Limita un valor en dB al rango permitido por la mesa."""
    return max(low, min(high, float(db)))


def format_db(db: float) -> str:
    """Representación legible para la interfaz."""
    if db == -math.inf or db <= MIN_DB:
        return "-inf dB"
    return f"{db:+.1f} dB"
