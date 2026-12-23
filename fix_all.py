"""
fix_all.py — applies 'impossible' difficulty support to music-guess-game.
Run from project root:  python fix_all.py

Performs 6 steps:
  1. models.py        — add IMPOSSIBLE to Difficulty enum
  2. admin/song.html  — CSS + add-form option + inline select option
  3. App.css          — impossible theme (red)
  4. App.tsx          — extend pickDifficultyForIndex
  5. App.tsx          — add impossible pill to Setup
  6. music_guess.db   — migrate start_points CHECK constraint (SQLite)

Idempotent. Safe to re-run. If migration shows FAIL or lock error,
stop uvicorn first:  taskkill /F /IM python.exe  and re-run.
"""
import sqlite3
import sys
from pathlib import Path


def find_root() -> Path:
    for c in [
        Path.cwd(),
        Path(__file__).resolve().parent,
        Path(__file__).resolve().parent.parent,
    ]:
        if (c / "backend").is_dir() and (c / "frontend").is_dir():
            return c
    print("ERROR: run this from project root (folder with backend/ and frontend/)")
    print(f"  cwd: {Path.cwd()}")
    sys.exit(1)


def try_replace(path: Path, old: str, new: str, label: str, marker: str | None = None) -> str:
    if not path.is_file():
        return f"  SKIP  {label}: file missing"
    text = path.read_text(encoding="utf-8")
    if marker and marker in text:
        return f"  ALRDY {label}"
    if new in text:
        return f"  ALRDY {label}"
    if old in text:
        path.write_text(text.replace(old, new, 1), encoding="utf-8")
        return f"  OK    {label}"
    return f"  MISS  {label} — pattern not found, edit manually"


def step_models(root: Path) -> None:
    print("\n[1/6] backend/app/models.py — add IMPOSSIBLE to enum")
    p = root / "backend" / "app" / "models.py"
    old = (
        'class Difficulty(str, enum.Enum):\n'
        '    EASY = "easy"\n'
        '    MEDIUM = "medium"\n'
        '    HARD = "hard"'
    )
    new = old + '\n    IMPOSSIBLE = "impossible"'
    print(try_replace(p, old, new, "enum", marker='IMPOSSIBLE = "impossible"'))


def step_admin_html(root: Path) -> None:
    print("\n[2/6] backend/app/static/admin/song.html — dropdowns & CSS")
    p = root / "backend" / "app" / "static" / "admin" / "song.html"

    print(try_replace(
        p,
        ".inline-select.diff-hard { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }",
        ".inline-select.diff-hard { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }\n"
        "  .inline-select.diff-impossible { background: #ffe4e6; color: #9f1239; border-color: #fda4af; }",
        "CSS diff-impossible",
        marker=".inline-select.diff-impossible",
    ))

    print(try_replace(
        p,
        '<option value="hard">hard</option>',
        '<option value="hard">hard</option>\n'
        '          <option value="impossible">impossible</option>',
        "add-form option",
        marker='<option value="impossible">impossible</option>',
    ))

    print(try_replace(
        p,
        """<option value="hard" ${sp.difficulty === 'hard' ? 'selected' : ''}>hard</option>""",
        """<option value="hard" ${sp.difficulty === 'hard' ? 'selected' : ''}>hard</option>\n"""
        """        <option value="impossible" ${sp.difficulty === 'impossible' ? 'selected' : ''}>impossible</option>""",
        "inline select option",
        marker="sp.difficulty === 'impossible'",
    ))


def step_frontend_css(root: Path) -> None:
    print("\n[3/6] frontend/src/App.css — impossible theme")
    p = root / "frontend" / "src" / "App.css"
    print(try_replace(
        p,
        'body[data-difficulty="hard"]   { --c: #a866e8; --bg: #130d18; --ink: #14081f; }',
        'body[data-difficulty="hard"]   { --c: #a866e8; --bg: #130d18; --ink: #14081f; }\n'
        'body[data-difficulty="impossible"] { --c: #ff2d55; --bg: #1a0a10; --ink: #1a0308; }',
        "impossible theme",
        marker='body[data-difficulty="impossible"]',
    ))


def step_frontend_pick(root: Path) -> None:
    print("\n[4/6] frontend/src/App.tsx — pickDifficultyForIndex")
    p = root / "frontend" / "src" / "App.tsx"
    old = (
        "function pickDifficultyForIndex(index: number): 'easy' | 'medium' | 'hard' {\n"
        "  if (index < 5) return 'easy';\n"
        "  if (index < 7) return 'medium';\n"
        "  if (index < 9) return 'easy';\n"
        "  if (index === 9) return 'hard';\n"
        "  const r = Math.random();\n"
        "  if (r < 0.8) return 'easy';\n"
        "  if (r < 0.95) return 'medium';\n"
        "  return 'hard';\n"
        "}"
    )
    new = (
        "function pickDifficultyForIndex(index: number): 'easy' | 'medium' | 'hard' | 'impossible' {\n"
        "  if (index < 5) return 'easy';\n"
        "  if (index < 7) return 'medium';\n"
        "  if (index < 9) return 'easy';\n"
        "  if (index === 9) return 'hard';\n"
        "  if (index === 10) return 'impossible';\n"
        "  const r = Math.random();\n"
        "  if (r < 0.75) return 'easy';\n"
        "  if (r < 0.90) return 'medium';\n"
        "  if (r < 0.97) return 'hard';\n"
        "  return 'impossible';\n"
        "}"
    )
    print(try_replace(p, old, new, "pickDifficultyForIndex", marker="'easy' | 'medium' | 'hard' | 'impossible'"))


def step_frontend_pills(root: Path) -> None:
    print("\n[5/6] frontend/src/App.tsx — add impossible pill")
    p = root / "frontend" / "src" / "App.tsx"
    old = "{ v: 'hard', label: 'سخت', color: '#a866e8' },"
    new = (
        "{ v: 'hard', label: 'سخت', color: '#a866e8' },\n"
        "              { v: 'impossible', label: 'غیر ممکن', color: '#ff2d55' },"
    )
    print(try_replace(p, old, new, "impossible pill", marker="غیر ممکن"))


def step_migrate(root: Path) -> None:
    print("\n[6/6] Migrating SQLite start_points table")
    db = root / "backend" / "music_guess.db"
    if not db.is_file():
        print(f"  SKIP  DB not found at {db}")
        return

    try:
        conn = sqlite3.connect(db, timeout=5)
        conn.execute("PRAGMA foreign_keys = OFF")
        cur = conn.cursor()
        cur.execute("DROP TABLE IF EXISTS start_points_new")
        conn.commit()
    except sqlite3.OperationalError as e:
        print(f"  FAIL  DB lock: {e}")
        print("  → Stop uvicorn: taskkill /F /IM python.exe, then re-run")
        return

    row = cur.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='start_points'"
    ).fetchone()
    if not row:
        print("  SKIP  start_points table not found — start the app once first")
        conn.close()
        return

    schema = row[0] or ""
    if "'IMPOSSIBLE'" in schema or "'impossible'" in schema:
        print("  ALRDY impossible already in CHECK")
        conn.close()
        return

    vals = [r[0] for r in cur.execute("SELECT DISTINCT difficulty FROM start_points").fetchall() if r[0]]
    is_upper = True
    if vals:
        s0 = str(vals[0])
        is_upper = s0 == s0.upper()

    checks = ["EASY", "MEDIUM", "HARD", "IMPOSSIBLE"] if is_upper else ["easy", "medium", "hard", "impossible"]
    check_str = ",".join(f"'{v}'" for v in checks)

    try:
        cur.execute(f"""
        CREATE TABLE start_points_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            song_id INTEGER NOT NULL,
            start_sec FLOAT NOT NULL,
            difficulty VARCHAR(10) NOT NULL CHECK (difficulty IN ({check_str})),
            label VARCHAR(20),
            is_active BOOLEAN NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(song_id) REFERENCES songs (id) ON DELETE CASCADE
        )
        """)
        cur.execute("""
        INSERT INTO start_points_new (id, song_id, start_sec, difficulty, label, is_active, created_at)
        SELECT id, song_id, start_sec, difficulty, label, is_active, created_at FROM start_points
        """)
        count = cur.execute("SELECT COUNT(*) FROM start_points_new").fetchone()[0]
        cur.execute("DROP TABLE start_points")
        cur.execute("ALTER TABLE start_points_new RENAME TO start_points")
        conn.commit()
        conn.close()
        print(f"  OK    Migrated {count} rows (case={'UPPER' if is_upper else 'lower'})")
    except sqlite3.OperationalError as e:
        try:
            conn.rollback()
            cur.execute("DROP TABLE IF EXISTS start_points_new")
            conn.commit()
        except Exception:
            pass
        conn.close()
        if "locked" in str(e).lower():
            print(f"  FAIL  DB lock: {e}")
            print("  → taskkill /F /IM python.exe, then re-run this script")
        else:
            print(f"  FAIL  {e}")


def main():
    root = find_root()
    print(f"Project root: {root}")

    step_models(root)
    step_admin_html(root)
    step_frontend_css(root)
    step_frontend_pick(root)
    step_frontend_pills(root)
    step_migrate(root)

    print("\n" + "=" * 60)
    print("Done.")
    print("=" * 60)
    print("\nNext steps:")
    print("  1. If any step printed MISS or FAIL, fix manually.")
    print("  2. Restart servers:")
    print("       taskkill /F /IM python.exe")
    print("       F:\\music-guess-game\\start-all.bat")
    print("  3. Browser: Ctrl+Shift+R on http://localhost:5173")


if __name__ == "__main__":
    main()