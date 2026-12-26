"""Measure OpenWrt APK metadata, independent of host filesystem block sizes."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / ".lab"
SDK = LAB / "sdk"
WARN = 400 * 1024
LIMIT = 512 * 1024


def budget(size):
    if size > LIMIT:
        return "over"
    if size >= WARN:
        return "warning"
    return "ok"


def installed_size(dump):
    info = dump.split("\npaths:", 1)[0]
    match = re.search(r"^  installed-size: ([0-9]+)$", info, re.M)
    if not match or "  arch: noarch\n" not in info:
        raise ValueError("Keine architekturunabhängige APK mit gültiger Größenangabe")
    return int(match[1])


def main():
    report = {"utc": datetime.now(timezone.utc).isoformat(), "packages": {}}
    for path in map(Path, sys.argv[1:]):
        dump = subprocess.check_output([SDK / "staging_dir/host/bin/apk",
                                        "adbdump", "--allow-untrusted", path], text=True)
        size = installed_size(dump)
        report["packages"][path.name] = {"installed": size, "archive": path.stat().st_size}
        print(f"{path.name}  {size} Byte installiert")
    if len(report["packages"]) != 2:
        raise SystemExit("App und deutsches Sprachpaket erforderlich")
    total = sum(p["installed"] for p in report["packages"].values())
    report.update(installed=total, budget=budget(total))
    with (LAB / "sizes.jsonl").open("a", encoding="utf-8") as log:
        print(json.dumps(report), file=log)
    print(f"Gesamt {total} Byte ({total / 1024:.2f} KiB), Ziel maximal 512 KiB")
    if budget(total) == "over":
        raise SystemExit("WR3000-Größenziel überschritten")
    if budget(total) == "warning":
        print("Warnung: 400 KiB erreicht", file=sys.stderr)


if __name__ == "__main__":
    main()
