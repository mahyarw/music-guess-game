@echo off
cd /d "%~dp0"

echo ========================================
echo  Checking git status...
echo ========================================
git status --short
echo.

set /p MSG="Commit message (default: update project): "
if "%MSG%"=="" set MSG=update project

echo.
echo ========================================
echo  Staging all changes...
echo ========================================
git add -A

echo.
echo ========================================
echo  Committing...
echo ========================================
git commit -m "%MSG%"
if errorlevel 1 (
  echo.
  echo Nothing to commit (no changes detected).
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
  echo !!! Push failed. You probably need to pull first.
  echo Run sync.bat first, resolve any conflicts, then try again.
  pause
  exit /b 1
)

echo.
echo ========================================
echo  Done. All changes are on GitHub.
echo ========================================
pause