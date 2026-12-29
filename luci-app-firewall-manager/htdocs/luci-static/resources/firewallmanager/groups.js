'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';

function enabled(rule) {
	if ([ '1', 'true', 'yes', 'on' ].includes(rule.enabled ?? '1'))
		return true;
	if ([ '0', 'false', 'no', 'off' ].includes(rule.enabled))
		return false;
	return null;
}

function supported(rule) {
	const proto = [rule.proto ?? 'tcpudp'].flat().flatMap(v => String(v).split(/\s+/));
	return rule['.anonymous'] === false && enabled(rule) !== null &&
		[ 'ACCEPT', 'DROP', 'REJECT' ].includes(rule.target) &&
		proto.length && proto.every(p => /^[a-zA-Z0-9_-]+$/.test(p)) &&
		(!proto.some(protocols.portless) || (rule.src_port == null && rule.dest_port == null)) &&
		!!(rule.src || rule.dest);
}

function resolve(sections, metadata) {
	const rules = sections.filter(s => s['.type'] === 'rule')
		.map((rule, i) => ({ rule, position: i + 1, active: enabled(rule) }));
	if (!Array.isArray(metadata))
		return { available: false, groups: [], individual: rules };

	const index = new Map(rules.map(item => [ item.rule['.name'], item ]));
	const sectionIds = new Set();
	const seen = new Set();
	const conflicts = new Set();
	const assigned = new Set();
	for (const section of sections) {
		const id = section['.name'];
		if (sectionIds.has(id))
			conflicts.add(id);
		sectionIds.add(id);
	}
	const groups = metadata.filter(s => s['.type'] === 'group');

	for (const group of groups) {
		const members = Array.isArray(group.member) ? group.member : [ group.member ];
		for (const id of [ group['.name'], ...members ]) {
			if (seen.has(id))
				conflicts.add(id);
			seen.add(id);
		}
	}

	const summaries = groups.map(group => {
		const id = group['.name'];
		const refs = Array.isArray(group.member) ? group.member : [];
		const issues = [];
		const members = [];
		if (!/^fm_g_[0-9a-f]{32}$/.test(id) || group['.anonymous'] !== false || conflicts.has(id))
			issues.push({ id, reason: 'identity' });
		if (!refs.length)
			issues.push({ id, reason: 'empty' });

		for (const ref of new Set(refs)) {
			const item = index.get(ref);
			if (typeof ref !== 'string' || !/^[a-zA-Z0-9_]+$/.test(ref) || conflicts.has(ref))
				issues.push({ id: ref, reason: 'ambiguous' });
			else if (!item)
				issues.push({ id: ref, reason: 'missing' });
			else if (!supported(item.rule))
				issues.push({ id: ref, reason: 'unsupported' });
			else
				members.push(item);
		}
		members.sort((a, b) => a.position - b.position);
		if (!issues.length)
			for (const item of members)
				assigned.add(item.rule['.name']);

		const mixed = [ 'src', 'dest', 'src_ip', 'dest_ip', 'family', 'target' ].filter(key =>
			new Set(members.map(item => JSON.stringify(item.rule[key]))).size > 1);
		return { id, name: group.name, members, issues, mixed, total: refs.length,
			active: members.filter(item => item.active).length };
	});

	return { available: true, groups: summaries,
		individual: rules.filter(item => !assigned.has(item.rule['.name'])) };
}

// Preserve section and list order. Object key order has no UCI meaning.
function snapshot(sections, metadata, changes) {
	return JSON.stringify({ sections, metadata, changes }, (key, value) => {
		if (!value || typeof value !== 'object' || Array.isArray(value))
			return value;
		return Object.fromEntries(Object.keys(value).sort().map(k => [ k, value[k] ]));
	});
}


function fingerprint(state) {
	if (!Array.isArray(state.sections) || !Array.isArray(state.metadata) ||
	    !state.changes || typeof state.changes !== 'object' || Array.isArray(state.changes))
		throw new Error('incomplete-state');
	return snapshot(state.sections, state.metadata, state.changes);
}

// Keep the reviewed values independent of mutable form fields and LuCI caches.
function freezeCopy(value) {
	const copy = JSON.parse(JSON.stringify(value));
	function freeze(obj) {
		if (obj && typeof obj === 'object') {
			Object.values(obj).forEach(freeze);
			Object.freeze(obj);
		}
	}
	freeze(copy);
	return copy;
}

function prepare(state, id, action, selected, target) {
	const baseline = fingerprint(state);
	const summary = resolve(state.sections, state.metadata).groups.find(group => group.id === id);
	if (!summary || summary.issues.some(issue => issue.reason === 'identity'))
		throw new Error('invalid-group');
	const group = state.metadata.find(section => section['.name'] === id);
	const ids = new Set(selected);
	if (!Array.isArray(selected) || ids.size !== selected.length)
		throw new Error('invalid-selection');
	const operations = [];
	const removeGroup = () => operations.push({ config: 'firewall_manager', kind: 'remove', id, before: group });

	if (action === 'dissolve') {
		if (ids.size)
			throw new Error('unexpected-selection');
		removeGroup();
	}
	else {
		if (!ids.size || !Array.isArray(group.member) || selected.some(sid => !group.member.includes(sid)))
			throw new Error('invalid-selection');
		if (summary.issues.length && action !== 'detach')
			throw new Error('unresolved-group');
		if (action === 'target' && ![ 'ACCEPT', 'REJECT', 'DROP' ].includes(target))
			throw new Error('invalid-target');
		if (![ 'enable', 'disable', 'detach', 'delete', 'target' ].includes(action))
			throw new Error('invalid-action');
		for (const { rule, active, position } of summary.members) {
			const sid = rule['.name'];
			if (!ids.has(sid))
				continue;
			const step = { config: 'firewall', id: sid, before: rule, position };
			if (action === 'target' && rule.target !== target)
				operations.push({ ...step, kind: 'set', values: { target } });
			if (action === 'delete')
				operations.push({ ...step, kind: 'remove' });
			if ((action === 'enable' || action === 'disable') && active !== (action === 'enable'))
				operations.push({ ...step, kind: 'set', values: { enabled: active ? '0' : '1' } });
		}
		if (action === 'delete') {
			for (const link of state.metadata.filter(s => s['.type'] === 'address_link' && ids.has(s.rule)))
				operations.push({ config: 'firewall_manager', kind: 'remove', id: link['.name'], before: link });
		}
		if (action === 'detach' || action === 'delete') {
			const member = group.member.filter(sid => !ids.has(sid));
			if (!member.length)
				removeGroup();
			else
				operations.push({ config: 'firewall_manager', kind: 'set', id, before: group, values: { member } });
		}
	}
	return freezeCopy({ baseline, action, operations });
}

function differences(draft, latest) {
	const previous = JSON.parse(draft.baseline);
	const current = JSON.parse(fingerprint(latest));
	const changed = [];
	for (const key of [ 'sections', 'metadata' ]) {
		const oldRows = previous[key], newRows = current[key];
		const positions = new Map(newRows.map((row, i) => [ row['.name'], i ]));
		oldRows.forEach((row, i) => {
			const id = row['.name'];
			const j = positions.get(id);
			if (i !== j || JSON.stringify(row) !== JSON.stringify(newRows[j]))
				changed.push({ key, id, before: row, after: newRows[j], from: i, to: j });
			positions.delete(id);
		});
		for (const [ id, j ] of positions)
			changed.push({ key, id, after: newRows[j], to: j });
	}
	if (JSON.stringify(previous.changes) !== JSON.stringify(current.changes))
		changed.push({ key: 'changes', before: previous.changes, after: current.changes });
	return changed;
}

// Only accept the rule options emitted by the read-only preview.
function create(state, draft, label, random = globalThis.crypto) {
	const baseline = fingerprint(state);
	const allocate = allocator(state, random);
	return createRules(state, draft, label, baseline, allocate);
}

function allocator(state, random = globalThis.crypto) {
	const used = new Set([ ...state.sections, ...state.metadata ].flatMap(row => [ row['.name'], ...[row.member].flat() ]));
	for (const config of [ 'firewall', 'firewall_manager' ]) {
		for (const change of state.changes[config] || []) {
			used.add(change[1]);
			if (change[0] === 'rename')
				used.add(change[2]);
		}
	}
	return function allocate(prefix) {
		for (let attempt = 0; attempt < 8; attempt++) {
			const bytes = random.getRandomValues(new Uint8Array(16));
			const id = prefix + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
			if (!used.has(id)) {
				used.add(id);
				return id;
			}
		}
		throw new Error('id-collision');
	};
}

function createRules(state, draft, label, baseline, allocate) {
	const operations = [];
	const rules = state.sections.filter(s => s['.type'] === 'rule');
	const names = new Set(rules.map(s => s.name));
	const allowed = new Set([ 'name', 'family', 'target', 'src', 'dest', 'src_ip', 'dest_ip',
		'proto', 'src_port', 'dest_port' ]);
	if (!draft.rules.length)
		throw new Error('no-rules');
	for (const { options, position } of draft.rules) {
		if (!options.name || names.has(options.name) || position !== rules.length + operations.length + 1 ||
		    (!protocols.portless(options.proto) && !options.dest_port) || ![ 'ipv4', 'ipv6', 'any' ].includes(options.family) ||
		    !protocols.supported(options.proto) || !supported({ ...options, '.anonymous': false }) ||
		    Object.entries(options).some(([key, val]) => !allowed.has(key) ||
				(typeof val !== 'string' && !([ 'src_ip', 'dest_ip' ].includes(key) && draft.bindings?.[key.split('_')[0]] &&
					Array.isArray(val) && val.length && val.every(v => typeof v === 'string')))))
			throw new Error('invalid-draft');
		names.add(options.name);
		operations.push({ config: 'firewall', id: allocate('fm_r_'), kind: 'add',
			type: 'rule', position, values: options });
	}
	if (operations.length > 1) {
		if (typeof label !== 'string' || !label.trim() || label.length > 80 || /[\x00-\x1f\x7f]/.test(label))
			throw new Error('invalid-label');
		operations.push({ config: 'firewall_manager', id: allocate('fm_g_'), kind: 'add',
			type: 'group', values: { name: label.trim(), member: operations.map(step => step.id) } });
	}
	return freezeCopy({ baseline, action: 'create', operations });
}

return baseclass.extend({ fingerprint, freezeCopy, resolve, snapshot, prepare, differences, create, allocator, enabled, supported });
