// Offline mit JavaScriptCore aus dem Projektverzeichnis ausführen.
'use strict';
const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/view/firewall-manager.js');
const create = new Function('view', 'session', 'editor', 'E', '_', 'ui', 'library', 'matrix', 'templates', 'conflicts', 'simulation', 'objectview', source);
function loadView(view, uci, E, translate) {
	return create(view, { read: async () => {
		await uci.load('firewall');
		return { sections: uci.sections('firewall'), changes: await uci.changes().catch(() => null) };
	} }, { render: () => E('div', {}, []) }, E, translate, { tabs: { initTabGroup() {} } },
		{ loadCatalog: async () => [], render: () => E('div', {}, []) }, { render: () => E('div', {}, []) },
		{ collect: () => ({ list: [] }), render: () => E('div', {}, []) }, { render: () => E('div', {}, []) }, { render: () => E('div', {}, []) }, { render: () => E('div', {}, []) });
}

function check(condition, message) {
	if (!condition)
		throw new Error(message);
}

function element(tag, attrs, children) {
	check(Array.isArray(children), 'Bare strings may render as HTML');
	return { tag, attrs, children };
}

function text(node) {
	return typeof node === 'string' ? node : node.children.map(text).join(' ');
}

const view = loadView({ extend: definition => definition }, {}, element, message => message);
const page = { ...view, render: ([data, items]) => view.render([Array.isArray(data) ?
	{ sections: data[0], changes: data[1] && { firewall: data[1] } } : data, items]) };
const sections = [
	{ '.type': 'defaults', '.name': 'base', input: 'REJECT' },
	{ '.type': 'zone', '.name': 'z', name: 'wan', network: ['wan', 'wan6'] },
	{ '.type': 'forwarding', '.name': 'f', src: 'lan', dest: 'wan', enabled: 'off' },
	{ '.type': 'rule', '.name': 'block', name: 'First', target: 'DROP', src: '*',
		enabled: '0', custom: '<img src=x onerror=alert(1)>' },
	{ '.type': 'rule', '.name': 'allow', name: 'Second', target: 'ACCEPT',
		src: 'wan', src_port: '67', dest_port: '68', proto: ['udp', 'tcp'] }
];
const original = JSON.stringify(sections);
const tree = page.render([[sections, [['set', 'block', 'enabled', '0'], ['remove', 'old']]], []]);
const output = text(tree);
const rules = tree.children[1].children[0].children.find(n => n.attrs.id === 'fm-rule');
check(output.includes('Firewall Manager') && output.includes('Version 1.2'), 'Version');
check(output.includes('wan, wan6') && output.includes('REJECT (Default)'), 'Zone');
check(output.includes('Zone forwarding (1)') && output.includes('Traffic Rules (2)'), 'Counts');
check(text(rules).indexOf('First') < text(rules).indexOf('Second'), 'Rule order');
check(text(rules).includes('Disabled · Pending') && text(rules).includes('Enabled'), 'Status');
check(output.includes('remove · old') && output.includes('Pending firewall changes: 2'), 'Changes');
check(output.includes('custom <img src=x onerror=alert(1)>'), 'Unknown option');
check(output.includes('Port 67') && output.includes('This router') && output.includes('Port 68'), 'Endpoints');
const noZones = text(page.render([[[{ '.type': 'rule', '.name': 'out', target: 'ACCEPT' }], []], []]));
check(noZones.split('This router').length === 2, 'No zones means OUTPUT, not router to router');
check(original === JSON.stringify(sections), 'Input modified');
check(text(page.render([null, []])).includes('permissions'), 'Permissions');
check(text(page.render([[[], []], []])).includes('No entries'), 'Empty configuration');
check(text(page.render([[sections, null], []])).includes('could not be read'), 'Change lookup failure');
for (const name of ['handleSave', 'handleSaveApply', 'handleReset'])
	check(page[name] === null, name);
print('Lesende Bestandsansicht erfolgreich geprüft');

// Simulate LuCI's asynchronous data and permission responses.
async function testLoad() {
	const uci = {
		async load(config) {
			check(config === 'firewall', 'Unexpected UCI config');
		},
		sections(config) {
			check(config === 'firewall', 'Unexpected section request');
			return sections;
		},
		async changes() {
			return { firewall: [['rename', 'old', 'allow']], network: [['remove', 'other']] };
		}
	};
	const app = loadView({ extend: definition => definition }, uci, element, message => message);
	const loaded = text(app.render(await app.load()));
	check(loaded.includes('Enabled · Pending') && !loaded.includes('other'), 'Session changes');
	uci.changes = async () => { throw new Error('RPC unavailable'); };
	const partial = text(app.render(await app.load()));
	check(partial.includes('could not be read') && partial.includes('First'), 'Partial data');
	uci.load = async () => { throw new Error('Access denied'); };
	const denied = text(app.render(await app.load()));
	check(denied.includes('permissions') && !denied.includes('First'), 'Permission failure');
	print('UCI-Ladevorgang und Fehlerfälle erfolgreich geprüft');
}

let failure = new Error('Test did not finish');
testLoad().then(() => { failure = null; }, error => { failure = error; });
drainMicrotasks();
if (failure)
	throw failure;
