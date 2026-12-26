"""Abnahme in einer frischen QEMU-Sitzung, ausschließlich über serielle Konsole und Loopback."""
import os
from pathlib import Path
import time
import traceback

import pexpect
from lab_browser import chrome

lab = Path(os.environ["LAB"])


def run(command):
    vm.sendline("printf '\\n__BEGIN_%s__\\n' OK; " + command + """; printf '\\n__END_%s__\\n' "$?" """)
    vm.expect_exact("__BEGIN_OK__")
    vm.expect(r"__END_(\d+)__")
    output = vm.before.replace("\r", "").strip()
    if vm.match.group(1) != "0":
        raise RuntimeError(f"{command}: {output}")
    return output


failures = []


def check_pages(*cases):
    try:
        with chrome() as browser:
            for args in cases:
                try:
                    browser.page(*args)
                    if args == (True, True):
                        browser.compare_inventory()
                except Exception as error:
                    failures.append(error)
                    traceback.print_exc()
    except Exception as error:
        failures.append(error)
        traceback.print_exc()


def state(label):
    output = run("sha256sum /etc/config/firewall && uci changes firewall")
    print(label, output)
    return output


def verify(label):
    if state(label) != baseline:
        raise RuntimeError("Firewallzustand abweichend")


if not (lab / "packages.img").is_file():
    raise SystemExit("Zuerst tools/lab-sign ausführen")

vm = pexpect.spawn("tools/lab-vm", encoding="utf-8", codec_errors="replace", timeout=120)
try:
    with (lab / "serial.log").open("w") as log:
        vm.logfile_read = log
        vm.expect("Please press Enter to activate this console")
        vm.sendline()
        vm.expect("root@[^:]*:.*# ")
        run("until pidof uhttpd >/dev/null; do sleep 1; done")
        time.sleep(5)
        run("mount -o ro /dev/vdb /mnt && cp /mnt/test.pem.pub /etc/apk/keys/")
        # Öffentliche Paketlisten in der isolierten VM ausblenden.
        run("mount -t tmpfs tmpfs /etc/apk/repositories.d")
        print(run("cat /etc/openwrt_release"))
        menu = "/usr/share/luci/menu.d/luci-app-firewall-manager.json"
        run(f"test ! -e {menu} && test -f /usr/share/luci/menu.d/luci-app-firewall.json")
        baseline = state("Vorher")
        check_pages((False, False))
        for filename in run("printf '%s\\n' /mnt/*.apk").splitlines():
            with chrome() as browser:
                browser.install(Path(filename).name)
        run("apk info -e luci-app-firewall-manager && apk info -e luci-i18n-firewall-manager-de")
        run(f"test -s {menu}")
        verify("Installiert")
        check_pages((True, True), (True, True, "de"), (False, True))
        verify("Nach Seitenaufruf")
        print(run("apk --no-network del luci-i18n-firewall-manager-de luci-app-firewall-manager"))
        run(f"test ! -e {menu} && test -f /usr/share/luci/menu.d/luci-app-firewall.json")
        check_pages((False, False))
        verify("Entfernt")
finally:
    vm.close(force=True)

if failures:
    raise SystemExit(f"{len(failures)} Browserprüfungen fehlgeschlagen")
print("VM-Abnahme bestanden")
