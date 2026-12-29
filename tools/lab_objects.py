"""Network object tests for the disposable management guest."""
import json
import secrets

from lab_groups import Manager, check, chrome, wait


def verify(run):
    marker = secrets.token_hex(16)
    run(f"echo {marker} > /www/fm-lab-token")
    with chrome() as browser:
        m = Manager(browser, marker)

        def click(action):
            m.click(f'[data-object-action="{action}"]')

        def form(value):
            browser.js(f"document.querySelector('#fm-object-addresses').value={json.dumps(value)}")

        def apply():
            m.stage()
            m.apply()
            return m.load()

        initial = m.js("return read()")
        m.tab("objects")
        browser.js("document.querySelector('#fm-object-name').value='Clients'")
        form('192.0.2.10\n192.0.2.100-192.0.2.103')
        click("save")
        m.action("cancel")
        check(initial == m.js("return read()"), "Object cancel")
        click("save")
        state = apply()
        check(state["sections"] == initial["sections"], "Object creation touched firewall")
        obj = state["metadata"][0][".name"]
        m.tab("objects")
        m.js("""const a=HTMLAnchorElement.prototype, original=a.click;
            try {
                let data;
                a.click=function(){data=fetch(this.href).then(r=>r.text())};
                document.querySelector('[data-object-action=export]').click();
                const dt=new DataTransfer();
                dt.items.add(new File([await data],'object.json',{type:'application/json'}));
                const el=document.querySelector('#fm-object-file');
                el.files=dt.files;
                el.dispatchEvent(new Event('change'));
            } finally { a.click=original; }""")
        wait(lambda: browser.js("document.querySelector('#fm-object-name').value==='Clients'"))
        click("save")
        check(browser.js("document.querySelector('#fm-object-message').textContent.includes('unique')"), "Duplicate object")
        print("Object creation, export/import, name collision OK")

        preview = m.preview(["https", "http"], dest="wan", dest_ip="", src_object=obj,
                            target="DROP", prefix="Clients")
        check(preview.count("list src_ip '192.0.2.100/30'") == 2, preview)
        m.action("create")
        result = apply()
        links = [s for s in result["metadata"] if s[".type"] == "address_link"]
        ids = [s["rule"] for s in links]
        check(len(ids) == 2 and [s[0] for s in m.standard()[-2:]] == ids, "Traffic Rules references")
        run("fw4 check")
        generated = run("fw4 print | grep 'Clients-'")
        check("192.0.2.100/30" in generated and "192.0.2.10" in generated, generated)
        m.load()
        m.tab("objects")
        check(browser.js("""document.querySelector('[data-object-action=remove]').disabled &&
            document.querySelectorAll('#fm-objects [data-link]').length===2"""), "Delete guard")
        click("edit")
        form("192.0.2.11")
        click("save")
        state = apply()
        check([s.get("src_ip") for s in state["sections"] if s[".name"] in ids] ==
              [["192.0.2.11"], ["192.0.2.11"]], "Address propagation")
        run("fw4 check")
        print("CIDR expansion, two Traffic Rules, fw4 and object update OK")
        m.js(f"""await uci.callSet('firewall',{json.dumps(ids[0])},{{src_ip:'198.51.100.10'}});""")
        browser.page(True, True, "de")
        m.tab("objects")
        check(browser.js("!!document.querySelector('#fm-objects [data-link].warning')"), "External change")
        click("edit")
        form("192.0.2.12")
        click("save")
        check(browser.js("""document.querySelector('#fm-object-message').textContent.length > 0 &&
            !document.querySelector('[data-action=stage]')"""), "Conflicting overwrite")
        m.click('#fm-objects [data-link].warning [data-object-action=detach]')
        m.stage()
        after = m.js("return read()")
        check(any(s[".name"] == ids[0] and s["src_ip"] == "198.51.100.10" for s in after["sections"]),
              "Detach changed manual address")
        print("External change detected, conflicting edit blocked, detached address preserved OK")
