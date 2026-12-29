"""
Fix DB song file_paths that don't match actual MP3 files on disk.
Auto-detects server (/app) vs local (Windows) environment.
Run from project root: python fix_missing_audio.py
"""
import sqlite3
import sys
import unicodedata
from pathlib import Path

# Auto-detect paths
if Path('/app/music_guess.db').is_file():
    DB = Path('/app/music_guess.db')
    AUDIO = Path('/app/backend/public/audio')
    print("Environment: SERVER (/app)")
elif Path('backend/music_guess.db').is_file():
    DB = Path('backend/music_guess.db')
    AUDIO = Path('backend/public/audio')
    print("Environment: LOCAL (Windows)")
else:
    print("ERROR: Run from project root (F:\\music-guess-game) or server /app")
    sys.exit(1)

print(f"DB:    {DB}")
print(f"AUDIO: {AUDIO}")
print()


def normalize(s: str) -> str:
    s = unicodedata.normalize('NFKC', s)
    s = s.replace('ي', 'ی').replace('ك', 'ک').replace('ة', 'ه')
    s = s.lower().strip().lstrip('_').strip()
    return ' '.join(s.split())


def main():
    if not DB.is_file():
        print(f"DB not found: {DB}")
        return
    if not AUDIO.is_dir():
        print(f"Audio dir not found: {AUDIO}")
        return

    audio_files = list(AUDIO.glob('*.mp3'))
    actual = {f.name: f for f in audio_files}
    actual_norm = {}
    for fn in actual:
        norm = normalize(fn)
        if norm in actual_norm:
            print(f"WARN dup: {fn!r} vs {actual_norm[norm]!r}")
        actual_norm[norm] = fn

    db = sqlite3.connect(str(DB))
    songs = db.execute('SELECT id, file_path, title, artist FROM songs').fetchall()

    fixable = []
    missing = []
    for sid, fp, title, artist in songs:
        fn = fp.split('/')[-1]
        if fn in actual:
            continue
        norm = normalize(fn)
        if norm in actual_norm:
            fixable.append((sid, fn, actual_norm[norm]))
        else:
            missing.append((sid, fn, title, artist))

    print(f"Total songs in DB: {len(songs)}")
    print(f"Total MP3 files:   {len(actual)}")
    print(f"Fixable:           {len(fixable)}")
    print(f"Missing (no match): {len(missing)}")
    print()

    if fixable:
        print("=== Auto-fixing ===")
        for sid, old, new in fixable:
            new_fp = f"audio/{new}"
            db.execute('UPDATE songs SET file_path=? WHERE id=?', (new_fp, sid))
            print(f"  id={sid}: {old!r}")
            print(f"      -> {new!r}")
        db.commit()
        print(f"\nOK Fixed {len(fixable)} DB records")

    if missing:
        print()
        print("=== Still missing (no matching file) ===")
        for sid, fn, title, artist in missing:
            print(f"  id={sid}: {artist} - {title}")
            print(f"      expected: {fn!r}")
        print()
        print("Options:")
        print("  a) Add the MP3 file to backend/public/audio/")
        print("  b) Or delete from /admin")

    db.close()


if __name__ == '__main__':
    main()