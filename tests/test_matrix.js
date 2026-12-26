'use strict';

const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/matrix.js');
const { model } = new Function('baseclass', '_', source)({ extend: obj => obj }, s => s);
const base = [
	{ '.type': 'defaults', input: 'REJECT', output: 'ACCEPT', forward: 'DROP' },
	{ '.type': 'zone', name: 'lan', input: 'ACCEPT', forward: 'ACCEPT' },
	{ '.type': 'zone', name: 'wan', output: 'REJECT' },
	{ '.type': 'zone', name: 'dmz' }
];
const allow = { '.type': 'forwarding', src: 'lan', dest: 'wan' };
const web = { '.type': 'rule', src: 'lan', dest: 'dmz', proto: 'tcp', dest_port: '443', target: 'ACCEPT' };
const original = JSON.stringify([base, allow, web]);
let count = 0;
function test(src, dest, status, ...extra) {
	const info = model([...base, ...extra]).cell(src, dest);
	if (info.status !== status || (info.status === 'unknown') !== !!info.reasons.length)
		throw new Error(JSON.stringify(info));
	count++;
	return info;
}

test('lan', 'lan', 'allow');
test('lan', 'dmz', 'block');
test('wan', 'wan', 'block');
test(null, 'wan', 'block');
test('lan', null, 'allow');
test(null, 'lan', 'allow');
test('wan', null, 'block');
test('lan', 'wan', 'allow', allow);
test('wan', 'lan', 'block', allow);
test('lan', 'wan', 'block', { ...allow, enabled: '0' });
test('lan', 'wan', 'limited', { ...allow, family: 'ipv4' });
test('lan', 'dmz', 'allow', { ...allow, dest: '*' });
test('lan', 'dmz', 'limited', web);
test('lan', 'dmz', 'block', { ...web, enabled: 'off' });
test('lan', 'dmz', 'unknown', { ...web, enabled: 'maybe' });
test('lan', 'dmz', 'unknown', { ...web, target: 'CUSTOM' });
test('lan', 'dmz', 'unknown', { ...web, family: 'bad' });
test('lan', 'dmz', 'unknown', { '.type': 'include' });
test('lan', 'dmz', 'block', { '.type': 'include', enabled: '0' });
test('lan', 'dmz', 'unknown', { '.type': 'redirect', src: 'lan', dest: 'dmz' });
test('wan', 'dmz', 'block', { '.type': 'redirect', src: 'lan', dest: 'dmz' });
test('lan', 'wan', 'limited', allow, { ...web, dest: '*', target: 'DROP' });
test('wan', null, 'limited', { ...web, src: '*', dest: undefined });
test(null, 'wan', 'limited', { ...web, src: undefined, dest: undefined });
test(null, 'wan', 'block', { ...web, src: '*', dest: '*' });
test('lan', 'wan', 'block', allow, { '.type': 'rule', src: '*', dest: '*', proto: 'all', target: 'DROP' });
test('lan', 'wan', 'allow', { ...allow, src: '*' }, { ...web, dest: 'wan', target: 'DROP' });
test('lan', 'wan', 'unknown', { ...base[1] });
test('lan', 'wan', 'unknown', { ...base[0] });
test('lan', 'wan', 'unknown', { '.type': 'zone' });
const path = test('lan', 'dmz', 'limited', { ...web, src: 'wan' }, web, { ...web, enabled: '0' });
if (path.rows.map(row => row.position).join() !== '2,3' || path.direction !== 'forward' ||
    !path.inherited || path.policy !== 'DROP' || original !== JSON.stringify([base, allow, web]))
	throw new Error('Rule position, defaults or immutable inputs');
if (model([]).axes.length !== 1 || model(base).axes.join() !== 'lan,wan,dmz,' ||
    model([...base, base[1]]).cell('lan', 'dmz').usable)
	throw new Error('Invalid axes');
print('Zonenmatrix OK, ' + count + ' Pfade');
