@echo off
cd /d "%~dp0"
title Pull All - music-guess-game

echo ========================================
echo  Step 1: Discarding local catalog changes...
echo ========================================
git checkout -- backend/songs_catalog.json

echo.
echo ========================================
echo  Step 2: Pulling everything from GitHub...
echo ========================================
git pull origin main
if errorlevel 1 (
  echo.
  echo !!! Pull failed. Check the error above.
  echo You may need to commit local changes first, then run push-all.bat.
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Step 3: Importing catalog into DB...
echo ========================================
cd backend
call .venv\Scripts\activate.bat
python scripts\import_catalog.py

echo.
echo ========================================
echo  Done. Open http://localhost:8000/admin
echo ========================================
pause