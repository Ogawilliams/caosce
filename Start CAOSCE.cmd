@echo off
cd /d "%~dp0"

if not exist ".env" (
  echo First start: CAOSCE will install its dependencies and prepare the database.
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\Install-CAOSCE.ps1"
  if errorlevel 1 (
    echo Setup did not complete. Read the message above, fix the listed prerequisite, then click Start CAOSCE again.
    pause
    exit /b 1
  )
)

node.exe --env-file=.env scripts/run-installed.cjs
pause

