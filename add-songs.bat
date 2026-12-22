@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat
echo ========================================
echo  Compressing new MP3 files...
echo ========================================
python scripts\compress_songs.py
echo.
echo ========================================
echo  Importing MP3 metadata...
echo ========================================
python scripts\import_songs.py
echo.
echo ========================================
echo  Embedding missing covers...
echo ========================================
python scripts\embed_covers.py
echo.
echo ========================================
echo  Exporting catalog...
echo ========================================
python scripts\export_catalog.py
echo.
echo ========================================
echo  Done. Run publish.bat to push the new songs to GitHub.
echo ========================================
pause