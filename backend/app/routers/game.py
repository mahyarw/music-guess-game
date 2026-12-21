import math
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel

from ..database import get_db
from ..models import Song, StartPoint, Difficulty

router = APIRouter()

# ---- Scoring ----
# Pishnahad: log-based, monotonic decreasing as clip length grows
CLIP_STEPS = [0.1, 0.5, 1.0, 3.0, 5.0, 10.0, 20.0]
MAX_SCORE = 10000
MIN_SCORE_AT_FULL = 3500
WRONG_GUESS_PENALTY = 500


def compute_score(clip_length: float) -> int:
    if clip_length <= 0.1:
        return MAX_SCORE
    if clip_length >= 30.0:
        return MIN_SCORE_AT_FULL
    ratio = math.log(clip_length / 0.1) / math.log(30.0 / 0.1)
    return int(round(MAX_SCORE - (MAX_SCORE - MIN_SCORE_AT_FULL) * ratio))


# ---- Schemas ----
class StartPointForGame(BaseModel):
    id: int
    start_sec: float
    difficulty: str
    label: str | None


class SongForGame(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None
    genre: str | None
    file_path: str
    duration_sec: float | None
    start_point: StartPointForGame


class ScoreStep(BaseModel):
    step_sec: float
    score: int


class SearchResult(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None


# ---- Endpoints ----
@router.get("/score-table", response_model=list[ScoreStep])
def get_score_table():
    return [{"step_sec": s, "score": compute_score(s)} for s in CLIP_STEPS]


@router.get("/random-song", response_model=SongForGame)
def get_random_song(
    genre: str | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    artist: str | None = None,
    difficulty: str | None = None,
    db: Session = Depends(get_db),
):
    q = db.query(StartPoint).join(Song).filter(StartPoint.is_active == True)
    if genre:
        q = q.filter(func.lower(Song.genre) == genre.lower())
    if year_from:
        q = q.filter(Song.year >= year_from)
    if year_to:
        q = q.filter(Song.year <= year_to)
    if artist:
        q = q.filter(func.lower(Song.artist).contains(artist.lower()))
    if difficulty:
        try:
            d = Difficulty(difficulty)
        except ValueError:
            raise HTTPException(400, f"Invalid difficulty: {difficulty}")
        q = q.filter(StartPoint.difficulty == d)

    sp = q.order_by(func.random()).first()
    if not sp:
        raise HTTPException(404, "No song matches filters")

    song = sp.song
    return {
        "id": song.id,
        "title": song.title,
        "artist": song.artist,
        "year": song.year,
        "genre": song.genre,
        "file_path": song.file_path,
        "duration_sec": song.duration_sec,
        "start_point": {
            "id": sp.id,
            "start_sec": sp.start_sec,
            "difficulty": sp.difficulty.value,
            "label": sp.label,
        },
    }


@router.get("/search-songs", response_model=list[SearchResult])
def search_songs(
    q: str = Query(..., min_length=1),
    limit: int = 10,
    db: Session = Depends(get_db),
):
    like = f"%{q.lower()}%"
    rows = (
        db.query(Song)
        .filter(
            func.lower(Song.title).like(like) | func.lower(Song.artist).like(like)
        )
        .limit(limit)
        .all()
    )
    return [
        {"id": s.id, "title": s.title, "artist": s.artist, "year": s.year}
        for s in rows
    ]


@router.get("/genres")
def list_genres(db: Session = Depends(get_db)):
    rows = db.query(Song.genre).distinct().all()
    return [r[0] for r in rows if r[0]]