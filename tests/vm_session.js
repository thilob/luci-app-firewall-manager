// Runs only in the isolated 0.4 test session, after removal of the 0.3 app.
const uci = await L.require('uci');
const session = {
	async read() {
		const [firewall, manager, changes] = await Promise.all([
			uci.callLoad('firewall'), uci.callLoad('firewall_manager'), uci.changes()
		]);
		const rows = values => Object.values(values).sort((a, b) => a['.index'] - b['.index']);
		return { sections: rows(firewall), metadata: rows(manager), changes };
	},
	async stage(op) {
		switch (op.kind) {
		case 'add':
			if (await uci.callAdd(op.config, op.type, op.id, op.values) !== op.id)
				throw new Error('Named section ID changed');
			break;
		case 'set':
			await uci.callSet(op.config, op.id, op.values);
			break;
		case 'remove':
			await uci.callDelete(op.config, op.id, null);
			break;
		default:
			throw new Error('Unexpected operation');
		}
	}
};

function check(condition, message) {
	if (!condition)
		throw new Error(message);
}

async function submit(draft, expected = 'completed', adapter = session) {
	const result = await staging.review(draft)(draft, adapter);
	check(result.status === expected, JSON.stringify([result.status, String(result.failure?.error),
		result.missing?.map(op => op.id), result.changes?.map(c => c.key)]));
	return result.actual;
}
