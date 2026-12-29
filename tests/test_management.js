'use strict';
load('tests/protocol_helpers.js');
const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const base = { extend: obj => obj };
const groups = withProtocols('baseclass', readFile(root + 'groups.js'))(base);
const conflicts = { network: ip => ip === '192.0.2.1' ? '4' : null };
class Encoder {
	encode(text) { return encodeURIComponent(text).replace(/%../g, 'x'); }
}
const api = withProtocols('baseclass', 'groups', 'conflicts', 'TextEncoder', readFile(root + 'management.js'))(
	base, groups, conflicts, Encoder);
let n = 0;
const random = { getRandomValues: bytes => bytes.fill(++n) };
function ok(result, reason) {
	if (!result) throw new Error(reason);
}
function reject(fn) {
	try { fn(); } catch (e) { return; }
	throw new Error('Rejected operation expected');
}
const a = { '.type': 'rule', '.name': 'cfgabc123', '.anonymous': true, name: 'First', src: 'lan',
	proto: 'tcp', dest_port: '80 443 8080-8090', target: 'DROP', future: ['1','2'] };
const b = { ...a, '.name': 'existing', '.anonymous': false, name: 'Other', target: 'ACCEPT' };
const zone = { '.type': 'zone', '.name': 'z', name: 'lan' };
const state = { sections: [a, zone, b], metadata: [], changes: {}, canRename: true, canOrder: true };
const before = JSON.stringify(state);
const ids = ['existing', 'cfgabc123'];
const plan = (action, value = 'Demo') => api.prepare(state, action, ids, value, random);
const draft = plan('groupExisting');
const [rename, group] = draft.operations;
ok(rename.kind === 'rename' && rename.id === a['.name'] && group.values.member.join() ===
	[rename.values.name,'existing'].join() && Object.isFrozen(group.values.member), 'Stable references');
const grouped = { ...state, sections: [{ ...a, '.anonymous': false, '.name': rename.values.name }, zone, b],
	metadata: [{ ...group.values, '.type': 'group', '.name': group.id, '.anonymous': false }] };
const summary = groups.resolve(grouped.sections, grouped.metadata).groups[0];
ok(summary.members.length === 2 && !summary.issues.length, 'Existing named rules');
reject(() => api.prepare(grouped, 'groupExisting', group.values.member, 'Again', random));
reject(() => api.prepare({ ...state, canRename: false }, 'groupExisting', ids, 'Demo', random));
reject(() => api.prepare({ ...state, canOrder: false }, 'order', ids));
reject(() => api.prepare(state, 'order', ['existing']));
ok(plan('order').operations[0].values.sections.join() === 'existing,z,cfgabc123', 'Non-rule slots');
ok(plan('batchDisable').operations.length === 2 && plan('batchEnable').operations.length === 0, 'Toggle');
ok(plan('batchTarget','DROP').operations.length === 1, 'Target');
reject(() => plan('batchTarget','DNAT'));
const single = api.prepare(state, 'duplicate', ['existing'], '', random).operations;
ok(single.length === 1 && single[0].values.enabled === '0' && single[0].values.future.join() === '1,2',
	'Individual rule duplicate');
const copy = plan('duplicate').operations;
ok(copy.length === 3 && copy[0].values.future.join() === '1,2' && copy[0].values.enabled === '0' &&
	copy[1].values.name !== b.name && !('.name' in copy[0].values), 'Independent disabled copies');
const bundle = JSON.parse(api.serialize(summary));
const read = () => api.importGroup(state, JSON.stringify(bundle), random);
reject(read);
for (const rule of bundle.rules) delete rule.future;
for (const extra of [{ icmp_type: 'echo-request' }, { limit: '1/sec xyz' }, { enabled: null }]) {
	const original = bundle.rules[0];
	bundle.rules[0] = { ...original, ...extra };
	reject(read);
	bundle.rules[0] = original;
}
const imported = read().operations;
ok(imported.length === 3 && imported[0].values.enabled === '0' && imported[0].id !== rename.values.name, 'Import');
for (const extra of [{ '.name':'bad' }, { src:'missing' }, { dest_port:'400-300' }, { proto:'89' },
	{ target:'DNAT' }, { src_ip:'bad' }, { proto:[] }, { enabled:'bad' }]) {
	const original = bundle.rules[0];
	bundle.rules[0] = { ...original, ...extra };
	reject(read);
	bundle.rules[0] = original;
}
reject(() => api.importGroup(state, 'x'.repeat(65537), random));
ok(JSON.stringify(state) === before, 'Immutable state');
print('Grouping, duplicates, batch actions, ordering, group exchange OK');
