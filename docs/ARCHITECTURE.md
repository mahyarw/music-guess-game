# Music Guess Game — Project Description

A browser-based song-guessing game (inspired by playdaily.org/songless). Listen to a tiny clip (0.1s) of a song, name the track; the more you extend the clip, the fewer points you earn. Mobile-first, dark neon UI, fully Persian UI text.

## Tech Stack

- **Backend:** FastAPI + SQLAlchemy + SQLite + Uvicorn
- **Frontend:** React 19 (Vite) + TypeScript
- **Audio:** MP3 files in `backend/public/audio/` (not committed to git)
- **Metadata:** read from MP3 ID3 tags via `mutagen`
- **Auth:** JWT-based (code exists, currently inactive — friend can re-enable)

## Project Structure
music-guess-game/
├── backend/
│ ├── app/
│ │ ├── main.py # FastAPI app, /audio Range streaming, admin HTML routes
│ │ ├── database.py # SQLAlchemy engine/session, Settings (.env)
│ │ ├── models.py # ORM: Song, StartPoint, User, Room, RoomPlayer
│ │ ├── auth.py # JWT helpers (hash, verify, create_token, get_current_user)
│ │ └── routers/
│ │ ├── admin.py # CRUD for songs & start_points (used by admin panel)
│ │ ├── game.py # Game API: random-song, search, covers, score table
│ │ └── auth.py # Register/login/me (currently disabled in main.py)
│ ├── app/static/admin/
│ │ ├── index.html # Admin: list songs, filter "needs start point"
│ │ └── song.html # Admin: audio player + timeline editor for start points
│ ├── scripts/
│ │ ├── import_songs.py # Scan public/audio/.mp3, read ID3 tags, insert into DB
│ │ └── embed_covers.py # Fetch cover from iTunes API, embed into MP3 APIC frame
│ ├── public/audio/ # MP3 files (gitignored). Source of truth for audio.
│ ├── requirements.txt
│ └── .env.example
├── frontend/
│ ├── src/
│ │ ├── main.tsx # Entry — wraps App in AuthProvider
│ │ ├── App.tsx # Main game state machine (setup → playing → reveal → finished)
│ │ ├── App.css # All game styling (dark theme, neon green, mobile-first)
│ │ ├── index.css # Reset + base body styles
│ │ ├── api.ts # Axios client for /api/game/
│ │ ├── types.ts # Shared TS interfaces (Song, ScoreStep, SearchResult…)
│ │ ├── format.ts # faNum/faInt/faSec — Persian digit conversion
│ │ ├── auth.tsx # AuthContext (login/register/me) — currently unused
│ │ └── components/
│ │ ├── SearchBar.tsx # Song search (with cover thumbnails) — used in game
│ │ ├── ArtistSearch.tsx # Artist autocomplete (with cover) — used in Setup filter
│ │ ├── AudioVisualizer.tsx # Log-scale timeline with playhead + step markers
│ │ ├── ResultScreen.tsx # End-of-run score breakdown
│ │ └── AuthPage.tsx # Login/register UI — currently unused
│ └── vite.config.ts # Proxies /api and /audio → localhost:8000
├── docs/ARCHITECTURE.md # This file
├── start-all.bat # Kills ports 8000/5173, launches both servers
├── run-backend.bat # uvicorn app.main:app --reload
├── run-frontend.bat # npm run dev
├── add-songs.bat # Runs import_songs.py then embed_covers.py
└── .gitignore

text

## Database Schema (SQLite, `backend/music_guess.db`)

- **songs**: id, title, artist (comma-separated string, e.g. "Future, Drake, Travis Scott"), year, genre, file_path ("audio/xxx.mp3"), duration_sec, created_at
- **start_points**: id, song_id (FK), start_sec (float), difficulty (easy|medium|hard), label (intro|verse|hook|outro), is_active, created_at
- **users**: id, username, password_hash, total_score (auth is currently inactive)
- **rooms / room_players**: scaffold for future multiplayer (not yet used)

A song can have **many start_points** (e.g. intro@easy, hook@hard). Each start_point is a playable puzzle.

## Key Logic

### Scoring (`backend/app/routers/game.py`)
- Steps: `[0.1, 0.5, 1.0, 3.0, 5.0, 10.0, 20.0]` seconds (label shown to user).
- Score is log-scaled: 0.1s = 10000 pts, 30s = 3500 pts.
- **Special case:** `PLAY_DURATION_OVERRIDES = {0.1: 0.2}` — the 0.1s button *sounds* 0.2s but keeps the "0.1s" label and 10000 points. API returns `{step_sec, play_sec, score}`.
- Wrong guess: NO penalty, NO life lost. Just a toast "اشتباهه!" and the player can retry. Points only depend on clip length at the moment of correct guess.

### Difficulty distribution (`frontend/src/App.tsx` → `pickDifficultyForIndex`)
If user doesn't pick a difficulty manually:
- Song 1–5: easy
- Song 6–7: medium
- Song 8–9: easy
- Song 10: hard
- Song 11+: random — 80% easy, 15% medium, 5% hard

If user picks a difficulty in Setup, that filter stays constant.

### Game flow (App.tsx)
1. `setup` — user picks genre/year/artist/difficulty (all optional), presses Start
2. `playing` — auto-plays 0.2s clip, shows timeline + Play orb + search bar
   - Clicking a step button extends clip (calls `extendTo`)
   - Typing in SearchBar → live `/search-songs`; **clicking a result submits guess immediately** (no confirm button)
   - Correct → goes to `reveal` and plays from `start_sec + play_sec` continuously
   - "رد کردن" (skip) → `reveal` with `correct: false`
3. `reveal` — shows cover + title + artist + year + earned points, plays song continuously in background, has "Next track" button
4. Run is **unlimited** — user presses "End" button to see ResultScreen. No fixed run length.

### Audio streaming with seek
- `/audio/{filename}` in `main.py` implements **HTTP Range requests** (206 Partial Content). Needed for browser audio seek. Do not replace with `StaticFiles`.

### Cover art
- `GET /api/game/cover/{song_id}` reads the first APIC frame from the MP3 via mutagen.
- If missing, frontend shows a fallback (first letter of title).
- `scripts/embed_covers.py` fills missing covers from iTunes Search API.

### Artist splitting
- `song.artist` is stored as a comma-separated string. `split_artists()` in `game.py` splits it.
- `/search-artists?q=` groups all songs by split artist (so "Future" shows even in collabs).
- `/random-song?artist=Future` matches if `Future` is **one of** the split artists (works for features).

## API Endpoints

**Game (`/api/game`)**
- `GET /score-table` → `[{step_sec, play_sec, score}]`
- `GET /random-song?genre=&year_from=&year_to=&artist=&difficulty=` → song + one random start_point
- `GET /search-songs?q=` → title/artist matches with cover available via `/cover/{id}`
- `GET /search-artists?q=` → `[{artist, song_id, count}]` (uses `song_id` for cover)
- `GET /genres` → distinct genre list
- `GET /cover/{song_id}` → binary image (or 404)

**Admin (`/api/admin`)**
- `GET /songs?needs_review=true` → songs with 0 start_points
- `GET /songs/{id}` → full song + start_points
- `PATCH /songs/{id}` → edit title/artist/year/genre
- `POST /songs/{id}/start-points` → add a start point
- `PATCH /start-points/{id}` → edit start_sec, difficulty, label, is_active
- `DELETE /start-points/{id}`

**Auth (`/api/auth`) — currently DISABLED in main.py**
- `POST /register`, `POST /login`, `GET /me`. Needs `pip install email-validator` to enable.

## How to add songs

1. Put MP3s in `backend/public/audio/`
2. Run `F:\music-guess-game\add-songs.bat` (imports to DB + embeds covers from iTunes)
3. Reload `/admin`

## Known limitations / TODO for future dev

- **Auth is disabled** — `auth.py` files exist, `AuthProvider` exists, but `main.py` doesn't include `auth.router`. To re-enable: `pip install email-validator`, uncomment `from .routers import auth` and `app.include_router(auth.router, prefix="/api/auth")`, and wrap Setup screen with login UI.
- **Multiplayer not implemented** — `Room`/`RoomPlayer` models exist as scaffold, no WebSocket code yet. Plan: WebSocket + server-timestamp audio sync + lives (2 each) + chat + elimination.
- **Admin panel has no auth** — fine for localhost, not for deployment.
- **MP3 files not in git** — each dev needs to add their own.
- **Persian font** — uses CSS `font-family: "B Nazanin"` which only works if the font is installed locally. For web deployment, embed via `@font-face`.
- **Difficulty is a label only** — no enforcement on song content; the user defines difficulty per start_point manually in admin.

## Development notes

- Backend runs on `:8000`, frontend on `:5173`. Vite proxies `/api` and `/audio` to `:8000`.
- On Windows, `start-all.bat` first kills any process on ports 8000/5173 (uses `netstat` + `taskkill`).
- `App.tsx` pushes a history entry when a run starts so the **browser back button** returns to Setup instead of leaving the app (SPA behavior).
- Persian text uses CSS class `.fa` (B Nazanin bold). Numbers shown in UI are always English digits.