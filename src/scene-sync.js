// Host-authoritative, room-specific layout transport. A frame is applied only once complete.
const SceneSync = (() => {
  const scope = seat => roomOf(seat)?.id ?? 'main';
  const plan = key => host?.world?.layouts?.[key] ?? SceneLayout.empty();
  const sheet = peer => host?.seats.find(s => s.id === peer.seat && !s.banned)?.sheetId;
  let received = [], pending = null, version = '', title = '', live = false;
  function reset() { received=[]; pending=null; version=''; title=''; live=false; }
  function sync(peer,full=false) {
    if (!host || !peer.layout || !peer.seat || peer.closed || peer.closing) return;
    const key = scope(peer.seat), state = plan(key);
    const name = roomOf(peer.seat)?.name ?? 'Main table';
    const items = SceneLayout.visible(state,sheet(peer));
    const previous = !full && peer.layoutView?.key === key ? peer.layoutView : null;
    const diff = SceneLayout.delta(previous?.items ?? [],items);
    if (previous && !diff.set.length && !diff.ids && previous.live===state.live && previous.name===name) return;
    const rev = id();
    const data = JSON.stringify({ ...diff, name, live:state.live, base:previous?.rev ?? '' });
    // Avoid splitting surrogate pairs or exceeding the escaped packet limit.
    const chars = Array.from(data), size=2400;
    for (let i=0;i<chars.length;i+=size) send(peer,{type:'layout-frame',rev,index:i/size,
      last:i+size>=chars.length,data:chars.slice(i,i+size).join('')});
    const tokenNames = list => JSON.stringify(list.filter(o=>o.kind==='token').map(o=>o.name));
    peer.layoutView = {key,rev,items,live:state.live,name};
    if (previous && tokenNames(previous.items)!==tokenNames(items)) sendPortraits(peer);
  }
  function broadcast() {
    for (const peer of peers) sync(peer);
  }
  function save(key,state) {
    if (!host || (key !== 'main' && !sceneRooms().some(room=>room.id===key))) throw Error('This room is closed.');
    SceneLayout.validate(state);
    const layouts = {...host.world?.layouts,[key]:state};
    setHost({...host,world:{...host.world,layouts}});
    broadcast();
    SceneEditor.refresh();
  }
  function incoming(peer,msg) {
    if (msg.index===0) {
      pending={rev:msg.rev,index:0,data:''};
      if (msg.last!==true) SceneEditor.refresh();
    }
    if (!pending || !validId(msg.rev) || pending.rev!==msg.rev || msg.index!==pending.index ||
        typeof msg.data!=='string' || msg.data.length>4800 || pending.data.length>300000) throw Error('Invalid scene frame.');
    pending.index++;
    pending.data+=msg.data;
    if (!msg.last) return;
    const diff=JSON.parse(pending.data);
    pending=null;
    if (diff.base && diff.base!==version) { send(peer,{type:'layout-refresh'}); return; }
    const next=SceneLayout.apply(diff.base ? received : [],diff);
    const changed = !diff.base || !live;
    received=next; version=msg.rev; title=clean(diff.name,40); live=diff.live===true;
    $('scene-open').hidden=!live;
    SceneEditor.refresh(changed);
    if (changed && live) notify('Scene available: '+title+'. Open Layout to view it.');
  }
  function emitPing(key,x,y) {
    if (!SceneLayout.num(x) || !SceneLayout.num(y)) return;
    if (SceneEditor.scope()===key) SceneEditor.ping(x,y);
    if (plan(key).live) for (const peer of peers) {
      if (peer.layout && peer.seat && !peer.closed && !peer.closing && scope(peer.seat)===key)
        send(peer,{type:'layout-ping',x,y});
    }
  }
  function fromPlayer(peer,msg) {
    if (!peer.layout || !peer.seat || !host.seats.some(s=>s.id===peer.seat&&!s.banned)) return;
    if (msg.type==='layout-refresh') return sync(peer,true);
    const key=scope(peer.seat), state=plan(key);
    if (!state.live || msg.rev!==peer.layoutView?.rev || key!==peer.layoutView?.key) return sync(peer,true);
    if (msg.type==='layout-ping') return emitPing(key,msg.x,msg.y);
    const target=peer.layoutView.items.find(o=>o.id===msg.object);
    if (!target) return;
    if (msg.type==='layout-inspect') {
      const who=host.seats.find(s=>s.id===peer.seat).character;
      notify(who+' wants to inspect '+(target.name||target.asset||target.kind)+' in '+peer.layoutView.name+'.');
      return emitPing(key,target.x,target.y);
    }
    const next=SceneLayout.move(state,sheet(peer),target.id,msg.x,msg.y);
    if (next) { SceneEditor.invalidate(key); save(key,next); }
    else sync(peer,true);
  }
  function request(type,values) {
    if (!guest?.admitted || guest.peer.closed || !live) throw Error('Reconnect to the table first.');
    send(guest.peer,{type,rev:version,...values});
  }
  return {sync,broadcast,plan,save,incoming,fromPlayer,request,emitPing,reset,
    view:()=>({items:pending ? [] : received,title,live}), visibleTokens:peer=>peer.layoutView?.items.filter(o=>o.kind==='token').map(o=>o.name) ?? []};
})();
