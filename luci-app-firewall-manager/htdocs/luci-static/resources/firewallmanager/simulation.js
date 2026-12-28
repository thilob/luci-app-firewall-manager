'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require firewallmanager.conflicts as conflicts';

const disabled = s => [ '0', 'false', 'off', 'no' ].includes(String(s.enabled).toLowerCase());
const matches = (ref, zone) => ref === '*' || ref === zone;
const actions = [ 'ACCEPT', 'DROP', 'REJECT' ];

function validate(packet) {
	const { src, dest, family, proto } = packet;
	if ((!src && !dest) || ![ 'ipv4', 'ipv6' ].includes(family) || !protocols.supported(proto))
		throw new Error(_('Choose a network endpoint, IP family and protocol.'));
	for (const side of [ 'src', 'dest' ]) {
		const address = packet[side + '_ip'];
		const port = packet[side + '_port'];
		if (typeof address !== 'string' || address.includes('/') ||
		    conflicts.network(address)?.[0] !== family.slice(-1))
			throw new Error(_('Enter two host addresses matching the IP family.'));
		if (protocols.portless(proto)) {
			if (port != null)
				throw new Error(_('Invalid service protocol or port combination.'));
			continue;
		}
		if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535)
			throw new Error(_('Enter both ports from 1 to 65535.'));
	}
}

function simulate(sections, packet, external = false) {
	validate(packet);
	const { src, dest, family } = packet;
	const probe = conflicts.normalize({ ...packet, target: 'ACCEPT' }, -1);
	const direction = probe.chain;
	const steps = [];
	const result = (verdict, reason) => ({ verdict, reason });
	const done = (fresh, established) => ({ direction, steps, fresh, established });
	const unknown = reason => result('?', reason);
	const both = reason => done(unknown(reason), unknown(reason));
	const defaults = sections.filter(s => s['.type'] === 'defaults');
	const active = sections.filter(s => !disabled(s));
	if (external || active.some(s => s['.type'] === 'include'))
		return both(_('An external chain or firewall include may override the result.'));
	if (active.some(s => s['.type'] === 'redirect' && (!s.src || matches(s.src, src))))
		return both(_('Address translation may change the packet path.'));

	const zones = new Map();
	for (const name of [ src, dest ].filter(Boolean)) {
		const rows = active.filter(s => s['.type'] === 'zone' && s.name === name);
		if (rows.length !== 1 || !/^[a-zA-Z0-9_]+$/.test(name) ||
		    ![ '1', 'true', 'on', 'yes' ].includes(rows[0].enabled ?? '1'))
			return both(_('Check zone names, activation and default policies.'));
		if (![ 'any', family ].includes(rows[0].family || 'any'))
			return both(_('A zone is limited to one IP family.'));
		zones.set(name, rows[0]);
	}

	const established = result('ACCEPT', _('Connection tracking accepts established traffic before Traffic Rules.'));
	const rules = sections.filter(s => s['.type'] === 'rule');
	const entries = rules.map((rule, index) => ({ rule, index, forwarding: false }));
	for (const row of sections.filter(s => s['.type'] === 'forwarding' && src && dest)) {
		entries.push({ rule: { ...row, target: 'ACCEPT', proto: 'all' }, forwarding: true });
	}

	// Each base chain processes global filters and forwardings before the zone jump.
	for (const global of [ true, false ]) {
		for (const { rule, index, forwarding } of entries) {
			const first = rule.src || rule.dest || '*';
			if ((first === '*') !== global)
				continue;
			if (forwarding && (!rule.src || !rule.dest))
				continue;
			const normalized = conflicts.normalize(rule, index);
			const chain = rule.src ? (rule.dest ? 'forward' : 'input') : 'output';
			if (chain !== direction || (src && !matches(rule.src, src)) ||
			    (dest && !matches(rule.dest || '*', dest)))
				continue;
			const label = (forwarding ? _('Zone forwarding') : '#' + (index + 1)) + ' · ' +
				(rule.name || rule['.name'] || _('Unnamed rule'));
			const step = reason => steps.push({ label, reason });
			if (disabled(rule)) {
				step(_('Disabled rule skipped'));
				continue;
			}
			const overlap = normalized && conflicts.compare(normalized, probe);
			if (!overlap) {
				step(_('Packet does not match the protocol, family, addresses or ports.'));
				continue;
			}
			if (normalized.uncertain || overlap !== 2) {
				step(_('Check additional conditions or an unsupported action.'));
				return done(unknown(label), established);
			}
			step(_('First match') + ' · ' + normalized.target);
			return done(result(normalized.target, label), established);
		}
	}

	const zone = direction === 'input' || src === dest ? zones.get(src) :
		direction === 'output' ? zones.get(dest) : null;
	const policy = String(zone?.[direction] || defaults[0]?.[direction] || 'DROP').toUpperCase();
	if (defaults.length > 1 || !actions.includes(policy))
		return done(unknown(_('Check zone names, activation and default policies.')), established);
	return done(result(policy, zone?.[direction] ? _('Zone policy') : _('Default policy')), established);
}

return baseclass.extend({
	simulate,

	render(sections) {
		const fields = {};
		const output = E('div', { id: 'fm-sim-result', role: 'status' });
		const router = _('This router');
		const names = sections.filter(s => s['.type'] === 'zone' && s.name && !disabled(s)).map(s => s.name);
		function field(key, title, values) {
			const id = 'fm-sim-' + key;
			const widget = values ? E('select', { id, 'class': 'cbi-input-select' },
				values.map(v => E('option', { value: v }, [ key === 'proto' ? protocols.label(v) : v || router ]))) :
				E('input', { id, type: 'text', 'class': 'cbi-input-text', autocomplete: 'off',
					inputmode: key.endsWith('_port') ? 'numeric' : 'text' });
			fields[key] = widget;
			return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title', for: id }, [ title ]),
				E('div', { 'class': 'cbi-value-field' }, [ widget ])
			]);
		}
		const external = E('input', { type: 'checkbox', id: 'fm-sim-external' });
		function show() {
			try {
				const packet = Object.fromEntries(Object.entries(fields).map(([k, el]) => [ k, el.value.trim() ]));
				if (protocols.portless(packet.proto)) {
					delete packet.src_port;
					delete packet.dest_port;
				}
				const report = simulate(sections, packet, external.checked);
				const heading = (state, decision) => E('div', { 'data-state': state, 'data-verdict': decision.verdict }, [
					E('h4', {}, [ state + ' · ' + (decision.verdict === '?' ? _('Unclear') : decision.verdict) ]),
					E('p', {}, [ decision.reason ])
				]);
				output.replaceChildren(
					E('h3', {}, [ report.direction.toUpperCase() + ' · ' + (packet.src || router) + ' → ' + (packet.dest || router) ]),
					heading('NEW', report.fresh),
					E('ol', {}, report.steps.map(s => E('li', {}, [ s.label, ' · ', s.reason ]))),
					heading('ESTABLISHED', report.established)
				);
			}
			catch (error) {
				output.replaceChildren(E('p', { role: 'alert' }, [ error.message ]));
			}
		}
		const clear = () => {
			output.replaceChildren();
			for (const side of [ 'src', 'dest' ])
				fields[side + '_port'].closest('.cbi-value').hidden = protocols.portless(fields.proto.value);
		};
		return E('section', { id: 'fm-simulation', input: clear, change: clear, style: 'overflow-wrap:anywhere' }, [
			E('p', {}, [ _('Simulation of the UCI session only. No packets are sent. Routing, rate limits and live nftables chains are not inspected.') ]),
			field('family', _('IP family'), [ 'ipv4', 'ipv6' ]),
			field('proto', _('Protocol'), [ 'tcp', 'udp', ...protocols.numbers ]),
			field('src', _('Source'), [ ...names, '' ]),
			field('src_ip', _('Source address')),
			field('src_port', _('Source port')),
			field('dest', _('Destination'), [ '', ...names ]),
			field('dest_ip', _('Destination address')),
			field('dest_port', _('Destination port')),
			E('p', {}, [ E('label', {}, [ external, ' ', _('Custom nftables chains may affect this packet') ]) ]),
			E('button', { type: 'button', 'class': 'btn cbi-button-action', id: 'fm-sim-run', click: show },
				[ _('Simulate packet') ]), output
		]);
	}
});
