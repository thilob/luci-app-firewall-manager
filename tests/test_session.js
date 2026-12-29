'use strict';

const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/session.js');
const create = new Function('baseclass', 'uci', 'rpc', source);
const baseclass = { extend: obj => obj };

function check(condition, message) {
	if (!condition)
		throw new Error(message);
}

async function test() {
	const denied = new Set();
	const calls = [];
	const rpc = {
		declare(spec) {
			if (spec.object === 'uci' && spec.method === 'rename') return async (...args) => { calls.push(args); };
			check(spec.object === 'session' && spec.method === 'access', 'Unexpected RPC');
			return async (...args) => !denied.has(args.join('/'));
		}
	};
	const uci = {
		async callLoad(name) {
			if (denied.has(name))
				throw new Error('denied');
			return name === 'firewall' ? {
				b: { '.name': 'b', '.index': 2 }, a: { '.name': 'a', '.index': 1 }
			} : {};
		},
		async changes() {
			if (denied.has('changes'))
				throw new Error('denied');
			return {};
		},
		async callAdd(config, type, id, values) {
			calls.push([config, type, id, values]);
			return id;
		},
		async callOrder(...args) { calls.push(args); },
		async callSet(...args) { calls.push(args); },
		async callDelete(...args) { calls.push(args); }
	};
	const session = create(baseclass, uci, rpc);
	check((await session.read()).writable, 'Expected full access');
	denied.add('ubus/uci/order');
	denied.add('ubus/uci/rename');
	const restricted = await session.read();
	check(restricted.writable && !restricted.canOrder && !restricted.canRename, 'Granular permissions');
	denied.clear();
	for (const permission of [ 'uci/firewall/write', 'uci/firewall_manager/write', 'ubus/uci/add',
		'ubus/uci/set', 'ubus/uci/delete', 'firewall_manager', 'changes' ]) {
		denied.add(permission);
		const state = await session.read();
		check(!state.writable && state.sections.map(s => s['.name']).join() === 'a,b', permission);
		denied.clear();
	}
	check(!calls.length, 'Read calls must never stage data');
	const values = { enabled: '0' };
	await session.stage({ kind: 'add', type: 'rule', config: 'firewall', id: 'a', values });
	await session.stage({ kind: 'set', config: 'firewall', id: 'a', values });
	await session.stage({ kind: 'remove', config: 'firewall_manager', id: 'g' });
	check(JSON.stringify(calls) === JSON.stringify([
		['firewall', 'rule', 'a', values], ['firewall', 'a', values], ['firewall_manager', 'g', null]
	]), 'Unexpected UCI calls');
	for (const op of [{ kind: 'add', config: 'network' }, { kind: 'apply', config: 'firewall' }]) {
		let blocked = false;
		try { await session.stage(op); }
		catch (error) { blocked = true; }
		check(blocked && calls.length === 3, 'Unexpected operation');
	}
	const name = 'fm_r_' + '1'.repeat(32);
	await session.stage({ config: 'firewall', kind: 'rename', id: 'cfgabc', values: { name } });
	await session.stage({ config: 'firewall', kind: 'order', values: { sections: [name, 'b'] } });
	check(JSON.stringify(calls.slice(3)) === JSON.stringify([
		['firewall', 'cfgabc', name], ['firewall', [name, 'b']]
	]), 'Rename and order');
}

let failure = new Error('Test did not finish');
test().then(() => { failure = null; }, error => { failure = error; });
drainMicrotasks();
if (failure)
	throw failure;
print('LuCI-Sitzung, UCI-Aufrufe und eingeschränkte Rechte OK');
