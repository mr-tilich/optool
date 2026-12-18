from __future__ import annotations

import json
import re
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python scripts/bump_version.py <version>")

    version = sys.argv[1].strip().lstrip("vV")
    if not re.match(r"^\d+\.\d+\.\d+$", version):
        raise SystemExit(f"Invalid semantic version: {version}")

    root = Path(__file__).resolve().parents[1]

    # 1. package.json
    pkg_path = root / "package.json"
    pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
    pkg["version"] = version
    pkg_path.write_text(json.dumps(pkg, indent=2) + "\n", encoding="utf-8")

    # 2. src-tauri/tauri.conf.json
    tauri_path = root / "src-tauri" / "tauri.conf.json"
    tauri_cfg = json.loads(tauri_path.read_text(encoding="utf-8"))
    tauri_cfg["version"] = version
    tauri_cfg["app"]["windows"][0]["title"] = f"ASUS OP System v{version}"
    tauri_path.write_text(json.dumps(tauri_cfg, indent=2) + "\n", encoding="utf-8")

    # 3. src-tauri/Cargo.toml
    cargo_path = root / "src-tauri" / "Cargo.toml"
    cargo_text = cargo_path.read_text(encoding="utf-8")
    cargo_text = re.sub(
        r'(?m)^version\s*=\s*"[^"]+"',
        f'version = "{version}"',
        cargo_text,
        count=1,
    )
    cargo_path.write_text(cargo_text, encoding="utf-8")

    # 4. backend/app/updater.py
    updater_path = root / "backend" / "app" / "updater.py"
    updater_text = updater_path.read_text(encoding="utf-8")
    updater_text = re.sub(
        r'(?m)^APP_VERSION\s*=\s*"[^"]+"',
        f'APP_VERSION = "{version}"',
        updater_text,
        count=1,
    )
    updater_path.write_text(updater_text, encoding="utf-8")

    # 5. src/App.tsx & src/components/UpdateModal.tsx fallback labels
    app_path = root / "src" / "App.tsx"
    app_text = app_path.read_text(encoding="utf-8")
    app_text = re.sub(
        r"useState\('[0-9]+\.[0-9]+\.[0-9]+'\)",
        f"useState('{version}')",
        app_text,
        count=1,
    )
    app_path.write_text(app_text, encoding="utf-8")

    modal_path = root / "src" / "components" / "UpdateModal.tsx"
    modal_text = modal_path.read_text(encoding="utf-8")
    modal_text = re.sub(
        r"info\?\.current_version \?\? '[0-9]+\.[0-9]+\.[0-9]+'",
        f"info?.current_version ?? '{version}'",
        modal_text,
    )
    modal_path.write_text(modal_text, encoding="utf-8")

    print(f"Updated version to {version}")


if __name__ == "__main__":
    main()
