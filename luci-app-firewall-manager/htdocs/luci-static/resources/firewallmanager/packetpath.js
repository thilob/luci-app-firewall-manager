'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';

// Only rule drafts produced by the wizard, never arbitrary existing rules.
function model(options) {
	const { src, dest, target, family, proto } = options;
	const direction = src && dest ? 'FORWARD' : src ? 'INPUT' : 'OUTPUT';
	const endpoint = side => ({
		name: options[side] || _('This router'),
		address: options[side + '_ip'] || _('All addresses'),
		port: protocols.portless(proto) ? null : options[side + '_port'] || _('Any')
	});
	const verdict = {
		ACCEPT: _('If this rule matches, it allows the packet.'),
		REJECT: _('If this rule matches, it rejects the packet with an error response.'),
		DROP: _('If this rule matches, it silently drops the packet.')
	};
	return {
		direction, target, verdict: verdict[target], allowed: target === 'ACCEPT',
		source: endpoint('src'), destination: endpoint('dest'),
		protocol: protocols.label(proto),
		family: family === 'any' ? 'IPv4 + IPv6' : family === 'ipv4' ? 'IPv4' : 'IPv6'
	};
}

function node(title, endpoint) {
	return E('div', { 'class': 'fm-endpoint' }, [
		E('small', {}, [ title ]),
		E('strong', {}, [ endpoint.name ]),
		E('span', {}, [ endpoint.address ]),
		...(endpoint.port == null ? [] : [ E('span', {}, [ _('Port'), ' ', endpoint.port ]) ])
	]);
}

return baseclass.extend({
	model,

	styles() {
		return E('style', {}, [ `
			.fm-route { margin: .6rem 0 1rem; overflow-wrap: anywhere }
			.fm-route-track { display: grid; align-items: stretch; gap: .45rem;
				grid-template-columns: 1fr auto 1fr auto 1fr; text-align: center }
			.fm-route-track > div { display: flex; flex-direction: column; justify-content: center;
				padding: .6rem; border-radius: .35rem; min-width: 0 }
			.fm-endpoint { border: 1px solid #87939e }
			.fm-route-track strong { font-size: 1.05rem }
			.fm-decision { color: #fff; background: #17643d }
			.fm-stopped .fm-decision { background: #963045 }
			.fm-link { align-self: center; font-size: 1.55rem; line-height: 1 }
			.fm-route figcaption { margin-top: .5rem }
			@media (max-width: 650px) {
				.fm-route-track { grid-template-columns: 1fr }
				.fm-link { transform: rotate(90deg); justify-self: center }
			}
		` ]);
	},

	render(options) {
		const path = model(options);
		const { source, destination, direction, protocol, family, target, allowed } = path;
		const link = symbol => E('span', { 'class': 'fm-link' }, [ symbol ]);
		const describe = ep => [ ep.name, ep.address, ...(ep.port == null ? [] : [ _('Port') + ' ' + ep.port ]) ].join(' · ');
		return E('figure', { 'class': 'fm-route' + (allowed ? '' : ' fm-stopped'),
			'data-direction': direction, 'data-target': target }, [
			E('div', { 'class': 'fm-route-track', 'aria-hidden': 'true' }, [
				node(_('Source'), source), link('→'),
				E('div', { 'class': 'fm-decision' }, [
					E('strong', {}, [ direction ]),
					E('span', {}, [ protocol, ' · ', family ]),
					E('strong', {}, [ target ])
				]),
				link(allowed ? '→' : '⊣'),
				node(allowed ? _('Destination') : _('Blocked destination'), destination)
			]),
			E('figcaption', {}, [
				_('%s via %s (%s, %s) to %s.').format(describe(source), direction, protocol, family, describe(destination)),
				' ', target, ' · ', path.verdict
			])
		]);
	}
});
