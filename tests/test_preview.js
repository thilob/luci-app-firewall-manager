'use strict';
load('tests/protocol_helpers.js');
const base = { extend: obj => obj };
const validation = new Function('baseclass', readFile(arguments[1]))(base);
const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const library = withProtocols('baseclass', '_', readFile(root + 'catalog.js'))(base, s => s);
const items = library.entries(JSON.parse(readFile(arguments[0])));
const conflicts = withProtocols('baseclass', '_', 'validation', readFile(root + 'conflicts.js'))(base, s => s, validation);
const { plan } = withProtocols('baseclass', '_', 'validation', 'conflicts', readFile(root + 'preview.js'))(
	base, s => s, validation, conflicts);
const sections = ['lan', 'dmz', 'iot', 'wan'].map(name => ({ name, '.type': 'zone' }));
sections.push({ '.type': 'rule', name: 'Allow-DHCP-Renew', src: 'wan', proto: ['udp'], dest_port: '68' },
	{ '.type': 'rule', name: 'FM-lan-dmz-https', src: 'lan', dest: 'dmz', enabled: '0' });
const snapshot = JSON.stringify([sections, items]);
const form = { direction: 'forward', family: 'ipv4', target: 'ACCEPT',
	src: 'lan', dest: 'dmz', src_ip: '', dest_ip: '192.168.40.10' };

function draft(ids, changes = {}) {
	return plan(sections, items.filter(i => ids.includes(i.service.id)), { ...form, ...changes });
}

function assert(value, label) {
	if (!value)
		throw new Error(label);
}

function reject(ids, changes, reason) {
	try {
		draft(ids, changes);
	}
	catch (error) {
		assert(error.message.includes(reason), error.message);
		return;
	}
	throw new Error('Invalid draft accepted: ' + JSON.stringify(changes));
}

const https = ['https'];
const web = draft(https).rules;
assert(web.length === 1 && web[0].position === 3 && web[0].findings[0].kind === 'disabled', 'A1');
const rule = web[0].options;
assert(rule.proto === 'tcp' && rule.dest_port === '443' && rule.dest_ip === form.dest_ip &&
	rule.src === 'lan' && rule.dest === 'dmz' && rule.name.endsWith('-2'), 'A1 options');
assert(draft(['smtp', 'imaps']).rules.map(r => r.options.dest_port).join() === '25,993', 'A2');
const server = { direction: 'input', src: 'iot', role: 'server', dest_ip: '' };
const req = draft(['dhcpv4-anfrage'], server).rules[0].options;
assert(req.proto === 'udp' && req.src_port === '68' && req.dest_port === '67' &&
	!('dest' in req) && !('src_ip' in req), 'A3');
const reply = draft(['dhcpv4-antwort'], { ...server, src: 'wan', role: 'client' });
assert(reply.warnings.length && reply.rules[0].findings[0].rule.name === 'Allow-DHCP-Renew', 'A4');
reject(https, { direction: 'dnat' }, 'Port Forwards');
reject([], {}, 'service');
reject(https, { dest_ip: '2001:db8::1' }, 'address');
reject(https, { dest_ip: '001.0.0.1' }, 'address');
reject(https, { dest_ip: '10.0.0.1/8' }, 'address');
reject(https, { dest: '*' }, 'zone');
reject(https, { target: 'DNAT' }, 'action');
reject(['dhcpv4-anfrage'], { ...server, family: 'ipv6' }, 'incompatible');
reject(['dhcpv4-antwort'], server, 'DHCP');
const output = draft(['http', 'https', 'quic'], {
	direction: 'output', family: 'ipv6', dest_ip: '2001:db8::1' }).rules;
assert(output.map(r => r.options.proto + r.options.dest_port).join() === 'tcp80,tcp443,udp443' &&
	output.every(r => !('src' in r.options)), 'A12 OUTPUT');
assert(snapshot === JSON.stringify([sections, items]), 'Mutated input');
print('Regelentwürfe und Ablehnungsfälle OK');

const model = withProtocols('baseclass', readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/groups.js'))({ extend: obj => obj });
let seed = 0;
const random = { getRandomValues: bytes => bytes.fill(++seed) };
const reserved = 'fm_r_' + '01'.repeat(16);
const current = { sections, metadata: [], changes: { firewall: [['remove', reserved]] } };
const single = model.create(current, draft(https), '', random);
assert(single.operations.length === 1 && single.operations[0].id !== reserved &&
	single.operations[0].values.dest_port === '443', 'Single rule, no group');
const services = ['http', 'https', 'quic'];
const first = model.create(current, draft(services), 'Web', random);
const second = model.create(current, draft(services), 'Web', random);
assert(new Set([...first.operations, ...second.operations].map(o => o.id)).size === 8, 'A17 independent identities');
const group = first.operations[3];
assert(group.config === 'firewall_manager' && group.type === 'group' &&
	group.values.member.join() === first.operations.slice(0, 3).map(op => op.id).join() &&
	Object.keys(group.values).length === 2, 'A12 metadata without duplicated rule data');
const asSection = op => ({ ...op.values, '.type': op.type, '.name': op.id, '.anonymous': false });
const restored = model.resolve([...sections, ...first.operations.slice(0, 3).map(asSection)], [asSection(group)]);
assert(restored.groups[0].active === 3 && restored.individual.length === 2, 'A12 restored');
let collision = false;
try {
	model.create(current, draft(services), 'Web', { getRandomValues: bytes => bytes.fill(1) });
}
catch (error) {
	collision = error.message === 'id-collision';
}
assert(collision, 'Random collision must fail closed');
print('Kopierte Einzelregeln, Gruppen-IDs und Kollisionen OK');

// Both representations must describe exactly the endpoints in the UCI draft.
const path = withProtocols('baseclass', '_', readFile(root + 'packetpath.js'))(base, s => s);
for (const direction of ['input', 'output', 'forward']) {
	for (const target of ['ACCEPT', 'DROP', 'REJECT']) {
		const options = draft(['https'], { direction, target }).rules[0].options;
		const route = path.model(options);
		assert(route.direction === direction.toUpperCase() && route.target === target &&
			route.allowed === (target === 'ACCEPT'), 'Direction or verdict');
		assert(route.source.name === (direction === 'output' ? 'This router' : 'lan') &&
			route.destination.name === (direction === 'input' ? 'This router' : 'dmz') &&
			route.source.port === 'Any' && route.destination.port === '443' &&
			route.destination.address === form.dest_ip && route.protocol === 'TCP', 'Endpoints');
	}
}
const dhcp = path.model(req);
assert(dhcp.source.port === '68' && dhcp.destination.port === '67' &&
	dhcp.protocol === 'UDP' && dhcp.family === 'IPv4', 'DHCP endpoints');
assert(path.model(output[2].options).family === 'IPv6', 'IPv6');
print('Paketwege für INPUT, OUTPUT und FORWARD OK');

// Compare planned rules with each other, retaining the UCI positions of disabled rules.
const service = items.find(i => i.service.id === 'https');
const pair = plan(sections, [ service, service ], form).rules;
assert(pair[1].findings.map(f => f.kind).join() === 'disabled,duplicate' &&
	pair[1].findings[1].index === pair[0].position - 1, 'Redundancy within selection');
const denied = plan([ ...sections, { '.type': 'rule', name: 'Earlier block', src: 'lan', dest: 'dmz',
	proto: 'tcp', dest_ip: '192.168.40.0/24', dest_port: '400-500', target: 'DROP' } ], [ service ], form);
assert(denied.rules[0].findings.map(f => f.kind).join() === 'disabled,hidden' &&
	denied.rules[0].findings[1].rule.name === 'Earlier block', 'A6 and A10 in preview');
print('Verdeckung und doppelte Dienste im Entwurf OK');

const routing = draft(['bgp', 'ospfv2', 'eigrp', 'pim', 'vrrp'], { direction: 'input', dest_ip: '' });
const ops = model.create(current, routing, 'Routing', random).operations;
assert(ops.length === 6 && ops[0].values.dest_port === '179', 'BGP in mixed group');
for (const op of ops.slice(1, -1)) {
	const o = op.values;
	assert(['88', '89', '103', '112'].includes(o.proto) && !('dest_port' in o) && !('src_port' in o), 'IP protocol');
	assert(path.model(o).destination.port === null && path.model(o).protocol.includes('IP ' + o.proto), 'No ports in path');
}
const restoredRouting = model.resolve([...sections, ...ops.slice(0, -1).map(asSection)], [asSection(ops[5])]);
assert(restoredRouting.groups[0].active === 5 && !restoredRouting.groups[0].issues.length, 'Mixed group');
reject(['ospfv2'], {}, 'incompatible');
reject(['ospfv3'], { direction: 'input' }, 'incompatible');
reject(['ripng'], { direction: 'input' }, 'incompatible');
for (const item of items) {
	const { template, service } = item;
	const family = template.family === 'ipv6' ? 'ipv6' : 'ipv4';
	const direction = template.directions[0];
	const role = (direction === 'input') === template.id.endsWith('-request') ? 'server' : 'client';
	const r = plan(sections, [item], { ...form, direction, family, role, dest_ip: '' }).rules[0].options;
	assert(r.proto === service.protocol && (r.dest_port ?? '') === String(service.destination_port ?? '') &&
		(r.src_port ?? '') === String(service.source_port ?? ''), 'Unexpected UCI options ' + item.key);
}
print('Alle öffentlichen Dienste und gemischte Routinggruppe OK');

const multi = { ...items[0], service: { ...items[0].service, protocol: 'tcp',
	source_port: '1000-1100', destination_port: [80,443,'8080-8090'] } };
const ports = plan(sections, [multi], form).rules[0].options;
assert(ports.src_port === '1000-1100' && ports.dest_port === '80 443 8080-8090', 'UCI multiport');
assert(library.matches(multi, '8088') && !library.matches(multi, '8091'), 'Range search');
