"""
Export all songs and start_points from the local DB to songs_catalog.json
for sharing via git (without MP3 files or the DB itself).
"""
import json
import sys
from datetime import datetime
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import Song  # noqa: E402

CATALOG_PATH = PROJECT_ROOT / "songs_catalog.json"


def main():
    db = SessionLocal()
    try:
        songs = db.query(Song).order_by(Song.id).all()
        catalog = {
            "version": 1,
            "exported_at": datetime.utcnow().isoformat() + "Z",
            "songs": [],
        }
        for s in songs:
            sps = [
                {
                    "start_sec": sp.start_sec,
                    "difficulty": sp.difficulty.value,
                    "label": sp.label,
                    "is_active": sp.is_active,
                }
                for sp in sorted(s.start_points, key=lambda x: x.start_sec)
            ]
            catalog["songs"].append(
                {
                    "file_path": s.file_path,
                    "title": s.title,
                    "artist": s.artist,
                    "year": s.year,
                    "genre": s.genre,
                    "duration_sec": s.duration_sec,
                    "start_points": sps,
                }
            )

        CATALOG_PATH.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        total_sp = sum(len(s["start_points"]) for s in catalog["songs"])
        print(f"✓ Exported {len(catalog['songs'])} songs and {total_sp} start points")
        print(f"  -> {CATALOG_PATH}")
        print("\nNext: git add backend/songs_catalog.json && git commit && git push")
    finally:
        db.close()


if __name__ == "__main__":
    main()