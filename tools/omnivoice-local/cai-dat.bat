@echo off
setlocal
cd /d %~dp0
set PIP_CACHE_DIR=%~dp0pip-cache
set HF_HOME=%~dp0hf-cache
set TEMP=%~dp0tmp
set TMP=%~dp0tmp
if not exist tmp mkdir tmp
where py >nul 2>nul
if %errorlevel%==0 (set PY=py -3.12) else (set PY=python)
echo Tao moi truong Python trong thu muc nay (o D)...
%PY% -m venv .venv
if errorlevel 1 goto :loi
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
echo Cai PyTorch ban CPU (may AMD khong dung CUDA)...
python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
if errorlevel 1 goto :loi
echo Cai OmniVoice...
python -m pip install omnivoice soundfile
if errorlevel 1 goto :loi
echo.
echo Cai xong. Bam dup chay-server.bat de mo may chu OmniVoice.
echo Lan chay dau se tai model ve thu muc hf-cache o D, cho vai phut.
pause
exit /b 0
:loi
echo.
echo Cai loi. Kiem tra Python 3.12 da cai chua va mang internet, roi chay lai.
pause
exit /b 1
