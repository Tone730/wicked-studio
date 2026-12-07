@echo off
setlocal
cd /d "%~dp0"
python wicked_ascii.py %*
endlocal
