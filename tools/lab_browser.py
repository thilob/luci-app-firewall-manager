"""LuCI über eine temporäre lokale Chrome-Sitzung prüfen."""
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.request import urlopen

from websocket import create_connection

BASE = "http://127.0.0.1:18082/cgi-bin/luci/admin/network/"


def wait(check, timeout=45):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        result = check()
        if result:
            return result
        time.sleep(0.35)
    raise TimeoutError("Zeitüberschreitung beim Laden von LuCI")


@contextmanager
def chrome(username="root"):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        proc = subprocess.Popen([
            "google-chrome-stable", "--headless", "--no-first-run",
            "--disable-background-networking", "--disable-sync", "--no-proxy-server",
            "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank",
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            path = Path(profile) / "DevToolsActivePort"
            wait(path.exists, 15)
            port = int(path.read_text().splitlines()[0])
            with urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5) as response:
                target = next(t for t in json.load(response) if t["type"] == "page")
            connection = create_connection(target["webSocketDebuggerUrl"], suppress_origin=True, timeout=30)
            try:
                browser = Browser(connection)
                browser.login(username)
                yield browser
            finally:
                connection.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)
            time.sleep(0.5)


class Browser:
    def __init__(self, connection):
        self.socket = connection
        self.counter = 0
        self.errors = []
        self.call("Runtime.enable")
        self.call("Network.enable")
        self.call("Network.setCacheDisabled", cacheDisabled=True)

    def call(self, method, **params):
        self.counter += 1
        self.socket.send(json.dumps(dict(id=self.counter, method=method, params=params)))
        while True:
            msg = json.loads(self.socket.recv())
            if msg.get("method") == "Runtime.exceptionThrown":
                detail = msg["params"]["exceptionDetails"]
                self.errors.append(detail.get("exception", {}).get("description", detail["text"]))
            if msg.get("method") == "Runtime.consoleAPICalled" and msg["params"]["type"] == "error":
                self.errors.append(str(msg["params"]["args"]))
            if msg.get("id") == self.counter:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg["result"]

    def js(self, expression):
        result = self.call("Runtime.evaluate", expression=expression, returnByValue=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"]["text"])
        return result["result"].get("value")

    def login(self, username):
        self.call("Page.navigate", url=BASE + "firewall/zones")
        wait(lambda: self.js("document.readyState === 'complete' && !!document.querySelector('[name=luci_password]')"))
        self.js(f"document.querySelector('[name=luci_username]').value = {json.dumps(username)}")
        self.js("document.querySelector('[name=luci_password]').form.submit()")
        wait(lambda: self.js("!!document.querySelector('#view .cbi-map')"))
        if self.errors:
            print("Anmeldephase", self.errors)
            self.errors.clear()

    def page(self, manager, installed, lang="en"):
        route = "firewall-manager" if manager else "firewall/zones"
        self.call("Page.navigate", url="about:blank")
        wait(lambda: self.js("location.href === 'about:blank'"))
        self.call("Network.setExtraHTTPHeaders", headers={"Accept-Language": lang})
        self.call("Page.navigate", url=BASE + route)
        expected = ("Zonenweiterleitungen" if lang == "de" else "Zone forwarding") if manager else "General Settings"

        def loaded():
            return self.js(f"document.querySelector('#view')?.innerText.includes({json.dumps(expected)})")

        try:
            wait(loaded)
            # Das Bootstrap-Menü wird unabhängig von der View geladen.
            wait(lambda: self.js("""!!document.querySelector('#topmenu a[href$="/network/firewall"]')"""))
        except TimeoutError:
            print(self.js("document.body.innerText.slice(0, 500)"), self.errors)
            raise
        present = self.js("""!!document.querySelector('a[href$="/network/firewall-manager"]')""")
        if present != installed:
            raise RuntimeError(f"Menüeintrag unerwartet: {present}")
        if manager and self.js("!!document.querySelector('#view [data-tab=inventory] button, #view [data-tab=inventory] input')"):
            raise RuntimeError("Unerwartete Schaltfläche")
        if self.errors:
            errors, self.errors = self.errors, []
            raise RuntimeError(errors)
        print("Browser OK", route, lang, "Menü", present)

    def install(self, filename):
        """Signierte APK vom Testlaufwerk über System → Software installieren."""
        self.call("Page.navigate", url=BASE.replace("network/", "system/package-manager"))
        print("Öffne Software", filename)
        wait(lambda: self.js("!!document.querySelector('input[name=install]:enabled')"))
        self.js(f"""const field = document.querySelector('input[name=install]');
            field.value = {json.dumps('/mnt/' + filename)};
            field.nextElementSibling.click()""")
        self.js("""document.querySelector('.modal [data-command="install"]').click()""")
        print("Installation bestätigt", filename)
        wait(lambda: self.js("!!document.querySelector('.modal .button-row .btn')"), 90)
        result = self.js("document.querySelector('.modal').innerText")
        if "failed with code" in result or "--allow-untrusted" in result:
            raise RuntimeError(result)
        print("LuCI Software", filename, result[:200])
        self.js("document.querySelector('.modal .button-row .btn').click()")

    def compare_inventory(self):
        """Compare ordered UCI section IDs with the two standard LuCI grids."""
        if not self.js("""document.querySelectorAll('#fm-forwarding tr[data-sid]').length === 1 &&
            document.querySelector('#fm-forwarding tbody').innerText.includes('lan') &&
            document.querySelector('#fm-forwarding tbody').innerText.includes('wan')"""):
            raise RuntimeError("Standardweiterleitung lan → wan fehlt")
        self.js("document.querySelector('#fm-rule summary').focus()")
        self.call("Input.dispatchKeyEvent", type="keyDown", text="\r", key="Enter", code="Enter", windowsVirtualKeyCode=13)
        self.call("Input.dispatchKeyEvent", type="keyUp", key="Enter", code="Enter", windowsVirtualKeyCode=13)
        wait(lambda: self.js("!!document.querySelector('#fm-rule details[open]')"), 5)
        names = self.js("""Array.from(document.querySelectorAll('#fm-rule tr[data-sid]'),
            row => row.cells[1].textContent)""")
        for kind, route in (("zone", "zones"), ("rule", "rules")):
            current = self.js(f"""Array.from(document.querySelectorAll('#fm-{kind} tbody tr[data-sid]'),
                row => row.dataset.sid)""")
            if not current:
                raise RuntimeError(f"VM-Testdaten fehlen: {kind}")
            self.call("Page.navigate", url=BASE + "firewall/" + route)
            wait(lambda: self.js(f"location.pathname.endsWith('/firewall/{route}') && !!document.querySelector('#view .cbi-map tr[data-sid]')"))
            standard = self.js("""Array.from(document.querySelectorAll('#view .cbi-map tr[data-sid]'),
                row => row.dataset.sid)""")
            if current != standard or self.errors:
                raise RuntimeError(f"{kind}: {current} / {standard}, {self.errors}")
            if kind == "rule":
                titles = self.js("""Array.from(document.querySelectorAll('#view .cbi-map tr[data-sid]'),
                    row => row.dataset.title)""")
                if names != titles:
                    raise RuntimeError(f"Regelnamen weichen ab: {names} / {titles}")
            print("Abgleich mit Standard-LuCI", kind, len(current), "OK")
            if kind == "zone":
                self.page(True, True)

    def library(self, lang):
        self.js("""document.querySelector('li[data-tab="conflicts"] a').click()""")
        wait(lambda: self.js("!!document.querySelector('#fm-conflicts')?.offsetWidth"), 6)
        if self.js("document.querySelector('#fm-conflicts').innerText.includes('Allow-IGMP')"):
            raise RuntimeError("IGMP als TCP/UDP-Überschneidung angezeigt")
        print("Regelanalyse ohne IGMP-Fehlhinweis OK", lang)
        self.js("""document.querySelector('li[data-tab="library"] a').click()""")
        wait(lambda: self.js("!!document.querySelector('#fm-search')?.offsetWidth"), 6)
        selection = "document.querySelectorAll('#fm-library input:checked').length"
        if self.js(selection) or self.js("document.querySelectorAll('#fm-library tbody tr').length") < 20:
            raise RuntimeError("Fehlerhafte Dienstliste oder Vorauswahl")

        def search(term, expected):
            self.js(f"""document.querySelector('#fm-search').value = {json.dumps(term)};
                document.querySelector('#fm-search').dispatchEvent(new Event('input'))""")
            result = self.js("""Array.from(document.querySelectorAll('#fm-library tbody input'))
                .filter(box => box.closest('tr').style.display !== 'none').map(box => box.value)""")
            if sorted(result) != sorted(expected):
                raise RuntimeError(f"Suche {term}: {result}")

        search("443", ["web/https", "web/quic"])
        search("IP 89", ["routing-ospfv2/ospfv2", "routing-ospfv3/ospfv3"])
        search("BGP", ["routing-bgp/bgp"])
        search("UDP 51820", ["vpn/wireguard"])
        search("RDP", ["remote-desktop/rdp-tcp", "remote-desktop/rdp-udp"])
        search("TCP 443", ["web/https"])
        self.js("""document.querySelector('#fm-library input[value="web/https"]').click()""")
        self.js("document.querySelector('#fm-draft summary').click()")

        def field(name, value):
            self.js(f"""(() => {{
                const input = document.getElementById('fm-{name}');
                input.value = {json.dumps(value)};
                input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
            }})()""")

        def preview():
            return self.js("""document.querySelector('#fm-preview').click();
                document.querySelector('#fm-result').innerText""")

        field("direction", "forward")
        field("src", "lan")
        field("dest", "wan")
        field("family", "ipv4")
        field("target", "ACCEPT")
        field("dest_ip", "192.0.2.10")
        result = preview()
        for token in ("FORWARD", "option dest_port '443'", "option dest_ip '192.0.2.10'",
                      "option proto 'tcp'", "Nur Entwurf" if lang == "de" else "Draft only"):
            if token not in result:
                raise RuntimeError(f"Vorschau fehlerhaft {result}")
        router = "Dieser Router" if lang == "de" else "This router"
        for direction in ("forward", "input", "output"):
            field("direction", direction)
            for target in ("ACCEPT", "REJECT", "DROP"):
                field("target", target)
                result = preview()
                data = self.js("""(() => {
                    const route = document.querySelector('#fm-result .fm-route');
                    if (!route) return null;
                    const track = route.querySelector('.fm-route-track');
                    const endpoints = Array.from(track.querySelectorAll('.fm-endpoint strong'),
                        node => node.textContent);
                    return [endpoints, track.innerText, route.querySelector('figcaption').innerText,
                        track.querySelectorAll('.fm-link')[1].textContent];
                })()""")
                expected = [router if direction == "output" else "lan", router if direction == "input" else "wan"]
                if not data or data[0] != expected or data[3] != ("→" if target == "ACCEPT" else "⊣"):
                    raise RuntimeError(f"Paketweg {direction} {target}: {result}")
                for token in [*expected, direction.upper(), target, "TCP", "IPv4", "443", "192.0.2.10"]:
                    if token not in data[1] or token not in data[2]:
                        raise RuntimeError(f"Text und Grafik weichen ab: {token} {data}")
        print("Paketweg und Erklärung OK", lang, 9)
        field("dest_ip", "2001:db8::1")
        if self.js("document.querySelector('#fm-result').textContent") or "config rule" in preview():
            raise RuntimeError("Veraltete oder ungültige Vorschau")
        field("family", "ipv6")
        field("direction", "forward")
        field("src_ip", "2001:db8:1::10")
        field("group", "Web IPv6")
        field("target", "REJECT")
        search("443", ["web/https", "web/quic"])
        self.js("""document.querySelector('#fm-library input[value="web/quic"]').click()""")
        preview()
        routes = self.js("""Array.from(document.querySelectorAll('#fm-result .fm-route'), route =>
            [route.querySelector('.fm-route-track').innerText, route.querySelector('figcaption').innerText,
             route.parentElement.querySelector('pre').innerText])""")
        if len(routes) != 2:
            raise RuntimeError(f"Zwei Paketwege erwartet: {routes}")
        for (track, sentence, diff), protocol in zip(routes, ("tcp", "udp")):
            for token in ("2001:db8:1::10", "2001:db8::1", "IPv6", "443", "REJECT", protocol.upper()):
                if token not in track or token not in sentence:
                    raise RuntimeError(f"IPv6-Paketweg: {token} fehlt")
            if f"option proto '{protocol}'" not in diff or "option family 'ipv6'" not in diff:
                raise RuntimeError(f"UCI-Differenz passt nicht zur Grafik: {diff}")
        self.js("document.querySelector('#fm-library button').click()")
        if self.js("document.querySelectorAll('#fm-result .fm-route').length"):
            raise RuntimeError("Veraltete Paketwege nach Aufheben der Auswahl")
        field("src_ip", "")
        field("dest_ip", "")
        field("family", "ipv4")
        field("direction", "input")
        field("role", "server")
        field("target", "ACCEPT")
        self.js("""document.querySelector('#fm-library input[value="dhcp4-request/dhcpv4-anfrage"]').click()""")
        preview()
        ports = self.js("""Array.from(document.querySelectorAll('#fm-result .fm-endpoint'),
            node => node.lastElementChild.textContent)""")
        if ports != ["Port 68", "Port 67"]:
            raise RuntimeError(f"DHCP-Ports vertauscht: {ports}")
        print("IPv6, HTTPS/QUIC, DHCP und Zurücksetzen OK", lang)
        field("direction", "dnat")
        if "INPUT" not in preview():
            raise RuntimeError("Hinweis zur Portweiterleitung fehlt")
        print("Regelvorschau OK", lang)
        search("IMAPS", ["mail/imaps"])
        if self.js(selection) != 1:
            raise RuntimeError("Suche hat die Auswahl geändert")
        search("UDP 53", ["dns/dns-udp"])
        search("65536", [])
        self.js("document.querySelector('#fm-library button').click()")
        if self.js(selection) or self.errors:
            raise RuntimeError(f"Bibliotheksfehler {self.errors}")
        print("Dienstbibliothek OK", lang)

    def matrix(self, lang):
        paths = self.js("""(() => {
            const tab = key => document.querySelector('li[data-tab="' + key + '"] a').click();
            const field = key => document.getElementById('fm-' + key);
            tab('library');
            document.querySelector('#fm-library input[value="web/https"]').click();
            tab('matrix');
            const cells = Array.from(document.querySelectorAll('#fm-matrix button[data-status]'));
            return cells.map(button => {
                const {src, dest, status} = button.dataset;
                tab('matrix');
                button.click();
                const detail = field('path').innerText;
                const refs = Array.from(field('path').querySelectorAll('tr[data-sid]'), row => row.dataset.sid);
                field('open-wizard').click();
                const direction = field('direction').value;
                const ok = button.getAttribute('aria-pressed') === 'true' &&
                    field('src').value === src && field('dest').value === dest &&
                    field('draft').open && field('direction').offsetWidth > 0 &&
                    field('library').querySelectorAll('input:checked').length === 1 &&
                    !field('target').value && !field('dest_ip').value && !field('result').textContent;
                field('target').value = 'ACCEPT';
                field('dest_ip').value = '192.0.2.1';
                return {src, dest, status, direction, ok, detail, refs};
            });
        })()""")
        if len(paths) != 8:
            raise RuntimeError("Matrixachsen fehlen")
        for path in paths:
            src, dest = path["src"], path["dest"]
            direction = "output" if not src else "input" if not dest else "forward"
            if not path["ok"] or path["direction"] != direction or direction.upper() not in path["detail"]:
                raise RuntimeError(f"Pfadübergabe {path}")
            if src == dest and ("Layer 2" if lang == "de" else "layer 2") not in path["detail"]:
                raise RuntimeError(f"Diagonale {path}")
            if src == "lan" and dest == "wan" and (path["status"] != "allow" or len(path["refs"]) != 1):
                raise RuntimeError(f"Weiterleitung {path}")
            if src == "wan" and not dest and "Allow-DHCP-Renew" not in path["detail"]:
                raise RuntimeError(f"INPUT {path}")
        if self.errors:
            raise RuntimeError(self.errors)
        print("Zonenmatrix und Pfadübergabe OK", lang, len(paths))
