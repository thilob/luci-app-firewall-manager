// Inject the same protocol module into the isolated LuCI modules under test.
function withProtocols(...args) {
	const source = readFile('luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/protocols.js');
	const protocols = new Function('baseclass', source)({ extend: obj => obj });
	return new Function('protocols', ...args).bind(null, protocols);
}
