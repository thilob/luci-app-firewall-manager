'use strict';
'require baseclass';
'require validation';
'require firewallmanager.editor as editor';

function zones(sections) {
	const names = sections.filter(s => s['.type'] === 'zone').map(s => s.name);
	return names.filter(name => typeof name === 'string' && /^[a-zA-Z0-9_]+$/.test(name) &&
		names.indexOf(name) === names.lastIndexOf(name));
}

function plan(sections, items, form) {
	const { direction, family, target, role } = form;
	const available = zones(sections);
	const rules = sections.filter(s => s['.type'] === 'rule');
	const names = new Set(rules.map(s => s.name));
	const result = [];
	const prefix = (form.prefix || '').trim();
	if (prefix.length > 48 || /['"\\\x00-\x1f\x7f]/.test(prefix))
		throw new Error(_('Use a name of up to 48 characters without quotes or backslashes.'));
	const warnings = new Set();

	if (!items.length)
		throw new Error(_('Select at least one service.'));
	if (direction === 'dnat')
		throw new Error(_('For a server behind this router use Port Forwards. No INPUT rule is proposed.'));
	if (![ 'input', 'output', 'forward' ].includes(direction) ||
	    ![ 'ipv4', 'ipv6', 'any' ].includes(family) || ![ 'ACCEPT', 'REJECT', 'DROP' ].includes(target))
		throw new Error(_('Choose a direction, an IP family and an action.'));

	const common = { family, target };
	for (const side of [ 'src', 'dest' ]) {
		if (direction !== (side === 'src' ? 'output' : 'input')) {
			if (!available.includes(form[side]))
				throw new Error(_('Select a valid zone for each network endpoint.'));
			common[side] = form[side];
		}
		const key = side + '_ip';
		const ip = form[key].trim();
		if (ip) {
			if (!(family === 'ipv4' && validation.parseIPv4(ip)?.join('.') === ip) &&
			    !(family === 'ipv6' && validation.parseIPv6(ip)))
				throw new Error(_('Use a single host address matching the selected IP family.'));
			common[key] = ip;
		}
	}
	if (direction === 'input' && target === 'ACCEPT')
		warnings.add(_('This permits access to the router itself. Check exposure from WAN.'));

	for (const { template, service } of items) {
		if (!template.directions.includes(direction) || (template.family !== 'any' && family !== template.family))
			throw new Error(_('The selection is incompatible with this direction or IP family.'));
		if (/^dhcp[46]-/.test(template.id)) {
			const request = template.id.endsWith('-request');
			const server = request === (direction === 'input');
			if (role !== (server ? 'server' : 'client'))
				throw new Error(_('Check the DHCP role, message type and direction. Relay is unsupported.'));
		}

		const stem = prefix ? (items.length === 1 ? prefix : prefix + '-' + service.id) : [ 'FM', common.src || 'router', common.dest || 'router', service.id ].join('-');
		let name = stem;
		for (let n = 2; names.has(name); n++)
			name = stem + '-' + n;
		names.add(name);
		const options = { name, ...common, proto: service.protocol, dest_port: String(service.destination_port) };
		if (service.source_port != null)
			options.src_port = String(service.source_port);

		// Only flag candidates. Other matches and chain order affect actual coverage.
		const candidates = rules.filter(rule =>
			![ '0', 'false', 'off', 'no' ].includes(rule.enabled) &&
			(!rule.family || rule.family === 'any' || family === 'any' || rule.family === family) &&
			[ 'src', 'dest' ].every(key => rule[key] === options[key] || (rule[key] === '*' && options[key])) &&
			(!rule.proto || L.toArray(rule.proto).some(p => [ 'all', 'any', options.proto ].includes(p))) &&
			(!rule.dest_port || L.toArray(rule.dest_port).includes(options.dest_port))
		);
		result.push({ options, position: rules.length + result.length + 1,
			matches: candidates.map(rule => rule.name || rule['.name']) });
	}
	return { rules: result, warnings: Array.from(warnings) };
}

function describe(rule) {
	const o = rule.options;
	const endpoint = side => [ o[side] || _('This router'), o[side + '_ip'] || _('All addresses'),
		_('Port') + ' ' + (o[side + '_port'] || _('Any')) ].join(' · ');
	const diff = [ '+ config rule', ...Object.entries(o).map(([key, val]) =>
		"+     option " + key + " '" + val + "'") ].join('\n');
	return E('div', {}, [
		E('strong', {}, [ '#' + rule.position + ' · ' + o.name + ' · ' + o.target + ' · ' + o.proto.toUpperCase() ]),
		E('p', {}, [ endpoint('src'), ' → ', endpoint('dest') ]),
		...(rule.matches.length ? [ E('p', {}, [
			_('Check possible overlaps with these rules'), ' · ', rule.matches.join(', ')
		]) ] : []),
		E('pre', {}, [ diff ])
	]);
}

return baseclass.extend({
	plan,

	render(state, chosen) {
		const sections = state?.sections;
		if (!sections)
			return { node: E('p', {}, [ _('Preview requires firewall read access.') ]), invalidate() {} };

		const fields = {};
		const rows = {};
		const output = E('div', { 'id': 'fm-result', 'aria-live': 'polite' });
		const button = E('button', { 'type': 'button', 'class': 'btn cbi-button-action', 'id': 'fm-preview' },
			[ _('Preview rules') ]);

		function field(key, label, options) {
			const attrs = { id: 'fm-' + key, autocomplete: 'off' };
			fields[key] = options ? E('select', attrs, [
				E('option', { value: '' }, [ '—' ]),
				...options.map(([value, name]) => E('option', { value }, [ name ]))
			]) : E('input', { ...attrs, type: 'text', maxlength: key === 'group' ? '80' : key === 'prefix' ? '48' : '45',
				placeholder: key === 'group' ? _('Required for multiple services') :
					key === 'prefix' ? _('Automatic') : _('All addresses') });
			fields[key].addEventListener(options ? 'change' : 'input', invalidate);
			rows[key] = E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title', 'for': attrs.id }, [ label ]),
				E('div', { 'class': 'cbi-value-field' }, [ fields[key] ])
			]);
			return rows[key];
		}

		function invalidate() {
			output.replaceChildren();
			button.disabled = !chosen.size;
			rows.group.hidden = chosen.size < 2;
			rows.src.hidden = fields.direction.value === 'output';
			rows.dest.hidden = fields.direction.value === 'input';
			rows.role.hidden = !Array.from(chosen.values()).some(i => /^dhcp[46]-/.test(i.template.id));
		}

		button.addEventListener('click', () => {
			const form = Object.fromEntries(Object.entries(fields).map(([k, element]) => [ k, element.value ]));
			try {
				const draft = plan(sections, Array.from(chosen.values()), form);
				output.replaceChildren(
					E('h4', {}, [ form.direction.toUpperCase(), ' · ', _('Draft only. Reload to refresh the inventory.') ]),
					...draft.warnings.map(text => E('p', { 'class': 'alert-message warning' }, [ text ])),
					...draft.rules.map(describe),
					...(state.writable ? [ editor.create(state, draft, form.group) ] : [])
				);
			}
			catch (error) {
				output.replaceChildren(E('p', { 'role': 'alert' }, [ error.message ]));
			}
		});

		const options = zones(sections).map(name => [ name, name ]);
		const node = E('details', { 'id': 'fm-draft' }, [
			E('summary', {}, [ _('Rule preview') ]),
			field('group', _('Group name')),
			field('prefix', _('Rule name or prefix')),
			field('direction', _('Direction'), [
				[ 'input', _('Zone to router (INPUT)') ], [ 'output', _('Router to zone (OUTPUT)') ],
				[ 'forward', _('Zone to zone (FORWARD)') ], [ 'dnat', _('Public router address to internal server') ]
			]),
			field('src', _('Source zone'), options), field('dest', _('Destination zone'), options),
			field('role', _('DHCP role of the router'), [ [ 'server', _('Server') ], [ 'client', _('Client') ] ]),
			field('family', _('IP family'), [ [ 'ipv4', 'IPv4' ], [ 'ipv6', 'IPv6' ], [ 'any', 'IPv4 + IPv6' ] ]),
			field('src_ip', _('Source address')), field('dest_ip', _('Destination address')),
			field('target', _('Action'), [ 'ACCEPT', 'REJECT', 'DROP' ].map(t => [ t, t ])),
			button, output
		]);
		return {
			node, invalidate,
			select({ direction, src, dest }) {
				if (fields.direction.value !== direction || fields.src.value !== (src ?? '') ||
				    fields.dest.value !== (dest ?? '')) {
					for (const key of [ 'src_ip', 'dest_ip', 'target', 'role' ])
						fields[key].value = '';
				}
				fields.direction.value = direction;
				fields.src.value = src ?? '';
				fields.dest.value = dest ?? '';
				node.open = true;
				invalidate();
			},
			open() {
				node.open = true;
				fields.direction.focus();
			}
		};
	}
});
