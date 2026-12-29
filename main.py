from pathlib import Path
import os

from fastapi import FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse

from .database import Base, engine
from . import models  # noqa: register models
from .routers import admin, game, auth

Base.metadata.create_all(bind=engine)

APP_DIR = Path(__file__).parent
AUDIO_DIR = (APP_DIR.parent / "public" / "audio").resolve()
ADMIN_DIR = APP_DIR / "static" / "admin"

app = FastAPI(title="Music Guess Game")


# ---- Audio streaming with Range support ----
def iter_file(path: Path, start: int, length: int, chunk_size: int = 1024 * 1024):
    with open(path, "rb") as f:
        f.seek(start)
        remaining = length
        while remaining > 0:
            data = f.read(min(chunk_size, remaining))
            if not data:
                break
            yield data
            remaining -= len(data)


@app.get("/audio/{filename}")
async def stream_audio(filename: str, request: Request):
    file_path = (AUDIO_DIR / filename).resolve()

    if not str(file_path).startswith(str(AUDIO_DIR)) or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")

    file_size = os.path.getsize(file_path)
    range_header = request.headers.get("Range")

    if not range_header:
        return StreamingResponse(
            iter_file(file_path, 0, file_size),
            media_type="audio/mpeg",
            headers={"Accept-Ranges": "bytes", "Content-Length": str(file_size)},
        )

    try:
        spec = range_header.replace("bytes=", "").split(",")[0]
        start_s, end_s = spec.split("-")
        if start_s == "":
            suffix_len = int(end_s)
            start = max(0, file_size - suffix_len)
            end = file_size - 1
        else:
            start = int(start_s)
            end = int(end_s) if end_s else file_size - 1
        end = min(end, file_size - 1)
        if start > end or start >= file_size:
            raise ValueError
    except Exception:
        raise HTTPException(status_code=416, detail="Invalid Range")

    length = end - start + 1
    return StreamingResponse(
        iter_file(file_path, start, length),
        status_code=206,
        media_type="audio/mpeg",
        headers={
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(length),
        },
    )


# ---- Routers ----
app.include_router(admin.router, prefix="/api/admin")
app.include_router(game.router, prefix="/api/game")
app.include_router(auth.router, prefix="/api/auth")


# ---- Basic pages ----
@app.get("/")
async def root():
    return {"message": "Music Guess Game API", "docs": "/docs"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/admin")
async def admin_index():
    return FileResponse(
        ADMIN_DIR / "index.html",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
    )


@app.get("/admin/song")
async def admin_song():
    return FileResponse(
        ADMIN_DIR / "song.html",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
    )