"""Abnahme in einer frischen QEMU-Sitzung, ausschließlich über serielle Konsole und Loopback."""
import os
import sys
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
                        browser.page(True, True)
                    if args[0]:
                        browser.library(args[2] if len(args) > 2 else "en")
                        browser.matrix(args[2] if len(args) > 2 else "en")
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


upgrade = sys.argv[1:] == ["--upgrade"]
if not upgrade and not (lab / "packages.img").is_file():
    raise SystemExit("Zuerst tools/lab-sign ausführen")

preview = sys.argv[1:] == ["--preview"]
mode = "--upgrade" if upgrade else "--preview" if preview else "--test"
preview_port = int(os.environ["FM_PREVIEW_PORT"]) if preview else None
logfile = f"preview-{preview_port}-serial.log" if preview else "test-serial.log"
if sys.argv[1:] in (["--management"], ["--objects"]):
    mode, logfile = "--management", "management-serial.log"
vm = pexpect.spawn("tools/lab-vm " + mode, encoding="utf-8", codec_errors="replace", timeout=120)
try:
    with (lab / logfile).open("w") as log:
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
        if mode == "--management":
            import lab_browser
            lab_browser.BASE = lab_browser.BASE.replace(":18082/", ":18084/")
            if sys.argv[1:] == ["--objects"]:
                import lab_objects as scenario
            else:
                import lab_management as scenario
            run("apk --no-network add /mnt/*.apk")
            verify("Installation")
            scenario.verify(run)
            sys.exit(0)
        if upgrade:
            import lab_upgrade
            lab_upgrade.verify(run, os.environ["FM_UPGRADE_VERSION"])
            sys.exit(0)
        if preview:
            print(run("apk --no-network add /mnt/*.apk"))
            run(f"test -s {menu} && apk info -e luci-i18n-firewall-manager-de")
            verify("Vorschau")
            print(f"VM bereit unter http://127.0.0.1:{preview_port}/cgi-bin/luci/admin/network/firewall-manager")
            try:
                vm.expect(pexpect.EOF, timeout=None)
            except KeyboardInterrupt:
                pass
            sys.exit(0)
        check_pages((False, False))
        for filename in run("printf '%s\\n' /mnt/*.apk").splitlines():
            with chrome() as browser:
                browser.install(Path(filename).name)
        run("apk info -e luci-app-firewall-manager && apk info -e luci-i18n-firewall-manager-de")
        run(f"test -s {menu}")
        verify("Installiert")
        check_pages((True, True), (True, True, "de"), (False, True))
        verify("Nach Seitenaufruf")
        if sys.argv[1:] == ["--groups"] and not failures:
            import lab_groups
            marker, ids = lab_groups.create(run)
            run("fw4 check")
            vm.sendline("reboot")
            vm.expect("Please press Enter to activate this console", timeout=180)
            vm.sendline()
            vm.expect("root@[^:]*:.*# ")
            run("until pidof uhttpd >/dev/null; do sleep 1; done")
            time.sleep(5)
            run("mount -t tmpfs tmpfs /etc/apk/repositories.d")
            stored = state("Nach Neustart")
            lab_groups.simulation(run, marker)
            catalog = "/www/luci-static/resources/firewallmanager/catalog.json"
            run(f"cp {catalog} /tmp/catalog.orig && sed -i 's/Webserver/Updated/g' {catalog}")
            lab_groups.verify(run, marker, ids)
            lab_groups.templates(marker)
            lab_groups.conflicts(marker)
            run(f"cp /tmp/catalog.orig {catalog}")
            if state("Nach Vorlagenwechsel und Sitzungstests") != stored:
                raise RuntimeError("Persistente Firewall unerwartet geändert")
            lab_groups.routing(run, marker)
            baseline = state("Vor Deinstallation")
        print(run("apk --no-network del luci-i18n-firewall-manager-de luci-app-firewall-manager"))
        run(f"test ! -e {menu} && test -f /usr/share/luci/menu.d/luci-app-firewall.json")
        check_pages((False, False))
        verify("Entfernt")
finally:
    vm.close(force=True)

if failures:
    raise SystemExit(f"{len(failures)} Browserprüfungen fehlgeschlagen")
print("VM-Abnahme bestanden")
