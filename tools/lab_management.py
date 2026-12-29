"""Exercise 1.1 workflows in a new QEMU snapshot, including actual rpcd rename/order."""
import secrets

from lab_groups import Manager, check, chrome, wait


def verify(run):
    marker = secrets.token_hex(16)
    run(f"echo {marker} > /www/fm-lab-token")
    run("""printf '\\nconfig rule\\n option name Alpha\\n option src lan\\n option dest wan\\n option proto tcp\\n option dest_port "80 443 8080-8090"\\n option target DROP\\n option log 1\\n' >> /etc/config/firewall""")
    run("""printf '\\nconfig rule beta\\n option name Beta\\n option src lan\\n option dest wan\\n option proto udp\\n option dest_port 5353\\n option target REJECT\\n' >> /etc/config/firewall""")
    run("fw4 check")
    with chrome() as browser:
        m = Manager(browser, marker)

        def rules():
            return [s for s in m.js("return read()")["sections"] if s[".type"] == "rule"]

        def panel():
            m.tab("groups")
            m.js("document.querySelector('#fm-batch').open=true;")
            wait(lambda: browser.js("!!document.querySelector('#fm-order li')"))

        def select():
            m.js("""for (const el of Array.from(document.querySelectorAll('#fm-order input')).slice(-2))
                el.click();
                document.querySelector('#fm-batch-name').value='LabGroup';""")

        m.tab("library")
        m.click('[data-favorite="web/https"]')
        m.load()
        m.tab("library")
        m.click('#fm-favorites')
        check(browser.js("""Array.from(document.querySelectorAll('#fm-library tbody tr'))
            .filter(r => r.style.display !== 'none').map(r => r.querySelector('input').value)""") == ['web/https'],
              'Favorites persistence')
        print("Favorites OK")
        check(m.js("""const state=await read(), api=await L.require('firewallmanager.management');
            const members=state.sections.filter(s=>s['.type']==='rule').slice(0,-2).map(rule=>({rule}));
            const text=api.serialize({name:'Defaults',issues:[],members});
            const draft=api.importGroup(state,text);
            return members.length===9 && draft.operations.length===10 && members.every(({rule},i)=>{
                const data=draft.operations[i].values;
                return data.enabled==='0' && Object.keys(rule).every(k=>k.startsWith('.') ||
                    ['name','enabled'].includes(k) || JSON.stringify(data[k])===JSON.stringify(rule[k]));
            });"""), "Round trip of default firewall options")
        print("All nine default rules round trip OK")
        before = rules()
        m.tab("templates")
        browser.js(f"document.querySelector('#fm-template-rule').value = '{len(before)-2}'")
        m.click('[data-template-action="derive"]')
        ports = browser.js("JSON.parse(document.querySelector('#fm-templates textarea').value).services[0].destination_port")
        check(ports == [80, 443, "8080-8090"], "Port list or range lost during template derivation")
        print("Multiport template derivation OK")
        panel()
        select()
        m.action("groupExisting")
        m.action("cancel")
        check(rules() == before, "Cancellation")
        m.action("groupExisting")
        m.stage()
        after = rules()
        check([s.get("name") for s in before] == [s.get("name") for s in after], "Grouping order")
        ids = [s[".name"] for s in after[-2:]]
        check(ids[0].startswith("fm_r_") and ids[1] == "beta" and after[-2]["log"] == "1", "Rule identity")
        m.apply()
        m.load()
        panel()
        check(m.js("return (await read()).metadata[0].member") == ids, "Persistent membership")
        print("Anonymous rename, existing name, ports and membership OK")
        m.js("""const rows=document.querySelectorAll('#fm-order li'), dt=new DataTransfer();
            rows[rows.length-1].dispatchEvent(new DragEvent('dragstart',{dataTransfer:dt}));
            rows[rows.length-2].dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));""")
        m.action("order")
        m.stage()
        m.apply()
        check([r[0] for r in m.standard()[-2:]] == ids[::-1], "Traffic Rules order")
        print("Drag and drop, order, Traffic Rules OK")
        m.load()
        panel()
        select()
        m.action("batchDisable")
        m.stage()
        check(all(s.get("enabled") == "0" for s in rules()[-2:]), "Batch edit")
        m.apply()
        m.load()
        m.tab("groups")
        m.js("""document.querySelector('[data-group]').open=true;
            const original=HTMLAnchorElement.prototype.click;
            HTMLAnchorElement.prototype.click=function(){window.bundle=fetch(this.href).then(r=>r.text())};
            try { document.querySelector('[data-action=exportGroup]').click(); }
            finally { HTMLAnchorElement.prototype.click=original; }
            const text=await window.bundle;
            if(JSON.parse(text).rules.length!==2) throw Error('export');""")
        m.action("duplicateGroup")
        m.stage()
        m.apply()
        m.load()
        m.tab("groups")
        m.js("""const groups=await L.require('firewallmanager.groups');
            const management=await L.require('firewallmanager.management');
            const state=await read(), data=management.serialize(groups.resolve(state.sections,state.metadata).groups[0]);
            const dt=new DataTransfer();
            dt.items.add(new File([data],'rules.json',{type:'application/json'}));
            document.querySelector('#fm-group-file').files=dt.files;""")
        m.action("importGroup")
        wait(lambda: browser.js("!!document.querySelector('[data-action=stage]')"))
        m.stage()
        m.apply()
        result = m.load()
        check(len(result["metadata"]) == 3 and len(rules()) == len(before)+4 and
              all(s.get("enabled") == "0" for s in rules()[-6:]), "Copied groups")
        run("fw4 check")
        print("Batch edit, group export, duplication and import OK")

        # Also exercise rpcd's actual list and scalar representation after apply.
        m.tab("groups")
        m.js("""const api=await L.require('firewallmanager.management');
            const members=(await read()).sections.filter(s=>s['.type']==='rule').slice(0,9).map(rule=>({rule}));
            const text=api.serialize({name:'Defaults',issues:[],members});
            const dt=new DataTransfer();
            dt.items.add(new File([text],'defaults.json',{type:'application/json'}));
            document.querySelector('#fm-group-file').files=dt.files;""")
        m.action("importGroup")
        wait(lambda: browser.js("!!document.querySelector('[data-action=stage]')"))
        m.stage()
        m.apply()
        result = m.load()
        current = [s for s in result["sections"] if s[".type"] == "rule"]
        copies = current[-9:]
        check(len(current) == len(before) + 13 and current[:9] == before[:9], "Original rules changed")
        check(result["metadata"][-1]["member"] == [s[".name"] for s in copies], "Imported references")

        def conditions(rule):
            return {k: v for k, v in rule.items() if not k.startswith(".") and k not in ("name", "enabled")}

        for original, copy in zip(before[:9], copies):
            check(copy.get("enabled") == "0" and conditions(original) == conditions(copy),
                  f"Default rule copy differs: {original['name']}")
        run("fw4 check")
        print("Nine disabled default rule copies persisted, original rules unchanged OK")
