"""
Add 'impossible' to start_points.difficulty.

- Drops any leftover start_points_new from failed runs.
- Detects storage case (UPPERCASE from SQLAlchemy .name, or lowercase).
- Recreates the table with CHECK constraint covering the new value.
- Widens difficulty column to VARCHAR(10).

Safe to run multiple times.
"""
import sqlite3
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "music_guess.db"


def main():
    if not DB_PATH.is_file():
        print(f"DB not found: {DB_PATH}")
        sys.exit(1)

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = OFF")
    cur = conn.cursor()

    # 1) Clean up any leftover from previous failed attempts
    cur.execute("DROP TABLE IF EXISTS start_points_new")
    conn.commit()

    # 2) Inspect current table
    row = cur.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='start_points'"
    ).fetchone()
    if not row:
        print("start_points table not found. Start the app once first.")
        conn.close()
        return

    schema = row[0] or ""

    if "'IMPOSSIBLE'" in schema or "'impossible'" in schema:
        print("✓ Schema already supports impossible. Nothing to do.")
        conn.close()
        return

    print("Old schema:")
    print(schema)
    print()

    existing_rows = cur.execute(
        "SELECT DISTINCT difficulty FROM start_points"
    ).fetchall()
    existing = [r[0] for r in existing_rows if r[0]]
    print(f"Existing difficulty values: {existing}")

    if existing:
        sample = str(existing[0])
        is_upper = sample == sample.upper()
    else:
        is_upper = True

    print(f"Storage case: {'UPPERCASE' if is_upper else 'lowercase'}")
    print()

    if is_upper:
        check_values = ['EASY', 'MEDIUM', 'HARD', 'IMPOSSIBLE']
    else:
        check_values = ['easy', 'medium', 'hard', 'impossible']
    check_str = ",".join(f"'{v}'" for v in check_values)

    print(f"Building new table with CHECK (difficulty IN ({check_str}))...")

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

    verify = cur.execute("SELECT DISTINCT difficulty FROM start_points").fetchall()
    print(f"✓ Migrated {count} rows. Final difficulty values: {[r[0] for r in verify]}")
    print("✓ 'impossible' is now accepted.")

    conn.close()


if __name__ == "__main__":
    main()