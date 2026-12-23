@echo off
setlocal
cd /d "%~dp0"

echo ================================================
echo   Edit Admin Files
echo ================================================
echo.

if /i "%~1"=="py" goto :only_py
if /i "%~1"=="html" goto :only_html
if /i "%~1"=="all" goto :both

:both
echo Opening BOTH files in Notepad...
notepad "backend\app\routers\admin.py"
notepad "backend\app\static\admin\index.html"
goto :restart

:only_py
echo Opening admin.py in Notepad...
notepad "backend\app\routers\admin.py"
goto :restart

:only_html
echo Opening index.html in Notepad...
notepad "backend\app\static\admin\index.html"
goto :restart

:restart
echo.
echo Files closed. Restarting backend to apply changes...

:: Kill any process on port 8000 (old backend)
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do (
    echo Killing PID %%a on port 8000...
    taskkill /F /PID %%a >nul 2>&1
)
timeout /t 1 >nul

:: Start fresh backend
cd /d "%~dp0backend"
start "Backend" cmd /k uvicorn app.main:app --reload

echo.
echo ================================================
echo   DONE!
echo ================================================
echo.
echo   - Backend restarted in a new window
echo   - Frontend (if running) still works - no restart needed
echo   - In browser: Ctrl+Shift+R to see HTML changes
echo.
pause