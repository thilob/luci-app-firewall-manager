'use strict';
load('tests/protocol_helpers.js');
const { resolve, snapshot } = withProtocols('baseclass', readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/groups.js'))({ extend: obj => obj });

function check(value, message) {
	if (!value)
		throw new Error(message);
}

const id = n => 'fm_r_' + String(n).padStart(32, '0');
const web = ['HTTP', 'HTTPS', 'QUIC'].map((name, i) => ({
	'.name': id(i), '.type': 'rule', '.anonymous': false, name,
	src: 'lan', dest: 'dmz', dest_ip: '192.0.2.1', target: 'ACCEPT',
	proto: i === 2 ? ['udp'] : 'tcp', dest_port: i === 0 ? '80' : '443'
}));
const group = { '.type': 'group', '.anonymous': false, '.name': 'fm_g_' + '1'.repeat(32),
	name: 'Web', member: [id(0), id(1), id(2)] };
const state = snapshot(web, [group], {});
const original = resolve(web, [group]);
check(original.groups[0].active === 3 && !original.individual.length, 'A12');
const clone = { ...web[1], '.anonymous': true, '.name': 'cfg001' };
const moved = { ...web[2], enabled: '0', name: 'QUIC renamed', unknown: ['one', 'two'] };
const sections = [moved, web[0], clone, web[1]];
const changed = resolve(sections, [group]);
const summary = changed.groups[0];
check(summary.active === 2 && summary.total === 3 && summary.members[0].rule.name === moved.name &&
	summary.members[2].position === 4 && changed.individual[0].rule === clone, 'A13');
const partial = resolve([moved, { ...web[0], dest_ip: '192.0.2.2' }], [group]).groups[0];
check(partial.issues[0].reason === 'missing' && partial.mixed.includes('dest_ip'), 'A14');
check(resolve(sections, []).individual.length === 4, 'A15');
check(state !== snapshot(web.slice().reverse(), [group], {}) &&
	state !== snapshot(web, [group], { firewall: [['set', id(0), 'enabled', '0']] }) &&
	state !== snapshot(web, [{ ...group, member: [id(0)] }], {}) &&
	state !== snapshot([{ ...web[0], extra: '1' }, ...web.slice(1)], [group], {}), 'A16');
check(resolve(sections, null).individual.length === 4 && !resolve(sections, null).available, 'A17');
const another = { ...group, '.name': 'fm_g_' + '2'.repeat(32) };
check(resolve(web, [group, another]).groups.every(g => g.issues.length === 3), 'Duplicate membership');
const independent = web.map((rule, i) => ({ ...rule, '.name': id(i + 3) }));
const pair = resolve([...web, ...independent], [group, { ...another, member: [id(3), id(4), id(5)] }]);
check(pair.groups.every(g => g.active === 3 && !g.issues.length), 'Independent groups');
check(resolve(web, [{ ...group, member: [id(0), id(1)] }]).individual[0].rule === web[2], 'A18');
for (const change of [{ '.anonymous': true }, { target: 'SNAT' }, { '.type': 'redirect' }, { enabled: '?' }])
	check(resolve([{ ...web[0], ...change }, ...web.slice(1)], [group]).groups[0].issues.length, 'Invalid member');
check(snapshot(web, [group], {}) === state, 'Mutated fixture');
print('Gruppenabgleich und Vergleich von Momentaufnahmen OK');

const model = withProtocols('baseclass', readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/groups.js'))({ extend: obj => obj });
const base = { sections, metadata: [group], changes: { network: [['set', 'lan', 'mtu', '1500']] } };
const gid = group['.name'];
const plan = (action, selected, current = base) => model.prepare(current, gid, action, selected);
const disable = plan('disable', [id(1), id(0)]);
check(disable.operations.length === 2 && disable.operations[0].position === 2 &&
	disable.operations[1].position === 4 && disable.operations.every(op =>
		op.config === 'firewall' && op.kind === 'set' && JSON.stringify(op.values) === '{"enabled":"0"}'),
	'A15 only selected values in firewall order');
check(!plan('disable', [id(2)]).operations.length, 'No redundant changes');
check(plan('enable', [id(2)]).operations[0].values.enabled === '1', 'Enable');
check(plan('dissolve', []).operations.every(op => op.config === 'firewall_manager' &&
	op.kind === 'remove'), 'A15 preserve firewall');
check(!model.differences(disable, base).length && Object.isFrozen(disable.operations[0].values), 'Immutable');
check(model.differences(disable, { ...base, changes: {} })[0].key === 'changes', 'Other pending changes');
check(model.differences(disable, { ...base, sections: [{ ...moved, unknown: ['two'] }, ...sections.slice(1)] })[0].id === id(2), 'Unknown option');
check(model.differences(disable, { ...base, sections: sections.slice().reverse() }).length === 4, 'Moved');
check(model.differences(disable, { ...base, metadata: [] })[0].key === 'metadata', 'Group removed');
const detach = plan('detach', [id(2)]).operations;
check(detach.length === 1 && detach[0].config === 'firewall_manager' &&
	detach[0].values.member.join() === [id(0), id(1)].join(), 'A18 detach');
const afterDetach = { ...base, metadata: [{ ...group, ...detach[0].values }] };
const deletion = plan('delete', [id(0), id(1)], afterDetach).operations;
check(deletion.length === 3 && deletion.map(op => op.id).join() === [id(0), id(1), gid].join() &&
	deletion.every(op => op.kind === 'remove'), 'A18 explicit deletion');
const missing = { ...base, sections: sections.slice(1) };
check(plan('detach', [id(2)], missing).operations.length === 1, 'Repair missing reference');
for (const [action, selection, input] of [
	['delete', []], ['delete', [id(2)], afterDetach], ['delete', [id(0)], missing],
	['disable', [id(1), id(1)]], ['enable', [clone['.name']]], ['dissolve', [id(0)]],
	['enable', [id(0)], { ...base, metadata: null }], ['apply', [id(0)]],
	['delete', [id(0)], { ...base, sections: [...sections, web[0]] }]
]) {
	let blocked = false;
	try { plan(action, selection, input); }
	catch (err) { blocked = true; }
	check(blocked, 'Unsafe operation ' + action);
}
print('Gruppenaktionen und veraltete Vorschau OK');
const edit = model.prepare(base, gid, 'target', [id(0), id(2)], 'REJECT');
check(edit.operations.length === 2 && edit.operations.every(op =>
	JSON.stringify(op.values) === '{"target":"REJECT"}'), 'Shared target edit');
let invalid = false;
try { model.prepare(base, gid, 'target', [id(0)], 'DNAT'); }
catch (error) { invalid = error.message === 'invalid-target'; }
check(invalid, 'Unsupported target blocked');
