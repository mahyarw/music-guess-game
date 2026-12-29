import math
import random
import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import Response
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel, Field
from mutagen.mp3 import MP3

from ..database import get_db
from ..models import Song, StartPoint, Difficulty, User
from ..auth import get_current_user

router = APIRouter()

AUDIO_DIR = (Path(__file__).resolve().parent.parent.parent / "public" / "audio").resolve()

CLIP_STEPS = [0.1, 0.5, 2.0, 8.0, 15.0]
MAX_SCORE = 10000
MIN_SCORE_AT_FULL = 3500

PLAY_DURATION_OVERRIDES = {0.1: 0.3, 0.5: 0.8, 2.0: 2.5}


def play_duration(step_sec: float) -> float:
    return PLAY_DURATION_OVERRIDES.get(step_sec, step_sec)


def compute_score(clip_length: float) -> int:
    if clip_length <= 0.1:
        return MAX_SCORE
    if clip_length >= 30.0:
        return MIN_SCORE_AT_FULL
    ratio = math.log(clip_length / 0.1) / math.log(30.0 / 0.1)
    return int(round(MAX_SCORE - (MAX_SCORE - MIN_SCORE_AT_FULL) * ratio))


# ============================================================
# Artist splitting
# ============================================================
# Artists whose name contains separator-like characters and must
# NEVER be split (compared lowercase).
_KEEP_AS_ONE = {
    "tyler, the creator",
    "earth, wind & fire",
    "simon & garfunkel",
    "hall & oates",
    "ac/dc",
    "guns n' roses",
}

# Separators supported:
#   "/"   — Alireza Jj/Sijal/Sepehr Khalse/Hoomaan
#   ","   — Arman Miladi, Sepehr Khalse, Hoomaan
#   "&"   — Artist1 & Artist2
#   "feat." / "ft." / "featuring" — Artist feat. Other
_ARTIST_SPLIT_RE = re.compile(
    r'\s*(?:/|,|&|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*',
    re.IGNORECASE,
)


def split_artists(artist_str: str | None) -> list[str]:
    """Split an artist string into individual artist names.

    Handles separators: '/', ',', '&', 'feat.', 'ft.', 'featuring'.
    Strips whitespace, removes empty entries, deduplicates case-insensitively.
    """
    if not artist_str:
        return []

    stripped = artist_str.strip()
    if not stripped:
        return []

    # Keep well-known multi-word / multi-part artist names intact.
    if stripped.lower() in _KEEP_AS_ONE:
        return [stripped]

    parts = _ARTIST_SPLIT_RE.split(stripped)

    seen: set[str] = set()
    result: list[str] = []
    for p in parts:
        p = p.strip()
        if not p:
            continue
        key = p.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(p)

    return result


def is_jalali_year(y: int) -> bool:
    return 1300 <= y <= 1500


def to_gregorian_year(y: int) -> int:
    return y + 621 if is_jalali_year(y) else y


# Genre groups: canonical name → tuple of lowercase keywords that identify the group.
# Any raw genre that contains one of these keywords (substring match, lowercase)
# is mapped to the canonical name. First match wins.
_GENRE_GROUPS: list[tuple[str, tuple[str, ...]]] = [
    ("Hip-Hop & Rap", ("hip hop", "hip-hop", "hiphop", "rap")),
    ("R&B",           ("r&b", "rnb")),
    ("Electro",       ("electro", "electronic", "edm")),
    ("Films/Games",   ("films/games", "films / games", "film/game", "soundtrack", "ost")),
    ("Pop",           ("pop",)),
    ("Rock",          ("rock",)),
]


def _genre_key(g: str) -> str:
    """Normalize a raw genre string to a canonical key.
    Returns '' for empty input. Unknown genres get a title-cased fallback.
    """
    low = (g or "").strip().lower()
    if not low:
        return ""
    for canonical, keywords in _GENRE_GROUPS:
        for kw in keywords:
            if low == kw or kw in low:
                return canonical
    # Unknown genre: normalize separators and title-case
    norm = re.sub(r"[\s/\-_&+]+", " ", low).strip()
    return norm.title() if norm else ""


# Backwards-compatible alias (some code may still call canonical_genre)
def canonical_genre(g: str) -> str:
    return _genre_key(g)


def canonical_genre(g: str) -> str:
    g = g.strip()
    if not g:
        return g
    g = "/".join(p.strip() for p in g.split("/"))
    low = g.lower()
    if low in GENRE_CASING:
        return GENRE_CASING[low]
    return g.title()


def extract_cover_bytes(path: Path) -> tuple[bytes, str] | None:
    try:
        audio = MP3(str(path))
    except Exception:
        return None
    tags = audio.tags
    if tags is None:
        return None

    apic = None
    try:
        apics = tags.getall("APIC")
        if apics:
            apic = apics[0]
    except Exception:
        pass

    if apic is None:
        try:
            for k in tags.keys():
                if str(k).startswith("APIC"):
                    apic = tags[k]
                    break
        except Exception:
            pass

    if apic is None:
        return None

    return (apic.data, apic.mime or "image/jpeg")


def song_cover_bytes(song: Song) -> tuple[bytes, str] | None:
    filename = song.file_path.split("/")[-1]
    path = (AUDIO_DIR / filename).resolve()
    if not str(path).startswith(str(AUDIO_DIR)) or not path.is_file():
        return None
    return extract_cover_bytes(path)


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
    play_sec: float
    score: int


class SearchResult(BaseModel):
    id: int
    title: str
    artist: str
    year: int | None


class ArtistResult(BaseModel):
    artist: str
    song_id: int
    song_count: int


class SoloRunPayload(BaseModel):
    total_score: int = Field(ge=0)


class SoloRunOut(BaseModel):
    total_score: int
    new_total: int


@router.get("/score-table", response_model=list[ScoreStep])
def get_score_table():
    return [
        {"step_sec": s, "play_sec": play_duration(s), "score": compute_score(s)}
        for s in CLIP_STEPS
    ]


@router.get("/random-song", response_model=SongForGame)
def get_random_song(
    response: Response,
    genre: str | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    artist: str | None = None,
    difficulty: str | None = None,
    exclude_ids: str | None = Query(default=None, description="Comma-separated song IDs"),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"

    exclude_set: set[int] = set()
    # ... بقیه‌ی تابع بدون تغییر

    
    exclude_set: set[int] = set()

    if exclude_ids:
        try:
            exclude_set.update(
                int(x.strip()) for x in exclude_ids.split(",") if x.strip()
            )
        except ValueError as e:
            print(f"[random-song] exclude_ids parse error: {e}")

    q = db.query(StartPoint).join(Song).filter(StartPoint.is_active == True)

    if genre:
        target = _genre_key(genre)
        all_db_genres = [g for (g,) in db.query(Song.genre).distinct().all() if g]
        variants = [g for g in all_db_genres if _genre_key(g) == target]
        if variants:
            q = q.filter(Song.genre.in_(variants))
        else:
            q = q.filter(Song.id == -1)
        target = _norm_genre(genre)
        all_genres = [g for (g,) in db.query(Song.genre).distinct().all() if g]
        matched_genres = [g for g in all_genres if _norm_genre(g) == target]
        if matched_genres:
            q = q.filter(Song.genre.in_(matched_genres))
        else:
            q = q.filter(Song.id == -1)
    if year_from is not None:
        q = q.filter(Song.year >= to_gregorian_year(year_from))
    if year_to is not None:
        q = q.filter(Song.year <= to_gregorian_year(year_to))
    if exclude_set:
        q = q.filter(Song.id.notin_(list(exclude_set)))
    if difficulty:
        try:
            d = Difficulty(difficulty)
        except ValueError:
            raise HTTPException(400, f"Invalid difficulty: {difficulty}")
        q = q.filter(StartPoint.difficulty == d)

    if artist:
        artist_lower = artist.lower()
        candidates = q.filter(func.lower(Song.artist).like(f"%{artist_lower}%")).all()
        valid = []
        for sp in candidates:
            parts = [p.lower() for p in split_artists(sp.song.artist)]
            if artist_lower in parts:
                valid.append(sp)
        if not valid:
            raise HTTPException(404, "No song matches filters")
        sp = random.choice(valid)
    else:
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


@router.get("/search-artists", response_model=list[ArtistResult])
def search_artists(
    q: str = Query(..., min_length=1),
    limit: int = 10,
    db: Session = Depends(get_db),
):
    query_lower = q.lower()
    songs = db.query(Song.id, Song.artist).all()

    artist_song: dict[str, int] = {}
    artist_name: dict[str, str] = {}
    artist_count: dict[str, int] = {}

    for song_id, artist_str in songs:
        for a in split_artists(artist_str):
            key = a.lower()
            if query_lower in key:
                if key not in artist_song:
                    artist_song[key] = song_id
                    artist_name[key] = a
                artist_count[key] = artist_count.get(key, 0) + 1

    items = sorted(artist_count.items(), key=lambda x: (-x[1], x[0]))[:limit]
    return [
        {
            "artist": artist_name[k],
            "song_id": artist_song[k],
            "song_count": c,
        }
        for k, c in items
    ]


@router.get("/genres")
def list_genres(db: Session = Depends(get_db)):
    rows = db.query(Song.genre).all()
    seen: set[str] = set()
    for (g,) in rows:
        if not g:
            continue
        key = _genre_key(g)
        if key:
            seen.add(key)
    return sorted(seen, key=lambda x: x.lower())


@router.post("/save-solo-score", response_model=SoloRunOut)
def save_solo_score(
    payload: SoloRunPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.total_score += payload.total_score
    db.commit()
    db.refresh(current_user)
    return {"total_score": payload.total_score, "new_total": current_user.total_score}


@router.get("/cover/{song_id}")
def get_song_cover(song_id: int, db: Session = Depends(get_db)):
    song = db.query(Song).filter(Song.id == song_id).first()
    if not song:
        raise HTTPException(404, "Song not found")

    result = song_cover_bytes(song)
    if result:
        return Response(
            content=result[0],
            media_type=result[1],
            headers={"Cache-Control": "public, max-age=86400"},
        )

    my_artists = [a.lower() for a in split_artists(song.artist)]
    if my_artists:
        candidates: list[tuple[int, Song]] = []
        for other in db.query(Song).filter(Song.id != song.id).all():
            other_artists = [a.lower() for a in split_artists(other.artist)]
            if any(a in other_artists for a in my_artists):
                prio = 0 if other.artist == song.artist else 1
                candidates.append((prio, other))

        candidates.sort(key=lambda x: x[0])
        for _, other in candidates:
            result = song_cover_bytes(other)
            if result:
                return Response(
                    content=result[0],
                    media_type=result[1],
                    headers={"Cache-Control": "public, max-age=86400"},
                )

    raise HTTPException(404, "No cover found")