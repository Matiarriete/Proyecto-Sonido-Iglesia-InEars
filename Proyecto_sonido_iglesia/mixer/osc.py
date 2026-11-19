"""Codificador/decodificador OSC mínimo para X32/M32.

La consola X32 envía y recibe **un mensaje OSC por datagrama UDP**. Solo
necesitamos tres tipos de argumentos (float, int y string), de modo que
evitamos dependencias externas y mantenemos el control total del socket,
necesario para poder hacer peticiones con respuesta (lectura de faders).

Referencia: Open Sound Control 1.0,especificación de tipos `f`, `i`, `s`.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass
from typing import Any, List


@dataclass(frozen=True)
class OscMessage:
    address: str
    args: tuple[Any, ...] = ()


def _pad(data: bytes) -> bytes:
    """Rellena con ceros hasta un múltiplo de 4 bytes (OSC blob/string)."""
    return data + b"\x00" * ((4 - len(data) % 4) % 4)


def encode_message(address: str, *args: Any) -> bytes:
    """Serializa un mensaje OSC.

    Los booleanos se codifican como los tags OSC `T`/`F` (sin payload),
    los enters como `i`, los floats como `f` y los strings como `s`.
    """
    tags = ","
    payload = bytearray()

    for value in args:
        if isinstance(value, bool):
            tags += "T" if value else "F"
        elif isinstance(value, int):
            tags += "i"
            payload += struct.pack(">i", value)
        elif isinstance(value, float):
            tags += "f"
            payload += struct.pack(">f", value)
        elif isinstance(value, str):
            tags += "s"
            payload += _pad(value.encode("utf-8") + b"\x00")
        else:
            raise TypeError(f"Tipo OSC no soportado: {type(value).__name__}")

    return (
        _pad(address.encode("utf-8") + b"\x00")
        + _pad(tags.encode("ascii") + b"\x00")
        + bytes(payload)
    )


def _read_cstring(data: bytes, offset: int) -> tuple[str, int]:
    end = data.find(b"\x00", offset)
    if end < 0:
        raise ValueError("String OSC sin terminador")
    text = data[offset:end].decode("utf-8", errors="replace")
    # El siguiente elemento empieza en el múltiplo de 4 siguiente,
    # medido desde el inicio del mensaje (offset ya es múltiplo de 4).
    next_offset = offset + ((end - offset) // 4 + 1) * 4
    return text, next_offset


def decode_message(data: bytes) -> OscMessage:
    """Decodifica un datagrama que contiene un único mensaje OSC."""
    if len(data) % 4:
        raise ValueError("Un paquete OSC debe tener longitud múltiplo de 4")

    address, offset = _read_cstring(data, 0)
    typetags, offset = _read_cstring(data, offset)
    if not typetags.startswith(","):
        raise ValueError(f"Typetag OSC inválido: {typetags!r}")

    args: List[Any] = []
    for tag in typetags[1:]:
        if tag == "i":
            args.append(struct.unpack_from(">i", data, offset)[0])
            offset += 4
        elif tag == "f":
            args.append(struct.unpack_from(">f", data, offset)[0])
            offset += 4
        elif tag == "s":
            text, offset = _read_cstring(data, offset)
            args.append(text)
        elif tag in ("T", "F"):
            args.append(tag == "T")
        elif tag == "N":
            args.append(None)
        else:
            # Tags desconocidos: no sabemos su tamaño, dejamos de leer.
            break

    return OscMessage(address=address, args=tuple(args))


def decode_packet(data: bytes) -> list[OscMessage]:
    """Decodifica un paquete OSC (mensaje simple o bundle `#bundle`)."""
    if not data.startswith(b"#bundle\x00"):
        return [decode_message(data)]

    messages: list[OscMessage] = []
    offset = 16  # "#bundle\0" (8 bytes) + timetag (8 bytes)
    while offset + 4 <= len(data):
        size = struct.unpack_from(">i", data, offset)[0]
        offset += 4
        if size <= 0 or offset + size > len(data):
            break
        messages.extend(decode_packet(data[offset:offset + size]))
        offset += size
    return messages
