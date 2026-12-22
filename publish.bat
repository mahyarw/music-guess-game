@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat

echo ========================================
echo  Exporting catalog...
echo ========================================
python scripts\export_catalog.py

cd ..
echo.
echo ========================================
echo  Staging catalog and committing...
echo ========================================
git add backend/songs_catalog.json

set /p MSG="Commit message (default: update catalog): "
if "%MSG%"=="" set MSG=update catalog

git commit -m "%MSG%"
if errorlevel 1 (
  echo.
  echo Nothing to commit (catalog unchanged).
  pause
  exit /b 0
)

echo.
echo ========================================
echo  Pushing to GitHub...
echo ========================================
git push origin main
if errorlevel 1 (
  echo.
  echo !!! Push failed. Run sync.bat first to pull remote changes, then try again.
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Published! Other dev can now pull.
echo ========================================
pause