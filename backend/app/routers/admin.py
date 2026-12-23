from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..database import get_db
from ..models import Song, StartPoint, Difficulty

router = APIRouter()

AUDIO_DIR = (Path(__file__).resolve().parent.parent.parent / "public" / "audio").resolve()


class StartPointCreate(BaseModel):
    start_sec: float
    difficulty: Difficulty
    label: str | None = None


class StartPointUpdate(BaseModel):
    start_sec: float | None = None
    difficulty: Difficulty | None = None
    label: str | None = None
    is_active: bool | None = None


class StartPointOut(BaseModel):
    id: int
    song_id: int
    start_sec: float
    difficulty: str
    label: str | None
    is_active: bool

    class Config:
        from_attributes = True


class SongOut(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None
    genre: str | None
    file_path: str
    duration_sec: float | None
    start_points_count: int


class SongUpdate(BaseModel):
    title: str | None = None
    artist: str | None = None
    year: int | None = None
    genre: str | None = None


class SongDetail(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None
    genre: str | None
    file_path: str
    duration_sec: float | None
    start_points: list[StartPointOut] = []


class StartPointListItem(BaseModel):
    id: int
    song_id: int
    song_title: str
    song_artist: str
    song_year: int | None
    start_sec: float
    difficulty: str
    label: str | None
    is_active: bool


@router.get("/songs", response_model=list[SongOut])
def list_songs(needs_review: bool = False, db: Session = Depends(get_db)):
    songs = db.query(Song).order_by(Song.id).all()
    result = []
    for s in songs:
        count = db.query(StartPoint).filter(StartPoint.song_id == s.id).count()
        if needs_review and count > 0:
            continue
        result.append({
            "id": s.id,
            "title": s.title,
            "artist": s.artist,
            "year": s.year,
            "genre": s.genre,
            "file_path": s.file_path,
            "duration_sec": s.duration_sec,
            "start_points_count": count,
        })
    return result


@router.get("/songs/{song_id}", response_model=SongDetail)
def get_song(song_id: int, db: Session = Depends(get_db)):
    song = db.query(Song).filter(Song.id == song_id).first()
    if not song:
        raise HTTPException(404, "Song not found")
    return {
        "id": song.id,
        "title": song.title,
        "artist": song.artist,
        "year": song.year,
        "genre": song.genre,
        "file_path": song.file_path,
        "duration_sec": song.duration_sec,
        "start_points": song.start_points,
    }


@router.patch("/songs/{song_id}", response_model=SongDetail)
def update_song(song_id: int, payload: SongUpdate, db: Session = Depends(get_db)):
    song = db.query(Song).filter(Song.id == song_id).first()
    if not song:
        raise HTTPException(404, "Song not found")

    data = payload.model_dump(exclude_unset=True)

    if "title" in data and data["title"] and data["title"].strip():
        song.title = data["title"].strip()
    if "artist" in data and data["artist"] and data["artist"].strip():
        song.artist = data["artist"].strip()
    if "year" in data:
        song.year = data["year"]
    if "genre" in data:
        if data["genre"] is None:
            song.genre = None
        else:
            song.genre = data["genre"].strip() or None

    db.commit()
    db.refresh(song)
    return {
        "id": song.id,
        "title": song.title,
        "artist": song.artist,
        "year": song.year,
        "genre": song.genre,
        "file_path": song.file_path,
        "duration_sec": song.duration_sec,
        "start_points": song.start_points,
    }


@router.delete("/songs/{song_id}")
def delete_song(song_id: int, delete_file: bool = False, db: Session = Depends(get_db)):
    """Delete song from DB (start_points cascade-deleted).
    If delete_file=True, also removes the MP3 from public/audio/."""
    song = db.query(Song).filter(Song.id == song_id).first()
    if not song:
        raise HTTPException(404, "Song not found")

    file_path: Path | None = None
    if delete_file:
        filename = song.file_path.split("/")[-1]
        candidate = (AUDIO_DIR / filename).resolve()
        if str(candidate).startswith(str(AUDIO_DIR)):
            file_path = candidate

    db.delete(song)
    db.commit()

    deleted_file = False
    if file_path and file_path.is_file():
        try:
            file_path.unlink()
            deleted_file = True
        except Exception as e:
            print(f"[delete_song] failed to delete file: {e}")

    return {"ok": True, "deleted_file": deleted_file}


@router.post("/songs/{song_id}/start-points", response_model=StartPointOut)
def add_start_point(song_id: int, payload: StartPointCreate, db: Session = Depends(get_db)):
    song = db.query(Song).filter(Song.id == song_id).first()
    if not song:
        raise HTTPException(404, "Song not found")
    if payload.start_sec < 0:
        raise HTTPException(400, "start_sec must be >= 0")
    if song.duration_sec and payload.start_sec >= song.duration_sec:
        raise HTTPException(400, "start_sec out of range")
    sp = StartPoint(
        song_id=song_id,
        start_sec=payload.start_sec,
        difficulty=payload.difficulty,
        label=payload.label,
    )
    db.add(sp)
    db.commit()
    db.refresh(sp)
    return sp


@router.patch("/start-points/{sp_id}", response_model=StartPointOut)
def update_start_point(sp_id: int, payload: StartPointUpdate, db: Session = Depends(get_db)):
    sp = db.query(StartPoint).filter(StartPoint.id == sp_id).first()
    if not sp:
        raise HTTPException(404, "Start point not found")

    data = payload.model_dump(exclude_unset=True)

    if "start_sec" in data and data["start_sec"] is not None:
        sp.start_sec = data["start_sec"]

    if "difficulty" in data:
        val = data["difficulty"]
        if val is None:
            raise HTTPException(400, "difficulty cannot be null")
        if isinstance(val, Difficulty):
            sp.difficulty = val
        else:
            try:
                sp.difficulty = Difficulty(str(val))
            except ValueError:
                raise HTTPException(400, f"Invalid difficulty: {val}")

    if "label" in data:
        val = data["label"]
        sp.label = val if val else None

    if "is_active" in data and data["is_active"] is not None:
        sp.is_active = data["is_active"]

    db.commit()
    db.refresh(sp)
    return sp


@router.delete("/start-points/{sp_id}")
def delete_start_point(sp_id: int, db: Session = Depends(get_db)):
    sp = db.query(StartPoint).filter(StartPoint.id == sp_id).first()
    if not sp:
        raise HTTPException(404, "Start point not found")
    db.delete(sp)
    db.commit()
    return {"ok": True}


@router.get("/start-points", response_model=list[StartPointListItem])
def list_start_points(
    difficulty: str | None = None,   # easy | medium | hard
    active_only: bool = False,
    db: Session = Depends(get_db),
):
    q = db.query(StartPoint).join(Song, StartPoint.song_id == Song.id)
    if difficulty:
        try:
            q = q.filter(StartPoint.difficulty == Difficulty(difficulty))
        except ValueError:
            raise HTTPException(400, f"Invalid difficulty: {difficulty}")
    if active_only:
        q = q.filter(StartPoint.is_active == True)

    rows = q.order_by(Song.artist, Song.title, StartPoint.start_sec).all()
    return [
        {
            "id": sp.id,
            "song_id": sp.song_id,
            "song_title": sp.song.title,
            "song_artist": sp.song.artist,
            "song_year": sp.song.year,
            "start_sec": sp.start_sec,
            "difficulty": sp.difficulty.value
                if hasattr(sp.difficulty, "value") else str(sp.difficulty),
            "label": sp.label,
            "is_active": sp.is_active,
        }
        for sp in rows
    ]