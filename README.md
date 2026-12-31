# Proyecto Sonido Iglesia - InEars

Sistema para bandas de iglesia: los músicos reportan incidencias de sonido desde
el móvil y el técnico las gestiona **en tiempo real mediante WebSockets**.
Cuando el problema es de nivel, el sistema puede **ajustar automáticamente el
in-ear del músico** en consolas **Behringer X32 / Midas M32** y **Behringer XR18
/ Midas MR18 (X-Air)**, en pasos de 0.5 dB y pidiendo confirmación.

## Mejoras incluidas

- **Autenticación por PIN para técnicos y auditoría**:
  - Los PIN se almacenan con PBKDF2-HMAC-SHA256 (salt aleatorio) y los tokens
    de sesión van firmados con HMAC-SHA256 (`AUTH_SECRET` o `.auth_secret`).
  - La API nunca expone el campo `pin`; devuelve `has_pin: boolean`.
  - Usuario administrador inicial creado automáticamente al arrancar:
    **`admin`** con PIN **`1234`** (conviene cambiarlo en la pestaña *Usuarios*).
  - Las acciones críticas (`POST/PUT /users`, `POST/PUT /instruments`,
    `/mixers/*` y `POST /tickets/{id}/undo`) exigen sesión de técnico y
    registran `actor_id` y `meta_data` en `mixer_actions`.
- **Tiempo real con WebSockets (`WS /ws`) y alertas instantáneas**:
  - Reconexión automática con backoff exponencial, ping cada 25 s y polling de
    respaldo (30 s con WS activo, 5 s si se pierde la conexión).
  - Avisos visuales (toast y contador en *Bandeja*) y alertas sonoras offline
    generadas con Web Audio API (activables/silenciables).
- **Experiencia móvil en escenario y PWA**:
  - Interfaz 100 % en español, pestañas con scroll horizontal en móvil y
    preselección automática del instrumento del músico al reportar.
  - **Modo escenario** de alto contraste sobre fondo negro OLED (persistido en
    `localStorage`).
  - **PWA instalable** (`manifest.webmanifest`, iconos SVG/PNG y `sw.js` que no
    cachea peticiones de la API).
- **Soporte multi-consola X32 / M32 / XR18 / MR18**:
  - X32 / M32: hasta 32 canales, 16 buses, puerto UDP `10023`.
  - XR18 / MR18 (X-Air): hasta 16 canales, 6 buses, puerto UDP `10024`
    (comprueba mute tanto del canal como del bus destino).

## Estructura

```
.
├── Proyecto_sonido_iglesia/        # API FastAPI + SQLite
│   ├── main.py                     # routers REST + WS /ws
│   ├── auth.py                     # PBKDF2 PIN + tokens HMAC
│   ├── realtime.py                 # gestor de conexiones WebSocket
│   ├── Models.py                   # esquemas Pydantic + tablas SQLAlchemy
│   ├── db.py                       # engine + ensure_schema() (migración ligera)
│   ├── mixer/                      # capa OSC
│   │   ├── osc.py                  # codificador/decodificador OSC
│   │   ├── transport.py            # UDP + escucha + consultas con respuesta
│   │   ├── x32.py                  # driver X32/M32
│   │   ├── xair.py                 # driver XR18/MR18 (X-Air)
│   │   ├── simulator.py            # simuladores X32/XR18 para desarrollo/tests
│   │   ├── registry.py             # drivers reutilizables por (IP, puerto, familia)
│   │   └── fader.py                # conversión fader 0..1 ↔ dB
│   ├── automation/service.py       # lazo de ajuste, reglas, seguridad y auditoría
│   ├── endpoints/                  # auth, instruments, tickets, users, mixers
│   └── tests/                      # pytest + TestClient + simuladores
│
├── live-sound-incident-management/ # Frontend React + TypeScript + Vite + PWA
│   ├── public/                     # manifest.webmanifest, sw.js, iconos
│   ├── utils/alertSound.ts         # alertas sonoras Web Audio (offline)
│   ├── components/auth/            # selección de perfil + modal de PIN
│   ├── components/interprete/      # formulario móvil + AutoAdjustPrompt
│   ├── components/tecnico/         # Bandeja, Historial, Mesas, Usuarios, Instrumentos
│   └── context/                    # AuthContext (PIN/JWT local) + DataContext (WS + API)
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
   - En X32/M32 comprueba `/ch/XX/mix/YY/on`.
   - En XR18/MR18 comprueba `/ch/XX/mix/on` y `/bus/Y/mix/on`.
4. El músico ve `Intento 1 de 3 · ¿Se oye bien?`:
   - **Sí** → ticket resuelto.
   - **No** → otro paso de 0.5 dB.
   - Tras 3 intentos sin mejora → ticket **Escalado** al técnico (con alerta
     instantánea por WebSocket), resumen de lo aplicado y botón **Deshacer ajustes**.
5. Si el músico no contesta, el ticket espera (no hay timeout). Si pulsa
   **Que venga el técnico**, el ticket se escala sin deshacer lo aplicado.

El técnico solo ve el ticket en su bandeja cuando se escala (además de los
tickets `Abierto`/`Asignado` de siempre); los tickets `Ajustando` no aparecen.
Cada paso queda registrado en `mixer_actions`.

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
# X32 / M32 (puerto 10023) con nombres de ejemplo (Matias, Samuel, Guitarra...)
python -m mixer.simulator --model X32 --port 10023 --demo-names

# XR18 / MR18 (puerto 10024)
python -m mixer.simulator --model XR18 --port 10024 --demo-names
```

### 2. Backend

```bash
cd Proyecto_sonido_iglesia
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

API: `http://localhost:8000` · WebSocket: `ws://localhost:8000/ws` · Docs: `/docs`

`ensure_schema()` crea las tablas nuevas, añade columnas nuevas a `app.db` sin
borrar los datos existentes y garantiza la existencia del técnico `admin`
(PIN inicial `1234`).

### 3. Frontend

```bash
cd live-sound-incident-management
npm run dev
```

Web: `http://localhost:3000`. Entra como **`admin`** con el PIN **`1234`**, ve a
la pestaña **Mesas**, configura la IP/puerto/modelo (`X32`, `M32`, `XR18` o
`MR18`), activa el modo automático y pulsa **Probar conexión**.

## Configuración

- Frontend: `live-sound-incident-management/.env` con `VITE_API_URL`. Si no se
  define, usa `http://<host-de-la-web>:8000` (ideal para móviles en la LAN).
- Backend:
  - `DATABASE_URL` (por defecto `Proyecto_sonido_iglesia/app.db`).
  - `AUTH_SECRET` (opcional; si no se define, se genera y guarda en `.auth_secret`).

## Pruebas

```bash
cd Proyecto_sonido_iglesia
python -m pytest tests -q
```

Los tests arrancan simuladores X32 y XR18 y comprueban: conversión dB,
codificación OSC, lectura/escritura con verificación, lazo automático completo,
seguridad ante envíos/canales/buses muteados, autenticación por PIN, ocultación
de `pin`, protección de endpoints de técnico, auditoría y difusión WebSocket.

```bash
cd live-sound-incident-management
npx tsc --noEmit && npm run build
```

## Endpoints principales

- `POST /auth/login` · `GET /auth/me`
- `WS /ws` (eventos `ticket.created`, `ticket.updated`, `instrument.updated`,
  `user.updated`, `mixer.updated`, `mixer.deleted`)
- `GET/POST/PUT /instruments`, `/tickets`, `/users`, `/mixers`
- `POST /tickets/{id}/confirm` · `/takeover` · `/undo`
- `GET /tickets/{id}/actions`
- `DELETE /mixers/{id}` elimina solo la mesa indicada.
- `POST /mixers/{id}/test` (sincroniza nombres automáticamente salvo `?sync_names=false`) · `/sync-names` · `/nudge`
- `GET /mixers/{id}/state?channel=&bus=`
- `GET /health`

Detalles y reglas de negocio: [`docs/api-contract.md`](docs/api-contract.md).

## Estado y límites

- X32, M32, XR18 y MR18 están soportadas.
- El backend debe estar en la misma red que la mesa para poder enviar UDP.
- La instalación PWA y Service Worker requieren HTTPS o `localhost` en navegadores
  móviles (en HTTP plano de LAN la web funciona igualmente sin caché SW).
- El rol músico (`INTERPRETE`) sigue siendo selección de perfil sin contraseña
  para agilizar su uso en escenario; se recomienda usar el sistema en la LAN
  interna de la iglesia.

## Licencia

MIT. Autor: Matiarriete.
