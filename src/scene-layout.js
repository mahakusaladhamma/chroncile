// Coordinates are in plan units (40 per metre). Only the host stores full plans.
const SceneLayout = (() => {
  const scale = 40, maxItems = 400;
  const empty = () => ({ items: [], live: false, sight: false });
  const kinds = new Set(['room','wall','door','window','furniture','label','token','fog','path','polygon','light']);
  const num = n => Number.isFinite(n) && Math.abs(n) <= 50000;
  const point = p => Array.isArray(p) && p.length === 2 && p.every(num);
  const key = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s);
  function validate(plan) {
    if (!plan || !Array.isArray(plan.items) || plan.items.length > maxItems || typeof plan.live !== 'boolean' ||
        typeof plan.sight !== 'boolean' || JSON.stringify(plan).length > 250000) throw Error('Invalid plan or too many objects (400 maximum).');
    const ids = new Set();
    for (const o of plan.items) {
      if (!o || !key(o.id) || ids.has(o.id) || !kinds.has(o.kind) || ![o.x,o.y,o.w,o.h,o.angle].every(num) ||
          o.w < 1 || o.h < 1 || typeof o.name !== 'string' || o.name.length > 80 ||
          (o.sheet !== undefined && !key(o.sheet)) || (o.asset !== undefined && !key(o.asset)) ||
          ['hidden','move','open'].some(k => o[k] !== undefined && typeof o[k] !== 'boolean') ||
          (['polygon','path'].includes(o.kind) && (!Array.isArray(o.points) || o.points.length > 200 ||
           o.points.length < (o.kind === 'polygon' ? 3 : 2) || !o.points.every(point)))) throw Error('Invalid layout object.');
      ids.add(o.id);
    }
    return plan;
  }
  function validatePlans(plans) {
    if (!plans || typeof plans !== 'object' || Array.isArray(plans) || Object.keys(plans).length > 21) throw Error('Invalid layout collection.');
    for (const [k,v] of Object.entries(plans)) {
      if (k !== 'main' && !/^[a-f0-9-]{36}$/.test(k)) throw Error('Invalid layout room.');
      validate(v);
    }
  }
  function bounds(o) {
    const a = o.angle*Math.PI/180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const dx = (o.w*c+o.h*s)/2, dy = (o.h*c+o.w*s)/2;
    return [o.x-dx,o.y-dy,o.x+dx,o.y+dy];
  }
  const intersects = (a,b) => a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1];
  function local(o,x,y) {
    const a = -o.angle*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
    return [(x-o.x)*c-(y-o.y)*s,(x-o.x)*s+(y-o.y)*c];
  }
  function blocks(w,a,b) {
    const [x,y] = local(w,a.x,a.y), [u,v] = local(w,b.x,b.y);
    return (y<0)!==(v<0) && Math.abs(x+(u-x)*y/(y-v)) <= w.w/2;
  }
  function roomEdges(o) {
    const a=o.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const edge=(x,y,w,rotation)=>({x:o.x+c*x-s*y,y:o.y+s*x+c*y,w,angle:o.angle+rotation});
    return [edge(0,-o.h/2,o.w,0),edge(0,o.h/2,o.w,0),edge(-o.w/2,0,o.h,90),edge(o.w/2,0,o.h,90)];
  }
  function barriers(clear) {
    const walls=clear.filter(o=>o.kind==='wall' || (o.kind==='door' && !o.open));
    for (const room of clear.filter(o=>o.kind==='room')) walls.push(...roomEdges(room));
    const openings=clear.filter(o=>o.kind==='window'||(o.kind==='door'&&o.open));
    return (a,b,walking=false)=>walls.some(w=>blocks(w,a,b) && !openings.some(d=>
      (!walking || d.kind==='door') && blocks(d,a,b) && Math.abs(local(w,d.x,d.y)[1])<8 &&
      Math.abs(Math.sin((w.angle-d.angle)*Math.PI/180))<.01));
  }
  // Fogged objects and secrets are excluded before diffing. An open door
  // cuts a passage in a wall where the ray intersects the doorway.
  function visible(plan,sheet,preview=false) {
    if (!plan.live && !preview) return [];
    const items = plan.items.filter(o => !o.hidden);
    const fog = items.filter(o => o.kind === 'fog').map(bounds);
    const clear = items.filter(o => o.kind !== 'fog' && !fog.some(b => intersects(bounds(o),b)));
    const eyes = clear.filter(o => o.kind === 'token' && o.sheet && o.sheet === sheet);
    const blocked = barriers(clear);
    const lights = clear.filter(o => o.kind === 'light');
    const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
    const seen = o => !plan.sight || ['room','wall','door','window','polygon','light'].includes(o.kind) ||
      eyes.some(eye => (distance(eye,o) <= 240 || lights.some(l => distance(l,o)<=l.w/2)) &&
        !blocked(eye,o));
    return clear.filter(seen).map(o => {
      const {id,kind,name,x,y,w,h,angle} = o;
      const view = {id,kind,name,x,y,w,h,angle};
      if (kind === 'furniture') view.asset = o.asset;
      if (kind === 'polygon' || kind === 'path') view.points = o.points;
      if (kind === 'door') view.open = !!o.open;
      if (kind === 'token') {
        view.player = !!o.sheet;
        view.move = !!(sheet && o.sheet === sheet && o.move);
      }
      return view;
    });
  }
  function move(plan,sheet,id,x,y) {
    if (!num(x) || !num(y) || !visible(plan,sheet).some(o => o.id === id && o.move)) return null;
    if (plan.sight && barriers(plan.items.filter(o=>!o.hidden))(plan.items.find(o=>o.id===id),{x,y},true)) return null;
    const next = {...plan,items:plan.items.map(o => o.id === id ? {...o,x,y} : o)};
    return visible(next,sheet).some(o => o.id === id) ? next : null;
  }
  function delta(before,after) {
    const old = new Map(before.map(o=>[o.id,JSON.stringify(o)]));
    const set = after.filter(o=>old.get(o.id)!==JSON.stringify(o));
    const ids = after.map(o=>o.id);
    const order = ids.length !== before.length || ids.some((id,i)=>before[i]?.id!==id);
    return {set,...(order ? {ids} : {})};
  }
  function apply(before,diff) {
    const byId = new Map(before.map(o=>[o.id,o]));
    for (const o of diff.set) byId.set(o.id,o);
    const items = (diff.ids ?? before.map(o=>o.id)).map(id=>byId.get(id));
    return validate({...empty(),items}).items;
  }
  return {scale,empty,validate,validatePlans,bounds,intersects,visible,move,delta,apply,num};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SceneLayout;
