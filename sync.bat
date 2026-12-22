@echo off
cd /d "%~dp0"
title Sync (merge + push) - music-guess-game

echo ========================================
echo  Step 1: Snapshotting local DB...
echo ========================================
cd backend
call .venv\Scripts\activate.bat
python scripts\merge_sync.py prepare

echo.
echo ========================================
echo  Step 2: Pulling latest from GitHub...
echo ========================================
cd ..
git checkout -- backend/songs_catalog.json
git pull origin main
if errorlevel 1 (
  echo.
  echo Pull failed. Check the error above.
  echo If you have uncommitted changes in other files, run push-all.bat first.
  cd backend
  python scripts\merge_sync.py cleanup
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Step 3: Merging local + remote catalogs...
echo ========================================
cd backend
python scripts\merge_sync.py merge

echo.
echo ========================================
echo  Step 4: Importing merged catalog into DB...
echo ========================================
python scripts\import_catalog.py

echo.
echo ========================================
echo  Step 5: Committing and pushing merged catalog...
echo ========================================
python scripts\merge_sync.py cleanup
cd ..

git add backend/songs_catalog.json
git commit -m "chore: merge catalogs from both devs"
if errorlevel 1 (
  echo.
  echo Nothing to commit - catalogs already in sync.
  pause
  exit /b 0
)

git push origin main
if errorlevel 1 (
  echo.
  echo Push failed. Retry after checking network.
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Done. Both catalogs merged and synced.
echo ========================================
pause