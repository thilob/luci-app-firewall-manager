'use strict';
load('tests/protocol_helpers.js');

const base = { extend: obj => obj };
const validation = new Function('baseclass', readFile(arguments[0]))(base);
const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const { analyze } = withProtocols('baseclass', '_', 'validation', readFile(root + 'conflicts.js'))(
	base, s => s, validation);
const allow = { src: 'lan', dest: 'dmz', family: 'ipv4', proto: 'tcp', dest_ip: '192.0.2.10',
	dest_port: '443', target: 'ACCEPT' };
const block = { src: 'lan', dest: 'dmz', target: 'DROP' };
let count = 0;
function check(rules, expected, index = rules.length - 1) {
	const before = JSON.stringify(rules);
	const result = analyze(rules)[index].map(item => item ? item.kind + item.index : 'more').join();
	if (result !== expected || before !== JSON.stringify(rules))
		throw new Error(JSON.stringify(rules) + ': ' + result + ' != ' + expected);
	count++;
}
function pair(changes, expected, current = allow) {
	check([ { ...block, ...changes }, current ], expected ? expected + '0' : '');
}
pair({}, 'hidden');
pair({ proto: 'all', target: 'REJECT' }, 'hidden');
pair({ proto: 'any', src: '*' }, 'hidden');
pair({ dest: '*' }, 'hidden');
pair({ dest: 'wan' }, '');
pair({ src: 'iot' }, '');
pair({ src: undefined }, '');
pair({ dest: undefined }, '');
pair({ family: 'ipv6' }, '');
pair({ proto: [ 'udp' ] }, '');
for (const proto of [ 'igmp', 'icmp', 'icmpv6', 'ipv6-icmp', 'esp', '58', 'gre' ])
	pair({ proto }, '');
check([ { ...allow, proto: 'udp' }, { ...block, proto: 'igmp' } ], '');
check([ { ...block, proto: 'esp' }, block, allow ], 'hidden1');
pair({ proto: '!udp' }, 'unknown');
pair({ proto: [ 'tcp', 'udp' ] }, 'hidden');
pair({ proto: '6' }, 'hidden');
pair({ proto: 'udp tcp', dest_port: '80 443' }, 'hidden');
pair({ dest_port: '400:500', dest_ip: '192.0.2.0/24' }, 'hidden');
pair({ dest_port: [ '1-79', '80-443' ] }, 'hidden', { ...allow, dest_port: '78-90' });
pair({ dest_port: '444-500' }, '');
pair({ src_port: '400-500' }, 'partial');
pair({ src_port: '400-500' }, '', { ...allow, src_port: '22' });
pair({ dest_ip: '192.0.2.11' }, '');
pair({ src_ip: '192.0.2.0/24' }, 'partial');
pair({ dest_ip: '192.0.2.10' }, 'partial', { ...allow, dest_ip: '192.0.2.0/24' });
pair({ dest_ip: '2001:db8::/32' }, '');
const v6 = { ...allow, family: 'ipv6', dest_ip: '2001:db8:0:1::1' };
pair({ dest_ip: '2001:0db8::/48' }, 'hidden', v6);
pair({ dest_ip: '2001:db8::/64' }, '', v6);
pair({ family: 'ipv4' }, 'partial', { ...block, family: 'any' });
pair({ enabled: '0' }, 'disabled');
pair({ enabled: 'off' }, 'disabled');
pair({}, '', { ...allow, enabled: '0' });
for (const extra of [ { src_mac: '00:00:00:00:00:00' }, { ipset: 'set' }, { limit: '1/sec' },
	{ weekdays: 'Mon' }, { target: 'MARK' }, { dest_port: '!443' }, { src_ip: '!192.0.2.10' },
	{ dest_port: '99999' }, { proto: 'all', dest_port: '80' }, { future: 'option' } ])
	pair(extra, 'unknown');
check([ allow, allow ], 'duplicate0');
check([ allow, block ], 'partial0');
check([ allow, { ...allow, target: 'REJECT' } ], 'shadow0');
check([ { ...block, enabled: '0' }, block, allow ], 'disabled0,hidden1');
check([ { ...allow, src_ip: '192.0.2.11' }, block, allow ], 'partial0,covered1');
check([ allow, { ...block, src: '*' } ], 'hidden1', 0);
check([ { src: 'wan', target: 'REJECT' }, { ...allow, src: 'wan', dest: undefined } ], 'hidden0');
check([ { target: 'DROP' }, { ...allow, src: undefined } ], 'hidden0');
check([ { ...allow, src: undefined }, { ...block, src: undefined, dest: '*' } ], 'hidden1', 0);
check([ { ...block, src: '*' }, { ...allow, src: '*' } ], 'hidden0');
const ospf = { ...block, proto: '89', target: 'ACCEPT' };
check([{ ...block, proto: 'ospf' }, ospf], 'hidden0');
check([{ ...block, proto: 'all' }, ospf], 'hidden0');
check([block, ospf], '');
check([{ ...block, proto: '88' }, ospf], '');
print('Regelanalyse A6 und A10 OK, ' + count + ' Fälle');
