"""Offline tests for the development host."""
import json
import unittest
import sys
from tempfile import TemporaryDirectory
from pathlib import Path
from jsonschema import Draft202012Validator, ValidationError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from build_catalog import catalog

SCHEMA = json.loads((ROOT / "template-schema.json").read_text(encoding="utf-8"))
VALIDATOR = Draft202012Validator(SCHEMA)
CATALOG = {p.stem: json.loads(p.read_text(encoding="utf-8"))
           for p in (ROOT / "templates").glob("*.json")}


class CatalogTests(unittest.TestCase):
    def test_schema(self):
        Draft202012Validator.check_schema(SCHEMA)
        self.assertTrue(CATALOG)
        for key, entry in CATALOG.items():
            with self.subTest(template=key):
                VALIDATOR.validate(entry)
                self.assertEqual(key, entry["id"])
                ids = [s["id"] for s in entry["services"]]
                self.assertEqual(len(ids), len(set(ids)))

    def test_public_catalog(self):
        public = catalog()
        self.assertGreaterEqual(sum(len(t["services"]) for t in public), 20)
        self.assertTrue({"web", "mail", "dns", "mqtt", "ldap"} <= {t["id"] for t in public})
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            (directory / "web.json").write_text(json.dumps(CATALOG["web"]))
            (directory / "private.json").write_text("{}")
            index = directory / "public.txt"
            index.write_text("web")
            self.assertEqual(catalog(directory), [CATALOG["web"]])
            for bad in ["web\nweb", "../web", "", "private"]:
                index.write_text(bad)
                with self.assertRaises((ValueError, ValidationError)):
                    catalog(directory)
            index.write_text("web")
            duplicate = dict(CATALOG["web"], services=[CATALOG["web"]["services"][0]] * 2)
            (directory / "web.json").write_text(json.dumps(duplicate))
            with self.assertRaises(ValueError):
                catalog(directory)

    def test_invalid_values(self):
        base = CATALOG["web"]
        for change in ({"destination_port": 0}, {"destination_port": 65536},
                       {"protocol": "shell"}, {"selected": True}, {"extra": "x"}):
            with self.assertRaises(ValidationError):
                VALIDATOR.validate(dict(base, services=[dict(base["services"][0], **change)]))
        for change in ({"directions": []}, {"directions": ["unknown"]}, {"services": []}):
            with self.assertRaises(ValidationError):
                VALIDATOR.validate(dict(base, **change))

    def test_dhcp(self):
        for v, client, server in [(4, 68, 67), (6, 546, 547)]:
            for kind, src, dst in [("request", client, server), ("reply", server, client)]:
                t = CATALOG[f"dhcp{v}-{kind}"]
                self.assertEqual(t["family"], f"ipv{v}")
                self.assertEqual(set(t["directions"]), {"input", "output"})
                s, = t["services"]
                self.assertEqual((s["protocol"], s["source_port"], s["destination_port"]),
                                 ("udp", src, dst))

    def test_separate_services(self):
        for key, wanted, ports in [("web", {"https"}, [443]),
                                   ("mail", {"smtp", "imaps"}, [25, 993])]:
            self.assertEqual(sorted((s["protocol"], s["destination_port"])
                                    for s in CATALOG[key]["services"] if s["id"] in wanted),
                             [("tcp", p) for p in ports])


if __name__ == "__main__":
    unittest.main()
