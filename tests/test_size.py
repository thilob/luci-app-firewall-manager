"""Offline checks for the combined app and translation budget."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from size_report import budget, installed_size


class SizeTests(unittest.TestCase):
    def test_thresholds(self):
        for size, state in ((409599, "ok"), (409600, "warning"),
                            (524288, "warning"), (524289, "over")):
            self.assertEqual(budget(size), state)

    def test_apk(self):
        data = "info:\n  arch: noarch\n  installed-size: 4199\npaths: # 14 items\n"
        self.assertEqual(installed_size(data), 4199)
        for invalid in ("", data.replace("noarch", "x86_64"), data.replace("4199", "-1")):
            with self.assertRaises(ValueError):
                installed_size(invalid)


if __name__ == "__main__":
    unittest.main()
