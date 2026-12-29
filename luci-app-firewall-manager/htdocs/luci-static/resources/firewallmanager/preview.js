'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require validation';
'require firewallmanager.objects as objects';
'require firewallmanager.conflicts as conflicts';
'require firewallmanager.editor as editor';
'require firewallmanager.packetpath as packetpath';

// Reuse a named expression. SDK jsmin misparses a regex directly after an arrow.
const dhcpTemplate = /^dhcp[46]-/;

function zones(sections) {
	const names = sections.filter(s => s['.type'] === 'zone').map(s => s.name);
	return names.filter(name => typeof name === 'string' && /^[a-zA-Z0-9_]+$/.test(name) &&
		names.indexOf(name) === names.lastIndexOf(name));
}

function plan(sections, items, form, availableObjects = []) {
	const bindings = {};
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
		const id = form[side + '_object'];
		if (id) {
			const object = availableObjects.find(o => o.id === id);
			if (!object || object.family !== family || ip)
				throw new Error(_('Choose the IP family of the network object and clear the manual address.'));
			common[key] = object.values;
			bindings[side] = id;
		}
		else if (ip) {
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
		if (dhcpTemplate.test(template.id)) {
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
		if (!protocols.validService(service))
			throw new Error(_('Invalid service protocol or port combination.'));
		const options = { name, ...common, proto: service.protocol };
		if (service.destination_port != null)
			options.dest_port = protocols.formatPorts(service.destination_port);
		if (service.source_port != null)
			options.src_port = protocols.formatPorts(service.source_port);

		result.push({ options, position: rules.length + result.length + 1 });
	}
	const reports = conflicts.analyze(rules.concat(result.map(r => r.options)), rules.length);
	for (const r of result)
		r.findings = reports[r.position - 1];
	return { rules: result, bindings, warnings: Array.from(warnings) };
}

function describe(rule) {
	const o = rule.options;
	const diff = [ '+ config rule', ...Object.entries(o).flatMap(([key, val]) =>
		[val].flat().map(v => "+     " + (Array.isArray(val) ? 'list ' : 'option ') + key + " '" + v + "'")) ].join('\n');
	return E('div', {}, [
		E('strong', {}, [ '#' + rule.position + ' · ' + o.name + ' · ' + o.target + ' · ' + protocols.label(o.proto) ]),
		packetpath.render(o),
		...(rule.findings.length ? [ conflicts.findings(rule.findings) ] : []),
		E('pre', {}, [ diff ])
	]);
}

return baseclass.extend({
	plan,

	render(state, chosen) {
		const sections = state?.sections;
		if (!sections)
			return { node: E('p', {}, [ _('Preview requires firewall read access.') ]), invalidate() {} };

		const availableObjects = objects.collect(state).list;
		const choices = availableObjects.map(o => [o.id, o.name + ' · ' + o.family]);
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
			for (const side of ['src', 'dest']) {
				const input = fields[side + '_ip'];
				input.disabled = !!fields[side + '_object'].value;
				if (input.disabled)
					input.value = '';
			}
			button.disabled = !chosen.size;
			rows.group.hidden = chosen.size < 2;
			rows.src.hidden = fields.direction.value === 'output';
			rows.dest.hidden = fields.direction.value === 'input';
			rows.role.hidden = !Array.from(chosen.values()).some(i => dhcpTemplate.test(i.template.id));
		}

		button.addEventListener('click', () => {
			const form = Object.fromEntries(Object.entries(fields).map(([k, element]) => [ k, element.value ]));
			try {
				const draft = plan(sections, Array.from(chosen.values()), form, availableObjects);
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
			packetpath.styles(),
			field('group', _('Group name')),
			field('prefix', _('Rule name or prefix')),
			field('direction', _('Direction'), [
				[ 'input', _('Zone to router (INPUT)') ], [ 'output', _('Router to zone (OUTPUT)') ],
				[ 'forward', _('Zone to zone (FORWARD)') ], [ 'dnat', _('Public router address to internal server') ]
			]),
			field('src', _('Source zone'), options), field('dest', _('Destination zone'), options),
			field('role', _('DHCP role of the router'), [ [ 'server', _('Server') ], [ 'client', _('Client') ] ]),
			field('family', _('IP family'), [ [ 'ipv4', 'IPv4' ], [ 'ipv6', 'IPv6' ], [ 'any', 'IPv4 + IPv6' ] ]),
			field('src_object', _('Source object'), choices), field('src_ip', _('Source address')),
			field('dest_object', _('Destination object'), choices), field('dest_ip', _('Destination address')),
			field('target', _('Action'), [ 'ACCEPT', 'REJECT', 'DROP' ].map(t => [ t, t ])),
			button, output
		]);
		return {
			node, invalidate,
			select({ direction, src, dest }) {
				if (fields.direction.value !== direction || fields.src.value !== (src ?? '') ||
				    fields.dest.value !== (dest ?? '')) {
					for (const key of [ 'src_ip', 'dest_ip', 'src_object', 'dest_object', 'target', 'role' ])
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
