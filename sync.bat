@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat

echo ========================================
echo  Step 1: Exporting any local changes to catalog...
echo ========================================
python scripts\export_catalog.py

echo.
echo ========================================
echo  Step 2: Pulling latest from GitHub...
echo ========================================
cd ..
git pull origin main
if errorlevel 1 (
  echo.
  echo !!! Pull failed. Resolve conflicts manually, then run sync.bat again.
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Step 3: Importing catalog into DB...
echo ========================================
cd backend
python scripts\import_catalog.py

echo.
echo ========================================
echo  Done. Both DB and catalog are in sync.
echo ========================================
pause