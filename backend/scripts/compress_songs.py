"""
Compress MP3 files in public/audio to TARGET_BITRATE to reduce folder size.
Preserves ID3 metadata (title/artist/year/genre) and embedded cover art.
Run this BEFORE import_songs.py / embed_covers.py.
"""
import subprocess
import sys
import shutil
from pathlib import Path

from mutagen.mp3 import MP3

PROJECT_ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = (PROJECT_ROOT / "public" / "audio").resolve()

TARGET_BITRATE_KBPS = 128
TARGET_BITRATE = f"{TARGET_BITRATE_KBPS}k"


def get_ffmpeg_exe() -> str:
    try:
        from imageio_ffmpeg import get_ffmpeg_exe as g
        return g()
    except Exception:
        pass
    if shutil.which("ffmpeg"):
        return "ffmpeg"
    print("ERROR: ffmpeg not found. Run: pip install imageio-ffmpeg")
    sys.exit(1)


def current_bitrate_bps(path: Path) -> int | None:
    try:
        info = MP3(str(path)).info
        return info.bitrate if info and info.bitrate else None
    except Exception:
        return None


def compress(path: Path, ffmpeg: str) -> tuple[bool, str]:
    orig_bps = current_bitrate_bps(path)
    orig_size = path.stat().st_size

    if orig_bps and orig_bps <= TARGET_BITRATE_KBPS * 1000 * 1.05:
        return False, f"skip ({orig_bps // 1000} kbps already)"

    tmp = path.with_name(path.stem + ".__tmp__.mp3")
    try:
        # Attempt 1: preserve cover art (video stream) + metadata
        cmd1 = [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(path),
            "-map", "0", "-c:a", "libmp3lame", "-b:a", TARGET_BITRATE,
            "-c:v", "copy", "-map_metadata", "0", "-id3v2_version", "3",
            str(tmp),
        ]
        r = subprocess.run(cmd1, capture_output=True, text=True, timeout=180)

        if r.returncode != 0 or not tmp.is_file():
            # Attempt 2: audio only
            cmd2 = [
                ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(path),
                "-c:a", "libmp3lame", "-b:a", TARGET_BITRATE,
                "-map_metadata", "0", "-id3v2_version", "3",
                str(tmp),
            ]
            r = subprocess.run(cmd2, capture_output=True, text=True, timeout=180)
            if r.returncode != 0 or not tmp.is_file():
                return False, f"failed: {(r.stderr or '').strip()[:200]}"

        new_size = tmp.stat().st_size
        if new_size >= orig_size * 0.95:
            tmp.unlink(missing_ok=True)
            return False, f"no savings ({orig_size // 1024}KB)"

        tmp.replace(path)
        saved = orig_size - new_size
        return True, (
            f"{orig_bps // 1000 if orig_bps else '?'}k -> {TARGET_BITRATE_KBPS}k, "
            f"{orig_size // 1024}KB -> {new_size // 1024}KB (saved {saved // 1024}KB)"
        )

    except subprocess.TimeoutExpired:
        tmp.unlink(missing_ok=True)
        return False, "timeout"
    except Exception as e:
        tmp.unlink(missing_ok=True)
        return False, f"error: {e}"


def main():
    ffmpeg = get_ffmpeg_exe()
    print(f"ffmpeg: {ffmpeg}")
    print(f"Target: {TARGET_BITRATE_KBPS} kbps\n")

    files = sorted(AUDIO_DIR.glob("*.mp3"))
    if not files:
        print(f"No MP3 files in {AUDIO_DIR}")
        return

    compressed = skipped = failed = 0
    before_total = sum(f.stat().st_size for f in files)

    for i, f in enumerate(files, 1):
        print(f"[{i}/{len(files)}] {f.name} ({f.stat().st_size // 1024} KB)")
        did, msg = compress(f, ffmpeg)
        print(f"        {msg}")
        if did:
            compressed += 1
        elif msg.startswith("skip") or msg.startswith("no savings"):
            skipped += 1
        else:
            failed += 1

    after_total = sum(f.stat().st_size for f in files)
    saved_mb = (before_total - after_total) / 1024 / 1024
    print(f"\nSummary: {compressed} compressed, {skipped} skipped, {failed} failed")
    print(f"Total: {before_total / 1024 / 1024:.1f} MB -> {after_total / 1024 / 1024:.1f} MB (saved {saved_mb:.1f} MB)")


if __name__ == "__main__":
    main()