@echo off
setlocal
cd /d "%~dp0"
docker compose version >nul 2>&1
if errorlevel 1 goto dockererror
docker info >nul 2>&1
if errorlevel 1 goto dockererror
docker run --rm -it --network none -v "%CD%:/setup" -w /setup python:3.12-slim python -I setup_gmail.py
if errorlevel 1 goto failed
echo Building Codeverse and starting its database, API and web app...
docker compose up -d --build --wait web
if errorlevel 1 goto failed
docker compose exec -T api python -m app.mail
if errorlevel 1 goto failed
echo Open http://localhost:3000/#register or use the PORT in .env if you changed it.
pause
exit /b 0
:dockererror
echo Start Docker Desktop with Linux containers and wait for the engine to start.
goto failed
:failed
echo Setup did not complete. See docs\GMAIL.md for help. Keep .env private.
pause
exit /b 1
