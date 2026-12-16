"use strict";
// Phone add-on: contacts with fictional numbers, text conversations and calls that ring, for modern-day settings.
// A game system turns it on with addons: ['phone'] (V20 does; see src/systems.js). The phone's data lives in the
// table's world (chronicle-world.js: contacts, numbers, region) and its texts and calls are ordinary journal lines,
// so backups, co-op and the AI Storyteller need nothing from this file. This file is the phone's screen and its
// call handling. It loads before desk.js and runs only through desk.js: wirePhone() connects the buttons once the
// desk is set up. The Maps app shows in the phone's frame but belongs to the core map (desk.js, chronicle-map.js).
ChronicleSystems.registerAddon({ name: 'phone', label: 'Phone' });
// Whether this screen shows a phone: the Storyteller's table has the add-on, or the Storyteller sent the guest one.
const phoneEnabled = () => host ? hasAddon(host, 'phone') &&
  (!phoneAsPlayer && sessionMode !== 'local' || World.hasPhone(host, phoneOwner()?.id)) : Boolean(guest?.world?.phone);

// Phone: contacts with fictional numbers and text conversations. A text is an ordinary journal line
// ("[Text to Iona] …" from a character, "[Text from Iona] …" from the Storyteller), so it reaches co-op
// players, the AI Storyteller and backups like any other entry; the phone only gathers them per contact.
let phoneContact = null;
let phoneApp = 'messages';
let phoneQueued = false;
function queuePhone() {
  if (phoneQueued) return;
  phoneQueued = true;
  void Promise.resolve().then(() => { phoneQueued = false; if ($('phone-dialog').open) renderPhone(); });
}
// Whose phone this screen shows: the solo player's active character, the guest's own, or (co-op Storyteller) everyone's.
function phoneOwner() {
  if (host) return sessionMode === 'local' ? activeCharacter() ?? null : phoneAsPlayer ? mockPhoneSheet() : null;
  return guest?.sheet ?? null;
}
function phoneContacts() {
  if (host && phoneAsPlayer && !phoneEnabled()) return [];
  if (!host) return guest?.world?.phone?.contacts ?? [];
  const owner = phoneOwner();
  return owner ? World.visibleContacts(host, owner.id) : phoneAsPlayer ? [] : World.contacts(host);
}
// Group chats this screen shows: the character's own, or every group for the Storyteller.
function phoneGroups() {
  if (host && phoneAsPlayer && !phoneEnabled()) return [];
  if (!host) return guest?.world?.phone?.groups ?? [];
  const owner = phoneOwner();
  return owner ? World.visibleGroups(host, owner.id) : phoneAsPlayer ? [] : World.groups(host);
}
const groupPeopleOf = group => host ? World.groupPeople(host, group) : group.people ?? [];
// Messages in a group: who wrote it is the contact named in the line, or the character whose action it is.
function groupMessages(name) {
  const messages = [];
  for (const entry of phoneEntries()) {
    if (entry.kind === 'roll') continue;
    for (const part of phoneLines(entry.text) ?? []) {
      if (!part.group || part.name.toLowerCase() !== name.toLowerCase()) continue;
      const from = part.sender || (entry.kind === 'action' ? entry.author : '') || 'Someone';
      messages.push({ ...part, from, at: entry.at, worldAt: entryWorldTime(entry), entryId: entry.id });
    }
  }
  return messages;
}
function phoneEntries() {
  if (host && phoneAsPlayer && sessionMode === 'coop') {
    const peer = mockPhonePeer();
    return peer ? host.entries.filter(entry => !entry.deleted && visibleToSeat(entry, peer.seat)) : [];
  }
  if (host) return (sessionMode === 'local' ? ChronicleTurns.visible(host) : host.entries ?? []).filter(entry => !entry.deleted);
  return [...guestEntries.values()];
}
function phoneMessages(name) {
  const messages = [];
  for (const entry of phoneEntries()) {
    if (entry.kind === 'roll') continue;
    for (const part of phoneLines(entry.text) ?? []) {
      if (part.dir && !part.group && part.name.toLowerCase() === name.toLowerCase()) messages.push({ ...part, author: entry.kind === 'action' ? entry.author : '', at: entry.at, worldAt: entryWorldTime(entry), entryId: entry.id });
    }
  }
  return messages;
}
// Every character gets a number of their own the first time the Storyteller opens the phone.
function ensurePhoneNumbers() {
  if (!host || !hasAddon(host, 'phone')) return;
  const missing = tableSheets().filter(sheet => !World.ownNumbers(host)[sheet.id]);
  if (missing.length) changeWorld(table => missing.reduce((next, sheet) => World.ensureOwnNumber(next, sheet.id), table));
}
// The phone opens as the Storyteller (every contact, writing for them too) or as a player, who sees only
// their character's contacts and only ever texts or calls as that character.
let phoneAsPlayer = false;
// Co-op mock: the character the Storyteller acts as inside the phone, chosen from the Mock players panel.
let mockPhoneSeat = null;
const mockPhonePeer = () => [...mockPlayers].find(peer => peer.seat === mockPhoneSeat && !peer.closed) ?? null;
const mockPhoneSheet = () => seatSheet(host?.seats.find(seat => seat.id === mockPhonePeer()?.seat && !seat.banned));
function openMockPhone(peer) {
  mockPhoneSeat = peer.seat;
  openPhone(null, { asPlayer: true, app: 'messages' });
}
function openPhone(contactId = null, { asPlayer = false, app = contactId ? 'messages' : phoneApp } = {}) {
  socialEditor = null;
  phoneAsPlayer = asPlayer || !host;
  // Without the add-on the frame only shows the map.
  if (!phoneEnabled()) { app = 'maps'; contactId = null; }
  if (app === 'maps' && phoneApp !== 'maps') mapView = null;
  phoneApp = app;
  $('table-more').hidePopover?.();
  if (phoneUnread) { phoneUnread = 0; renderStBar(); }
  if (phoneEnabled()) ensurePhoneNumbers();
  phoneContact = contactId;
  $('phone-feedback').textContent = '';
  renderPhone();
  if (!$('phone-dialog').open) $('phone-dialog').showModal();
}
function renderPhone() {
  const owner = phoneOwner();
  const contacts = phoneContacts();
  const isHost = Boolean(host) && !phoneAsPlayer;
  $('phone-dialog').toggleAttribute?.('data-player', phoneAsPlayer);
  for (const node of $('phone-dialog').querySelectorAll?.('[data-host-only]') ?? []) node.hidden = !isHost;
  const own = host ? (owner ? World.ownNumbers(host)[owner.id] : null) : guest?.world?.phone?.own;
  $('phone-title').textContent = owner ? owner.name + '’s phone' : 'Phones';
  $('phone-own').textContent = own ? (owner ? owner.name + ' · ' : '') + own : owner ? owner.name :
    phoneAsPlayer ? 'Choose who you are playing as next to the composer.' : 'Storyteller view: every contact of every character.';
  // The status bar shows the in-world time once the Storyteller has set it.
  const world = host ? World.now(host) : guest?.world?.now;
  $('phone-clock').textContent = world ? world.slice(11, 16) : new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('phone-own').hidden = !$('phone-own').textContent;
  if (!phoneEnabled()) phoneApp = 'maps';
  $('phone-app-messages').hidden = !phoneEnabled();
  $('phone-app-socials').hidden = !phoneEnabled();
  for (const name of ['messages', 'maps', 'socials']) $('phone-app-' + name).setAttribute('aria-pressed', String(phoneApp === name));
  $('phone-map-view').hidden = phoneApp !== 'maps';
  $('phone-socials-view').hidden = phoneApp !== 'socials';
  if (phoneApp === 'socials') {
    $('phone-list-view').hidden = true;
    $('phone-thread-view').hidden = true;
    renderSocials(owner);
    return;
  }
  if (phoneApp === 'maps') { $('phone-list-view').hidden = true; $('phone-thread-view').hidden = true; renderMap(); return; }
  const chats = phoneGroups();
  const current = contacts.find(item => item.id === phoneContact);
  const chat = current ? null : chats.find(item => item.id === phoneContact);
  if (phoneContact && !current && !chat) phoneContact = null;
  $('phone-list-view').hidden = Boolean(current || chat);
  $('phone-thread-view').hidden = !current && !chat;
  if (chat) { renderGroupThread(chat, owner, isHost); return; }
  $('phone-send-out').hidden = false;
  $('phone-text').disabled = false;
  $('phone-send-hint').hidden = true;
  if (!current) {
    const list = $('phone-contacts');
    list.replaceChildren();
    for (const group of chats) {
      const messages = groupMessages(group.name);
      const last = messages.at(-1);
      const row = element('li', '', 'phone-contact phone-contact-group');
      const open = playerButton('', () => { phoneContact = group.id; renderPhone(); $('phone-text').focus(); }, 'phone-contact-open');
      const avatar = element('span', '', 'phone-avatar phone-avatar-group');
      avatar.textContent = group.name.trim().slice(0, 1).toUpperCase();
      avatar.setAttribute('aria-hidden', 'true');
      const words = element('span', '', 'phone-contact-text');
      words.append(element('strong', group.name), element('small', last ? last.from + ': ' + last.message : groupPeopleOf(group).join(', ')));
      open.append(avatar, words);
      if (messages.length) open.append(element('span', String(messages.length), 'phone-count'));
      open.setAttribute('aria-label', 'Open group chat ' + group.name + ' with ' + groupPeopleOf(group).join(', '));
      row.append(open);
      if (isHost) {
        const tools = element('div', '', 'phone-contact-tools');
        tools.append(element('small', 'Group · ' + groupPeopleOf(group).join(', ')));
        const remove = playerButton('Remove', () => changeWorld(table => World.removeGroup(table, group.id)), 'ghost small');
        remove.setAttribute('aria-label', 'Remove the group chat ' + group.name);
        tools.append(remove);
        row.append(tools);
      }
      list.append(row);
    }
    for (const contact of contacts) {
      const messages = phoneMessages(contact.name);
      const last = messages.at(-1);
      const row = element('li', '', 'phone-contact');
      const open = playerButton('', () => { phoneContact = contact.id; renderPhone(); $('phone-text').focus(); }, 'phone-contact-open');
      const avatar = avatarInto(element('span', '', 'phone-avatar'), contact.name);
      avatar.setAttribute('aria-hidden', 'true');
      const words = element('span', '', 'phone-contact-text');
      words.append(element('strong', contact.name), element('small', last ? (last.call ? '☎ ' + (last.call === 'missed' ? 'Missed call' : last.call === 'declined' ? 'Declined call' : 'Call' + (last.detail ? ' · ' + last.detail : '')) : (last.dir === 'out' ? 'You: ' : '') + last.message) : contact.number));
      open.append(avatar, words);
      if (messages.length) open.append(element('span', String(messages.length), 'phone-count'));
      open.setAttribute('aria-label', 'Open messages with ' + contact.name + ', ' + contact.number);
      row.append(open);
      if (isHost) {
        const known = contact.owner === 'all' ? 'Everyone' : tableSheets().find(sheet => sheet.id === contact.owner)?.name ?? '';
        const tools = element('div', '', 'phone-contact-tools');
        tools.append(element('small', 'Known by ' + known));
        const renumber = playerButton('New number', () => changeWorld(table => World.renumberContact(table, contact.id)), 'ghost small');
        renumber.setAttribute('aria-label', 'Give ' + contact.name + ' a new number');
        const remove = playerButton('Remove', () => changeWorld(table => World.removeContact(table, contact.id)), 'ghost small');
        remove.setAttribute('aria-label', 'Remove ' + contact.name + ' from the phone book');
        tools.append(renumber, remove);
        row.append(tools);
      }
      list.append(row);
    }
    $('phone-empty').hidden = contacts.length + chats.length > 0;
    $('phone-empty').textContent = isHost ? 'No contacts yet. Add the people the characters can text.' : 'No contacts yet. The Storyteller adds them.';
    if (isHost) {
      const known = $('phone-add-owner');
      const keep = known.value;
      known.replaceChildren();
      option(known, 'all', 'Everyone');
      for (const sheet of tableSheets()) option(known, sheet.id, sheet.name);
      known.value = [...known.options].some(choice => choice.value === keep) ? keep : 'all';
      renderGroupForm();
      $('phone-region').value = World.phoneRegion(host);
    }
    return;
  }
  $('phone-thread-name').textContent = current.name;
  $('phone-thread-number').textContent = current.number;
  avatarInto($('phone-thread-avatar'), current.name);
  const bubbles = $('phone-bubbles');
  bubbles.replaceChildren();
  const messages = phoneMessages(current.name);
  for (const message of messages) {
    const row = element('li', '', 'phone-row');
    if (message.call) { row.dataset.dir = 'call'; row.append(callNote(message)); bubbles.append(row); continue; }
    row.dataset.dir = message.dir;
    const sender = message.dir === 'out' && message.author && message.author !== owner?.name ? message.author : '';
    const bubble = element('div', '', 'text-bubble');
    bubble.dataset.dir = message.dir;
    if (sender) bubble.append(element('small', sender, 'text-head'));
    bubble.append(element('p', message.message));
    if (Number.isFinite(message.at)) {
      const time = element('small', message.worldAt ? message.worldAt.slice(11, 16) : new Date(message.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), 'text-time');
      if (message.worldAt) time.title = World.shortWhen(message.worldAt) + ' · ' + realStamp(message.at);
      bubble.append(time);
    }
    row.append(bubble);
    bubbles.append(row);
  }
  if (!messages.length) bubbles.append(element('li', 'No messages yet.', 'hint phone-none'));
  bubbles.scrollTop = bubbles.scrollHeight;
  renderCallTargets(current);
  // One input, one send button. Who writes is fixed for players (their character) and the co-op Storyteller
  // (the contact); in solo play two chips choose between the character and the contact.
  const solo = host && sessionMode === 'local' && !phoneAsPlayer;
  if (!solo) phoneFrom = host && !phoneAsPlayer ? 'in' : 'out';
  const me = owner?.name ?? 'You';
  const who = $('phone-who');
  who.hidden = !solo;
  who.replaceChildren(...(solo ? [['out', me], ['in', current.name]].map(([dir, name]) => {
    const chip = playerButton(name, () => { phoneFrom = dir; renderPhone(); $('phone-text').focus?.(); }, 'phone-chip');
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(phoneFrom === dir));
    return chip;
  }) : []));
  $('phone-send-out').hidden = false;
  $('phone-send-out').dataset.dir = phoneFrom;
  $('phone-text').placeholder = phoneFrom === 'in' ? 'Message from ' + current.name : 'Text ' + current.name;
}
let phoneFrom = 'out';
// Who writes in a group chat: '' is the phone's own character, otherwise the name of a contact in the group.
let phoneGroupAs = '';
function renderGroupThread(group, owner, isHost) {
  const people = groupPeopleOf(group);
  $('phone-thread-name').textContent = group.name;
  $('phone-thread-number').textContent = people.join(', ');
  const avatar = $('phone-thread-avatar');
  avatar.textContent = group.name.trim().slice(0, 1).toUpperCase();
  avatar.removeAttribute('data-face');
  $('phone-call-row').hidden = true;
  const bubbles = $('phone-bubbles');
  bubbles.replaceChildren();
  const messages = groupMessages(group.name);
  for (const message of messages) {
    // Own messages sit on the right: the phone's character, or for the Storyteller the contacts they write as.
    const mine = owner ? message.from === owner.name : isHost && Boolean(message.sender);
    const row = element('li', '', 'phone-row');
    row.dataset.dir = mine ? 'out' : 'in';
    const bubble = element('div', '', 'text-bubble');
    bubble.dataset.dir = row.dataset.dir;
    if (!mine || !owner) bubble.append(element('small', message.from, 'text-head'));
    bubble.append(element('p', message.message));
    if (Number.isFinite(message.at)) {
      const time = element('small', message.worldAt ? message.worldAt.slice(11, 16) : new Date(message.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), 'text-time');
      if (message.worldAt) time.title = World.shortWhen(message.worldAt) + ' · ' + realStamp(message.at);
      bubble.append(time);
    }
    row.append(bubble);
    bubbles.append(row);
  }
  if (!messages.length) bubbles.append(element('li', 'No messages yet.', 'hint phone-none'));
  bubbles.scrollTop = bubbles.scrollHeight;
  // Players write as their character. In solo the Storyteller side also writes as the group's contacts;
  // in co-op the Storyteller writes only as those contacts.
  const npcs = host ? group.contacts.map(other => World.contacts(host).find(item => item.id === other)?.name).filter(Boolean) : [];
  const solo = host && sessionMode === 'local' && !phoneAsPlayer;
  const voices = !host || phoneAsPlayer ? [''] : solo ? ['', ...npcs] : npcs;
  if (!voices.includes(phoneGroupAs)) phoneGroupAs = voices[0] ?? '';
  const who = $('phone-who');
  who.hidden = voices.length < 2;
  who.replaceChildren(...(who.hidden ? [] : voices.map(voice => {
    const chip = playerButton(voice || owner?.name || 'Me', () => { phoneGroupAs = voice; renderPhone(); $('phone-text').focus?.(); }, 'phone-chip');
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(phoneGroupAs === voice));
    return chip;
  })));
  const silent = !voices.length;
  $('phone-send-out').hidden = silent;
  $('phone-send-out').dataset.dir = phoneGroupAs ? 'in' : 'out';
  $('phone-text').disabled = silent;
  $('phone-send-hint').hidden = !silent;
  $('phone-send-hint').textContent = silent ? 'Add a contact to this group to write in it as them. Players write here from their own phones.' : '';
  $('phone-text').placeholder = 'Message ' + group.name + (phoneGroupAs ? ' as ' + phoneGroupAs : '');
}
// The Storyteller's form for a new group chat: a name, the characters in it and the contacts in it.
function renderGroupForm() {
  const box = $('phone-group-people');
  const keep = new Set([...(box.querySelectorAll?.('input:checked') ?? [])].map(input => input.value));
  box.replaceChildren();
  const tick = (value, label) => {
    const row = element('label', '', 'phone-tick');
    const input = document.createElement('input');
    Object.assign(input, { type: 'checkbox', value, checked: keep.has(value) });
    row.append(input, element('span', label));
    box.append(row);
  };
  for (const sheet of tableSheets()) tick('sheet:' + sheet.id, sheet.name);
  for (const contact of World.contacts(host)) tick('contact:' + contact.id, contact.name);
}
function groupAudience(group) {
  const members = host.seats.filter(seat => !seat.banned && group.members.includes(seat.sheetId) && World.hasPhone(host, seat.sheetId));
  return { audience: group.id, channel: group.name, recipients: members.map(seat => seat.id) };
}
function sendGroupText(group, message) {
  if (!phoneGroupAs) { sendPhoneText(World.groupText(group.name, message)); return; }
  if (!host) return;
  if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first, then add the reply.');
  commit({ id: id(), kind: 'narration', author: 'Storyteller', text: World.groupText(group.name, message, phoneGroupAs),
    ...(sessionMode === 'local' ? { audience: '' } : groupAudience(group)) });
}
// A text from a character is an action: a turn for the AI Storyteller in solo play, a packet to the co-op Storyteller.
function sendPhoneText(text) {
  if (!phoneEnabled()) throw Error('A phone is required.');
  if (supports(host, 'turns') && sessionMode === 'local') {
    const actor = activeCharacter();
    if (!actor && tableSheets().length > 1) throw Error('Choose who you are playing as next to the composer.');
    setHost(ChronicleTurns.start(host, actor?.id, text, { turn: id(), action: id(), roll: id() }, Date.now()));
    showDice(false);
    refreshLocalJournal();
    if (currentAI()?.automatic !== false && (currentAI()?.model || ArchiveScene.beat(host, text))) void runStoryteller();
    return;
  }
  if (host && mockPlayers.size) {
    // Co-op mock: the text travels like a real player's, as an action packet from that seat.
    const peer = mockPhonePeer();
    if (!peer) throw Error('Open the phone from the Mock players panel first.');
    mockAct(peer, { type: 'action', id: id(), text, style: '', private: false });
    return;
  }
  if (host) throw Error('In co-op, players text from their own phone. Use Receive to write a message from this contact.');
  if (!guest?.admitted || guest.peer.closed) throw Error('You are not connected to the Storyteller.');
  if (guest.pending) throw Error('Wait until the Storyteller has your last message.');
  const packet = { type: 'action', id: id(), text, style: '', private: false };
  write('pending:' + guest.table, packet);
  guest.pending = packet;
  $('post').disabled = true;
  $('send-state').textContent = 'Sending. Waiting for the Storyteller to confirm.';
  send(guest.peer, packet);
}


// Phone calls: the Storyteller rings a character as one of the contacts. The player answers or declines on
// their own screen (in solo play, on this one); while the call lasts both sides see a running timer. The call
// itself lives only in memory; the journal keeps "[Call from Iona] Answered" and "... Ended after 3:12".
const callRingMs = 40000;
let call = null;      // Storyteller side: { id, name, number, sheetId, seatId, peer, state, startedAt, answeredAt }
let playerCall = null;  // Player side: { id, name, number, state, since, local }
let callTicker = null;
let ringTone = null;
const callPeer = seatId => [...peers].find(peer => peer.seat === seatId && peer.features && !peer.closed && !peer.closing) ?? null;
// Characters the Storyteller can call as this contact: in solo the active character, in co-op connected players
// whose character knows the contact.
function callTargets(contact) {
  if (!host) return [];
  if (sessionMode === 'local') { const actor = activeCharacter(); return actor && World.hasPhone(host, actor.id) ? [{ sheetId: actor.id, name: actor.name, seatId: '' }] : []; }
  return host.seats.filter(seat => !seat.banned && World.hasPhone(host, seat.sheetId) && seatSheet(seat) && callPeer(seat.id) && (contact.owner === 'all' || seat.sheetId === contact.owner))
    .map(seat => ({ sheetId: seat.sheetId, name: seatSheet(seat).name, seatId: seat.id }));
}
function renderCallTargets(contact) {
  if (host && phoneAsPlayer) {
    $('phone-call-to').hidden = true;
    $('phone-call-targets').hidden = true;
    $('phone-call-row').hidden = false;
    $('phone-call').disabled = Boolean(call) || !phoneOwner();
    $('phone-call').title = call ? 'Hang up the current call first.' : phoneOwner() ? 'Call ' + contact.name : 'Choose who you are playing as first.';
    return;
  }
  const targets = host ? callTargets(contact) : [];
  const picker = $('phone-call-to');
  const keep = picker.value;
  picker.replaceChildren();
  for (const target of targets) option(picker, target.sheetId, target.name);
  if (targets.some(target => target.sheetId === keep)) picker.value = keep;
  picker.hidden = true;
  // Several players know this contact: chips pick who gets the call, no dropdown.
  const chips = $('phone-call-targets');
  chips.hidden = !host || sessionMode === 'local' || targets.length < 2;
  chips.replaceChildren(...(chips.hidden ? [] : targets.map(target => {
    const chip = playerButton(target.name, () => { picker.value = target.sheetId; renderCallTargets(contact); }, 'phone-chip');
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String((picker.value || targets[0].sheetId) === target.sheetId));
    return chip;
  })));
  $('phone-call-row').hidden = !host && !guest?.callOut;
  if (!host) {
    $('phone-call').disabled = Boolean(playerCall);
    $('phone-call').title = playerCall ? 'You are already on a call.' : 'Call ' + contact.name;
    return;
  }
  $('phone-call').disabled = Boolean(call) || !targets.length;
  $('phone-call').title = call ? 'Hang up the current call first.' : targets.length ? 'Call ' + (targets.find(target => target.sheetId === picker.value) ?? targets[0]).name + ' as ' + contact.name :
    sessionMode === 'local' ? 'Choose who you are playing as first.' : 'No connected player whose character knows ' + contact.name + '.';
}
function callPacket(state, extra = {}) { return { type: 'call', call: { id: call.id, name: call.name, number: call.number, state, ...(call.incoming ? { outgoing: true } : {}), ...extra } }; }
// Journal lines read from the player's side: "[Call from Iona]" when Iona rang, "[Call to Iona]" when they rang Iona.
const callDir = item => item?.incoming ? 'out' : 'in';
// A player rings one of their contacts; the Storyteller answers as that contact.
function receiveCallOut(peer, packet) {
  if (!validId(packet?.id)) throw Error('Invalid call.');
  if (call) throw Error('The line is busy. Try again in a moment.');
  const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
  const sheet = seatSheet(seat);
  if (!sheet) throw Error('Choose a character before you call.');
  if (!World.hasPhone(host, sheet.id)) throw Error('A phone is required.');
  const contact = World.visibleContacts(host, sheet.id).find(item => item.id === packet.contactId);
  if (!contact) throw Error('That contact is not in your phone.');
  call = { id: packet.id, name: contact.name, number: contact.number, sheetId: sheet.id, target: sheet.name, seatId: seat.id, peer, state: 'ringing', startedAt: Date.now(), incoming: true };
  send(peer, callPacket('ringing'));
  notify(sheet.name + ' is calling ' + contact.name + '.');
  tickCall();
}
function startPlayerCall() {
  const contact = phoneContacts().find(item => item.id === phoneContact);
  if (!contact || host) return;
  try {
    if (!guest?.callOut || !guest.admitted || guest.peer.closed) throw Error('You are not connected to the table.');
    if (playerCall) throw Error('You are already on a call.');
    const callId = id();
    playerCall = { id: callId, name: contact.name, number: contact.number ?? '', state: 'ringing', since: Date.now(), local: false, outgoing: true };
    send(guest.peer, { type: 'call-out', id: callId, contactId: contact.id });
    $('phone-feedback').textContent = '';
    tickCall();
    renderPhone();
  } catch (error) { $('phone-feedback').textContent = error.message; }
}
// Solo play: the character rings a contact; the person at the screen picks up as the contact, or lets it ring out.
function startSoloCallOut() {
  const contact = phoneContacts().find(item => item.id === phoneContact);
  const me = phoneOwner();
  if (!host || sessionMode !== 'local' || !contact) return;
  try {
    if (!me) throw Error('Choose who you are playing as first.');
    if (call) throw Error('Hang up the current call first.');
    if (ChronicleTurns.active(host)) throw Error('Resolve the open turn first, then call.');
    call = { id: id(), name: contact.name, number: contact.number, sheetId: me.id, target: me.name, seatId: null, peer: null, state: 'ringing', startedAt: Date.now(), incoming: true };
    playerCall = { id: call.id, name: contact.name, number: contact.number ?? '', state: 'ringing', since: Date.now(), local: true, outgoing: true };
    $('phone-feedback').textContent = '';
    $('phone-dialog').close();
    tickCall();
  } catch (error) { $('phone-feedback').textContent = error.message; }
}
// The Storyteller picks up or turns down a player's call.
function answerIncoming(accept) {
  if (!call?.incoming || call.state !== 'ringing') return;
  if (!accept) return endCall('declined');
  call.state = 'active';
  call.answeredAt = Date.now();
  callJournal(World.callText('answered', call.name, 0, 'out'));
  if (call.peer) send(call.peer, callPacket('active', { elapsed: 0 }));
  tickCall();
}
function startCall() {
  const contact = phoneContacts().find(item => item.id === phoneContact);
  if (!host || !contact) return;
  try {
    if (call) throw Error('Hang up the current call first.');
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first, then call.');
    const targets = callTargets(contact);
    const target = targets.find(item => item.sheetId === $('phone-call-to').value) ?? targets[0];
    if (!target) throw Error(sessionMode === 'local' ? 'Choose who you are playing as first.' : 'No connected player whose character knows ' + contact.name + '.');
    call = { id: id(), name: contact.name, number: contact.number, sheetId: target.sheetId, target: target.name, seatId: target.seatId, peer: target.seatId ? callPeer(target.seatId) : null, state: 'ringing', startedAt: Date.now() };
    if (call.peer) send(call.peer, callPacket('ringing'));
    else playerCall = { id: call.id, name: call.name, number: call.number, state: 'ringing', since: Date.now(), local: true };
    $('phone-feedback').textContent = '';
    if (sessionMode === 'local') $('phone-dialog').close();
    tickCall();
    renderPhone();
  } catch (error) { $('phone-feedback').textContent = error.message; }
}
// The player picked up or declined (from a co-op packet or on this screen in solo play).
function answerCall(callId, accept) {
  if (!call || call.id !== callId || call.state !== 'ringing') return;
  if (!accept) return endCall('declined');
  call.state = 'active';
  call.answeredAt = Date.now();
  callJournal(World.callText('answered', call.name));
  if (call.peer) send(call.peer, callPacket('active', { elapsed: 0 }));
  if (playerCall?.local) playerCall = { ...playerCall, state: 'active', since: call.answeredAt };
  tickCall();
}
function callJournal(text) {
  if (!host) return;
  try { commit({ id: id(), kind: 'narration', author: 'Phone', text, audience: call?.seatId && host.seats.some(seat => seat.id === call.seatId && !seat.banned) ? call.seatId : '' }); }
  catch (error) { status(error.message); }
}
function endCall(reason = 'ended') {
  if (!call) return;
  const ended = call;
  const seconds = ended.answeredAt ? (Date.now() - ended.answeredAt) / 1000 : 0;
  callJournal(ended.state === 'active' ? World.callText('ended', ended.name, seconds, callDir(ended)) : World.callText(reason === 'declined' ? 'declined' : 'missed', ended.name, 0, callDir(ended)));
  if (ended.peer && !ended.peer.closed) send(ended.peer, { type: 'call', call: { id: ended.id, name: ended.name, number: ended.number, state: 'ended', reason: ended.state === 'active' ? 'ended' : reason, ...(ended.incoming ? { outgoing: true } : {}) } });
  call = null;
  if (playerCall?.local) playerCall = null;
  tickCall();
  if ($('phone-dialog').open) renderPhone();
}
// Player side: hang up or answer, wherever the call came from.
function playerCallAction(action) {
  if (!playerCall) return;
  if (playerCall.local) {
    if (action === 'hangup') return endCall(playerCall.state === 'active' ? 'ended' : playerCall.outgoing ? 'missed' : 'declined');
    // Solo call-out: whoever picks up answers as the contact.
    if (playerCall.outgoing) {
      if (action !== 'accept') return endCall('missed');
      answerIncoming(true);
      playerCall = { ...playerCall, state: 'active', since: call?.answeredAt ?? Date.now() };
      return tickCall();
    }
    return answerCall(playerCall.id, action === 'accept');
  }
  if (!guest?.admitted || guest.peer.closed) { playerCall = null; tickCall(); return; }
  send(guest.peer, action === 'hangup' ? { type: 'call-end', id: playerCall.id } : { type: 'call-answer', id: playerCall.id, accept: action === 'accept' });
  if (action !== 'accept') { playerCall = null; tickCall(); }
}
function readCallPacket(packet) {
  const value = packet?.call;
  if (!value || !validId(value.id)) return;
  if (value.state === 'ended') {
    if (playerCall?.id === value.id) {
      const outgoing = playerCall.outgoing;
      playerCall = null;
      status(value.reason === 'busy' ? 'The line is busy.' : value.reason === 'missed' ? (outgoing ? 'No answer.' : 'You missed a call.') : value.reason === 'declined' ? 'Call declined.' : 'Call ended.');
    }
    tickCall();
    return;
  }
  const name = clean(value.name, 48);
  if (!name || !['ringing', 'active'].includes(value.state)) return;
  const elapsed = Number.isFinite(value.elapsed) ? Math.max(0, Math.min(value.elapsed, 864e5)) : 0;
  playerCall = { id: value.id, name, number: World.fictional(value.number) ? value.number : '', state: value.state, since: Date.now() - elapsed, local: false, outgoing: value.outgoing === true };
  tickCall();
}
// One timer drives the panel: ring timeout, a dropped player, and the running clock.
function tickCall() {
  if (call?.state === 'ringing' && Date.now() - call.startedAt > callRingMs) return endCall('missed');
  if (call?.peer && (call.peer.closed || call.peer.closing)) return endCall('missed');
  const sound = playerCall?.state === 'ringing' ? (playerCall.outgoing ? 'ringback' : 'ring') :
    call?.state === 'ringing' ? (call.incoming ? 'ring' : 'ringback') : null;
  if (ringTone && ringTone.kind !== sound) stopRingTone();
  if (sound && !ringTone) startRingTone(sound);
  if ((call || playerCall) && !callTicker && typeof setInterval === 'function') callTicker = setInterval(tickCall, 1000);
  if (!call && !playerCall && callTicker) { clearInterval(callTicker); callTicker = null; }
  renderCallPanel();
}
function renderCallPanel() {
  const panel = $('call-panel');
  // The player's view wins on a shared screen; the Storyteller sees their own side in co-op.
  const mine = playerCall ?? null;
  const view = mine ? { name: mine.name, number: mine.number, state: mine.state, since: mine.since, player: true, answer: !mine.outgoing || mine.local } :
    call ? { name: call.target, number: (call.incoming ? 'calls ' : 'as ') + call.name, state: call.state, since: call.answeredAt ?? call.startedAt, player: false, answer: Boolean(call.incoming) } : null;
  panel.hidden = !view;
  if (!view) { panel.removeAttribute('data-state'); return; }
  panel.dataset.state = view.state;
  avatarInto($('call-avatar'), view.name);
  $('call-name').textContent = view.name;
  $('call-number').textContent = view.number;
  const pickUp = view.answer && view.state === 'ringing';
  const soloOut = Boolean(mine?.local && mine.outgoing);
  $('call-status').textContent = view.state === 'active' ? World.callClock((Date.now() - view.since) / 1000) : soloOut ? 'Calling… pick up as ' + view.name + '?' : pickUp ? 'Incoming call…' : 'Calling…';
  $('call-accept').setAttribute('aria-label', soloOut ? 'Pick up as ' + view.name : 'Answer call');
  $('call-decline').setAttribute('aria-label', soloOut ? 'No answer from ' + view.name : 'Decline call');
  $('call-accept').hidden = !pickUp;
  $('call-decline').hidden = !pickUp;
  $('call-hangup').hidden = pickUp;
  $('call-panel').setAttribute('aria-label', pickUp ? 'Incoming call from ' + view.name : 'Phone call with ' + view.name);
}
// A quiet double ring; browsers that block audio before a click simply stay silent.
function startRingTone(kind = 'ring') {
  const every = kind === 'ringback' ? 4000 : 2500;
  // With table sound on, the ring follows its effects volume.
  if (ChronicleAudio.play(kind)) {
    ringTone = { kind, context: null, timer: typeof setInterval === 'function' ? setInterval(() => ChronicleAudio.play(kind), every) : null };
    return;
  }
  try {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    const context = new Audio();
    const ring = () => {
      // Ringing: two short beeps. Ringback for the caller: one long, quiet tone.
      const pattern = kind === 'ringback' ? [[0, 1.8, 0.025]] : [[0, 0.2, 0.06], [0.25, 0.2, 0.06]];
      for (const [offset, length, peak] of pattern) {
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.frequency.value = 440;
        gain.gain.setValueAtTime(0.0001, context.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(peak, context.currentTime + offset + 0.02);
        gain.gain.setValueAtTime(peak, context.currentTime + offset + length - 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + offset + length);
        tone.connect(gain).connect(context.destination);
        tone.start(context.currentTime + offset);
        tone.stop(context.currentTime + offset + length + 0.02);
      }
    };
    ring();
    ringTone = { kind, context, timer: typeof setInterval === 'function' ? setInterval(ring, kind === 'ringback' ? 4000 : 2000) : null };
  } catch { ringTone = null; }
}
function stopRingTone() {
  if (!ringTone) return;
  if (ringTone.timer) clearInterval(ringTone.timer);
  try { void ringTone.context?.close(); } catch { /* Already closed. */ }
  ringTone = null;
}
// Leaving the table drops a call without a journal line.
function dropCall() {
  if (call?.peer && !call.peer.closed) send(call.peer, { type: 'call', call: { id: call.id, state: 'ended', reason: 'ended' } });
  call = null;
  playerCall = null;
  tickCall();
}

// Texts and missed calls that arrive while the phone is closed count as new until it is opened.
let phoneUnread = 0;
// A new message opens the phone on that conversation. In co-op the Storyteller gets what players text out;
// players (and solo play) get what arrives for their character. Old entries from a replay never open it,
// and while another dialog is open the message only marks the phone button.
function notePhoneEntry(entry) {
  if ($('phone-dialog').open || !Number.isFinite(entry?.at) || Math.abs(Date.now() - entry.at) > 15000) return;
  const incoming = host && sessionMode !== 'local' ? 'out' : 'in';
  let name = null;
  for (const line of String(entry.text ?? '').split('\n')) {
    const text = World.parseText(line);
    const call = World.parseCall(line);
    if (text?.dir === incoming || (incoming === 'in' && call?.call === 'missed' && call.dir === 'in')) { name = (text ?? call).name; break; }
    // A group message from someone else opens that group on the phones of its members.
    const said = World.parseGroup(line);
    const me = phoneOwner()?.name;
    const from = said?.sender || (entry.kind === 'action' ? entry.author : '');
    if (said && from !== me && !(host && sessionMode !== 'local' && said.sender)) {
      const group = phoneGroups().find(item => item.name.toLowerCase() === said.name.toLowerCase());
      if (group) { name = group.id; break; }
    }
  }
  if (!name) return;
  if (document.querySelectorAll?.('dialog[open]')?.length) {
    if (host) { phoneUnread++; renderStBar(); }
    return;
  }
  openPhone(phoneGroups().some(group => group.id === name) ? name : phoneContacts().find(contact => contact.name === name)?.id ?? null);
}

// Socials uses the active character in solo play, including the player's phone shortcut.
let socialEditor = null;
const canEditSocials = () => Boolean(host) && (sessionMode === 'local' ? Boolean(phoneOwner()) : !phoneAsPlayer) && phoneEnabled();
const socialNumber = number => number.toLocaleString('en-US');
function renderSocials(owner) {
  const editable = canEditSocials();
  const profiles = !host ? guest?.world?.phone?.socials ?? [] : owner ? World.socialsOf(host, owner.id)
    : editable ? World.socials(host) : [];
  const hasCharacter = owner || (editable && tableSheets().length);
  if (!editable || socialEditor?.owner !== owner?.id) socialEditor = null;
  $('social-owner-name').textContent = owner?.name ?? (hasCharacter ? 'All characters' : 'Choose a character to see their accounts.');
  $('social-form').hidden = !socialEditor;
  $('social-new').hidden = !editable || !hasCharacter || Boolean(socialEditor);
  const list = $('social-list');
  list.hidden = Boolean(socialEditor);
  if (socialEditor) return; // A world refresh must not replace an unfinished edit.
  list.replaceChildren();
  if (!host && guest?.world?.phone?.socialsTruncated) list.append(element('p', 'Some accounts could not fit in this update. Ask the Storyteller for their totals.', 'phone-note'));
  else if (!profiles.length && hasCharacter) list.append(element('p', editable
    ? 'Track a fictional channel or profile. No sign-in needed.' : 'No accounts yet. The Storyteller can add one.', 'phone-note'));
  for (const item of profiles) {
    const card = element('article', '', 'phone-group social-card');
    const name = owner ? '' : ' · ' + World.ownerName(host, item.owner);
    card.append(element('h3', item.platform + name), element('strong', '@' + item.handle));
    const stats = element('dl', '', 'social-grid');
    for (const key of World.socialMetrics) {
      const metric = element('div', '');
      metric.append(element('dt', World.socialLabel(key, item.platform)), element('dd', socialNumber(item[key])));
      stats.append(metric);
    }
    card.append(stats);
    if (editable) {
      const actions = element('div', '', 'social-actions');
      const remove = playerButton('Remove', () => {
        if (confirm('Remove ' + item.platform + ' @' + item.handle + ' and its history?')) socialChange(table => World.removeSocial(table, item.id));
      }, 'phone-pill danger-pill');
      actions.append(playerButton('Log change', () => editSocial(item, true), 'phone-pill'),
        playerButton('Edit', () => editSocial(item), 'phone-pill ghost-pill'), remove);
      card.append(actions);
      if (item.history.length) {
        const history = element('details', '', 'social-history');
        history.append(element('summary', 'Activity (' + item.history.length + ')'));
        for (const row of [...item.history].reverse()) {
          const entry = element('div', '');
          const title = [row.when && World.shortWhen(row.when), row.note].filter(Boolean).join(' · ');
          if (title) entry.append(element('strong', title));
          entry.append(element('p', World.socialMetrics.filter(key => row[key]).map(key =>
            (row[key] > 0 ? '+' : '') + socialNumber(row[key]) + ' ' + World.socialLabel(key, item.platform).toLowerCase()).join(' · ')));
          history.append(entry);
        }
        card.append(history);
      }
    }
    list.append(card);
  }
}
function editSocial(item, relative = false) {
  if (!canEditSocials()) return;
  const owner = phoneOwner();
  socialEditor = { owner: owner?.id, item, relative, inputs: {} };
  $('phone-feedback').textContent = '';
  $('social-title').textContent = relative ? item.platform + ' @' + item.handle : item ? 'Edit account' : 'Add account';
  const select = $('social-owner');
  select.replaceChildren();
  for (const sheet of tableSheets()) select.add(new Option(sheet.name, sheet.id));
  select.value = item?.owner ?? owner?.id ?? tableSheets()[0]?.id;
  $('social-owner-field').hidden = Boolean(owner || item);
  $('social-platform-field').hidden = $('social-handle-field').hidden = relative;
  $('social-platform').value = item?.platform ?? 'YouTube';
  $('social-handle').value = item?.handle ?? '';
  $('social-note').value = '';
  $('social-hint').textContent = relative ? 'Enter gains or losses, e.g. +120 or -5. Leave unchanged counts blank.' : 'Enter current totals. You can type any platform name.';
  $('social-save').textContent = relative ? 'Log change' : 'Save account';
  const grid = $('social-inputs');
  grid.replaceChildren();
  for (const key of World.socialMetrics) {
    const label = element('label', '');
    const caption = element('span', '');
    const input = element('input', '');
    input.type = 'text';
    input.inputMode = relative ? 'text' : 'numeric';
    input.pattern = relative ? '(?:[+]|-)?[0-9]+' : '[0-9]+';
    input.maxLength = relative ? 13 : 12;
    input.placeholder = relative ? 'Now ' + socialNumber(item[key]) : '0';
    input.value = !relative && item ? String(item[key]) : '';
    socialEditor.inputs[key] = input;
    label.append(caption, input);
    grid.append(label);
    if (key === 'followers') {
      $('social-platform').oninput = () => { caption.textContent = World.socialLabel(key, $('social-platform').value.trim()); };
      $('social-platform').oninput();
    } else caption.textContent = World.socialLabel(key, $('social-platform').value);
  }
  renderSocials(owner);
  $('phone-socials-view').scrollTop = 0;
  (relative ? socialEditor.inputs.followers : item ? $('social-handle') : $('social-platform')).focus();
}
function socialChange(change) {
  if (!canEditSocials()) return;
  if (!changeWorld(change)) { $('phone-feedback').textContent = $('world-feedback').textContent; return; }
  closeSocialEditor();
}
function closeSocialEditor() {
  socialEditor = null;
  $('phone-feedback').textContent = '';
  renderSocials(phoneOwner());
}

// Buttons and forms of the phone dialog and the call panel.
function wirePhone() {
  $('phone-send').addEventListener('submit', event => {
    event.preventDefault();
    const group = phoneGroups().find(item => item.id === phoneContact);
    if (group) {
      try {
        sendGroupText(group, $('phone-text').value);
        $('phone-text').value = '';
        $('phone-feedback').textContent = '';
      } catch (error) { $('phone-feedback').textContent = error.message; }
      return;
    }
    const contact = phoneContacts().find(item => item.id === phoneContact);
    if (!contact) return;
    if (host && phoneFrom === 'in') { $('phone-receive').onclick(); return; }
    try {
      sendPhoneText(World.textTo(contact.name, $('phone-text').value));
      $('phone-text').value = '';
      $('phone-feedback').textContent = '';
    } catch (error) { $('phone-feedback').textContent = error.message; }
  });
  $('phone-text').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); $('phone-send-out').click(); }
  });
  $('phone-receive').onclick = () => {
    const contact = phoneContacts().find(item => item.id === phoneContact);
    if (!host || !contact) return;
    try {
      if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first, then add the reply.');
      const text = World.textFrom(contact.name, $('phone-text').value);
      const seat = contact.owner === 'all' ? null : host.seats.find(item => item.sheetId === contact.owner);
      if (sessionMode !== 'local' && contact.owner !== 'all' && (!seat || seat.banned || !World.hasPhone(host, seat.sheetId))) throw Error('No reachable character for this contact.');
      const target = sessionMode === 'local' ? { audience: '' } : seat ? { audience: seat.id } :
        { audience: contact.id, channel: contact.name, recipients: host.seats.filter(s => !s.banned && s.sheetId && World.hasPhone(host, s.sheetId)).map(s => s.id) };
      commit({ id: id(), kind: 'narration', author: 'Storyteller', text, ...target });
      $('phone-text').value = '';
      $('phone-feedback').textContent = '';
    } catch (error) { $('phone-feedback').textContent = error.message; }
  };
  $('phone-back').onclick = () => { phoneContact = null; renderPhone(); };
  $('phone-app-messages').onclick = () => { phoneApp = 'messages'; $('phone-feedback').textContent = ''; renderPhone(); };
  $('phone-app-socials').onclick = () => { phoneApp = 'socials'; $('phone-feedback').textContent = ''; renderPhone(); };
  $('social-new').onclick = () => editSocial(null);
  $('social-cancel').onclick = closeSocialEditor;
  $('social-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!socialEditor || phoneApp !== 'socials' || socialEditor.owner !== phoneOwner()?.id) return;
    const { owner, item, relative, inputs } = socialEditor;
    const data = { owner: owner ?? $('social-owner').value, platform: $('social-platform').value,
      handle: $('social-handle').value, note: $('social-note').value };
    for (const key of World.socialMetrics) data[key] = Number(inputs[key].value);
    socialChange(table => World.saveSocial(table, data, item?.id ?? id(), relative));
  });
  $('phone-app-maps').onclick = () => { phoneApp = 'maps'; $('phone-feedback').textContent = ''; renderPhone(); };
  $('phone-call').onclick = () => {
    if (!host) return startPlayerCall();
    if (!phoneAsPlayer) return startCall();
    if (sessionMode === 'local') return startSoloCallOut();
    const peer = mockPhonePeer();
    if (peer && !call && phoneContacts().some(contact => contact.id === phoneContact)) {
      mockAct(peer, { type: 'call-out', id: id(), contactId: phoneContact });
      $('phone-dialog').close();
    }
  };
  $('player-phone').onclick = () => openPhone(null, { asPlayer: true });
  $('phone-call-to').onchange = () => { const contact = phoneContacts().find(item => item.id === phoneContact); if (contact) renderCallTargets(contact); };
  $('call-accept').onclick = () => playerCall ? playerCallAction('accept') : answerIncoming(true);
  $('call-decline').onclick = () => playerCall ? playerCallAction('decline') : answerIncoming(false);
  $('call-hangup').onclick = () => { if (playerCall) playerCallAction('hangup'); else endCall('ended'); };
  $('phone-add').addEventListener('submit', event => {
    event.preventDefault();
    ensurePhoneNumbers();
    try {
      setHost(World.addContact(host, { name: $('phone-add-name').value, owner: $('phone-add-owner').value }, id()));
      refreshWorld();
      broadcastWorld();
      $('phone-add-name').value = '';
      $('phone-feedback').textContent = '';
      renderPhone();
    } catch (error) { $('phone-feedback').textContent = error.message; }
  });
  $('phone-group-add').addEventListener('submit', event => {
    event.preventDefault();
    const picked = [...$('phone-group-people').querySelectorAll('input:checked')].map(input => input.value);
    try {
      setHost(World.addGroup(host, { name: $('phone-group-name').value,
        members: picked.filter(value => value.startsWith('sheet:')).map(value => value.slice(6)),
        contacts: picked.filter(value => value.startsWith('contact:')).map(value => value.slice(8)) }, id()));
      refreshWorld();
      broadcastWorld();
      $('phone-group-name').value = '';
      for (const input of $('phone-group-people').querySelectorAll('input')) input.checked = false;
      $('phone-feedback').textContent = '';
      renderPhone();
    } catch (error) { $('phone-feedback').textContent = error.message; }
  });
  $('phone-region').onchange = () => { if (changeWorld(table => World.setPhoneRegion(table, $('phone-region').value))) renderPhone(); };
  $('phone-open').onclick = () => openPhone();
  $('tool-phone').onclick = () => openPhone();
}
