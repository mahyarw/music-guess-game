"""
Smart merge of local DB catalog with the remote catalog.

Usage (usually called by sync.bat):
    python merge_sync.py prepare   # snapshot DB to _local_catalog.json
    python merge_sync.py merge     # merge _local_catalog.json + songs_catalog.json
    python merge_sync.py cleanup   # remove _local_catalog.json
"""
import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent  # backend/
sys.path.insert(0, str(PROJECT_ROOT))

CATALOG = PROJECT_ROOT / "songs_catalog.json"
LOCAL_SNAP = PROJECT_ROOT / "_local_catalog.json"


def export_db_to(path: Path) -> int:
    from app.database import SessionLocal
    from app.models import Song

    db = SessionLocal()
    try:
        songs = db.query(Song).order_by(Song.id).all()
        cat = {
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
            cat["songs"].append(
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
        path.write_text(
            json.dumps(cat, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        return len(cat["songs"])
    finally:
        db.close()


def _sp_key(sp: dict) -> tuple:
    return (round(float(sp["start_sec"]), 2), str(sp["difficulty"]))


def merge_catalogs(local_cat: dict, remote_cat: dict) -> dict:
    """Union merge: keep all songs from both, union start_points per song.
    For metadata (title/artist/year/genre), keep remote as base and only fill
    missing fields from local (local overrides null remote fields)."""
    songs: dict[str, dict] = {}

    for s in remote_cat.get("songs", []):
        songs[s["file_path"]] = json.loads(json.dumps(s))  # deep copy

    for s in local_cat.get("songs", []):
        fp = s["file_path"]
        if fp not in songs:
            songs[fp] = json.loads(json.dumps(s))
            continue

        # Metadata: keep remote, but fill nulls from local
        for field in ("title", "artist", "year", "genre", "duration_sec"):
            if songs[fp].get(field) in (None, "", 0) and s.get(field) not in (None, "", 0):
                songs[fp][field] = s[field]

        # Start points: union
        existing = {_sp_key(sp): sp for sp in songs[fp].get("start_points", [])}
        added = 0
        for sp in s.get("start_points", []):
            k = _sp_key(sp)
            if k not in existing:
                existing[k] = sp
                added += 1
        songs[fp]["start_points"] = sorted(
            existing.values(), key=lambda x: float(x["start_sec"])
        )

    return {
        "version": 1,
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "songs": list(songs.values()),
    }


def cmd_prepare() -> None:
    n = export_db_to(LOCAL_SNAP)
    print(f"✓ Snapshot saved: {n} songs -> {LOCAL_SNAP.name}")


def cmd_merge() -> None:
    if not LOCAL_SNAP.is_file():
        print(f"ERROR: {LOCAL_SNAP.name} not found. Run 'prepare' first.")
        sys.exit(1)

    local_cat = json.loads(LOCAL_SNAP.read_text(encoding="utf-8"))

    if not CATALOG.is_file():
        merged = local_cat
    else:
        remote_cat = json.loads(CATALOG.read_text(encoding="utf-8"))
        merged = merge_catalogs(local_cat, remote_cat)

    CATALOG.write_text(
        json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    total_sp = sum(len(s.get("start_points", [])) for s in merged["songs"])
    print(f"✓ Merged catalog: {len(merged['songs'])} songs, {total_sp} start points")


def cmd_cleanup() -> None:
    if LOCAL_SNAP.is_file():
        LOCAL_SNAP.unlink()
        print(f"✓ Removed {LOCAL_SNAP.name}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=["prepare", "merge", "cleanup"])
    args = ap.parse_args()
    if args.action == "prepare":
        cmd_prepare()
    elif args.action == "merge":
        cmd_merge()
    elif args.action == "cleanup":
        cmd_cleanup()


if __name__ == "__main__":
    main()