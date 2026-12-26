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
        self.b = browser
        self.marker = marker
        self.load()

    def js(self, body):
        result = self.b.call("Runtime.evaluate", expression="""(async () => {
            if (location.origin !== "http://127.0.0.1:18082" ||
                (await (await fetch('/fm-lab-token', {cache:'no-store'})).text()).trim() !== %s)
                throw new Error('Wrong VM');
            const uci = await L.require('uci');
            const read = () => L.require('firewallmanager.session').then(s => s.read());
            %s
        })()""" % (json.dumps(self.marker), body), returnByValue=True, awaitPromise=True)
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
        return marker, ids


def verify(run, marker, ids):
    with chrome() as browser:
        m = Manager(browser, marker)
        state = m.js("return read()")
        check(state["metadata"][0]["member"] == ids, "A12 reboot")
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
        check(after["sections"] == dissolved["sections"] and not dissolved["metadata"], "A15 dissolve")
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
        groups = m.load()["metadata"]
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
        check(not after["metadata"] and keep == after["sections"], "A18")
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
        check(browser.js("!document.querySelector('[data-action=create], [data-action=delete]')"),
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
