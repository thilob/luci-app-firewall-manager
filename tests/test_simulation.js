'use strict';
load('tests/protocol_helpers.js');

const base = { extend: obj => obj };
const validation = new Function('baseclass', readFile(arguments[0]))(base);
const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const conflicts = withProtocols('baseclass', '_', 'validation', readFile(root + 'conflicts.js'))(
	base, s => s, validation);
const { simulate } = withProtocols('baseclass', '_', 'conflicts', readFile(root + 'simulation.js'))(
	base, s => s, conflicts);
const zones = [ { '.type': 'defaults', input: 'REJECT', forward: 'DROP', output: 'ACCEPT' },
	{ '.type': 'zone', name: 'lan', input: 'ACCEPT', forward: 'ACCEPT' },
	{ '.type': 'zone', name: 'wan', output: 'DROP' } ];
const packet = { src: 'lan', dest: 'wan', src_ip: '192.0.2.4', dest_ip: '198.51.100.1',
	src_port: '12345', dest_port: '443', proto: 'tcp', family: 'ipv4' };
const rule = { '.type': 'rule', src: 'lan', dest: 'wan', name: 'service',
	dest_ip: '198.51.100.0/24', dest_port: '440-450', src_port: '12345', target: 'ACCEPT' };
const fwd = { '.type': 'forwarding', src: 'lan', dest: 'wan' };
const deny = { ...rule, target: 'REJECT' };
let count = 0;
function check(entries, changes, expected, established = 'ACCEPT', external = false) {
	const input = [ zones.concat(entries), { ...packet, ...changes }, external ];
	const before = JSON.stringify(input);
	const r = simulate(...input);
	if (r.fresh.verdict !== expected || r.established.verdict !== established || JSON.stringify(input) !== before)
		throw new Error(JSON.stringify([ input, r, expected, established ]));
	count++;
	return r;
}
check([], {}, 'DROP');
check([], { dest: 'lan' }, 'ACCEPT');
check([], { dest: '' }, 'ACCEPT');
check([], { src: 'wan', dest: '' }, 'REJECT');
check([], { src: '' }, 'DROP');
check([], { src: '', dest: 'lan' }, 'ACCEPT');
check([rule], {}, 'ACCEPT');
check([deny], {}, 'REJECT');
check([deny, rule], { dest_port: '80' }, 'DROP');
check([rule], { src_port: '12346' }, 'DROP');
check([rule], { dest_ip: '198.51.101.4' }, 'DROP');
check([rule], { proto: 'udp' }, 'ACCEPT');
check([rule], { family: 'ipv6', src_ip: '2001:db8::1', dest_ip: '2001:db8::2' }, 'DROP');
check([{ ...rule, dest_ip: '2001:db8::/64' }], { family: 'ipv6', src_ip: '2001:db8::1',
	dest_ip: '2001:db8::2' }, 'ACCEPT');
check([rule, { ...deny, src: '*' }], {}, 'REJECT');
check([fwd], {}, 'ACCEPT');
check([fwd, deny], {}, 'REJECT');
check([deny, { ...fwd, src: '*' }], {}, 'ACCEPT');
check([{ ...fwd, family: 'ipv6' }], {}, 'DROP');
check([{ ...deny, src: undefined, dest: undefined }], { src: '' }, 'REJECT');
check([{ ...deny, dest: undefined }], { dest: '' }, 'REJECT');
check([{ ...rule, limit: '1/sec' }, deny], {}, '?');
check([{ ...rule, target: 'MARK' }], {}, '?');
check([{ ...rule, target: 'MARK', proto: 'udp' }], {}, 'DROP');
check([{ '.type': 'redirect', src: 'lan' }], {}, '?', '?');
check([{ '.type': 'include', enabled: '0' }], {}, 'DROP');
check([rule], {}, '?', '?', true);
check([rule, { '.type': 'include', type: 'nftables' }], {}, '?', '?');
check([zones[1]], {}, '?', '?');
check([], { src: 'missing' }, '?', '?');
const r = check([{ ...deny, enabled: '0' }, { ...rule, proto: 'udp' }, rule, deny], {}, 'ACCEPT');
if (r.steps.length !== 3 || !r.steps[0].reason.includes('Disabled') || !r.fresh.reason.includes('#3'))
	throw new Error('Trace');
for (const extra of [{ src: '', dest: '' }, { family: 'any' }, { src_ip: '2001:db8::1' },
	{ src_ip: '192.0.2.0/24' }, { dest_ip: '' }, { src_port: '0' }, { proto: 'icmp' }, { dest_port: '65536' }]) {
	let rejected = false;
	try { simulate(zones, { ...packet, ...extra }); }
	catch (err) { rejected = true; }
	if (!rejected)
		throw new Error(JSON.stringify(extra));
	count++;
}
const ospf = { ...rule, proto: '89' };
delete ospf.src_port;
delete ospf.dest_port;
const noPorts = { proto: '89', src_port: undefined, dest_port: undefined };
check([rule, ospf], noPorts, 'ACCEPT');
check([{ ...ospf, proto: 'ospf' }], noPorts, 'ACCEPT');
check([ospf], { ...noPorts, proto: '88' }, 'DROP');
check([ospf], {}, 'DROP');
print('Simulation NEW, ESTABLISHED und A7 OK, ' + count + ' Fälle');
