'use strict';
'require view';
'require uci';
'require ui';
'require firewallmanager.catalog as library';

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
		const inventory = uci.load('firewall').then(() => Promise.all([
			uci.sections('firewall'),
			uci.changes().then(changes => changes.firewall || []).catch(() => null)
		])).catch(() => null);
		return Promise.all([ inventory, library.loadCatalog() ]);
	},

	render([data, items]) {
		const inventory = data == null ? [ E('p', { 'role': 'alert' }, [
			_('Cannot read the firewall configuration. Check your permissions and the UCI configuration.')
		]) ] : this.inventory(data[0], data[1]);

		const panes = E('div', {}, [
			E('div', { 'data-tab': 'inventory', 'data-tab-title': _('Inventory'), 'data-tab-active': 'true' }, inventory),
			E('div', { 'data-tab': 'library', 'data-tab-title': _('Service library') }, [ library.render(items, data?.[0]) ])
		]);
		const root = E('div', {}, [
			E('h2', {}, [ _('Firewall Manager') ]),
			panes,
			E('small', {}, [ _('Version 0.3'), ' · ', _('Created with vibe coding.') ])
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
