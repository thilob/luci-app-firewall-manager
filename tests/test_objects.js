'use strict';
load('tests/protocol_helpers.js');
const root = 'luci-app-firewall-manager/htdocs/luci-static/resources/firewallmanager/';
const base = { extend: obj => obj };
const validation = new Function('baseclass', readFile(arguments[0]))(base);
const conflicts = withProtocols('baseclass', '_', 'validation', readFile(root+'conflicts.js'))(base, s=>s, validation);
const groups = withProtocols('baseclass', readFile(root+'groups.js'))(base);
class TestBlob { constructor(parts) { this.size = encodeURIComponent(parts.join('')).replace(/%../g,'x').length; } }
const objects = new Function('baseclass','groups','conflicts','Blob','_',readFile(root+'objects.js'))(
	base, groups, conflicts, TestBlob, s=>s);
const preview = withProtocols('baseclass','_','validation','conflicts',readFile(root+'preview.js'))(base,s=>s,validation,conflicts);
let n = 0;
const random = { getRandomValues: b => b.fill(++n) };
function ok(result, message) { if (!result) throw new Error(message); }
function reject(fn) {
	try { fn(); } catch (e) { if (e instanceof TypeError || e instanceof ReferenceError) throw e; return; }
	throw new Error('Expected rejection');
}
const json = (addresses, name='Office') => JSON.stringify({format:objects.format, name, addresses});
const range = objects.parse(json(['192.0.2.100-192.0.2.150']));
for (let i=0; i<256; i++) {
	const host = conflicts.network('192.0.2.' + i);
	ok(range.values.filter(v=>host.startsWith(conflicts.network(v))).length === (i>=100 && i<=150 ? 1 : 0), 'Range ' + i);
}
const v6 = objects.parse(json(['2001:db8::1-2001:db8::f','2001:db8:1::/64']));
ok(v6.family==='ipv6' && v6.values.length===5 && conflicts.network(v6.values[4])===conflicts.network('2001:db8:1::/64'), 'IPv6');
for (const items of [[],['192.0.2.1/24'],['192.0.2.1','::1'],['::1-::'],['bad'],['!192.0.2.1'],
	['192.0.2.7-192.0.2.2'],['10.0.0.0/8','10.1.1.1'],['::/129'],['192.0.2.1/120'],['::1','::1']])
	reject(()=>objects.parse(json(items)));
reject(()=>objects.parse('{"format":"firewall-manager-addresses-1","name":"x","addresses":["::1"],"rule":"x"}'));
const state = { sections:['lan','wan'].map(name=>({'.type':'zone',name})), changes:{}, metadata:[] };
const data=json(['192.0.2.10','192.0.2.32/28']);
const add = objects.prepare(state,'saveObject',null,data,random).operations[0];
function row(op) { return {'.type':op.type,'.name':op.id,'.anonymous':false,...op.values}; }
state.metadata.push(row(add));
const id=add.id;
reject(()=>objects.prepare(state,'saveObject',null,data,random));
const catalog=objects.collect(state).list;
const form = { direction:'forward', family:'ipv4', src:'lan',dest:'wan',src_ip:'',dest_ip:'',
	src_object:id,dest_object:id,target:'DROP' };
const items = ['http','https'].map((key,i)=>({ template:{id:'web',family:'any',directions:['forward']},
	service:{id:key,protocol:'tcp',destination_port:i?443:80} }));
for (const change of [{family:'any'},{family:'ipv6'},{src_ip:'192.0.2.1'},{dest_object:'missing'}])
	reject(()=>preview.plan(state.sections,items,{...form,...change},catalog));
const plan = preview.plan(state.sections,items,form,catalog);
const create = groups.create(state,plan,'Web',random);
const draft = objects.bind(state,create,plan.bindings,random);
ok(draft.operations.length===7 && Object.isFrozen(draft.operations[6].values), 'Two rules and four bindings');
for (const op of draft.operations)
	(op.config==='firewall'?state.sections:state.metadata).push(row(op));
const refs=objects.collect(state).list[0].refs;
ok(refs.length===4 && refs.every(r=>r.matches), 'All references');
const update=json(['192.0.2.11']);
const edit=objects.prepare(state,'saveObject',id,update);
ok(edit.operations.length===3 && edit.operations[0].values.src_ip[0]==='192.0.2.11' &&
	edit.operations[0].values.dest_ip[0]==='192.0.2.11', 'Combined update');
reject(()=>objects.prepare(state,'saveObject',id,json(['::1'])));
reject(()=>objects.prepare(state,'deleteObject',id));
const group=state.metadata.find(s=>s['.type']==='group');
const remove=groups.prepare(state,group['.name'],'delete',[group.member[0]]);
ok(remove.operations.filter(op=>op.before?.['.type']==='address_link').length===2, 'No dangling links');
state.sections[2].src_ip='198.51.100.1';
reject(()=>objects.prepare(state,'saveObject',id,update));
const detach=objects.prepare(state,'unlinkObject',refs[0].link['.name']);
ok(detach.operations.length===1 && detach.operations[0].config==='firewall_manager', 'Detach only');
state.metadata=state.metadata.filter(s=>s['.type']!=='address_link');
ok(objects.prepare(state,'deleteObject',id).operations[0].config==='firewall_manager', 'Safe removal');
print('Network objects, range boundaries, links, deletion and stale references OK');
