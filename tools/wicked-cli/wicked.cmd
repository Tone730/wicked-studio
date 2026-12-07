@echo off
setlocal
cd /d "%~dp0"
if exist "dist\wicked-ascii.exe" (
  "dist\wicked-ascii.exe" %*
) else (
  python wicked_ascii.py %*
)
endlocal
