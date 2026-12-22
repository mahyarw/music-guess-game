@echo off
cd /d "%~dp0"
title Pull All - music-guess-game

echo [1/7] Snapshotting local DB...
cd backend
call .venv\Scripts\activate.bat
python scripts\merge_sync.py prepare
if errorlevel 1 (
  echo Failed to snapshot DB.
  pause
  exit /b 1
)

echo [2/7] Discarding local catalog file...
cd ..
git checkout -- backend/songs_catalog.json

echo [3/7] Committing local code changes...
git add -A
git diff --cached --quiet
if %errorlevel% equ 0 goto after_commit1
git commit -m "chore: auto-commit before pull"
:after_commit1

echo [4/7] Pulling latest from GitHub...
git pull --rebase origin main
if errorlevel 1 (
  echo.
  echo Pull failed. Resolve conflicts, then run pull-all again.
  cd backend
  python scripts\merge_sync.py cleanup
  pause
  exit /b 1
)

echo [5/7] Merging catalogs and importing to DB...
cd backend
python scripts\merge_sync.py merge
python scripts\import_catalog.py
python scripts\merge_sync.py cleanup

echo [6/7] Committing merged catalog...
cd ..
git add -A
git diff --cached --quiet
if %errorlevel% equ 0 (
  echo Nothing new. Already in sync.
  echo Open http://localhost:8000/admin
  pause
  exit /b 0
)
git commit -m "sync: merge catalogs from remote"

echo [7/7] Pushing merged catalog back...
git push origin main
if errorlevel 1 (
  echo Push failed.
  pause
  exit /b 1
)

echo.
echo Done. Open http://localhost:8000/admin
pause