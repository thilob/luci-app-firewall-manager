// Continue in the same LuCI session after the standard Traffic Rules grid loaded.
const current = await session.read();
const group = groups.resolve(current.sections, current.metadata).groups[0];
check(group?.members.length === 2, 'Detached member reappeared');
const ids = group.members.map(member => member.rule['.name']);
const other = current.sections.filter(section => !ids.includes(section['.name']));
const final = await submit(groups.prepare(current, group.id, 'delete', ids));
check(!final.metadata.length, 'Empty group left behind');
function withoutIndex(rows) {
	return rows.map(row => {
		const copy = { ...row };
		delete copy['.index'];
		return copy;
	});
}
check(groups.snapshot(withoutIndex(other), [], {}) === groups.snapshot(withoutIndex(final.sections), [], {}),
	'Unselected or detached rules changed');
return true;
