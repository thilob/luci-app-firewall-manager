"""Struktur der LuCI-App ohne Buildbaum prüfen."""
import json
import re
import unittest
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[1] / "luci-app-firewall-manager"
MENU = PACKAGE / "root/usr/share/luci/menu.d/luci-app-firewall-manager.json"
ACL = PACKAGE / "root/usr/share/rpcd/acl.d/luci-app-firewall-manager.json"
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

    def test_scoped_acl(self):
        acl = json.loads(ACL.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        configs = {PACKAGE.name: "firewall", PACKAGE.name + "-groups": "firewall_manager"}
        self.assertEqual(set(acl), set(configs))
        for key, config in configs.items():
            self.assertEqual(set(acl[key]), {"description", "read", "write"})
            for mode in ("read", "write"):
                self.assertEqual(acl[key][mode], {"uci": [config]})
        files = {p for p in (PACKAGE / "root").rglob("*") if p.is_file()}
        self.assertEqual(files, {MENU, ACL, PACKAGE / "root/etc/config/firewall_manager"})
        self.assertEqual(set(PACKAGE.rglob("*.json")), {MENU, ACL})
        makefile = (PACKAGE / "Makefile").read_text(encoding="utf-8")
        self.assertIn("include $(TOPDIR)/feeds/luci/luci.mk", makefile)
        self.assertIn("call BuildPackage", makefile)
        self.assertRegex(makefile, r"(?m)^LUCI_DEPENDS:=\+luci-base$")

    def test_read_only_view(self):
        source = VIEW.read_text(encoding="utf-8")
        self.assertIn("return view.extend({", source)
        self.assertEqual(re.findall(r"""['"]require ([^'"]+)['"]""", source), ["view", "firewallmanager.session as session", "firewallmanager.editor as editor", "ui", "firewallmanager.catalog as library", "firewallmanager.matrix as matrix", "firewallmanager.templates as templates", "firewallmanager.conflicts as conflicts", "firewallmanager.simulation as simulation", "firewallmanager.objectview as objectview"])
        for handler in ("handleSave", "handleSaveApply", "handleReset"):
            self.assertRegex(source, rf"\b{handler}:\s*null\b")
        modules = VIEW.parent.parent / "firewallmanager"
        session = (modules / "session.js").read_text()
        self.assertEqual(set(re.findall(r"\buci\.(\w+)", session)),
                         {"callLoad", "changes", "callAdd", "callOrder", "callSet", "callDelete"})
        for path in modules.glob("*.js"):
            self.assertNotRegex(path.read_text(), r"innerHTML|\.(?:callApply|apply|revert|commit|exec)\(")
        module = (VIEW.parent.parent / "firewallmanager/catalog.js").read_text()
        preview = (VIEW.parent.parent / "firewallmanager/preview.js").read_text()
        self.assertNotRegex(preview, r"\b(?:uci|rpc|fs|request)\.|innerHTML|fetch\s*\(")
        self.assertNotRegex(module, r"\b(?:uci|rpc|fs)\.|request\.(?!get)")
        self.assertIn("request.get(L.resource('firewallmanager/catalog.json'))", module)
        self.assertNotRegex(source, r"\b(?:rpc|fs)\.|\bfetch\s*\(")


if __name__ == "__main__":
    unittest.main()
