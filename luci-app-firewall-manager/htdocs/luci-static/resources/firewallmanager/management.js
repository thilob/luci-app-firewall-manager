'use strict';
'require baseclass';
'require firewallmanager.groups as groups';
'require firewallmanager.protocols as protocols';
'require firewallmanager.conflicts as conflicts';

function requireValid(value) {
	if (!value)
		throw new Error('invalid-selection');
}

function options(rule) {
	return Object.fromEntries(Object.entries(rule).filter(([key]) => !key.startsWith('.')));
}

function label(value) {
	requireValid(typeof value === 'string' && value.trim() && value.length <= 80 && !/[\x00-\x1f\x7f]/.test(value));
	return value.trim();
}

function selectedRules(state, ids) {
	const wanted = new Set(ids);
	const rules = state.sections.filter(s => s['.type'] === 'rule');
	const selected = rules.filter(s => wanted.has(s['.name']));
	requireValid(ids.length && ids.length === wanted.size && selected.length === ids.length);
	return { rules, selected };
}

function groupStep(allocate, name, member) {
	return { config: 'firewall_manager', kind: 'add', type: 'group', id: allocate('fm_g_'),
		values: { name: label(name), member } };
}

function copyRules(state, values, name, allocate, grouped) {
	const names = new Set(state.sections.map(s => s.name));
	const start = state.sections.filter(s => s['.type'] === 'rule').length;
	const steps = values.map((data, i) => {
		const stem = data.name || 'FM';
		let title = stem;
		for (let n = 2; names.has(title); n++)
			title = stem + '-' + n;
		names.add(title);
		return { config: 'firewall', kind: 'add', type: 'rule', id: allocate('fm_r_'),
			position: start + i + 1, values: { ...data, name: title, enabled: '0' } };
	});
	if (grouped)
		steps.push(groupStep(allocate, name, steps.map(op => op.id)));
	return steps;
}

function prepare(state, action, ids, value, random) {
	const baseline = groups.fingerprint(state);
	const allocate = groups.allocator(state, random);
	const { rules, selected } = selectedRules(state, ids);
	let operations = [];
	if (action === 'groupExisting') {
		const referenced = new Set(state.metadata.filter(s => s['.type'] === 'group').flatMap(s => s.member || []));
		requireValid(selected.length >= 2);
		const member = selected.map(rule => {
			const id = rule['.name'];
			requireValid(!referenced.has(id) && groups.supported({ ...rule, '.anonymous': false }));
			if (rule['.anonymous'] === false) {
				requireValid(/^[A-Za-z0-9_]+$/.test(id));
				return id;
			}
			requireValid(rule['.anonymous'] && state.canRename);
			const name = allocate('fm_r_');
			operations.push({ config: 'firewall', kind: 'rename', id, before: rule,
				position: rules.indexOf(rule) + 1, values: { name } });
			return name;
		});
		operations.push(groupStep(allocate, value, member));
	}
	else if (action === 'duplicate' || action === 'duplicateGroup') {
		operations = copyRules(state, selected.map(options), value, allocate,
			action === 'duplicateGroup' || selected.length > 1);
	}
	else if (action === 'order') {
		requireValid(state.canOrder && ids.length === rules.length);
		const before = state.sections.map(s => s['.name']);
		let i = 0;
		const sections = state.sections.map(s => s['.type'] === 'rule' ? ids[i++] : s['.name']);
		if (sections.some((id, j) => id !== before[j]))
			operations.push({ config: 'firewall', kind: 'order', id: 'rule', before, values: { sections } });
	}
	else {
		requireValid([ 'batchEnable', 'batchDisable', 'batchTarget' ].includes(action));
		for (const rule of selected) {
			const target = action === 'batchTarget';
			if (target)
				requireValid([ 'ACCEPT', 'DROP', 'REJECT' ].includes(value) &&
					[ 'ACCEPT', 'DROP', 'REJECT' ].includes(rule.target));
			else
				requireValid(groups.enabled(rule) !== null);
			const values = target ? { target: value } : { enabled: action === 'batchEnable' ? '1' : '0' };
			if (target ? rule.target !== value : groups.enabled(rule) !== (values.enabled === '1'))
				operations.push({ config: 'firewall', kind: 'set', id: rule['.name'], before: rule,
					position: rules.indexOf(rule) + 1, values });
		}
	}
	return groups.freezeCopy({ baseline, action, operations });
}

function serialize(group) {
	requireValid(!group.issues.length && group.members.length);
	return JSON.stringify({ format: 'firewall-manager-group-1', name: group.name,
		rules: group.members.map(item => options(item.rule)) }, null, 2);
}

// Never accept UCI names, arbitrary section types or opaque options from a file.
function importGroup(state, text, random) {
	requireValid(typeof text === 'string' && text.length <= 65536 && new TextEncoder().encode(text).length <= 65536);
	const data = JSON.parse(text);
	requireValid(data?.format === 'firewall-manager-group-1' && Object.keys(data).length === 3 &&
		Array.isArray(data.rules) && data.rules.length && data.rules.length <= 128);
	const zones = new Set(state.sections.filter(s => s['.type'] === 'zone').map(s => s.name));
	const fields = new Set([ 'name', 'src', 'dest', 'family', 'proto', 'target', 'enabled',
		'src_ip', 'dest_ip', 'src_port', 'dest_port', 'log', 'icmp_type', 'limit' ]);
	for (const rule of data.rules) {
		requireValid(rule && typeof rule === 'object' && !Array.isArray(rule) &&
			Object.keys(rule).every(key => fields.has(key)) && groups.supported({ ...rule, '.anonymous': false }));
		if ('name' in rule)
			requireValid(typeof rule.name === 'string' && rule.name.trim() && rule.name.length <= 255 &&
				!/[\x00-\x1f\x7f]/.test(rule.name));
		if ('enabled' in rule)
			requireValid(typeof rule.enabled === 'string');
		if ('log' in rule)
			requireValid([ '0', '1' ].includes(rule.log));
		requireValid([ 'ipv4', 'ipv6', 'any' ].includes(rule.family ?? 'any'));
		const tokens = value => [value].flat().flatMap(v => {
			requireValid(typeof v === 'string' && v.trim() && !/[\x00-\x1f]/.test(v));
			return v.trim().split(/ +/);
		});
		const proto = tokens(rule.proto ?? 'tcpudp');
		requireValid(proto.length && proto.every(p => protocols.supported(protocols.canonical(p)) ||
			[ 'tcpudp', 'icmp', 'ipv6-icmp', 'igmp', 'esp', 'all' ].includes(p)));
		if ('limit' in rule)
			requireValid(typeof rule.limit === 'string' && /^[1-9]\d{0,8}\/(sec|min|hour|day)$/.test(rule.limit));
		if ('icmp_type' in rule) {
			const types = tokens(rule.icmp_type);
			const named = [ 'echo-request', 'echo-reply', 'destination-unreachable', 'packet-too-big',
				'time-exceeded', 'bad-header', 'unknown-header-type', 'router-solicitation',
				'neighbour-solicitation', 'router-advertisement', 'neighbour-advertisement' ];
			requireValid(proto.every(p => [ 'icmp', 'ipv6-icmp' ].includes(p)) && types.length &&
				types.every(t => named.includes(t) || (/^\d{1,3}(\/\d{1,3})?$/.test(t) &&
					t.split('/').every(n => Number(n) <= 255))));
		}
		for (const side of [ 'src', 'dest' ]) {
			if (side in rule)
				requireValid(typeof rule[side] === 'string' && (rule[side] === '*' || zones.has(rule[side])));
			if (side + '_port' in rule)
				requireValid(proto.every(p => [ 'tcp', 'udp', 'tcpudp' ].includes(p)) &&
					protocols.parsePorts(rule[side + '_port']) != null);
			if (side + '_ip' in rule) {
				const addresses = tokens(rule[side + '_ip']);
				requireValid(addresses.length && addresses.every(ip => {
					const bits = conflicts.network(ip);
					return bits && (!rule.family || rule.family === 'any' || bits[0] === rule.family.slice(-1));
				}));
			}
		}
	}
	const operations = copyRules(state, data.rules, data.name, groups.allocator(state, random), true);
	return groups.freezeCopy({ baseline: groups.fingerprint(state), action: 'importGroup', operations });
}

return baseclass.extend({ prepare, serialize, importGroup });
