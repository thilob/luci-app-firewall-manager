// Offline mit JavaScriptCore aus dem Projektverzeichnis ausführen.
const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/view/firewall-manager.js');
const loadView = new Function('view', 'E', '_', source);
const messages = [];
const page = loadView(
	{ extend: definition => definition },
	(tag, attrs, children) => ({ tag, children }),
	text => { messages.push(text); return text; }
);
const tree = page.render();
if (tree.children[0].children !== 'Firewall Manager' ||
    !messages.some(text => text.includes('0.1')) ||
    !tree.children.some(node => node.tag === 'ul' && node.children.length > 0))
	throw new Error('Titel, Entwicklungsstand oder Funktionsliste fehlt');

for (const name of ['handleSave', 'handleSaveApply', 'handleReset'])
	if (page[name] !== null)
		throw new Error(name + ' ist aktiv');

print('Startansicht erfolgreich gerendert (LuCI-Testdoubles)');
