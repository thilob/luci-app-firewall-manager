'use strict';
'require baseclass';
'require firewallmanager.groups as groups';

// The caller provides a fresh session reader and a single-step adapter.
// No commit, apply or rollback. The returned state is authoritative even
// when a request failed after reaching rpcd.
function reflected(operation, state) {
	const rows = operation.config === 'firewall' ? state.sections : state.metadata;
	const row = rows.find(section => section['.name'] === operation.id);
	if (operation.kind === 'order')
		return JSON.stringify(rows.map(r => r['.name'])) === JSON.stringify(operation.values.sections);
	if (operation.kind === 'rename') {
		const named = rows.find(r => r['.name'] === operation.values.name);
		return !row && named?.['.anonymous'] === false && Object.keys(operation.before).every(key =>
			key === '.name' || key === '.anonymous' || JSON.stringify(named[key]) === JSON.stringify(operation.before[key]));
	}
	if (operation.kind === 'remove')
		return !row;
	if (operation.kind === 'add' && (row?.['.type'] !== operation.type || row['.anonymous'] !== false))
		return false;
	return !!row && Object.entries(operation.values).every(([key, value]) =>
		JSON.stringify(row[key]) === JSON.stringify(value));
}

function review(draft) {
	let used = false;
	return async function confirm(approved, session) {
		if (used || approved !== draft || !Object.isFrozen(draft))
			throw new Error('confirmation-required');
		used = true;

		const current = await session.read();
		if (current.writable === false || draft.operations.some(op =>
			(op.kind === 'rename' && !current.canRename) || (op.kind === 'order' && !current.canOrder)))
			throw new Error("read-only");
		const changes = groups.differences(draft, current);
		if (changes.length)
			return { status: 'stale', changes, current };

		const acknowledged = [];
		let failure = null;
		for (const operation of draft.operations) {
			try {
				await session.stage(operation);
				acknowledged.push(operation);
			}
			catch (error) {
				failure = { operation, error };
				break;
			}
		}

		try {
			const actual = await session.read();
			const changes = groups.differences(draft, actual);
			const missing = draft.operations.filter(operation => !reflected(operation, actual));
			const status = failure ? 'interrupted' : missing.length ? 'mismatch' : 'completed';
			return { status, actual, changes, acknowledged, failure, missing };
		}
		catch (error) {
			return { status: 'unknown', acknowledged, failure, error };
		}
	};
}

return baseclass.extend({ review });
