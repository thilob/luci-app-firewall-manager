'use strict';
'require baseclass';

// Numeric IP protocols are stored as strings in UCI and have no transport ports.
const direct = new Map([ [ '88', 'EIGRP' ], [ '89', 'OSPF' ], [ '103', 'PIM' ], [ '112', 'VRRP' ] ]);
const aliases = new Map([ [ '6', 'tcp' ], [ '17', 'udp' ], [ 'ospfigp', '89' ] ]);
for (const [ number, name ] of direct)
	aliases.set(name.toLowerCase(), number);

const canonical = value => aliases.get(String(value).toLowerCase()) || String(value).toLowerCase();
const portless = value => direct.has(canonical(value));
const supported = value => [ 'tcp', 'udp' ].includes(value) || direct.has(value);
const label = value => portless(value) ? direct.get(canonical(value)) + ' (IP ' + canonical(value) + ')' :
	String(value).toUpperCase();

function validService(service) {
	const port = n => Number.isInteger(n) && n > 0 && n <= 65535;
	if (!supported(service.protocol))
		return false;
	if (portless(service.protocol))
		return !('source_port' in service || 'destination_port' in service);
	return port(service.destination_port) && (!('source_port' in service) || port(service.source_port));
}

return baseclass.extend({ canonical, portless, supported, label, validService, numbers: Array.from(direct.keys()) });
