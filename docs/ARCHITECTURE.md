markdown
# Music Guess Game — Project Description

A browser-based song-guessing game (inspired by playdaily.org/songless). Listen to a tiny clip of a song, name the track; the more you extend the clip, the fewer points you earn. **Mobile-first, dark neon green theme, mixed Persian/English UI.**

## Tech Stack

- **Backend:** FastAPI + SQLAlchemy + SQLite + Uvicorn
- **Frontend:** React 19 (Vite) + TypeScript
- **Audio:** MP3 files in `backend/public/audio/` (compressed to 128kbps, not committed to git)
- **Metadata:** read from MP3 ID3 tags via `mutagen`
- **Audio compression:** `ffmpeg` via `imageio-ffmpeg`
- **Auth:** JWT-based (code exists, currently inactive — can be re-enabled)

## Project Structure
music-guess-game/
├── backend/
│ ├── app/
│ │ ├── main.py # FastAPI app, /audio Range streaming, admin HTML routes
│ │ ├── database.py # SQLAlchemy engine/session, Settings (.env)
│ │ ├── models.py # ORM: Song, StartPoint, User, Room, RoomPlayer
│ │ ├── auth.py # JWT helpers (inactive)
│ │ └── routers/
│ │ ├── admin.py # CRUD for songs & start_points
│ │ ├── game.py # Game API: random-song, search, covers, score table, genres
│ │ └── auth.py # Register/login/me (disabled in main.py)
│ ├── app/static/admin/
│ │ ├── index.html # Admin: song list + colored start_points badges
│ │ └── song.html # Admin: audio player, timeline editor, inline edits
│ ├── scripts/
│ │ ├── import_songs.py # Scan public/audio/.mp3 → DB (metadata via mutagen)
│ │ ├── embed_covers.py # Fetch cover from iTunes, embed into MP3 APIC frame
│ │ ├── compress_songs.py # Compress MP3s to 128kbps (keeps covers + metadata)
│ │ ├── export_catalog.py # DB → songs_catalog.json
│ │ ├── import_catalog.py # songs_catalog.json → DB (supports --merge)
│ │ └── merge_sync.py # Smart merge: snapshot/merge/cleanup for collaboration
│ ├── public/audio/ # MP3 files (gitignored)
│ ├── songs_catalog.json # Shared catalog (in git): songs + start_points metadata
│ ├── music_guess.db # Local SQLite DB (gitignored)
│ ├── requirements.txt
│ └── .env.example
├── frontend/
│ ├── src/
│ │ ├── main.tsx # Entry — wraps App in AuthProvider
│ │ ├── App.tsx # Game state machine (setup → playing → reveal → finished)
│ │ ├── App.css # Dark neon theme, mobile-first, B Nazanin font
│ │ ├── index.css # Base reset
│ │ ├── api.ts # Axios client for /api/game/
│ │ ├── types.ts # TS interfaces
│ │ ├── format.ts # faNum/faInt/faSec — Persian digit conversion
│ │ ├── auth.tsx # AuthContext (inactive)
│ │ └── components/
│ │ ├── SearchBar.tsx # Song search with cover thumbnails (bottom of game)
│ │ ├── ArtistSearch.tsx # Artist autocomplete with cover (Setup filter)
│ │ ├── AudioVisualizer.tsx # Log-scale timeline with playhead + step markers
│ │ ├── ResultScreen.tsx # End-of-run breakdown (triggered by End button)
│ │ └── AuthPage.tsx # Login/register UI (inactive)
│ └── vite.config.ts # Proxies /api and /audio → localhost:8000
├── docs/ARCHITECTURE.md # This file
├── start-all.bat # Kills ports 8000/5173, launches both servers
├── run-backend.bat # uvicorn app.main:app --reload
├── run-frontend.bat # npm run dev
├── add-songs.bat # compress → import → embed covers → export catalog
├── ersal-push-all.bat # Send: snapshot → commit → pull → merge → import → push
├── daryaft-pull-all.bat # Receive: snapshot → commit → pull → merge → import → push
└── .gitignore

text

## Database Schema (SQLite, `backend/music_guess.db`)

- **songs**: id, title, artist (comma-separated string e.g. `"Future, Drake, Travis Scott"`), year (Gregorian), genre, file_path (`"audio/xxx.mp3"`), duration_sec, created_at
- **start_points**: id, song_id (FK), start_sec (float), difficulty (`easy|medium|hard`), label (`intro|verse|hook|outro`), is_active, created_at
- **users**: id, username, password_hash, total_score (auth inactive)
- **rooms / room_players**: scaffold for future multiplayer

A song can have **many start_points** (e.g. intro@easy, hook@hard). Each start_point is a playable puzzle.

## Key Logic

### Scoring (`backend/app/routers/game.py`)

- Steps: `[0.1, 0.5, 1.0, 3.0, 5.0, 10.0, 20.0]` seconds (label shown to user)
- Log-scaled score: 0.1s = 10000 pts, 30s = 3500 pts
- **Play duration overrides** (label stays, audio plays longer):
  ```python
  PLAY_DURATION_OVERRIDES = {
      0.1: 0.3,
      0.5: 0.7,
      1.0: 1.8,
      3.0: 4.0,
      5.0: 7.0,
  }
API returns {step_sec, play_sec, score} for each step

Wrong guess: NO penalty, NO life lost. Just a toast "اشتباهه!" and user can retry. Points depend only on clip length at correct guess.

Difficulty distribution (frontend/src/App.tsx → pickDifficultyForIndex)
If user doesn't pick a difficulty manually:

Songs 1–5: easy

Songs 6–7: medium

Songs 8–9: easy

Song 10: hard

Song 11+: random — 80% easy, 15% medium, 5% hard

If user picks a difficulty in Setup, that filter stays constant.

Game flow (App.tsx)
setup — user picks genre/year/artist/difficulty (all optional), presses ▶ شروع

playing — auto-plays first clip, shows timeline + Play orb + search bar

Clicking a step button extends clip (calls extendTo)

Typing in SearchBar → live /search-songs; clicking a result submits guess immediately (no confirm button)

Wrong guess → toast "اشتباهه!" (no penalty)

Correct → reveal state, plays from start_sec + play_sec continuously

"رد کردن" (skip) → reveal with correct: false

reveal — shows cover (160×160) + title + artist + year + earned points, song plays continuously in background, has Next track button

Unlimited run — no fixed length. User presses End button to see ResultScreen.

Browser back button → handled via history.pushState so it returns to Setup instead of leaving the app. Audio pauses on back.

Audio streaming with seek
/audio/{filename} in main.py implements HTTP Range requests (206 Partial Content) manually — needed for browser audio seek. Do not replace with StaticFiles.

Cover art
GET /api/game/cover/{song_id}:

First tries the song's own APIC frame (via mutagen)
Fallback: searches other songs by the same split artist(s); prefers exact artist match; returns the first cover found
If nothing found → 404 (frontend shows first-letter fallback)
scripts/embed_covers.py fills missing covers from iTunes Search API (600×600)

scripts/compress_songs.py preserves cover frames during compression

Artist splitting
song.artist is comma-separated. split_artists() splits it.

/search-artists?q= groups all songs by split artist (case-insensitive)

/random-song?artist=Future matches if Future is one of the split artists

Genre normalization
canonical_genre() normalizes casing and slash spacing

GENRE_CASING dict maps lowercase → canonical: edm→EDM, rnb/r&b→R&B, hip hop→Hip Hop, k-pop/kpop→K-Pop, etc.

/genres returns deduplicated list (case-insensitive) sorted alphabetically

Jalali (Persian) year support
Year filter accepts both Gregorian and Jalali (Persian) years

is_jalali_year(y) → True if 1300 <= y <= 1500

to_gregorian_year(y) → adds 621 if Jalali, else returns as-is

Example: user enters 1390–1399 → converted to 2011–2020 on the backend

Frontend label says: از سال (میلادی یا شمسی)

API Endpoints
Game (/api/game)
GET /score-table → [{step_sec, play_sec, score}]

GET /random-song?genre=&year_from=&year_to=&artist=&difficulty= → song + one random start_point

GET /search-songs?q= → title/artist matches

GET /search-artists?q= → [{artist, song_id, song_count}]

GET /genres → deduplicated canonical genre list

GET /cover/{song_id} → binary image (or 404)

POST /save-solo-score (auth required)

Admin (/api/admin)
GET /songs?needs_review=true → songs with 0 start_points

GET /songs/{id} → full song + start_points

PATCH /songs/{id} → edit title/artist/year/genre

POST /songs/{id}/start-points → add start point

PATCH /start-points/{id} → edit start_sec, difficulty, label, is_active

DELETE /start-points/{id}

Auth (/api/auth) — DISABLED in main.py
POST /register, POST /login, GET /me

To re-enable: pip install email-validator, uncomment from .routers import auth and app.include_router(auth.router, prefix="/api/auth") in main.py

Collaboration Workflow (2 devs, shared catalog)
MP3 files and the DB are not in git. Only metadata (songs_catalog.json) is shared.

Files
backend/songs_catalog.json — in git. Contains all songs + start_points (metadata only, no audio).

backend/_local_catalog.json — temporary snapshot (gitignored).

backend/scripts/merge_sync.py — smart merge: union of both catalogs.

Daily workflow
To RECEIVE changes from the other dev (and merge with your own):

text
Double-click daryaft-pull-all.bat
Steps:

Snapshot your local DB → _local_catalog.json

Discard local songs_catalog.json changes

Commit any local code changes

git pull --rebase origin main

Merge local snapshot + remote catalog (union of songs, union of start_points)

Import merged catalog into your DB

Commit merged catalog + push

To SEND your changes:

text
Double-click ersal-push-all.bat
Same steps as above but prompts for a commit message.

Merge logic (merge_sync.py)
Songs: union by file_path. If same file exists in both → remote metadata wins, local fills nulls.

Start points: union by (rounded start_sec, difficulty). Both sides preserved.

Deletions: not propagated (union-based). To "delete" a start_point, use disable in admin (sets is_active=false, which IS preserved in merge).

Conflicts on metadata: if both sides changed title/genre differently, remote wins. Re-edit in admin if needed.

Adding new MP3 files
Drop MP3s into backend/public/audio/

Double-click add-songs.bat (compress → import → embed covers → export catalog)

Double-click ersal-push-all.bat to send

The other dev runs daryaft-pull-all.bat to receive the metadata (they won't have the MP3 — they need to copy the file separately via Drive/Telegram/etc.)

Admin Panel
/admin — song list with color-coded start_points badge: red (0), yellow (1), green (2+)

/admin/song?id=N — audio player + editor:

Metadata edit box at top: title, artist, year, genre

Audio player with seek slider (works via HTTP Range)

Shortcuts: Space=play/pause, ←/→=±1s, Shift+←/→=±0.1s, M=mark current time

Add start point form: start_sec, difficulty, section (dropdown: intro/verse/hook/outro)

Start points table: inline dropdowns for difficulty/section (auto-save on change), nudge buttons (±0.05s), preview 0.3s, toggle active, delete

Row toast for save feedback

Audio compression
scripts/compress_songs.py:

Target: 128 kbps (configurable via TARGET_BITRATE_KBPS)

Uses ffmpeg via imageio-ffmpeg

Preserves ID3 metadata and APIC cover frames

Skips files already at/below target bitrate

Example result: 132 MB → 53 MB (saved 78 MB across 11 files)

Known limitations / TODO
Auth is disabled — to re-enable, install email-validator and uncomment router

Multiplayer not implemented — Room/RoomPlayer models exist as scaffold. Plan: WebSocket + server-timestamp audio sync + lives (2 each) + chat + elimination

Admin panel has no auth — fine for localhost, not for deployment

MP3 files not in git — each dev has their own; sync via external file sharing

Persian font — uses CSS font-family: "B Nazanin". Works only if installed locally. For web, embed via @font-face

Difficulty is a label only — no content enforcement; manually set per start_point in admin

Deletions don't propagate in merge — union-based merge (use disable instead of delete)

songs_catalog.json can grow large — not a problem for ~1000 songs, but consider SQLite or a proper sync mechanism later

Development notes
Backend runs on :8000, frontend on :5173. Vite proxies /api and /audio to :8000

On Windows, start-all.bat kills processes on ports 8000/5173 first (uses netstat + taskkill)

Audio Visualizer uses log scale: TRACK_START=2%, TRACK_END=98%, position = 2 + (log(sec/0.1)/log(30/0.1)) * 96

For 0.1s clip, minimum green fill is forced to 3% so the green bar is always visible

Batch files must not contain unescaped ( or ) inside if (...) blocks — causes silent script crash. Use ^( / ^) or avoid parens in echo text

Frontend: App.tsx uses history.pushState on run start so browser Back returns to Setup

Number formatting: UI numbers are always English digits (toLocaleString('en-US')), even inside Persian text

Persian text uses CSS class .fa (B Nazanin Bold); Setup screen is mostly Persian, Game screen is mostly English (placeholders and buttons in Persian)

Quick command reference
cmd
:: Start everything
F:\music-guess-game\start-all.bat

:: Add new MP3s and publish
copy *.mp3 backend\public\audio\
add-songs.bat
ersal-push-all.bat

:: Receive updates from collaborator
daryaft-pull-all.bat

:: Manual backend/frontend
run-backend.bat      :: terminal 1
run-frontend.bat     :: terminal 2

:: Admin panel
http://localhost:8000/admin

:: Game
http://localhost:5173
text

---

## تغییرات اصلی نسبت به نسخه‌ی قبلی

| بخش | چه اضافه/عوض شد |
|---|---|
| **Tech Stack** | `ffmpeg` / `imageio-ffmpeg` برای فشرده‌سازی |
| **Project Structure** | همه‌ی اسکریپت‌های جدید (`compress_songs`, `export_catalog`, `import_catalog`, `merge_sync`)، `songs_catalog.json`، فایل‌های bat جدید (`ersal-push-all`, `daryaft-pull-all`) |
| **Scoring** | `PLAY_DURATION_OVERRIDES` کامل (0.1→0.3, 0.5→0.7, 1→1.8, 3→4, 5→7) |
| **Difficulty** | ترتیب ۵ easy → ۲ medium → ۲ easy → ۱ hard → random 80/15/5 |
| **Game flow** | حذف جریمه‌ی ۵۰۰ امتیاز، حذف دکمه‌ی Confirm، Reveal با کاور ۱۶۰×۱۶۰، End button، unlimited run |
| **Cover art** | fallback به کاور آهنگ دیگر همان خواننده |
| **Genre normalization** | `canonical_genre` + `GENRE_CASING` |
| **Jalali year** | پشتیبانی از سال شمسی، برچسب «از سال (میلادی یا شمسی)» |
| **Artist splitting** | `/search-artists` endpoint + `ArtistSearch` component |
| **Collaboration** | بخش کامل جدید: `songs_catalog.json`, `merge_sync.py`, فایل‌های bat، منطق merge |
| **Admin panel** | توضیح کامل ادیت درون‌خطی، nudge، preview 0.3s، badge رنگی |
| **Audio compression** | بخش جدید: 128kbps با ffmpeg |
| **Batch caveat** | هشدار درباره‌ی پرانتز در `if (...)` |
| **Quick reference** | لیست دستورهای سریع در انتها |

اگر خواستی نسخه‌ی فارسی هم داشته باشی (برای دوستت راحت‌تر باشه)، بگو تا ترجمه‌اش کنم.