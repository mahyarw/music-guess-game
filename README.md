# Music Guess Game

A browser-based song guessing game: listen to a short clip, name the track, and earn points based on how little you needed to hear. Includes a solo mode and a real-time multiplayer mode with chat.

## Tech Stack

- **Backend**: FastAPI + SQLite + WebSocket
- **Frontend**: React (Vite) + TypeScript
- **Audio**: MP3 files in `backend/public/audio/`

## Project Structure

- `backend/` – FastAPI application (REST + WebSocket)
- `frontend/` – React client
- `docs/` – Architecture and design notes

## Getting Started

### Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload