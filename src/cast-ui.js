// The desk supplies the active table, its existing editors, portrait renderer and journal.
const CastUI = (() => {
  const C = ChronicleCast, N = ChronicleNpcs, L = ChronicleLore;
  const el = (tag, text = '', cls = '') => element(tag, text, cls);
  const btn = (label, action, cls = 'ghost small') => playerButton(label, action, cls);
  const show = (name, yes) => { $(name).hidden = !yes; };
  const full = () => !!host && viewer === 'st';
  const person = ref => ref?.startsWith('npc:') ? N.byId(host, ref.slice(4)) : null;
  const names = () => [...new Set([...(host?.cast?.groups ?? []).map(g => g.name),
    ...N.list(host).flatMap(C.affiliations)])].sort((a, b) => a.localeCompare(b));
  const select = (pairs, value) => {
    const input = el('select');
    fillSelect(input, pairs, value);
    return input;
  };
  const field = (parent, title, input) => {
    const label = el('label', title);
    label.append(input);
    parent.append(label);
    return input;
  };
  const input = (value, maxLength = 48, type = 'text') => {
    const control = el(type === 'area' ? 'textarea' : 'input');
    if (type !== 'area') control.type = type;
    Object.assign(control, { maxLength, value: value ?? '' });
    return control;
  };
  const pick = (pairs, values = []) => {
    const control = select(pairs, '');
    control.multiple = true;
    control.size = Math.min(5, pairs.length);
    for (const opt of control.options) opt.selected = values.includes(opt.value);
    return control;
  };
  const selected = control => [...control.selectedOptions].map(opt => opt.value);
  const blocks = [
    ['Identity & affiliations', { kind: 'Type', age: 'Age / apparent age', pronouns: 'Pronouns', rank: 'Position', groups: 'Other groups (comma separated)', clan: 'Clan', generation: 'Generation', sire: 'Sire', embrace: 'Embrace', background: 'Background' }],
    ['Personality & agenda', { nature: 'Nature', demeanor: 'Demeanor', manner: 'Mannerisms & fears', goal: 'Current goal', next: 'Next action', due: 'Deadline / trigger', obstacles: 'Obstacles', activity: 'Last activity' }],
    ['Resources & history', { pools: 'Quick pools & specialties', assets: 'Assets & influence', history: 'History' }],
    ['Visibility & encounters', { alias: 'Display name (defaults to real name)', publicNote: 'Shared description', knownTo: 'Known by', met: 'Met in person by' }]
  ];
  function profile(npc) {
    const root = $('net-profile'), p = npc?.profile ?? {};
    $('net-factions').replaceChildren(...names().map(name => new Option(name)));
    root.replaceChildren();
    for (const [title, fields] of blocks) {
      const group = el('details'), body = el('div', '', 'net-pair');
      group.append(el('summary', title), body);
      if ('met' in fields) body.append(el('p', 'Only the display name and shared description are revealed. Meeting someone also reveals them. Choose the party for all player characters. Hold Ctrl or ⌘ for multiple people.', 'hint npc-wide'));
      for (const [name, label] of Object.entries(fields)) {
        const max = N.profileFields[name];
        const control = name === 'kind' ? select(Object.entries(N.kinds), p.kind || '') :
          ['knownTo','met'].includes(name) ? pick(loreRefs().filter(([ref]) => ref !== 'npc:' + npc?.id), p[name]) :
          input(p[name], max, max > 240 ? 'area' : 'text');
        control.dataset.profile = name;
        field(body, label, control);
      }
      root.append(group);
    }
  }
  function readProfile() {
    return Object.fromEntries([...$('net-profile').querySelectorAll('[data-profile]')].map(control =>
      [control.dataset.profile, control.multiple ? selected(control) : control.value]));
  }
  let viewer, picked, view, board, activeNodes, activeLinks, transform, lastTable, drag, suppressClick, faces = false;
  function open(name) {
    if (!host && !guest?.castView) return;
    $('table-more').hidePopover?.();
    viewer = host ? 'st' : 'player';
    const npc = host && name && N.find(host, name);
    picked = npc ? 'npc:' + npc.id : null;
    $('net-feedback').textContent = $('net-search').value = '';
    $('net-mode').value = 'map';
    $('net-filter').value = '';
    if (lastTable !== host?.id) faces = false;
    lastTable = host?.id;
    if (!$('cast-dialog').open) $('cast-dialog').showModal();
    render(true);
    $('cast-dialog').scrollTop = 0;
  }
  function render(reset = false) {
    if (!$('cast-dialog').open) return;
    if (!host && !guest?.castView) { $('cast-dialog').close(); return; }
    const actor = host && (activeCharacter() || tableSheets()[0]);
    const refs = host ? loreRefs() : [];
    if (host && viewer !== 'st' && !refs.some(([ref]) => ref === viewer)) viewer = 'st';
    const st = full();
    view = host ? C.project(host, viewer, actor ? 'sheet:' + actor.id : '') : guest.castView;
    show('net-view', !!host);
    if (host) fillSelect($('net-view'), [['st', 'Storyteller'], ...refs.map(([ref,name]) => [ref, ref === 'party' ? 'Party knowledge' : (ref.startsWith('npc:') ? 'NPC · ' : 'PC · ') + name])], viewer);
    for (const name of ['net-manage','net-add','net-group','net-reset','net-faces']) show(name, st);
    $('net-kicker').textContent = st ? 'Storyteller  /  Cast' : 'Known connections';
    $('net-faces').setAttribute('aria-pressed', String(faces));
    const filters = [['', 'Everyone'], ['met', 'Met'], ['unknown', 'Not met']];
    if (st) filters.push(['scene', 'In scene'], ['key', 'Key NPCs'], ['open', 'Open favours'], ...Object.entries(N.kinds).filter(([k]) => k).map(([k,v]) => ['type:' + k, v]),
      ...Object.entries(N.statuses).map(([k,v]) => ['status:' + k,v]), ...names().map(n => ['group:' + n,n]));
    const filter = $('net-filter').value || '';
    fillSelect($('net-filter'), filters, filter);
    const query = N.key($('net-search').value);
    const visible = view.nodes.filter(n => {
      const npc = st && person(n.ref);
      if (query && !(npc ? N.matches(npc, query) : N.key([n.name,n.role,n.group].join(' ')).includes(query))) return false;
      if (!filter) return true;
      if (filter === 'met' || filter === 'unknown') return n.kind !== 'pc' && (filter === 'met') === !!n.met;
      if (filter === 'open') return !!L.openCommitments(host, n.ref).length;
      return npc && (filter === 'scene' && inScene(n.name) || filter === 'key' && npc.central ||
        filter === 'type:' + n.kind || filter === 'status:' + n.status || C.affiliations(npc).some(group => filter === 'group:' + group));
    });
    board = C.layout(visible, st ? host.cast : undefined, window.innerWidth < 850);
    activeNodes = new Map(board.nodes.map(n => [n.ref, n]));
    activeLinks = view.links.filter(edge => activeNodes.has(edge.from) && activeNodes.has(edge.to));
    if (!activeNodes.has(picked)) picked = (board.nodes.find(n => n.primary) || board.nodes[0])?.ref;
    const map = $('net-mode').value === 'map';
    show('net-map', map);
    show('net-key', map && st);
    $('net-body').classList.toggle('net-compact', !map);
    $('net-count').textContent = 'People · ' + visible.length + (visible.length < view.nodes.length ? ' of ' + view.nodes.length : '');
    if (map) {
      draw();
      if (reset || !transform) {
        fit();
        if (window.innerWidth < 850 && transform.scale < .75) {
          if (board.nodes.some(n => n.primary)) center(undefined, .68);
          else zoom(.8/transform.scale);
        }
      }
      else position();
    }
    directory();
    inspect();
  }
  function choose(ref, focus = false) {
    if (!activeNodes.has(ref)) {
      $('net-search').value = $('net-filter').value = '';
      render(true);
    }
    if (!activeNodes.has(ref)) return;
    picked = ref;
    if (!$('net-map').hidden) {
      highlight();
      if (focus) { center(); $('net-map').scrollIntoView({block:'nearest'}); }
    }
    for (const item of $('net-list').querySelectorAll('[data-person]')) item.setAttribute('aria-pressed', String(item.dataset.person === ref));
    inspect();
    if (window.innerWidth < 850 && !focus) $('net-info').scrollIntoView({ block: 'nearest' });
  }
  function directory() {
    const root = $('net-list'), table = $('net-mode').value === 'table';
    root.className = table ? 'net-table' : 'net-grid';
    root.replaceChildren();
    const groups = new Map();
    for (const n of [...board.nodes].sort((a,b) => Number(!!b.primary) - Number(!!a.primary))) {
      const name = n.group || 'Characters';
      let card = groups.get(name);
      if (!card) {
        card = el('section');
        card.style.setProperty('--tone', n.color);
        card.append(el('h4',name));
        groups.set(name, card);
        root.append(card);
      }
      const row = btn('', () => choose(n.ref, true), 'net-row');
      row.dataset.person = n.ref;
      row.setAttribute('aria-pressed', String(n.ref === picked));
      row.append(el('strong', n.name + (n.status === 'dead' ? ' †' : '')), el('small', n.role || (n.kind === 'pc' ? 'Character' : N.kinds[n.kind])));
      if (table) row.append(el('span', n.group), el('span', N.statuses[n.status] || ''), el('span', full() ? person(n.ref)?.place : ''));
      card.append(row);
    }
    if (!board.nodes.length) root.append(el('p', 'No people in this view.', 'hint'));
  }
  const svg = (tag, attrs = {}) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  function draw() {
    const plane = $('net-plane');
    plane.replaceChildren();
    show('net-empty', !board.nodes.length);
    $('net-empty').textContent = view.nodes.length ? 'No people match this filter.' : full() ? 'Add your first NPC or open Directory to bring in people you have met.' : 'No people have been revealed yet.';
    for (const g of board.groups) {
      const box = el('div','','net-cluster');
      box.dataset.drag = g.ref;
      box.style.setProperty('--tone',g.color);
      Object.assign(box.style, { width:g.width+'px', height:g.height+'px' });
      box.append(el('strong',g.name));
      g.dom = box;
      plane.append(box);
    }
    const lines = svg('svg', { 'aria-hidden': 'true', width: 1, height: 1 });
    plane.append(lines);
    const pairs = new Map();
    for (const edge of activeLinks) {
      const key = [edge.from,edge.to].sort().join('|');
      if (!pairs.has(key)) pairs.set(key,[]);
      pairs.get(key).push(edge);
    }
    for (const siblings of pairs.values()) siblings.forEach((edge,i) => {
      const group = svg('g', { class: 'net-edge ' + (edge.style || 'normal') });
      const line = svg('path'), arrow = svg('polygon'), label = svg('text', { 'text-anchor': 'middle' });
      label.textContent = edge.label.length > 27 ? edge.label.slice(0,26) + '…' : edge.label;
      group.append(line,arrow,label);
      lines.append(group);
      Object.assign(edge, { group, line, arrow, labelEl: label, offset: (i - (siblings.length - 1)/2) * 42 * (edge.from < edge.to ? 1 : -1) });
    });
    for (const n of board.nodes) {
      const node = btn('', () => choose(n.ref), 'net-node');
      node.dataset.drag = n.ref;
      node.dataset.kind = n.kind;
      node.classList.toggle('net-primary', !!n.primary);
      node.classList.toggle('net-unmet', !n.met && n.kind !== 'pc');
      node.style.setProperty('--tone', n.color);
      node.title = [n.name, n.role].filter(Boolean).join(' · ');
      const icon = el('span','','net-icon');
      if (faces && full() && ChroniclePortraits.pick(host.portraits, n.name, 'neutral')) avatarInto(icon, n.name);
      node.append(icon,el('span', n.name + (n.status === 'dead' ? ' †' : ''), 'net-name'));
      node.onfocus = () => { if (node.matches(':focus-visible')) center(n); };
      n.dom = node;
      plane.append(node);
    }
    geometry();
    highlight();
  }
  function geometry() {
    for (const item of [...board.groups, ...board.nodes]) {
      item.dom.style.left = item.x + 'px';
      item.dom.style.top = item.y + 'px';
    }
    for (const e of activeLinks) {
      const a = activeNodes.get(e.from), b = activeNodes.get(e.to);
      const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy) || 1;
      const mx = (a.x+b.x)/2 - dy*e.offset/length, my = (a.y+b.y)/2 + dx*e.offset/length;
      const angle = Math.atan2(b.y-my,b.x-mx), ux = Math.cos(angle), uy = Math.sin(angle);
      const radius = b.primary ? 24 : 17;
      const x = b.x-radius*ux, y = b.y-radius*uy;
      e.line.setAttribute('d', 'M'+a.x+' '+a.y+' Q'+mx+' '+my+' '+x+' '+y);
      e.arrow.setAttribute('points', [x,y,x-9*ux-4*uy,y-9*uy+4*ux,x-9*ux+4*uy,y-9*uy-4*ux].join(' '));
      e.labelEl.setAttribute('x',(a.x+2*mx+b.x)/4);
      e.labelEl.setAttribute('y',(a.y+2*my+b.y)/4-4);
    }
  }
  function highlight() {
    const near = new Set([picked]);
    for (const edge of activeLinks) {
      const on = edge.from === picked || edge.to === picked;
      edge.group.classList.toggle('lit',on);
      if (on) { near.add(edge.from); near.add(edge.to); edge.group.parentNode.append(edge.group); }
    }
    for (const n of board.nodes) {
      n.dom.setAttribute('aria-pressed', String(n.ref === picked));
      n.dom.classList.toggle('far', near.size > 1 && !near.has(n.ref));
    }
  }
  function position() {
    const { x, y, scale } = transform;
    $('net-plane').style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
  }
  function fit() {
    const frame = $('net-window');
    const boxes = [...board.groups.map(g => [g.x,g.y,g.x+g.width,g.y+g.height]), ...board.nodes.map(n => [n.x-70,n.y-30,n.x+70,n.y+55])];
    if (!boxes.length) boxes.push([0,0,1,1]);
    const [left,top,right,bottom] = [0,1,2,3].map(i => (i < 2 ? Math.min : Math.max)(...boxes.map(box => box[i])));
    const scale = Math.max(.12, Math.min(1.25, (frame.clientWidth-28)/(right-left), (frame.clientHeight-64)/(bottom-top)));
    transform = { x: (frame.clientWidth-(left+right)*scale)/2, y: (frame.clientHeight-32-(top+bottom)*scale)/2, scale };
    position();
  }
  function center(n = activeNodes.get(picked), minScale = 1) {
    if (!n || $('net-map').hidden) return;
    const frame = $('net-window'), scale = Math.max(minScale, transform.scale);
    transform = { scale, x:frame.clientWidth/2-n.x*scale, y:frame.clientHeight/2-n.y*scale };
    position();
  }
  function zoom(factor, x = $('net-window').clientWidth/2, y = $('net-window').clientHeight/2) {
    const scale = Math.min(3, Math.max(.08, transform.scale*factor));
    const r = scale/transform.scale;
    transform = { scale, x:x-(x-transform.x)*r, y:y-(y-transform.y)*r };
    position();
  }
  const touches = new Map();
  let pinch;
  function down(event) {
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, event);
      if (touches.size > 1) {
        $('net-window').setPointerCapture(event.pointerId);
        const [a,b] = [...touches.values()];
        pinch = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        if (drag?.moving) up({pointerId:drag.id});
        drag = null;
        return;
      }
    }
    if (event.button !== 0 || drag) return;
    suppressClick = false;
    const ref = event.target.closest('[data-drag]')?.dataset.drag;
    const group = board.groups.find(g => g.ref === ref);
    const items = !full() || !ref ? [] : group ? [group,...group.members.map(n => activeNodes.get(n.ref))] : [activeNodes.get(ref)];
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, transform, items:items.map(item => ({ item, x:item.x, y:item.y })) };
  }
  function move(event) {
    if (touches.has(event.pointerId)) touches.set(event.pointerId,event);
    if (pinch && touches.size === 2) {
      const [a,b] = [...touches.values()];
      const distance = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
      const rect = $('net-window').getBoundingClientRect();
      zoom(distance/pinch,(a.clientX+b.clientX)/2-rect.left,(a.clientY+b.clientY)/2-rect.top);
      pinch = distance;
      suppressClick = true;
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!drag.moving && Math.hypot(dx,dy) < 5) return;
    if (!drag.moving) $('net-window').setPointerCapture(event.pointerId);
    drag.moving = true;
    if (drag.items.length) {
      for (const { item,x,y } of drag.items) {
        item.x = x + dx/transform.scale;
        item.y = y + dy/transform.scale;
      }
      geometry();
    } else {
      transform = { ...drag.transform, x:drag.transform.x+dx, y:drag.transform.y+dy };
      position();
    }
  }
  function up(event) {
    if (event.pointerType === 'touch') {
      touches.delete(event.pointerId);
      if (touches.size < 2) pinch = null;
    }
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moving;
    if (drag.moving && drag.items.length && full()) {
      const positions = new Map((host.cast?.positions ?? []).map(pos => [pos.ref,pos]));
      for (const { item } of drag.items) positions.set(item.ref, { ref:item.ref, x:item.x, y:item.y });
      if (!changeDesk(t => C.update(t, { positions:[...positions.values()] }), 'net-feedback')) render(true);
    }
    drag = null;
  }

  function detail(root, title, value, cls = '') {
    if (!value) return;
    const part = el('div','','net-detail ' + cls);
    part.append(el('h4', title), el('p', value));
    root.append(part);
  }
  function knowledge(ref, kind, record) {
    $('lore-kind').value = kind;
    $('lore-search').value = '';
    openLore();
    $('lore-holder').value = kind === 'facts' && !record ? ref : '';
    renderLore();
    if (record) fillLoreForm(kind,record);
    else if (kind !== 'facts') {
      fillLoreForm(kind);
      const from = $('lore-fields').querySelector('[data-field="from"]');
      if (from) {
        from.value = ref;
        $('lore-fields').querySelector('[data-field="to"]').value = loreRefs().find(([v]) => v !== ref && v !== 'party')?.[0] || 'party';
      }
      const parties = $('lore-fields').querySelector('[data-field="parties"]');
      if (parties) for (const opt of parties.options) opt.selected = opt.value === ref;
    }
  }
  function inspect() {
    const root = $('net-info'), n = activeNodes.get(picked), st = full();
    root.replaceChildren();
    root.scrollTop = 0;
    if (!n) { root.append(el('p','Select a person to see their connections.', 'hint')); return; }
    const npc = st && person(n.ref), p = npc?.profile ?? {};
    const head = el('div','','net-person');
    if (st) head.append(avatarInto(el('span','','net-photo'), n.name));
    const identity = el('div');
    identity.append(el('h3', n.name),el('small', [n.kind && (N.kinds[n.kind] || 'Character'),p.age,p.pronouns,n.status && N.statuses[n.status]].filter(Boolean).join(' · ')));
    head.append(identity);
    root.append(head);
    if (n.role && n.kind !== 'pc') root.append(el('p',n.role));
    if (npc) {
      root.append(el('small',[C.affiliations(npc).join(', '),npc.place,npc.attitude && N.attitudes[npc.attitude],npc.central && 'Key NPC'].filter(Boolean).join(' · ')));
      detail(root,'Identity',[p.alias,p.clan || npc.sheet?.clan,p.generation && 'Gen '+p.generation,p.rank,p.sire && 'Sire '+p.sire,p.embrace].filter(Boolean).join(' · '));
      detail(root,'Storyteller only',npc.note,'net-private');
      detail(root,'Motivation',npc.motive);
      detail(root,'Next action',[p.next,p.due].filter(Boolean).join(' · '));
    }
    const links = view.links.filter(e => [e.from,e.to].includes(picked));
    const people = new Map(view.nodes.map(who => [who.ref,who.name]));
    root.append(el('h4','Connections · '+links.length));
    for (const edge of links) {
      const outgoing = edge.from === picked, other = outgoing ? edge.to : edge.from;
      const row = el('div','','net-link');
      const jump = btn('', () => choose(other,true),'net-jump');
      const tie = st && L.byId(host,'relationships',edge.id);
      jump.append(el('strong',(outgoing ? '→ ' : '← ')+people.get(other)),el('small',[edge.label,
        edge.style && edge.style !== 'normal' && L.linkStyles[edge.style]].filter(Boolean).join(' · ')));
      row.append(jump);
      if (tie) row.append(btn('Edit', () => knowledge(n.ref,'relationships',tie)));
      root.append(row);
    }
    const actions = el('div','','net-actions');
    root.append(actions);
    actions.append(btn('Center', () => { $('net-mode').value='map'; render(); center(); $('net-map').scrollIntoView({block:'nearest'}); }));
    if (!st) {
      if (host) {
        const known = new Set(L.list(host,'facts').filter(f => f.about?.includes(n.ref)).map(f => f.id));
        const facts = L.holderView(host,viewer).filter(f => known.has(f.fact)).map(f => L.stances[f.stance]+' · '+(f.perspective || f.text));
        detail(root,'Known in this perspective',facts.join('\n'));
      }
      return;
    }
    if (npc) {
      const here = inScene(n.name);
      actions.prepend(btn(here ? 'Leave scene' : 'Into scene', () => { toggleNpcScene(n.name); render(); }, 'primary small'),
        btn('Speak as', () => {
          try {
            if (!inScene(n.name)) addSceneNpc(n.name);
            setMode('narration'); setStageFocus(n.name);
            $('cast-dialog').close(); $('entry').focus();
          } catch (error) { $('net-feedback').textContent = error.message; }
        }), btn('Edit NPC', () => openNpcDirectory(n.name)));
      actions.append(btn('Portrait', () => openPortraits(n.name)));
      if (supports(host,'trait-rolls')) actions.append(btn('V20 sheet', () => openNpcSheet(npc)),btn('Roll', () => roll(npc)));
      else actions.append(btn('Dice', () => { $('cast-dialog').close(); showDice(true); }));
      if (ChronicleCombat.systemOf(host.rules)) actions.append(btn('Quick rolls', () => { $('cast-dialog').close(); openQuickRolls(npc.name); }));
      if (hasAddon(host,'phone')) {
        const contact = npcContact(n.name);
        actions.append(btn(contact ? 'Conversation' : 'Add to phone', () => {
          if (contact) { $('cast-dialog').close(); openPhone(contact.id); }
          else phone(npc);
        }));
      }
    }
    actions.append(btn('+ Connection', () => knowledge(n.ref,'relationships')),btn('Knowledge', () => knowledge(n.ref,'facts')),
      btn('+ Favour', () => knowledge(n.ref,'commitments')),btn('+ Thread', () => knowledge(n.ref,'threads')));
    const memory = L.memoryOf(host,n.ref);
    detail(root,'Open favours',memory.promises.map(item => item.text).join('\n'));
    detail(root,'What they know',memory.recent.map(item => L.stances[item.stance]+' · '+(item.perspective || item.text)).join('\n'));
    detail(root,'Story threads',L.list(host,'threads').filter(t => t.parties?.includes(n.ref)).map(t => t.title+' · '+(t.next || t.status)).join('\n'));
    detail(root,'Assets',[p.assets,...L.list(host,'custody').filter(t => t.holder === n.ref || t.owner === n.ref).map(t => t.item)].filter(Boolean).join('\n'));
    if (npc && supports(host,'world')) {
      actions.append(btn('+ Reminder', () => reminder(npc)));
      detail(root,'Calendar',World.agenda(host,{secret:true}).filter(event => !event.done && event.title.startsWith(n.name+' · ')).map(event => event.at+' · '+event.title).join('\n'));
    }
    if (npc) {
      detail(root,'Voice & personality',[npc.voice,p.nature,p.demeanor,p.manner].filter(Boolean).join(' · '));
      detail(root,'Agenda',[p.goal,p.obstacles,p.activity].filter(Boolean).join('\n'));
      detail(root,'Background',p.background);
      detail(root,'Quick pools',p.pools);
      const sheet = npc.sheet;
      if (sheet) {
        detail(root,'Resources',Object.entries(sheet.resources ?? {}).map(([key,v]) => key+' '+v).join(' · '));
        detail(root,'Disciplines',sheet.disciplines);
        const stats = el('details');
        stats.append(el('summary','Attributes & abilities'));
        for (const [trait,dots] of Object.entries({...sheet.attributes,...sheet.abilities})) {
          const line = el('div','','net-stat');
          line.append(el('span',trait),ratingDots(dots));
          stats.append(line);
        }
        root.append(stats);
      }
    }
    detail(root,'History',p.history);
    if (npc?.agendaLog?.length) {
      const log = el('details');
      log.append(el('summary','Confirmed plans · '+npc.agendaLog.length));
      for (const change of [...npc.agendaLog].reverse()) detail(log,new Date(change.at).toLocaleString(),[change.next,change.reason].filter(Boolean).join(' · '));
      if (npc.agendaLog.at(-1).next === p.next) log.append(btn('Undo last plan',() => {
        if (changeDesk(t => N.undoAgenda(t,npc.id),'net-feedback')) render();
      }));
      root.append(log);
    }
    for (const old of memory.ties.filter(tie => tie.ended)) root.append(btn('Ended · '+C.relation(old)+' · '+old.ended, () => knowledge(n.ref,'relationships',old)));
    const recent = ChronicleTurns.visible(host).filter(e => !e.deleted && e.text && [n.name,p.alias].some(name => name && N.key(e.text).includes(N.key(name)))).reverse();
    if (recent.length) {
      const log = el('details');
      log.append(el('summary','Journal mentions · '+recent.length));
      for (const e of recent) log.append(btn(e.text.slice(0,120), () => {
        $('cast-dialog').close();
        const target = [...$('journal').children].find(row => row.dataset.entryId === e.id);
        if (target) { target.scrollIntoView({block:'center'}); target.animate?.([{opacity:0.3},{opacity:1}],500); }
      },'net-mention'));
      root.append(log);
    }
  }
  function editor(title, submit, action) {
    $('net-editor-title').textContent = title;
    $('net-save').textContent = submit;
    $('net-error').textContent = '';
    $('net-fields').replaceChildren();
    $('net-form').onsubmit = event => {
      event.preventDefault();
      try {
        action();
        $('net-editor').close();
        render();
      } catch (error) { $('net-error').textContent = error.message; }
    };
    $('net-editor').showModal();
    return $('net-fields');
  }
  function groups() {
    const choices = names();
    const root = editor('Groups & factions', 'Save group', () => {
      const title = name.value.trim();
      if (!title) throw Error('Name the group.');
      if (title !== group.value && choices.includes(title)) throw Error('That group already exists.');
      const current = host.cast ?? {};
      const next = (current.groups ?? []).filter(g => g.name !== group.value);
      next.push({ name:title, color:color.value, notes:notes.value });
      let table = C.update(host,{ groups:next, positions:(current.positions ?? []).map(pos => pos.ref === 'group:'+group.value ? {...pos,ref:'group:'+title} : pos) });
      const members = new Set(selected(list));
      for (const npc of N.list(host)) {
        const faction = members.has(npc.id) ? title : group.value && npc.faction === group.value ? '' : npc.faction;
        const profile = { ...npc.profile };
        if (group.value && profile.groups) profile.groups = profile.groups.split(',').map(s => s.trim() === group.value ? title : s.trim()).join(', ');
        if (faction !== npc.faction || profile.groups !== npc.profile?.groups) table = N.save(table,{id:npc.id, faction,profile});
      }
      setHost(table);
      $('net-filter').value = '';
    });
    const group = field(root,'Group',select([['','New group'],...choices.map(n => [n,n])],''));
    const name = field(root,'Name',input(''));
    const color = field(root,'Map color',input(C.palette[choices.length%C.palette.length],7,'color'));
    const notes = field(root,'Leadership, territory, loyalties & goals',input('',1000,'area'));
    const list = field(root,'Primary members · selecting someone moves them into this group',pick(N.sorted(host).map(n => [n.id,n.name])));
    group.onchange = () => {
      const g = host.cast?.groups?.find(g => g.name === group.value);
      name.value = group.value;
      color.value = g?.color || board.groups.find(g => g.name === group.value)?.color || C.palette[0];
      notes.value = g?.notes || '';
      for (const opt of list.options) opt.selected = !!group.value && N.byId(host,opt.value).faction === group.value;
    };
    group.focus();
  }
  function reminder(npc) {
    const root = editor('Private reminder for '+npc.name,'Add reminder',() => {
      const label = (npc.name+' · '+title.value.trim()).slice(0,80);
      setHost(World.addEvent(host,{at:when.value,title:label,hidden:true,note:(npc.profile?.goal || '').slice(0,160)},id()));
      refreshWorld();
    });
    const when = field(root,'In-world date and time',input(npc.profile?.due,40,'datetime-local'));
    if (!when.value) when.value = World.now(host) || '';
    const title = field(root,'Reminder',input((npc.profile?.next || npc.motive || '').slice(0,77-npc.name.length),77-npc.name.length));
    when.required = title.required = true;
    when.focus();
  }
  function phone(npc) {
    const root = editor('Add '+npc.name+' to phone','Add contact',() => {
      ensurePhoneNumbers();
      setHost(World.addContact(host,{name:npc.name,owner:owner.value},id()));
      refreshWorld();
      broadcastWorld();
    });
    const owner = field(root,'Phone',select([['all','All phones'],...tableSheets().map(s => [s.id,s.name])],'all'));
    owner.focus();
  }
  function roll(npc) {
    const sheet = npc.sheet;
    const root = editor('Roll for '+npc.name, 'Roll dice', () => {
      if (ChronicleTurns.active(host)) throw Error('Finish the open turn first.');
      const values = {attribute:attr.value,ability:skill.value,difficulty:diff.valueAsNumber,specialty:false};
      const resolved = sheet ? derivePool(sheet,attr.value,skill.value,values.difficulty) : { ...values,attributeDots:dots.valueAsNumber,abilityDots:0 };
      const receipt = sheet ? storeV20Roll('manual-v20@1',id(),{...resolved, stakes:npc.name, audience:audience.value},resolved)
        : executeManualV20Roll(id(),resolved,npc.name,audience.value);
      $('net-feedback').textContent = npc.name+' · '+formatOutcome(receipt.result);
    });
    const pairs = groups => Object.values(groups).flat().map(trait => [trait,trait+(sheet ? ' · '+(traitDots(sheet,trait) ?? '—') : '')]);
    const attr = field(root,'Trait',select(pairs(rollTraits),Object.keys(sheet?.attributes ?? {})[0] || 'Dexterity'));
    const skill = sheet ? field(root,'Ability',select([['','None'],...pairs(rollAbilities)],'')) : {value:''};
    const dots = sheet ? null : field(root,'Pool size',input(3,2,'number'));
    if (dots) Object.assign(dots,{min:1,max:10,required:true});
    const diff = field(root,'Difficulty',input(6,2,'number'));
    Object.assign(diff,{min:2,max:10,required:true});
    const audience = field(root,'Journal audience · includes NPC name',select([['',sessionMode === 'local' ? 'Local journal' : 'Everyone'],
      ...host.seats.filter(s => !s.banned).map(s => [s.id,'Only '+s.character])],''));
    const preview = el('p','','hint');
    root.append(preview);
    function update() {
      try {
        const values = sheet && derivePool(sheet,attr.value,skill.value,diff.valueAsNumber);
        preview.textContent = sheet ? ChronicleSheets.poolDice(values)+' dice · difficulty '+values.difficulty : npc.profile?.pools || '';
      } catch (error) { preview.textContent = error.message; }
    }
    attr.onchange = skill.onchange = diff.oninput = update;
    update();
    attr.focus();
  }
  function bind() {
    $('net-close').onclick = () => $('cast-dialog').close();
    $('net-dismiss').onclick = $('net-cancel').onclick = () => $('net-editor').close();
    $('net-manage').onclick = () => openNpcDirectory();
    $('net-add').onclick = () => { openNpcDirectory(); $('npc-new').click(); };
    $('net-group').onclick = groups;
    $('net-view').onchange = () => {
      viewer = $('net-view').value;
      picked = null;
      $('net-search').value = $('net-filter').value = $('net-feedback').textContent = '';
      render(true);
    };
    $('net-search').oninput = $('net-filter').onchange = $('net-mode').onchange = () => render(true);
    $('net-in').onclick = () => zoom(1.25);
    $('net-out').onclick = () => zoom(.8);
    $('net-fit').onclick = fit;
    $('net-reset').onclick = () => {
      if (!full() || (host.cast?.positions?.length && !confirm('Reset saved positions for this chronicle?'))) return;
      changeDesk(t => C.update(t,{positions:[]}), 'net-feedback');
      render(true);
    };
    $('net-faces').onclick = () => { faces = !faces; render(); };
    window.addEventListener?.('resize', () => {
      if ($('cast-dialog').open && !$('net-map').hidden) render(true);
    });
    const frame = $('net-window');
    frame.onpointerdown = down;
    frame.onpointermove = move;
    frame.onpointerup = frame.onpointercancel = up;
    frame.addEventListener('click', event => {
      if (suppressClick && event.detail) { event.stopPropagation(); event.preventDefault(); }
      suppressClick = false;
    }, true);
    frame.onwheel = event => {
      event.preventDefault();
      const bounds = frame.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY*.0012),event.clientX-bounds.left,event.clientY-bounds.top);
    };
    frame.onkeydown = event => {
      const step = {ArrowUp:[0,40],ArrowDown:[0,-40],ArrowLeft:[40,0],ArrowRight:[-40,0]}[event.key];
      if (step) { transform.x += step[0]; transform.y += step[1]; position(); }
      else if (['+','=','-'].includes(event.key)) zoom(event.key === '-' ? .8 : 1.25);
      else return;
      event.preventDefault();
    };
    for (const name of ['npcs-dialog','lore-dialog','sheet-dialog','portrait-dialog']) $(name)?.addEventListener('close', () => render());
    $('guest-network').onclick = () => open();
    $('cast-dialog').addEventListener('close', () => {
      drag = pinch = null;
      touches.clear();
      view = board = activeLinks = activeNodes = transform = null;
      for (const name of ['net-plane','net-list','net-info']) $(name).replaceChildren();
    });
  }
  return Object.freeze({ bind, open, render, profile, readProfile });
})();
