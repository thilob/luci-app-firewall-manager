'use strict';
'require baseclass';
'require firewallmanager.protocols as protocols';
'require ui';
'require firewallmanager.groups as groups';
'require firewallmanager.session as session';
'require firewallmanager.staging as staging';

const actions = {
	saveTemplate: _('Save template'), removeTemplate: _('Delete template'),
	target: _('Change action'), enable: _('Enable'), disable: _('Disable'), detach: _('Detach members'),
	dissolve: _('Dissolve group'), delete: _('Delete selected rules'), create: _('Create rules')
};

function button(label, type, handler, css = '') {
	return E('button', { type: 'button', 'class': 'btn ' + css, 'data-action': type, click: handler }, [ label ]);
}

function pending(changes) {
	return E('p', {}, [ _('Pending changes in this session'), ' · ',
		Object.entries(changes || {}).map(([key, list]) => key + ' (' + list.length + ')').join(', ') || '—' ]);
}

function details(value) {
	return E('pre', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, [ JSON.stringify(value, null, 2) ]);
}

function reload() {
	return button(_('Reload inventory'), 'reload', () => window.location.reload());
}

function resultDialog(result) {
	const messages = {
		completed: _('Changes staged. Review all pending changes in LuCI before applying them.'),
		stale: _('Configuration changed. Nothing staged. Reload and review the differences.'),
		interrupted: _('Staging stopped. Earlier changes may be pending.'),
		mismatch: _('The current configuration differs from the requested changes.'),
		unknown: _('Cannot verify the current state. Reload before continuing.')
	};
	const state = result.actual || result.current;
	const nodes = [
		E('p', { role: 'status', 'data-result': result.status }, [ messages[result.status] ])
	];
	if (result.failure)
		nodes.push(E('p', {}, [ _('Failed operation'), ' · ', result.failure.operation.id ]));
	if (state?.changes) {
		ui.changes.renderChangeIndicator(state.changes);
		nodes.push(pending(state.changes));
		for (const name of [ 'firewall', 'firewall_manager' ])
			if (state.changes[name]?.length)
				nodes.push(E('strong', {}, [ name ]), details(state.changes[name]));
	}
	if (result.status !== 'completed' && result.changes)
		nodes.push(details(result.changes.filter(change => change.key !== 'changes')));
	nodes.push(reload());
	if (result.status === 'completed')
		nodes.push(' ', button(_('Review all LuCI changes'), 'review', () => ui.changes.displayChanges(),
			'cbi-button-action'));
	ui.showModal(_('Rule changes'), nodes);
}

let locked = false;
function review(state, draft) {
	if (locked) {
		ui.showModal(_('Reload inventory'), [ reload() ]);
		return;
	}
	if (!state.writable)
		return;
	const confirm = staging.review(draft);
	const nodes = [ pending(state.changes) ];
	for (const op of draft.operations) {
		const title = (op.position ? '#' + op.position + ' · ' : '') + op.config + ' · ' + op.id;
		nodes.push(E('strong', {}, [ title ]));
		if ((op.values?.target ?? op.before?.target) === 'ACCEPT' &&
		    (op.values?.src || op.before?.src) && !(op.values?.dest || op.before?.dest) &&
		    (op.values?.enabled === '1' || op.values?.target === 'ACCEPT'))
			nodes.push(E('p', { 'class': 'alert-message warning' }, [
				_('This permits access to the router itself. Check exposure from WAN.')
			]));
		if (op.before)
			nodes.push(E('p', {}, [ _('Current values') ]), details(op.before));
		if (op.values)
			nodes.push(E('p', {}, [ _('New values') ]), details(op.values));
		else
			nodes.push(E('p', {}, [ _('Remove section') ]));
	}
	if (!draft.operations.length)
		nodes.push(E('p', {}, [ _('No changes required.') ]));
	const cancel = button(_('Cancel'), 'cancel', () => ui.hideModal());
	const save = button([ 'delete', 'removeTemplate' ].includes(draft.action) ? _('Confirm deletion and stage') : _('Confirm and stage'),
		'stage', async () => {
			if (locked)
				return;
			locked = true;
			cancel.disabled = save.disabled = true;
			try {
				resultDialog(await confirm(draft, session));
			}
			catch (error) {
				resultDialog({ status: 'unknown' });
			}
		}, [ 'delete', 'removeTemplate' ].includes(draft.action) ? 'cbi-button-negative' : 'cbi-button-positive');
	save.disabled = !draft.operations.length;
	nodes.push(E('div', { 'class': 'button-row' }, [ cancel, ' ', save ]));
	ui.showModal(actions[draft.action], nodes);
}

function groupPanel(state, group) {
	const checks = [];
	const problems = {
		identity: _('Invalid group ID'), ambiguous: _('Ambiguous reference'),
		empty: _('Empty group'), missing: _('Missing rule'), unsupported: _('Unsupported rule')
	};
	const title = group.name || group.id;
	const content = [
		E('summary', {}, [ title, ' · ', _('Enabled'), ' ', group.active + '/' + group.total ]),
		E('small', {}, [ group.id ])
	];
	if (group.mixed.length)
		content.push(E('p', {}, [ _('Mixed values'), ' · ', group.mixed.join(', ') ]));

	function select(id, text) {
		const box = E('input', { type: 'checkbox', value: id, autocomplete: 'off' });
		checks.push(box);
		return E('label', {}, state.writable ? [ box, ' ', text ] : [ text ]);
	}

	for (const problem of group.issues) {
		const label = problems[problem.reason] + ' · ' + String(problem.id);
		const removable = !['empty', 'identity'].includes(problem.reason);
		content.push(E('p', { role: 'alert' }, [ removable ? select(problem.id, label) : label ]));
	}
	for (const { rule, position, active } of group.members) {
		const endpoint = side => [ rule[side] || _('This router'), rule[side + '_ip'] || '*',
			...(protocols.portless(rule.proto) ? [] : [ rule[side + '_port'] || '*' ]) ].join(' · ');
		content.push(E('div', { 'class': 'cbi-section', 'data-member': rule['.name'] }, [
			select(rule['.name'], '#' + position + ' · ' + (rule.name || rule['.name'])),
			E('p', {}, [ active ? _('Enabled') : _('Disabled'), ' · ', rule.target, ' · ',
				protocols.label(rule.proto), ' · ', rule.family || _('Any') ]),
			E('p', {}, [ endpoint('src'), ' → ', endpoint('dest') ]),
			E('details', {}, [ E('summary', {}, [ _('UCI options') ]), details(rule) ])
		]));
	}
	if (state.writable && !group.issues.some(issue => issue.reason === 'identity')) {
		const controls = [];
		const buttons = [];
		const target = E('select', { 'aria-label': _('Action') }, [
			E('option', { value: '' }, [ '—' ]),
			...[ 'ACCEPT', 'REJECT', 'DROP' ].map(value => E('option', { value }, [ value ]))
		]);
		const update = () => {
			for (const item of buttons)
				item.disabled = !checks.some(box => box.checked) ||
					(item.dataset.action === 'target' && !target.value);
		};
		target.addEventListener('change', update);
		for (const box of checks)
			box.addEventListener('change', update);
		if (checks.length)
			controls.push(button(_('Select all'), 'all', () => {
				checks.forEach(box => { box.checked = true; });
				update();
			}), ' ');
		for (const action of [ 'enable', 'disable', 'target', 'detach', 'delete', 'dissolve' ]) {
			if (group.issues.length && !['detach', 'dissolve'].includes(action))
				continue;
			if (action === 'target')
				controls.push(target, ' ');
			const item = button(actions[action], action, () => {
				const ids = action === 'dissolve' ? [] : checks.filter(box => box.checked).map(box => box.value);
				review(state, groups.prepare(state, group.id, action, ids, target.value));
			}, action === 'delete' ? 'cbi-button-negative' : '');
			if (action !== 'dissolve')
				buttons.push(item);
			controls.push(item, ' ');
		}
		update();
		content.push(E('p', {}, controls));
	}
	return E('details', { 'class': 'cbi-section', 'data-group': group.id }, content);
}

return baseclass.extend({
	review,
	render(state) {
		if (!state?.metadata)
			return E('p', { role: 'alert' }, [ _('Group data unavailable. See individual rules in Inventory.') ]);
		const model = groups.resolve(state.sections, state.metadata);
		return E('div', { id: 'fm-groups' }, [
			E('p', {}, [ _('Detaching or dissolving keeps the firewall rules. Deleting removes the selected rules.') ]),
			...(model.groups.length ? model.groups.map(group => groupPanel(state, group)) :
				[ E('p', {}, [ _('No groups. Select multiple services to create one.') ]) ]),
			pending(state.changes)
		]);
	},

	create(state, plan, name) {
		if (plan.rules.length > 1 && !name.trim())
			return E('p', { role: 'alert' }, [ _('Enter a group name before reviewing these rules.') ]);
		return button(_('Review changes'), 'create', () => {
			try {
				review(state, groups.create(state, plan, name));
			}
			catch (error) {
				ui.addNotification(null, E('p', {}, [ _('Check the group name and reload the inventory.') ]));
			}
		}, 'cbi-button-action');
	}
});
