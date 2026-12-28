'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require validation';

const known = new Set([ 'name', 'enabled', 'src', 'dest', 'family', 'proto', 'target',
	'src_ip', 'dest_ip', 'src_port', 'dest_port' ]);
const labels = {
	disabled: _('Disabled rule skipped'),
	hidden: _('Allow rule shadowed by an earlier block'),
	duplicate: _('Redundant rule with the same action'),
	shadow: _('Different action shadowed by an earlier rule'),
	partial: _('Partial overlap'),
	unknown: _('Possible overlap, check additional conditions'),
	covered: _('Fully covered, earlier matches may decide the action')
};

function tokens(value) {
	return (Array.isArray(value) ? value : [ value ]).flatMap(v => String(v).trim().split(/\s+/));
}

function port(value) {
	const match = value.match(/^(\d{1,5})(?:[-:](\d{1,5}))?$/);
	if (!match)
		return null;
	const low = Number(match[1]), high = Number(match[2] || match[1]);
	return low <= high && high <= 65535 ? [ low, high ] : null;
}

// A prefix is represented by its leading bits, also for compressed IPv6.
function network(value) {
	const match = value.match(/^([^/]+)(?:\/(\d{1,3}))?$/);
	if (!match)
		return null;
	const v6 = match[1].includes(':');
	const words = v6 ? validation.parseIPv6(match[1]) : validation.parseIPv4(match[1]);
	const length = Number(match[2] ?? (v6 ? 128 : 32));
	if (!words || length > (v6 ? 128 : 32) || (!v6 && words.join('.') !== match[1]))
		return null;
	return (v6 ? '6' : '4') + words.map(n => n.toString(2).padStart(v6 ? 16 : 8, '0')).join('').slice(0, length);
}

function normalize(rule, index) {
	const src = rule.src || '', dest = rule.dest || '';
	const chain = src ? (dest ? 'forward' : 'input') : 'output';
	const global = (src || dest || '*') === '*';
	const enabled = String(rule.enabled ?? '1').toLowerCase();
	const disabled = [ '0', 'false', 'off', 'no' ].includes(enabled);
	const target = String(rule.target || '').toUpperCase();
	let uncertain = Object.keys(rule).some(k => !k.startsWith('.') && !known.has(k)) ||
		![ 'ACCEPT', 'DROP', 'REJECT' ].includes(target) ||
		(!disabled && ![ '1', 'true', 'on', 'yes' ].includes(enabled));
	const proto = tokens(rule.proto ?? 'tcpudp').flatMap(value => {
		const p = value.toLowerCase();
		if ([ 'any', '*' ].includes(p))
			return [ 'all' ];
		if (p === 'tcpudp')
			return [ 'tcp', 'udp' ];
		return [ protocols.canonical(p) ];
	});
	const any = proto.includes('all');
	// Exclude unrelated protocols while retaining the original UCI positions.
	// An inverted or malformed selector is not a safe exclusion.
	const explicit = proto.length && proto.every(p => /^[a-z0-9_-]+$/.test(p));
	const transport = proto.filter(protocols.supported);
	const other = !any && transport.length !== proto.length;
	if (!explicit || other)
		uncertain = true;
	if (explicit && other && !transport.length)
		return null;

	function values(key, parse) {
		if (rule[key] == null)
			return null;
		const items = tokens(rule[key]).map(parse);
		if (items.length && !items.includes(null)) {
			if (parse !== port)
				return items;
			const merged = [];
			for (const interval of items.sort((a, b) => a[0] - b[0])) {
				const last = merged[merged.length - 1];
				if (last && interval[0] <= last[1] + 1)
					last[1] = Math.max(last[1], interval[1]);
				else
					merged.push(interval);
			}
			return merged;
		}
		uncertain = true;
		return null;
	}
	const addresses = [ values('src_ip', network), values('dest_ip', network) ];
	let families = [ '4', '6' ];
	if ([ 'ipv4', 'ipv6' ].includes(rule.family))
		families = [ rule.family.slice(-1) ];
	else if (rule.family != null && rule.family !== 'any')
		uncertain = true;
	for (const ranges of addresses)
		if (ranges)
			families = families.filter(f => ranges.some(prefix => prefix.startsWith(f)));
	if (!families.length)
		uncertain = true;

	const ports = [ values('src_port', port), values('dest_port', port) ];
	if ((any || !explicit || other || transport.some(protocols.portless)) && ports.some(Boolean)) {
		uncertain = true;
		ports.fill(null);
	}
	return { rule, index, chain, global, src,
		dest: dest || (chain === 'output' ? '*' : ''), disabled, target, uncertain,
		families, proto: any || !explicit ? null : transport, addresses, ports };
}

// Return 0 for disjoint, 1 for intersection and 2 for containment.
function relation(a, b, contains, overlaps) {
	if (!a)
		return 2;
	if (!b)
		return 1;
	if (b.every(y => a.some(x => contains(x, y))))
		return 2;
	return b.some(y => a.some(x => overlaps(x, y))) ? 1 : 0;
}

const equal = (x, y) => x === y;
const covers = (x, y) => y.startsWith(x);
const intersects = (x, y) => covers(x, y) || covers(y, x);
const includesPort = (x, y) => x[0] <= y[0] && x[1] >= y[1];
const sharesPort = (x, y) => x[0] <= y[1] && x[1] >= y[0];

function compare(a, b) {
	if (a.chain !== b.chain)
		return 0;
	let result = 2;
	for (const key of [ 'src', 'dest' ]) {
		if (a[key] !== b[key] && a[key] !== '*') {
			if (b[key] !== '*')
				return 0;
			result = 1;
		}
	}
	return Math.min(result, relation(a.families, b.families, equal, equal),
		relation(a.proto, b.proto, equal, equal),
		...a.addresses.map((v, i) => relation(v, b.addresses[i], covers, intersects)),
		...a.ports.map((v, i) => relation(v, b.ports[i], includesPort, sharesPort)));
}

function analyze(rules, start = 0) {
	const entries = rules.map(normalize).filter(Boolean);
	// fw4 emits the base chain before its zone jumps. Preserve UCI order within each chain.
	const ordered = entries.filter(r => r.global).concat(entries.filter(r => !r.global));
	const reports = rules.map(() => []);
	for (const [ i, current ] of ordered.entries()) {
		if (current.disabled || current.index < start)
			continue;
		let prior = false;
		for (let j = 0; j < i; j++) {
			const earlier = ordered[j];
			const overlap = compare(earlier, current);
			if (!overlap)
				continue;
			const uncertain = earlier.uncertain || current.uncertain;
			const complete = !earlier.disabled && !uncertain && overlap === 2;
			let kind = 'partial';
			if (earlier.disabled)
				kind = 'disabled';
			else if (uncertain)
				kind = 'unknown';
			else if (complete) {
				if (prior)
					kind = 'covered';
				else if (earlier.target === current.target)
					kind = 'duplicate';
				else
					kind = current.target === 'ACCEPT' ? 'hidden' : 'shadow';
			}
			const report = reports[current.index];
			const item = { kind, index: earlier.index, rule: earlier.rule };
			if (report.length < 20)
				report.push(item);
			else if (complete)
				report.push(item);
			else if (report.length === 20)
				report.push(null);
			if (complete)
				break;
			if (!earlier.disabled)
				prior = true;
		}
	}
	return reports;
}

function reference(rule, index) {
	return '#' + (index + 1) + ' · ' + (rule.name || rule['.name'] || _('Unnamed rule')) +
		' · ' + (rule.target || '—');
}

function findings(report) {
	return E('ul', { 'class': 'fm-findings' }, report.map(item => item ?
		E('li', { 'data-finding': item.kind }, [
			E('strong', {}, [ labels[item.kind] ]), ' · ', reference(item.rule, item.index)
		]) : E('li', {}, [ _('Further matches omitted.') ])));
}

return baseclass.extend({
	analyze, findings, normalize, compare, network,

	render(sections) {
		const rules = sections.filter(s => s['.type'] === 'rule');
		const reports = analyze(rules);
		const nodes = [];
		reports.forEach((report, index) => {
			if (!report.length)
				return;
			const rule = rules[index];
			nodes.push(E('div', { 'class': 'cbi-section', 'data-rule-index': index + 1 }, [
				E('h4', {}, [ reference(rule, index) ]),
				E('p', {}, [ rule.src || _('This router'), ' → ', rule.dest || (rule.src ? _('This router') : '*'),
					' · ', tokens(rule.proto ?? 'tcpudp').map(protocols.label).join(', '),
					...(protocols.portless(rule.proto) ? [] : [ ' · ', _('Destination port'), ' ', String(rule.dest_port || '*') ]) ]),
				findings(report)
			]));
		});
		return E('section', { id: 'fm-conflicts', style: 'overflow-wrap:anywhere' }, [
			E('p', {}, [ _('Traffic Rules numbers follow UCI order. Global rules run before zone rules. No rules are reordered.') ]),
			E('p', {}, [ _('Static comparison for supported protocols. Other conditions, external rules and connection state may change the result.') ]),
			...(nodes.length ? nodes : [ E('p', {}, [ _('No overlaps found in the rules compared.') ]) ])
		]);
	}
});
