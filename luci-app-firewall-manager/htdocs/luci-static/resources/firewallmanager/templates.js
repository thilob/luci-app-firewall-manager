'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require firewallmanager.groups as groups';
'require firewallmanager.editor as editor';

const maxBytes = 65536;
const directions = [ 'input', 'forward', 'output' ];
const families = [ 'ipv4', 'ipv6', 'any' ];
const idOK = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id);
const textOK = value => typeof value === 'string' && value.trim().length > 0 &&
	Array.from(value).length <= 100 && !/[\x00-\x1f\x7f]/.test(value);
const portOK = value => Number.isInteger(value) && value >= 1 && value <= 65535;
const fields = (obj, allowed) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
	Object.keys(obj).every(key => allowed.includes(key));
const sid = id => 'fm_t_' + id.replace(/-/g, '_');

function parse(text) {
	if (typeof text !== 'string' || text.length > maxBytes || new Blob([text]).size > maxBytes)
		throw new Error(_('Choose a JSON template of at most 64 KiB.'));
	let data;
	try {
		data = JSON.parse(text);
	}
	catch (error) {
		throw new Error(_('Invalid JSON.'));
	}
	if (!fields(data, [ 'id', 'version', 'name', 'category', 'family', 'directions', 'services' ]) ||
	    !idOK(data.id) || /^dhcp[46]-/.test(data.id) || !textOK(data.name) || !textOK(data.category) ||
	    !Number.isSafeInteger(data.version) || data.version < 1 || !families.includes(data.family))
		throw new Error(_('Check the template ID, version, name, category, family and allowed fields.'));
	if (!Array.isArray(data.directions) || !data.directions.length ||
	    data.directions.some(d => !directions.includes(d)) ||
	    new Set(data.directions).size !== data.directions.length)
		throw new Error(_('Choose distinct directions from input, output and forward.'));
	if (!Array.isArray(data.services) || !data.services.length || data.services.length > 64)
		throw new Error(_('A template must contain 1 to 64 services.'));
	const ids = new Set();
	for (const item of data.services) {
		if (!fields(item, [ 'id', 'name', 'protocol', 'source_port', 'destination_port' ]) ||
		    !idOK(item.id) || ids.has(item.id) || !textOK(item.name) ||
		    !protocols.validService(item))
			throw new Error(_('Check service IDs, names, protocol and ports. Use unique IDs and ports from 1 to 65535.'));
		ids.add(item.id);
	}
	return data;
}

// Never copy rule names, addresses, actions, comments or zone identifiers.
function derive(rule) {
	const proto = protocols.canonical(rule.proto);
	const family = rule.family || 'any';
	const singlePort = value => /^[1-9][0-9]{0,4}$/.test(String(value)) && portOK(Number(value));
	const direct = protocols.portless(proto);
	if (rule['.type'] !== 'rule' || !protocols.supported(proto) || !families.includes(family))
		return null;
	if (direct ? (rule.src_port != null || rule.dest_port != null) :
	    (!singlePort(rule.dest_port) || (rule.src_port != null && !singlePort(rule.src_port))))
		return null;
	const id = direct ? 'ip-' + proto : proto + '-' + rule.dest_port;
	const name = direct ? protocols.label(proto) : proto.toUpperCase() + ' ' + rule.dest_port;
	const service = { id, name, protocol: proto };
	if (!direct)
		service.destination_port = Number(rule.dest_port);
	if (rule.src_port != null)
		service.source_port = Number(rule.src_port);
	return { id, name, version: 1, category: _('Custom'), family,
		directions: [ rule.src ? (rule.dest ? 'forward' : 'input') : 'output' ], services: [ service ] };
}

function collect(state, items) {
	const reserved = new Set((items || []).map(item => item.template.id));
	const list = [];
	const broken = [];
	for (const section of state?.metadata || []) {
		if (section['.type'] !== 'template')
			continue;
		try {
			const data = parse(section.data);
			if (section['.anonymous'] !== false || section['.name'] !== sid(data.id) || reserved.has(data.id))
				throw new Error('conflict');
			reserved.add(data.id);
			list.push({ data, section });
		}
		catch (error) {
			broken.push(section['.name']);
		}
	}
	return { list, broken, reserved };
}

function prepare(state, catalog, text, original, remove = false) {
	const baseline = groups.fingerprint(state);
	const data = remove ? original.data : parse(text);
	const id = sid(data.id);
	const before = state.metadata.find(row => row['.name'] === id);
	const op = { config: 'firewall_manager', id };
	if (original) {
		if (original.section !== before || data.id !== original.data.id || !catalog.list.includes(original))
			throw new Error(_('Keep the original ID when editing a template.'));
		if (!remove && data.version <= original.data.version)
			throw new Error(_('Increase the version before saving an update.'));
		Object.assign(op, { kind: remove ? 'remove' : 'set', before });
	}
	else {
		if (before || catalog.reserved.has(data.id) ||
		    (state.changes.firewall_manager || []).some(change => change[1] === id || change[2] === id))
			throw new Error(_('This ID is already in use. Choose another ID.'));
		Object.assign(op, { kind: 'add', type: 'template' });
	}
	if (!remove)
		op.values = { data: JSON.stringify(data) };
	return groups.freezeCopy({ baseline, action: remove ? 'removeTemplate' : 'saveTemplate', operations: [ op ] });
}

function download(data) {
	const file = new Blob([ JSON.stringify(data, null, 2) + '\n' ], { type: 'application/json' });
	const url = URL.createObjectURL(file);
	const link = E('a', { href: url, download: data.id + '.json' });
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

return baseclass.extend({
	parse, derive, collect, prepare,

	render(state, catalog, available) {
		if (!state?.metadata || !available)
			return E('p', { role: 'alert' }, [ _('Template storage or the public library is unavailable.') ]);

		const input = E('textarea', { id: 'fm-json', rows: 16, spellcheck: 'false',
			style: 'width:100%;font-family:monospace;box-sizing:border-box' });
		const message = E('p', { role: 'status', id: 'fm-template-message' });
		const heading = E('h4');
		let original = null;

		function edit(data, existing = null) {
			original = existing;
			heading.textContent = existing ? _('Edit template') + ' · ' + data.id : _('New template');
			input.value = JSON.stringify(data, null, 2);
			message.textContent = '';
		}

		function button(title, action, fn) {
			return E('button', { type: 'button', 'class': 'btn', 'data-template-action': action, click: () => {
				try {
					fn();
				}
				catch (error) {
					message.textContent = error.message;
					message.scrollIntoView({ block: 'nearest' });
				}
			} }, [ title ]);
		}

		const rows = catalog.list.map(entry => E('li', { 'data-template': entry.data.id }, [
			E('strong', {}, [ entry.data.name ]), ' · ', entry.data.id, ' · v' + entry.data.version, ' ',
			button(_('Edit template'), 'edit', () => {
				edit(entry.data, entry);
				input.focus();
			}), ' ',
			button(_('Export JSON'), 'export', () => download(entry.data)), ' ',
			...(state.writable ? [ button(_('Delete template'), 'remove', () =>
				editor.review(state, prepare(state, catalog, null, entry, true))) ] : [])
		]));
		const rules = state.sections.filter(s => s['.type'] === 'rule');
		const options = rules.map((rule, index) => {
			const draft = derive(rule);
			return draft && E('option', { value: String(index) },
				[ '#' + (index + 1) + ' · ' + (rule.name || rule['.name']) + ' · ' + draft.name ]);
		}).filter(Boolean);
		const select = E('select', { id: 'fm-template-rule', style: 'max-width:100%' }, [
			E('option', { value: '' }, [ _('Choose a rule') ]), ...options
		]);
		const file = E('input', { type: 'file', accept: '.json,application/json', id: 'fm-template-file' });
		file.addEventListener('change', async () => {
			const chosen = file.files[0];
			if (!chosen)
				return;
			try {
				if (chosen.size > maxBytes)
					throw new Error(_('Choose a JSON template of at most 64 KiB.'));
				const data = parse(await chosen.text());
				edit(data);
				message.textContent = _('File loaded for review. Nothing has been saved.');
			}
			catch (error) {
				message.textContent = error.message;
			}
			file.value = '';
		});

		const fresh = () => edit(derive({ '.type': 'rule', src: '*', dest: '*', proto: 'tcp', dest_port: '443' }));
		fresh();
		input.addEventListener('input', () => { message.textContent = ''; });
		return E('section', { id: 'fm-templates' }, [
			E('p', {}, [ _('Templates store services only. Editing or deleting a template leaves existing rules unchanged.') ]),
			...(catalog.broken.length ? [ E('p', { role: 'alert' }, [
				_('Skipped invalid or conflicting templates'), ' · ', catalog.broken.join(', ')
			]) ] : []),
			rows.length ? E('ul', {}, rows) : E('p', {}, [ _('No custom templates yet.') ]),
			E('p', {}, [ button(_('New template'), 'new', fresh), ' ',
				E('label', { for: 'fm-template-file' }, [ _('Import JSON') ]), ' ', file ]),
			E('p', {}, [ select, ' ', button(_('Derive from rule'), 'derive', () => {
				if (select.value !== '')
					edit(derive(rules[Number(select.value)]));
			}) ]),
			E('small', {}, [ _('Use individual TCP or UDP ports, or IP protocols 88, 89, 103 and 112 without ports. Addresses, zones, rule names and actions are omitted. Check free text before export.') ]),
			heading, E('label', { for: 'fm-json' }, [ _('Template JSON') ]), input, message,
			button(_('Check template'), 'check', () => {
				const data = parse(input.value);
				message.textContent = _('Valid service definition') + ' · ' + data.id + ' · ' + data.services.length;
			}), ' ',
			button(_('Export JSON'), 'download', () => download(parse(input.value))), ' ',
			...(state.writable ? [ button(_('Review changes'), 'review', () =>
				editor.review(state, prepare(state, catalog, input.value, original))) ] : [])
		]);
	}
});
