'use strict';
'require view';

return view.extend({
	render() {
		return E('div', {}, [
			E('h2', {}, _('Firewall Manager')),
			E('p', { 'class': 'cbi-map-descr' },
				_('Version 0.1 is a preview. This page does not read or change your firewall configuration.')),
			E('p', {}, _('To manage existing rules, open Network → Firewall.')),
			E('h3', {}, _('Planned features')),
			E('ul', {}, [
				E('li', {}, _('Review zones, forwarding and traffic rules.')),
				E('li', {}, _('Find service templates by name, protocol or port.')),
				E('li', {}, _('Use a wizard to draft rules and preview their effects.')),
				E('li', {}, _('Explore traffic between zones and trace packet paths.'))
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
