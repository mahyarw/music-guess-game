@echo off
cd /d "%~dp0"
title Push All - music-guess-game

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
set "MSG="
set /p MSG=Commit message (Enter for 'update'): 
if "%MSG%"=="" set MSG=update
git commit -m "%MSG%"
:after_commit1

echo [4/7] Pulling latest from GitHub...
git pull --rebase origin main
if errorlevel 1 (
  echo.
  echo Pull failed. Resolve conflicts, then run push-all again.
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
  echo Nothing to send. Catalog already in sync.
  pause
  exit /b 0
)
git commit -m "chore: merge catalogs"

echo [7/7] Pushing to GitHub...
git push origin main
if errorlevel 1 (
  echo Push failed.
  pause
  exit /b 1
)

echo.
echo Done. Everything is on GitHub.
pause