# Proyecto Sonido Iglesia - InEars

Sistema para bandas de iglesia: los músicos reportan incidencias de sonido desde
el móvil y el técnico las gestiona en tiempo real. Cuando el problema es de
nivel, el sistema puede **ajustar automáticamente el in-ear del músico** en una
consola Behringer X32 o Midas M32, en pasos de 0.5 dB y pidiendo confirmación.

## Estructura

```
.
├── Proyecto_sonido_iglesia/        # API FastAPI + SQLite
│   ├── main.py
│   ├── Models.py                   # esquemas Pydantic + tablas SQLAlchemy
│   ├── db.py                       # engine + ensure_schema() (migración ligera)
│   ├── mixer/                      # capa OSC
│   │   ├── osc.py                  # codificador/decodificador OSC
│   │   ├── transport.py            # UDP + escucha + consultas con respuesta
│   │   ├── x32.py                  # driver X32/M32 (tabla de direcciones)
│   │   ├── simulator.py            # X32 simulada para desarrollo/tests
│   │   ├── registry.py             # drivers reutilizables por IP:puerto
│   │   └── fader.py                # conversión fader 0..1 ↔ dB
│   ├── automation/service.py       # lazo de ajuste, reglas y seguridad
│   ├── endpoints/                  # instruments, tickets, users, mixers
│   └── tests/                      # pytest + TestClient + simulador
│
├── live-sound-incident-management/ # Frontend React + TypeScript + Vite
│   ├── components/interprete/      # incluye AutoAdjustPrompt
│   ├── components/tecnico/         # incluye MixerManager con test/nudge
│   └── context/DataContext.tsx     # cliente API + polling 5 s
│
└── docs/api-contract.md            # contrato y reglas de negocio
```

## Cómo funciona el ajuste automático

1. El músico elige `Subir volumen`, `Bajar volumen` o `No me oigo`.
2. El backend comprueba que existen:
   - mesa con `auto_mode=true`,
   - `Instrument.channel` (canal de la mesa),
   - `User.aux_bus` (bus de su in-ear).
3. Aplica **+0.5 dB** (o −0.5 dB) **solo al envío de ese canal en el bus del
   músico** (`/ch/XX/mix/YY/level`). Nunca toca el FOH ni desmutea.
4. El músico ve `Intento 1 de 3 · ¿Se oye bien?`:
   - **Sí** → ticket resuelto.
   - **No** → otro paso de 0.5 dB.
   - Tras 3 intentos sin mejora → ticket **Escalado** al técnico, con el
     resumen de lo aplicado y botón **Deshacer ajustes**.
5. Si el músico no contesta, el ticket espera (no hay timeout). Si pulsa
   **Que venga el técnico**, el ticket se escala sin deshacer lo aplicado.

El técnico solo ve el ticket en su bandeja cuando se escala (además de los
tickets `Abierto`/`Asignado` de siempre); los tickets `Ajustando` no aparecen.
Cada paso queda registrado en `mixer_actions`. Cuando el músico confirma que
ya oye bien, debe cerrar el ticket desde la pantalla de verificación.

## Instalación

### Backend

```bash
cd Proyecto_sonido_iglesia
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt  # añade pytest y httpx
```

Requisitos: Python 3.10+.

### Frontend

```bash
cd live-sound-incident-management
npm install
```

Requisitos: Node 18+. React y Tailwind están empaquetados localmente: **no se
necesita internet** para abrir la aplicación.

## Ejecutar

### 1. Simulador (desarrollo sin mesa)

```bash
cd Proyecto_sonido_iglesia
python -m mixer.simulator --port 10023
```

### 2. Backend

```bash
cd Proyecto_sonido_iglesia
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

API: `http://localhost:8000` · Documentación: `/docs` · Contrato: `/openapi.json`

`ensure_schema()` crea las tablas nuevas y añade columnas nuevas a `app.db` sin
borrar los datos existentes.

### 3. Frontend

```bash
cd live-sound-incident-management
npm run dev
```

Web: `http://localhost:3000`. En el técnico, pestaña **Mixers**: pon la IP de
la mesa (o `127.0.0.1` con el simulador), puerto `10023`, activa el modo
automático y pulsa **Probar conexión**.

En cada instrumento hay que asignar su canal (1–32) y en cada músico su bus
de in-ear (1–16). Sin esos dos valores el ticket va directo al técnico.

## Configuración

Frontend: copia `live-sound-incident-management/.env.example` a `.env` y ajusta
`VITE_API_URL`. Si no se define, se usa `http://<host-de-la-web>:8000`, que es
lo habitual cuando los músicos entran desde el móvil a la IP de LAN del
ordenador del técnico.

Backend: `DATABASE_URL` (por defecto `app.db` dentro de `Proyecto_sonido_iglesia`).

## Pruebas

```bash
cd Proyecto_sonido_iglesia
python -m pytest tests -q
```

Los tests arrancan una X32 simulada y comprueban: conversión dB, codificación
OSC, lectura/escritura con verificación, primer paso automático, confirmación,
3 intentos → escalado, deshacer, petición de técnico, envío muteado, cambio manual
detectado y problemas no automatizables.

```bash
cd live-sound-incident-management
npx tsc --noEmit && npm run build
```

## Endpoints principales

- `GET/POST/PUT /instruments`, `/tickets`, `/users`, `/mixers`
- `POST /tickets/{id}/confirm` · `/takeover` · `/undo`
- `GET /tickets/{id}/actions`
- `DELETE /mixers/{id}` elimina solo la mesa indicada.
- `POST /mixers/{id}/test` · `/nudge`
- `GET /mixers/{id}/state?channel=&bus=`
- `GET /health`

Detalles y reglas de negocio: [`docs/api-contract.md`](docs/api-contract.md).

## Estado y límites

- X32 y M32 están soportadas (mismo protocolo OSC). MR18/XR18 **no**: la rama
  `Cambios-automaticos-volumen` tiene código para MR18, pero usa otro puerto y
  otro esquema de direcciones y no está integrado.
- El backend debe estar en la misma red que la mesa para poder enviar UDP.
- El "login" sigue siendo selección de perfil, sin contraseña: en una red de
  iglesia se recomienda usarlo solo en la LAN del equipo técnico. Añadir PIN
  para el rol técnico es el siguiente paso de seguridad.
- Las peticiones HTTP de la API no están autenticadas (CORS abierto).

## Licencia

MIT. Autor: Matiarriete.
