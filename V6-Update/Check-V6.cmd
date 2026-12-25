@echo off
setlocal
cd /d "%~dp0.."
if not exist "compose.yaml" (
  echo Place the V6-Update folder beside compose.yaml in your existing Codeverse folder.
  pause
  exit /b 1
)
where py >nul 2>&1
if not errorlevel 1 (
  py -3 -I "V6-Update\apply.py" --check
) else (
  docker run --rm --network none -v "%CD%\V6-Update:/work/V6-Update" -v "%CD%\api:/work/api" -v "%CD%\web:/work/web" -v "%CD%\tests:/work/tests" -v "%CD%\compose.yaml:/work/compose.yaml:ro" -w /work python:3.12-slim python -I V6-Update/apply.py --check
)
if errorlevel 1 (
  echo Update stopped. See README.md in V6-Update.
  pause
  exit /b 1
)
pause
