from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from .database import Base, engine
from . import models  # noqa: register models
from .routers import admin, game


Base.metadata.create_all(bind=engine)

APP_DIR = Path(__file__).parent
AUDIO_DIR = APP_DIR.parent / "public" / "audio"
ADMIN_DIR = APP_DIR / "static" / "admin"

app = FastAPI(title="Music Guess Game")

# Serve audio files at /audio/<filename>
app.mount("/audio", StaticFiles(directory=AUDIO_DIR), name="audio")

# Admin API
app.include_router(admin.router, prefix="/api/admin")

app.include_router(game.router, prefix="/api/game")


@app.get("/")
async def root():
    return {"message": "Music Guess Game API", "docs": "/docs"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/admin")
async def admin_index():
    return FileResponse(ADMIN_DIR / "index.html")


@app.get("/admin/song")
async def admin_song():
    return FileResponse(ADMIN_DIR / "song.html")