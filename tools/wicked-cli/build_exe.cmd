@echo off
setlocal
cd /d "%~dp0"
python -m pip install pyinstaller --disable-pip-version-check
python -m PyInstaller --onefile --name wicked-ascii --distpath dist --workpath build --specpath . wicked_ascii.py
echo.
echo EXE created at: %~dp0dist\wicked-ascii.exe
endlocal
