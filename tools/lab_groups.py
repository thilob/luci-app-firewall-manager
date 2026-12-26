"""Isolated LuCI integration test for the 0.4 prototype. No apply or commit."""
from pathlib import Path
import secrets

from lab_browser import BASE, chrome, wait


def check_groups(run):
    marker = secrets.token_hex(16)
    run(f"test ! -e /etc/config/firewall_manager && touch /etc/config/firewall_manager "
        f"&& echo {marker} > /www/fm-lab-token")
    # Only the disposable test guest gets this ACL. The standard firewall
    # already supplies its own rights for the firewall configuration.
    run("""printf '%s' '{"fm-test":{"description":"Temporary test metadata","read":{"uci":["firewall_manager"]},"write":{"uci":["firewall_manager"]}}}' """
        "> /usr/share/rpcd/acl.d/fm-test.json && /etc/init.d/rpcd restart && sleep 2")
    root = Path("luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager")
    modules = {
        "groups": Path("src/groups.js"),
        "staging": Path("src/staging.js"),
        "preview": root / "preview.js",
        "catalog": root / "catalog.js",
    }
    script = f"""
        if (location.origin !== "http://127.0.0.1:18082" ||
            (await (await fetch('/fm-lab-token', {{ cache: 'no-store' }})).text()).trim() !== '{marker}')
            throw new Error('Wrong VM');
        const baseclass = {{ extend: value => value }};
        const validation = await L.require('validation');
        const templates = {Path('.lab/catalog.json').read_text()};
    """
    for name, path in modules.items():
        script += f"const {name} = (() => {{\n{path.read_text()}\n}})();\n"
    script += Path("tests/vm_session.js").read_text()

    def evaluate(filename):
        body = script + Path(filename).read_text()
        result = browser.call("Runtime.evaluate", expression="(async () => {" + body + "})()",
                              returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"]["exception"]["description"])
        return result["result"]["value"]

    with chrome() as browser:
        browser.page(False, False)
        ids = evaluate("tests/vm_groups.js")
        browser.call("Page.navigate", url=BASE + "firewall/rules")
        wait(lambda: browser.js("location.pathname.endsWith('/firewall/rules') && "
                                "!!document.querySelector('#view .cbi-map tr[data-sid]')"))
        rows = browser.js("Array.from(document.querySelectorAll('#view .cbi-map tr[data-sid]'), "
                          "row => [row.dataset.sid, row.dataset.title])")
        if [row[0] for row in rows[-3:]] != ids or rows[-1][1] != "QUIC renamed" or browser.errors:
            raise RuntimeError(f"Traffic Rules: {rows}, {browser.errors}")
        evaluate("tests/vm_cleanup.js")
        print("0.4 VM: benannte Regeln, Gruppenabgleich, veraltete Vorschau, Teilfehler und Traffic Rules OK")
