'use strict';
'require baseclass';

const labels = {
	allow: _('Generally allowed'), limited: _('Restricted'), block: _('Blocked'), unknown: _('Unclear')
};
const colors = { allow: '#17643d', limited: '#844700', block: '#9b2534', unknown: '#465568' };
const router = _('This router');
const disabled = s => [ '0', 'false', 'off', 'no' ].includes(s.enabled);
const validFlag = s => disabled(s) || [ '1', 'true', 'on', 'yes' ].includes(s.enabled ?? '1');
const anyFamily = s => !s.family || s.family === 'any';
const matches = (ref, zone) => zone == null ? !ref : ref === '*' || ref === zone;
const name = zone => zone ?? router;

function relevant(s, src, dest) {
	switch (s['.type']) {
	case 'rule':
		// With neither endpoint set fw4 uses the global OUTPUT chain.
		return matches(s.src, src) && ((!s.src && !s.dest) || matches(s.dest, dest));
	case 'forwarding':
		return src != null && dest != null && matches(s.src, src) && matches(s.dest, dest);
	case 'redirect':
		return src != null && matches(s.src, src) && (!s.dest || matches(s.dest, dest));
	case 'include':
		return true;
	default:
		return false;
	}
}

function unconditional(s) {
	const keys = [ 'name', 'enabled', 'src', 'dest', 'target', 'proto', 'family', 'log', 'log_limit' ];
	return anyFamily(s) && ['all', 'any', '*'].includes(String(s.proto)) &&
		Object.keys(s).every(key => key.startsWith('.') || keys.includes(key));
}

function model(sections) {
	const zones = new Map();
	const invalid = new Set();
	const defaults = sections.filter(s => s['.type'] === 'defaults');
	let position = 0;
	const entries = [];
	for (const section of sections) {
		const type = section['.type'];
		if (type === 'zone') {
			const key = section.name;
			if (typeof key !== 'string' || !key) {
				invalid.add(null);
				continue;
			}
			if (zones.has(key) || !/^[a-zA-Z0-9_]+$/.test(key) || disabled(section) || !validFlag(section))
				invalid.add(key);
			zones.set(key, section);
		}
		if ([ 'rule', 'forwarding', 'redirect', 'include' ].includes(type))
			entries.push({ section, position: type === 'rule' ? ++position : null });
	}

	function cell(src, dest) {
		const direction = src == null ? 'output' : dest == null ? 'input' : 'forward';
		const diagonal = src === dest;
		const zone = direction === 'input' || diagonal ? zones.get(src) :
			direction === 'output' ? zones.get(dest) : null;
		const policy = String(zone?.[direction] || defaults[0]?.[direction] || 'DROP').toUpperCase();
		const path = { src, dest, direction, diagonal, policy, inherited: !zone?.[direction] };
		const rows = entries.filter(({ section }) => relevant(section, src, dest));
		const reasons = new Set();
		const usable = !invalid.has(null) && [src, dest].every(z => z == null || (zones.has(z) && !invalid.has(z)));
		if (!usable || defaults.length > 1 || !['ACCEPT', 'DROP', 'REJECT'].includes(policy))
			reasons.add(_('Check zone names, activation and default policies.'));
		if ([src, dest].some(key => zones.has(key) && !anyFamily(zones.get(key))))
			reasons.add(_('A zone is limited to one IP family.'));
		let permit = policy === 'ACCEPT';
		let exceptions = false;
		const rules = [];
		for (const { section: s } of rows) {
			if (disabled(s))
				continue;
			if (!validFlag(s))
				reasons.add(_('Unrecognized activation value.'));
			switch (s['.type']) {
			case 'forwarding':
				if (anyFamily(s))
					permit = true;
				else if (['ipv4', 'ipv6'].includes(s.family))
					exceptions = true;
				else
					reasons.add(_('Unknown IP family.'));
				break;
			case 'rule':
				if (!anyFamily(s) && !['ipv4', 'ipv6'].includes(s.family))
					reasons.add(_('Unknown IP family.'));
				if (!['ACCEPT', 'DROP', 'REJECT'].includes(s.target))
					reasons.add(_('Rule with an unsupported action.'));
				else
					rules.push(s);
				break;
			case 'include':
				reasons.add(_('External firewall include may change the result.'));
				break;
			case 'redirect':
				reasons.add(_('Address translation may change the packet path.'));
				break;
			}
		}

		// Global filter rules precede zone chains. A wildcard-source forwarding
		// also runs before the source-zone rules.
		const global = s => direction === 'output' ? (!s.dest || s.dest === '*') : s.src === '*';
		const early = rows.some(({ section: s }) => s['.type'] === 'forwarding' &&
			s.src === '*' && !disabled(s) && anyFamily(s));
		const decisions = new Set();
		let terminal = false;
		for (const rule of rules.filter(global).concat(early ? [] : rules.filter(r => !global(r)))) {
			decisions.add(rule.target === 'ACCEPT');
			if (unconditional(rule)) {
				terminal = true;
				break;
			}
		}
		if (!terminal) {
			decisions.add(permit);
			if (exceptions)
				decisions.add(true);
		}
		const status = reasons.size ? 'unknown' : decisions.size > 1 ? 'limited' :
			decisions.has(true) ? 'allow' : 'block';
		return { ...path, rows, status, usable, reasons: Array.from(reasons) };
	}
	return { axes: [ ...zones.keys(), null ], cell, invalid };
}

return baseclass.extend({
	model,

	render(state, choose, renderDetails) {
		if (!state)
			return E('p', { role: 'alert' }, [ _('The zone matrix requires firewall read access.') ]);
		const { axes, cell, invalid } = model(state.sections);
		if (axes.length === 1)
			return E('p', {}, [ _('No named zones available.') ]);

		const panel = E('section', { id: 'fm-path', tabindex: '-1', 'aria-live': 'polite' }, [
			E('p', {}, [ _('Select a cell to inspect the path and set the wizard direction.') ])
		]);
		let selected;
		function select(button, info) {
			if (selected) {
				selected.setAttribute('aria-pressed', 'false');
				selected.style.boxShadow = '';
			}
			button.style.boxShadow = 'inset 0 0 0 3px #fff, inset 0 0 0 5px #111';
			selected = button;
			button.setAttribute('aria-pressed', 'true');
			const { src, dest, direction, policy, inherited, diagonal, rows, reasons } = info;
			const open = info.usable && choose(info);
			const nodes = [
				E('h3', {}, [ name(src), ' → ', name(dest), ' · ', direction.toUpperCase() ]),
				E('p', {}, [ labels[info.status], ' · ', inherited ? _('Default policy') : _('Zone policy'), ' · ', policy ])
			];
			if (diagonal)
				nodes.push(E('p', {}, [ _('Only routed traffic is assessed. Local layer 2 traffic can bypass the router.') ]));
			for (const reason of reasons)
				nodes.push(E('p', {}, [ reason ]));
			if (open)
				nodes.push(E('button', { type: 'button', 'class': 'btn cbi-button-action',
					id: 'fm-open-wizard', click: open }, [ _('Open rule wizard') ]));
			nodes.push(...renderDetails(rows));
			panel.replaceChildren(...nodes);
			panel.focus();
		}
		const lines = axes.map(src => E('tr', {}, [
			E('th', { scope: 'row', style: 'padding:.5rem;text-align:left' }, [ name(src) ]),
			...axes.map(dest => {
				if (src == null && dest == null)
					return E('td', { style: 'text-align:center' }, [ _('Local only') ]);
				const info = cell(src, dest);
				const label = labels[info.status];
				const button = E('button', {
					type: 'button', 'class': 'btn', 'data-src': src ?? '', 'data-dest': dest ?? '',
					'data-status': info.status, 'aria-pressed': 'false', 'aria-controls': 'fm-path',
					'aria-label': [name(src), '→', name(dest), label].join(' '),
					style: 'width:100%;min-width:9rem;padding:.65rem;background:' + colors[info.status] +
						';color:white;text-shadow:none;white-space:normal',
					click: () => select(button, info)
				}, [ label ]);
				return E('td', { style: 'padding:.2rem' }, [ button ]);
			})
		]));
		return E('section', { id: 'fm-matrix' }, [
			E('p', {}, [ _('Rows are sources and columns are destinations. This is an estimate for new traffic from the current UCI session, not a live packet test.') ]),
			E('small', {}, [ _('Changing the path clears addresses, action and DHCP role in the draft. Selected services are kept.') ]),
			...(invalid.size ? [ E('p', { role: 'alert' }, [ _('Check zone names, activation and default policies.') ]) ] : []),
			E('div', { role: 'region', 'aria-label': _('Zone matrix'), tabindex: '0', style: 'overflow-x:auto' }, [
				E('table', { style: 'width:100%;border-collapse:separate' }, [
					E('thead', {}, [ E('tr', {}, [
						E('th', { scope: 'col' }, [ _('Source'), ' ↓ / ', _('Destination'), ' →' ]),
						...axes.map(key => E('th', { scope: 'col' }, [ name(key) ]))
					]) ]),
					E('tbody', {}, lines)
				])
			]),
			panel
		]);
	}
});
