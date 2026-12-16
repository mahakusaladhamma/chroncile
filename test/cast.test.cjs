const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID: id } = require('node:crypto');
const Cast = require('../src/chronicle-cast.js');
const N = require('../src/chronicle-npcs.js');
const L = require('../src/chronicle-lore.js');
const Changes = require('../src/chronicle-changes.js');
const { serialize, restore } = require('../src/chronicle-backup.js');
const pc = id(), a = id(), b = id(), actor = 'sheet:'+pc, from = 'npc:'+a, to = 'npc:'+b;
function fixture() {
  let t = { id:id(), title:'Map', rules:'v20@1', seats:[], entries:[], sheets:[{id:pc,revision:1,name:'Josh',attributes:{},abilities:{}}] };
  t = N.save(t,{ name:'Dorian', faction:'Court', profile:{ alias:'Caretaker',kind:'vampire',met:['party'],next:'Wait' }, note:'Private',
    sheet:{attributes:{Dexterity:4},abilities:{Stealth:2}} },a);
  t = N.save(t,{ name:'Priya', profile:{ knownTo:[actor,'party'] } },b);
  t = L.save(t,'relationships',{from,to,label:'Feeds on',style:'hidden',notes:'Sensitive'},id()).table;
  t = L.save(t,'relationships',{from,to,label:'Landlord',knownTo:[actor],trust:'Low'},id()).table;
  return Cast.update(t,{positions:[{ref:from,x:31,y:82}],groups:[{name:'Court',color:'#bc2255',notes:'Secret goals'}]});
}
test('a guest receives only revealed names and labels, party and NPC views remain distinct', () => {
  const t = fixture();
  const guest = Cast.project(t,actor);
  assert.deepEqual(guest.links,[{from,to,label:'Landlord'}]);
  assert.doesNotMatch(JSON.stringify(guest),/Private|vampire|Court|Secret|Feeds on|Dorian|Low|Sensitive|Dexterity/);
  assert.equal(guest.nodes.find(n=>n.ref===from).met,true);
  assert.equal(Cast.project(t,'party').links.length,0);
  assert.equal(Cast.project(t,to).nodes.length,1);
  assert.equal(Cast.project(t,'st',actor).links.length,2);
  assert.equal(Cast.project(N.remove(t,b),actor).links.length,0);
  assert.throws(()=>Cast.project(t,null));
  assert.throws(()=>L.save(t,'relationships',{from,to,label:'landlord'},id()),/already exists/);
  const ended = L.save(t,'relationships',{id:t.lore.relationships[1].id,ended:'Last night'},id()).table;
  assert.equal(Cast.project(ended,actor).links.length,0);
});
test('profiles, groups, multiple relationships, NPC sheets and positions survive backup and rename', () => {
  const t = restore(serialize(fixture()),id());
  const renamed = N.save(t,{id:a,name:'Another name'});
  assert.equal(renamed.npcs[0].sheet.name,'Another name');
  assert.equal(renamed.npcs[0].sheet.attributes.Dexterity,4);
  assert.equal(renamed.sheets.length,1);
  assert.equal(renamed.lore.relationships.length,2);
  const layout = Cast.layout(Cast.project(renamed,'st',actor).nodes,renamed.cast);
  assert.equal(layout.nodes.find(n=>n.ref===from).x,31);
  assert.equal(layout.groups.find(g=>g.name==='Court').color,'#bc2255');
  assert.throws(()=>Cast.validate({positions:[{ref:from,x:NaN,y:1}]}));
  assert.throws(()=>N.save(t,{id:a,profile:{knownTo:['bad-reference']}}));
});
test('agenda proposals are reviewable, bounded and reversible without losing newer edits', () => {
  const t = fixture();
  const change = Changes.cleanOne({type:'agenda',who:'Dorian',next:'Go home',why:'Daybreak'});
  assert.match(Changes.describe(change),/Go home/);
  const updated = Changes.apply(t,change,{at:123});
  assert.equal(t.npcs[0].profile.next,'Wait');
  assert.equal(N.storytellerView(updated,['Dorian'])[0].dossier.next,'Go home');
  assert.equal(N.undoAgenda(restore(serialize(updated),id()),a).npcs[0].profile.next,'Wait');
  assert.throws(()=>N.undoAgenda(N.save(updated,{id:a,profile:{next:'Run'}}),a));
  assert.throws(()=>Changes.apply(t,{...change,who:'Unknown'}));
});
test('a large cast fits bounded packets and distinct initial positions', () => {
  const npcs = Array.from({length:300},(_,i)=>({id:id(),name:'Person '+i,profile:{met:['party'],publicNote:'"'.repeat(240)},faction:'Group '+(i%12)}));
  const view = Cast.project({npcs},'party'), state = {};
  const packets = Cast.chunks(view);
  assert.ok(packets.length>1);
  for (const packet of packets) {
    assert.ok(JSON.stringify(packet).length<12000);
    assert.equal(Cast.receive(state,packet),packet.end);
  }
  assert.deepEqual(state.castView,view);
  const {nodes} = Cast.layout(Cast.project({npcs},'st').nodes);
  assert.equal(new Set(nodes.map(n=>n.x+','+n.y)).size,300);
});
test('an NPC reaction does not receive party knowledge or concealed links', () => {
  let t = fixture();
  const fact = L.save(t,'facts',{text:'Secret from Josh'},id());
  t = L.save(fact.table,'knowledge',{holder:'party',fact:fact.record.id},id()).table;
  assert.doesNotMatch(JSON.stringify(L.contextFor(t,{actor:to,present:[to]})),/Secret from Josh|Feeds on|Landlord/);
});
