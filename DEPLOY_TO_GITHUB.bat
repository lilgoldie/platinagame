@echo off
title PLATINA GAME - GITHUB DEPLOY
cd /d "%~dp0"

echo ========================================
echo   PLATINA GAME - GITHUB PUBLISHER
echo ========================================
echo.

echo [1/6] Enter your GitHub username:
set /p GITHUB_USER=Username: 

echo.
echo [2/6] Enter repository name (example: platina-game):
set /p REPO_NAME=Repo name: 

echo.
echo [3/6] Cleaning old git data...
if exist ".git" rmdir /s /q .git

echo.
echo [4/6] Initializing new repository...
git init
git checkout -b gh-pages

echo.
echo [5/6] Adding game files...
git add index.html game.js style.css *.png *.mp3
git commit -m "Platina Game - Initial Release"

echo.
echo ========================================
echo   ACTION REQUIRED!
echo ========================================
echo.
echo 1. Open this link in browser:
echo    https://github.com/new
echo.
echo 2. Repository name: %REPO_NAME%
echo 3. Make it PUBLIC (important!)
echo 4. DO NOT add README or .gitignore
echo 5. Click "Create repository"
echo.
echo After creating, press any key here...
pause >nul

echo.
echo [6/6] Uploading to GitHub...
git remote add origin https://github.com/%GITHUB_USER%/%REPO_NAME%.git
git push -u origin gh-pages

echo.
echo ========================================
echo   DEPLOYMENT COMPLETE!
echo ========================================
echo.
echo Your game is now live at:
echo https://%GITHUB_USER%.github.io/%REPO_NAME%/
echo.
echo (May take 1-2 minutes to activate)
echo.
echo To update game later, run this script again.
echo.
pause
