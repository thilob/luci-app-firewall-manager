'use strict';
load('tests/protocol_helpers.js');
const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/catalog.js');
const library = withProtocols('baseclass', 'request', '_', source)({ extend: obj => obj }, {}, s => s);
const items = library.entries(JSON.parse(readFile(arguments[0])));

function expect(query, expected) {
	const keys = items.filter(item => library.matches(item, query)).map(item => item.key);
	if (keys.sort().join() !== expected.sort().join())
		throw new Error(query + ' -> ' + keys.join());
}

expect('443', ['web/https', 'web/quic']);
expect('  TcP   443 ', ['web/https']);
expect('udp 443', ['web/quic']);
expect('Mail imaps', ['mail/imaps']);
expect('53', ['dns/dns-udp', 'dns/dns-tcp']);
expect('67', ['dhcp4-request/dhcpv4-anfrage', 'dhcp4-reply/dhcpv4-antwort']);
expect('80', ['web/http']);
expect('65536', []);
expect('mqtt tls', ['mqtt/mqtt-tls']);
expect('ospf', ['routing-ospfv2/ospfv2', 'routing-ospfv3/ospfv3']);
expect('IP 89', ['routing-ospfv2/ospfv2', 'routing-ospfv3/ospfv3']);
expect('tcp 89', []);
expect('TCP 179', ['routing-bgp/bgp']);
expect('UDP 521', ['routing-ripng/ripng']);
expect('WireGuard', ['vpn/wireguard']);
expect('postgresql', ['databases/postgresql']);
expect('RDP', ['remote-desktop/rdp-udp', 'remote-desktop/rdp-tcp']);
expect('routing', items.filter(i => i.template.category === 'Routing').map(i => i.key));
print('Dienstsuche OK, ' + items.length + ' Dienste');
