'use strict';
'require baseclass';
'require uci';
'require rpc';

const access = rpc.declare({
	object: 'session',
	method: 'access',
	params: [ 'scope', 'object', 'function' ],
	expect: { access: false }
});

const rename = rpc.declare({
	object: 'uci', method: 'rename', params: [ 'config', 'section', 'name' ], reject: true
});

function rows(data) {
	return Object.values(data).sort((a, b) => a['.index'] - b['.index']);
}

async function writable() {
	const rights = await Promise.all([
		access('uci', 'firewall', 'write'),
		access('uci', 'firewall_manager', 'write'),
		...['add', 'set', 'delete'].map(method => access('ubus', 'uci', method))
	]);
	return rights.every(Boolean);
}

return baseclass.extend({
	async read() {
		const [ firewall, metadata, changes, allowed, canRename, canOrder ] = await Promise.all([
			uci.callLoad('firewall'), uci.callLoad('firewall_manager').catch(() => null),
			uci.changes().catch(() => null), writable().catch(() => false),
			access('ubus', 'uci', 'rename').catch(() => false), access('ubus', 'uci', 'order').catch(() => false)
		]);
		return { canRename, canOrder, sections: rows(firewall), metadata: metadata && rows(metadata), changes,
			writable: !!(allowed && metadata && changes) };
	},

	async stage(op) {
		if (![ 'firewall', 'firewall_manager' ].includes(op.config))
			throw new Error('config');
		switch (op.kind) {
		case 'rename':
			if (op.config !== 'firewall' || !/^fm_r_[0-9a-f]{32}$/.test(op.values.name))
				throw new Error('rename');
			return rename(op.config, op.id, op.values.name);
		case 'order':
			if (op.config !== 'firewall')
				throw new Error('order');
			return uci.callOrder(op.config, op.values.sections);
		case 'add':
			if (await uci.callAdd(op.config, op.type, op.id, op.values) !== op.id)
				throw new Error('id');
			break;
		case 'set':
			await uci.callSet(op.config, op.id, op.values);
			break;
		case 'remove':
			await uci.callDelete(op.config, op.id, null);
			break;
		default:
			throw new Error('operation');
		}
	}
});
