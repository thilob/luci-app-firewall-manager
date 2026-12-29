'use strict';
'require baseclass';
'require firewallmanager.groups as groups';
'require firewallmanager.conflicts as conflicts';

const format = 'firewall-manager-addresses-1';
const invalid = () => new Error(_('Check the name, IP addresses, network boundaries and ranges. Use one IP family and up to 128 prefixes.'));
const objectId = /^fm_o_[0-9a-f]{32}$/;
const ruleId = /^fm_r_[0-9a-f]{32}$/;

function address(bits, size) {
	const width = size === 32 ? 8 : 16;
	const parts = [];
	for (let i = 0; i < size; i += width)
		parts.push(parseInt(bits.slice(i, i + width), 2).toString(width === 8 ? 10 : 16));
	return parts.join(width === 8 ? '.' : ':');
}

// Cover an inclusive interval with aligned CIDR blocks. No iteration over hosts.
function cover(first, last, prefix, size, emit) {
	const low = prefix.padEnd(size, '0'), high = prefix.padEnd(size, '1');
	if (high < first || low > last)
		return;
	if (first <= low && high <= last) {
		emit(prefix);
		return;
	}
	cover(first, last, prefix + '0', size, emit);
	cover(first, last, prefix + '1', size, emit);
}

function parse(text) {
	if (typeof text !== 'string' || text.length > 16384 || new Blob([text]).size > 16384)
		throw invalid();
	let data;
	try { data = JSON.parse(text); }
	catch (error) { throw invalid(); }
	if (data?.format !== format || Object.keys(data).length !== 3 ||
	    typeof data.name !== 'string' || !data.name.trim() || data.name.length > 80 ||
	    /[\x00-\x1f\x7f]/.test(data.name) || !Array.isArray(data.addresses) ||
	    !data.addresses.length || data.addresses.length > 128)
		throw invalid();
	const prefixes = [];
	let family;
	function emit(bits) {
		if (prefixes.length >= 128 || prefixes.some(p => p.startsWith(bits) || bits.startsWith(p)))
			throw invalid();
		prefixes.push(bits);
	}
	for (const entry of data.addresses) {
		if (typeof entry !== 'string' || entry.length > 100)
			throw invalid();
		const pair = entry.split('-');
		const host = conflicts.network(pair[0].split('/')[0]);
		const net = conflicts.network(pair[0]);
		if (!host || !net || pair.length > 2 || (family && family !== host[0]))
			throw invalid();
		family = host[0];
		const size = host.length - 1;
		if (pair.length === 2) {
			const end = conflicts.network(pair[1]);
			if (entry.includes('/') || !end || end[0] !== family || host >= end)
				throw invalid();
			cover(host.slice(1), end.slice(1), '', size, emit);
		}
		else {
			if (net.padEnd(size + 1, '0') !== host)
				throw invalid();
			emit(net.slice(1));
		}
	}
	const size = family === '4' ? 32 : 128;
	const values = prefixes.map(bits => address(bits.padEnd(size, '0'), size) +
		(bits.length === size ? '' : '/' + bits.length));
	return { name: data.name.trim(), family: 'ipv' + family, values,
		data: { format, name: data.name.trim(), addresses: data.addresses } };
}

function collect(state) {
	const list = [], broken = [];
	const rules = new Map((state?.sections || []).filter(r => r['.type'] === 'rule')
		.map((rule, i) => [rule['.name'], { rule, position: i + 1 }]));
	const meta = state?.metadata || [];
	const links = meta.filter(s => s['.type'] === 'address_link');
	const counts = new Map();
	for (const link of links) {
		const key = link.rule + '/' + link.side;
		counts.set(key, (counts.get(key) || 0) + 1);
	}
	for (const row of meta.filter(s => s['.type'] === 'address_object')) {
		const id = row['.name'];
		try {
			if (!objectId.test(id) || row['.anonymous'] !== false)
				throw invalid();
			const obj = parse(row.data);
			const refs = links.filter(l => l.object === id).map(link => {
				const { rule, position } = rules.get(link.rule) || {};
				const side = link.side;
				const current = [rule?.[side + '_ip']].flat();
				const matches = rule && ruleId.test(link.rule) && rule['.anonymous'] === false &&
					[ 'src', 'dest' ].includes(side) && rule.family === obj.family &&
					counts.get(link.rule + '/' + side) === 1 && current.length === obj.values.length &&
					current.every((value, i) => typeof value === 'string' &&
						conflicts.network(value) === conflicts.network(obj.values[i]) &&
						!value.includes('!') && conflicts.network(value.split('/')[0]) ===
							conflicts.network(obj.values[i].split('/')[0]));
				return { link, rule, position, matches };
			});
			list.push({ ...obj, id, row, refs });
		}
		catch (error) { broken.push(id); }
	}
	return { list, broken };
}

function prepare(state, action, id, text, random) {
	const baseline = groups.fingerprint(state);
	const { list } = collect(state);
	const old = list.find(o => o.id === id);
	const config = 'firewall_manager';
	const operations = [];
	if (action === 'unlinkObject') {
		const link = state.metadata.find(s => s['.name'] === id && s['.type'] === 'address_link');
		if (!link)
			throw invalid();
		operations.push({ config, kind: 'remove', id, before: link });
	}
	else if (action === 'deleteObject') {
		if (!old || old.refs.length)
			throw new Error(_('Detach all references before deleting this object.'));
		operations.push({ config, kind: 'remove', id, before: old.row });
	}
	else if (action === 'saveObject') {
		const obj = parse(text);
		if (id && !old)
			throw invalid();
		if (list.some(o => o.id !== id && o.name.toLowerCase() === obj.name.toLowerCase()))
			throw new Error(_('Choose a unique object name.'));
		if (old?.refs.length && (obj.family !== old.family || old.refs.some(ref => !ref.matches)))
			throw new Error(_('Check changed or missing rules and the IP family. Detach conflicting references first.'));
		const changes = new Map();
		for (const ref of old?.refs || []) {
			if (JSON.stringify(obj.values) === JSON.stringify(old.values))
				continue;
			const sid = ref.link.rule;
			if (!changes.has(sid))
				changes.set(sid, { config: 'firewall', kind: 'set', id: sid, before: ref.rule,
					position: ref.position, values: {} });
			changes.get(sid).values[ref.link.side + '_ip'] = obj.values;
		}
		operations.push(...changes.values());
		const values = { data: JSON.stringify(obj.data) };
		if (!old)
			operations.push({ config, kind: 'add', type: 'address_object',
				id: groups.allocator(state, random)('fm_o_'), values });
		else if (values.data !== old.row.data)
			operations.push({ config, kind: 'set', id, before: old.row, values });
	}
	else
		throw invalid();
	return groups.freezeCopy({ baseline, action, operations });
}

function bind(state, draft, selected, random) {
	if (!selected || !Object.keys(selected).length)
		return draft;
	const { list } = collect(state);
	const allocate = groups.allocator(state, random);
	const operations = draft.operations.slice();
	for (const [ side, id ] of Object.entries(selected)) {
		const obj = list.find(o => o.id === id);
		if (!obj || !['src', 'dest'].includes(side))
			throw invalid();
		for (const step of draft.operations.filter(op => op.type === 'rule')) {
			if (step.values.family !== obj.family ||
			    JSON.stringify(step.values[side + '_ip']) !== JSON.stringify(obj.values))
				throw invalid();
			operations.push({ config: 'firewall_manager', kind: 'add', type: 'address_link',
				id: allocate('fm_l_'), values: { rule: step.id, side, object: id } });
		}
	}
	return groups.freezeCopy({ ...draft, operations });
}

return baseclass.extend({ format, parse, collect, prepare, bind });
