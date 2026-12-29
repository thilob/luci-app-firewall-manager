"""Generate synthetic UCI data and test in-place upgrades in the disposable guest."""
from pathlib import Path
import sys
import time

COUNT = 500
GROUP = "fm_g_" + "a" * 32


def fixture(directory):
    with (directory / "fixture").open("w") as stream:
        for i in range(1, COUNT + 1):
            stream.write(f"""
config rule 'fm_r_{i:032x}'
    option name 'Scale-{i:04d}'
    option src 'lan'
    option dest 'wan'
    option proto 'tcp'
    option dest_port '{10000+i}'
    option target 'DROP'
""")
    (directory / "metadata").write_text(f"""
config group '{GROUP}'
    option name 'Upgrade'
    list member 'fm_r_{1:032x}'
    list member 'fm_r_{COUNT:032x}'
""")


def verify(run, current):
    from lab_browser import chrome

    hashes = "sha256sum /etc/config/firewall /etc/config/firewall_manager"
    for version in ("0.8-r2", "0.9-r1", "1.0_rc1-r4", "1.1-r2", current):
        run(f"apk --no-network add /mnt/*-{version}.apk")
        for package in ("luci-app-firewall-manager", "luci-i18n-firewall-manager-de"):
            run(f"apk list --installed | grep -F '{package}-{version} '")
        if version == "0.8-r2":
            run("cat /mnt/fixture >> /etc/config/firewall && cat /mnt/metadata >> /etc/config/firewall_manager")
            before = run(hashes)
        if run(hashes) != before:
            raise RuntimeError(f"UCI configuration changed during upgrade to {version}")
        print("Upgrade fixture OK", version)
    run("fw4 check")
    with chrome() as browser:
        for language in ("de", "en"):
            start = time.monotonic()
            browser.page(True, True, language)
            elapsed = time.monotonic() - start
            names = browser.js("""Array.from(new Set(document.querySelector(
                'div[data-tab="inventory"]').textContent.match(/Scale-[0-9]{4}/g) || []))""")
            if names != [f"Scale-{i:04d}" for i in range(1, COUNT + 1)]:
                raise RuntimeError(f"Inventory count or order incorrect ({len(names)})")
            if not browser.js(f"""!!document.querySelector('[data-group="{GROUP}"]')"""):
                raise RuntimeError("Missing group")
            print(f"{COUNT} additional rules and group OK, {language}, {elapsed:.2f} s")
    if run(hashes) != before or run("uci changes"):
        raise RuntimeError("Configuration changed after display")
    print("Upgrade and scale test passed")


if __name__ == "__main__":
    fixture(Path(sys.argv[1]))
