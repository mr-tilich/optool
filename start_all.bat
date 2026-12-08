@echo off
setlocal enabledelayedexpansion

set "ROOT_DIR=%~dp0"
set "BACKEND_DIR=%ROOT_DIR%backend"
set "VENV_PY=%BACKEND_DIR%\.venv\Scripts\python.exe"
set "RELEASE_EXE=%ROOT_DIR%src-tauri\target\release\asus-op-system.exe"
set "API_PORT=8765"
set "UI_PORT=1420"
set "UI_URL=http://localhost:%UI_PORT%"
set "API_HEALTH_URL=http://127.0.0.1:%API_PORT%/api/health"

echo ==========================================
echo   ASUS OP System - Desktop Launcher
echo ==========================================
echo.

if not exist "%BACKEND_DIR%\run.py" (
    echo [ERROR] Could not find "%BACKEND_DIR%\run.py"
    exit /b 1
)

if not exist "%ROOT_DIR%package.json" (
    echo [ERROR] Could not find "%ROOT_DIR%package.json"
    exit /b 1
)

:: Install frontend dependencies if missing
if not exist "%ROOT_DIR%node_modules" (
    echo [Setup] Installing frontend dependencies...
    pushd "%ROOT_DIR%"
    call npm.cmd install
    if errorlevel 1 (
        popd
        echo [ERROR] npm install failed.
        exit /b 1
    )
    popd
)

:: Create Python virtual environment if missing
if not exist "%VENV_PY%" (
    echo [Setup] Creating Python backend virtual environment...
    python -m venv "%BACKEND_DIR%\.venv"
    if errorlevel 1 (
        echo [ERROR] Failed to create Python venv. Please check Python installation.
        exit /b 1
    )
    "%BACKEND_DIR%\.venv\Scripts\pip.exe" install -r "%BACKEND_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] Failed to install Python backend dependencies.
        exit /b 1
    )
)

:: Optional browser fallback mode (--web / --browser / --no-open)
if /I "%~1"=="--web" goto :WEB_MODE
if /I "%~1"=="--browser" goto :WEB_MODE
if /I "%~1"=="--no-open" goto :WEB_MODE

:: Optional hot-reload Tauri dev mode (--dev)
if /I "%~1"=="--dev" goto :TAURI_DEV

:: Default: Native Windows Desktop Application
call :CLEAN_STALE_PORT %API_PORT% "%API_HEALTH_URL%" "Backend"

if exist "%RELEASE_EXE%" (
    echo [App] Opening ASUS OP System desktop application...
    pushd "%ROOT_DIR%"
    start "" "%RELEASE_EXE%"
    popd
    goto :END
)

:TAURI_DEV
echo [App] Launching ASUS OP System [Tauri desktop dev mode]...
call :CLEAN_STALE_PORT %API_PORT% "%API_HEALTH_URL%" "Backend"
call :CLEAN_STALE_PORT %UI_PORT% "%UI_URL%" "Frontend"
pushd "%ROOT_DIR%"
call npm.cmd run tauri:dev
set "EXIT_CODE=!errorlevel!"
popd
exit /b !EXIT_CODE!

:WEB_MODE
echo [Mode] Starting Browser Mode [FastAPI %API_PORT% + Vite %UI_PORT%]...

set "API_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%API_PORT% .*LISTENING"') do set "API_PID=%%P"
if defined API_PID (
    curl.exe -s -f -m 2 "%API_HEALTH_URL%" >nul 2>&1
    if errorlevel 1 (
        echo [Backend] Cleaning up stale process on port %API_PORT% [PID !API_PID!]...
        taskkill /PID !API_PID! /F >nul 2>&1
        set "API_PID="
    )
)

if not defined API_PID (
    echo [1/2] Starting FastAPI Backend on http://127.0.0.1:%API_PORT% ...
    start "ASUS OP Backend (%API_PORT%)" cmd /c "cd /d "%ROOT_DIR%" && "%VENV_PY%" "%BACKEND_DIR%\run.py""
) else (
    echo [1/2] FastAPI Backend is already running on port %API_PORT% [PID !API_PID!].
)

set "UI_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%UI_PORT% .*LISTENING"') do set "UI_PID=%%P"
if defined UI_PID (
    curl.exe -s -f -m 2 "%UI_URL%" >nul 2>&1
    if errorlevel 1 (
        echo [Frontend] Cleaning up stale process on port %UI_PORT% [PID !UI_PID!]...
        taskkill /PID !UI_PID! /F >nul 2>&1
        set "UI_PID="
    )
)

if not defined UI_PID (
    echo [2/2] Starting Vite UI on %UI_URL% ...
    start "ASUS OP Frontend (%UI_PORT%)" cmd /c "cd /d "%ROOT_DIR%" && npm.cmd run dev:frontend"
) else (
    echo [2/2] Vite UI is already running on port %UI_PORT% [PID !UI_PID!].
)

echo.
echo Waiting for services to respond...
set /a ATTEMPTS=0
:WAIT_LOOP
set /a ATTEMPTS+=1
ping -n 2 127.0.0.1 >nul
curl.exe -s -f -m 2 "%API_HEALTH_URL%" >nul 2>&1
set "API_OK=%errorlevel%"
curl.exe -s -f -m 2 "%UI_URL%" >nul 2>&1
set "UI_OK=%errorlevel%"

if "%API_OK%"=="0" if "%UI_OK%"=="0" (
    echo [OK] Both services are ready.
    goto :WEB_READY
)

if !ATTEMPTS! geq 20 (
    echo [WARN] Services took longer than expected [API=!API_OK!, UI=!UI_OK!].
    goto :WEB_READY
)
goto :WAIT_LOOP

:WEB_READY
echo.
echo ==========================================
echo   ASUS OP System [Browser Mode]
echo   UI      : %UI_URL%
echo   Backend : %API_HEALTH_URL%
echo   Desktop : start_all.bat
echo ==========================================
echo.

if /I "%~1"=="--no-open" goto :END

start "" "%UI_URL%"
echo Tip: Close the two service windows to stop services.
echo.
pause
goto :END

:CLEAN_STALE_PORT
set "_PORT=%~1"
set "_URL=%~2"
set "_LABEL=%~3"
set "_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%_PORT% .*LISTENING"') do set "_PID=%%P"
if defined _PID (
    curl.exe -s -f -m 2 "%_URL%" >nul 2>&1
    if errorlevel 1 (
        echo [%_LABEL%] Cleaning up stale process on port %_PORT% [PID !_PID!]...
        taskkill /PID !_PID! /F >nul 2>&1
    )
)
exit /b 0

:END
endlocal
exit /b 0
