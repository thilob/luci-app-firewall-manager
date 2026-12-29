'use strict';
load('tests/protocol_helpers.js');
const baseclass = { extend: obj => obj };
const groups = withProtocols('baseclass', readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/groups.js'))(baseclass);
const staging = withProtocols('baseclass', 'groups', readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/staging.js'))(baseclass, groups);
const id = 'fm_g_' + '1'.repeat(32);
const member = ['1', '2', '3'].map(n => 'fm_r_' + n.repeat(32));
const initial = {
	sections: member.map(sid => ({ '.type': 'rule', '.name': sid, '.anonymous': false,
		src: 'lan', dest: 'dmz', proto: 'tcp', target: 'ACCEPT', future: 'keep' })),
	metadata: [{ '.type': 'group', '.name': id, '.anonymous': false, member }],
	changes: { network: [['set', 'lan', 'mtu', '1500']] }
};

function check(condition, name) {
	if (!condition)
		throw new Error(name);
}

function fixture(mode) {
	const state = JSON.parse(JSON.stringify(initial));
	let reads = 0;
	const calls = [];
	return {
		state, calls,
		async read() {
			if (++reads === 2 && mode === 'unreadable')
				throw new Error('unreadable');
			return JSON.parse(JSON.stringify(state));
		},
		async stage(operation) {
			calls.push(operation.id);
			if (mode === 'ignored')
				return;
			if (calls.length === 2 && mode === 'denied')
				throw new Error('denied');
			Object.assign(state.sections.find(section => section['.name'] === operation.id), operation.values);
			state.changes.firewall ??= [];
			state.changes.firewall.push(['set', operation.id, 'enabled', '0']);
			if (calls.length === 2 && mode === 'lost')
				throw new Error('lost');
		}
	};
}

async function test() {
	for (const kind of ['order', 'rename']) {
		const op = { config: 'firewall', kind, id: member[0], before: initial.sections[0],
			values: kind === 'order' ? { sections: member.slice().reverse() } : { name: 'fm_r_' + 'e'.repeat(32) } };
		const request = groups.freezeCopy({ baseline: groups.fingerprint(initial), operations: [op] });
		const blocked = fixture('ignored');
		let denied = false;
		try { await staging.review(request)(request, blocked); }
		catch (error) { denied = error.message === 'read-only'; }
		check(denied && blocked.calls.length === 0, 'Lost permission: ' + kind);
		const ignored = fixture('ignored');
		ignored.state.canRename = ignored.state.canOrder = true;
		const result = await staging.review(request)(request, ignored);
		check(result.status === 'mismatch' && result.missing.length === 1, 'Ignored RPC: ' + kind);
	}
	const draft = groups.prepare(initial, id, 'disable', member);
	const restricted = fixture("ok");
	restricted.state.writable = false;
	let denied = false;
	try { await staging.review(draft)(draft, restricted); }
	catch (error) { denied = error.message === "read-only"; }
	check(denied && !restricted.calls.length, "Permissions changed during confirmation");
	for (const mode of ['denied', 'lost', 'unreadable', 'ignored', 'ok', 'stale', 'unconfirmed']) {
		const session = fixture(mode);
		const submit = staging.review(draft);
		if (mode === 'stale')
			session.state.metadata[0].member.reverse();
		if (mode === 'unconfirmed') {
			let blocked = false;
			try { await submit({ ...draft }, session); }
			catch (error) { blocked = error.message === 'confirmation-required'; }
			check(blocked && !session.calls.length, 'Confirmation');
			continue;
		}
		const result = await submit(draft, session);
		if (mode === 'stale')
			check(!session.calls.length && result.status === 'stale' && result.changes.length, 'A11');
		else if (mode === 'unreadable')
			check(result.status === 'unknown' && !result.actual, 'Lost read');
		else if (mode === 'ignored')
			check(result.status === 'mismatch' && result.missing.length === 3, 'Readback mismatch');
		else if (mode === 'ok')
			check(result.status === 'completed' && result.actual.changes.firewall.length === 3, 'Complete');
		else {
			check(result.status === 'interrupted' && session.calls.length === 2 &&
				result.acknowledged.length === 1 && result.failure.operation.id === member[1], 'A16 stop');
			check(result.actual.changes.firewall.length === (mode === 'denied' ? 1 : 2), 'A16 readback');
		}
		check(JSON.stringify(session.state.changes.network) === JSON.stringify(initial.changes.network) &&
			session.state.sections.every(rule => rule.future === 'keep'), 'Foreign changes');
		let replay = false;
		try { await submit(draft, session); }
		catch (error) { replay = error.message === 'confirmation-required'; }
		check(replay, 'No replay');
	}
}

let failure = new Error('Test did not finish');
test().then(() => { failure = null; }, error => { failure = error; });
drainMicrotasks();
if (failure)
	throw failure;
print('Vormerken im Testmodell, Abbruch und Rücklesen OK');
