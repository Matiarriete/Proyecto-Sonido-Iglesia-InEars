from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import Responses
from db import ensure_schema
from endpoints.auth import router as auth_router
from endpoints.instruments import router as instrument_router
from endpoints.mixers import router as mixer_router
from endpoints.tickets import router as ticket_router
from endpoints.users import router as user_router
from mixer.errors import MixerError
from realtime import hub

app = FastAPI(
    title="Sonido Iglesia InEars API",
    description="Gestión de incidencias de sonido y ajuste automático de in-ears en X32/M32/XR18/MR18.",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Crea tablas nuevas y añade columnas nuevas a una BD ya existente.
ensure_schema()

app.include_router(auth_router)
app.include_router(instrument_router)
app.include_router(ticket_router)
app.include_router(user_router)
app.include_router(mixer_router)


@app.exception_handler(MixerError)
async def mixer_error_handler(request: Request, error: MixerError):
    return JSONResponse(status_code=503, content={"detail": str(error)})


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await hub.connect(websocket)
    try:
        await websocket.send_json({"type": "connected"})
        while True:
            message = await websocket.receive_text()
            if message == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        hub.disconnect(websocket)
    except Exception:
        hub.disconnect(websocket)


@app.get("/health", tags=["system"])
async def health():
    return Responses.set_response_unique({"status": "ok"})
