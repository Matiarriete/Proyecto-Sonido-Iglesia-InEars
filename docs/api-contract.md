# Contrato API (resumen)

La especificación completa y actualizada se genera automáticamente en
`/openapi.json` (y la UI interactiva en `/docs`). Este documento recoge las
reglas de negocio que no se deducen del esquema.

## Formato de respuesta

Todos los listados devuelven `{ "data": [...], "count": n }` y las operaciones
sobre un único recurso `{ "data": {...}, "count": 1 }`.

## Estados del ticket

| Estado | Significado |
|---|---|
| `Abierto` | Ticket sin tratar. Puede entrar en el lazo automático al crearse. |
| `Ajustando` | El sistema aplicó un paso de 0.5 dB y espera la respuesta del músico. No avisa al técnico. |
| `Resuelto` | El músico confirmó que se oyó bien (o el técnico marcó la resolución). |
| `Escalado` | Agotados los intentos, bloqueo de seguridad o petición del músico. Aviso al técnico. |
| `Asignado` | El técnico tomó el ticket. |
| `Cerrado` | Confirmado y cerrado por el músico. |

## Lazo automático

`auto_state`: `none | adjusting | resolved | escalated | disabled`.

1. `POST /tickets/` crea el ticket. Si el problema es `Subir volumen`,
   `Bajar volumen` o `No me oigo`, hay mesa con `auto_mode=true` y existen
   `Instrument.channel` y `User.aux_bus`, se aplica un paso de `step_db` dB.
2. `POST /tickets/{id}/confirm {"improved": bool}`:
   - `true` → `Resuelto`.
   - `false` → nuevo paso, salvo que ya se alcanzara `max_attempts`;
     en ese caso → `Escalado`.
3. `POST /tickets/{id}/takeover` lo usa el músico para pedir al técnico:
   escala el ticket sin revertir lo ya aplicado.
4. `POST /tickets/{id}/undo` revierte todos los pasos en orden inverso.
5. `GET /tickets/{id}/actions` devuelve la auditoría (antes/después, dB,
   intento, actor y momento).

El lazo **no tiene timeout**: el ticket espera a que el músico conteste.
Cada paso se dispara desde `/confirm`, no desde un temporizador, por lo que
sobrevive a un reinicio del backend.

## Seguridad del ajuste

- Solo se escribe `/ch/{ch}/mix/{bus}/level` (envío al bus del músico).
  Nunca se toca el fader del canal ni el FOH.
- No se desmutea un envío; si está muteado se escala.
- Se lee el valor actual antes de cada paso, se comprueba que no haya
  cambiado a mano desde el último paso y se vuelve a leer después de escribir.
- Se aplica `clamp` a `[min_db, max_db]`; al llegar al límite se escala.
- `Acople (feedback)`, `Sonido cortado` y ajustes de EQ/FX nunca se automatizan.

## Mesa

- `DELETE /mixers/{id}` elimina solo esa mesa y cierra su driver OSC; las
  demás mesas quedan intactas. Es la acción del botón «Eliminar mesa
  seleccionada».
- `POST /mixers/{id}/test` comprueba la conexión OSC y devuelve latencia.
- `GET /mixers/{id}/state?channel=1&bus=1` lee nivel, dB y estado del envío.
- `POST /mixers/{id}/nudge {"channel":1,"bus":1,"db":0.5}` aplica un ajuste
  manual del técnico, también auditado.
- X32 y M32 comparten el protocolo OSC (UDP 10023 por defecto).
  MR18/XR18 usan otro protocolo y **no** están soportados todavía.
