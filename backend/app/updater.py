from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

APP_VERSION = "0.0.1"
GITHUB_REPO = os.environ.get("ASUS_OP_GITHUB_REPO", "mr-tilich/optool")
GITHUB_API_LATEST = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"


def parse_version(tag: str) -> tuple[int, ...]:
    cleaned = tag.strip().lstrip("vV")
    nums = [int(x) for x in re.findall(r"\d+", cleaned)]
    return tuple(nums) if nums else (0,)


def is_newer_version(latest: str, current: str = APP_VERSION) -> bool:
    a = list(parse_version(latest))
    b = list(parse_version(current))
    max_len = max(len(a), len(b))
    a.extend([0] * (max_len - len(a)))
    b.extend([0] * (max_len - len(b)))
    return tuple(a) > tuple(b)


def _select_windows_installer(assets: list[dict[str, Any]]) -> dict[str, Any] | None:
    exe_assets = [
        a for a in assets if str(a.get("name", "")).lower().endswith(".exe")
    ]
    for a in exe_assets:
        name = str(a.get("name", "")).lower()
        if "setup" in name or "installer" in name:
            return a
    if exe_assets:
        return exe_assets[0]
    for a in assets:
        if str(a.get("name", "")).lower().endswith(".msi"):
            return a
    return None


def check_for_update() -> dict[str, Any]:
    req = urllib.request.Request(
        GITHUB_API_LATEST,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"ASUS-OP-System/{APP_VERSION}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {
                "current_version": APP_VERSION,
                "latest_version": APP_VERSION,
                "update_available": False,
                "release_notes": "",
                "download_url": "",
                "asset_name": "",
                "asset_size": 0,
                "release_url": f"https://github.com/{GITHUB_REPO}/releases",
            }
        raise RuntimeError(f"GitHub update check failed (HTTP {exc.code})") from exc
    except Exception as exc:
        raise RuntimeError(f"Could not reach GitHub Releases: {exc}") from exc

    tag_name = str(payload.get("tag_name") or "").strip()
    latest_version = tag_name.lstrip("vV") or APP_VERSION
    asset = _select_windows_installer(payload.get("assets") or [])
    update_available = bool(asset and is_newer_version(latest_version, APP_VERSION))

    return {
        "current_version": APP_VERSION,
        "latest_version": latest_version,
        "tag_name": tag_name or f"v{latest_version}",
        "update_available": update_available,
        "release_notes": str(payload.get("body") or "").strip(),
        "published_at": str(payload.get("published_at") or ""),
        "download_url": str(asset.get("browser_download_url") or "") if asset else "",
        "asset_name": str(asset.get("name") or "") if asset else "",
        "asset_size": int(asset.get("size") or 0) if asset else 0,
        "release_url": str(
            payload.get("html_url") or f"https://github.com/{GITHUB_REPO}/releases"
        ),
    }


class UpdateDownloadManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state: dict[str, Any] = {
            "status": "idle",
            "percent": 0,
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "asset_name": "",
            "installer_path": "",
            "error": "",
        }

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._state)

    def start_download(self, download_url: str, asset_name: str) -> dict[str, Any]:
        if not download_url.startswith(("https://github.com/", "https://objects.githubusercontent.com/")):
            raise ValueError("Invalid update download URL.")

        safe_name = re.sub(r"[^A-Za-z0-9._ -]", "_", asset_name or "ASUS-OP-System-Setup.exe")
        if not safe_name.lower().endswith((".exe", ".msi")):
            safe_name += ".exe"

        with self._lock:
            if self._state["status"] == "downloading":
                return dict(self._state)
            self._state = {
                "status": "downloading",
                "percent": 0,
                "downloaded_bytes": 0,
                "total_bytes": 0,
                "asset_name": safe_name,
                "installer_path": "",
                "error": "",
            }

        thread = threading.Thread(
            target=self._download_worker,
            args=(download_url, safe_name),
            daemon=True,
        )
        thread.start()
        return self.get_status()

    def _download_worker(self, download_url: str, safe_name: str) -> None:
        update_dir = Path(tempfile.gettempdir()) / "ASUS-OP-Update"
        update_dir.mkdir(parents=True, exist_ok=True)
        dest_path = update_dir / safe_name
        tmp_path = update_dir / f"{safe_name}.part"

        req = urllib.request.Request(
            download_url,
            headers={"User-Agent": f"ASUS-OP-System/{APP_VERSION}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                total = int(resp.headers.get("Content-Length") or 0)
                downloaded = 0
                with open(tmp_path, "wb") as fh:
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        fh.write(chunk)
                        downloaded += len(chunk)
                        pct = int(downloaded * 100 / total) if total > 0 else 0
                        with self._lock:
                            self._state["downloaded_bytes"] = downloaded
                            self._state["total_bytes"] = total
                            self._state["percent"] = min(pct, 99)

            if dest_path.exists():
                dest_path.unlink()
            tmp_path.replace(dest_path)

            with self._lock:
                self._state["status"] = "ready"
                self._state["percent"] = 100
                self._state["installer_path"] = str(dest_path)
        except Exception as exc:
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
            with self._lock:
                self._state["status"] = "error"
                self._state["error"] = str(exc)

    def launch_installer(self) -> dict[str, Any]:
        status = self.get_status()
        installer_path = status.get("installer_path") or ""
        if status.get("status") != "ready" or not installer_path or not Path(installer_path).exists():
            raise RuntimeError("No downloaded installer is ready to launch.")

        creation_flags = 0
        if os.name == "nt":
            creation_flags = (
                getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
                | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
            )

        if installer_path.lower().endswith(".msi"):
            subprocess.Popen(["msiexec", "/i", installer_path], creationflags=creation_flags)
        else:
            subprocess.Popen([installer_path], creationflags=creation_flags)

        return {"launched": True, "installer_path": installer_path}


download_manager = UpdateDownloadManager()
