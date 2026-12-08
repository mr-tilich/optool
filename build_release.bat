@echo off
setlocal enabledelayedexpansion

set "ROOT_DIR=%~dp0"
set "BACKEND_DIR=%ROOT_DIR%backend"
set "VENV_PY=%BACKEND_DIR%\.venv\Scripts\python.exe"
set "SIDECAR_DIR=%ROOT_DIR%src-tauri\binaries"
set "SIDECAR_EXE=%SIDECAR_DIR%\asus-op-backend-x86_64-pc-windows-msvc.exe"

echo ==========================================
echo   ASUS OP System - Release Builder
echo ==========================================
echo.

:: Optional version bump argument (e.g. build_release.bat 0.0.2)
if not "%~1"=="" (
    set "NEW_VER=%~1"
    set "NEW_VER=!NEW_VER:v=!"
    echo [1/4] Updating version to !NEW_VER! across project files...
    "%VENV_PY%" -c "import json, re, pathlib; v = '!NEW_VER!'; r = pathlib.Path(r'%ROOT_DIR%'); p = r/'package.json'; d = json.loads(p.read_text(encoding='utf-8')); d['version'] = v; p.write_text(json.dumps(d, indent=2)+'\n', encoding='utf-8'); t = r/'src-tauri'/'tauri.conf.json'; td = json.loads(t.read_text(encoding='utf-8')); td['version'] = v; td['app']['windows'][0]['title'] = f'ASUS OP System v{v}'; t.write_text(json.dumps(td, indent=2)+'\n', encoding='utf-8'); c = r/'src-tauri'/'Cargo.toml'; c.write_text(re.sub(r'(?m)^version\s*=\s*\"[^\"]+\"', f'version = \"{v}\"', c.read_text(encoding='utf-8'), count=1), encoding='utf-8'); u = r/'backend'/'app'/'updater.py'; u.write_text(re.sub(r'(?m)^APP_VERSION\s*=\s*\"[^\"]+\"', f'APP_VERSION = \"{v}\"', u.read_text(encoding='utf-8'), count=1), encoding='utf-8'); print('Version set to', v)"
    if errorlevel 1 exit /b 1
)

:: Step 1: Build standalone Python backend sidecar via PyInstaller
echo [2/4] Building standalone Python backend sidecar...
if not exist "%SIDECAR_DIR%" mkdir "%SIDECAR_DIR%"
pushd "%BACKEND_DIR%"
"%VENV_PY%" -m PyInstaller --noconfirm --clean --onefile --noconsole ^
    --name asus-op-backend-x86_64-pc-windows-msvc ^
    --distpath "%SIDECAR_DIR%" ^
    --hidden-import uvicorn.logging ^
    --hidden-import uvicorn.loops.auto ^
    --hidden-import uvicorn.protocols.http.auto ^
    --hidden-import uvicorn.lifespan.on ^
    --hidden-import multipart ^
    run.py
if errorlevel 1 (
    popd
    echo [ERROR] PyInstaller sidecar build failed.
    exit /b 1
)
popd

if not exist "%SIDECAR_EXE%" (
    echo [ERROR] Expected sidecar binary not found: %SIDECAR_EXE%
    exit /b 1
)

:: Step 2: Build Tauri NSIS Windows Installer
echo [3/4] Building Windows Setup Installer [NSIS]...
pushd "%ROOT_DIR%"
call npm.cmd run tauri -- build --bundles nsis
if errorlevel 1 (
    popd
    echo [ERROR] Tauri NSIS build failed.
    exit /b 1
)
popd

echo.
echo [4/4] Build complete! Installer location:
dir /b "%ROOT_DIR%src-tauri\target\release\bundle\nsis\*.exe"
echo Full folder: %ROOT_DIR%src-tauri\target\release\bundle\nsis\
echo.
echo To publish to GitHub Releases:
echo   git add -A ^&^& git commit -m "release: vX.Y.Z" ^&^& git push
echo   gh release create vX.Y.Z "src-tauri\target\release\bundle\nsis\*setup.exe" --title "ASUS OP System vX.Y.Z" --notes "Release notes"
endlocal
