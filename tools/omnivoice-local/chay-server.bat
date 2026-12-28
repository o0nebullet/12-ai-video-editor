@echo off
setlocal
cd /d %~dp0
set HF_HOME=%~dp0hf-cache
set TEMP=%~dp0tmp
set TMP=%~dp0tmp
if not exist tmp mkdir tmp
if not exist .venv\Scripts\python.exe (
  echo Chua cai. Bam dup cai-dat.bat truoc.
  pause
  exit /b 1
)
echo Mo may chu OmniVoice tai http://localhost:8001
echo Giu cua so nay mo khi dung Timeline Studio. Dong cua so la tat may chu.
.venv\Scripts\python.exe server.py
pause
