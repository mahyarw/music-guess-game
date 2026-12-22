@echo off
echo ========================================
echo  Killing old backend and frontend...
echo ========================================

for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000 ^| findstr LISTENING') do (
    echo Killing PID %%a on port 8000
    taskkill /F /PID %%a >nul 2>&1
)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do (
    echo Killing PID %%a on port 5173
    taskkill /F /PID %%a >nul 2>&1
)

timeout /t 2 /nobreak >nul

echo.
echo ========================================
echo  Starting BACKEND on http://localhost:8000
echo ========================================
start "MusicGuess - Backend" cmd /k "cd /d %~dp0backend && call .venv\Scripts\activate.bat && uvicorn app.main:app --reload"

timeout /t 3 /nobreak >nul

echo.
echo ========================================
echo  Starting FRONTEND on http://localhost:5173
echo ========================================
start "MusicGuess - Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ========================================
echo  Done. Two new windows opened:
echo    - Backend  (uvicorn)
echo    - Frontend (vite)
echo  Open http://localhost:5173 in your browser
echo ========================================
timeout /t 3 /nobreak >nul