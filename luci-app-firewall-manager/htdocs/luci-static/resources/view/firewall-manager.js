'use strict';
'require view';
'require firewallmanager.session as session';
'require firewallmanager.editor as editor';
'require ui';
'require firewallmanager.catalog as library';
'require firewallmanager.matrix as matrix';
'require firewallmanager.templates as templates';
'require firewallmanager.conflicts as conflicts';
'require firewallmanager.simulation as simulation';
'require firewallmanager.objectview as objectview';

function value(v) {
	return (Array.isArray(v) ? v.join(', ') : v) || '—';
}

function status(section, pending) {
	const enabled = section.enabled ?? '1';
	let label = _('Unknown');

	if ([ '1', 'true', 'yes', 'on' ].includes(enabled))
		label = _('Enabled');
	else if ([ '0', 'false', 'no', 'off' ].includes(enabled))
		label = _('Disabled');

	return pending.has(section['.name']) ? label + ' · ' + _('Pending') : label;
}

function details(section) {
	const options = Object.keys(section).filter(key => !key.startsWith('.'));
	return E('details', {}, [
		E('summary', {}, [ _('UCI options') ]),
		E('code', {}, [ section['.name'] ]),
		E('dl', {}, options.flatMap(key => [
			E('dt', {}, [ key ]),
			E('dd', {}, [ value(section[key]) ])
		]))
	]);
}

function table(kind, title, headers, sections, cells, pending) {
	const columns = headers.concat([ _('Status'), _('Details') ]);
	const rows = sections.map((s, i) => {
		const fields = cells(s, i).concat([ status(s, pending), details(s) ]);
		// LuCI treats a bare string as HTML. Arrays append strings as text nodes.
		return E('tr', { 'class': 'tr', 'data-sid': s['.name'] },
			fields.map(field => E('td', { 'class': 'td' }, [ field ])));
	});

	return E('section', { 'id': 'fm-' + kind }, [
		E('h3', {}, [ title + ' (' + rows.length + ')' ]),
		rows.length ? E('div', {
			'role': 'region', 'aria-label': title, 'tabindex': '0',
			'style': 'overflow-x:auto; overflow-wrap:anywhere'
		}, [
			E('table', { 'class': 'table', 'style': 'min-width:42rem' }, [
				E('thead', {}, [ E('tr', { 'class': 'tr table-titles' },
					columns.map(c => E('th', { 'class': 'th', 'scope': 'col' }, [ c ]))) ]),
				E('tbody', {}, rows)
			])
		]) : E('p', {}, [ _('No entries') ])
	]);
}

function endpoint(zone, ip, port) {
	return E('div', {}, [
		E('strong', {}, [ value(zone) ]),
		E('div', {}, [ value(ip) ]),
		E('small', {}, [ _('Port') + ' ' + value(port) ])
	]);
}

return view.extend({
	load() {
		return Promise.all([ session.read().catch(() => null), library.loadCatalog() ]);
	},

	render([state, items]) {
		const data = state && [ state.sections, state.changes ? state.changes.firewall || [] : null ];
		const inventory = data == null ? [ E('p', { 'role': 'alert' }, [
			_('Cannot read the firewall configuration. Check your permissions and the UCI configuration.')
		]) ] : this.inventory(data[0], data[1]);

		let wizard;
		const local = templates.collect(state, items);
		const merged = items?.length ? items.concat(library.entries(local.list.map(entry => entry.data))) : items;
		const catalog = library.render(merged, state, api => { wizard = api; });
		const choose = info => {
			if (!wizard)
				return null;
			wizard.select(info);
			return () => {
				root.querySelector('li[data-tab="library"] a').click();
				wizard.open();
			};
		};
		const matrixDetails = rows => {
			const pending = new Set((data[1] || []).map(change => change[1]));
			const sections = rows.map(r => r.section);
			const positions = new Map(rows.map(r => [ r.section, r.position ]));
			return [ table('path-items', _('Matching sections'),
				[ '#', _('Type'), _('Name'), _('Protocol'), _('Source port'), _('Destination port'), _('Action') ],
				sections, s => [
					String(positions.get(s) || '—'), s['.type'], s.name || s['.name'], value(s.proto),
					value(s.src_port), value(s.dest_port), s['.type'] === 'forwarding' ? 'ACCEPT' : value(s.target)
				], pending) ];
		};
		const panes = E('div', {}, [
			E('div', { 'data-tab': 'inventory', 'data-tab-title': _('Inventory'), 'data-tab-active': 'true' }, inventory),
			...(state ? [ E('div', { 'data-tab': 'conflicts', 'data-tab-title': _('Rule analysis') },
				[ conflicts.render(state.sections) ]) ] : []),
			...(state ? [ E('div', { 'data-tab': 'simulation', 'data-tab-title': _('Packet simulation') },
				[ simulation.render(state.sections) ]) ] : []),
			E('div', { 'data-tab': 'matrix', 'data-tab-title': _('Zone matrix') }, [ matrix.render(state, choose, matrixDetails) ]),
			E('div', { 'data-tab': 'library', 'data-tab-title': _('Service library') }, [ catalog ]),
			E('div', { 'data-tab': 'templates', 'data-tab-title': _('Custom templates') }, [
				templates.render(state, local, items?.length)
			]),
			E('div', { 'data-tab': 'objects', 'data-tab-title': _('Network objects') }, [ objectview.render(state) ]),
			E('div', { 'data-tab': 'groups', 'data-tab-title': _('Rule groups') }, [ editor.render(state) ])
		]);
		const root = E('div', {}, [
			E('h2', {}, [ _('Firewall Manager') ]),
			panes,
			...(state?.writable ? [] : [ E('p', {}, [ _('Read only. Check permissions and group data.') ]) ]),
			E('small', {}, [ _('Version 1.2'), ' · ', _('Created with vibe coding.') ])
		]);
		ui.tabs.initTabGroup(panes.childNodes);
		return root;
	},

	inventory(sections, changes) {
		const byType = type => sections.filter(s => s['.type'] === type);
		const defaults = byType('defaults')[0] || {};
		const policy = (s, key) => s[key] || ((defaults[key] || 'DROP') + ' (' + _('Default') + ')');
		const pending = new Set();
		for (const change of changes || []) {
			pending.add(change[1]);
			if (change[0] === 'rename' && change.length === 3)
				pending.add(change[2]);
		}

		const nodes = [
			E('p', { 'class': 'cbi-map-descr' }, [
				_('Read-only UCI configuration for this session. The running firewall may differ. A dash means no value was set.')
			]),
			E('p', {}, [ changes == null ? _('Pending changes could not be read.') :
				_('Pending firewall changes') + ': ' + changes.length ])
		];

		if (changes && changes.length)
			nodes.push(E('details', {}, [
				E('summary', {}, [ _('Pending UCI operations') ]),
				E('ol', {}, changes.map(change => E('li', {}, [ change.join(' · ') ])))
			]));

		nodes.push(
			table('zone', _('Zones'),
				[ _('Zone'), _('Networks'), _('Input'), _('Output'), _('Forward') ],
				byType('zone'), s => [
					value(s.name), value(s.network), policy(s, 'input'), policy(s, 'output'), policy(s, 'forward')
				], pending),
			table('forwarding', _('Zone forwarding'),
				[ _('Source'), _('Destination'), _('IP family') ],
				byType('forwarding'), s => [ value(s.src), value(s.dest), value(s.family) ], pending),
			table('rule', _('Traffic Rules'),
				[ '#', _('Name'), _('Source'), _('Destination'), _('Protocol'), _('IP family'), _('Action') ],
				byType('rule'), (s, i) => [
					String(i + 1), s.name || _('Unnamed rule'),
					endpoint(s.src || _('This router'), s.src_ip, s.src_port),
					endpoint(s.src && !s.dest ? _('This router') : s.dest, s.dest_ip, s.dest_port),
					value(s.proto), value(s.family), value(s.target)
				], pending)
		);
		return nodes;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
