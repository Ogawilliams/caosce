@echo off
cd /d "%~dp0"
node.exe --env-file=.env scripts/run-installed.cjs
pause
