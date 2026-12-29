"""Generate the public LuCI catalog on the build host."""
import json
from pathlib import Path
import re
import sys

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = Draft202012Validator(json.loads((ROOT / "template-schema.json").read_text()))


def catalog(directory=ROOT / "templates"):
    result = []
    public = (directory / "public.txt").read_text().splitlines()
    if not public or len(set(public)) != len(public):
        raise ValueError("Leere oder doppelte Vorlagenliste")
    for key in public:
        if not re.fullmatch(r"[a-z][a-z0-9-]{0,47}", key):
            raise ValueError(f"Ungültige Vorlagen-ID {key}")
        path = directory / f"{key}.json"
        if path.is_symlink() or path.stat().st_size > 65536:
            raise ValueError(f"Ungültige Vorlagendatei {key}")
        entry = json.loads(path.read_text(encoding="utf-8"))
        VALIDATOR.validate(entry)
        for service in entry["services"]:
            for field in ("source_port", "destination_port"):
                value = service.get(field, [])
                for port in value if isinstance(value, list) else [value]:
                    if isinstance(port, str):
                        low, high = map(int, port.split("-"))
                        if not low < high <= 65535:
                            raise ValueError(f"Ungültiger Portbereich in {key}")
        ids = [item["id"] for item in entry["services"]]
        if entry["id"] != key or len(ids) != len(set(ids)):
            raise ValueError(f"ID-Konflikt in {key}")
        result.append(entry)
    return result


if __name__ == "__main__":
    data = json.dumps(catalog(), ensure_ascii=False, separators=(",", ":"))
    Path(sys.argv[1]).write_text(data + "\n", encoding="utf-8")
