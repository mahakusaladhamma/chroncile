const {test}=require('node:test');
const assert=require('node:assert/strict');
const L=require('../src/scene-layout.js');
const A=require('../src/scene-assets.js');
let serial=0;
const id=()=>String(++serial);
const token=(sheet,x=0)=>A.make('token',x,0,40,40,id,{sheet,move:true,name:'Player'});
const plan=(...items)=>({...L.empty(),live:true,items});

test('all furnished layouts have unique editable objects and valid furniture',()=>{
  assert.equal(Object.keys(A.templates).length,11);
  for(const name of Object.keys(A.templates)){
    const list=A.build(name,300,-40,id);
    L.validate(plan(...list));
    assert.equal(list[0].kind,'room');
    assert.ok(list.some(o=>o.kind==='door'));
    assert.ok(list.every(o=>o.kind!=='furniture'||A.items[o.asset]));
  }
});
test('fog, draft and hidden objects never enter the player snapshot',()=>{
  const t=token('ana'), hidden={...token('ben',100),hidden:true};
  const mask=A.make('fog',0,0,40,40,id);
  const p=plan(t,mask,hidden);
  assert.deepEqual(L.visible(p,'ana'),[]);
  assert.deepEqual(L.visible({...p,items:[t],live:false},'ana'),[]);
  assert.equal(L.move(p,'ana',t.id,150,0),null);
  const [view]=L.visible(plan(t),'ben');
  assert.equal(view.move,false);
  assert.equal(view.sheet,undefined);
});
test('a guest moves only their unlocked token and cannot disappear under a mask',()=>{
  const t=token('ana'), p=plan(t,A.make('fog',160,0,40,40,id));
  assert.equal(L.move(p,'ben',t.id,80,0),null);
  assert.equal(L.move(p,'ana',t.id,160,0),null);
  assert.equal(L.move(p,'ana',t.id,NaN,0),null);
  assert.equal(L.move(p,'ana',t.id,80,0).items[0].x,80);
  t.move=false;
  assert.equal(L.move(p,'ana',t.id,80,0),null);
});
test('vision is specific to the character, walls obstruct light and a door can be opened',()=>{
  const a=token('ana'), b=token('ben',300);
  const p={...plan(a,b),sight:true};
  const sees=()=>L.visible(p,'ana').some(o=>o.id===b.id);
  assert.equal(sees(),false);
  p.items.push(A.make('light',300,0,120,120,id));assert.equal(sees(),true);
  p.items.push(A.make('wall',150,0,200,7,id,{angle:90}));
  const door=A.make('door',150,0,40,7,id,{angle:90});
  p.items.push(door);assert.equal(sees(),false);
  door.open=true;assert.equal(sees(),true);
  assert.ok(!L.visible(p,null).some(o=>o.kind==='token'));
});
test('delta sends only edits and honors removals and order',()=>{
  const before=A.build('Nightclub',0,0,id);
  const after=before.map((o,i)=>i===1?{...o,x:42}:o);
  const d=L.delta(before,after);
  assert.deepEqual(d,{set:[after[1]]});
  assert.deepEqual(L.apply(before,d),after);
  const reordered=after.slice(2).reverse();
  assert.deepEqual(L.apply(after,L.delta(after,reordered)),reordered);
});
test('malformed imported geometry and IDs are rejected',()=>{
  const t=token('ana');
  for(const bad of [{id:'"bad'},{angle:NaN},{x:Infinity},{w:-5},{kind:'path',points:[[0,'x']]},{kind:'script'}])
    assert.throws(()=>L.validate(plan({...t,...bad})));
  assert.throws(()=>L.validate(plan(t,t)));
  assert.throws(()=>L.validatePlans({unknown:plan(t)}));
});

test('room edges block sight and movement, windows allow sight and open doors allow both',()=>{
  const a=token('ana'), b=token('ben',150), room=A.make('room',0,0,200,200,id);
  const p={...plan(a,b,room),sight:true};
  const sees=()=>L.visible(p,'ana').some(o=>o.id===b.id);
  assert.equal(sees(),false);
  const opening=A.make('window',100,0,40,8,id,{angle:90});
  p.items.push(opening);
  assert.equal(sees(),true);
  assert.equal(L.move(p,'ana',a.id,160,0),null);
  opening.kind='door';opening.open=true;
  assert.ok(L.move(p,'ana',a.id,160,0));
});

test('guest sees a live room without opening the editor and sharing stops cleanly',()=>{
  const nodes={};
  const document={getElementById:key=>nodes[key]??={
    style:{},setAttribute(k,v){this[k]=v},replaceChildren(){this.innerHTML=''}
  }};
  const frame={...plan(A.make('room',0,0,200,100,id,{name:'Kitchen'})),title:'Home'};
  const source=require('node:fs').readFileSync(require.resolve('../src/scene-editor.js'),'utf8');
  const editor=require('node:vm').runInNewContext(source+'\nSceneEditor',{
    document,host:null,SceneLayout:L,SceneAssets:A,SceneSync:{view:()=>frame}
  });
  editor.refresh();
  assert.equal(nodes['plan-chat'].hidden,false);
  assert.match(nodes['plan-inline'].innerHTML,/Kitchen/);
  frame.live=false;
  editor.refresh();
  assert.equal(nodes['plan-chat'].hidden,true);
  assert.equal(nodes['plan-inline'].innerHTML,'');
});
