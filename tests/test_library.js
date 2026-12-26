'use strict';
const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/catalog.js');
const library = new Function('baseclass', 'request', '_', source)({ extend: obj => obj }, {}, s => s);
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
print('Dienstsuche OK, ' + items.length + ' Dienste');
