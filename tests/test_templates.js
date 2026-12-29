'use strict';
load('tests/protocol_helpers.js');

const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const base = { extend: obj => obj };
const groups = withProtocols('baseclass', readFile(root + 'groups.js'))(base);
class TestBlob {
	constructor(parts) {
		this.size = encodeURIComponent(parts.join('')).replace(/%../g, 'x').length;
	}
}
const api = withProtocols('baseclass', 'groups', 'Blob', '_', readFile(root + 'templates.js'))(
	base, groups, TestBlob, s => s);

function check(condition, name) {
	if (!condition)
		throw new Error(name);
}

function reject(fn) {
	let failed = false;
	try { fn(); }
	catch (err) { failed = true; }
	check(failed, 'Invalid template accepted');
}

const rule = { '.type': 'rule', name: 'Private server', src: 'internal', dest: 'external',
	src_ip: '192.0.2.1', dest_ip: '192.0.2.2', comment: 'secret', target: 'ACCEPT',
	proto: ['udp'], src_port: '68', dest_port: '67', family: 'ipv4' };
const sample = api.derive(rule);
const json = JSON.stringify(sample);
check(!/192\.0|secret|Private|ACCEPT|internal|external/.test(json), 'Metadata leak');
check(api.parse(json).services[0].source_port === 68 && sample.directions[0] === 'forward', 'Ports');
check(api.derive({ ...rule, dest: undefined }).directions[0] === 'input', 'Input');
check(api.derive({ ...rule, src: undefined }).directions[0] === 'output', 'Output');
for (const invalid of [{ proto: ['tcp', 'udp'] }, { dest_port: '2-1' }, { src_port: '!67' },
	{ dest_port: '65536' }, { '.type': 'redirect' }, { family: 'bad' }])
	check(api.derive({ ...rule, ...invalid }) === null, 'Unsupported rule');
for (const invalid of ['null', '[]', '{}', 'x', json + ' '.repeat(65536),
	JSON.stringify({ ...sample, name: '☃'.repeat(22000) })])
	reject(() => api.parse(invalid));
for (const extra of [{ version: 0 }, { version: 1.5 }, { id: 'dhcp4-any' }, { id: '../' },
	{ id: 'x'.repeat(49) }, { name: ' ' }, { name: 'x'.repeat(101) }, { category: null },
	{ family: 'inet' }, { dest_ip: 'x' }, { directions: [] }, { directions: ['output', 'output'] },
	{ directions: ['input', 'dnat'] }, { services: [] }, { services: [null] },
	{ services: [...sample.services, ...sample.services] }])
	reject(() => api.parse(JSON.stringify({ ...sample, ...extra })));
for (const extra of [{ protocol: 'icmp' }, { destination_port: 0 }, { source_port: 65536 },
	{ destination_port: '80' }, { destination_port: 1.5 }, { enabled: true }, { id: '' }])
	reject(() => api.parse(JSON.stringify({ ...sample, services: [{ ...sample.services[0], ...extra }] })));

const full = { ...sample, services: Array.from({ length: 64 }, (_, n) =>
	({ ...sample.services[0], id: 'item-' + n, name: 'Ä'.repeat(100), destination_port: 65535 })) };
check(api.parse(JSON.stringify(full)).services.length === 64, 'Service count and port upper limits');
reject(() => api.parse(JSON.stringify({ ...full, services: full.services.concat(sample.services) })));
check(api.parse(json.padEnd(65536)).id === sample.id, '64 KiB inclusive');
reject(() => api.parse(json.padEnd(65536).replace('UDP', 'ÜDP')));
reject(() => api.parse(JSON.stringify({ ...sample, version: Number.MAX_SAFE_INTEGER + 1 })));

const state = { sections: [rule], metadata: [], changes: {} };
const catalog = api.collect(state, [{ template: { id: 'web' } }]);
const initial = JSON.stringify(state);
reject(() => api.prepare({ ...state, changes: { firewall_manager: [['delete', 'fm_t_udp_67']] } },
	catalog, json));
reject(() => api.prepare({ ...state, metadata: [{ '.type': 'group', '.name': 'fm_t_udp_67' }] },
	catalog, json));
reject(() => api.prepare(state, catalog, JSON.stringify({ ...sample, id: 'web' })));
const add = api.prepare(state, catalog, json);
check(add.operations.length === 1 && add.operations[0].config === 'firewall_manager' &&
	add.operations[0].kind === 'add' && Object.isFrozen(add.operations[0].values), 'Isolated creation');
check(JSON.stringify(state) === initial, 'Input changed');
state.metadata.push({ '.name': add.operations[0].id, '.type': 'template', '.anonymous': false,
	data: add.operations[0].values.data, unknown: 'keep' });
const stored = api.collect(state, []);
const entry = stored.list[0];
reject(() => api.prepare(state, stored, json));
reject(() => api.prepare(state, stored, json, entry));
reject(() => api.prepare(state, stored, JSON.stringify({ ...sample, id: 'other', version: 2 }), entry));
const edit = api.prepare(state, stored, JSON.stringify({ ...sample, version: 2 }), entry);
check(edit.operations[0].kind === 'set' && Object.keys(edit.operations[0].values).join() === 'data', 'Update');
const del = api.prepare(state, stored, null, entry, true);
check(del.operations.length === 1 && del.operations[0].config === 'firewall_manager' &&
	del.operations[0].kind === 'remove' && del.operations[0].before.unknown === 'keep', 'A9');
check(api.collect(state, [{ template: sample }]).broken.length === 1, 'Conflict');
state.metadata[0].data = 'bad';
check(api.collect(state, []).broken.length === 1 && groups.differences(edit, state).length, 'Corrupt template');
for (const protocol of ['88', '89', '103', '112']) {
	const direct = api.derive({ '.type': 'rule', src: 'wan', proto: protocol, src_ip: '192.0.2.2' });
	check(api.parse(JSON.stringify(direct)).services[0].protocol === protocol &&
		!JSON.stringify(direct).includes('192.0.2.2'), 'Routing template round trip');
	for (const key of ['source_port', 'destination_port']) {
		const item = { ...direct.services[0], [key]: 89 };
		reject(() => api.parse(JSON.stringify({ ...direct, services: [item] })));
	}
}
print('Vorlagen, Datenschutz, Versionen, Konflikte und Löschung OK');

const ranges = api.derive({ ...rule, dest_port: ['80','443','8000-8100'] });
check(api.parse(JSON.stringify(ranges)).services[0].destination_port.join() === '80,443,8000-8100', 'Multiport round trip');
for (const value of ['0-10', '1-65536', '10-10', [], [1, '4-3'], Array(33).fill(1)]) {
	let failed = false;
	try { api.parse(JSON.stringify({ ...ranges, services: [{ ...ranges.services[0], destination_port: value }] })); }
	catch (e) { failed = true; }
	check(failed, 'Invalid port list');
}
