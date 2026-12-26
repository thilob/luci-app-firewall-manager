const initial = await session.read();
check(!initial.metadata.length && !Object.keys(initial.changes).length, 'Expected clean guest');
const selected = catalog.entries(templates).filter(item => item.template.id === 'web');
const draft = preview.plan(initial.sections, selected, { direction: 'forward', family: 'ipv4',
	src: 'lan', dest: 'wan', src_ip: '', dest_ip: '192.0.2.10', target: 'ACCEPT' });
const creation = groups.create(initial, draft, 'Web');
const state = await submit(creation);
const group = groups.resolve(state.sections, state.metadata).groups[0];
check(group?.active === 3 && !group.issues.length, 'Group reconstruction ' + JSON.stringify(group));
const ids = group.members.map(member => member.rule['.name']);
const stale = groups.prepare(state, group.id, 'disable', ids);
await uci.callSet('firewall', ids[2], { name: 'QUIC renamed', enabled: '0' });
await submit(stale, 'stale');
const updated = await session.read();
const summary = groups.resolve(updated.sections, updated.metadata).groups[0];
check(summary.active === 2 && summary.members[2].rule.name === 'QUIC renamed', 'A13');
let calls = 0;
const partial = await submit(groups.prepare(updated, group.id, 'disable', ids.slice(0, 2)), 'interrupted', {
	read: session.read,
	async stage(op) {
		if (++calls === 2)
			throw new Error('Test interruption');
		await session.stage(op);
	}
});
check(groups.resolve(partial.sections, partial.metadata).groups[0].active === 1, 'A16');
const detached = await submit(groups.prepare(partial, group.id, 'detach', [ids[2]]));
check(groups.resolve(detached.sections, detached.metadata).groups[0].total === 2, 'A18 detach');
return ids;
