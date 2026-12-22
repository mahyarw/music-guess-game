"""
Download cover art from iTunes Search API and embed it into each MP3 in the DB.
Only processes songs that currently have no embedded APIC frame.
"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from mutagen.mp3 import MP3
from mutagen.id3 import ID3, APIC, ID3NoHeaderError

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import Song  # noqa: E402

AUDIO_DIR = (PROJECT_ROOT / "public" / "audio").resolve()


def has_cover(path: Path) -> bool:
    try:
        audio = MP3(str(path))
        if audio.tags is None:
            return False
        return len(audio.tags.getall("APIC")) > 0
    except Exception:
        return False


def fetch_cover(title: str, artist: str):
    primary_artist = artist.split(",")[0].strip()
    query = f"{primary_artist} {title}"
    url = "https://itunes.apple.com/search?" + urllib.parse.urlencode({
        "term": query,
        "media": "music",
        "entity": "song",
        "limit": 1,
    })
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode())
        if not data.get("results"):
            return None
        art_url = data["results"][0].get("artworkUrl100")
        if not art_url:
            return None
        art_url = art_url.replace("100x100", "600x600")
        req2 = urllib.request.Request(art_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req2, timeout=15) as r:
            return r.read(), "image/jpeg"
    except Exception as e:
        print(f"    [itunes error] {e}")
        return None


def embed_cover(path: Path, img_bytes: bytes, mime: str) -> None:
    try:
        tags = ID3(str(path))
    except ID3NoHeaderError:
        tags = ID3()

    tags.delall("APIC")
    tags.add(APIC(
        encoding=3,
        mime=mime,
        type=3,
        desc="Cover",
        data=img_bytes,
    ))
    tags.save(str(path))


def main():
    db = SessionLocal()
    try:
        songs = db.query(Song).all()
        print(f"Total songs: {len(songs)}\n")

        embedded = 0
        already = 0
        failed = 0

        for song in songs:
            filename = song.file_path.split("/")[-1]
            path = AUDIO_DIR / filename
            if not path.is_file():
                print(f"[skip] file not found: {filename}")
                failed += 1
                continue

            if has_cover(path):
                print(f"[ok]    already has cover: {song.title}")
                already += 1
                continue

            print(f"[fetch] {song.artist} - {song.title}")
            result = fetch_cover(song.title, song.artist)
            if not result:
                print(f"        no result from iTunes")
                failed += 1
                continue

            img_bytes, mime = result
            try:
                embed_cover(path, img_bytes, mime)
                print(f"        embedded {len(img_bytes) // 1024} KB")
                embedded += 1
            except Exception as e:
                print(f"        embed failed: {e}")
                failed += 1

        print(f"\nSummary: {embedded} embedded, {already} already had, {failed} failed")
    finally:
        db.close()


if __name__ == "__main__":
    main()