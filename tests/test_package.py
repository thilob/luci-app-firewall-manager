"""Struktur der statischen LuCI-App 0.1 ohne Buildbaum prüfen."""
import json
import re
import unittest
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[1] / "luci-app-firewall-manager"
MENU = PACKAGE / "root/usr/share/luci/menu.d/luci-app-firewall-manager.json"
VIEW = PACKAGE / "htdocs/luci-static/resources/view/firewall-manager.js"


def unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Doppelter JSON-Schlüssel")
    return result


class PackageTests(unittest.TestCase):
    def test_menu(self):
        menu = json.loads(MENU.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        self.assertEqual(list(menu), ["admin/network/firewall-manager"])
        page = menu["admin/network/firewall-manager"]
        self.assertEqual(page["title"], "Firewall Manager")
        self.assertEqual(page["action"], {"type": "view", "path": VIEW.stem})
        self.assertNotIn("depends", page)
        self.assertTrue(VIEW.is_file())

    def test_no_acl_or_backend(self):
        # 0.1 benötigt weder rpcd-Rechte noch Installationsskripte.
        files = {p for p in (PACKAGE / "root").rglob("*") if p.is_file()}
        self.assertEqual(files, {MENU})
        self.assertEqual(list(PACKAGE.rglob("*.json")), [MENU])
        makefile = (PACKAGE / "Makefile").read_text(encoding="utf-8")
        self.assertIn("include $(TOPDIR)/feeds/luci/luci.mk", makefile)
        self.assertRegex(makefile, r"(?m)^LUCI_DEPENDS:=\+luci-base$")

    def test_static_view(self):
        source = VIEW.read_text(encoding="utf-8")
        self.assertIn("return view.extend({", source)
        self.assertEqual(re.findall(r"""['"]require ([^'"]+)['"]""", source), ["view"])
        for handler in ("handleSave", "handleSaveApply", "handleReset"):
            self.assertRegex(source, rf"\b{handler}:\s*null\b")
        self.assertNotRegex(source, r"\b(?:uci|rpc|fs)\.|\bfetch\s*\(")


if __name__ == "__main__":
    unittest.main()
