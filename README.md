# ASUS OP System

Windows desktop sales analytics workstation (Tauri v2 + React/Tailwind + bundled Python FastAPI/SQLite) for weekly distributor Excel updates (`All Disti` sheet).

## For End Users (Install & Auto-Update)
1. Download the latest Windows Setup Installer (`ASUS OP System_x.y.z_x64-setup.exe`) from [GitHub Releases](https://github.com/mr-tilich/optool/releases/latest) and run it (no Python or Node installation required).
2. Open **ASUS OP System** and click **1. Load Raw Data** to import your weekly `.xlsx` workbook (`All Disti` sheet).
3. Your imported data is stored locally in `%LOCALAPPDATA%\ASUS OP System\sales.db` and preserved across app updates.
4. To update later, click **vX.Y.Z · Check Updates** in the top-right bar (the app also checks automatically on startup) to download and install new releases directly from inside the app.

## For Developers

### Local Run
- Double-click `start_all.bat` for the native desktop app (or `start_all.bat --web` for browser mode at `http://localhost:1420`).
- Run backend tests: `npm run test:backend`

### Build & Publish a New Release (e.g. `v0.0.2`)
```powershell
build_release.bat 0.0.2
git add -A
git commit -m "release: v0.0.2"
git push
gh release create v0.0.2 "src-tauri\target\release\bundle\nsis\*setup.exe" --title "ASUS OP System v0.0.2" --notes "What's new in v0.0.2"
```
Once published, existing users will automatically see the update prompt in-app and can upgrade with one click.
