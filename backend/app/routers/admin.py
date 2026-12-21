from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..database import get_db
from ..models import Song, StartPoint, Difficulty

router = APIRouter()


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


class SongDetail(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None
    genre: str | None
    file_path: str
    duration_sec: float | None
    start_points: list[StartPointOut] = []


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
    if payload.start_sec is not None:
        sp.start_sec = payload.start_sec
    if payload.difficulty is not None:
        sp.difficulty = payload.difficulty
    if payload.label is not None:
        sp.label = payload.label
    if payload.is_active is not None:
        sp.is_active = payload.is_active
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