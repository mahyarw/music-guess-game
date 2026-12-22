@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat
echo ========================================
echo  Importing new MP3 files...
echo ========================================
python scripts\import_songs.py
echo.
echo ========================================
echo  Embedding missing covers...
echo ========================================
python scripts\embed_covers.py
echo.
echo ========================================
echo  Done. Refresh the admin panel or game.
echo ========================================
pause