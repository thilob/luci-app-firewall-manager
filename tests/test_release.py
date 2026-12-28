"""Cross-check LuCI version labels, catalogs and local build metadata."""
from collections import Counter
import gettext
import io
from pathlib import Path
import re
import subprocess
import unittest

APP = Path(__file__).resolve().parents[1] / "luci-app-firewall-manager"


class ReleaseTests(unittest.TestCase):
    def test_version(self):
        makefile = (APP / "Makefile").read_text()
        version = re.search(r"^PKG_VERSION:=(.+)$", makefile, re.M).group(1)
        display = "Version " + version.replace("_rc", " RC")
        view = (APP / "htdocs/luci-static/resources/view/firewall-manager.js").read_text()
        self.assertIn(f"_('{display}')", view)
        self.assertIn("PKG_PO_VERSION:=$(PKG_VERSION)-r$(PKG_RELEASE)", makefile)
        self.assertIn("PKG_URL:=https://github.com/thilob/luci-app-firewall-manager", makefile)

    def test_license(self):
        self.assertIn("PKG_LICENSE:=Apache-2.0", (APP / "Makefile").read_text())
        license_text = (APP.parent / "LICENSE").read_text()
        self.assertIn("Apache License", license_text)
        self.assertIn("Version 2.0, January 2004", license_text)
        self.assertIn("END OF TERMS AND CONDITIONS", license_text)

    def test_translation(self):
        po = APP / "po/de/firewall-manager.po"
        pot = APP / "po/templates/firewall-manager.pot"
        compiled = subprocess.check_output(["msgfmt", "--check", "-o", "-", po])
        catalog = gettext.GNUTranslations(io.BytesIO(compiled))
        self.assertEqual(catalog.info()["language"], "de")
        self.assertEqual(catalog.gettext("Packet simulation"), "Paketsimulation")
        # Compare actual compiled messages. Fuzzy and empty translations are omitted by msgfmt.
        entries = [key for key in catalog._catalog if key]
        self.assertEqual(len(entries), pot.read_text().count("\nmsgid "))
        for key in entries:
            value = catalog.gettext(key)
            self.assertTrue(value.strip(), key)
            self.assertEqual(Counter(re.findall(r"%[sd]", key)), Counter(re.findall(r"%[sd]", value)), key)


if __name__ == "__main__":
    unittest.main()
