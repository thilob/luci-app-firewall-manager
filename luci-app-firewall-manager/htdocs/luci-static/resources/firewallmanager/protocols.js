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

function interval(value) {
	if (Number.isInteger(value) && value >= 1 && value <= 65535)
		return [ value, value ];
	const match = typeof value === 'string' && value.match(/^([1-9]\d{0,4})-([1-9]\d{0,4})$/);
	return match && +match[1] < +match[2] && +match[2] <= 65535 ? [ +match[1], +match[2] ] : null;
}

function port(value) {
	return Array.isArray(value) ? value.length > 0 && value.length <= 32 && value.every(interval) : !!interval(value);
}

function parsePorts(value) {
	const list = [value].flat();
	if (list.some(v => typeof v !== 'string' && !Number.isInteger(v)))
		return null;
	const parts = list.flatMap(v => String(v).trim().split(/\s+/)).map(v => /^[1-9]\d{0,4}$/.test(v) ? Number(v) : v);
	if (!port(parts))
		return null;
	return parts.length === 1 ? parts[0] : parts;
}

function formatPorts(value) {
	return Array.isArray(value) ? value.join(' ') : String(value);
}

function validService(service) {
	if (!supported(service.protocol))
		return false;
	if (portless(service.protocol))
		return !('source_port' in service || 'destination_port' in service);
	return port(service.destination_port) && (!('source_port' in service) || port(service.source_port));
}

return baseclass.extend({ canonical, portless, supported, label, validService, interval, parsePorts, formatPorts, numbers: Array.from(direct.keys()) });
