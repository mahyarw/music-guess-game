"""
Import songs and start_points from songs_catalog.json into the local DB.
- Songs are matched by file_path (upsert: creates if missing, updates metadata if exists).
- Start points:
    Default (replace): delete local start_points for each song, recreate from catalog.
    --merge: only add start_points that don't already exist (match by start_sec+difficulty).
"""
import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import Song, StartPoint, Difficulty  # noqa: E402

CATALOG_PATH = PROJECT_ROOT / "songs_catalog.json"


def parse_difficulty(val) -> Difficulty | None:
    try:
        return Difficulty(str(val))
    except ValueError:
        return None


def main():
    parser = argparse.ArgumentParser(description="Import songs_catalog.json into local DB")
    parser.add_argument(
        "--merge",
        action="store_true",
        help="Only add missing start points; do not delete existing local ones",
    )
    args = parser.parse_args()

    if not CATALOG_PATH.is_file():
        print(f"ERROR: {CATALOG_PATH} not found.")
        print("The catalog hasn't been exported yet (or you haven't run git pull).")
        sys.exit(1)

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    db = SessionLocal()
    try:
        songs_added = songs_updated = 0
        sp_added = sp_skipped = sp_deleted = 0

        for item in catalog.get("songs", []):
            file_path = item["file_path"]
            song = db.query(Song).filter(Song.file_path == file_path).first()

            if song:
                song.title = item.get("title", song.title)
                song.artist = item.get("artist", song.artist)
                song.year = item.get("year")
                song.genre = item.get("genre")
                song.duration_sec = item.get("duration_sec")
                songs_updated += 1
            else:
                song = Song(
                    file_path=file_path,
                    title=item.get("title") or Path(file_path).stem,
                    artist=item.get("artist") or "Unknown Artist",
                    year=item.get("year"),
                    genre=item.get("genre"),
                    duration_sec=item.get("duration_sec"),
                )
                db.add(song)
                db.flush()
                songs_added += 1

            if args.merge:
                # only add start points that don't exist yet
                for sp_data in item.get("start_points", []):
                    diff = parse_difficulty(sp_data.get("difficulty"))
                    if diff is None:
                        continue
                    start = float(sp_data.get("start_sec", 0))
                    exists = (
                        db.query(StartPoint)
                        .filter(
                            StartPoint.song_id == song.id,
                            StartPoint.difficulty == diff,
                            StartPoint.start_sec >= start - 0.011,
                            StartPoint.start_sec <= start + 0.011,
                        )
                        .first()
                    )
                    if exists:
                        sp_skipped += 1
                        continue
                    db.add(
                        StartPoint(
                            song_id=song.id,
                            start_sec=start,
                            difficulty=diff,
                            label=sp_data.get("label"),
                            is_active=sp_data.get("is_active", True),
                        )
                    )
                    sp_added += 1
            else:
                # replace: delete all local start_points for this song, then add from catalog
                existing = (
                    db.query(StartPoint)
                    .filter(StartPoint.song_id == song.id)
                    .all()
                )
                sp_deleted += len(existing)
                for sp in existing:
                    db.delete(sp)
                db.flush()

                for sp_data in item.get("start_points", []):
                    diff = parse_difficulty(sp_data.get("difficulty"))
                    if diff is None:
                        continue
                    db.add(
                        StartPoint(
                            song_id=song.id,
                            start_sec=float(sp_data.get("start_sec", 0)),
                            difficulty=diff,
                            label=sp_data.get("label"),
                            is_active=sp_data.get("is_active", True),
                        )
                    )
                    sp_added += 1

            db.commit()

        print(f"✓ Songs: {songs_added} added, {songs_updated} updated")
        if args.merge:
            print(f"✓ Start points: {sp_added} added, {sp_skipped} skipped (merge mode)")
        else:
            print(f"✓ Start points: {sp_added} added, {sp_deleted} replaced")
        print("\nNote: MP3 files are NOT synced. To hear audio you need the actual files in backend/public/audio/")
    finally:
        db.close()


if __name__ == "__main__":
    main()