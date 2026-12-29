'use strict';
'require baseclass';
'require firewallmanager.objects as objects';
'require firewallmanager.editor as editor';

function button(action, label, handler) {
	return E('button', { type: 'button', 'class': 'btn', 'data-object-action': action, click: handler }, [ label ]);
}

function download(obj) {
	const file = E('a', { download: 'network-object.json' });
	file.href = URL.createObjectURL(new Blob([JSON.stringify(obj.data, null, 2)], { type: 'application/json' }));
	file.click();
	setTimeout(() => URL.revokeObjectURL(file.href), 1000);
}

return baseclass.extend({
	render(state) {
		if (!state?.metadata)
			return E('p', { role: 'alert' }, [ _('Network objects unavailable.') ]);
		const { list, broken } = objects.collect(state);
		let current = null;
		const name = E('input', { id: 'fm-object-name', maxlength: 80, type: 'text' });
		const addresses = E('textarea', { id: 'fm-object-addresses', rows: 4, style: 'width:100%',
			placeholder: '192.0.2.10\n192.0.2.64/28\n192.0.2.100-192.0.2.150' });
		const message = E('p', { id: 'fm-object-message', role: 'status' });
		const title = E('h4', {}, [ _('New network object') ]);
		const file = E('input', { id: 'fm-object-file', type: 'file', accept: '.json,application/json' });
		function edit(obj) {
			current = obj?.id || null;
			title.textContent = current ? _('Edit network object') + ' · ' + obj.name : _('New network object');
			name.value = obj?.name || '';
			addresses.value = obj?.data.addresses.join('\n') || '';
			file.value = '';
			message.textContent = '';
			name.focus();
		}
		function submit(action, id, text) {
			try {
				const draft = objects.prepare(state, action, id, text);
				message.textContent = '';
				editor.review(state, draft);
			}
			catch (error) {
				message.textContent = error.message;
				message.scrollIntoView({ block: 'nearest' });
			}
		}
		file.addEventListener('change', async () => {
			const chosen = file.files[0];
			if (!chosen)
				return;
			try {
				if (chosen.size > 16384)
					throw new Error(_('The object file exceeds 16 KiB.'));
				edit(objects.parse(await chosen.text()));
				message.textContent = _('Object loaded as a new draft. Review before saving.');
			}
			catch (error) { message.textContent = error.message; }
		});
		const panels = list.map(obj => {
			const remove = button('remove', _('Delete network object'), () => submit('deleteObject', obj.id));
			remove.disabled = !!obj.refs.length;
			return E('div', { 'class': 'cbi-section', 'data-object': obj.id }, [
				E('h4', {}, [ obj.name, ' · ', obj.family === 'ipv4' ? 'IPv4' : 'IPv6' ]),
				E('p', {}, [ obj.data.addresses.join(', ') ]),
				E('details', {}, [
					E('summary', {}, [ _('Addresses in Traffic Rules'), ' · ', String(obj.values.length) ]),
					E('pre', {}, [ obj.values.join('\n') ])
				]),
				E('strong', {}, [ _('Rule references'), ' · ', String(obj.refs.length) ]),
				...obj.refs.map(ref => E('p', { 'data-link': ref.link['.name'],
					'class': ref.matches ? '' : 'alert-message warning' }, [
					ref.position ? '#' + ref.position + ' · ' : '',
					ref.rule?.name || ref.link.rule, ' · ', ref.link.side === 'src' ? _('Source') : _('Destination'),
					...(ref.matches ? [] : [ ' · ', _('Missing or changed rule. Check Traffic Rules.') ]),
					...(state.writable ? [ ' ', button('detach', _('Detach object and keep addresses'),
						() => submit('unlinkObject', ref.link['.name'])) ] : [])
				])),
				E('p', {}, [
					button('export', _('Export JSON'), () => download(obj)),
					...(state.writable ? [ ' ', button('edit', _('Edit network object'), () => edit(obj)), ' ', remove ] : [])
				])
			]);
		});
		return E('section', { id: 'fm-objects', style: 'overflow-wrap:anywhere' }, [
			E('p', {}, [ _('Use objects as source or destination in the service library. Exported files contain private network addresses.') ]),
			...broken.map(id => E('p', { role: 'alert' }, [ _('Invalid network object'), ' · ', id ])),
			...(state.writable ? [
				title, E('label', { for: name.id }, [ _('Object name') ]), ' ', name,
				E('p', {}, [ E('label', { for: addresses.id }, [
					_('One host, network or address range per line. Use a single IP family and avoid overlaps.')
				]) ]), addresses,
				button('save', _('Review changes'), () => submit('saveObject', current, JSON.stringify({
					format: objects.format, name: name.value,
					addresses: addresses.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
				}))), ' ', button('new', _('New network object'), () => edit(null)),
				E('p', {}, [ E('label', { for: file.id }, [ _('Import JSON') ]), ' ', file ]), message
			] : []),
			...panels
		]);
	}
});
