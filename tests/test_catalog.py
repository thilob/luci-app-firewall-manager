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
    def test_port_ranges(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "public.txt").write_text("web\n")
            template = json.loads(json.dumps(CATALOG["web"]))
            for port, valid in (([80, "8080-8090"], True), ("1-65535", True), ("1-65536", False),
                                ("90-80", False), ([80] * 33, False), ([], False)):
                template["services"][0]["destination_port"] = port
                (root / "web.json").write_text(json.dumps(template))
                if valid:
                    self.assertEqual(catalog(root), [template])
                else:
                    with self.assertRaises((ValueError, ValidationError)):
                        catalog(root)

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

    def test_routing(self):
        routing = {s["id"]: (s["protocol"], s.get("destination_port"), t["family"])
                   for t in catalog() if t["category"] == "Routing" for s in t["services"]}
        self.assertEqual(routing, {
            "bgp": ("tcp", 179, "any"), "rip": ("udp", 520, "ipv4"), "ripng": ("udp", 521, "ipv6"),
            "babel": ("udp", 6696, "any"), "olsr": ("udp", 698, "any"),
            "bfd-control": ("udp", 3784, "any"), "bfd-echo": ("udp", 3785, "any"),
            "bfd-multi": ("udp", 4784, "any"), "ldp-udp": ("udp", 646, "any"),
            "ldp-tcp": ("tcp", 646, "any"), "ospfv2": ("89", None, "ipv4"),
            "ospfv3": ("89", None, "ipv6"), "eigrp": ("88", None, "any"),
            "pim": ("103", None, "any"), "vrrp": ("112", None, "any")
        })
        for key in ("routing-rip", "routing-ripng", "routing-mesh", "routing-ip",
                    "routing-ospfv2", "routing-ospfv3", "routing-ldp"):
            self.assertEqual(set(CATALOG[key]["directions"]), {"input", "output"})
        base = CATALOG["routing-ospfv2"]
        for change in ({"source_port": 89}, {"destination_port": 89}, {"protocol": "all"},
                       {"protocol": "tcp"}, {"protocol": "udp"}, {"protocol": 89}):
            with self.assertRaises(ValidationError):
                VALIDATOR.validate(dict(base, services=[dict(base["services"][0], **change)]))

    def test_applications(self):
        apps = {s["id"]: (s["protocol"], s.get("destination_port"))
                for t in catalog() for s in t["services"]}
        for key, proto, port in [
            ("rdp-tcp", "tcp", 3389), ("rdp-udp", "udp", 3389), ("smb", "tcp", 445),
            ("ipp", "tcp", 631), ("postgresql", "tcp", 5432), ("dot", "tcp", 853),
            ("doq", "udp", 853), ("wireguard", "udp", 51820), ("snmp", "udp", 161),
            ("radius-auth", "udp", 1812), ("sips", "tcp", 5061), ("amqps", "tcp", 5671),
            ("mdns", "udp", 5353)
        ]:
            self.assertEqual(apps[key], (proto, port))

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
