"""Offline checks for the combined app and translation budget."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from size_report import budget, check_metadata, installed_size


class SizeTests(unittest.TestCase):
    def test_thresholds(self):
        for size, state in ((409599, "ok"), (409600, "warning"),
                            (524288, "warning"), (524289, "over")):
            self.assertEqual(budget(size), state)

    def test_metadata(self):
        name = "luci-app-firewall-manager"
        filename = name + "-1.0_rc1-r3.apk"
        data = (f"info:\n  name: {name}\n  version: 1.0_rc1-r3\n  origin: {name}\n"
                f"  license: Apache-2.0\n  url: https://github.com/thilob/{name}\npaths:\n")
        check_metadata(data, filename)
        with self.assertRaises(ValueError):
            check_metadata(data + "      - name: preview.js.o\n", filename)
        with self.assertRaises(ValueError):
            check_metadata(data.replace("  license: Apache-2.0\n", ""), filename)
        for wrong in ("license: MIT", "origin: /home/build", "origin: |", "url: https://example.org", "version: 0.9-r1"):
            with self.assertRaises(ValueError):
                check_metadata(data.replace("paths:", "  " + wrong + "\npaths:"), filename)

    def test_apk(self):
        data = "info:\n  arch: noarch\n  installed-size: 4199\npaths: # 14 items\n"
        self.assertEqual(installed_size(data), 4199)
        for invalid in ("", data.replace("noarch", "x86_64"), data.replace("4199", "-1")):
            with self.assertRaises(ValueError):
                installed_size(invalid)


if __name__ == "__main__":
    unittest.main()
