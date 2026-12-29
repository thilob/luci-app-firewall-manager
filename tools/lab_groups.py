"""Exercise the installed app on a fresh isolated VM, never on a user-supplied host."""
import json
import secrets
import time

from lab_browser import BASE, chrome, wait


def check(value, label):
    if not value:
        raise RuntimeError(label)


class Manager:
    def __init__(self, browser, marker):
        check(BASE in ("http://127.0.0.1:18082/cgi-bin/luci/admin/network/",
                       "http://127.0.0.1:18084/cgi-bin/luci/admin/network/"), "Unexpected lab endpoint")
        self.b = browser
        self.marker = marker
        self.load()

    def js(self, body):
        result = self.b.call("Runtime.evaluate", expression="""(async () => {
            if (location.origin !== %s ||
                (await (await fetch('/fm-lab-token', {cache:'no-store'})).text()).trim() !== %s)
                throw new Error('Wrong VM');
            const uci = await L.require('uci');
            const read = () => L.require('firewallmanager.session').then(s => s.read());
            %s
        })()""" % (json.dumps(BASE.split("/cgi-bin/")[0]), json.dumps(self.marker), body), returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"]["exception"]["description"])
        return result["result"].get("value")

    def load(self):
        self.b.page(True, True)
        return self.js("return read()")

    def click(self, selector):
        self.b.js(f"""(() => {{
            const el = document.querySelector({json.dumps(selector)});
            if (!el || el.disabled) throw new Error('Missing button');
            el.click();
        }})()""")

    def action(self, name):
        self.click(f'[data-action="{name}"]')

    def tab(self, name):
        self.click(f'li[data-tab="{name}"] a')

    def preview(self, services, **kwargs):
        self.tab("library")
        values = dict(direction="forward", src="lan", dest="dmz", family="ipv4",
                      target="ACCEPT", dest_ip="192.168.40.10", group="Web", prefix="Test")
        values.update(kwargs)
        return self.b.js("""(() => {
            document.querySelector('#fm-draft').open = true;
            const boxes = Array.from(document.querySelectorAll('#fm-library tbody input'));
            for (const box of boxes)
                if (box.checked !== %s.includes(box.value.split('/')[1])) box.click();
            for (const [key, val] of Object.entries(%s)) {
                const el = document.getElementById('fm-' + key);
                el.value = val;
                el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
            }
            document.querySelector('#fm-preview').click();
            return document.querySelector('#fm-result').innerText;
        })()""" % (json.dumps(services), json.dumps(values)))

    def stage(self, expected="completed"):
        self.action("stage")
        try:
            status = wait(lambda: self.b.js("document.querySelector('[data-result]')?.dataset.result"), 18)
            check(status == expected, f"Expected {expected}, got {status}")
        except Exception:
            print(self.b.js("document.body.innerText.slice(-1200)"), self.b.errors)
            raise

    def apply(self):
        self.action("review")
        wait(lambda: self.b.js("!!document.querySelector('.uci-change-list')?.innerText.trim()"))
        self.b.js("""document.addEventListener('uci-applied', () => window.applied = true);
            document.querySelector('.modal .cbi-button-positive.important').click()""")
        wait(lambda: self.b.js("window.applied === true"), 65)
        time.sleep(2)

    def members(self, ids, action):
        self.tab("groups")
        self.b.js("document.querySelector('[data-group]').open = true")
        for sid in ids:
            self.click(f'[data-member="{sid}"] input')
        self.action(action)

    def standard(self):
        self.b.call("Page.navigate", url=BASE + "firewall/rules")
        wait(lambda: self.b.js("location.pathname.endsWith('/firewall/rules') && "
                               "!!document.querySelector('#view .cbi-map tr[data-sid]')"))
        return self.b.js("Array.from(document.querySelectorAll('#view .cbi-map tr[data-sid]'), "
                         "row => [row.dataset.sid, row.dataset.title])")


WEB = ["http", "https", "quic"]


def create(run):
    marker = secrets.token_hex(16)
    run(f"echo {marker} > /www/fm-lab-token")
    with chrome() as other, chrome() as browser:
        concurrent = Manager(other, marker)
        current = Manager(browser, marker)
        check(current.js("return (await read()).writable"), "No write access")
        concurrent.preview(["https"], dest="wan")
        concurrent.action("create")
        current.js("""for (const name of ['dmz','iot'])
            await uci.callAdd('firewall','zone','test_' + name,{name, input:'REJECT',forward:'REJECT',output:'ACCEPT'});""")
        initial = current.load()
        result = current.preview(["https"])
        check(result.count("config rule") == 1 and "dest_port '443'" in result and "192.168.40.10" in result, "A1 " + result)
        current.action("create")
        current.action("cancel")
        check(initial == current.js("return read()"), "A9 cancellation")
        result = current.preview(["smtp", "imaps"])
        check(result.count("config rule") == 2 and "dest_port '25'" in result and "dest_port '993'" in result, "A2")
        result = current.preview(["dhcpv4-anfrage"], direction="input", src="iot", role="server", dest_ip="")
        check("src_port '68'" in result and "dest_port '67'" in result and "src_ip" not in result, "A3")
        result = current.preview(["dhcpv4-antwort"], direction="input", src="wan", role="client", dest_ip="")
        check("Allow-DHCP-Renew" in result and "src_port '67'" in result, "A4 " + result)
        check("Port Forwards" in current.preview(["https"], direction="dnat"), "A5")
        check("config rule" not in current.preview(["dhcpv4-anfrage"], family="ipv6", dest_ip=""), "A8")
        current.preview([])
        check(browser.js("document.querySelector('#fm-preview').disabled"), "A8 empty")
        check(current.preview(WEB).count("config rule") == 3, "A12")
        current.action("create")
        current.stage()
        staged = current.js("return read()")
        ids = staged["metadata"][0]["member"]
        check(len(ids) == 3, "A12 member count")
        current.apply()
        concurrent.stage("stale")
        check(not concurrent.js("return (await read()).changes.firewall"), "A11")
        print("A1–5, A8, A9, A11, A12 applied OK")
    before = run("sha256sum /etc/config/firewall")
    import_template(marker, ids[0])
    check(run("sha256sum /etc/config/firewall") == before, "Template import changed firewall")
    return marker, ids


def metadata_content(rows):
    # Removing a group shifts the positional index of every following section.
    return [{key: value for key, value in row.items() if key != ".index"} for row in rows]


def verify(run, marker, ids):
    with chrome() as browser:
        m = Manager(browser, marker)
        state = m.js("return read()")
        check(state["metadata"][0]["member"] == ids, "A12 reboot")
        templates_only = [row for row in state["metadata"] if row[".type"] == "template"]
        check(len(templates_only) == 1 and templates_only[0][".name"] == "fm_t_tcp_80", "Template reboot")
        m.tab("matrix")
        m.click('#fm-matrix [data-src="lan"][data-dest="dmz"]')
        check(browser.js("document.querySelector('#fm-matrix [aria-pressed=true]').dataset.status") == "limited",
              "LAN to DMZ must be restricted")
        check(browser.js("Array.from(document.querySelectorAll('#fm-path tr[data-sid]'), r => r.dataset.sid)") == ids,
              "Matrix order after reboot")
        print("Matrix with persisted web group OK")
        members = [r for r in state["sections"] if r[".name"] in ids]
        check([(r["proto"], r["dest_port"]) for r in members] ==
              [("tcp", "80"), ("tcp", "443"), ("udp", "443")], "A12 protocols")
        check(len([r for r in state["sections"] if r[".type"] == "forwarding"]) == 1, "A12 forwarding")
        check([r[0] for r in m.standard()[-3:]] == ids, "Traffic Rules")
        print("A12 reboot and Traffic Rules OK")
        browser_ids = json.dumps(ids)
        m.js(f"""const [http, https, quic] = {browser_ids};
            uci.set('firewall', quic, 'name', 'QUIC renamed');
            uci.set('firewall', quic, 'enabled', '0');
            uci.move('firewall', quic, http, false);
            uci.clone('firewall', 'rule', https);
            await uci.save();""")
        m.load()
        m.tab("groups")
        browser.js("document.querySelector('[data-group]').open = true")
        check(browser.js("document.querySelector('[data-group]').innerText.includes('2/3') && "
                         "document.querySelector('[data-member]').innerText.includes('QUIC renamed') && "
                         "document.querySelectorAll('[data-member]').length === 3"), "A13")
        check(len(m.standard()) == 13, "A13 clone")
        m.js(f"""const [http, https] = {browser_ids};
            await uci.callSet('firewall', http, {{dest_ip:'192.168.40.11'}});
            await uci.callDelete('firewall', https, null);""")
        m.load()
        m.tab("groups")
        browser.js("document.querySelector('[data-group]').open = true")
        check(browser.js("""document.querySelector('[data-group]').innerText.includes('192.168.40.11') &&
            document.querySelector('[data-group]').innerText.includes('Missing rule') &&
            !document.querySelector('[data-action="disable"]')"""), "A14")
        print("A13, A14 OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        m.js(f"""const [http] = {browser_ids};
            const order = Object.keys(await uci.callLoad('firewall'));
            const foreign = await uci.callAdd('firewall', 'rule', 'test_foreign',
                {{name:'Foreign',src:'lan',dest:'dmz',proto:'tcp',dest_port:'123',target:'DROP',future:'keep'}});
            order.splice(order.indexOf(http) + 1, 0, foreign);
            await uci.callOrder('firewall', order);""")
        before = m.load()
        m.members(ids[:2], "disable")
        m.stage()
        after = m.load()
        for row in before["sections"]:
            if row[".name"] in ids[:2]:
                row["enabled"] = "0"
        check(before["sections"] == after["sections"], "A15 unrelated changes")
        m.members([], "dissolve")
        m.stage()
        dissolved = m.load()
        check(after["sections"] == dissolved["sections"] and metadata_content(dissolved["metadata"]) == metadata_content(templates_only), "A15 dissolve")
        print("A15 OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        m.members(ids[:2], "disable")
        m.js("""const s = await read();
            await uci.callSet('firewall_manager', s.metadata[0]['.name'], {name:'External'});""")
        m.stage("stale")
        m.load()
        m.members(ids[:2], "disable")
        m.js("""const original = uci.callSet.bind(uci); let n = 0;
            uci.callSet = (...args) => ++n === 2 ? Promise.reject(new Error('test')) : original(...args);""")
        m.stage("interrupted")
        check(browser.js(f"document.querySelector('.modal').innerText.includes('{ids[0]}')"), "A16 display")
        check(m.js("return (await read()).changes.firewall.length") == 1, "A16 stop")
        print("A16 OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        m.preview(WEB, group="Web 2")
        m.action("create")
        m.stage()
        groups = [row for row in m.load()["metadata"] if row[".type"] == "group"]
        check(len(groups) == 2 and not set(groups[0]["member"]).intersection(groups[1]["member"]), "A17")
        print("A17 independent groups OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        before = m.js("return read()")
        m.members(ids[2:], "detach")
        m.stage()
        m.load()
        m.members(ids[:2], "delete")
        m.stage()
        after = m.load()
        keep = [r for r in before["sections"] if r[".name"] not in ids[:2]]
        for row in keep + after["sections"]:
            row.pop(".index", None)
        check(metadata_content(after["metadata"]) == metadata_content(templates_only) and keep == after["sections"], "A18")
        print("A18 OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        m.tab("groups")
        browser.js("""document.querySelector('[data-group]').open = true;
            const select = document.querySelector('[data-group] select');
            select.value = 'REJECT';
            select.dispatchEvent(new Event('change'))""")
        m.members(ids[:2], "target")
        m.stage()
        edited = m.js("return read()")
        check([row["target"] for row in edited["sections"] if row[".name"] in ids] ==
              ["REJECT", "REJECT", "ACCEPT"], "Group edit")
        print("Shared action OK")

    with chrome() as browser:
        m = Manager(browser, marker)
        checks = [
            (["https"], {}, [("tcp", None, "443")]),
            (["smtp", "imaps"], {}, [("tcp", None, "25"), ("tcp", None, "993")]),
            (["dhcpv4-anfrage"], {"direction": "input", "src": "iot", "role": "server", "dest_ip": ""},
             [("udp", "68", "67")]),
            (["dhcpv4-antwort"], {"direction": "input", "src": "wan", "role": "client", "dest_ip": ""},
             [("udp", "67", "68")])
        ]
        for number, (services, form, expected) in enumerate(checks, 1):
            previous = m.load()
            m.preview(services, **form)
            m.action("create")
            m.stage()
            current = m.js("return read()")
            original = {row[".name"] for row in previous["sections"]}
            new = [r for r in current["sections"] if r[".name"] not in original]
            check([(r["proto"], r.get("src_port"), r["dest_port"]) for r in new] == expected,
                  f"A{number} staged services")
            check(all(r[".type"] == "rule" and r["family"] == "ipv4" and "src_ip" not in r and
                      r["src"] == form.get("src", "lan") and r.get("dest") == (None if form else "dmz")
                      for r in new), f"A{number} staged endpoints")
            check(len(current["metadata"]) == len(previous["metadata"]) + int(len(new) > 1),
                  f"A{number} metadata")
        print("A1–4 exact staged services and endpoints OK")

    # Restricted session in this snapshot only. Reuse the guest's root password lookup.
    run("""printf '\\nconfig login\\n option username fmreader\\n option password "$p$root"\\n list read "*"\\n' """
        ">> /etc/config/rpcd && /etc/init.d/rpcd restart && sleep 2")
    with chrome("fmreader") as browser:
        m = Manager(browser, marker)
        check(not m.js("return (await read()).writable"), "Restricted account")
        m.preview(WEB)
        check(browser.js("""!document.querySelector('[data-action=create], [data-action=delete], '
                        + '[data-template-action=review], [data-template-action=remove]')"""),
              "Read-only controls")
        print("Read-only login OK")

    run("mv /etc/config/firewall_manager /tmp/fm-metadata")
    try:
        with chrome() as browser:
            m = Manager(browser, marker)
            check(browser.js("document.querySelectorAll('#fm-rule tr[data-sid]').length === 12 && "
                             "!document.querySelector('[data-action=delete]')"), "A17 fallback")
            check(m.js("return (await read()).metadata === null"), "A17 unavailable metadata")
    finally:
        run("mv /tmp/fm-metadata /etc/config/firewall_manager")
    print("A17 fallback OK")


def import_template(marker, http_id):
    """Only template metadata is applied. Compare every firewall section."""
    with chrome() as browser:
        m = Manager(browser, marker)
        initial = m.js("return read()")
        m.tab("templates")
        rules = [s[".name"] for s in initial["sections"] if s[".type"] == "rule"]
        browser.js(f"document.querySelector('#fm-template-rule').value = '{rules.index(http_id)}'")
        m.click('[data-template-action="derive"]')
        exported = m.js("""
            const anchor = HTMLAnchorElement.prototype;
            const click = anchor.click;
            let file;
            try {
                anchor.click = function() { file = fetch(this.href).then(response => response.json()); };
                document.querySelector('[data-template-action="download"]').click();
                return await file;
            } finally { anchor.click = click; }
        """)
        check(exported["services"][0]["destination_port"] == 80 and
              "192.168" not in str(exported) and "Test-http" not in str(exported), "Export leaked rule data")
        exported["name"] = "Example <b>Web</b>"

        def upload(data):
            browser.js("""(() => {
                const input = document.querySelector('#fm-template-file');
                const transfer = new DataTransfer();
                transfer.items.add(new File([%s], 'service.json', {type: 'application/json'}));
                input.files = transfer.files;
                input.dispatchEvent(new Event('change'));
            })()""" % json.dumps(json.dumps(data)))

        upload({**exported, "dest_ip": "192.0.2.1"})
        wait(lambda: browser.js("document.querySelector('#fm-template-message').textContent.includes('Check')"))
        upload(exported)
        wait(lambda: browser.js("document.querySelector('#fm-template-message').textContent.includes('loaded')"))
        m.click('[data-template-action="review"]')
        m.action("cancel")
        check(initial == m.js("return read()"), "Import or cancellation changed configuration")
        m.click('[data-template-action="review"]')
        m.stage()
        staged = m.js("return read()")
        check(list(staged["changes"]) == ["firewall_manager"] and staged["sections"] == initial["sections"],
              "Template touched firewall")
        m.apply()
        print("Custom template import and apply OK")


def templates(marker):
    with chrome() as browser:
        m = Manager(browser, marker)
        initial = m.js("return read()")
        initial["metadata"] = [s for s in initial["metadata"] if s[".type"] != "template"]
        check(browser.js("""document.querySelector('[data-template="tcp-80"] strong').textContent ===
            'Example <b>Web</b>' && !document.querySelector('#fm-templates b')"""), "Template rendering")
        check("option dest_port '80'" in m.preview(["tcp-80"]), "Custom service missing")
        m.action("create")
        m.stage()
        copied = m.load()["sections"]
        check(len(copied) == len(initial["sections"]) + 1 and copied[-1]["dest_port"] == "80" and
              copied[-1]["proto"] == "tcp", "Custom service was not copied")
        initial["sections"] = copied
        m.tab("templates")
        m.click('[data-template-action="edit"]')
        m.click('[data-template-action="review"]')
        check(browser.js("document.querySelector('#fm-template-message').textContent.includes('version')"),
              "Version check")
        browser.js("""(() => {
            const field = document.querySelector('#fm-json');
            const data = JSON.parse(field.value);
            data.version++;
            data.services[0].destination_port = 8080;
            field.value = JSON.stringify(data);
        })()""")
        m.click('[data-template-action="review"]')
        m.stage()
        check(m.load()["sections"] == initial["sections"], "Template update changed firewall")
        check("option dest_port '8080'" in m.preview(["tcp-80"]), "Updated template not loaded")
        m.tab("templates")
        m.click('[data-template-action="remove"]')
        m.stage()
        final = m.load()
        check(final["sections"] == initial["sections"] and final["metadata"] == initial["metadata"],
              "Template removal changed rules or group")
        check(not browser.errors, str(browser.errors))
        print("Custom templates: derive, export, import, reject, cancel, apply, edit, remove and A9 OK")


def conflicts(marker):
    """Use only the session overlay in the disposable guest."""
    with chrome() as browser:
        m = Manager(browser, marker)
        initial = m.js("return read()")
        pos = 1 + sum(s[".type"] == "rule" for s in initial["sections"])
        m.js("""await uci.callAdd('firewall','rule','fm_test_deny',{
            name:'Test deny',src:'iot',dest:'dmz',family:'ipv4',proto:'tcp',
            dest_ip:'192.168.40.0/24',dest_port:'400-500',target:'DROP'});""")
        before = m.load()
        m.preview(["https"], src="iot")
        check(browser.js("""document.querySelector('#fm-result [data-finding=hidden]')?.innerText
              .includes('Test deny')"""), "A6 preview")
        check(before == m.js("return read()"), "A6 preview changed configuration")
        m.js("""await uci.callAdd('firewall','rule','fm_test_allow',{
            name:'Test allow',src:'iot',dest:'dmz',family:'ipv4',proto:'tcp',
            dest_ip:'192.168.40.10',dest_port:'443',target:'ACCEPT'});""")
        selector = f'#fm-conflicts [data-rule-index="{pos + 1}"]'
        for lang, word in (("en", "shadowed"), ("de", "verdeckt")):
            browser.page(True, True, lang)
            m.tab("conflicts")
            finding = browser.js(f"""document.querySelector('{selector} [data-finding=hidden]')?.innerText""")
            check(finding and f"#{pos} " in finding and "Test deny" in finding and word in finding,
                  f"A6 analysis {lang}: {finding}")
        m.js("await uci.callSet('firewall','fm_test_deny',{enabled:'0'});")
        before = m.load()
        m.tab("conflicts")
        check(browser.js(f"""document.querySelector('{selector} [data-finding=disabled]')?.innerText
            .includes('Test deny') && !document.querySelector('{selector} [data-finding=hidden]')"""), "A10")
        m.preview(["https"], src="iot")
        kinds = browser.js("Array.from(document.querySelectorAll('#fm-result [data-finding]'), e => e.dataset.finding)")
        check(kinds == ["disabled", "duplicate"], f"A10 preview: {kinds}")
        check(before == m.js("return read()"), "Analysis changed UCI")
        check([row[0] for row in m.standard()[-2:]] == ["fm_test_deny", "fm_test_allow"], "Rule order")
        print("A6 and A10, redundancy, both languages and Traffic Rules order OK")


def measure_input(run):
    """Count accepted packets after fw4 in the guest. The table contains no packet verdict."""
    import re
    import socket

    def endpoint(field):
        address, port = field.split(":")
        return socket.inet_ntoa(bytes.fromhex(address[-8:])[::-1]), str(int(port, 16))

    run("nft add table inet fm_lab")
    try:
        run("nft 'add chain inet fm_lab observe { type filter hook input priority 10; policy accept; }'")
        for state in ("new", "established"):
            run(f"nft add rule inet fm_lab observe tcp dport 80 ct state {state} counter")
        with socket.create_connection(("127.0.0.1", 18082), timeout=15) as conn:
            # QEMU may accept the host socket before the guest completes its handshake.
            deadline = time.monotonic() + 10
            while True:
                rows = run("cat /proc/net/tcp /proc/net/tcp6").splitlines()
                connections = [row.split() for row in rows if len(row.split()) >= 4 and
                               row.split()[1].endswith(":0050") and row.split()[3] == "01"]
                if connections or time.monotonic() >= deadline:
                    break
                time.sleep(0.2)
            check(len(connections) == 1, f"Expected one test connection, found {len(connections)}")
            src_ip, src_port = endpoint(connections[0][2])
            dest_ip, dest_port = endpoint(connections[0][1])
            conn.sendall(b"GET /fm-lab-token HTTP/1.0\r\nHost: localhost\r\n\r\n")
            check(b"200" in conn.recv(512).splitlines()[0], "HTTP input failed")
        counters = run("nft list chain inet fm_lab observe")
        for state in ("new", "established"):
            check(re.search(rf"ct state {state} counter packets [1-9]", counters), counters)
        print("VM INPUT counters", re.findall(r"ct state (\w+) counter packets (\d+)", counters))
        return dict(src="lan", dest="", family="ipv4", proto="tcp", src_ip=src_ip,
                    src_port=src_port, dest_ip=dest_ip, dest_port=dest_port)
    finally:
        run("nft delete table inet fm_lab")


def simulation(run, marker):
    # A listening uhttpd process does not guarantee LAN reachability after reboot.
    from http.client import HTTPConnection, HTTPException
    deadline = time.monotonic() + 90
    while True:
        probe = HTTPConnection("127.0.0.1", 18082, timeout=4)
        try:
            probe.request("GET", "/fm-lab-token", headers={"Connection": "close"})
            response = probe.getresponse()
            check(response.status == 200 and response.read().strip() == marker.encode(), "Wrong VM")
            break
        except (OSError, HTTPException):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)
        finally:
            probe.close()
    packet = measure_input(run)
    with chrome() as browser:
        m = Manager(browser, marker)
        initial = m.js("return read()")

        def simulate(fields, external=False):
            m.tab("simulation")
            return m.js("""for (const [k,v] of Object.entries(%s)) {
                    const el = document.getElementById('fm-sim-' + k);
                    el.value = v;
                    el.dispatchEvent(new Event('input', { bubbles:true }));
                }
                const output = document.querySelector('#fm-sim-result');
                if (output.textContent) throw new Error('Stale simulation');
                document.querySelector('#fm-sim-external').checked = %s;
                document.querySelector('#fm-sim-run').click();
                return [Array.from(output.querySelectorAll('[data-state]'), el => el.dataset.verdict),
                        output.textContent];""" % (json.dumps(fields), json.dumps(external)))

        for lang in ("en", "de"):
            browser.page(True, True, lang)
            pair, message = simulate(packet)
            check(pair == ["ACCEPT", "ACCEPT"] and "INPUT" in message, message)
            pair, message = simulate(packet, True)
            check(pair == ["?", "?"] and ("externe" in message or "external" in message), message)
        check(initial == m.js("return read()"), "Simulation changed configuration")
        m.js("""await uci.callAdd('firewall','rule','fm_lab_deny',{
            name:'Lab deny',src:'lan',dest:'dmz',proto:'tcp',dest_port:'8443',target:'DROP'});""")
        before = m.load()
        probe = dict(packet, dest="dmz", dest_ip="192.168.40.10", dest_port="8443")
        pair, message = simulate(probe)
        check(pair == ["DROP", "ACCEPT"] and "Lab deny" in message and "FORWARD" in message, message)
        pair, message = simulate(dict(probe, dest_port="443"))
        check(pair == ["ACCEPT", "ACCEPT"] and "Test-https" in message, message)
        check(before == m.js("return read()"), "Simulation changed staging")
        m.js("""await uci.callAdd('firewall','include','fm_lab_external',{
            type:'nftables',path:'/tmp/fm-lab-example.nft'});""")
        m.load()
        pair, message = simulate(probe)
        check(pair == ["?", "?"] and "external" in message, message)
        print("A7, NEW and ESTABLISHED simulation vs VM counters, staged rules and both languages OK")


def routing(run, marker):
    """Apply a restricted test group only in the throwaway guest, after the persistence checks."""
    with chrome() as browser:
        m = Manager(browser, marker)
        initial = m.js("return read()")
        result = m.preview(["bgp", "rip", "ospfv2", "eigrp", "pim", "vrrp"], direction="input",
                           src="lan", src_ip="192.0.2.10", dest_ip="", target="DROP",
                           group="Routing", prefix="Lab")
        check(result.count("config rule") == 6 and result.count("option dest_port") == 2 and
              "IP 89" in result and "undefined" not in result, result)
        m.action("create")
        m.stage()
        staged = m.js("return read()")
        old = {s[".name"] for s in initial["sections"]}
        rules = [s for s in staged["sections"] if s[".name"] not in old]
        check([(s["proto"], s.get("dest_port")) for s in rules] ==
              [("tcp", "179"), ("udp", "520"), ("89", None), ("88", None), ("103", None), ("112", None)],
              "Routing service mapping")
        ids = [s[".name"] for s in rules]
        check(staged["metadata"][-1]["member"] == ids, "Routing group members")
        m.apply()
    run("fw4 check")
    generated = run("fw4 print | grep 'Lab-'")
    for number in ("88", "89", "103", "112"):
        check(f"meta l4proto {number} " in generated, generated)
    check("tcp dport 179" in generated and "udp dport 520" in generated, generated)
    with chrome() as browser:
        m = Manager(browser, marker)
        m.tab("simulation")
        pair = m.js("""for (const [k,v] of Object.entries({src:'lan',dest:'',proto:'89',
            src_ip:'192.0.2.10',dest_ip:'224.0.0.5'})) {
                const f = document.getElementById('fm-sim-' + k);
                f.value = v;
                f.dispatchEvent(new Event('change', {bubbles:true}));
            }
            document.querySelector('#fm-sim-run').click();
            return [document.querySelector('#fm-sim-src_port').closest('.cbi-value').hidden,
                    document.querySelector('#fm-sim-dest_port').closest('.cbi-value').hidden,
                    document.querySelector('#fm-sim-result [data-state=NEW]')?.dataset.verdict];""")
        check(pair == [True, True, "DROP"], f"OSPF simulation: {pair}")
        check([r[0] for r in m.standard()[-6:]] == ids, "Routing rule order in Traffic Rules")
    print("BGP, RIP, OSPF, EIGRP, PIM, VRRP group, fw4 check, simulation and Traffic Rules OK")
