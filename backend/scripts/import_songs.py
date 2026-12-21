"""
Import MP3 files from backend/public/audio into the songs table.

Usage:
    python scripts/import_songs.py
    python scripts/import_songs.py --folder public/audio

Reads ID3 metadata (title, artist, year, genre, duration) using mutagen.
Skips files already in the database (by file_path).
"""
import argparse
import sys
from pathlib import Path

from mutagen.mp3 import MP3
from mutagen.easyid3 import EasyID3
from mutagen import MutagenError

# Make sure we can import from app/ when running as a script
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import Song  # noqa: E402


def read_metadata(mp3_path: Path) -> dict:
    """Extract metadata from an MP3 file. Returns dict with title, artist, year, genre, duration_sec."""
    result = {
        "title": None,
        "artist": None,
        "year": None,
        "genre": None,
        "duration_sec": None,
    }

    # Duration
    try:
        audio = MP3(str(mp3_path))
        result["duration_sec"] = round(audio.info.length, 2)
    except MutagenError as e:
        print(f"  [warn] could not read duration: {e}")

    # ID3 tags
    try:
        tags = EasyID3(str(mp3_path))
        result["title"] = (tags.get("title") or [None])[0]
        result["artist"] = (tags.get("artist") or [None])[0]
        result["genre"] = (tags.get("genre") or [None])[0]

        date = (tags.get("date") or [None])[0]
        if date:
            # date could be "2020", "2020-05-01", etc. Extract first 4 digits.
            year_str = str(date)[:4]
            if year_str.isdigit():
                result["year"] = int(year_str)
    except MutagenError as e:
        print(f"  [warn] could not read ID3 tags: {e}")

    return result


def main():
    parser = argparse.ArgumentParser(description="Import MP3 files into the songs table.")
    parser.add_argument(
        "--folder",
        default="public/audio",
        help="Folder containing MP3 files, relative to backend/ (default: public/audio)",
    )
    args = parser.parse_args()

    audio_folder = (PROJECT_ROOT / args.folder).resolve()
    if not audio_folder.is_dir():
        print(f"ERROR: folder not found: {audio_folder}")
        sys.exit(1)

    mp3_files = sorted(audio_folder.glob("*.mp3"))
    if not mp3_files:
        print(f"No .mp3 files found in {audio_folder}")
        sys.exit(0)

    print(f"Found {len(mp3_files)} MP3 file(s) in {audio_folder}\n")

    db = SessionLocal()
    added = 0
    skipped = 0
    incomplete = 0

    try:
        for mp3_path in mp3_files:
            # file_path stored relative to backend/, e.g. "audio/xxx.mp3"
            rel_path = f"audio/{mp3_path.name}"

            existing = db.query(Song).filter(Song.file_path == rel_path).first()
            if existing:
                print(f"[skip] {mp3_path.name} (already in DB)")
                skipped += 1
                continue

            meta = read_metadata(mp3_path)

            missing = []
            if not meta["title"]:
                missing.append("title")
            if not meta["artist"]:
                missing.append("artist")
            if not meta["year"]:
                missing.append("year")
            if not meta["genre"]:
                missing.append("genre")

            if missing:
                incomplete += 1
                print(f"[warn] {mp3_path.name}: missing {', '.join(missing)}")
                # Use filename as fallback for title if missing
                if not meta["title"]:
                    meta["title"] = mp3_path.stem

            song = Song(
                title=meta["title"],
                artist=meta["artist"] or "Unknown Artist",
                year=meta["year"],
                genre=meta["genre"],
                file_path=rel_path,
                duration_sec=meta["duration_sec"],
            )
            db.add(song)
            db.commit()
            db.refresh(song)

            print(
                f"[add]  {mp3_path.name} -> "
                f"'{song.title}' by {song.artist} "
                f"({song.year or '?'}, {song.genre or '?'}, {song.duration_sec or '?'}s)"
            )
            added += 1
    finally:
        db.close()

    print("\n" + "=" * 50)
    print(f"Summary: {added} added, {skipped} skipped, {incomplete} with incomplete metadata")
    if incomplete:
        print("\nNote: songs with incomplete metadata were added anyway.")
        print("You can edit them later via the admin panel (to be built).")


if __name__ == "__main__":
    main()