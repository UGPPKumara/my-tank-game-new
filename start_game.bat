@echo off
title Tank Battle Server
color 0a
cls

echo ==========================================
echo      SETTING UP ONLINE TANK BATTLE
echo ==========================================
echo.

echo 1. Checking for Node.js...
node -v >nul 2>&1
if %errorlevel% neq 0 (
    color 0c
    echo ERROR: Node.js is NOT installed!
    echo Please install Node.js from https://nodejs.org/
    echo.
    pause
    exit
)
echo Node.js is found.
echo.

echo 2. Installing Game Dependencies...
call npm install
echo.

echo 3. Starting Game Server...
echo.
echo    Open your browser to: http://localhost:3000
echo    (I will try to open it for you now...)
echo.
timeout /t 3 >nul
start http://localhost:3000

echo STARING SERVER... (Keep this window OPEN!)
node server.js
pause
