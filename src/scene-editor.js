// The desk calls this after its DOM and networking helpers have loaded.
const SceneEditor = (() => {
  const L=SceneLayout, A=SceneAssets;
  const el=name=>document.getElementById('plan-'+name);
  const dialog=()=>document.getElementById('scene-builder');
  let key='main', tool='select', preview=false, previewSheet='', selected=new Set();
  let camera={x:0,y:0,z:1}, drag=null, polygon=[], pingAt=null, pingTimer, ready=false;
  const history=new Map(), pointers=new Map();
  const scope=()=>key;
  const canEdit=()=>!!host && !preview;
  const state=()=>SceneSync.plan(key);
  const items=()=>!host ? SceneSync.view().items : preview ? L.visible(state(),previewSheet,true) : state().items;
  const choice=()=>items().filter(o=>selected.has(o.id));
  const help=text=>{el('help').textContent=text;};
  const safe=fn=>{try { return fn(); } catch(error) { help(error.message); }};
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const short=n=>Math.round(n*100)/100;
  const snap=n=>el('snap').checked ? Math.round(n/10)*10 : Math.round(n);
  const make=(kind,x,y,w,h,extra)=>A.make(kind,x,y,w,h,id,extra);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const options=(node,values,value)=>{node.replaceChildren(...values.map(([k,label])=>new Option(label,k)));node.value=value;};
  function button(label,fn,parent=el('inspect')) {
    const b=document.createElement('button');
    b.type='button'; b.textContent=label; b.onclick=()=>safe(fn); parent.append(b); return b;
  }
  function stack() {
    if (!history.has(key)) history.set(key,{past:[],future:[]});
    return history.get(key);
  }
  function commit(next) {
    if (!canEdit()) return;
    const old=state();
    L.validate(next);
    const h=stack();
    h.past.push(old); if(h.past.length>40) h.past.shift();
    h.future=[];
    SceneSync.save(key,next);
  }
  function undo(back) {
    if (!canEdit()) return;
    const {past,future}=stack(), source=back?past:future;
    if (!source.length) return;
    const prior=source.pop();
    (back?future:past).push(state());
    selected.clear();
    SceneSync.save(key,{...prior,live:state().live});
  }
  function replace(list) {commit({...state(),items:list});}
  function add(list) {
    if(state().items.length+list.length>L.maxItems)throw Error('This layout holds up to 400 objects.');
    selected=new Set(list.map(o=>o.id));
    choose('select');
    replace([...state().items,...list]);
    if(list.length>1){selected.clear();inspect();fit();}
    for(const field of ['asset','actor','template'])el(field).value='';
  }
  function alter(fn) {replace(state().items.map(o=>selected.has(o.id)?fn(o):o));}
  function remove() {
    const keep=items().filter(o=>!selected.has(o.id));selected.clear();replace(keep);
  }
  function duplicate(){if(choice().length)add(choice().map(o=>({...o,id:id(),x:o.x+20,y:o.y+20})));}
  function rotate(){
    const list=choice(); if(!list.length)return;
    const [x,y]=centre(list);
    alter(o=>({...o,x:x-(o.y-y),y:y+(o.x-x),angle:(o.angle+90)%360}));
  }
  function resize(factor) {
    const [x,y]=centre(choice());
    alter(o=>({...o,x:x+(o.x-x)*factor,y:y+(o.y-y)*factor,w:Math.max(1,o.w*factor),h:Math.max(1,o.h*factor),
      ...(o.points ? {points:o.points.map(p=>p.map(n=>n*factor))} : {})}));
  }
  function extent(list) {
    return list.map(L.bounds).reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
  }
  function centre(list){const [x,y,u,v]=extent(list);return [(x+u)/2,(y+v)/2];}
  function fit() {
    const list=items(), b=el('board');
    if (!list.length) camera={x:0,y:0,z:1};
    else {
      const [x,y,u,v]=extent(list);
      camera={x:(x+u)/2,y:(y+v)/2,z:Math.max(.025,Math.min(3,b.clientWidth/(u-x+140),b.clientHeight/(v-y+140)))};
    }
    draw();
  }
  function position(e) {
    const r=el('board').getBoundingClientRect();
    return {x:camera.x+(e.clientX-r.left-r.width/2)/camera.z,y:camera.y+(e.clientY-r.top-r.height/2)/camera.z};
  }
  function zoom(factor,anchor=camera) {
    const z=Math.max(.025,Math.min(6,camera.z*factor)), q=camera.z/z;
    camera={x:anchor.x+(camera.x-anchor.x)*q,y:anchor.y+(camera.y-anchor.y)*q,z};draw();
  }
  const rank={room:0,polygon:0,light:1,wall:2,window:3,door:3,furniture:4,path:5,label:6,token:7,fog:8};
  function shape(o,inline=false) {
    const w=o.w,h=o.h,x=-w/2,y=-h/2;
    const rect=(css,extra='')=>'<rect class="'+css+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" '+extra+'/>';
    const path=d=>'<path d="'+d+'" fill="none"/>';
    const label=(text,dy=5)=>'<text y="'+dy+'">'+esc(text)+'</text>';
    let body='';
    switch(o.kind) {
      case 'room':body=rect('floor')+(o.name?label(o.name,y+20):'');break;
      case 'wall':body=rect('solid');break;
      case 'fog':body=rect('fog')+label('Hidden');break;
      case 'light':body='<circle r="'+w/2+'" class="glow"/><circle r="5" class="lamp"/>';break;
      case 'door':body=rect('cut')+path('M'+x+' 0v-'+w+' A'+w+' '+w+' 0 0 1 '+w/2+' 0')+
        '<path class="leaf" d="M'+x+' 0'+(o.open?'v-'+w:'h'+w)+'"/>';break;
      case 'window':body=rect('cut')+path('M'+x+' -2h'+w+'M'+x+' 2h'+w);break;
      case 'furniture': {
        const art=Object.hasOwn(A.items,o.asset)?A.items[o.asset][3]:A.items.crate[3];
        body='<g class="symbol" transform="translate('+x+' '+y+') scale('+w/100+' '+h/100+')">'+art+'</g>';break;
      }
      case 'label':body=label(o.name);break;
      case 'path':case 'polygon':body='<'+(o.kind==='path'?'polyline':'polygon')+' class="'+(o.kind==='path'?'ink':'floor')+'" points="'+o.points.map(p=>p.join(',')).join(' ')+'"/>';break;
      case 'token': {
        const image=ChroniclePortraits.pick(portraitMap(),o.name,'neutral');
        const src=image && ChroniclePortraits.cached(image);
        if (image && !src) wantImage(image);
        const r=w/2;
        body='<circle class="'+(o.player||o.sheet?'pc':'npc')+'" r="'+r+'"/>'+
          (src && /^data:image\/(png|webp|jpeg);base64,/.test(src)?
            '<image href="'+esc(src)+'" x="'+x+'" y="'+x+'" width="'+w+'" height="'+w+'" clip-path="circle(47%)" preserveAspectRatio="xMidYMid slice"/>':
            label(o.name.slice(0,2).toUpperCase()))+label(o.name,r+16);break;
      }
    }
    const box=!inline && selected.has(o.id)?rect('selection'):'';
    return '<g data-object="'+o.id+'" transform="translate('+o.x+' '+o.y+') rotate('+o.angle+')" opacity="'+(o.hidden ? .45 : 1)+'">'+
      rect('hit')+body+box+'</g>';
  }
  function draw() {
    if(!dialog().open) return;
    const board=el('board'),{x,y,z}=camera,w=board.clientWidth/z,h=board.clientHeight/z;
    if(!w||!h)return;
    board.setAttribute('viewBox',[x-w/2,y-h/2,w,h].join(' '));
    let list=items();
    if(drag?.type==='move')list=list.map(o=>selected.has(o.id)?{...o,x:o.x+drag.dx,y:o.y+drag.dy}:o);
    if(drag?.ghost)list=[...list,drag.ghost];
    let html='<defs><pattern id="plan-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" class="grid"/></pattern>'+
      '<pattern id="plan-hatch" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12L12 0" class="hatch"/></pattern>'+
      '<radialGradient id="plan-light"><stop stop-color="#f8c56d" stop-opacity=".48"/><stop offset="1" stop-color="#f8c56d" stop-opacity="0"/></radialGradient></defs>'+
      '<rect x="'+(x-w/2)+'" y="'+(y-h/2)+'" width="'+w+'" height="'+h+'" fill="url(#plan-grid)"/>';
    html+=[...list].sort((a,b)=>rank[a.kind]-rank[b.kind]).map(o=>shape(o)).join('');
    if(polygon.length)html+='<polyline class="ink" points="'+polygon.map(p=>[p.x,p.y].join(',')).join(' ')+'"/>';
    if(drag?.type==='measure') {
      const {start:a,end:b}=drag;
      html+='<line class="ruler" x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'"/><text x="'+b.x+'" y="'+(b.y-10)+'">'+short(distance(a,b)/40)+' m</text>';
    }
    if(pingAt)html+='<circle class="ping" cx="'+pingAt.x+'" cy="'+pingAt.y+'" r="'+22/z+'"/>';
    board.innerHTML=html;
    el('empty').hidden=!canEdit() || !!list.length || !!polygon.length;
    el('scale').textContent='1 square = 1 m / '+Math.round(z*100)+'%';
  }
  const tools={select:'Select',pan:'Pan',room:'Room',wall:'Wall',door:'Door',window:'Window',polygon:'Polygon',path:'Pen',label:'Text',fog:'Fog',light:'Light',measure:'Measure',ping:'Ping'};
  const tips={select:'Drag to move. Shift selects more. R rotates, Ctrl+D copies, Delete removes.',pan:'Drag to pan. Scroll or pinch to zoom.',polygon:'Click corners. Press Enter or tap Finish to close.',measure:'Drag to measure a distance.',fog:'Drag over objects to keep them off player devices. Delete the mask to reveal them.',door:'Click near a wall to snap a door onto it.',window:'Click near a wall to snap a window onto it.'};
  function choose(next) {
    tool=next;drag=null;polygon=[];
    el('board').dataset.tool=next;
    for(const b of el('tools').children)b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
    help(preview?'Preview only. Choose a character to check their view.':!canEdit() && next==='select'?'Select an object to inspect it. Drag your token if allowed.':
      tips[next] || (['room','wall','path'].includes(next)?'Drag on the grid to draw.':'Click the plan to place '+next+'.'));
    inspect();draw();
  }
  function inspect(){
    const box=el('inspect'), list=choice(), o=list[0];
    box.replaceChildren();box.hidden=!o && tool!=='polygon';
    if(tool==='polygon'){button('Finish',finishPolygon);button('Cancel',()=>choose('select'));return;}
    if(!o)return;
    const heading=document.createElement('strong');
    heading.textContent=list.length>1?list.length+' selected':(o.name||o.asset||o.kind)+' / '+short(o.w/40)+' m';
    box.append(heading);
    if(!canEdit()) {
      if(!host)button('Ask to inspect',()=>{SceneSync.request('layout-inspect',{object:o.id});help('Request sent.');});
      return;
    }
    if(list.length===1 && o.kind==='light')heading.textContent='Light / radius '+short(o.w/80)+' m';
    button('Rotate',rotate);button('Smaller',()=>resize(.85));button('Larger',()=>resize(1/.85));
    button('Copy',duplicate);
    button(o.kind==='light'?(o.hidden?'Switch on':'Switch off'):o.hidden?'Reveal':'Hide',()=>alter(t=>({...t,hidden:!o.hidden})));
    if(list.length===1 && ['label','room','token','furniture'].includes(o.kind))button('Rename',()=>{
      const name=el('label').value.trim();if(!name)throw Error('Enter a name in the label field first.');
      alter(t=>({...t,name}));
    });
    if(o.kind==='token' && o.sheet)button(o.move?'Lock token':'Allow movement',()=>alter(t=>t.sheet?{...t,move:!o.move}:t));
    if(o.kind==='door')button(o.open?'Close door':'Open door',()=>alter(t=>({...t,open:!o.open})));
    button('Delete',remove);
  }
  function chooseScope(next){
    key=next;preview=false;selected.clear();drag=null;polygon=[];tool='select';
    refresh(true);choose('select');
  }
  function renderChat() {
    const panel=el('chat');
    if(!panel)return;
    const room=host ? selectedRoom() : null;
    const frame=host ? SceneSync.plan(room?.id ?? 'main') : SceneSync.view();
    const svg=el('inline');
    panel.hidden=!frame.live;
    if(panel.hidden){
      svg.replaceChildren();
      el('caption').textContent='';
      panel.open=true;
      return;
    }
    el('caption').textContent=host ? room?.name ?? 'Main table' : frame.title;
    // Guests already receive only their own field of view.
    const list=host ? L.visible(frame,'') : frame.items;
    svg.style.display=list.length?'block':'none';
    el('unseen').hidden=!!list.length;
    if(!list.length){svg.replaceChildren();return;}
    const [left,top,right,bottom]=extent(list);
    svg.setAttribute('viewBox',[left-36,top-36,right-left+72,bottom-top+72].join(' '));
    svg.innerHTML='<defs><radialGradient id="chat-light"><stop stop-color="#f8c56d" stop-opacity=".48"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>'+
      [...list].sort((a,b)=>rank[a.kind]-rank[b.kind]).map(o=>shape(o,true)).join('');
  }
  function refresh(refit=false) {
    renderChat();
    if(!ready || !dialog().open)return;
    if(host && key!=='main' && !sceneRooms().some(r=>r.id===key))return chooseScope('main');
    const remote=SceneSync.view();
    if(!host && !remote.live){dialog().close();return;}
    const actors=host ? tableSheets() : [];
    const scopePicker=el('scope');
    if(host){
      if(preview)options(scopePicker,[['','Unassigned player'],...actors.map(s=>[s.id,s.name])],previewSheet);
      else options(scopePicker,[['main','Main table'],...sceneRooms().map(r=>[r.id,r.name])],key);
      const n=[...new Set([...npcNames(),...ChronicleNpcs.list(host).map(n=>n.name)])];
      const current=el('actor').value;
      options(el('actor'),[['','Place token...'],['custom','Custom token'],...actors.map(s=>['pc:'+s.id,s.name]),...n.map(name=>['npc:'+name,name])],current);
      el('live').textContent=state().live?'Stop sharing':'Share in chat';
      el('preview').textContent=preview?'Edit':'Preview';
      el('sight').checked=state().sight;
      el('undo').disabled=!stack().past.length;el('redo').disabled=!stack().future.length;
    }
    scopePicker.hidden=!host;
    dialog().dataset.role=canEdit()?'edit':'view';
    el('preview').hidden=!host;
    el('state').textContent=host?(preview?'Player preview':state().live?'Live':'Draft'):remote.title;
    el('state').dataset.live=String(host?state().live:remote.live);
    for(const b of el('tools').children)b.hidden=!canEdit()&&!['select','pan','ping','measure'].includes(b.dataset.tool);
    if(!host && refit){selected.clear();drag=null;pingAt=null;}
    if(!canEdit() && !items().length)help('No objects visible yet. Check token vision or ask the Storyteller.');
    inspect();if(refit)fit();else draw();
  }
  function place(p){
    const x=snap(p.x),y=snap(p.y);
    if(tool==='template') return add(A.build(el('template').value,x,y,id));
    if(tool==='furniture')return add([A.place(el('asset').value,x,y,id)]);
    if(tool==='token'){
      const value=el('actor').value, sheet=value.startsWith('pc:')?value.slice(3):null;
      const name=sheet?tableSheets().find(s=>s.id===sheet)?.name:value==='custom'?el('label').value.trim():value.slice(4);
      if(!name)throw Error('Choose a character or enter a custom token name.');
      return add([make('token',x,y,40,40,{name,...(sheet?{sheet,move:true}:{})})]);
    }
    if(tool==='label'){
      const name=el('label').value.trim();
      if(!name)throw Error('Enter label text first.');
      return add([make('label',x,y,Math.max(50,name.length*8),24,{name})]);
    }
    if(tool==='light')return add([make('light',x,y,240,240)]);
    if(tool==='door'||tool==='window'){
      let best={x,y,angle:0,d:24};
      function edge(a,b) {
        const u=b.x-a.x,v=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*u+(p.y-a.y)*v)/(u*u+v*v)));
        const point={x:a.x+t*u,y:a.y+t*v},d=distance(p,point);
        if(d<best.d)best={...point,d,angle:Math.atan2(v,u)*180/Math.PI};
      }
      for(const o of items().filter(t=>['room','wall'].includes(t.kind))){
        const a=o.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
        const xy=(u,v)=>({x:o.x+u*c-v*s,y:o.y+u*s+v*c});
        const w=o.w/2,h=o.h/2;
        if(o.kind==='wall')edge(xy(-w,0),xy(w,0));
        else {const pts=[xy(-w,-h),xy(w,-h),xy(w,h),xy(-w,h)];pts.forEach((v,i)=>edge(v,pts[(i+1)%4]));}
      }
      add([make(tool,best.x,best.y,tool==='door'?40:64,8,{angle:best.angle})]);
    }
  }
  function poly(kind,list) {
    const xs=list.map(p=>p.x),ys=list.map(p=>p.y);
    const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
    return make(kind,x,y,Math.max(1,Math.max(...xs)-Math.min(...xs)),Math.max(1,Math.max(...ys)-Math.min(...ys)),{points:list.map(p=>[p.x-x,p.y-y])});
  }
  function finishPolygon(){if(polygon.length<3)throw Error('Choose at least three corners.');add([poly('polygon',polygon)]);}
  function down(e) {
    if(e.button>1)return;
    e.preventDefault();
    el('board').setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size>1){drag={type:'pinch',span:distance(...pointers.values())};return;}
    const p=position(e), start={x:snap(p.x),y:snap(p.y)};
    if(e.button===1||tool==='pan'){drag={type:'pan',x:e.clientX,y:e.clientY};return;}
    if(tool==='ping'){
      if(preview)ping(p.x,p.y);
      else if(host)SceneSync.emitPing(key,p.x,p.y);
      else SceneSync.request('layout-ping',p);
      return;
    }
    if(tool==='measure'){drag={type:'measure',start:p,end:p};return;}
    if(tool==='select'){
      const object=e.target.closest('[data-object]')?.dataset.object;
      const o=items().find(t=>t.id===object);
      if(!o){selected.clear();drag={type:'pan',x:e.clientX,y:e.clientY};}
      else {
        if(e.shiftKey && canEdit()){if(selected.has(o.id))selected.delete(o.id);else selected.add(o.id);}
        else if(!selected.has(o.id))selected=new Set([o.id]);
        if(selected.has(o.id)&&(canEdit()||(!host&&o.move)))drag={type:'move',start:p,dx:0,dy:0};
      }
      inspect();draw();return;
    }
    if(!canEdit())return;
    if(tool==='polygon'){
      if(polygon.length>=3&&distance(start,polygon[0])<8)return finishPolygon();
      if(polygon.length<200)polygon.push(start);draw();return;
    }
    if(['room','wall','fog','path'].includes(tool)){drag={type:tool,start,list:[start]};return;}
    drag={type:'place',start:p};
  }
  function move(e) {
    if(!pointers.has(e.pointerId))return;
    const prev=pointers.get(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(!drag)return;
    const p=position(e),d=drag;
    if(d.type==='pinch'){
      if(pointers.size===2){const span=distance(...pointers.values());if(span&&d.span)zoom(span/d.span,p);d.span=span;}
      return;
    }
    if(d.type==='pan'){camera.x-=(e.clientX-prev.x)/camera.z;camera.y-=(e.clientY-prev.y)/camera.z;draw();return;}
    if(d.type==='measure'){d.end=p;help(short(distance(p,d.start)/40)+' m');draw();return;}
    if(d.type==='place')return;
    const dx=snap(p.x-d.start.x),dy=snap(p.y-d.start.y);
    if(d.type==='move'){d.dx=dx;d.dy=dy;}
    else if(d.type==='path'){
      if(d.list.length<200 && distance(p,d.list.at(-1))>4)d.list.push(p);
      if(d.list.length>1)d.ghost=poly('path',d.list);
    }else{
      const x=d.start.x+dx/2,y=d.start.y+dy/2;
      if(d.type==='wall')d.ghost=make('wall',x,y,Math.hypot(dx,dy),7,{angle:Math.atan2(dy,dx)*180/Math.PI});
      else d.ghost=make(d.type,x,y,Math.abs(dx),Math.abs(dy));
      help(short(d.ghost.w/40)+' m x '+short(d.ghost.h/40)+' m');
    }
    draw();
  }
  function up(e) {
    if(!pointers.delete(e.pointerId))return;
    const d=drag;drag=null;
    if(!d)return;
    if(d.type==='place' && canEdit())place(d.start);
    else if(d.type==='move' && (d.dx||d.dy)){
      if(canEdit())alter(o=>({...o,x:o.x+d.dx,y:o.y+d.dy}));
      else if(!host){
        const o=choice()[0];
        if(o?.move)SceneSync.request('layout-move',{object:o.id,x:o.x+d.dx,y:o.y+d.dy});
      }
    }else if(d.ghost && d.ghost.w>=1 && d.ghost.h>=1 && canEdit()) add([d.ghost]);
    draw();
  }
  function ping(x,y){
    if(!L.num(x)||!L.num(y))return;
    if(!dialog().open)notify('Ping on the scene layout.');
    if(dialog().open && (Math.abs(x-camera.x)*camera.z>el('board').clientWidth/2 || Math.abs(y-camera.y)*camera.z>el('board').clientHeight/2))camera={x,y,z:camera.z};
    pingAt={x,y};draw();clearTimeout(pingTimer);pingTimer=setTimeout(()=>{pingAt=null;draw();},2200);
  }
  function bind(){
    if(ready)return;
    ready=true;
    for(const [kind,label] of Object.entries(tools)){
      const b=button(label,()=>choose(kind),el('tools'));b.dataset.tool=kind;
    }
    options(el('template'),[['','Place room...'],...Object.keys(A.templates).map(n=>[n,n])],'');
    options(el('asset'),[['','Place object...'],...Object.entries(A.items).map(([k,[name]])=>[k,name])],'');
    for(const [field,next] of [['template','template'],['asset','furniture'],['actor','token']]){
      el(field).onchange=()=>{if(el(field).value)choose(next);};
    }
    el('label').oninput=()=>{if(tool!=='token'&&!choice().length)choose('label');};
    el('scope').onchange=()=>{if(preview){previewSheet=el('scope').value;selected.clear();refresh(true);}else chooseScope(el('scope').value);};
    el('preview').onclick=()=>{
      if(!host)return;
      preview=!preview;
      previewSheet=host.seats.find(s=>!s.banned && (roomOf(s.id)?.id??'main')===key)?.sheetId || tableSheets()[0]?.id || '';
      selected.clear();choose('select');refresh(true);
    };
    el('live').onclick=()=>safe(()=>{
      if(!canEdit())return;
      SceneSync.save(key,{...state(),live:!state().live});
      help(state().live?'Changes are now shared with this room.':'Hidden from players. Continue editing in draft.');
    });
    el('sight').onchange=()=>safe(()=>commit({...state(),sight:el('sight').checked}));
    el('close').onclick=()=>dialog().close();
    el('fit').onclick=fit; el('in').onclick=()=>zoom(1.25);el('out').onclick=()=>zoom(.8);
    el('theme').onchange=()=>{dialog().dataset.theme=el('theme').value;};
    el('undo').onclick=()=>undo(true); el('redo').onclick=()=>undo(false);
    el('clear').onclick=()=>{if(canEdit()&&confirm('Clear this layout? You can undo it.')){selected.clear();replace([]);}};
    el('export').onclick=()=>{
      if(!canEdit())return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify({format:'scene-layout-1',...state(),live:false},null,2)],{type:'application/json'}));
      link.download='scene-layout.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    el('import').onclick=()=>el('file').click();
    el('file').onchange=async()=>{
      const file=el('file').files[0], table=host?.id, room=key;el('file').value='';
      if(!file||!canEdit())return;
      try{
        if(file.size>1000000)throw Error('Choose a layout smaller than 1 MB.');
        const layout=JSON.parse(await file.text());
        if(!canEdit()||host.id!==table||key!==room)return;
        if(layout.format!=='scene-layout-1')throw Error('Choose an exported ChronicleDesk scene.');
        const next=L.validate({live:false,sight:layout.sight,items:layout.items});
        if(items().length&&!confirm('Replace this layout with an imported draft?'))return;
        selected.clear();commit(next);fit();help('Imported as a draft. Check token permissions before sharing.');
      }catch(error){help(error.message);}
    };
    const board=el('board');
    board.onpointerdown=e=>safe(()=>down(e));
    board.onpointermove=e=>safe(()=>move(e));
    board.onpointerup=e=>safe(()=>up(e));
    board.onpointercancel=()=>{drag=null;pointers.clear();draw();};
    board.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.12:1/1.12,position(e));},{passive:false});
    dialog().addEventListener('keydown',e=>{
      e.stopPropagation();
      if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||!canEdit())return;
      const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
      const fn=ctrl&&k==='z'?()=>undo(!e.shiftKey):ctrl&&k==='y'?()=>undo(false):ctrl&&k==='d'?duplicate:
        k==='delete'||k==='backspace'?remove:k==='r'&&!ctrl?rotate:k==='enter'&&tool==='polygon'?finishPolygon:
        k==='escape'&&(drag||tool!=='select'||selected.size)?()=>{selected.clear();choose('select');}:null;
      if(fn){e.preventDefault();safe(fn);}
    });
    if(typeof ResizeObserver==='function')new ResizeObserver(()=>draw()).observe(board);
    dialog().addEventListener('close',()=>{drag=null;polygon=[];pointers.clear();pingAt=null;});
  }
  function open(){
    bind();
    if(!host&&!SceneSync.view().live)return;
    dialog().showModal();
    chooseScope(host?selectedRoom()?.id??'main':'main');
    if(!host)help(items().length?'Pan the plan, inspect nearby objects or move your unlocked token.':'No objects visible yet. Ask the Storyteller to place your token.');
  }
  function reset(){
    if(el('chat')){el('chat').hidden=true;el('inline').replaceChildren();el('chat').open=true;}
    if(ready&&dialog().open)dialog().close();
    history.clear();selected.clear();key='main';preview=false;previewSheet='';drag=null;polygon=[];
  }
  return {open,reset,scope,refresh,ping,invalidate:k=>history.delete(k)};
})();
document.getElementById('scene-open').onclick=SceneEditor.open;
