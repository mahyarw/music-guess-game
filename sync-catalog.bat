@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat

if "%1"=="export" goto export
if "%1"=="import" goto import
if "%1"=="pull" goto pull

echo Usage: sync-catalog.bat [export^|import^|pull]
echo.
echo   export   Export current DB songs/start_points to songs_catalog.json
echo   import   Import songs_catalog.json into local DB (replaces start_points)
echo   pull     Import from catalog, safe (--merge, doesn't delete local start_points)
pause
exit /b 0

:export
python scripts\export_catalog.py
pause
exit /b 0

:import
python scripts\import_catalog.py
pause
exit /b 0

:pull
python scripts\import_catalog.py --merge
pause
exit /b 0