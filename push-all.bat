@echo off
cd /d "%~dp0"
title Push All - music-guess-game

echo ========================================
echo  Git status:
echo ========================================
git status --short
echo.

echo ========================================
echo  Staging all changes...
echo ========================================
git add -A

echo.
echo ========================================
echo  Checking staged changes...
echo ========================================
git diff --cached --quiet
if %errorlevel% equ 0 (
  echo No staged changes. Nothing to commit.
  echo.
  pause
  exit /b 0
)

set /p MSG="Commit message (Enter for 'update project'): "
if "%MSG%"=="" set MSG=update project

echo.
echo ========================================
echo  Committing: %MSG%
echo ========================================
git commit -m "%MSG%"

echo.
echo ========================================
echo  Pushing to GitHub...
echo ========================================
git push origin main

echo.
echo ========================================
echo  Done. Check above for any errors.
echo ========================================
pause