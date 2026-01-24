@echo off
title Platina Game Server & Bot
echo Starting Backend (Bot + Database)...
start "Platina Backend" python backend.py

timeout /t 2 >nul

echo Starting Tunnel Manager...
start "Tunnel Manager" python run_tunnel.py

echo.
echo ===================================================
echo  SERVER STARTED!
echo  1. Bot window is open.
echo  2. Tunnel window is open (Wait for URL found).
echo.
echo  Now type '@YourBotName orbit' in Telegram!
echo ===================================================
pause
