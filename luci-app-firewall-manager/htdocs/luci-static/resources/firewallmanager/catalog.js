'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require request';
'require firewallmanager.preview as preview';

const labels = new Map([
	[ 'Remote desktop', _('Remote desktop') ],
	[ 'File sharing', _('File sharing') ],
	[ 'Printing', _('Printing') ],
	[ 'Databases', _('Databases') ],
	[ 'Encrypted DNS', _('Encrypted DNS') ],
	[ 'Service discovery', _('Service discovery') ],
	[ 'Monitoring', _('Monitoring') ],
	[ 'Messaging', _('Messaging') ],
	[ 'Mesh routing', _('Mesh routing') ],
	[ 'IP routing', _('IP routing') ],
	[ 'RADIUS Authentication', _('RADIUS Authentication') ],
	[ 'RADIUS Accounting', _('RADIUS Accounting') ],
	[ 'Webserver', _('Web server') ],
	[ 'Mailserver', _('Mail server') ],
	[ 'Uhrzeit', _('Time') ],
	[ 'Administration', _('Administration') ],
	[ 'DHCPv4 Anfrage', _('DHCPv4 request') ],
	[ 'DHCPv4 Antwort', _('DHCPv4 reply') ],
	[ 'DHCPv6 Anfrage', _('DHCPv6 request') ],
	[ 'DHCPv6 Antwort', _('DHCPv6 reply') ]
]);

function label(name) {
	return labels.get(name) || name;
}

function matches(item, query) {
	const service = item.service;
	const words = [ label(item.template.name), label(service.name), protocols.label(service.protocol), item.template.category,
		item.template.id, service.id ].join(' ').toLowerCase();
	const numbers = protocols.portless(service.protocol) ? [ Number(service.protocol) ] :
		[ service.source_port, service.destination_port ];
	return query.toLowerCase().trim().split(/\s+/).every(term =>
		/^\d+$/.test(term) ? numbers.flat().some(n => {
			const range = protocols.interval(n);
			return range && +term >= range[0] && +term <= range[1];
		}) : words.includes(term));
}

function entries(templates) {
	return templates.flatMap(template => template.services.map(service => ({
		key: template.id + '/' + service.id, template, service
	})));
}

return baseclass.extend({
	entries,
	matches,

	loadCatalog() {
		return request.get(L.resource('firewallmanager/catalog.json')).then(response => {
			if (!response.ok)
				return null;

			const data = response.json();
			return entries(data);
		}).catch(() => null);
	},

	render(items, state, register) {
		if (!items?.length)
			return E('p', { 'role': 'alert' }, [ _('The service library is unavailable.') ]);

		const input = E('input', {
			'id': 'fm-search', 'type': 'search', 'class': 'cbi-input-text',
			'placeholder': 'tcp 443', 'autocomplete': 'off'
		});
		const count = E('p', { 'role': 'status', 'aria-live': 'polite' });
		const selection = E('ul', { 'id': 'fm-selection' });
		const clear = E('button', { 'type': 'button', 'class': 'btn' }, [ _('Clear selection') ]);
		const chosen = new Map();
		const storage = 'firewall-manager.favorites.1';
		let favorites = new Set();
		try {
			const saved = JSON.parse(localStorage.getItem(storage));
			if (Array.isArray(saved))
				favorites = new Set(saved);
		}
		catch (error) { /* Browser storage is optional. */ }
		const filter = E('button', { type: 'button', 'class': 'btn', id: 'fm-favorites',
			'aria-pressed': 'false' }, [ '★ ', _('Favorites only') ]);
		let favoritesOnly = false;
		filter.addEventListener('click', () => {
			favoritesOnly = !favoritesOnly;
			filter.setAttribute('aria-pressed', String(favoritesOnly));
			filter.textContent = favoritesOnly ? _('Show all services') : '★ ' + _('Favorites only');
			update();
		});
		const notice = E('small', { role: 'status' });
		const draft = preview.render(state, chosen);
		if (state)
			register(draft);
		const headings = [ _('Service'), _('Template'), _('Protocol'), _('Source port'),
			_('Destination port'), _('IP family'), _('Direction') ];

		const rows = items.map(item => {
			const { key, template, service } = item;
			const checkbox = E('input', { 'type': 'checkbox', 'value': key, 'autocomplete': 'off' });
			checkbox.addEventListener('change', () => {
				if (checkbox.checked)
					chosen.set(key, item);
				else
					chosen.delete(key);
				update();
			});
			const star = E('button', { type: 'button', 'class': 'btn', 'data-favorite': key,
				'aria-label': _('Favorite') + ' · ' + label(service.name) });
			function paint() {
				star.textContent = favorites.has(key) ? '★' : '☆';
				star.setAttribute('aria-pressed', String(favorites.has(key)));
			}
			star.addEventListener('click', () => {
				if (favorites.has(key))
					favorites.delete(key);
				else
					favorites.add(key);
				try { localStorage.setItem(storage, JSON.stringify(Array.from(favorites))); }
				catch (error) { notice.textContent = _('Favorites are available only until reload.'); }
				paint();
				update();
			});
			paint();
			const fields = [
				E('span', {}, [ star, ' ', E('label', {}, [ checkbox, ' ', label(service.name) ]) ]),
				label(template.name), protocols.label(service.protocol),
				protocols.formatPorts(service.source_port ?? '—'), protocols.formatPorts(service.destination_port ?? '—'),
				template.family === 'any' ? 'IPv4 / IPv6' : template.family === 'ipv4' ? 'IPv4' : 'IPv6',
				template.directions.join(', ').toUpperCase()
			];
			const row = E('tr', { 'class': 'tr' }, fields.map(field => E('td', { 'class': 'td' }, [ field ])));
			return { item, checkbox, row };
		});

		function update() {
			let found = 0;
			for (const { item, row } of rows) {
				const visible = (!favoritesOnly || favorites.has(item.key)) && matches(item, input.value);
				row.style.display = visible ? '' : 'none';
				if (visible)
					found++;
			}
			count.textContent = (found ? _('Matches') + ': ' + found : _('No matching services')) +
				' · ' + _('Selected') + ': ' + chosen.size;
			clear.disabled = !chosen.size;
			draft.invalidate();
			selection.replaceChildren(...Array.from(chosen.values(), ({ template, service }) =>
				E('li', {}, [ label(template.name), ' · ', label(service.name), ' · ',
					protocols.label(service.protocol), service.destination_port ? ' ' + service.destination_port : '' ])));
		}

		input.addEventListener('input', update);
		clear.addEventListener('click', () => {
			chosen.clear();
			for (const entry of rows)
				entry.checkbox.checked = false;
			update();
		});
		update();

		return E('section', { 'id': 'fm-library' }, [
			E('p', { 'class': 'cbi-map-descr' }, [
				_('Select services, preview the rules and review changes before staging.')
			]),
			E('p', {}, [ _('Search for routing to find routing protocols. IP protocol numbers are not ports. Check peer addresses and configured ports before allowing traffic.') ]),
			E('label', { 'for': 'fm-search' }, [ _('Search by service, protocol or port') ]), ' ', input,
			count, selection, clear, ' ', filter, ' ', notice, draft.node,
			E('div', { 'style': 'overflow-x:auto', 'role': 'region', 'tabindex': '0',
				'aria-label': _('Service library') }, [
				E('table', { 'class': 'table', 'style': 'min-width:42rem' }, [
					E('thead', {}, [ E('tr', { 'class': 'tr table-titles' }, headings.map(title =>
						E('th', { 'class': 'th', 'scope': 'col' }, [ title ]))) ]),
					E('tbody', {}, rows.map(entry => entry.row))
				])
			])
		]);
	}
});
