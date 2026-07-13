"""
app.py — Main entry point for Commonality Test.
FastAPI + Jinja2 templates + python-socketio (ASGI).

Run locally:
    uvicorn app:socket_app --reload --port 8000

Production (Render):
    uvicorn app:socket_app --host 0.0.0.0 --port $PORT
"""
import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from socketio import ASGIApp
from dotenv import load_dotenv

load_dotenv()

# Import the socket server AFTER dotenv so env vars are available
from game import sio, _cleanup_stale_rooms

# ── Startup / shutdown ────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_cleanup_stale_rooms())
    yield
    task.cancel()


# ── FastAPI app ───────────────────────────────────────────────────────────────
app = FastAPI(title="Commonality Test", lifespan=lifespan)

BASE_DIR = Path(__file__).parent
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

# ── HTTP routes ───────────────────────────────────────────────────────────────

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
@app.head("/", include_in_schema=False)
async def home(request: Request):
    """Home — create or join a room."""
    return templates.TemplateResponse("index.html", {"request": request})


@app.get("/room/{room_id}", response_class=HTMLResponse)
async def room_page(request: Request, room_id: str):
    """Room page — all game screens rendered via socket state."""
    return templates.TemplateResponse(
        "room.html", {"request": request, "room_id": room_id.upper()}
    )


@app.get("/api/health")
async def health():
    return {"status": "ok"}


# ── Mount socket.io on top of FastAPI ─────────────────────────────────────────
# /socket.io/* is handled by python-socketio
# everything else falls through to FastAPI
socket_app = ASGIApp(sio, other_asgi_app=app)
