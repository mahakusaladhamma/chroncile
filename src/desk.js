"use strict";

const $ = id => document.getElementById(id);
const key = 'chronicledesk-web-v1:';
// The AI Storyteller and LLM Lab need the Windows app (or a paired Wi-Fi browser): a hosted web page such as
// GitHub Pages cannot reach the local model servers, so it hides every AI control.
const webOnly = globalThis.location?.protocol === 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(globalThis.location.hostname) && !ChronicleStoryteller.pairedWifi;
document.documentElement.toggleAttribute?.('data-web-only', webOnly);

const theme = $('appearance-theme');
const deviceTheme = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
let themePreference = 'system';
const themes = { system: null, light: ['light'], dark: ['dark'], sepia: ['light', 'sepia'], midnight: ['dark', 'midnight'], neon: ['dark', 'neon'] };
const setTheme = value => {
  themePreference = Object.hasOwn(themes, value) ? value : 'system';
  const [base, palette] = themes[themePreference] ?? [deviceTheme?.matches ? 'dark' : 'light'];
  document.documentElement.dataset.theme = base;
  if (palette) document.documentElement.dataset.palette = palette;
  else delete document.documentElement.dataset.palette;
  theme.value = themePreference;
};
try { setTheme(localStorage.getItem(key + 'appearance')); } catch { setTheme('system'); }
deviceTheme?.addEventListener?.('change', () => { if (themePreference === 'system') setTheme('system'); });
theme.addEventListener('change', () => {
  setTheme(theme.value);
  try {
    localStorage.setItem(key + 'appearance', themePreference);
    $('appearance-note').textContent = 'Only changes this browser.';
  } catch {
    $('appearance-note').textContent = 'Applied for this tab. The browser could not save the choice.';
  }
});

// A Oneshot may bring its own accent and texture to the table; players can turn that off.
let scenarioThemes = true;
try { scenarioThemes = localStorage.getItem(key + 'scenario-theme') !== 'off'; } catch { /* Default on. */ }
$('appearance-scenario').checked = scenarioThemes;
$('appearance-scenario').addEventListener('change', () => {
  scenarioThemes = $('appearance-scenario').checked;
  try { localStorage.setItem(key + 'scenario-theme', scenarioThemes ? 'on' : 'off'); } catch { /* Applies to this tab. */ }
  void applyScenarioTheme(host);
});
async function applyScenarioTheme(table) {
  const root = document.documentElement;
  const scenario = table?.scenarioId && scenarioThemes ? (await loadOneshots().catch(() => null))?.get(table.scenarioId) : null;
  if (table && host !== table) return;
  if (scenario?.accent) {
    root.style?.setProperty?.('--scene-accent', scenario.accent);
    root.dataset.scenarioTheme = scenario.scenarioId;
    if (scenario.texture) root.dataset.texture = scenario.texture; else delete root.dataset.texture;
  } else {
    root.style?.removeProperty?.('--scene-accent');
    delete root.dataset.scenarioTheme;
    delete root.dataset.texture;
  }
}

const readingFont = $('appearance-font');
const setReadingFont = value => {
  const valid = ['clear','humanist','book','classic','typewriter'].includes(value) ? value : 'clear';
  document.documentElement.dataset.readingFont = valid;
  readingFont.value = valid;
};
try { setReadingFont(localStorage.getItem(key + 'reading-font')); } catch { setReadingFont('clear'); }
globalThis.addEventListener?.('pageshow', () => { readingFont.value = document.documentElement.dataset.readingFont; });
readingFont.addEventListener('change', () => {
  setReadingFont(readingFont.value);
  try {
    localStorage.setItem(key + 'reading-font', readingFont.value);
    $('appearance-font-note').textContent = 'Applies to the journal and message box in this browser.';
  } catch {
    $('appearance-font-note').textContent = 'Applied for this tab. The browser could not save the choice.';
  }
});

// Private IPv4 over plain HTTP has no Web Locks or Web Crypto subtle API.
const lanGuestPage = globalThis.location?.protocol === 'http:' && /^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)\d/.test(location.hostname);
if (lanGuestPage) {
  document.documentElement.dataset.lanGuest = '';
  $('heading').textContent = 'Join a LAN table';
  $('subtitle').textContent = 'Guest access on your local network';
}
$('lan-guest-notice').hidden = !lanGuestPage;
if (lanGuestPage || globalThis.location?.hostname === '127.0.0.1' || globalThis.location?.hostname === 'localhost') $('download-windows').hidden = true;
const limits = { code: 32000, packet: 12000, entry: 2000, seats: 7 };
const connectionTimeout = 65000;
const discoveryServer = { urls: 'stun:stun.cloudflare.com:3478' };
const addressLabels = new Map([
  ['host', 'local network'],
  ['srflx', 'public address found by STUN'],
  ['prflx', 'address found during connection checks'],
  ['relay', 'relay address']
]);
const id = () => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // getRandomValues is also available on HTTP LAN origins. Never downgrade to Math.random.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
};
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const read = name => JSON.parse(localStorage.getItem(key + name) ?? 'null');
const write = (name, value) => {
  try { localStorage.setItem(key + name, JSON.stringify(value)); }
  catch { throw Error('Could not save in this browser. Storage may be full or blocked. Export your journal, then free up space.'); }
};
const isTable = table => Boolean(table) && validId(table.id) && typeof table.title === 'string' &&
  Object.hasOwn(rulesets, table.rules) && Array.isArray(table.seats) && Array.isArray(table.entries);
function readTable(tableId) {
  try {
    const table = read('table:' + tableId);
    return isTable(table) ? table : null;
  } catch { return null; }
}
function status(message) {
  const target = $('create-setup').open ? 'create-feedback' : $('join-setup').open ? 'join-feedback' : 'status';
  $(target).textContent = message;
}
// Status plus a toast for a few seconds: things other people did at the table should not hide in the status line.
function notify(message, tone = '') {
  status(message);
  const box = $('toasts');
  const toast = document.createElement('p');
  toast.className = 'toast';
  toast.textContent = message;
  if (tone) toast.dataset.tone = tone;
  box.append(toast);
  while (box.children.length > 3) box.children[0].remove?.() ?? box.children.shift?.();
  try { if (!box.matches?.(':popover-open')) box.showPopover?.(); } catch { /* Without popover support it stays in the page. */ }
  if (typeof setTimeout === 'function') setTimeout(() => {
    toast.remove?.();
    try { if (!box.children.length && box.matches?.(':popover-open')) box.hidePopover?.(); } catch { /* Ignore. */ }
  }, 6000);
}
const option = (element, value, label) => element.add(new Option(label, value));
const clean = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : '';

const { drawDie, rollV20, resolve: resolveV20, formatOutcome } = ChronicleDice;

const { attributes, abilities, rollTraits, rollAbilities, traitDots, normalizeSheet, derivePool, sheetFields, isMortal, vampireOnly, parseRatedList } = ChronicleSheets;

const rulesets = {
  'v20@1': {
    label: 'Vampire V20',
    fields: [
      { name: 'attribute', label: 'Attribute', groups: rollTraits, initial: 'Dexterity' },
      { name: 'attributeDots', label: 'Attribute dots', min: 0, max: 10, initial: 2 },
      { name: 'ability', label: 'Ability', groups: rollAbilities, initial: 'Stealth', none: 'None' },
      { name: 'abilityDots', label: 'Ability dots', min: 0, max: 10, initial: 1 },
      { name: 'difficulty', label: 'Difficulty', min: 2, max: 10, initial: 6 },
      { name: 'specialty', label: 'Specialty' }
    ],
    pool: ({ ability, attributeDots, abilityDots }) => attributeDots + (ability ? abilityDots : 0),
    title: ({ attribute, ability, attributeDots, abilityDots }) => ability ? `${attribute} ${attributeDots} + ${ability} ${abilityDots}` : `${attribute} ${attributeDots}`,
    hint: ({ ability, abilityDots }) => {
      if (!ability || abilityDots !== 0) return '';
      if (abilities.Skills.includes(ability)) return 'Untrained Skill: V20 raises the difficulty by 1. Adjust it above.';
      if (abilities.Knowledges.includes(ability)) return 'V20 does not allow a Knowledge roll with 0 dots without Storyteller permission.';
      return '';
    }
  },
  'freeform@1': {
    label: 'Freeform',
    fields: [{ name: 'sides', label: 'Die sides', min: 2, max: 100, initial: 20 }],
    roll({ sides }) { return `d${sides} → ${drawDie(sides)}`; }
  }
};

let host, guest, activeInvite, releaseHost, openingHost = false;
let sessionMode = 'guest';
const peers = new Set();
const guestEntries = new Map();
const coopTools = "table-tools@1";
const rollRequests = new Map();
let relayConnection, relayHostKey, relayInvite, relayClaim;
let meteredHost, meteredInvite, latestMeteredLink;
let networkSettings = {};
try { networkSettings = read('network-settings') || {}; } catch { /* Settings can be entered again. */ }
let outgoingPairingType;
let joinNoticePeer, reviewPeer, moderation, openSeat;
let featuredChronicle;
let oneshotsLoad;
const scenarioIdPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
function loadOneshots() {
  if (!oneshotsLoad) {
    oneshotsLoad = (async () => {
      const embedded = $('oneshots-data');
      const data = embedded?.textContent ? JSON.parse(embedded.textContent) : await (async () => {
        const response = await fetch('./scenarios/oneshots.json');
        if (!response.ok) throw Error('Oneshot file is unavailable.');
        return response.json();
      })();
      if (!Array.isArray(data?.scenarios) || data.scenarios.length < 1 || data.scenarios.length > 32) throw Error('Invalid Oneshot catalog.');
      const catalog = new Map();
      const legacy = data.legacy ?? [];
      if (!Array.isArray(legacy) || legacy.length > 32) throw Error('Invalid archived Oneshots.');
      for (const [items,archived] of [[data.scenarios,false],[legacy,true]]) for (const { id: scenarioId, title, premise, opening, player, world, language, accent, tone, duration, texture, intro } of items) {
        if (typeof scenarioId !== 'string' || !scenarioIdPattern.test(scenarioId) || catalog.has(scenarioId) ||
            !clean(title,80) || !clean(premise,600) || !clean(opening,limits.entry) ||
            !Array.isArray(world) || !world.length || world.some(section => typeof section !== 'string' || !section.trim())) {
          throw Error('Invalid Oneshot definition.');
        }
        // A prebuilt character's introduction: player-facing only, short titled sections.
        if (intro !== undefined && (!Array.isArray(intro) || intro.length > 6 ||
            intro.some(part => !clean(part?.title, 40) || !clean(part?.text, 900)))) throw Error('Invalid Oneshot character introduction.');
        const guide = world.join('\n\n');
        if (guide.length > ChronicleStoryteller.scenarioGuideLimit) throw Error('Oneshot guide exceeds the Storyteller prompt limit.');
        catalog.set(scenarioId, { scenarioId, title, premise, opening, player:normalizeSheet(player), guide, archived, language,
          accent: typeof accent === 'string' && /^#[0-9a-f]{6}$/iu.test(accent) ? accent : '',
          tone: clean(tone, 60) ? tone.trim() : '', duration: clean(duration, 30) ? duration.trim() : '',
          texture: ['paper', 'neon'].includes(texture) ? texture : '',
          intro: (intro ?? []).map(part => ({ title: part.title.trim(), text: part.text.trim() })) });
      }
      return catalog;
    })().catch(error => { oneshotsLoad = null; throw error; });
  }
  return oneshotsLoad;
}

async function renderOneshots() {
  const panel = $('oneshots-status');
  const retry = $('oneshots-retry');
  retry.hidden = true;
  panel.hidden = false;
  panel.textContent = 'Loading adventures...';
  try {
    const catalog = await loadOneshots();
    $('oneshots-list').replaceChildren(...[...catalog.values()].filter(scenario => !scenario.archived).map(scenario => {
      const card = element('article', '', 'oneshot-card');
      card.lang = scenario.language || 'en';
      card.dataset.scenario = scenario.scenarioId;
      if (scenario.accent) card.style.setProperty?.('--accent', scenario.accent);
      const button = playerButton('Start new game', () => startOneshot(scenario));
      button.dataset.scenario = scenario.scenarioId;
      button.setAttribute('aria-label', scenario.title + ': Start new game');
      const meta = element('ul', '', 'oneshot-meta');
      for (const item of [scenario.duration, scenario.tone, scenario.player?.name && 'Play as ' + scenario.player.name + (scenario.player.clan ? ' (' + scenario.player.clan + ')' : '')])
        if (item) meta.append(element('li', item));
      const progress = element('p', '', 'oneshot-progress');
      progress.hidden = true;
      let introCard = null;
      if (scenario.intro.length && scenario.player?.name) {
        introCard = element('details', '', 'oneshot-intro');
        introCard.append(element('summary', 'Meet ' + scenario.player.name), ...introSections(scenario.intro));
      }
      const actions = element('div', '', 'button-row oneshot-actions');
      actions.append(button);
      card.append(element('h3', scenario.title), meta, element('p', scenario.premise, 'muted'), ...(introCard ? [introCard] : []), progress, actions);
      return card;
    }));
    panel.hidden = true;
    refreshOneshotProgress();
  } catch {
    panel.textContent = 'Oneshots could not be loaded. Existing chronicles are still available.';
    retry.hidden = false;
  }
}

function introSections(parts) {
  return parts.map(part => {
    const section = element('section', '', 'intro-section');
    section.append(element('h3', part.title), ...part.text.split(/\n\s*\n/u).map(text => element('p', text.trim())));
    return section;
  });
}
// The prebuilt character's introduction, shown when a Oneshot starts and from More > Your character.
let introThen = null;
async function showCharacterIntro(table, then = null) {
  const scenario = table?.scenarioId ? (await loadOneshots().catch(() => null))?.get(table.scenarioId) : null;
  if (!scenario?.intro?.length || host?.id !== table.id) { then?.(); return false; }
  $('table-more').hidePopover?.();
  const sheet = tableSheets().find(item => item.name === scenario.player?.name) ?? tableSheets()[0];
  $('intro-heading').textContent = scenario.player?.name ?? sheet?.name ?? '';
  $('intro-concept').textContent = [scenario.player?.clan, scenario.player?.concept].filter(Boolean).join(' · ');
  $('intro-kicker').textContent = 'Your character in ' + scenario.title;
  $('intro-body').replaceChildren(...introSections(scenario.intro));
  $('intro-sheet').hidden = !sheet;
  $('intro-sheet').onclick = () => { introThen = null; $('intro-dialog').close(); openSheetEditor(sheet, true); };
  $('intro-done').textContent = then ? 'Begin' : 'Close';
  introThen = then;
  if (!$('intro-dialog').open) $('intro-dialog').showModal();
  return true;
}
$('intro-done').onclick = $('close-intro').onclick = () => $('intro-dialog').close();
// A header close button uses the dialog's own Cancel or Close action when it has one, so its cleanup runs.
document.addEventListener?.('click', event => {
  const button = event.target?.closest?.('[data-dismiss]');
  if (!button) return;
  const action = button.dataset.dismiss && $(button.dataset.dismiss);
  if (action && !action.disabled) action.click();
  else button.closest('dialog')?.close();
});
$('intro-dialog').addEventListener('close', () => { const next = introThen; introThen = null; next?.(); });
$('tool-intro').onclick = () => void showCharacterIntro(host);
async function startOneshot({scenarioId, title, opening, player}) {
  if (host || guest || openingHost) return;
  const table = { id:id(), title, scenarioId, rules:'v20@1', seats:[], turns:[],
    ...(scenarioId === ArchiveScene.scenarioId ? {archiveVersion:ArchiveScene.version} : {}),
    ...(scenarioId === SceneLog.scenarioId ? {sceneProtocol:SceneLog.version} : {}),
    sheets:[{...player,id:id(),revision:1}],
    entries:[{id:id(),kind:'narration',style:'scene',author:'Storyteller',audience:'',at:Date.now(),text:opening}]
  };
  try {
    await openHost(table, true, 'local');
    if (host?.id === table.id) await showCharacterIntro(table, () => { if (host?.id === table.id && !aiSettings.model) $('storyteller-settings').onclick(); });
  } catch (error) { status(error.message); }
}

async function scenarioGuide(table) {
  if (!table?.scenarioId) return '';
  const scenario = (await loadOneshots().catch(() => null))?.get(table.scenarioId);
  if (!scenario) throw Error('This Oneshot guide is unavailable. Use a ChronicleDesk build that includes this scenario.');
  return scenario;
}

const seatCloseMessages = {
  declined: 'The Storyteller declined your join request.',
  kicked: 'The Storyteller disconnected you. Ask for a fresh invite to rejoin your seat.',
  banned: 'The Storyteller has banned this seat from the chronicle.',
  revoked: 'The Storyteller revoked this invite. Ask for a fresh link.'
};
let screen = 0;
let mode = 'narration';
const pairingSetting = key + 'pairing-fallback';
let pairingEnabled = lanGuestPage;
try { pairingEnabled = lanGuestPage || localStorage.getItem(pairingSetting) === 'on'; } catch { /* Keep the default without storage. */ }



function encode(type, invite, table, sdp, waitForPlayer = false) {
  return 'CD1.' + btoa(JSON.stringify({ type, invite, table, sdp, waitForPlayer })).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(raw, type) {
  const code = raw.trim();
  try {
    if (code.length > limits.code || !/^CD1\.[A-Za-z0-9_-]+$/.test(code)) throw Error();
    const data = JSON.parse(atob(code.slice(4).replaceAll('-', '+').replaceAll('_', '/')));
    if (data.type !== type || !validId(data.invite) || !validId(data.table) || typeof data.sdp !== 'string' ||
        !data.sdp.startsWith('v=0') || !/^a=candidate:/m.test(data.sdp)) throw Error();
    return data;
  } catch {
    throw Error(`Paste a complete ChronicleDesk ${type} code.`);
  }
}

function currentAnswer(raw, peer) {
  const answer = decode(raw, 'answer');
  if (answer.invite !== peer.invite || answer.table !== host.id) throw Error('This answer belongs to a different offer.');
  return answer;
}

async function readPairingFile(file) {
  if (file.size > limits.code + 5) throw Error('This file is too large to be a ChronicleDesk pairing file.');
  return (await file.text()).trim();
}

function acceptPairingFile(type, getContext, validate, message) {
  const input = $(type + '-file');
  const announce = type === "answer" ? inviteStatus : status;
  let latest = 0;
  input.onchange = async () => {
    const file = input.files[0];
    const context = getContext();
    const selection = ++latest;
    input.value = '';
    if (!file || context === null) return;
    const stillCurrent = () => selection === latest && context === getContext();
    try {
      const code = await readPairingFile(file);
      if (!stillCurrent()) return;
      validate(code, context);
      $(type).value = code;
      $(type + '-file-label').textContent = file.name || 'Pairing file loaded';
      $(type + '-paste').open = false;
      announce(message);
    } catch (error) {
      if (stillCurrent()) announce(error.message);
    }
  };
}

function splitOffer(sdp) {
  const candidates = [];
  const description = [];
  let sdpMLineIndex = -1;
  for (const line of sdp.split(/\r?\n/)) {
    if (line.startsWith('m=')) {
      sdpMLineIndex++;
      description.push(line.replace(/^(m=\S+\s+)[1-9]\d*(?=\s)/, (_, prefix) => prefix + '9'));
    } else if (line.startsWith('c=IN ')) {
      description.push('c=IN IP4 0.0.0.0');
    } else if (line.startsWith('a=candidate:')) {
      if (sdpMLineIndex < 0) throw Error('The offer has a candidate outside its media section.');
      candidates.push({ candidate: line.slice(2), sdpMLineIndex });
    } else if (line !== 'a=end-of-candidates') {
      description.push(line);
    }
  }
  return { sdp: description.join('\r\n'), candidates };
}

function candidateSummary(sdp) {
  const groups = new Map();
  for (const line of sdp.match(/^a=candidate:[^\r\n]+/gm) ?? []) {
    const [, , protocol, , address, , , type] = line.trim().split(/\s+/);
    if (!address || !addressLabels.has(type) || !/^(?:tcp|udp)$/i.test(protocol)) continue;
    const family = address.includes(':') ? 'IPv6' : /^\d+(?:\.\d+){3}$/.test(address) ? 'IPv4' : 'hostname';
    const category = `${family}/${protocol.toUpperCase()} ${type}`;
    groups.set(category, (groups.get(category) ?? 0) + 1);
  }
  return [...groups].map(([category, count]) => `${category} ×${count}`).join(', ') || 'none';
}

function gather(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', changed);
      pc.removeEventListener('signalingstatechange', changed);
      if (error) reject(Error(error)); else resolve();
    }
    function changed() {
      if (pc.signalingState === 'closed') finish('Pairing closed.');
      else if (pc.iceGatheringState === 'complete') finish();
    }
    const timer = setTimeout(() => finish('Gathering network addresses timed out. Try fresh codes.'), 20000);
    pc.addEventListener('icegatheringstatechange', changed);
    pc.addEventListener('signalingstatechange', changed);
    changed();
  });
}

function readTurnFields() {
  const urls = $('turn-url').value.trim();
  const username = $('turn-username').value.trim();
  const credential = $('turn-password').value;
  if (!urls && !username && !credential) return null;
  if (!/^turns?:(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/i.test(urls)) {
    throw Error('Enter a TURN provider URL starting with turn: or turns:.');
  }
  if (!username || !credential) throw Error('Enter the TURN username and password, or clear all three relay fields to pair directly.');
  return { urls, username, credential };
}

function newPeer(invite, managedIce = []) {
  const iceServers = [discoveryServer, ...(networkSettings.turn ? [networkSettings.turn] : managedIce)];
  const relayConfigured = iceServers.some(server => [server.urls].flat().some(url => /^turns?:/i.test(url)));
  const peer = { invite, pc: new RTCPeerConnection({ iceServers }), queue: [], candidates: new Set(), relayConfigured, relayErrors: new Set() };
  peers.add(peer);
  peer.pc.onicecandidate = event => {
    if (event.candidate?.type) peer.candidates.add(event.candidate.type);
    showNetwork(peer);
  };
  peer.pc.onicecandidateerror = event => {
    if (!/^turns?:/i.test(event.url) || !Number.isInteger(event.errorCode)) return;
    peer.relayErrors.add(event.errorCode);
    showNetwork(peer);
  };
  peer.pc.onicegatheringstatechange = () => showNetwork(peer);
  peer.pc.oniceconnectionstatechange = () => showNetwork(peer);
  peer.pc.onconnectionstatechange = () => {
    showNetwork(peer);
    if (peer.closed || peer.closing) return;
    if (peer.pc.connectionState === 'failed' && !peer.deferredCandidates) drop(peer, pairingFailure(peer));
    else if (peer.pc.connectionState === 'disconnected' && peer.metered && peer.channel?.readyState === 'open') watchMeteredDisconnect(peer);
    else if (peer.pc.connectionState === 'connected') {
      clearTimeout(peer.disconnectTimer);
      peer.disconnectTimer = null;
      if (peer === guest?.peer && guest.admitted) {
        $('guest-connection').textContent = 'Connected as ' + guest.character + '.';
        $('post').disabled = Boolean(guest.pending);
      }
    }
    if (host && peer.seat && !peer.closed && !peer.closing) renderSeats();
    if (peer.pc.connectionState === 'connected') void describeRoute(peer);
  };
  return peer;
}

function showNetwork(peer) {
  if (peer.closed) return;
  const { pc } = peer;
  const addresses = [...peer.candidates].map(type => addressLabels.get(type) ?? type);
  $('network').textContent = `Connection: ${pc.connectionState} (ICE ${pc.iceConnectionState}). Address discovery: ${pc.iceGatheringState}. Addresses found: ${addresses.join(', ') || 'none yet'}.`;
  if (!peer.relayConfigured) {
    $('network').textContent += ' TURN is off in this browser.';
  } else if (pc.iceGatheringState === 'complete' && !peer.candidates.has('relay')) {
    $('network').textContent += ' TURN is configured, but this browser found no relay address.';
    if (peer.relayErrors.size) {
      $('network').textContent += ` TURN error codes: ${[...peer.relayErrors].join(', ')}.`;
    }
  }
  if (pc.iceGatheringState === 'complete' && pc.localDescription) {
    $('network').textContent += ` Local candidates: ${candidateSummary(pc.localDescription.sdp)}.`;
  }
  if (peer.remoteCandidates) {
    $('network').textContent += ` Remote candidates: ${peer.remoteCandidates}.`;
  }
  if (peer.route) $('network').textContent += ` Selected route: ${peer.route}.`;
}

async function describeRoute(peer) {
  try {
    const stats = await peer.pc.getStats();
    const transport = [...stats.values()].find(item => item.type === 'transport' && item.selectedCandidatePairId);
    const pair = stats.get(transport?.selectedCandidatePairId);
    if (!pair) return;
    const types = [pair.localCandidateId, pair.remoteCandidateId].map(candidate => stats.get(candidate)?.candidateType);
    peer.route = types.includes('relay') ? 'TURN relay' : 'direct';
    showNetwork(peer);
  } catch { /* ICE diagnostics are still available. */ }
}

function pairingFailure(peer) {
  const retry = peer.metered ? 'Rejoin the table and check Connection details.' : 'Generate fresh codes and check Connection details.';
  if (['connected', 'completed'].includes(peer.pc.iceConnectionState)) {
    return 'ICE found a route, but the data channel did not open. ' + retry;
  }
  if (!peer.relayConfigured) return 'WebRTC could not connect. Try another network or configure a TURN relay. ' + retry;
  if (!peer.candidates.has('relay')) return 'WebRTC could not connect. This browser found no relay address. Check the TURN URL and credentials. ' + retry;
  return 'WebRTC could not connect even with a relay address available. Check Connection details on both browsers.';
}

function watchPairing(peer) {
  clearTimeout(peer.timer);
  if (peer.closed || peer.channel?.readyState === 'open') return;
  peer.timer = setTimeout(() => {
    if (peer.channel?.readyState !== 'open') drop(peer, pairingFailure(peer));
  }, connectionTimeout);
}

function watchMeteredDisconnect(peer) {
  if (peer.disconnectTimer) return;
  if (peer === guest?.peer && guest.admitted) {
    $('guest-connection').textContent = 'Connection interrupted. Checking whether it returns…';
    $('post').disabled = true;
  }
  peer.disconnectTimer = setTimeout(() => {
    peer.disconnectTimer = null;
    if (peer.pc.connectionState === 'disconnected') drop(peer, 'The connection did not recover.');
  }, meteredGrace);
}

function drop(peer, message, notifyRelay = true) {
  if (!peer || peer.closed) return;
  peer.closed = true;
  clearTimeout(peer.timer);
  clearTimeout(peer.disconnectTimer);
  peer.metered?.socket?.close();
  peer.pc?.close();
  if (peer.metered?.link?.peer === peer) peer.metered.link.peer = null;
  if (peer.relay?.asHost) {
    peer.relay.players.delete(peer.relayId);
    if (notifyRelay && peer.relay.active) {
      peer.relay.rejected.add(peer.relayId);
      send(peer, { type: 'close' });
    }
  } else if (peer.relay) {
    stopRelay(peer.relay);
  }
  peers.delete(peer);
  if (peer === activeInvite) {
    activeInvite = null;
    $('answer-form').hidden = true;
    $('outgoing').hidden = true;
  }
  if (host) renderSeats();
  if (peer === guest?.peer) {
    $('post').disabled = true;
    setGuestCheckBusy(true);
    if (editingEntry?.posting) {
      editingEntry.posting = false;
      $('entry-edit-save').disabled = false;
      $('entry-edit-feedback').textContent = 'Disconnected before confirming this edit. Rejoin to check or retry it.';
    }
    $('send-state').textContent = guest.pending ? 'Your last action is unconfirmed. It will be resent when you rejoin.' : '';
    $('outgoing').hidden = true;
    $('start-checks').hidden = true;
    $('guest-connection').textContent = message || 'Disconnected. Ask the Storyteller for a fresh invite.';
    $('rejoin-metered').hidden = !peer.metered || Boolean(peer.closing);
    if (peer.closing && peer.metered) rememberMeteredGuest(null);
    if (peer.metered && !peer.closing) scheduleMeteredGuest(guest);
    status('');
  } else if (message) status(message);
}

function flush(peer) {
  const channel = peer.channel;
  try {
    while (channel.readyState === 'open' && channel.bufferedAmount < 65536 && peer.queue.length) {
      channel.send(peer.queue.shift());
    }
  } catch { drop(peer, 'The connection stopped sending. Rejoin using a fresh offer.'); }
}

function send(peer, packet) {
  if (peer.relay) {
    if (peer.relay.active) peer.relay.outbox.push({ to: peer.relayId, packet });
    return;
  }
  peer.queue.push(JSON.stringify(packet));
  flush(peer);
}

function closePlayer(peer, reason) {
  if (!peer || peer.closed || peer.closing) return;
  peer.closing = true;
  if (peer.metered?.link) revokeMeteredLink(peer.metered.link);
  const packet = { type: 'close', reason };
  if (peer.relay) {
    peer.relay.rejected.add(peer.relayId);
    send(peer, packet);
    drop(peer, null, false);
  } else {
    clearTimeout(peer.timer);
    peer.queue.length = 0;
    send(peer, packet);
    if (!peer.closed) peer.timer = setTimeout(() => drop(peer), 2000);
    renderSeats();
  }
}

const validMeteredKey = value => typeof value === 'string' && /^pk_live_[A-Za-z0-9_-]{1,248}$/.test(value);
const validMeteredPeer = value => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value);
const validSignalSdp = value => typeof value === 'string' && value.length <= limits.code && /^v=0\r?\n/.test(value);
const inviteLifetime = 30 * 60 * 1000;
const meteredGrace = 12000;
const meteredRetryDelays = [1000, 3000, 7000, 15000, 30000];
// About five minutes of guest retries: the five delays above, then every 30 seconds.
const guestRetryLimit = 14;
const meteredChannel = invite => 'chronicledesk-' + invite;
const meteredApp = 'chronicledesk/1';

// A discovery message contains no seat credential or SDP. A replacement host
// must prove it has the original invite secret before the guest sends anything.
async function meteredOfferProof(secret, from, to, invite, attempt, sdp, proof) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const message = encoder.encode(JSON.stringify([meteredApp, 'offer', from, to, invite, attempt, sdp]));
  if (proof !== undefined) {
    return typeof proof === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(proof) &&
      crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(proof), char => char.charCodeAt(0)), message);
  }
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, message))));
}

function canShareMeteredLink() {
  return globalThis.location?.protocol === 'https:' ||
    (globalThis.location?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname));
}

function openMetered(apiKey, onDirect, onLost, onChannel) {
  const endpoint = new URL('wss://rms.metered.ca/v1');
  endpoint.searchParams.set('key', apiKey);
  const socket = new WebSocket(endpoint);
  const pending = new Map();
  let closed = false;
  let welcomed = false;
  let rejectReady;
  const connection = { close: () => finish('Metered signaling was closed.', false) };
  const timeout = setTimeout(() => finish('Metered signaling timed out.'), 12000);

  function finish(message, notify = true) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    for (const request of pending.values()) request.fail(Error(message));
    socket.close();
    if (!welcomed) rejectReady(Error(message));
    else if (notify) onLost(message);
  }

  const request = frame => new Promise((resolve, reject) => {
    if (closed || !welcomed) return reject(Error('Metered signaling is disconnected.'));
    const requestId = id();
    const complete = (callback, result) => {
      clearTimeout(timer);
      pending.delete(requestId);
      callback(result);
    };
    const fail = error => complete(reject, error);
    const timer = setTimeout(() => fail(Error('Metered did not confirm delivery. Try again.')), 8000);
    pending.set(requestId, { ok: () => complete(resolve), fail });
    try { socket.send(JSON.stringify({ ...frame, requestId })); }
    catch { fail(Error('Could not send the Metered signaling message.')); }
  });

  connection.send = (to, data) => request({ type: 'send', to, data: { app: meteredApp, ...data } });
  connection.subscribe = channel => request({ type: 'subscribe', channel });
  connection.unsubscribe = channel => request({ type: 'unsubscribe', channel });
  connection.publish = (channel, data) => request({ type: 'publish', channel, data: { app: meteredApp, ...data } });

  const ready = new Promise((resolve, reject) => {
    rejectReady = reject;
    socket.onclose = ({ code }) => {
      finish(code === 4001 ? 'Metered rejected the publishable key. Check Settings.' : 'Metered signaling disconnected.');
    };
    socket.onmessage = ({ data: raw }) => {
      if (closed || typeof raw !== 'string' || raw.length > 65536) return;
      let frame;
      try { frame = JSON.parse(raw); } catch { return; }
      if (frame?.type === 'welcome' && !welcomed && validMeteredPeer(frame.peerId)) {
        welcomed = true;
        clearTimeout(timeout);
        connection.peerId = frame.peerId;
        const servers = frame.iceServers ?? frame.metadata?.iceServers;
        connection.iceServers = Array.isArray(servers) ? servers : [];
        resolve(connection);
      } else if (frame?.type === 'ack') {
        pending.get(frame.requestId)?.ok();
      } else if (frame?.type === 'error') {
        const message = {
          peer_not_found: 'The other browser is no longer available. Ask the Storyteller for a fresh invite.',
          send_not_authorized: 'Enable Send for the publishable key in Metered.',
          channel_not_authorized: 'Check the Metered publishable key permissions, including Send.',
          over_message_quota: 'Metered signaling has reached its message quota.'
        }[frame.code] || 'Metered could not deliver a signaling message.';
        pending.get(frame.requestId)?.fail(Object.assign(Error(message), { code: frame.code }));
      } else if (welcomed && frame?.type === 'direct' && frame.data?.app === meteredApp && validMeteredPeer(frame.from)) {
        onDirect(frame.from, frame.data);
      } else if (welcomed && frame?.type === 'message' && frame.data?.app === meteredApp && validMeteredPeer(frame.from)) {
        onChannel?.(frame.from, frame.channel, frame.data);
      }
    };
  });
  return { connection, ready };
}

function revokeMeteredLink(link) {
  if (!link) return;
  meteredHost?.links.delete(link.id);
  if (link.discovery) void meteredHost?.socket?.unsubscribe(meteredChannel(link.id)).catch(() => {});
  link.discovery = false;
  saveHostSession();
  if (link.peer && !link.peer.seat && !link.peer.closing) {
    if (link.peer.channel?.readyState === 'open') closePlayer(link.peer, 'revoked');
    else drop(link.peer);
  }
  if (link === latestMeteredLink) {
    latestMeteredLink = null;
    $('relay-share').hidden = true;
    $('relay-link').value = '';
    $('revoke-metered').hidden = true;
  }
}

function stopMeteredHost() {
  const session = meteredHost;
  if (!session) return;
  for (const link of session.links.values()) revokeMeteredLink(link);
  meteredHost = null;
  clearTimeout(session.retryTimer);
  session.socket?.close();
}

// Reload-safe hosting: the invite links (with their secrets and claimed seats) are kept in this browser, so a
// reloaded or reopened Storyteller tab can subscribe to the same discovery channels and players find it again.
// Leaving the table on purpose forgets them. Nothing here goes into backups or to players.
const hostSessionLifetime = 12 * 60 * 60 * 1000;
function saveHostSession() {
  if (!host || !meteredHost) return;
  const now = Date.now();
  const links = [...meteredHost.links.values()].filter(link => link.seatToken || link.expires > now)
    .map(link => ({ id: link.id, secret: link.secret, expires: link.expires, seatToken: link.seatToken ?? '' }));
  try {
    if (links.length) write('host-session:' + host.id, { savedAt: now, meteredKey: meteredHost.key, links });
    else localStorage.removeItem(key + 'host-session:' + host.id);
  } catch { /* Recovery after a reload is a convenience. */ }
}
function readHostSession(tableId) {
  let saved = null;
  try { saved = read('host-session:' + tableId); } catch { return null; }
  if (!saved || !Array.isArray(saved.links) || !Number.isFinite(saved.savedAt) || Date.now() - saved.savedAt > hostSessionLifetime) return null;
  return saved;
}
function forgetHostSession(tableId) {
  try { localStorage.removeItem(key + 'host-session:' + tableId); sessionStorage.removeItem(key + 'hosting'); } catch { /* Optional storage. */ }
}
async function restoreMeteredHost() {
  if (!host || meteredHost || sessionMode !== 'coop') return;
  const saved = readHostSession(host.id);
  if (!saved || !networkSettings.meteredKey || saved.meteredKey !== networkSettings.meteredKey || !canShareMeteredLink()) return;
  const now = Date.now();
  const links = saved.links.filter(link => validId(link?.id) && validId(link?.secret) && (link.seatToken
    ? host.seats.some(seat => seat.token === link.seatToken && !seat.banned) : Number.isFinite(link.expires) && link.expires > now));
  if (!links.length) return forgetHostSession(host.id);
  const session = { key: networkSettings.meteredKey, links: new Map(), failures: 0 };
  for (const link of links) session.links.set(link.id, { id: link.id, secret: link.secret, expires: link.expires, ...(link.seatToken ? { seatToken: link.seatToken } : {}) });
  meteredHost = session;
  const table = host.id;
  status('Reopening the table for your players…');
  try {
    await connectMeteredHost(session);
    if (meteredHost !== session || host?.id !== table) return;
    const found = [...session.links.values()].some(link => link.discovery);
    notify(found ? 'Table reopened. Players reconnect on their own within a minute.'
      : 'Table reopened, but this Metered key cannot publish and subscribe, so players need a fresh invite.', found ? 'success' : 'failure');
  } catch (error) {
    if (meteredHost === session) {
      status('Could not reach Metered yet (' + error.message + '). Retrying.');
      scheduleMeteredHost(session);
    }
  }
}

async function receiveMeteredHost(session, from, signal, discovered = false) {
  if (session !== meteredHost || !host || !validId(signal.invite) || !validId(signal.attempt)) return;
  const link = session.links.get(signal.invite);
  const socket = session.socket;
  if (!socket?.peerId) return;
  if (signal.kind === 'knock') {
    const savedSeat = link?.seatToken && host.seats.find(item => item.token === link.seatToken && !item.banned);
    if (!link || (link.seatToken ? !savedSeat : link.expires <= Date.now())) {
      if (discovered) return;
      await socket.send(from, { kind: 'unavailable', invite: signal.invite, attempt: signal.attempt }).catch(() => {});
      return;
    }
    if (link.peer && !link.peer.seat) {
      if (link.peer.metered.from === from && link.peer.metered.attempt === signal.attempt) return;
      if (discovered) return;
      await socket.send(from, { kind: 'busy', invite: link.id, attempt: signal.attempt }).catch(() => {});
      return;
    }
    let peer;
    try {
      peer = newPeer(link.id, socket.iceServers);
      peer.metered = { link, from, attempt: signal.attempt };
      link.peer = peer;
      watchPairing(peer);
      wire(peer, peer.pc.createDataChannel('chronicle'), receiveHost);
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      await gather(peer.pc);
      if (peer.closed || session.socket !== socket) return drop(peer);
      const sdp = peer.pc.localDescription.sdp;
      const proof = discovered ? await meteredOfferProof(link.secret, socket.peerId, from, link.id, signal.attempt, sdp) : undefined;
      if (!peer.closed && session.socket === socket) await socket.send(from, {
        kind: 'offer', invite: link.id, attempt: signal.attempt, sdp, proof
      });
    } catch (error) {
      if (peer && !peer.closed) drop(peer, error.message);
    }
  } else if (signal.kind === 'answer' && validSignalSdp(signal.sdp)) {
    const peer = link?.peer;
    if (!peer || peer.closed || peer.metered.from !== from || peer.metered.attempt !== signal.attempt ||
        peer.pc.signalingState !== 'have-local-offer' || peer.metered.answered) return;
    peer.metered.answered = true;
    try {
      peer.remoteCandidates = candidateSummary(signal.sdp);
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
    } catch (error) { drop(peer, error.message); }
  }
}

function scheduleMeteredHost(session) {
  if (meteredHost !== session || session.retryTimer) return;
  const delay = meteredRetryDelays[Math.min(session.failures++, meteredRetryDelays.length - 1)];
  session.retryTimer = setTimeout(() => {
    session.retryTimer = null;
    if (meteredHost === session) void connectMeteredHost(session).catch(() => scheduleMeteredHost(session));
  }, delay);
}

function connectMeteredHost(session) {
  if (session.ready) return session.ready;
  const { connection, ready } = openMetered(session.key,
    (from, signal) => void receiveMeteredHost(session, from, signal),
    () => {
      if (session.socket !== connection || meteredHost !== session) return;
      session.socket = null;
      status('Metered signaling disconnected. Reconnecting…');
      scheduleMeteredHost(session);
    },
    (from, channel, signal) => {
      if (session.socket !== connection || signal.kind !== 'discover' || !validId(signal.attempt)) return;
      const link = [...session.links.values()].find(item => item.discovery && channel === meteredChannel(item.id));
      if (link) void receiveMeteredHost(session, from, { kind: 'knock', invite: link.id, attempt: signal.attempt }, true);
    });
  session.socket = connection;
  session.ready = (async () => {
    try {
      await ready;
      if (meteredHost !== session) throw Error('This host session ended.');
      const restore = session.failures > 0;
      await Promise.all([...session.links.values()].map(link => subscribeMeteredLink(connection, link)));
      if (session.socket !== connection) throw Error('Metered signaling disconnected.');
      session.failures = 0;
      clearTimeout(session.retryTimer);
      session.retryTimer = null;
      if (restore) status('Metered signaling reconnected.');
      return connection;
    } catch (error) {
      connection.close();
      if (session.socket === connection) session.socket = null;
      throw error;
    } finally { session.ready = null; }
  })();
  return session.ready;
}

async function subscribeMeteredLink(connection, link) {
  try {
    await connection.subscribe(meteredChannel(link.id));
    if (meteredHost?.links.get(link.id) === link) link.discovery = true;
    else void connection.unsubscribe(meteredChannel(link.id)).catch(() => {});
  } catch { link.discovery = false; /* Send-only keys can still use the original peer ID. */ }
}

async function createMeteredInvite() {
  if (!host || $('invite').disabled) return;
  if (!networkSettings.meteredKey || !canShareMeteredLink()) return $('nav-settings').onclick();
  $('invite').disabled = true;
  const currentScreen = screen;
  try {
    if (!meteredHost) meteredHost = { key: networkSettings.meteredKey, links: new Map(), failures: 0 };
    const session = meteredHost;
    inviteStatus('Connecting to Metered signaling…');
    try {
      if (!session.socket?.peerId || session.ready) await connectMeteredHost(session);
    } catch (error) {
      if (meteredHost === session && !session.links.size) stopMeteredHost();
      else scheduleMeteredHost(session);
      throw error;
    }
    if (currentScreen !== screen || meteredHost !== session || !session.socket?.peerId) return;
    const now = Date.now();
    for (const link of meteredHost.links.values()) {
      if (link.expires <= now && !link.seatToken) revokeMeteredLink(link);
    }
    if (meteredHost.links.size >= limits.seats * 2) throw Error('Too many active links. Revoke a link or wait for links to expire.');
    const link = { id: id(), secret: id(), expires: now + inviteLifetime };
    meteredHost.links.set(link.id, link);
    const socket = session.socket;
    await subscribeMeteredLink(socket, link);
    if (currentScreen !== screen || session !== meteredHost || socket !== session.socket) {
      if (session === meteredHost) revokeMeteredLink(link);
      return;
    }
    latestMeteredLink = link;
    saveHostSession();
    const url = new URL(location.href);
    url.hash = new URLSearchParams({ table: host.id, metered: link.id, by: meteredHost.socket.peerId, key: networkSettings.meteredKey });
    if (link.discovery) url.hash += '&resume=' + link.secret;
    $('relay-link').value = url.href;
    $('relay-share').hidden = false;
    $('revoke-metered').hidden = false;
    inviteStatus('New players can use this invite for 30 minutes.' + (link.discovery ? '' : ' To recover after the host reconnects, enable Publish and Subscribe on the Metered key.'));
  } catch (error) {
    if (currentScreen === screen) inviteStatus(error.message);
  } finally { $('invite').disabled = false; }
}

function rememberMeteredGuest(name) {
  if (!meteredInvite) return;
  const slot = key + 'resume:' + meteredInvite.id;
  try {
    if (name) sessionStorage.setItem(slot, name);
    else sessionStorage.removeItem(slot);
  } catch { /* Reconnection still works until the tab reloads. */ }
}

function scheduleMeteredGuest(state, immediate = false) {
  if (guest !== state || !state.canResume || state.peer?.closing || state.retrying ||
      (state.peer && !state.peer.closed)) return;
  if (state.retryTimer && !immediate) return;
  clearTimeout(state.retryTimer);
  state.retryTimer = null;
  if (!immediate && state.failures >= guestRetryLimit) {
    $('guest-connection').textContent = 'Could not reconnect automatically. Use Rejoin to try again.';
    $('rejoin-metered').hidden = false;
    return;
  }
  // After the first minute the Storyteller is probably reloading or reopening the table: keep trying for a few minutes.
  $('guest-connection').textContent = state.failures >= meteredRetryDelays.length - 1
    ? 'The Storyteller is away. Still trying to reconnect…' : 'Connection lost. Reconnecting…';
  state.retryTimer = setTimeout(async () => {
    state.retryTimer = null;
    if (guest !== state || (state.peer && !state.peer.closed)) return;
    state.failures++;
    state.retrying = true;
    try { await startMeteredGuest(state.name, state); }
    catch (error) {
      if (guest === state) $('guest-connection').textContent = error.message;
    } finally {
      state.retrying = false;
      if (guest === state && (!state.peer || state.peer.closed)) scheduleMeteredGuest(state);
    }
  }, immediate ? 0 : meteredRetryDelays[Math.min(state.failures, meteredRetryDelays.length - 1)]);
}

async function startMeteredGuest(name, resume = null) {
  const invite = meteredInvite;
  const currentScreen = screen;
  const attempt = id();
  let peer;
  let offered = false, discovering = false;
  const token = read('seat:' + invite.table) || id();
  write('seat:' + invite.table, token);
  const pendingAction = read('pending:' + invite.table);
  const { connection, ready } = openMetered(invite.key, (from, signal) => {
    if (!peer || peer.closed || signal.invite !== invite.id || signal.attempt !== attempt) return;
    if (!discovering && from !== invite.by) return;
    if (!discovering && (signal.kind === 'unavailable' || signal.kind === 'busy')) {
      if (signal.kind === 'unavailable') peer.closing = true;
      drop(peer, signal.kind === 'busy' ? 'Another join request is using this link. Wait or ask for a new one.'
        : 'This invite has expired or been revoked. Ask the Storyteller for a fresh link.');
      return;
    }
    if (offered || signal.kind !== 'offer' || !validSignalSdp(signal.sdp)) return;
    void (async () => {
      try {
        if (discovering && (typeof signal.proof !== 'string' ||
            !await meteredOfferProof(invite.secret, from, connection.peerId, invite.id, attempt, signal.sdp, signal.proof))) return;
        if (offered || peer.closed) return;
        offered = true;
        invite.by = from;
        peer.remoteCandidates = candidateSummary(signal.sdp);
        await peer.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        await peer.pc.setLocalDescription(await peer.pc.createAnswer());
        await gather(peer.pc);
        if (!peer.closed && !peer.metered.opened) await connection.send(from, {
          kind: 'answer', invite: invite.id, attempt, sdp: peer.pc.localDescription.sdp
        });
      } catch (error) {
        if (!peer.closed && !peer.metered.opened) drop(peer, error.message);
      }
    })();
  }, message => { if (peer && !peer.metered.opened) drop(peer, message); });
  try {
    status('Connecting to Metered signaling…');
    await ready;
    if (currentScreen !== screen || (resume && guest !== resume)) return connection.close();
    peer = newPeer(invite.id, connection.iceServers);
    peer.metered = { socket: connection };
    if (resume) {
      Object.assign(resume, { peer, pending: pendingAction, admitted: false });
      $('rejoin-metered').hidden = true;
      $('guest-connection').textContent = 'Reconnecting to the Storyteller…';
    } else {
      guest = { table: invite.table, peer, pending: pendingAction, admitted: false, name, failures: 0 };
      showTable('Join the table', 'Connecting to the Storyteller.', false);
      option($('audience'), '', 'Everyone');
      option($('audience'), 'private', 'Storyteller only');
      markAudience();
      guestEntries.clear();
      $('guest-connection').textContent = 'Waiting for WebRTC negotiation.';
    }
    status('');
    peer.pc.ondatachannel = ({ channel }) => {
      if (channel.label !== 'chronicle' || peer.channel) return channel.close();
      wire(peer, channel, receiveGuest, () => {
        peer.metered.opened = true;
        connection.close();
        $('guest-connection').textContent = 'Connected. Waiting for the Storyteller to approve your seat.';
        if (resume) peer.timer = setTimeout(() => {
          if (peer === guest?.peer && !guest.admitted) drop(peer, 'The Storyteller did not confirm your seat.');
        }, 12000);
        send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true });
      });
    };
    watchPairing(peer);
    try { await connection.send(invite.by, { kind: 'knock', invite: invite.id, attempt }); }
    catch (error) {
      if (!invite.secret || peer.closed || error.code !== 'peer_not_found') throw error;
      discovering = true;
      await connection.publish(meteredChannel(invite.id), { kind: 'discover', attempt });
    }
  } catch (error) {
    if (peer) {
      if (!peer.metered.opened && !peer.closed) drop(peer, error.message);
    } else {
      connection.close();
      if (currentScreen === screen) throw error;
    }
  }
}

async function relayRequest(body, token, keepalive = false) {
  if (!['http:', 'https:'].includes(location.protocol)) {
    throw Object.assign(Error('Open the Storyteller or player link in the browser to use the relay.'), { retry: false });
  }
  const endpoint = new URL('/relay', location.origin);
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'manual',
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
      keepalive
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? 'timed out' : 'could not be reached';
    throw Object.assign(Error(`The ChronicleDesk relay at ${endpoint.origin} ${reason}.`), { retry: true });
  }
  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
    throw Object.assign(Error('The relay redirected this request. Reopen the current Storyteller or player link.'), { retry: false });
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  const message = data?.error ?? (response.ok
    ? 'The relay returned a web page instead of ChronicleDesk data. Check the tunnel URL.'
    : `The relay returned HTTP ${response.status}. Check the Node and Cloudflare terminal output.`);
  throw Object.assign(Error(message), { retry: response.status >= 500 || response.status === 429 });
}

function stopRelay(connection) {
  if (!connection?.active) return;
  connection.active = false;
  if (relayConnection === connection) relayConnection = null;
  const { room, player, token } = connection;
  void relayRequest({ op: 'leave', room, player }, token, true).catch(() => {});
}

function receiveRelay(connection, { from, packet }) {
  if (connection.asHost) {
    if (connection.rejected.has(from)) return;
    let peer = connection.players.get(from);
    if (!peer && packet.type === 'join') {
      peer = { relay: connection, relayId: from };
      peers.add(peer);
      connection.players.set(from, peer);
    }
    if (!peer) return;
    try { receiveHost(peer, packet); }
    catch (error) { drop(peer, error.message); }
  } else {
    try { receiveGuest(connection.peer, packet); }
    catch (error) { drop(connection.peer, error.message); }
  }
}

async function runRelay(connection) {
  const { room, player, token } = connection;
  while (connection.active) {
    const request = { op: 'exchange', room, player, sequence: connection.sequence, out: connection.outbox.slice(0, 8) };
    let result;
    while (connection.active) {
      try { result = await relayRequest(request, token); break; }
      catch (error) {
        if (!connection.active) return;
        if (error.retry === false) {
          stopRelay(connection);
          for (const peer of connection.players.values()) drop(peer, null, false);
          if (connection.peer) drop(connection.peer, error.message);
          else status(error.message);
          $('relay-share').hidden = true;
          return;
        }
        $('network').textContent = error.message + ' Retrying.';
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    if (!connection.active) return;
    connection.sequence++;
    connection.outbox.splice(0, result.accepted);
    $('network').textContent = 'Connected through the Storyteller’s Node relay.';
    if (connection.asHost) {
      for (const [id, peer] of connection.players) {
        if (!result.players.includes(id)) drop(peer, null, false);
      }
      for (const id of connection.rejected) {
        if (!result.players.includes(id)) connection.rejected.delete(id);
      }
    }
    for (const packet of result.incoming) {
      if (!connection.active) return;
      receiveRelay(connection, packet);
    }
    await new Promise(resolve => setTimeout(resolve, result.accepted || result.incoming.length ? 0 : 450));
  }
}

function startRelay(session, asHost, peer) {
  const connection = { ...session, asHost, peer, outbox: [], players: new Map(), rejected: new Set(), sequence: 1, active: true };
  relayConnection = connection;
  if (peer) peer.relay = connection;
  void runRelay(connection);
  return connection;
}

function wire(peer, channel, receive, opened) {
  peer.channel = channel;
  channel.bufferedAmountLowThreshold = 16384;
  channel.onbufferedamountlow = () => flush(peer);
  channel.onopen = () => {
    clearTimeout(peer.timer);
    if (peer === guest?.peer) {
      $('start-checks').hidden = true;
      $('outgoing').hidden = true;
    }
    try { opened?.(); } catch (error) { drop(peer, error.message); }
  };
  channel.onclose = () => drop(peer, peer.closing ? null : peer.metered
    ? 'Disconnected from the table.' : 'Disconnected. Ask the Storyteller for a fresh invite.');
  channel.onmessage = event => {
    if (peer.closed || peer.closing) return;
    try {
      if (typeof event.data !== 'string' || event.data.length > limits.packet) throw Error('Invalid table packet.');
      receive(peer, JSON.parse(event.data));
    } catch (error) { drop(peer, error.message || 'Invalid table packet.'); }
  };
}

function showCode(type, peer) {
  const sdp = peer.pc.localDescription.sdp;
  if (!/^a=candidate:/m.test(sdp)) throw Error('No network addresses were gathered.');
  const code = encode(type, peer.invite, host?.id ?? guest.table, sdp, type === 'answer');
  if (code.length > limits.code) throw Error('Pairing code is too large for this baseline.');
  if (!host && guest) {
    guest.pairingSidebar = !$('table-sidebar').hidden;
    setTableSidebar(true);
  }
  $('code-label').textContent = type === 'offer' ? 'Send this offer privately' : 'Send this answer back privately';
  $('code').value = code;
  $('outgoing-code').open = false;
  outgoingPairingType = type;
  $('outgoing').hidden = false;
  $('save-pairing-file').textContent = `Save ${type} file`;
  showNetwork(peer);
}

function showTable(title, caption, asHost) {
  for (const selector of ['create-setup', 'join-setup']) {
    if ($(selector).open) $(selector).close();
  }
  $('lobby').hidden = true;
  $('table').hidden = false;
  $('new-chronicle').hidden = true;
  $('nav-join').hidden = true;
  $('leave').hidden = false;
  $('leave').textContent = asHost ? 'Back to library' : 'Leave table';
  $('heading').textContent = title;
  $('heading').focus();
  $('subtitle').textContent = caption;
  const local = asHost && sessionMode === 'local';
  $('side-heading').textContent = asHost ? 'Players' : 'Connection';
  $('side-heading').hidden = local;
  $('host-controls').hidden = !asHost || local;
  $('local-controls').hidden = !local;
  $('enable-coop').hidden = Boolean(asHost && host?.scenarioId);
  $('connection-details').hidden = local;
  $('solo-action').hidden = !local;
  $('recap-card-full').hidden = !local || host?.rules !== 'v20@1';
  $('tool-private').hidden = local;
  $('character-shortcut').hidden = !asHost || host?.rules !== 'v20@1';
  $('sidebar-label').textContent = local ? 'Table' : asHost ? 'Players' : 'Connection';
  $('guest-connection-bar').hidden = asHost;
  let sidebarSaved;
  try { sidebarSaved = read('table-sidebar'); } catch { /* Optional preference. */ }
  // On a phone the sidebar covers the journal, so a table always opens on the journal there.
  const phone = Boolean(globalThis.matchMedia?.('(max-width: 760px)').matches);
  setTableSidebar(!phone && (typeof sidebarSaved === 'boolean' ? sidebarSaved : asHost && !local));
  let reading = false;
  try { reading = read('reading-mode') === true; } catch { /* Optional preference. */ }
  setReadingMode(reading, false);
  $('rejoin-metered').hidden = true;
  $('guest-connection').textContent = 'Pairing in progress.';
  updateInviteControls();
  $('tool-dice').hidden = !asHost;
  // The host has Sound in the Storyteller bar; players keep it in the menu.
  $('tool-sound').hidden = asHost;
  refreshMobileTabs();
  $('tool-rules').hidden = !asHost || host.rules !== 'v20@1';
  $('table-more-toggle').hidden = !asHost || host.rules !== 'v20@1';
  $('storyteller-settings').hidden = !local || host?.rules !== 'v20@1';
  $('canon-tool').hidden = $('storyteller-settings').hidden;
  document.querySelector('[data-mode="speech"]').hidden = asHost;
  $('audience-field').hidden = true;
  $('composer').hidden = !asHost;
  showDice(false);
  if ($('character-panel').open) $('character-panel').close();
  $('post').disabled = !asHost;
  $('entry').value = '';
  $('stakes').value = '';
  $('audience').replaceChildren();
  $('send-state').textContent = '';
  $('composer').removeAttribute('data-private');
  document.body.classList.add('at-table');
  void applyScenarioTheme(host);
  $('tool-intro').hidden = true;
  if (host?.scenarioId) void loadOneshots().then(catalog => { if (host) $('tool-intro').hidden = !catalog.get(host.scenarioId)?.intro?.length; }).catch(() => {});
  $('recap-offer').hidden = !(host?.rules === 'v20@1' && sessionMode === 'local' && host.entries.length >= 6);
  closeJournalFind(false);
  if (asHost) $('host-pairing').prepend?.($('outgoing'));
  else $('guest-pairing').append($('outgoing'));
  $('invite-popover').hidePopover?.();
  $('invite-status').textContent = '';
  $('journal').replaceChildren();
  refreshActiveCharacter();
  if (guest) guest.draftLoaded = false;
  $('guest-check').hidden = true;
  if (!asHost) guestEntries.clear();
  $('empty').hidden = false;
  $('empty').textContent = asHost ? 'The journal is empty. Write the first entry below.' : 'No journal entries to show yet.';
  setMode(local ? 'action' : 'narration');
  $('network').textContent = local ? '' : 'Waiting for pairing.';
}

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

// Keep rendering the textual roll projection for journals and older guests.
function rollView(text, fresh = false) {
  const pool = /^([\s\S]*)\n\[([\d, ]+)\] · Difficulty (\d+)( · Specialty)?\n(.+)$/.exec(text);
  const single = /^([\s\S]*)\nd(\d+) → (\d+)$/.exec(text);
  if (!pool && !single) return null;
  const view = document.createDocumentFragment();
  const dice = element('ul', '', 'dice');
  view.append(element('p', (pool ?? single)[1]), dice);
  if (single) {
    dice.setAttribute('aria-label', `d${single[2]} result`);
    dice.append(element('li', single[3], 'plain'));
    view.append(element('p', `d${single[2]}`, 'roll-meta'));
    return view;
  }
  const [, , values, difficulty, specialty, outcome] = pool;
  dice.setAttribute('aria-label', 'Dice rolled');
  if (fresh) dice.classList.add('rolling');
  values.split(', ').map(Number).forEach((value, index) => {
    const kind = value === 1 ? 'one' : specialty && value === 10 ? 'double' : value === 10 ? 'hit ten' : value >= Number(difficulty) ? 'hit' : '';
    const die = element('li', String(value), kind);
    die.style.animationDelay = index * 55 + 'ms';
    dice.append(die);
  });
  const result = element('p', outcome, 'outcome');
  const successes = Number(/^(\d+) success/u.exec(outcome)?.[1] ?? 0);
  result.dataset.outcome = /^Botch/u.test(outcome) ? 'botch' : /^Failure/u.test(outcome) ? 'failure' : successes >= 3 ? 'strong' : 'success';
  view.append(result, element('p', `Difficulty ${difficulty}${specialty ? ', specialty' : ''}`, 'roll-meta'));
  return view;
}

// Only newly authored scene blocks use this convention. Legacy entries keep their style.
const scriptCue = /^((?:[\p{Lu}\p{Lt}][\p{L}\p{M}'\u2019.-]*)(?: (?:[\p{Lu}\p{Lt}][\p{L}\p{M}'\u2019.-]*|of|the|de|van|von|\d+)){0,4}):[ \t]+(\S.*)$/u;
function scriptView(text) {
  const block = element('div', '', 'script-block');
  let prose = [];
  const flush = () => {
    const passage = prose.join('\n').trim();
    if (passage) block.append(proseParagraph(passage));
    prose = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const cue = ChroniclePortraits.parseLine(line, scriptCue);
    if (!cue) {
      // A backslash before a name and colon keeps that line as literal prose.
      prose.push(line.startsWith('\\') && scriptCue.test(line.slice(1)) ? line.slice(1) : line);
      continue;
    }
    flush();
    block.append(dialogueBox(cue));
  }
  flush();
  return block;
}

// A written line of dialogue: a box with the speaker's nameplate, their face for this mood, and the words.
function dialogueBox(cue) {
  const imageId = ChroniclePortraits.pick(portraitMap(), cue.name, cue.mood);
  const speech = element('div', '', 'script-speech dialogue-box');
  if (cue.mood) speech.dataset.mood = cue.mood;
  const plate = element('strong', cue.name, 'script-speaker');
  // A mood the face already shows needs no words; a stage direction ("flüsternd") or a missing face keeps them.
  if (cue.direction && !(cue.mood && ChroniclePortraits.figure(portraitMap(), cue.name)?.moods[cue.mood])) plate.append(element('small', cue.direction, 'stage-direction'));
  const quote = element('blockquote', '', 'script-quote');
  quote.append(element('p', cue.text));
  if (imageId) {
    const face = element('div', '', 'dialogue-face');
    face.append(portraitImage(imageId, 'dialogue-face-image', ''));
    speech.dataset.face = '';
    speech.append(plate, face, quote);
  } else {
    const mark = element('span', '“', 'script-quote-mark');
    mark.setAttribute('aria-hidden', 'true');
    speech.append(mark, plate, quote);
  }
  return speech;
}
// A spoken line (the speech button): no box, only the speaker's face beside the words.
function speechView(entry) {
  const line = ChroniclePortraits.parseSpeech(entry.text);
  const imageId = ChroniclePortraits.pick(portraitMap(), entry.author, line.mood);
  const words = proseParagraph(line.text);
  if (line.direction && !(line.mood && ChroniclePortraits.figure(portraitMap(), entry.author)?.moods[line.mood])) words.prepend(element('span', '(' + line.direction + ') ', 'stage-direction'));
  if (!imageId) return words;
  const row = element('div', '', 'speech-face-line');
  if (line.mood) row.dataset.mood = line.mood;
  row.append(portraitImage(imageId, 'speech-face', entry.author), words);
  return row;
}

// Portraits: the host's chronicle map, or the copy the Storyteller sent this player.
const portraitMap = () => host ? host.portraits : guest?.portraits;
const imageWaits = new Set();
function portraitImage(imageId, className, alt = '') {
  const img = document.createElement('img');
  img.className = className;
  img.alt = alt;
  img.decoding = 'async';
  img.dataset.imageId = imageId;
  const data = ChroniclePortraits.cached(imageId);
  if (data) img.src = data;
  else wantImage(imageId);
  return img;
}
function wantImage(imageId) {
  if (imageWaits.has(imageId)) return;
  imageWaits.add(imageId);
  ChroniclePortraits.load(imageId).then(data => {
    if (data) return showImage(imageId, data);
    // A player asks the Storyteller's browser once; the answer arrives in parts.
    if (!host && guest?.admitted && guest.peer && !guest.peer.closed && guest.portraits) send(guest.peer, { type: 'image-get', id: imageId });
    else imageWaits.delete(imageId);
  });
}
function showImage(imageId, data) {
  imageWaits.delete(imageId);
  for (const img of document.querySelectorAll('img[data-image-id="' + imageId + '"]')) img.src = data;
}
// The face of a person as a small round picture, or their initial when there is none.
function avatarInto(target, name) {
  const imageId = ChroniclePortraits.pick(portraitMap(), name, 'neutral');
  if (imageId) target.replaceChildren(portraitImage(imageId, 'avatar-image', ''));
  else target.textContent = String(name ?? '').trim().slice(0, 1).toUpperCase();
  target.toggleAttribute('data-face', Boolean(imageId));
  return target;
}

function positionMenu(panel, anchor, width) {
  const box = anchor.getBoundingClientRect();
  const root = document.documentElement;
  const left = Math.max(8, Math.min(box.right - width, root.clientWidth - width - 8));
  const top = root.clientHeight - box.bottom >= 126 ? box.bottom + 5 : Math.max(8, box.top - 120);
  panel.style.left = left + 'px';
  panel.style.top = top + 'px';
}
function showEntryTools(entry, button) {
  const panel = $('entry-menu');
  if (panel.matches?.(':popover-open')) panel.hidePopover();
  panel.replaceChildren();
  if (canEditEntry(entry)) panel.append(playerButton('Edit message', () => { panel.hidePopover(); openEntryEdit(entry); }, 'ghost entry-edit'));
  if (canDeleteEntry(entry)) panel.append(playerButton(entry.kind === 'roll' ? 'Delete roll' : 'Delete message', () => { panel.hidePopover(); reviewEntryDelete(entry.id); }, 'ghost entry-delete'));
  positionMenu(panel, button, 168);
  panel.showPopover({ source: button });
  panel.children[0]?.focus();
}
$('table-more-toggle').onclick = () => positionMenu($('table-more'), $('table-more-toggle'), 168);
// Rolls are stored under the Storyteller, who executes them; the journal names the character whose dice they are.
function entryAuthor(entry) {
  if (entry.kind !== 'roll') return entry.author;
  const receipt = entry.receipt;
  const sheet = receipt?.actorId && host?.sheets?.find(candidate => candidate.id === receipt.actorId);
  return clean(sheet?.name ?? receipt?.character?.name ?? '', 48) || entry.author;
}
// Scene engines replay closed turns into a public view. The desk knows this interface, not any scenario.
const sceneEngines = () => [typeof SceneLog !== 'undefined' ? SceneLog : null, typeof ArchiveScene !== 'undefined' ? ArchiveScene : null]
  .filter(engine => typeof engine?.view === 'function');
const engineScene = table => sceneEngines().some(engine => { try { return Boolean(engine.state(table)); } catch { return true; } });
function sceneView(table, beforeId) {
  if (!table) return null;
  for (const engine of sceneEngines()) {
    try {
      const state = engine.state(table, beforeId);
      if (state) return engine.view(state);
    } catch { return null; }
  }
  // A free chronicle shows the scene notes the Storyteller or the journal summary recorded.
  try {
    const note = ChronicleTurns.sceneNotes(table, beforeId);
    return note ? { location: note.location || 'Unknown place', time: note.time, deadline: null, facts: note.facts, carried: note.carried, notes: true } : null;
  } catch { return null; }
}
const clockMinutes = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
// What a closed turn changed in the public view, as short plain lines.
function sceneChanges(before, after) {
  if (!after) return [];
  before ??= { location: '', time: '', facts: [], carried: [] };
  const lines = [];
  if (after.location !== before.location) lines.push('Now at ' + after.location);
  const minutes = clockMinutes(after.time) - clockMinutes(before.time);
  if (minutes > 0) lines.push('+' + minutes + ' min, now ' + after.time);
  else if (after.time && after.time !== before.time && !(minutes <= 0)) lines.push('Time: ' + after.time);
  const was = new Map(before.facts.map(fact => [fact.label, fact.value]));
  for (const fact of after.facts) if (was.get(fact.label) !== fact.value) lines.push(fact.label + ': ' + fact.value);
  for (const item of after.carried) if (!before.carried.includes(item)) lines.push('Now carrying ' + item);
  for (const item of before.carried) if (!after.carried.includes(item)) lines.push('No longer carrying ' + item);
  return lines;
}
// For one table snapshot: which entries open a new place, and what each closed turn changed.
let sceneTimelineCache = { table: null, marks: new Map() };
function sceneTimeline(table) {
  if (sceneTimelineCache.table === table) return sceneTimelineCache.marks;
  const marks = new Map();
  const turns = table?.turns ?? [];
  const start = sceneView(table, turns[0]?.id);
  const opening = table?.entries?.[0];
  if (start && opening) marks.set(opening.id, { divider: start.location + ' · ' + start.time, changes: [] });
  turns.forEach((turn, index) => {
    if (turn.status !== 'closed' || !turn.consequenceId || (turn.sceneEvents === undefined && turn.archiveBeat === undefined && turn.sceneNote === undefined)) return;
    const before = sceneView(table, turn.id), after = sceneView(table, turns[index + 1]?.id);
    const moved = after && after.location !== before?.location;
    marks.set(turn.consequenceId, { divider: moved ? after.location + ' · ' + after.time : '', changes: sceneChanges(before, after) });
  });
  sceneTimelineCache = { table, marks };
  return marks;
}
// Quoted speech inside prose is set apart where the page can build text nodes.
function proseParagraph(text) {
  const p = element('p', text);
  const quotes = /“[^”\n]*”|"[^"\n]*"/gu;
  if (typeof document.createTextNode !== 'function' || !quotes.test(text)) return p;
  p.textContent = '';
  quotes.lastIndex = 0;
  let at = 0;
  for (const match of text.matchAll(quotes)) {
    p.append(document.createTextNode(text.slice(at, match.index)), element('span', match[0], 'dialogue'));
    at = match.index + match[0].length;
  }
  p.append(document.createTextNode(text.slice(at)));
  return p;
}
function makeEntry(entry) {
  const item = document.createElement('li');
  item.dataset.kind = entry.kind;
  item.dataset.entryId = entry.id;
  const mark = host ? sceneTimeline(host).get(entry.id) : null;
  const divider = mark?.divider || (entry.style === 'scene' && !(host && sceneTimeline(host).size) ? 'Scene' : '');
  if (divider) item.dataset.sceneMark = divider;
  if (entry.style === 'scene' || entry.style === 'speech' || (entry.kind === 'narration' && ['script', 'time'].includes(entry.style))) item.dataset.style = entry.style;
  const margin = element('div', '', 'entry-margin');
  const author = element('strong', entryAuthor(entry));
  const authorSheet = ['action', 'roll'].includes(entry.kind) ? (host?.sheets ?? []).find(sheet => sheet.name === author.textContent) : null;
  const authorGlyph = authorSheet ? clanGlyph(authorSheet) : null;
  if (authorGlyph) margin.append(authorGlyph);
  margin.append(author);
  if (entry.kind === 'roll') margin.append(element('small', 'Dice roll'));
  if (!ChronicleTurns.shared(entry)) margin.append(element('small', 'Storyteller only', 'private-mark'));
  if (item.dataset.style) margin.append(element('small', entry.style === 'speech' ? 'Says' : 'Scene'));
  if (entry.audience) {
    item.dataset.private = '';
    const seat = host?.seats.find(candidate => candidate.id === entry.audience) ?? host?.archivedSeats?.find(candidate => candidate.id === entry.audience);
    margin.append(element('small', seat && entry.kind !== 'action' ? `Private: ${seat.character}` : 'Private', 'private-mark'));
  }
  if (Number.isFinite(entry.at) && !Number.isNaN(new Date(entry.at).getTime())) {
    // The in-world time when the clock is set; the real time stays on hover.
    const worldAt = entryWorldTime(entry);
    const time = element('small', worldAt ? World.shortWhen(worldAt) : realShort(entry.at), worldAt ? 'entry-world-time' : '');
    if (worldAt) time.title = realStamp(entry.at);
    margin.append(time);
  }
  const body = element('div', '', 'entry-body');
  const texts = entry.kind !== 'roll' && !entry.deleted && phoneLines(entry.text);
  if (texts) item.dataset.texts = '';
  body.append(texts ? textsView(entry, texts) : item.dataset.style === 'script' ? scriptView(entry.text) : entry.style === 'speech' && !entry.deleted ? speechView(entry) :
    (entry.kind === 'roll' && rollView(entry.text, Number.isFinite(entry.at) && Date.now() - entry.at < 8000)) || proseParagraph(entry.text));
  if (mark?.changes.length) {
    const changes = element('ul', '', 'scene-changes');
    changes.setAttribute('aria-label', 'What changed');
    for (const line of mark.changes) changes.append(element('li', line));
    body.append(changes);
  }
  if (Number.isFinite(entry.editedAt)) margin.append(element("small", "Edited", "entry-edited"));
  item.append(margin, body);
  const aiTurn = sessionMode === 'local' && ChronicleTurns.gmTurn(host,entry.id);
  if (aiTurn) {
    const flag = playerButton('\u2691', () => openGmFlag(entry.id), 'ghost gm-flag');
    flag.setAttribute('aria-label', aiTurn.gmFlag ? 'View Storyteller mistake flag' : 'Flag a Storyteller mistake');
    flag.setAttribute('aria-haspopup','dialog');
    flag.title = aiTurn.gmFlag?.correctedAt ? 'Storyteller corrected this reply' : 'Flag a rules or continuity mistake';
    flag.toggleAttribute('data-flagged',Boolean(aiTurn.gmFlag));
    margin.append(flag);
    try {
      if (aiTurn.aiEvidence) {
        const evidence = ChronicleCanon.validateEvidence(aiTurn.aiEvidence);
        const details = element('details','','gm-evidence');
        details.append(element('summary', evidence.passages.length ? 'Cited canon passages' : 'No canon source cited'));
        for (const row of evidence.passages) {
          const anchor = canonLink(evidence,row);
          anchor.prepend(row.id + ': ');
          details.append(anchor);
        }
        if (!evidence.passages.length) details.append(element('small','This narration is not a confirmed canon reference.'));
        body.append(details);
      }
    } catch { /* Invalid imported metadata never becomes a link. */ }
  }
  if (canDeleteEntry(entry)) {
    const button = playerButton('\u22ef', () => showEntryTools(entry, button), 'ghost entry-tools-toggle');
    button.setAttribute('aria-label', 'Message actions for ' + entryAuthor(entry));
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'entry-menu');
    margin.append(button);
  }
  return item;
}
// "[Text to Iona] On my way." lines, with the prose between them; null when the entry has none.
function phoneLines(text) {
  const parts = [];
  let prose = [];
  for (const line of String(text).split(/\r?\n/)) {
    const message = ChronicleWorld.parseText(line) ?? ChronicleWorld.parseCall(line);
    if (!message || (!message.call && !message.message)) { prose.push(line); continue; }
    if (prose.join('').trim()) parts.push({ prose: prose.join('\n').trim() });
    prose = [];
    parts.push(message);
  }
  if (!parts.some(part => part.dir)) return null;
  if (prose.join('').trim()) parts.push({ prose: prose.join('\n').trim() });
  return parts;
}
function phoneBook() {
  if (host) return ChronicleWorld.contacts(host);
  return guest?.world?.phone?.contacts ?? [];
}
const phoneNumberOf = name => phoneBook().find(item => item.name.toLowerCase() === String(name).toLowerCase())?.number ?? '';
// In-game time of an entry: the Storyteller reads it from the clock log; players get it with the entry.
function entryWorldTime(entry) {
  if (host) return World.timeAt(host, entry?.at);
  if (typeof entry?.worldAt !== 'string') return null;
  try { return World.normalizeWhen(entry.worldAt) === entry.worldAt ? entry.worldAt : null; } catch { return null; }
}
const realShort = at => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const realStamp = at => 'Real time: ' + new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// What goes to a player: the entry plus its in-game time.
function entryForPlayer(entry) {
  const worldAt = host ? World.timeAt(host, entry?.at) : null;
  return worldAt ? { ...entry, worldAt } : entry;
}
function textBubble(message, sender, at) {
  const bubble = element('div', '', 'text-bubble');
  bubble.dataset.dir = message.dir;
  const number = phoneNumberOf(message.name);
  const head = message.dir === 'out' ? (sender ? sender + ' → ' : 'To ') + message.name : message.name;
  bubble.append(element('small', head + (number ? ' · ' + number : ''), 'text-head'), element('p', message.message));
  if (Number.isFinite(at)) bubble.append(element('small', new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), 'text-time'));
  return bubble;
}
// "Call from Iona · Ended after 3:12", "Missed call from Iona"
function callNote(part) {
  const label = (part.call === 'missed' ? 'Missed call ' : part.call === 'declined' ? 'Declined call ' : 'Call ') + (part.dir === 'out' ? 'to ' : 'from ') + part.name;
  const note = element('p', '', 'call-note');
  note.dataset.call = part.call === 'call' && /^Ended/u.test(part.detail) ? 'ended' : part.call;
  const icon = element('span', '☎', 'call-note-icon');
  icon.setAttribute('aria-hidden', 'true');
  note.append(icon, element('span', label + (part.detail ? ' · ' + part.detail : '')));
  return note;
}
function textsView(entry, parts) {
  const block = element('div', '', 'entry-texts');
  for (const part of parts) block.append(part.call ? callNote(part) : part.dir ? textBubble(part, entry.kind === 'action' ? entry.author : '', null) : entry.style === 'script' ? scriptView(part.prose) : proseParagraph(part.prose));
  return block;
}
function appendEntry(entry) {
  queuePhone();
  const item = makeEntry(entry);
  $('empty').hidden = true;
  const journal = $('journal');
  const follow = journal.scrollHeight - journal.scrollTop - journal.clientHeight < 60;
  journal.append(item);
  if (follow) journal.scrollTop = journal.scrollHeight;
  if (item.dataset.sceneMark) refreshSceneJump();
  if (journalFilter !== 'all') item.hidden = !ChronicleTools.shows(entry, journalFilter, myNames());
  // "Last time" steps aside once play goes on.
  $('recap-card').hidden = true;
  entrySound(entry);
  notePhoneEntry(entry);
  renderPoolHints();
}
function refreshSceneJump() {
  const marks = [...$('journal').children].filter(row => row.dataset?.sceneMark);
  const picker = $('scene-jump');
  picker.replaceChildren();
  picker.hidden = marks.length < 1;
  option(picker, '', 'Jump to…');
  for (const row of marks) option(picker, row.dataset.entryId, row.dataset.sceneMark);
  picker.value = '';
}
$('scene-jump').onchange = () => {
  const row = [...$('journal').children].find(item => item.dataset.entryId === $('scene-jump').value);
  row?.scrollIntoView?.({ block: 'start' });
  $('scene-jump').value = '';
};
function replaceJournalEntry(entry) {
  const row = [...$('journal').children].find(item => item.dataset.entryId === entry.id);
  if (!row) return;
  const focused = row.contains(document.activeElement);
  const updated = makeEntry(entry);
  row.replaceWith(updated);
  if (focused) (updated.querySelector('.gm-flag,.entry-tools-toggle') ?? $('journal')).focus();
}

function refreshSaved() {
  const chronicles = [];
  let unreadable = 0;
  for (const name of Object.keys(localStorage)) {
    if (!name.startsWith(key + 'table:')) continue;
    const table = readTable(name.slice((key + 'table:').length));
    if (table) chronicles.push(table);
    else unreadable++;
  }
  chronicles.sort((left, right) => left.title.localeCompare(right.title));
  savedChronicles = [...chronicles];
  let lastOpened = null;
  try { lastOpened = read('last-opened'); } catch { /* Only a convenience preference. */ }
  const latest = chronicles.findIndex(table => table.id === lastOpened);
  featuredChronicle = chronicles.splice(latest < 0 ? 0 : latest, 1)[0];
  $('saved').hidden = !featuredChronicle;
  $('library-empty').hidden = Boolean(featuredChronicle);
  $('new-chronicle').className = featuredChronicle ? '' : 'primary';
  if (featuredChronicle) {
    $('featured-label').hidden = latest < 0;
    $('featured-label').textContent = 'Last opened';
    $('featured-title').textContent = featuredChronicle.title;
    $('featured-rules').textContent = describeChronicle(featuredChronicle);
    $('featured-progress').textContent = progressLine(featuredChronicle).replace(/^\p{Ll}/u, letter => letter.toUpperCase());
    $('featured-progress').hidden = !featuredChronicle.entries.length;
    $('resume').textContent = featuredChronicle.entries.length > 1 ? 'Continue' : 'Play locally';
    $('resume').setAttribute('aria-label', 'Play ' + featuredChronicle.title + ' locally');
    $('featured-actions').setAttribute('aria-label', 'More actions for ' + featuredChronicle.title);
  }
  $('shelf').hidden = !chronicles.length;
  $('shelf-list').replaceChildren();
  for (const table of chronicles) {
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = table.title;
    const detail = document.createElement('small');
    detail.textContent = describeChronicle(table);
    const button = playerButton('', () => resumeChronicle(table), 'shelf-link');
    button.setAttribute('aria-label', 'Resume ' + table.title);
    button.append(title, detail);
    const more = playerButton('⋯', () => showChronicleMenu(table, more), 'ghost chronicle-actions');
    more.setAttribute('aria-label', 'More actions for ' + table.title);
    more.setAttribute('aria-haspopup', 'dialog');
    more.setAttribute('aria-controls', 'chronicle-menu');
    row.append(button, more);
    $('shelf-list').append(row);
  }
  refreshOneshotProgress();
  renderStorage(chronicles.concat(featuredChronicle ?? []));
  if (unreadable) status(`${unreadable} saved chronicle${unreadable === 1 ? ' is' : 's are'} damaged and not listed. The stored data has not been changed.`);
}

// A saved game of a Oneshot is offered on its card, so starting over is a choice rather than the only button.
let savedChronicles = [];
function refreshOneshotProgress() {
  for (const card of $('oneshots-list').children) {
    const scenarioId = card.dataset?.scenario;
    if (!scenarioId) continue;
    const saved = savedChronicles.filter(table => table.scenarioId === scenarioId).sort((a, b) => lastPlayed(b) - lastPlayed(a))[0];
    const progress = card.children.find?.(child => child.className === 'oneshot-progress') ?? card.querySelector('.oneshot-progress');
    const actions = card.children.find?.(child => child.className?.includes('oneshot-actions')) ?? card.querySelector('.oneshot-actions');
    const start = actions.children[actions.children.length - 1];
    progress.hidden = !saved;
    progress.textContent = saved ? 'In progress: ' + progressLine(saved) : '';
    start.className = saved ? 'ghost' : '';
    const title = card.children[0]?.textContent ?? '';
    if (saved) {
      const resume = playerButton('Continue', () => resumeChronicle(saved), 'primary');
      resume.setAttribute('aria-label', title + ': Continue saved game');
      actions.replaceChildren(resume, start);
    } else actions.replaceChildren(start);
  }
}
const lastPlayed = table => Math.max(0, ...table.entries.map(entry => Number.isFinite(entry.at) ? entry.at : 0));
function progressLine(table) {
  const parts = [];
  const at = lastPlayed(table);
  if (at) parts.push('last played ' + new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
  let view = null;
  try { view = sceneView(table); } catch { /* The scene summary is optional. */ }
  if (view?.location) parts.push(view.location);
  if (view?.time) parts.push(view.time);
  if (!parts.length) parts.push(table.entries.length + (table.entries.length === 1 ? ' entry' : ' entries'));
  return parts.join(' · ');
}
function describeChronicle(table) {
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const players = table.seats.length ? count(table.seats.length, 'co-op player', 'co-op players') : 'solo';
  return `${rulesets[table.rules].label}, ${players}, ${count(table.entries.length, 'entry', 'entries')}`;
}
// Destructive chronicle actions open from a menu, never beside Play; Delete still asks for confirmation.
function showChronicleMenu(table, anchor) {
  const panel = $('chronicle-menu');
  if (panel.matches?.(':popover-open')) panel.hidePopover();
  panel.replaceChildren(
    playerButton('Export backup', () => { panel.hidePopover(); exportTable(table).catch(error => status(error.message)); }, 'ghost'),
    playerButton('Delete chronicle…', () => { panel.hidePopover(); reviewDelete(table); }, 'ghost'));
  positionMenu(panel, anchor, 168);
  panel.showPopover({ source: anchor });
  panel.children[0]?.focus();
}

function openConfirm(next, title, description, action) {
  if ($('moderation-dialog').open) return;
  moderation = next;
  $('moderation-title').textContent = title;
  $('moderation-description').textContent = description;
  $('confirm-moderation').textContent = action;
  $('moderation-error').hidden = true;
  $('moderation-dialog').showModal();
}

function reviewDelete(table) {
  openConfirm({ action: 'delete', table }, `Delete ${table.title}?`,
    'This permanently removes its journal, drafts and player seats from this browser. Export the chronicle first if you need a copy.', 'Delete chronicle');
}

async function deleteChronicle(table) {
  if (!navigator.locks) throw Error('This browser cannot safely delete a chronicle here.');
  await navigator.locks.request(key + table.id, { ifAvailable: true }, lock => {
    if (!lock) throw Error('This chronicle is open in another tab. Close it there first.');
    localStorage.removeItem(key + 'table:' + table.id);
    for (const prefix of ['draft:local:', 'draft:coop:', 'solo-actor:']) localStorage.removeItem(key + prefix + table.id);
    actorChoices.delete(table.id);
  });
  // Its pictures go too, unless another saved chronicle still shows the same one.
  const kept = new Set(savedChronicles.filter(item => item.id !== table.id).flatMap(item => ChroniclePortraits.ids(item.portraits)));
  ChroniclePortraits.remove(ChroniclePortraits.ids(table.portraits).filter(imageId => !kept.has(imageId)));
  refreshSaved();
  status(`${table.title} was deleted.`);
}

function resumeChronicle(table) {
  if (!table) return;
  // A chronicle that was hosting co-op recently reopens as co-op, so connected players can find it again.
  const coop = !table.scenarioId && Boolean(readHostSession(table.id));
  return openHost(table, false, 'local').then(() => { if (coop && host?.id === table.id && sessionMode === 'local') $('enable-coop').onclick(); })
    .catch(error => status(error.message));
}

function setHost(next) {
  write('table:' + next.id, next);
  host = next;
  watchStorage();
}

// Storage: a meter in the library, and one warning at the table when a save crosses 70 % or 90 %.
const storageItems = () => Object.keys(localStorage).map(name => [name, localStorage.getItem(name)]);
let storageLevel = null;
let storagePersistAsked = false;
function watchStorage() {
  if (!storagePersistAsked) {
    storagePersistAsked = true;
    // Ask the browser not to clear saved chronicles when the disk runs low (Safari otherwise may after weeks unused).
    try { navigator.storage?.persist?.().catch(() => {}); } catch { /* Optional. */ }
  }
  let report;
  try { report = ChronicleStorage.report(storageItems(), key); } catch { return; }
  if (storageLevel && ChronicleStorage.crossed(storageLevel, report.level)) {
    notify(report.level === 'full'
      ? `Browser storage is ${Math.round(report.share * 100)} % full. Export a backup now: saving stops when it is full.`
      : `Browser storage is ${Math.round(report.share * 100)} % full. Export old chronicles from the library and delete them there.`, 'failure');
  }
  storageLevel = report.level;
}
function renderStorage(chronicles) {
  const box = $('storage-note');
  let report;
  try { report = ChronicleStorage.report(storageItems(), key); } catch { box.hidden = true; return; }
  storageLevel = report.level;
  box.hidden = !chronicles.length && report.level === 'ok';
  // A warning moves up under the chronicles, where it is seen; the plain meter stays at the foot of the page.
  const place = report.level === 'ok' ? $('shelf') : document.querySelector?.('.playtest-row');
  if (place && place.nextElementSibling !== box) place.after?.(box);
  box.dataset.level = report.level;
  $('storage-bar').style.width = Math.max(1, Math.round(report.share * 100)) + '%';
  const used = `${ChronicleStorage.size(report.used)} of about ${ChronicleStorage.size(report.budget)}`;
  if (report.level === 'ok') {
    $('storage-text').textContent = `Saved in this browser: ${used}.`;
    return;
  }
  const titles = new Map(chronicles.map(table => [table.id, table.title]));
  const largest = report.tables.filter(item => titles.has(item.id)).slice(0, 3).map(item => `${titles.get(item.id)} (${ChronicleStorage.size(item.chars)})`);
  $('storage-text').textContent = `Browser storage is ${Math.round(report.share * 100)} % full (${used}). ` +
    'Export chronicles you are not playing with ⋯ → Export backup, then delete them here, or saving will stop.' +
    (largest.length ? ' Largest: ' + largest.join(', ') + '.' : '');
}

async function exportTable(table) {
  const images = {};
  for (const imageId of ChroniclePortraits.ids(table.portraits)) {
    const data = await ChroniclePortraits.load(imageId);
    if (data) images[imageId] = data;
  }
  const file = new Blob([ChronicleBackup.serialize(table, images)], { type: 'application/json' });
  const safe = table.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 40) || 'chronicle';
  downloadFile(file, 'ChronicleDesk-' + safe + '-' + new Date().toISOString().slice(0, 10) + '.json');
}

async function openHost(table, create = false, playMode = 'local') {
  if (openingHost || host) return;
  if (!navigator.locks) throw Error('Use Chrome or Edge on HTTPS, localhost, or a local copy of this file.');
  openingHost = true;
  try {
    await new Promise((resolve, reject) => {
      navigator.locks.request(key + table.id, { ifAvailable: true }, lock => {
        if (!lock) return reject(Error('This chronicle is already open in another tab.'));
        try {
          if (create) setHost(table);
          else host = readTable(table.id);
          if (!host) throw Error('This chronicle is missing or damaged and cannot be opened.');
          sessionMode = playMode === 'coop' && !host.scenarioId ? 'coop' : 'local';
          const rules = rulesets[host.rules];
          try { write('last-opened', host.id); } catch { /* A missing convenience preference does not block play. */ }
          showTable(host.title, `${sessionMode === 'local' ? 'Local play' : 'Co-op'} · ${rules.label}`, true);
          $('rule-fields').replaceChildren();
          const modifiers = element('div', '', 'roll-modifiers');
          $('roll-difficulty').replaceChildren();
          for (const field of rules.fields) {
            (field.name === 'difficulty' ? $('roll-difficulty') : field.groups ? $('rule-fields') : modifiers).append(ruleField(field));
          }
          $('rule-fields').append(modifiers);
          $('mechanics').classList.toggle('trait-roll', table.rules === 'v20@1');
          refreshActiveCharacter();
          refreshRollSheets(activeCharacter()?.id);
          updateRoll();
          ChronicleTurns.visible(host).forEach(appendEntry);
          refreshTurnUI();
          $('journal').scrollTop = $('journal').scrollHeight;
          if (sessionMode === 'coop') renderSeats();
          else renderLocalAudience();
          restoreComposerDraft();
          renderCharacterRoster();
          refreshWorld();
          showRecapCard();
          status(sessionMode === 'local'
            ? (host.scenarioId && !aiSettings.model ? 'To play this Oneshot, choose a local model under More > AI settings.' : '')
            : 'Use Invite above the journal to add a player.');
        } catch (error) { host = null; reject(error); return; }
        return new Promise(unlock => { releaseHost = unlock; resolve(); });
      }).catch(reject);
    });
  } finally { openingHost = false; }
}

// Virtue checks the Storyteller calls for, with the trigger difficulties from V20 pp. 298–300 and 313.
// The first Virtue the character has is rolled alone (Self-Control or Instinct, Courage, Conscience or Conviction).
const v20Checks = Object.freeze([
  { id: 'frenzy', label: 'Frenzy', vampire: true, virtues: ['Self-Control', 'Instinct'],
    note: 'Five successes resist the frenzy; each success short of five holds it off for one turn, then roll again. Failure: the character frenzies. Botch: frenzy until the Storyteller ends it.',
    triggers: [['Smell of blood (hungry)', 3], ['Sight of blood (hungry)', 4], ['Being harassed', 4], ['Life-threatening situation', 4], ['Malicious taunts', 4],
      ['Physical provocation', 6], ['Taste of blood (hungry)', 6], ['Loved one in danger', 7], ['Outright public humiliation', 8], ['Urge to an atrocity (9 minus Conscience)', 'atrocity']] },
  { id: 'rotschreck', label: 'Rötschreck', vampire: true, virtues: ['Courage'],
    note: 'Five successes overcome the Red Fear, as with frenzy. Failure: the character flees in panic. Botch: frenzy until the Storyteller ends it. One Willpower keeps control for one turn.',
    triggers: [['Lighting a cigarette', 3], ['Sight of a torch', 5], ['Bonfire', 6], ['Obscured sunlight', 7], ['Being burned', 7], ['Direct sunlight', 8], ['Trapped in a burning building', 9]] },
  { id: 'humanity', label: 'Humanity', virtues: ['Conscience', 'Conviction'],
    note: 'Degeneration: success keeps the Humanity or Path rating; failure loses one dot; a botch also costs a dot of Conscience and may bring a derangement. No Willpower on this roll.',
    triggers: [['Act against the Hierarchy of Sins', 8]] }
]);
let lastCheck = null;
// Forget a called check, and its "Frenzy check: …" note, once the roll no longer is that check.
function clearCheck() {
  if (lastCheck && $('stakes').value.startsWith(lastCheck.label + ' check:')) $('stakes').value = '';
  lastCheck = null;
  $('roll-check-note').hidden = true;
}
let checkPickerFilled = false;
function fillCheckPicker() {
  const picker = $('roll-check');
  picker.replaceChildren(new Option('Choose a check…', ''));
  for (const check of v20Checks) {
    const group = document.createElement('optgroup');
    group.dataset.check = check.id;
    group.label = check.label + ' (' + check.virtues.join(' / ') + ')';
    check.triggers.forEach(([trigger, difficulty], index) => group.append(new Option(trigger + (typeof difficulty === 'number' ? ' · ' + difficulty : ''), check.id + ':' + index)));
    picker.append(group);
  }
}
// Fills the roll form for a check: the Virtue alone, the trigger's difficulty and a heading for the journal.
function applyCheck(value) {
  const [checkId, index] = String(value).split(':');
  const check = v20Checks.find(item => item.id === checkId);
  const trigger = check?.triggers[Number(index)];
  if (!check || !trigger) return;
  const target = host.seats.find(item => item.id === $('roll-target').value);
  const sheet = target ? seatSheet(target) : selectedSheet();
  const virtue = check.virtues.find(name => Number.isInteger(traitDots(sheet, name))) ?? check.virtues[0];
  const conscience = traitDots(sheet, 'Conscience') ?? traitDots(sheet, 'Conviction');
  const difficulty = trigger[1] === 'atrocity' ? Math.max(2, 9 - (conscience ?? 3)) : trigger[1];
  const form = $('roll');
  for (const input of form.querySelectorAll?.('input[name="attribute"]') ?? []) input.checked = input.value === virtue;
  for (const input of form.querySelectorAll?.('input[name="ability"]') ?? []) input.checked = input.value === '';
  form.elements.namedItem('difficulty').value = String(difficulty);
  $('stakes').value = (check.label + ' check: ' + trigger[0].replace(/ \(9 minus Conscience\)$/u, '')).slice(0, 80);
  lastCheck = { ...check, virtue };
  $('roll-check-note').textContent = check.note;
  $('roll-check-note').hidden = false;
  $('roll-check').value = '';
  updateRoll();
}
const difficultyWords = { 2: 'Trivial', 3: 'Easy', 4: 'Routine', 5: 'Straightforward', 6: 'Standard', 7: 'Challenging', 8: 'Difficult', 9: 'Extremely difficult', 10: 'Nearly impossible' };
// Each trait chip shows the selected character's rating; zero-rated choices are dimmed, not hidden.
function annotateTraitChips(sheet) {
  for (const input of $('rule-fields').querySelectorAll?.('.trait-chip input') ?? []) {
    const chip = input.parentElement;
    const value = (input.name === 'attribute' || input.name === 'ability') && input.value && sheet ? traitDots(sheet, input.value) : undefined;
    let tag = chip.querySelector('.chip-rating');
    chip.toggleAttribute('data-zero', value === 0);
    if (!Number.isInteger(value)) { tag?.remove(); continue; }
    if (!tag) { tag = element('span', '', 'chip-rating'); tag.setAttribute('aria-hidden', 'true'); chip.append(tag); }
    tag.textContent = String(value);
    chip.title = input.value + ' ' + value;
  }
}
const percent = x => x > 0 && x < .005 ? '<1%' : x > .995 && x < 1 ? '>99%' : Math.round(x * 100) + '%';
function renderOdds(pool, difficulty, specialty = false, willpower = false) {
  const row = $('roll-odds');
  if (!Number.isInteger(pool) || pool < 1 || pool > 30 || !Number.isInteger(difficulty) || difficulty < 2 || difficulty > 10) { row.hidden = true; row.textContent = ''; return; }
  const odds = ChronicleDice.odds(pool, difficulty, specialty, willpower);
  row.hidden = false;
  row.textContent = 'Chance: ' + percent(odds.success) + ' success · ' + percent(odds.botch) + ' botch · about ' + odds.expected.toFixed(1) + ' successes on average';
}
function ruleField({ name, label, groups, none, min, max, initial }) {
  if (groups) {
    const picker = element('fieldset', '', 'trait-picker trait-picker-' + name);
    picker.append(element('legend', label));
    const grid = element('div', '', 'trait-groups');
    const chip = (value, text) => {
      const label = element('label', '', 'trait-chip');
      const radio = document.createElement('input');
      Object.assign(radio, { type: 'radio', name, value, checked: value === initial });
      label.append(radio, element('span', text));
      return label;
    };
    for (const [group, names] of Object.entries(groups)) {
      const section = element('div', '', 'trait-group');
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', group);
      const heading = element('div', group, 'trait-group-title');
      heading.setAttribute('aria-hidden', 'true');
      const choices = element('div', '', 'trait-options');
      choices.append(...names.map(item => chip(item, item)));
      section.append(heading, choices);
      grid.append(section);
    }
    if (none) {
      const single = chip('', 'Attribute only');
      single.classList.add('attribute-only');
      picker.append(single);
    }
    if (name === 'ability') {
      const nav = element('div', '', 'ability-switch');
      const options = Object.keys(groups);
      picker.dataset.abilityGroup = options.find(group => groups[group].includes(initial)) ?? options[0];
      for (const category of options) {
        const button = playerButton(category, () => {
          picker.dataset.abilityGroup = category;
          for (const tab of nav.children) tab.setAttribute('aria-pressed', String(tab === button));
        }, 'ghost small');
        button.setAttribute('aria-pressed', String(picker.dataset.abilityGroup === category));
        nav.append(button);
      }
      picker.append(nav);
    }
    picker.append(grid);
    return picker;
  }
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  input.name = name;
  if (min === undefined) {
    input.type = 'checkbox';
    wrapper.className = 'check';
    wrapper.append(input, label);
    return wrapper;
  } else Object.assign(input, { type: 'number', min, max, value: initial, required: true });
  if (name === 'attributeDots' || name === 'abilityDots') wrapper.className = 'trait-rating';
  if (name === 'difficulty') {
    // A stepper with the V20 difficulty words; typing a number still works.
    const step = delta => {
      input.value = String(Math.min(max, Math.max(min, (Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : initial) + delta)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const less = playerButton('−', () => step(-1), 'ghost small difficulty-step');
    less.setAttribute('aria-label', 'Lower difficulty');
    const more = playerButton('+', () => step(1), 'ghost small difficulty-step');
    more.setAttribute('aria-label', 'Raise difficulty');
    const word = element('span', difficultyWords[initial] ?? '', 'difficulty-word');
    word.id = 'difficulty-word';
    wrapper.className = 'difficulty-stepper';
    wrapper.append(label, less, input, more, word);
    return wrapper;
  }
  wrapper.append(label, input);
  return wrapper;
}

const tableSheets = () => Array.isArray(host?.sheets) ? host.sheets : [];
const selectedSheet = () => tableSheets().find(sheet => sheet.id === $('roll-sheet').value);
const actorKey = () => 'solo-actor:' + host?.id;
const actorChoices = new Map();
const activeCharacter = () => tableSheets().find(sheet => sheet.id === $('active-character').value) ??
  (tableSheets().length === 1 ? tableSheets()[0] : null);
function refreshActiveCharacter() {
  const local = sessionMode === 'local' && host?.rules === 'v20@1';
  $('actor-field').hidden = !local || !tableSheets().length;
  $('actor-resources').hidden = true;
  if (!local) { renderActorCard(null); renderVitals(); return; }
  const picker = $('active-character');
  picker.replaceChildren();
  option(picker, '', 'Choose a character');
  for (const sheet of tableSheets()) option(picker, sheet.id, sheet.name);
  let saved;
  try { saved = actorChoices.has(host.id) ? actorChoices.get(host.id) : read(actorKey()); } catch { /* Optional local preference. */ }
  const open = ChronicleTurns.active(host);
  const selected = open?.actorId ?? (tableSheets().some(sheet => sheet.id === saved) ? saved : tableSheets().length === 1 ? tableSheets()[0].id : '');
  picker.value = selected;
  picker.disabled = Boolean(open);
  const actor = activeCharacter();
  if (actor) {
    if (selected && !open && selected !== saved) {
      actorChoices.set(host.id, selected);
      try { write(actorKey(), selected); } catch { /* The in-memory choice is still authoritative. */ }
    }
    $('actor-resources').hidden = false;
    $('actor-resources').textContent = resourceSummary(actor, host);
  }
  renderActorCard(actor);
  renderVitals();
}
function resourceSummary(sheet, table) {
  const health = healthState(sheet);
  return [...(health ? [healthLabel(health)] : []), ...sheetPools(sheet).map(pool => (pool === 'willpower' ? 'WP ' : 'Blood ') +
    ((table ? ChronicleTurns.balance(table, sheet.id, pool) : sheet.resources?.[pool]) ?? '?'))].join(' · ');
}
// Mortals have no blood pool.
const sheetPools = sheet => isMortal(sheet) ? ['willpower'] : ['blood', 'willpower'];
// "Mortal · Concept" or "Clan · Generation 10 · Concept" for headers and lists.
function sheetLine(sheet, extra = []) {
  return (isMortal(sheet) ? ['Mortal', sheet.concept] : [sheet.clan, sheet.generation ? 'Generation ' + sheet.generation : '', sheet.concept])
    .concat(extra).filter(Boolean).join(' · ');
}
// V20 health levels in damage order. A sheet's health text leads with the current level.
const healthLevels = ['Bruised', 'Hurt', 'Injured', 'Wounded', 'Mauled', 'Crippled', 'Incapacitated'];
function healthState(sheet) {
  const text = String(sheet?.health ?? '').trim();
  // Tracked boxes (set by the Storyteller) win over the free health text.
  if (ChronicleSheets.tracked(sheet)) {
    const damage = ChronicleSheets.damageOf(sheet);
    const wound = ChronicleSheets.woundState(damage);
    return { level: wound.level, label: wound.label, text, damage, boxes: ChronicleSheets.damageBoxes(damage), penalty: wound.penalty, note: wound.note ?? '' };
  }
  if (!text) return null;
  const head = text.split(/[(\n·,;]/u)[0].trim();
  if (/^(?:uninjured|unhurt|healthy|unverletzt)$/iu.test(head)) return { level: 0, label: 'Uninjured', text };
  const level = healthLevels.findIndex(name => head.toLowerCase().startsWith(name.toLowerCase()));
  return level < 0 ? { level: null, label: head || text, text } : { level: level + 1, label: healthLevels[level], text };
}
function trackBoxes(filled, total, kind, titles = []) {
  const row = element('span', '', 'track track-' + kind);
  row.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < total; n++) {
    const box = element('i', '', n < filled ? 'filled' : '');
    if (titles[n]) box.title = titles[n];
    row.append(box);
  }
  return row;
}
const damageMark = { bashing: '/', lethal: '×', aggravated: '✱' };
// Seven boxes; tracked damage shows its type: / bashing, × lethal, ✱ aggravated.
function healthTrack(state) {
  if (!state?.boxes) return trackBoxes(state?.level ?? 0, healthLevels.length, 'health', healthLevels);
  const row = element('span', '', 'track track-health track-damage');
  row.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < healthLevels.length; n++) {
    const type = state.boxes[n];
    const box = element('i', type ? damageMark[type] : '', type ? 'filled ' + type : '');
    box.title = healthLevels[n] + (type ? ': ' + type : '');
    row.append(box);
  }
  return row;
}
// "Hurt · −1 die" for summaries.
const penaltyText = state => state?.penalty == null ? (state?.level ? 'cannot act' : '') : state.penalty ? '−' + -state.penalty + (state.penalty === -1 ? ' die' : ' dice') : '';
const healthLabel = state => !state ? 'Uninjured' : [state.label, state.boxes ? penaltyText(state) : ''].filter(Boolean).join(' · ');
function poolState(sheet, key) {
  const now = host ? ChronicleTurns.balance(host, sheet.id, key) : sheet.resources?.[key];
  return { now, cap: ChronicleTurns.resourceCapacity(sheet, key) };
}
function clanGlyph(sheet) {
  const clan = clean(sheet?.clan, 48);
  if (!clan) return null;
  let hue = 0;
  for (const char of clan.toLowerCase()) hue = (hue * 31 + char.codePointAt(0)) % 360;
  const glyph = element('span', clan[0].toUpperCase(), 'clan-glyph');
  glyph.style.setProperty?.('--glyph-hue', String(hue));
  glyph.title = clan;
  glyph.setAttribute('aria-hidden', 'true');
  return glyph;
}
function renderActorCard(actor) {
  const card = $('actor-card');
  card.replaceChildren();
  card.hidden = !actor;
  if (!actor) return;
  const line = (label, value, track) => {
    const row = element('div', '', 'actor-track');
    row.append(element('span', label, 'actor-track-label'), track ?? element('span', ''), element('span', value, 'actor-track-value'));
    return row;
  };
  const health = healthState(actor);
  const open = playerButton('', () => openSheetEditor(actor, true), 'ghost small actor-card-open');
  open.setAttribute('aria-label', 'Open the sheet for ' + actor.name);
  const who = element('span', '', 'actor-card-name');
  const glyph = clanGlyph(actor);
  if (glyph) who.append(glyph);
  who.append(element('strong', actor.name));
  const kindLabel = isMortal(actor) ? 'Mortal' : clean(actor.clan, 48);
  open.append(who, element('span', kindLabel ? kindLabel + ' · Sheet' : 'Sheet', 'actor-card-hint'));
  const healthTrackNode = Number.isInteger(health?.level) ? healthTrack(health) : null;
  let healthRow;
  if (host?.rules === 'v20@1') {
    // The Storyteller changes health straight from the card.
    healthRow = playerButton('', () => openHealth(actor.id), 'ghost actor-track actor-health');
    healthRow.setAttribute('aria-label', 'Health: ' + healthLabel(health) + '. Change health of ' + actor.name);
    healthRow.title = 'Change health';
    healthRow.append(element('span', 'Health', 'actor-track-label'), healthTrackNode ?? element('span', ''), element('span', healthLabel(health), 'actor-track-value'));
  } else healthRow = line('Health', healthLabel(health), healthTrackNode);
  card.append(open, healthRow);
  for (const key of sheetPools(actor)) {
    const label = key === 'blood' ? 'Blood' : 'Willpower';
    const { now, cap } = poolState(actor, key);
    card.append(line(label, now == null ? '?' : cap ? now + ' / ' + cap : String(now),
      Number.isInteger(now) && cap ? trackBoxes(Math.min(now, 20), Math.min(cap, 20), key) : null));
  }
}
$('active-character').onchange = () => {
  if (!host) return;
  renderMoodChips();
  actorChoices.set(host.id, $('active-character').value);
  try { write(actorKey(), $('active-character').value); } catch { /* The picker remains usable. */ }
  refreshActiveCharacter();
};
$('actor-resources').onclick = () => {
  if (!host && guest?.sheet) return openSheetEditor(guest.sheet);
  const actor = activeCharacter(); if (actor) openResources(actor.id);
};
let editingSheet = null;
let sheetInputs = [];
let sheetDetails = [];
function refreshRollSheets(selection = "") {
  const picker = $('roll-sheet');
  picker.replaceChildren();
  option(picker, '', 'Manual dice pool');
  for (const sheet of tableSheets()) option(picker, sheet.id, sheet.name);
  picker.value = tableSheets().some(sheet => sheet.id === selection) ? selection : '';
  $('roll-sheet-row').hidden = host?.rules !== 'v20@1';
}
function renderLocalAudience() {
  $('audience').replaceChildren();
  option($('audience'), '', 'Local journal');
  $('audience').value = '';
  markAudience();
}
function renderCharacterRoster() {
  const list = $('character-roster');
  list.replaceChildren();
  $('roster-empty').hidden = tableSheets().length > 0;
  for (const sheet of tableSheets()) {
    const row = element('li', '', 'character-card');
    const actions = element('div', '', 'button-row');
    actions.append(playerButton('Open sheet', () => openSheetEditor(sheet, true), 'small'), playerButton('Roll', () => {
      $('character-panel').close();
      showDice(true, '', sheet.id);
    }, 'ghost small'));
    const current = sheetPools(sheet).map(key => {
      const points = ChronicleTurns.balance(host,sheet.id,key);
      return points === null ? '' : (key === 'blood' ? 'Blood ' : 'Willpower ') + points;
    }).filter(Boolean);
    const traits = sheetLine(sheet, current);
    row.append(element('strong', sheet.name),
      element('p', traits || Object.keys(sheet.attributes).length + ' attributes / ' + Object.keys(sheet.abilities).length + ' abilities recorded', 'hint'), actions);
    list.append(row);
  }
}
$('roster-add').onclick = () => openSheetEditor(null);
$('roster-create').onclick = () => openMortalCreation();
$('character-shortcut').onclick = () => {
  if (!host) {
    if (guest?.sheet) openSheetEditor(guest.sheet);
    else if (guest?.seatId) showGuestCharacters();
    return;
  }
  if (host.rules !== 'v20@1' || $('character-panel').open) return;
  renderCharacterRoster();
  $('character-panel').showModal();
};
$('close-characters').onclick = () => $('character-panel').close();
$('enable-coop').onclick = () => {
  if (!host || host.scenarioId || sessionMode !== 'local') return;
  cloudChoice = null;
  if (ChronicleTurns.active(host)) return status('Resolve or abort this local turn before opening co-op.');
  saveComposerDraft();
  sessionMode = 'coop';
  $('local-controls').hidden = true;
  $('connection-details').hidden = false;
  refreshTurnUI();
  $('solo-action').hidden = true;
  $('storyteller-settings').hidden = true;
  $('tool-private').hidden = false;
  $('tool-private').title = 'Whisper to the Storyteller';
  $('tool-private').setAttribute('aria-label', 'Whisper to the Storyteller');
  $('side-heading').hidden = false;
  $('host-controls').hidden = false;
  $('recap-card-full').hidden = true;
  renderStBar();
  $('sidebar-label').textContent = 'Players';
  setTableSidebar(true);
  $('subtitle').textContent = 'Co-op / ' + rulesets[host.rules].label;
  setMode('narration');
  refreshActiveCharacter();
  updateInviteControls();
  $('entry').value = '';
  $('audience').value = '';
  renderSeats();
  restoreComposerDraft();
  try { sessionStorage.setItem(key + 'hosting', host.id); } catch { /* Optional storage. */ }
  void restoreMeteredHost();
  $('side-heading').focus();
};

let resourceActor = null;
function getResourceInput() {
  return { kind: $('resource-kind').value, night: $('resource-night').value, note: $('resource-note').value, amount: $('resource-amount').valueAsNumber };
}
function renderResourcePreview() {
  const input = getResourceInput();
  $('resource-night-field').hidden = input.kind !== 'awaken';
  $('resource-note-field').hidden = input.kind === 'awaken';
  $('resource-amount-field').hidden = !['feed', 'recover'].includes(input.kind);
  $('resource-amount').disabled = $('resource-amount-field').hidden;
  $('resource-amount').max = input.kind === 'recover' ? 10 : 100;
  $('resource-apply').disabled = true;
  try {
    const preview = ChronicleTurns.previewResource(host, resourceActor, input);
    $('resource-preview').textContent = preview.pool + ': ' + preview.before + ' to ' + preview.after;
    $('resource-apply').disabled = false;
  } catch (error) {
    $('resource-preview').textContent = error.message;
  }
}
function renderResourceBook() {
  const sheet = tableSheets().find(item => item.id === resourceActor);
  if (!sheet) return;
  $('resource-balances').textContent = ['blood', 'willpower'].map(pool => {
    const max = ChronicleTurns.resourceCapacity(sheet, pool);
    return pool + ': ' + (ChronicleTurns.balance(host, sheet.id, pool) ?? 'unknown') + (max === null ? '' : ' / ' + max);
  }).join(' | ');
  const history = $('resource-history');
  history.replaceChildren();
  const last = ChronicleTurns.latestResource(host, sheet.id);
  for (const entry of ChronicleTurns.resourceEntries(host, sheet.id).slice(-8).reverse()) {
    const row = element('li', '', 'resource-history-item');
    const receipt = entry.receipt;
    row.append(element('strong', ChronicleTurns.resourceRules[receipt.kind] + ' (' + receipt.before + ' to ' + receipt.after + ')'));
    row.append(element('p', (receipt.night || receipt.note) + (receipt.voidedAt == null ? '' : ' / Reversed'), 'hint'));
    if (entry === last) row.append(playerButton('Undo booking', () => {
      try {
        setHost(ChronicleTurns.undoResource(host, sheet.id, entry.id, Date.now()));
        refreshAfterResource();
        $('resource-feedback').textContent = 'Booking reversed.';
        $('close-resources').focus();
      } catch (error) { $('resource-feedback').textContent = error.message; }
    }, 'ghost small'));
    history.append(row);
  }
  if (!history.children.length) history.append(element('li', 'No bookings yet.', 'hint'));
  renderResourcePreview();
}
function refreshAfterResource() {
  refreshLocalJournal();
  if (sessionMode === 'coop') syncGuestCharacters();
  renderResourceBook();
}
function openResources(actorId) {
  const sheet = tableSheets().find(item => item.id === actorId);
  if (!sheet || host?.rules !== 'v20@1') return;
  resourceActor = actorId;
  $('resources-title').textContent = sheet.name + ' / Resources';
  $('resource-form').reset();
  for (const choice of $('resource-kind').options ?? []) choice.hidden = choice.disabled = isMortal(sheet) && ['awaken', 'feed'].includes(choice.value);
  if (isMortal(sheet)) $('resource-kind').value = 'recover';
  $('resource-feedback').textContent = '';
  renderResourceBook();
  $('resources-dialog').showModal();
}
$('resource-form').addEventListener('input', () => { $('resource-feedback').textContent = ''; renderResourcePreview(); });
$('resource-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!$('resources-dialog').open || !resourceActor || $('resource-apply').disabled) return;
  try {
    const result = ChronicleTurns.postResource(host, resourceActor, getResourceInput(), id(), Date.now());
    setHost(result.table);
    $('resource-night').value = '';
    $('resource-note').value = '';
    refreshAfterResource();
    $('resource-feedback').textContent = 'Booking saved.';
  } catch (error) { $('resource-feedback').textContent = error.message; }
});
$('close-resources').onclick = () => $('resources-dialog').close();
$('resources-dialog').onclose = () => { if (!$('resources-dialog').open) resourceActor = null; };

function openSheetEditor(sheet, viewing = false) {
  const readOnly = !host || viewing;
  if ((!host && (!sheet || !guest?.admitted)) || (host && host.rules !== 'v20@1')) return;
  $('sheet-host-tools').hidden = readOnly;
  $('sheet-save').hidden = readOnly;
  $('sheet-read').hidden = !readOnly;
  $('sheet-fields').hidden = readOnly;
  $('sheet-to-resources').hidden = !(host && sheet && readOnly);
  $('sheet-edit-from-view').hidden = !(host && sheet && readOnly);
  $('sheet-edit-from-view').onclick = () => { if (host && sheet) openSheetEditor(sheet); };
  // Points left from creation, or a sheet that never recorded any: offer to spend them.
  const freebiesLeft = sheet ? ChronicleSheets.freebies.left(sheet) : 0;
  $('sheet-freebies').hidden = !(host && sheet && readOnly && freebiesLeft > 0);
  $('sheet-freebies').textContent = 'Freebie points (' + freebiesLeft + ')';
  $('sheet-freebies').onclick = () => { if (host && sheet) openFreebieSpend(sheet); };
  $('sheet-to-resources').onclick = () => { if (host && sheet) openResources(sheet.id); };
  $('cancel-sheet').textContent = readOnly ? 'Close' : 'Cancel';
  $('sheet-debug').hidden = Boolean(sheet);
  $('sheet-joinable').checked = Boolean(sheet?.joinable);
  $('sheet-name').readOnly = readOnly;
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  editingSheet = sheet?.id ?? null;
  $('sheet-kicker').textContent = readOnly ? (isMortal(sheet) ? 'V20 / Mortal' : 'V20 / Vampire') : sheet ? 'V20 / Editing character' : 'V20 / New character';
  $('sheet-title').textContent = sheet?.name || 'New character';
  const subtitle = readOnly ? [sheet.pronouns, sheetLine(sheet)].filter(Boolean).join(' · ') : '';
  $('sheet-subtitle').textContent = subtitle;
  $('sheet-subtitle').hidden = !subtitle;
  $('sheet-feedback').textContent = '';
  if (readOnly) {
    renderSheetRead(sheet);
    $('sheet-dialog').showModal();
    renderSheetFace();
    $('sheet-read').scrollTop = 0;
    return;
  }
  $('sheet-name').value = sheet?.name ?? '';
  const editor = $('sheet-details');
  editor.replaceChildren();
  const editGroup = (title, open = false) => {
    const section = element('details', '', 'sheet-edit-section');
    const body = element('div', '', 'sheet-edit-grid');
    section.open = open;
    section.append(element('summary', title), body);
    editor.append(section);
    return body;
  };
  sheetInputs = [];
  for (const [kind, groups] of Object.entries({ attributes, abilities })) {
    const ratings = editGroup(kind === 'attributes' ? 'Attributes' : 'Abilities', kind === 'attributes');
    ratings.classList.add('sheet-edit-ratings');
    for (const [category, names] of Object.entries(groups)) {
      const group = document.createElement('fieldset');
      group.append(element('legend',category));
      for (const name of names) {
        const field = document.createElement('label');
        const input = document.createElement('input');
        Object.assign(input,{type:'number',min:0,max:10,step:1,value:sheet?.[kind]?.[name] ?? ''});
        input.readOnly = readOnly;
        field.append(name, input);
        group.append(field);
        sheetInputs.push({ kind, name, input });
      }
      ratings.append(group);
    }
  }
  sheetDetails = [];
  const kindField = document.createElement('label');
  const kindInput = document.createElement('select');
  kindInput.id = 'sheet-kind';
  for (const [value, label] of [['vampire', 'Vampire'], ['mortal', 'Mortal human']]) option(kindInput, value, label);
  kindInput.value = isMortal(sheet) ? 'mortal' : 'vampire';
  kindField.append('Kind', kindInput);
  const groups = new Map([
    ['Identity', editGroup('Identity')],
    ['Advantages', editGroup('Disciplines & advantages')],
    ['State', editGroup('Health & progression')],
    ['Resources', editGroup('Resource values')],
    ['Details', editGroup('Merits, flaws & notes')]
  ]);
  groups.get('Identity').append(kindField);
  for (const field of sheetFields) {
    const [section, key] = field.key.split(".");
    const value = key ? sheet?.[section]?.[key] : sheet?.[section];
    const input = document.createElement(field.type === 'longtext' ? 'textarea' : 'input');
    if (field.type === 'integer') Object.assign(input,{type:'number',step:1,min:field.min,max:field.max});
    if (field.type === 'longtext') input.rows = 2;
    if (field.key === 'pronouns' && !readOnly) {
      input.id = 'sheet-pronouns';
      input.placeholder = 'Optional; choose or type your own';
      input.setAttribute('list','sheet-pronouns-options');
      const list = document.createElement('datalist');
      list.id = 'sheet-pronouns-options';
      for (const pronouns of ['she/her','he/him','they/them','she/they','he/they','any pronouns']) {
        const item = document.createElement('option');
        item.value = pronouns;
        list.append(item);
      }
      groups.get(field.group).append(list);
    }
    if (['nature', 'demeanor'].includes(field.key) && !readOnly) {
      input.setAttribute('list', 'sheet-archetype-options');
      input.placeholder = 'Choose an Archetype or type your own';
      if (field.key === 'nature') groups.get(field.group).append(datalist('sheet-archetype-options', ChronicleSheets.archetypes.map(item => item.name)));
    }
    if (field.maxLength) input.maxLength = field.maxLength;
    input.value = value ?? '';
    input.readOnly = readOnly;
    if (key && ['blood','willpower'].includes(key) && sheetBalanceLocked(sheet?.id,key)) {
      input.disabled = true;
      input.title = 'Starting value is locked while the ledger depends on it.';
    }
    const label = document.createElement('label');
    if (field.type === 'longtext') label.className = 'sheet-wide';
    label.append(field.label,input);
    groups.get(field.group).append(label);
    sheetDetails.push({field,input,label});
  }
  const showKind = () => {
    const mortal = kindInput.value === 'mortal';
    for (const {field, label} of sheetDetails) label.hidden = mortal && vampireOnly.includes(field.key);
    groups.get('Advantages').closest?.('details')?.querySelector?.('summary')?.replaceChildren(mortal ? 'Advantages' : 'Disciplines & advantages');
  };
  kindInput.onchange = showKind;
  showKind();
  $('sheet-dialog').showModal();
  renderSheetFace();
  $('sheet-fields').scrollTop = 0;
}
function rollTerm(kind, name) {
  const term = element('dt', '');
  const button = playerButton(name, () => kind === 'attributes'
    ? openPlayerRoll(name, $('player-roll-ability').value)
    : openPlayerRoll($('player-roll-attribute').value || 'Dexterity', name), 'sheet-roll-trait');
  button.setAttribute('aria-label', 'Roll ' + name);
  button.title = 'Roll ' + name;
  term.append(button);
  return term;
}
function ratingDots(points) {
  const dots = element('span', '', 'sheet-dots');
  dots.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < Math.max(5, points); n++) dots.append(element('i', '', n < points ? 'filled' : ''));
  return dots;
}
function renderSheetRead(sheet) {
  const view = $('sheet-read');
  view.replaceChildren();
  const status = element('dl', '', 'sheet-status');
  const metric = (label, value, capacity = null, style = '') => {
    const stat = element('div', '', 'sheet-metric ' + style);
    stat.append(element('dt', label), element('dd', value == null ? 'Unknown' : String(value), value == null ? 'sheet-unknown' : ''));
    if (value != null && capacity != null) stat.lastChild.append(element('span', ' / ' + capacity, 'sheet-capacity'));
    status.append(stat);
    return stat;
  };
  const pool = (label, key, style = '') => {
    const { now, cap } = poolState(sheet, key);
    const stat = metric(label, now, cap, style);
    if (Number.isInteger(now) && cap) stat.append(trackBoxes(Math.min(now, 20), Math.min(cap, 20), key));
  };
  if (!isMortal(sheet) && (sheet.resources?.blood != null || sheet.resources?.bloodMax != null || sheet.clan)) pool('Blood', 'blood', 'sheet-blood');
  pool('Willpower', 'willpower');
  const morality = metric(sheet.path || 'Humanity', sheet.humanity, sheet.humanity == null ? null : 10);
  if (Number.isInteger(sheet.humanity)) morality.append(trackBoxes(sheet.humanity, 10, 'humanity'));
  const health = healthState(sheet);
  const healthStat = metric('Health', health ? healthLabel(health) : null, null, 'sheet-health');
  if (Number.isInteger(health?.level)) healthStat.append(healthTrack(health));
  if (health?.note) healthStat.append(element('p', health.note, 'sheet-health-note'));
  if (host?.rules === 'v20@1' && sheet.id && tableSheets().some(item => item.id === sheet.id)) healthStat.append(playerButton('Change', () => openHealth(sheet.id), 'ghost small sheet-health-change'));
  // Free notes beyond the level and its legend stay readable.
  if (health && !/^[^(]*\((?:[^()]*\bBruised\b[^()]*)\)\s*$/u.test(health.text) && health.text !== health.label) healthStat.append(element('p', health.text, 'sheet-health-note'));
  view.append(status);
  const persona = element('dl', '', 'sheet-persona');
  for (const [label, key] of [['Nature', 'nature'], ['Demeanor', 'demeanor']]) {
    if (!sheet[key]) continue;
    const item = element('div', '', 'sheet-persona-item');
    item.append(element('dt', label), element('dd', sheet[key]));
    const known = key === 'nature' && ChronicleSheets.archetype(sheet[key]);
    if (known) item.append(element('p', 'Regains Willpower: ' + known.regain, 'sheet-persona-rule'));
    persona.append(item);
  }
  if (persona.children?.length || persona.childNodes?.length) view.append(persona);

  const traits = element('div', '', 'sheet-trait-page');
  const toolbar = element('div', '', 'sheet-trait-toolbar');
  const compactHelp = 'Showing traits rated 1 or higher.';
  const help = element('p', compactHelp, 'hint');
  const toggle = playerButton('Show all traits', () => {
    const all = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(all));
    help.textContent = (all ? 'All traits. A dash means unknown.' : compactHelp) + (rollable ? ' Tap a trait to roll it.' : '');
    renderTraits(all);
  }, 'ghost small');
  toggle.setAttribute('aria-pressed', 'false');
  toggle.setAttribute('aria-controls', 'sheet-rating-groups');
  toolbar.append(help, toggle);
  const ratingGroups = element('div');
  ratingGroups.id = 'sheet-rating-groups';
  traits.append(toolbar, ratingGroups);
  // A player's own sheet at a co-op table: tap a trait to roll it.
  const rollable = !host && Boolean(guest?.admitted && guest.freeRoll && guest.sheet?.id && guest.sheet.id === sheet.id);
  if (rollable) help.textContent = compactHelp + ' Tap a trait to roll it.';
  function renderTraits(all) {
    ratingGroups.replaceChildren();
    for (const [kind, categories] of Object.entries({ attributes, abilities })) {
      const group = element('section', '', 'sheet-read-traits');
      group.append(element('h3', kind === 'attributes' ? 'Attributes' : 'Abilities'));
      const columns = element('div', '', 'sheet-columns');
      for (const [category, names] of Object.entries(categories)) {
        const shown = name => all || sheet[kind]?.[name] > 0;
        if (!names.some(shown)) continue;
        const card = element('section', '', 'sheet-trait-card');
        card.append(element('h4', category));
        const list = element('dl', '', 'sheet-read-list');
        for (const name of names) {
          const points = sheet[kind]?.[name];
          const known = Number.isInteger(points);
          if (!shown(name)) continue;
          const value = element('dd', '', known ? '' : 'sheet-unknown');
          if (known) {
            value.append(ratingDots(points), element('span', String(points), 'sheet-dot-number'));
          } else {
            const dash = element('span', '\u2014');
            dash.setAttribute('aria-hidden', 'true');
            value.append(dash, element('span', 'Unknown', 'sheet-visually-hidden'));
          }
          list.append(rollable ? rollTerm(kind, name) : element('dt', name), value);
        }
        card.append(list);
        columns.append(card);
      }
      group.append(columns.children.length ? columns : element('p', all ? 'No ratings recorded.' : 'No ratings above zero.', 'hint'));
      ratingGroups.append(group);
    }
    // Virtues and backgrounds written as "Name 3, Name 2" read as dots too.
    const advantageCards = rated.map(([label, list]) => {
      const card = element('section', '', 'sheet-trait-card');
      const entries = element('dl', '', 'sheet-read-list');
      for (const [name, points] of list) {
        const value = element('dd');
        value.append(ratingDots(points), element('span', String(points), 'sheet-dot-number'));
        entries.append(element('dt', name), value);
      }
      card.append(element('h4', label), entries);
      return card;
    });
    if (advantageCards.length) {
      const group = element('section', '', 'sheet-read-traits');
      const columns = element('div', '', 'sheet-columns');
      columns.append(...advantageCards);
      group.append(element('h3', 'Advantages'), columns);
      ratingGroups.append(group);
    }
  }
  const rated = [['Virtues', 'virtues'], ['Backgrounds', 'backgrounds']]
    .map(([label, key]) => [label, parseRatedList(sheet[key]), key]).filter(([, list]) => list);
  renderTraits(false);

  const profile = element('div', '', 'sheet-profile');
  const groups = new Map();
  for (const field of sheetFields) {
    if (['pronouns','clan','generation','concept','path','humanity','health','nature','demeanor'].includes(field.key) || rated.some(item => item[2] === field.key) ||
      (isMortal(sheet) && vampireOnly.includes(field.key)) ||
      field.key.startsWith('resources.') || (!host && ['notes','player'].includes(field.key))) continue;
    const value = sheet[field.key];
    if (value == null || value === '') continue;
    if (!groups.has(field.group)) {
      const group = element('section', '', 'sheet-profile-group');
      const list = element('dl', '', 'sheet-profile-list');
      group.append(element('h3', field.group === 'State' ? 'Progression' : field.group), list);
      groups.set(field.group, list);
      profile.append(group);
    }
    const row = element('div', '', field.type === 'longtext' ? 'sheet-wide' : '');
    row.append(element('dt', field.label), element('dd', String(value)));
    groups.get(field.group).append(row);
  }
  if (!groups.size) profile.append(element('p', 'No additional character details recorded.', 'hint'));
  const sections = element('div', '', 'sheet-view-switch');
  sections.setAttribute('role','group');
  sections.setAttribute('aria-label','Character sheet sections');
  const pages = [[traits, 'Traits'], [profile, 'Profile']];
  const buttons = pages.map(([page, label], index) => {
    page.id = 'sheet-page-' + index;
    const button = playerButton(label, () => {
      buttons.forEach((tab, i) => {
        tab.setAttribute('aria-pressed', String(i === index));
        pages[i][0].hidden = i !== index;
      });
    }, 'ghost small');
    button.setAttribute('aria-controls',page.id);
    button.setAttribute('aria-pressed',String(index === 0));
    page.hidden = index !== 0;
    return button;
  });
  sections.append(...buttons);
  view.append(sections, traits, profile);
}
const sheetBalanceLocked = (sheetId, key) => Boolean(host && sheetId && (host.turns?.some(turn => turn.actorId === sheetId &&
  ((turn.status === 'closed' && turn.resource?.key === key) || (['open','closed'].includes(turn.status) && turn.rollSpend?.key === key))) ||
  ChronicleTurns.resourceEntries(host, sheetId).some(({receipt}) => receipt.pool === key && receipt.voidedAt == null)));
function saveHostSheet(sheetId, draft) {
  if (host?.rules !== 'v20@1') throw Error('Open a V20 table as Storyteller first.');
  const previous = sheetId && tableSheets().find(sheet => sheet.id === sheetId);
  if (sheetId && !previous) throw Error('That character sheet no longer exists.');
  const sheet = { ...normalizeSheet(draft), joinable: Boolean(draft.joinable), id: previous?.id ?? id(), revision: (previous?.revision ?? 0) + 1 };
  for (const key of ['blood','willpower']) {
    const locked = sheetBalanceLocked(sheet.id,key);
    if (locked && sheet.resources?.[key] !== previous?.resources?.[key]) throw Error('Undo dependent turns and bookings before changing starting ' + key + '.');
    const cap = ChronicleTurns.resourceCapacity(sheet, key);
    const current = locked ? ChronicleTurns.balance(host, sheet.id, key) : sheet.resources?.[key];
    if (cap !== null && current > cap && (cap !== ChronicleTurns.resourceCapacity(previous, key) || sheet.resources?.[key] !== previous?.resources?.[key])) {
      throw Error('Current ' + key + ' is above its capacity (' + cap + ').');
    }
  }
  const renamed = previous && previous.name !== sheet.name;
  setHost(movePortrait({ ...host, sheets: previous ? tableSheets().map(old => old.id === sheet.id ? sheet : old) : [...tableSheets(), sheet],
    seats: host.seats.map(seat => seat.sheetId === sheet.id ? { ...seat, character: sheet.name } : seat) }, renamed ? previous.name : '', sheet.name));
  if (renamed) { broadcastPortraits(); refreshPortraitViews(); }
  refreshActiveCharacter();
  if (sessionMode === 'coop') {
    syncGuestCharacters();
    renderSeats();
  }
  return sheet;
}
$('sheet-debug').onclick = () => {
  if (!host || editingSheet) return;
  let suffix = 1;
  while (tableSheets().some(sheet => sheet.name === 'Debug Character ' + suffix)) suffix++;
  $('sheet-name').value = 'Debug Character ' + suffix;
  $('sheet-joinable').checked = true;
  for (const {kind, name, input} of sheetInputs) input.value = kind === 'attributes' ? 3 : name === 'Stealth' ? 3 : 2;
  const sample = { clan: 'Brujah', concept: 'Playtest character', generation: 13, humanity: 7, xp: 0, 'resources.blood': 8, 'resources.bloodMax': 10, 'resources.willpower': 5, 'resources.willpowerMax': 5, health: 'Uninjured' };
  for (const {field, input} of sheetDetails) input.value = sample[field.key] ?? '';
  $('sheet-feedback').textContent = 'Test values filled in. Save to add a new sheet.';
};
$('new-sheet').onclick = () => openSheetEditor(null);

// Character creation after the V20 core rules: a vampire or a mortal human, step by step, freebie points last.
// The same freebie page also lets an existing character spend points they still have.
const creationSteps = ['Who', 'Attributes', 'Abilities', 'Advantages', 'Freebies', 'Review'];
const virtueHints = { Conscience: 'Your sense of right and wrong.', 'Self-Control': 'Keeping temper and fear in check.', Courage: 'Facing danger and horror.' };
const backgroundHints = { Allies: 'People who help when asked.', 'Alternate Identity': 'A second name with papers to match.', Contacts: 'People who tell you things.',
  Domain: 'A hunting ground that is yours.', Fame: 'A name the public knows.', Generation: 'Closer to Caine: lower generation, more blood.',
  Herd: 'Vessels who feed you willingly.', Influence: 'Pull in local institutions.', Mentor: 'Someone who guides and protects you.',
  Resources: 'Money, property and income.', Retainers: 'Servants, ghouls or loyal mortals.', Status: 'Standing among the Kindred.' };
const sectChoices = ['Camarilla', 'Sabbat', 'Anarch', 'Independent'];
const creationKind = () => mortalDraft?.kind === 'mortal' ? ChronicleSheets.mortal : ChronicleSheets.vampire;
const creationRules = () => creationKind().rules;
const ugly = () => mortalDraft?.kind === 'vampire' && ChronicleSheets.clans.find(clan => clan.name === mortalDraft.clan)?.appearanceZero;
const attributeBase = name => name === 'Appearance' && ugly() ? 0 : 1;
let mortalDraft = null;
let mortalStep = 0;
let mortalReached = 0;
// Spending freebie points on a sheet that already exists: { sheetId, buys, available }.
let freebieSpend = null;
function openMortalCreation() {
  if (host?.rules !== 'v20@1') return;
  for (const dialog of ['character-panel', 'sheet-dialog']) if ($(dialog).open) $(dialog).close();
  freebieSpend = null;
  mortalDraft = { kind: 'vampire', name: '', pronouns: '', concept: '', nature: '', demeanor: '', clan: '', sect: '', sire: '',
    attributesPriority: Object.keys(attributes), abilitiesPriority: Object.keys(abilities),
    attributes: {}, abilities: {}, disciplines: {}, virtues: {}, backgrounds: {}, freebies: {}, bloodRoll: rollDie() };
  mortalStep = mortalReached = 0;
  renderMortalStep();
  $('mortal-dialog').showModal();
}
const mortalSpent = (map, names, base) => names.reduce((total, name) => {
  const floor = typeof base === 'function' ? base(name) : base;
  return total + (map[name] ?? floor) - floor;
}, 0);
const dotsLeft = (label, budget, spent) => budget === spent ? '' :
  label + ': ' + (budget > spent ? 'spend ' + (budget - spent) + ' more' : 'remove ' + (spent - budget)) + (Math.abs(budget - spent) === 1 ? ' dot.' : ' dots.');
// What still blocks a step, or '' when it is complete.
function mortalStepProblem(step) {
  const draft = mortalDraft;
  if (step === 0) return !draft.name.trim() ? 'Give your character a name.' : draft.kind === 'vampire' && !draft.clan ? 'Choose a clan.' : '';
  const { steps } = creationKind().budget(draft);
  if (step === 1 || step === 2) {
    for (const row of steps[step === 1 ? 'attributes' : 'abilities']) { const problem = dotsLeft(row.group, row.budget, row.spent); if (problem) return problem; }
    return '';
  }
  if (step === 3) return (steps.disciplines ? dotsLeft('Disciplines', steps.disciplines.budget, steps.disciplines.spent) : '') ||
    dotsLeft('Virtues', steps.virtues.budget, steps.virtues.spent) || dotsLeft('Backgrounds', steps.backgrounds.budget, steps.backgrounds.spent);
  if (step === 4) { try { creationKind().build(draft); return ''; } catch (error) { return error.message; } }
  return '';
}
function mortalDotRow(label, value, base, max, pick, hint = '') {
  const row = element('div', '', 'mortal-trait');
  const name = element('span', '', 'mortal-trait-name');
  name.append(element('span', label));
  if (hint) name.append(element('small', hint));
  const dots = element('span', '', 'mortal-dots' + (max > 5 ? ' mortal-dots-long' : ''));
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-label', label + ', ' + value + (value === 1 ? ' dot' : ' dots'));
  for (let n = 1; n <= max; n++) {
    const dot = playerButton('', () => pick(n === value && n > base ? n - 1 : n), 'mortal-dot' + (n <= value ? ' filled' : '') + (n > base && n <= value ? ' bought' : ''));
    dot.setAttribute('aria-label', label + ' ' + n);
    dot.setAttribute('aria-pressed', String(n <= value));
    if (n <= base) { dot.disabled = true; dot.title = 'Already ' + base + (base === 1 ? ' dot.' : ' dots.'); }
    dots.append(dot);
  }
  if (!max) dots.append(element('span', '0', 'mortal-zero'));
  row.append(name, dots);
  return row;
}
// Sets one rating unless that would spend more than the group's dots.
function mortalSet(kind, name, value, base, groupNames, budget) {
  const map = mortalDraft[kind];
  if (value > (map[name] ?? base) && mortalSpent({ ...map, [name]: value }, groupNames, base) > budget) {
    $('mortal-feedback').textContent = 'No dots left there. Take one away first.';
    return;
  }
  map[name] = value;
  // Dots bought with freebies sit on top of the creation dots; changing the base starts them over.
  mortalDraft.freebies = keptMeritsFlaws();
  renderMortalStep(true);
}
function mortalBudgetLine(spent, budget) {
  const left = budget - spent;
  return element('p', left === 0 ? 'All ' + budget + ' dots spent' : left > 0 ? left + ' of ' + budget + (left === 1 && budget === 1 ? ' dot left' : ' dots left') : 'Remove ' + -left + (left === -1 ? ' dot' : ' dots'),
    'mortal-budget' + (left === 0 ? ' done' : left < 0 ? ' over' : ''));
}
function renderRankedStep(kind, groups, priorities, base, max, intro) {
  const page = element('div');
  page.append(element('p', intro, 'hint'));
  const order = mortalDraft[kind + 'Priority'];
  const columns = element('div', '', 'mortal-columns');
  for (const group of Object.keys(groups)) {
    const budget = priorities[order.indexOf(group)];
    const card = element('section', '', 'mortal-card');
    const head = element('div', '', 'mortal-card-head');
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', group + ' priority');
    priorities.forEach((dots, i) => option(pick, String(i), ['Primary', 'Secondary', 'Tertiary'][i] + ' · ' + dots));
    pick.value = String(order.indexOf(group));
    pick.onchange = () => {
      const next = [...order];
      const to = Number(pick.value);
      next[order.indexOf(group)] = order[to];
      next[to] = group;
      mortalDraft[kind + 'Priority'] = next;
      mortalDraft.freebies = keptMeritsFlaws();
      renderMortalStep();
    };
    head.append(element('h3', group), pick);
    card.append(head, mortalBudgetLine(mortalSpent(mortalDraft[kind], groups[group], base), budget));
    for (const name of groups[group]) {
      const floor = base(name);
      card.append(mortalDotRow(name, mortalDraft[kind][name] ?? floor, floor, max(name), value => mortalSet(kind, name, value, base, groups[group], budget),
        name === 'Appearance' && ugly() ? 'Nosferatu: always 0' : ''));
    }
    columns.append(card);
  }
  page.append(columns);
  return page;
}
function mortalInput(label, key, { required = false, max = 100, placeholder = '', list = null } = {}) {
  const field = element('label', '', 'mortal-field');
  const input = document.createElement('input');
  Object.assign(input, { value: mortalDraft[key], maxLength: max, required, placeholder });
  if (list) input.setAttribute('list', list);
  input.oninput = () => { mortalDraft[key] = input.value; $('mortal-feedback').textContent = ''; };
  input.dataset.key = key;
  field.append(element('span', label + (required ? '' : ' (optional)')), input);
  return field;
}
// The Willpower rule of a Nature Archetype from the book, or a note for an Archetype of the player's own.
function archetypeRule(name) {
  if (!String(name ?? '').trim()) return 'Nature and Demeanor are Archetypes (V20 p. 87). Pick one from the list or write your own.';
  const known = ChronicleSheets.archetype(name);
  return known ? 'Regain Willpower as ' + known.name + ': ' + known.regain : 'Your own Archetype: agree with the Storyteller when it restores Willpower.';
}
function datalist(listId, values) {
  const list = document.createElement('datalist');
  list.id = listId;
  for (const value of values) { const item = document.createElement('option'); item.value = value; list.append(item); }
  return list;
}
// Switching between vampire and mortal, or to another clan, starts the dots that depend on it over.
function setCreationKind(kind) {
  if (mortalDraft.kind === kind) return;
  Object.assign(mortalDraft, { kind, attributes: {}, abilities: {}, disciplines: {}, backgrounds: {}, freebies: {} });
  mortalReached = 0;
  renderMortalStep();
}
function renderMortalWho() {
  const page = element('div');
  const kinds = element('div', '', 'mortal-kinds');
  kinds.setAttribute('role', 'group');
  kinds.setAttribute('aria-label', 'What kind of character');
  for (const [kind, title, text] of [['vampire', 'Vampire', 'One of the Kindred: a clan, Disciplines and the Beast inside. Starts as a fledgling neonate.'],
    ['mortal', 'Mortal human', 'An ordinary person who stumbles into the World of Darkness. No powers, only nerve and friends.']]) {
    const card = playerButton('', () => setCreationKind(kind), 'mortal-kind' + (mortalDraft.kind === kind ? ' selected' : ''));
    card.setAttribute('aria-pressed', String(mortalDraft.kind === kind));
    card.append(element('strong', title), element('span', text));
    kinds.append(card);
  }
  const fields = element('div', '', 'mortal-fields');
  fields.append(mortalInput('Name', 'name', { required: true, max: 48 }), mortalInput('Pronouns', 'pronouns', { max: 48, list: 'mortal-pronoun-options' }),
    mortalInput('Concept', 'concept', { placeholder: 'e.g. night nurse, cab driver, student' }),
    mortalInput('Nature', 'nature', { placeholder: 'Who they are inside', list: 'archetype-options' }),
    mortalInput('Demeanor', 'demeanor', { placeholder: 'How they come across', list: 'archetype-options' }));
  // Nature is the one with a rule: acting on it lets the character regain Willpower.
  const natureRule = element('p', '', 'hint archetype-rule');
  natureRule.setAttribute('aria-live', 'polite');
  const showRule = () => { natureRule.textContent = archetypeRule(mortalDraft.nature); };
  const natureInput = fields.querySelector?.('input[data-key="nature"]');
  if (natureInput) natureInput.addEventListener('input', showRule);
  showRule();
  page.append(kinds, datalist('mortal-pronoun-options', ['she/her', 'he/him', 'they/them', 'she/they', 'he/they', 'any pronouns']),
    datalist('archetype-options', ChronicleSheets.archetypes.map(item => item.name)), fields, natureRule);
  if (mortalDraft.kind === 'vampire') page.append(renderClanPicker());
  return page;
}
function renderClanPicker() {
  const box = element('section', '', 'mortal-clan');
  box.append(element('h3', 'Clan'));
  const clans = element('div', '', 'mortal-clans');
  clans.setAttribute('role', 'radiogroup');
  clans.setAttribute('aria-label', 'Clan');
  for (const clan of ChronicleSheets.clans) {
    const chip = playerButton(clan.name, () => {
      if (mortalDraft.clan === clan.name) return;
      Object.assign(mortalDraft, { clan: clan.name, disciplines: {}, freebies: keptMeritsFlaws() });
      delete mortalDraft.attributes.Appearance;
      renderMortalStep(true);
    }, 'phone-chip mortal-clan-chip');
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(mortalDraft.clan === clan.name));
    clans.append(chip);
  }
  box.append(clans);
  const chosen = ChronicleSheets.clans.find(clan => clan.name === mortalDraft.clan);
  if (chosen) {
    const about = element('dl', '', 'mortal-clan-about');
    const line = (label, text) => { const item = element('div'); item.append(element('dt', label), element('dd', text)); about.append(item); };
    line('Disciplines', chosen.anyDiscipline ? 'Any three of ' + ChronicleSheets.clanDisciplines(chosen.name).join(', ') : chosen.disciplines.join(', '));
    line('Weakness', chosen.weakness);
    box.append(about);
  } else box.append(element('p', 'Pick a clan. It decides your Disciplines and your curse.', 'hint'));
  const fields = element('div', '', 'mortal-fields mortal-fields-even');
  fields.append(mortalInput('Sect', 'sect', { max: 100, list: 'mortal-sect-options', placeholder: 'e.g. Camarilla' }), mortalInput('Sire', 'sire', { placeholder: 'Who Embraced you' }));
  box.append(datalist('mortal-sect-options', sectChoices), fields);
  return box;
}
function poolCard(title, key, list, base, max, budget, hints = {}) {
  const card = element('section', '', 'mortal-card');
  card.append(element('h3', title), mortalBudgetLine(mortalSpent(mortalDraft[key], list, base), budget));
  for (const name of list) card.append(mortalDotRow(name, mortalDraft[key][name] ?? base, base, max, value => mortalSet(key, name, value, base, list, budget), hints[name]));
  return card;
}
function renderMortalVirtues() {
  const rules = creationRules();
  const vampire = mortalDraft.kind === 'vampire';
  const page = element('div');
  page.append(element('p', (vampire ? 'Disciplines start at 0; spend ' + rules.disciplineDots + ' among your clan\'s. ' : '') +
    'Virtues start at 1; spend ' + rules.virtueDots + ' more. Backgrounds start at 0; spend ' + rules.backgroundDots + '.', 'hint'));
  const columns = element('div', '', 'mortal-columns' + (vampire ? '' : ' mortal-columns-two'));
  if (vampire) columns.append(poolCard('Disciplines', 'disciplines', ChronicleSheets.clanDisciplines(mortalDraft.clan), 0, rules.disciplineMax, rules.disciplineDots));
  const virtues = poolCard('Virtues', 'virtues', rules.virtues, 1, rules.virtueMax, rules.virtueDots, virtueHints);
  const virtue = name => mortalDraft.virtues[name] ?? 1;
  const generation = 13 - (mortalDraft.backgrounds.Generation ?? 0);
  virtues.append(element('p', 'Humanity ' + (virtue('Conscience') + virtue('Self-Control')) + ' (Conscience + Self-Control) · Willpower ' + virtue('Courage') + ' (Courage)' +
    (vampire ? ' · ' + generation + 'th generation, blood pool ' + ChronicleSheets.bloodPool(generation) : ''), 'mortal-derived'));
  columns.append(virtues, poolCard('Backgrounds', 'backgrounds', rules.backgrounds, 0, rules.backgroundMax, rules.backgroundDots, backgroundHints));
  page.append(columns);
  return page;
}
// The freebie page: every trait the points can raise, with the dots already owned locked in.
// change(buys) gets the new purchases; it is only called when they are affordable.
function freebieEditor(sheet, buys, available, change) {
  const page = element('div');
  const sheets = ChronicleSheets.freebies;
  const traits = sheets.traits(sheet);
  const left = available - sheets.cost(buys, sheet);
  page.append(element('p', 'Freebie points raise any trait. Per dot: Attribute 5, Ability 2' + (traits.disciplines ? ', Discipline 7' : '') +
    ', Background 1, Virtue 2, Humanity 2, Willpower 1. A Virtue bought here does not raise Humanity or Willpower.', 'hint'));
  // Flaws add to the pool: "16 of 18 freebie points left (3 from flaws)".
  const pool = available + sheets.flawBonus(buys, sheet);
  const fromFlaws = pool > available ? ' (' + (pool - available) + ' from flaws)' : '';
  page.append(element('p', (left === 0 ? 'All ' + pool + ' freebie points spent' : left + ' of ' + pool + ' freebie points left') + fromFlaws, 'mortal-budget freebie-left' + (left === 0 ? ' done' : '')));
  const set = (kind, name, base, value) => {
    const next = { ...buys, [kind]: name ? { ...buys[kind], [name]: Math.max(0, value - base) } : Math.max(0, value - base) };
    if (sheets.cost(next, sheet) > available) { $('mortal-feedback').textContent = 'Not enough freebie points left. Take a dot away first.'; return; }
    try { sheets.spend(sheet, next, available); } catch (error) { $('mortal-feedback').textContent = error.message; return; }
    change(next);
  };
  const columns = element('div', '', 'mortal-columns freebie-columns');
  const card = (title, kind, list) => {
    const box = element('section', '', 'mortal-card');
    const head = element('div', '', 'mortal-card-head');
    head.append(element('h3', title), element('small', sheets.costs[kind] + ' per dot', 'freebie-cost'));
    box.append(head);
    const group = traits[kind];
    if (!group.values) { box.append(element('p', 'Written as free text on this sheet. Edit the sheet to change these.', 'hint')); return box; }
    for (const name of list ?? Object.keys(group.values)) {
      const base = group.values[name];
      box.append(mortalDotRow(name, base + (buys[kind]?.[name] ?? 0), base, group.max(name), value => set(kind, name, base, value)));
    }
    return box;
  };
  columns.append(card('Attributes', 'attributes'));
  for (const [group, list] of Object.entries(abilities)) columns.append(card(group, 'abilities', list));
  if (traits.disciplines) columns.append(card('Disciplines', 'disciplines'));
  columns.append(card('Backgrounds', 'backgrounds'), card('Virtues', 'virtues'));
  const state = element('section', '', 'mortal-card');
  state.append(element('h3', 'Humanity & Willpower'));
  for (const [kind, label] of [['humanity', 'Humanity'], ['willpower', 'Willpower']]) {
    const trait = traits[kind];
    if (!trait) { state.append(element('p', label + ' is not set on this sheet yet.', 'hint')); continue; }
    state.append(mortalDotRow(label, trait.value + (buys[kind] ?? 0), trait.value, trait.max, value => set(kind, '', trait.value, value), sheets.costs[kind] + ' per dot'));
  }
  columns.append(state);
  page.append(columns, meritFlawCard(sheet, buys, available, change));
  return page;
}
const keptMeritsFlaws = () => {
  const { merits, flaws } = mortalDraft?.freebies ?? {};
  return { ...(merits ? { merits } : {}), ...(flaws ? { flaws } : {}) };
};
// Merits cost freebie points; flaws give some back, at most 7 in all. Catalog chips plus any merit or flaw by name.
function meritFlawCard(sheet, buys, available, change) {
  const sheets = ChronicleSheets.freebies;
  const box = element('section', '', 'mortal-card merit-flaw');
  const head = element('div', '', 'mortal-card-head');
  const room = Math.max(0, sheets.flawCap - sheets.takenFlawPoints(sheet));
  head.append(element('h3', 'Merits & Flaws'), element('small', 'Flaws give back ' + sheets.flawBonus(buys, sheet) + ' of at most ' + room + (room === 1 ? ' point' : ' points'), 'freebie-cost'));
  box.append(head, element('p', 'Merits cost freebie points. Flaws give points back, at most ' + sheets.flawCap + ' in all. Hover a name to see what it means.', 'hint'));
  const apply = (kind, name, points) => {
    const map = { ...buys[kind] };
    if (points == null) delete map[name]; else map[name] = points;
    const next = { ...buys, [kind]: map };
    if (!Object.keys(map).length) delete next[kind];
    try { sheets.spend(sheet, next, available); } catch (error) { $('mortal-feedback').textContent = error.message; return; }
    change(next);
  };
  const catalogs = { merits: sheets.merits, flaws: sheets.flaws };
  const chosen = element('div', '', 'merit-chosen');
  for (const kind of ['merits', 'flaws']) for (const [name, points] of Object.entries(buys[kind] ?? {})) {
    const item = element('span', '', 'merit-pick ' + kind);
    item.append(element('span', (kind === 'merits' ? 'Merit · ' : 'Flaw · ') + name));
    const known = catalogs[kind].find(entry => entry.name === name);
    const values = known ? sheets.pointOptions(known) : [1, 2, 3, 4, 5, 6, 7];
    if (values.length > 1) {
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', name + ' points');
      for (const n of values) option(pick, String(n), String(n));
      pick.value = String(points);
      pick.onchange = () => apply(kind, name, Number(pick.value));
      item.append(pick);
    } else item.append(element('span', (kind === 'merits' ? '−' : '+') + points, 'merit-points'));
    const remove = playerButton('×', () => apply(kind, name, null), 'merit-remove');
    remove.setAttribute('aria-label', 'Remove ' + name);
    item.append(remove);
    chosen.append(item);
  }
  if (!chosen.children?.length && !chosen.childNodes?.length) chosen.append(element('p', 'None chosen yet.', 'hint'));
  box.append(chosen);
  const sheetHas = kind => String(sheet[kind] ?? '').toLowerCase();
  for (const kind of ['merits', 'flaws']) {
    const more = document.createElement('details');
    more.className = 'merit-catalog';
    const summary = document.createElement('summary');
    summary.textContent = kind === 'merits' ? 'Add a merit' : 'Add a flaw';
    more.append(summary);
    let group = '';
    let row = null;
    for (const entry of catalogs[kind]) {
      if (entry.vampire && isMortal(sheet)) continue;
      if (Object.hasOwn(buys[kind] ?? {}, entry.name) || sheetHas(kind).includes(entry.name.toLowerCase())) continue;
      if (entry.group !== group) {
        group = entry.group;
        more.append(element('h4', group));
        row = element('div', '', 'merit-chips');
        more.append(row);
      }
      const values = sheets.pointOptions(entry);
      const [min, max] = sheets.pointRange(entry);
      const worth = values.length === 1 ? String(min) : values.length === max - min + 1 ? min + '–' + max : values.join(' or ');
      const chip = playerButton(entry.name + ' · ' + worth, () => apply(kind, entry.name, min), 'phone-chip merit-chip');
      chip.title = entry.hint;
      row.append(chip);
    }
    // Anything else the Storyteller allows, by name.
    const own = element('div', '', 'merit-own');
    const name = document.createElement('input');
    Object.assign(name, { maxLength: 40, placeholder: kind === 'merits' ? 'Another merit' : 'Another flaw' });
    name.setAttribute('aria-label', kind === 'merits' ? 'Other merit name' : 'Other flaw name');
    const points = document.createElement('select');
    points.setAttribute('aria-label', kind === 'merits' ? 'Other merit points' : 'Other flaw points');
    for (let n = 1; n <= 7; n++) option(points, String(n), String(n));
    own.append(name, points, playerButton('Add', () => { if (name.value.trim()) apply(kind, name.value.trim(), Number(points.value)); }, 'ghost small'));
    more.append(own);
    box.append(more);
  }
  return box;
}
function renderMortalFreebies() {
  let base;
  try { base = creationKind().base(mortalDraft); } catch (error) { return element('p', error.message, 'hint'); }
  return freebieEditor(base, mortalDraft.freebies, creationRules().freebies, buys => { mortalDraft.freebies = buys; renderMortalStep(true); });
}
function renderMortalReview() {
  const page = element('div');
  let sheet;
  try { sheet = creationKind().build(mortalDraft); } catch (error) { page.append(element('p', error.message, 'hint')); return page; }
  const summary = element('dl', '', 'mortal-review');
  const row = (label, value) => { if (!value) return; const item = element('div'); item.append(element('dt', label), element('dd', value)); summary.append(item); };
  const rated = (groups, ratings, min) => Object.entries(groups).map(([group, names]) => {
    const list = names.filter(name => ratings[name] >= min).map(name => name + ' ' + ratings[name]);
    return list.length ? group + ': ' + list.join(', ') : '';
  }).filter(Boolean).join('\n');
  const vampire = !isMortal(sheet);
  row('Who', [sheet.name, sheet.pronouns, vampire ? sheet.clan : 'Mortal', sheet.concept].filter(Boolean).join(' · '));
  if (vampire) row('Generation', sheet.generation + 'th' + [sheet.sect, sheet.sire && 'sire ' + sheet.sire].filter(Boolean).map(part => ' · ' + part).join(''));
  row('Nature / Demeanor', [sheet.nature, sheet.demeanor].filter(Boolean).join(' / '));
  row('Attributes', rated(attributes, sheet.attributes, 1));
  row('Abilities', rated(abilities, sheet.abilities, 1));
  if (vampire) row('Disciplines', sheet.disciplines);
  row('Virtues', sheet.virtues);
  row('Backgrounds', sheet.backgrounds);
  row('Merits', sheet.merits);
  row('Flaws', sheet.flaws);
  row('Humanity', String(sheet.humanity));
  row('Willpower', sheet.resources.willpower + ' / ' + sheet.resources.willpowerMax);
  if (vampire) row('Blood pool', sheet.resources.blood + ' / ' + sheet.resources.bloodMax + ' (rolled ' + mortalDraft.bloodRoll + ' on a d10)');
  if (vampire) row('Weakness', sheet.weakness);
  row('Health', sheet.health);
  page.append(summary);
  if (sheet.freebies) page.append(element('p', sheet.freebies + ' freebie ' + (sheet.freebies === 1 ? 'point stays' : 'points stay') + ' on the sheet. You can spend them later from the character sheet.', 'hint'));
  return page;
}
function renderMortalStep(keepFocus = false) {
  if (freebieSpend) return renderFreebieSpend(keepFocus);
  const focused = keepFocus ? document.activeElement?.getAttribute?.('aria-label') : null;
  const rules = creationRules();
  $('mortal-kicker').textContent = 'New character · Step ' + (mortalStep + 1) + ' of ' + creationSteps.length;
  $('mortal-title').textContent = ['Who are you?', 'Attributes', 'Abilities', mortalDraft.kind === 'vampire' ? 'Disciplines, virtues & backgrounds' : 'Virtues & backgrounds', 'Freebie points', 'Ready to play'][mortalStep];
  const steps = $('mortal-steps');
  steps.hidden = false;
  steps.replaceChildren();
  creationSteps.forEach((label, index) => {
    const item = element('li', '', index < mortalStep ? 'done' : '');
    const go = playerButton((index + 1) + ' ' + label, () => { mortalStep = index; renderMortalStep(); }, 'ghost small');
    go.disabled = index > mortalReached;
    if (index === mortalStep) item.setAttribute('aria-current', 'step');
    item.append(go);
    steps.append(item);
  });
  const pages = [renderMortalWho,
    () => renderRankedStep('attributes', attributes, rules.attributePriorities, attributeBase, name => name === 'Appearance' && ugly() ? 0 : rules.attributeMax,
      'Rank the three groups, then fill the dots. Every attribute starts at 1; the most is 5.'),
    () => renderRankedStep('abilities', abilities, rules.abilityPriorities, () => 0, () => rules.abilityMax,
      'Rank the three groups, then fill the dots. Abilities start at 0; at most 3 dots in one ability before freebie points.'),
    renderMortalVirtues, renderMortalFreebies, renderMortalReview];
  $('mortal-body').replaceChildren(pages[mortalStep]());
  $('mortal-feedback').textContent = '';
  $('mortal-back').hidden = mortalStep === 0;
  $('mortal-next').textContent = mortalStep === creationSteps.length - 1 ? 'Create character' : 'Next';
  if (focused) $('mortal-body').querySelector?.('[aria-label="' + focused.replace(/["\\]/gu, '') + '"]')?.focus();
  else if (!keepFocus) $('mortal-body').scrollTop = 0;
}
// Existing characters: spend the freebie points the sheet still has (or the starting amount when it never recorded any).
function openFreebieSpend(sheet) {
  if (!host || host.rules !== 'v20@1' || !sheet) return;
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  mortalDraft = null;
  freebieSpend = { sheetId: sheet.id, buys: {}, available: ChronicleSheets.freebies.left(sheet) };
  renderMortalStep();
  $('mortal-dialog').showModal();
}
function renderFreebieSpend(keepFocus = false) {
  const focused = keepFocus ? document.activeElement?.getAttribute?.('aria-label') : null;
  const sheet = tableSheets().find(item => item.id === freebieSpend.sheetId);
  $('mortal-kicker').textContent = 'Freebie points · ' + (sheet?.name ?? '');
  $('mortal-title').textContent = 'Spend freebie points';
  $('mortal-steps').hidden = true;
  const page = element('div');
  if (sheet) {
    const field = element('label', '', 'mortal-field freebie-available');
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: 0, max: 100, step: 1, value: String(freebieSpend.available) });
    input.setAttribute('aria-label', 'Freebie points to spend');
    input.onchange = () => {
      const value = input.valueAsNumber;
      if (!Number.isInteger(value) || value < 0 || value > 100) { $('mortal-feedback').textContent = 'Enter 0 to 100 points.'; return; }
      freebieSpend.available = value;
      if (ChronicleSheets.freebies.cost(freebieSpend.buys, sheet) > value) freebieSpend.buys = {};
      renderMortalStep(true);
    };
    field.append(element('span', 'Points to spend'), input,
      element('small', Number.isInteger(sheet.freebies) ? 'Left over from creation.' : 'This sheet has no freebie record yet: V20 starts ' + (isMortal(sheet) ? 'mortals with 21.' : 'vampires with 15.') + ' Lower it if some were already spent.'));
    page.append(field, freebieEditor(sheet, freebieSpend.buys, freebieSpend.available, buys => { freebieSpend.buys = buys; renderMortalStep(true); }));
  } else page.append(element('p', 'That character sheet no longer exists.', 'hint'));
  $('mortal-body').replaceChildren(page);
  $('mortal-feedback').textContent = '';
  $('mortal-back').hidden = true;
  $('mortal-next').textContent = 'Save';
  if (focused) $('mortal-body').querySelector?.('[aria-label="' + focused.replace(/["\\]/gu, '') + '"]')?.focus();
}
function saveFreebieSpend() {
  const sheet = tableSheets().find(item => item.id === freebieSpend.sheetId);
  if (!sheet) throw Error('That character sheet no longer exists.');
  const spent = ChronicleSheets.freebies.spend(sheet, freebieSpend.buys, freebieSpend.available);
  const saved = saveHostSheet(sheet.id, { ...spent, joinable: sheet.joinable });
  freebieSpend = null;
  $('mortal-dialog').close();
  refreshRollSheets(saved.id);
  renderCharacterRoster();
  updateRoll();
  openSheetEditor(saved, true);
}
$('mortal-dialog').onclose = () => { freebieSpend = null; };
$('mortal-back').onclick = () => { if (mortalDraft && mortalStep > 0) { mortalStep--; renderMortalStep(); } };
$('mortal-next').onclick = () => {
  if (freebieSpend) {
    try { saveFreebieSpend(); } catch (error) { $('mortal-feedback').textContent = error.message; }
    return;
  }
  if (!mortalDraft) return;
  const problem = mortalStepProblem(mortalStep);
  if (problem) {
    $('mortal-feedback').textContent = problem;
    if (mortalStep === 0) $('mortal-body').querySelector?.('[data-key="name"]')?.focus();
    return;
  }
  if (mortalStep < creationSteps.length - 1) {
    mortalStep++;
    mortalReached = Math.max(mortalReached, mortalStep);
    renderMortalStep();
    return;
  }
  try {
    const sheet = saveHostSheet(null, creationKind().build(mortalDraft));
    mortalDraft = null;
    $('mortal-dialog').close();
    actorChoices.set(host.id, sheet.id);
    try { write(actorKey(), sheet.id); } catch { /* The in-memory choice is enough. */ }
    refreshActiveCharacter();
    refreshRollSheets(sheet.id);
    renderCharacterRoster();
    updateRoll();
    openSheetEditor(sheet, true);
  } catch (error) { $('mortal-feedback').textContent = error.message; }
};
$('edit-sheet').onclick = () => { const sheet = selectedSheet(); if (sheet) openSheetEditor(sheet); };
$('sheet-close-top').onclick = $('cancel-sheet').onclick = () => $('sheet-dialog').close();
$('roll-sheet').onchange = () => { if (selectedSheet()) $('roll').elements.namedItem('specialty').checked = false; updateRoll(); };
$('sheet-form').addEventListener('invalid', event => {
  const section = event.target.closest('details');
  if (section) section.open = true;
}, true);
$('sheet-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (!host || $('sheet-save').hidden) return;
    const draft = { name: $('sheet-name').value, kind: $('sheet-kind')?.value === 'mortal' ? 'mortal' : undefined, joinable: $('sheet-joinable').checked, attributes: {}, abilities: {} };
    for (const {kind,name,input} of sheetInputs) if (input.value !== '') draft[kind][name] = input.valueAsNumber;
    for (const {field,input} of sheetDetails) {
      if (input.value === '' || (draft.kind === 'mortal' && vampireOnly.includes(field.key))) continue;
      const [section,key] = field.key.split('.');
      const value = field.type === 'integer' ? input.valueAsNumber : input.value;
      if (key) (draft[section] ??= {})[key] = value;
      else draft[section] = value;
    }
    const sheet = saveHostSheet(editingSheet, draft);
    $('sheet-dialog').close();
    refreshRollSheets(sheet.id);
    renderCharacterRoster();
    updateRoll();
  } catch (error) { $('sheet-feedback').textContent = error.message; }
});

function rollValues() {
  return Object.fromEntries(rulesets[host.rules].fields.map(({ name, groups, min }) => {
    const input = $('roll').elements.namedItem(name);
    return [name, groups ? input.value : min === undefined ? input.checked : input.valueAsNumber];
  }));
}

function renderRollSummary(context, traits, pool, difficulty) {
  const setText = (key, value) => { if ($(key).textContent !== value) $(key).textContent = value; };
  setText('roll-context', context);
  setText('roll-summary', [traits, pool, difficulty == null ? '' : 'Difficulty ' + difficulty].filter(Boolean).join(' \u00b7 '));
}

function updateRoll() {
  if (!host) return;
  const rules = rulesets[host.rules];
  const values = rollValues();
  const v20 = host.rules === 'v20@1';
  const traits = v20 ? checkLabel(values) : '';
  $('roll-group').hidden = true;
  $('roll-check-row').hidden = !v20;
  if (v20 && !checkPickerFilled) { fillCheckPicker(); checkPickerFilled = true; }
  const target = host.seats.find(item => item.id === $('roll-target').value);
  // Frenzy and Rötschreck are vampire rules: a mortal never gets them offered, and a leftover one is dropped.
  const mortalRoll = v20 && isMortal(target ? seatSheet(target) : selectedSheet());
  for (const group of $('roll-check').querySelectorAll?.('optgroup') ?? []) group.hidden = group.disabled = mortalRoll && Boolean(v20Checks.find(check => check.id === group.dataset.check)?.vampire);
  if (lastCheck && (!lastCheck.virtues.includes(values.attribute) || (mortalRoll && lastCheck.vampire))) clearCheck();
  if ($('roll-target').value === 'group') return updateGroupRoll(values, traits);
  $('roll-sheet-row').hidden = host.rules !== 'v20@1' || Boolean(target);
  $('request-roll').hidden = !target;
  $('roll-button').hidden = Boolean(target);
  $('request-roll').disabled = false;
  $('roll-willpower-row').hidden = true;
  renderOdds(null);
  if (v20) $('difficulty-word').textContent = difficultyWords[values.difficulty] ?? '';
  if (v20 && target) annotateTraitChips(seatSheet(target));
  if (target) {
    const request = rollRequests.get(target.id);
    $('use-manual-pool').hidden = true;
    for (const field of ['attributeDots','abilityDots','specialty']) $('roll').elements.namedItem(field).disabled = true;
    $('request-roll').textContent = request ? 'Cancel request' : 'Request roll';
    const privateSeat = request ? request.audience : $('audience').value;
    const context = (request ? 'Waiting for ' : 'Request from ') + target.character;
    $('roll-audience').textContent = 'Only ' + target.character + ' gets the request. ' + (privateSeat === target.id ? 'The result stays private.' : 'The result goes in the table journal.');
    if (request) {
      $('roll-hint').textContent = checkLabel(request) + ' is waiting for the player.';
      renderRollSummary(context, checkLabel(request), request.pool + 'd10', request.effectiveDifficulty);
    } else try {
      if (privateSeat && privateSeat !== target.id) throw Error('Clear the private audience or select the same player.');
      const pool = derivePool(seatSheet(target), values.attribute, values.ability, values.difficulty);
      $('roll-hint').textContent = rules.pool(pool) + 'd10 / Difficulty ' + pool.difficulty;
      renderRollSummary(context, traits, rules.pool(pool) + 'd10', pool.difficulty);
    } catch (error) {
      $('roll-hint').textContent = error.message;
      $('request-roll').disabled = true;
      renderRollSummary(context, traits, 'No valid pool', null);
    }
    return;
  }
  updateRollAudience();
  const active = sessionMode === 'local' ? ChronicleTurns.active(host) : null;
  if (active?.actorId) $('roll-sheet').value = active.actorId;
  const sheet = host.rules === 'v20@1' ? selectedSheet() : null;
  if (v20) annotateTraitChips(sheet);
  if (host.rules === 'v20@1') {
    $('roll-sheet').disabled = Boolean(active);
    $('edit-sheet').disabled = !sheet;
    for (const field of ['attributeDots','abilityDots','specialty']) $('roll').elements.namedItem(field).disabled = Boolean(sheet);
  }
  $('roll-button').disabled = false;
  $('use-manual-pool').hidden = true;
  if (sheet) {
    try {
      const pool = derivePool(sheet, values.attribute, values.ability, values.difficulty);
      $('roll-button').textContent = 'Roll ' + rules.pool(pool) + 'd10';
      renderRollSummary('Roll from ' + sheet.name, traits, rules.pool(pool) + 'd10', pool.difficulty);
      $('roll-hint').textContent = rules.title(pool) + (pool.adjustment ? ' / Untrained Skill: difficulty ' + pool.difficulty : '');
      if (active) {
        const specialty = $('roll').elements.namedItem('specialty');
        specialty.disabled = Math.max(pool.attributeDots, pool.abilityDots) < 4;
        if (specialty.disabled) specialty.checked = false;
        if (!specialty.disabled) $('roll-hint').textContent += ' / Only select Specialty if it applies.';
      }
      $('roll-willpower-row').hidden = false;
      const current = ChronicleTurns.balance(host, sheet.id, 'willpower');
      $('roll-willpower').disabled = !(current > 0) || Boolean(active?.rollSpend) || lastCheck?.id === 'humanity';
      if ($('roll-willpower').disabled) $('roll-willpower').checked = false;
      $('roll-willpower-hint').textContent = current === null ? 'Set current Willpower on the sheet first.' : current === 0 ? 'No Willpower left.' : current + ' Willpower available. One spend per turn; it adds one success that a 1 cannot cancel.';
      const specialtyBox = $('roll').elements.namedItem('specialty');
      renderOdds(rules.pool(pool), pool.difficulty, !specialtyBox.disabled && specialtyBox.checked === true,
        !$('roll-willpower').disabled && $('roll-willpower').checked === true);
    } catch (error) {
      $('roll-button').textContent = 'Roll';
      $('roll-button').disabled = true;
      $('roll-hint').textContent = error.message;
      $('use-manual-pool').hidden = Boolean(active);
      renderRollSummary('Roll from ' + sheet.name, traits, 'No valid pool', null);
    }
    return;
  }
  const pool = rules.pool?.(values);
  $('roll-button').textContent = rules.pool ? (pool >= 1 ? `Roll ${pool}d10` : 'Roll') : `Roll d${values.sides || ''}`;
  $('roll-hint').textContent = rules.hint?.(values) ?? '';
  const manualDice = rules.pool ? (pool >= 1 ? pool + 'd10' : 'No valid pool') : (values.sides ? 'd' + values.sides : '');
  renderRollSummary(v20 ? 'Manual pool' : 'Manual roll', traits, manualDice, v20 ? (values.difficulty || '?') : null);
  if (v20 && pool >= 1) renderOdds(pool, values.difficulty, values.specialty === true);
}

const modes = {
  action: ['Player action', 'What does your character do?'],
  narration: ['Storyteller scene', 'Describe the scene and write dialogue in the same post.', 'Your action', 'What do you do?'],
  speech: ['Spoken line', 'What is said…', 'Spoken line', 'What do you say?']
};

function setMode(next) {
  mode = next;
  const asHost = Boolean(host);
  const isStoryteller = asHost && mode === 'narration';
  document.body.dataset.writingRole = isStoryteller ? 'storyteller' : 'player';
  if ($('pool-hints')) renderPoolHints();
  renderMoodChips();
  $('writing-role').textContent = isStoryteller ? 'Writing as Storyteller' : 'Writing as Player';
  const [hostLabel, hostText, guestLabel, guestText] = modes[mode];
  $('entry').placeholder = asHost ? hostText : guestText;
  $('entry').setAttribute('aria-label', asHost ? hostLabel : guestLabel);
  for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  const first = document.querySelector('[data-mode="narration"]');
  first.title = asHost ? 'Storyteller' : 'Action';
  first.setAttribute('aria-label', first.title);
  first.hidden = asHost && sessionMode !== 'local';
  const composeScene = isStoryteller;
  $('storyteller-composer-help').hidden = !composeScene;
  $('scene-npcs-tool').hidden = !asHost || (sessionMode === 'local' && !composeScene);
  updateNpcTool();
  hideNpcSuggestions($('entry'));
  if (composeScene) $('entry').setAttribute('aria-describedby', 'storyteller-composer-help');
  else $('entry').removeAttribute('aria-describedby');
  if (sessionMode === 'local' && host?.rules === 'v20@1') refreshTurnUI();
}

function setTableSidebar(open) {
  const sidebar = $('table-sidebar');
  if (!open && sidebar.contains?.(document.activeElement)) $('sidebar-toggle').focus();
  sidebar.hidden = !open;
  $('sidebar-toggle').setAttribute('aria-expanded', String(open));
  $('table').toggleAttribute('data-sidebar-open', open);
  refreshMobileTabs();
}
// Phones get a bottom tab bar: Journal, Scene (the sidebar as a sheet over the journal), Sheet and Dice.
function refreshMobileTabs() {
  const scene = !$('table-sidebar').hidden;
  $('tab-journal').toggleAttribute('aria-current', !scene);
  if (!scene) $('tab-journal').setAttribute('aria-current', 'page');
  $('tab-scene').toggleAttribute('aria-current', scene);
  if (scene) $('tab-scene').setAttribute('aria-current', 'page');
  $('tab-scene').setAttribute('aria-expanded', String(scene));
  $('tab-scene').querySelector('span').textContent = host && sessionMode !== 'local' ? 'Table' : 'Scene';
  $('tab-dice').hidden = $('tool-dice').hidden;
  $('tab-sheet').hidden = $('character-shortcut').hidden && !guest?.sheet;
}
$('tab-journal').onclick = () => {
  toggleTableSidebar(false);
  const journal = $('journal');
  journal.lastElementChild?.scrollIntoView?.({ block: 'end' });
};
$('tab-scene').onclick = () => toggleTableSidebar($('table-sidebar').hidden);
$('tab-sheet').onclick = () => {
  const actor = host && sessionMode === 'local' ? activeCharacter() : null;
  if (actor) openSheetEditor(actor, true);
  else $('character-shortcut').onclick();
};
$('tab-dice').onclick = () => $('tool-dice').onclick();
function toggleTableSidebar(open) {
  setTableSidebar(open);
  if (typeof guest?.pairingSidebar === 'boolean') guest.pairingSidebar = open;
  try { write('table-sidebar', open); } catch { /* This session still uses the selected layout. */ }
}
$('sidebar-toggle').onclick = () => {
  const open = $('table-sidebar').hidden;
  toggleTableSidebar(open);
  if (open && globalThis.matchMedia?.('(max-width: 760px)').matches) $('close-sidebar').focus();
};
$('close-sidebar').onclick = () => toggleTableSidebar(false);

function updateRollAudience() {
  const seat = host.seats.find(item => item.id === $('audience').value);
  $('roll-audience').textContent = sessionMode === 'local' ? 'Saved to your local journal.' :
    seat ? 'Visible only to the Storyteller and ' + seat.character + '.' : 'Visible to everyone at the table.';
}
function showDice(open, target = '', explicitSheet = '') {
  const dialog = $('mechanics');
  if (!open) {
    if (dialog.open) dialog.close();
    return;
  }
  if (!host || dialog.open) return;
  $('roll-error').textContent = '';
  refreshRollTargets(target);
  if (!target && host.rules === 'v20@1') {
    if (explicitSheet) refreshRollSheets(explicitSheet);
    else if (sessionMode === 'local') refreshRollSheets(ChronicleTurns.active(host)?.actorId ?? activeCharacter()?.id);
  }
  $('roll-willpower').checked = false;
  if (sessionMode === 'local' && ChronicleTurns.active(host)) $('roll').elements.namedItem('specialty').checked = false;
  updateRoll();
  dialog.showModal();
  $('roll-body').scrollTop = 0;
  const first = target ? $('roll-target') : $('roll-sheet-row').hidden || $('roll-sheet').disabled ?
    ($('roll').querySelector('.trait-picker-attribute input:checked') ?? $('roll').querySelector('.roll-modifiers input:not([type="checkbox"])')) : $('roll-sheet');
  first?.focus();
}
$('close-roll').onclick = $('cancel-roll').onclick = () => showDice(false);
$('use-manual-pool').onclick = () => {
  if ($('roll-sheet').disabled) return;
  $('roll-sheet').value = '';
  updateRoll();
  $('roll').elements.namedItem('attributeDots')?.focus?.();
};

const invitePanel = $("invite-popover");
function positionInvite() {
  if (!invitePanel.matches(":popover-open")) return;
  const anchor = $("invite-toggle").getBoundingClientRect();
  const viewport = document.documentElement;
  const top = Math.max(12, Math.min(anchor.bottom + 8, viewport.clientHeight - 160));
  invitePanel.style.setProperty("--invite-top", top + "px");
  const width = Math.max(0, Math.min(400, viewport.clientWidth - 24));
  invitePanel.style.setProperty("--invite-width", width + "px");
  const right = Math.min(viewport.clientWidth - width - 12, Math.max(12, viewport.clientWidth - anchor.right));
  invitePanel.style.setProperty("--invite-right", right + "px");
}
invitePanel.addEventListener("toggle", positionInvite);
window.addEventListener("resize", positionInvite);
window.addEventListener("scroll", positionInvite, { passive: true });
function inviteStatus(message) {
  $("invite-status").textContent = message;
  if (!invitePanel.matches?.(":popover-open")) status(message);
}
$("invite-settings").onclick = () => {
  invitePanel.hidePopover?.();
  $("nav-settings").onclick();
};

function updateInviteControls() {
  const relay = Boolean(relayHostKey || (networkSettings.meteredKey && canShareMeteredLink()));
  $('invite-toggle').hidden = !host || sessionMode !== 'coop';
  if ($('invite-toggle').hidden) invitePanel.hidePopover?.();
  $('invite').hidden = !relay && !pairingEnabled;
  $('invite').textContent = relay ? 'Create invite link' : 'Create pairing code';
  $('pair-invite').hidden = !relay || !pairingEnabled;
  $('invite-help').hidden = relay || pairingEnabled;
  $('invite-settings').hidden = relay || pairingEnabled;
  $('invite').disabled = !relay && Boolean(activeInvite);
  $('pair-invite').disabled = Boolean(activeInvite);
  $('nav-join').hidden = !pairingEnabled || Boolean(relayInvite || meteredInvite) || !$('table').hidden;
}

function pendingJoin(peer) {
  return Boolean(host && peer?.request && !peer.seat && !peer.closed && !peer.closing);
}

// Who is at the table, for players: each seated character, its player and whether they are connected.
// Only players whose app asked for it get this, so older guests are not sent a packet they do not know.
let lastPresence = '';
function presenceList() {
  return host.seats.filter(seat => !seat.banned && seat.sheetId).map(seat => {
    const connected = connectedSeat(seat.id);
    return { seat: seat.id, character: seat.character, name: seat.name,
      state: !connected ? 'away' : connected.pc?.connectionState === 'disconnected' ? 'reconnecting' : 'here' };
  });
}
function broadcastPresence(force = null) {
  if (!host || sessionMode !== 'coop') return;
  const players = presenceList();
  const text = JSON.stringify(players);
  if (text === lastPresence && !force) return;
  lastPresence = text;
  for (const peer of peers) {
    if ((force ? peer === force : true) && peer.presence && peer.seat && !peer.closed && !peer.closing) send(peer, { type: 'presence', players });
  }
}
function connectedSeat(seatId) {
  return [...peers].find(peer => peer.seat === seatId && !peer.closed && !peer.closing);
}

function playerButton(label, action, style = '') {
  const button = document.createElement('button');
  Object.assign(button, { type: 'button', textContent: label, onclick: action, className: style });
  return button;
}

function playerRow(name, detail, state) {
  const row = document.createElement('li');
  const summary = document.createElement('div');
  summary.className = 'player-row';
  const identity = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = name;
  const description = document.createElement('small');
  description.textContent = detail;
  description.hidden = !detail;
  identity.append(title, description);
  const badge = document.createElement('span');
  badge.className = 'player-state';
  badge.setAttribute('data-state', state.toLowerCase());
  badge.textContent = state;
  summary.append(identity, badge);
  row.append(summary);
  return row;
}

function renderSeats() {
  const audience = $('audience').value;
  const focused = document.activeElement?.dataset?.focusKey;
  $('audience').replaceChildren();
  option($('audience'), '', 'Everyone');
  $('seats').replaceChildren();
  $('players-empty').hidden = host.seats.length > 0;
  broadcastPresence();
  const waiting = sessionMode === 'coop' ? ChronicleTools.awaiting(ChronicleTurns.visible(host), host.seats) : [];
  const waitingFor = new Map(waiting.map(item => [item.seatId, item]));
  const since = at => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('waiting-summary').hidden = !waiting.length;
  $('waiting-summary').textContent = waiting.length ? 'Waiting for your answer: ' + waiting.map(item => item.character).join(', ') + '.' : '';
  if (sessionMode === 'coop') $('sidebar-label').textContent = waiting.length ? 'Players · ' + waiting.length + ' waiting' : 'Players';
  $('sidebar-toggle').toggleAttribute('data-alert', waiting.length > 0);
  for (const seat of host.seats) {
    if (!seat.banned || seat.id === audience) {
      option($('audience'), seat.id, `Private to ${seat.character} (${seat.banned ? 'seat banned' : seat.name})`);
    }
    const connected = connectedSeat(seat.id);
    let state = 'Disconnected';
    if (seat.banned) state = 'Banned';
    else if (connected) state = connected.pc?.connectionState === 'disconnected' ? 'Reconnecting' : 'Connected';
    const row = document.createElement('li');
    const line = element('div', '', 'seat');
    const dot = element('span', '', 'dot');
    dot.dataset.state = state.toLowerCase();
    dot.title = state;
    const identity = element('div', '');
    identity.append(element('strong', seat.character), element('small', `${seat.name}, ${state.toLowerCase()}`));
    const open = waitingFor.get(seat.id);
    if (open) {
      const mark = element('small', 'Waiting for you since ' + since(open.since), 'seat-waiting');
      mark.title = seat.character + ' acted and has had no answer from the Storyteller yet.';
      identity.append(mark);
    }
    const seatHealth = seatSheet(seat) && healthState(seatSheet(seat));
    if (seatHealth && Number.isInteger(seatHealth.level) && host.rules === 'v20@1') {
      const open = playerButton('', () => openHealth(seat.sheetId), 'ghost seat-health');
      open.setAttribute('aria-label', 'Health of ' + seat.character + ': ' + healthLabel(seatHealth) + '. Change health');
      open.append(healthTrack(seatHealth));
      identity.append(open);
    }
    if (connected && !seat.banned) {
      const nudgeButton = playerButton('Your turn', () => nudge(seat.id), 'ghost small seat-nudge');
      nudgeButton.setAttribute('aria-label', 'Tell ' + seat.character + ' it is their turn');
      nudgeButton.dataset.focusKey = seat.id + 'nudge';
      identity.append(nudgeButton);
    }
    const actions = element('div', '', 'seat-menu');
    actions.hidden = openSeat !== seat.id;
    const toggle = playerButton('Manage', () => {
      openSeat = openSeat === seat.id ? null : seat.id;
      renderSeats();
    }, 'ghost seat-toggle');
    toggle.setAttribute('aria-label', 'Manage ' + seat.character);
    toggle.setAttribute('aria-expanded', String(!actions.hidden));
    toggle.dataset.focusKey = seat.id + 'menu';
    if (seat.banned) {
      actions.append(playerButton('Lift ban', () => {
        try { moderateSeat(seat.id, 'unban'); }
        catch (error) { status(error.message); }
      }));
    } else {
      if (connected?.features && seatSheet(seat)) actions.append(playerButton('Request roll', () => showDice(true, seat.id)));
      if (connected) actions.append(playerButton('Kick', () => reviewModeration(seat, 'kick')));
      actions.append(playerButton('Ban', () => reviewModeration(seat, 'ban'), 'danger'));
    }
    if (seat.sheetId && (!connected || connected.characterReset)) {
      actions.append(playerButton('Release character', () => reviewModeration(seat, 'release-character'), 'ghost'));
    }
    actions.append(playerButton('Remove seat', () => reviewModeration(seat, 'remove'), 'ghost'));
    for (const button of actions.children) button.dataset.focusKey = seat.id + button.textContent;
    line.append(dot, identity, toggle, actions);
    row.append(line);
    $('seats').append(row);
  }
  if (audience && !host.seats.some(seat => seat.id === audience)) option($('audience'), audience, 'Removed seat: choose an audience');
  if (audience) $('audience').value = audience;
  markAudience();
  const requests = [...peers].filter(pendingJoin);
  $('join-requests').replaceChildren();
  $('join-requests-panel').hidden = requests.length === 0;
  for (const peer of requests) {
    const row = playerRow(peer.request.name, '', 'Awaiting approval');
    const actions = document.createElement('div');
    actions.className = 'button-row';
    actions.append(playerButton('Review request', () => reviewJoin(peer), 'primary'));
    row.append(actions);
    $('join-requests').append(row);
  }
  if (!pendingJoin(joinNoticePeer)) dismissJoinNotice();
  if (reviewPeer && !pendingJoin(reviewPeer)) closeJoinReview();
  updateInviteControls();
  if (focused) document.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`)?.focus();
}

function markAudience() {
  const value = $('audience').value;
  if (value) $('audience-field').hidden = false;
  $('composer-audience').textContent = audienceLabel(value);
  $('tool-private').setAttribute('aria-pressed', String(Boolean(value)));
  $('composer').toggleAttribute('data-private', Boolean(value));
}

function audienceLabel(value) {
  if (sessionMode === 'local') return 'Local journal';
  if (!value) return 'To: Everyone';
  if (!host) return 'To: Storyteller only';
  const seat = host.seats.find(item => item.id === value && !item.banned);
  return seat ? 'To: ' + seat.character + ' only' : 'Private recipient unavailable';
}
function composerDraftKey() {
  if (host) return 'draft:' + sessionMode + ':' + host.id;
  return guest?.table ? 'draft:guest:' + guest.table : '';
}
function saveComposerDraft(pendingId) {
  const scope = composerDraftKey();
  if (!scope) return;
  try {
    if (!$('entry').value) localStorage.removeItem(key + scope);
    else write(scope, { text: $('entry').value, mode, audience: $('audience').value, ...(pendingId ? { pendingId } : {}) });
  } catch { $('send-state').textContent = 'This browser could not save the draft. Keep this page open or copy the text.'; }
}
function restoreComposerDraft() {
  const scope = composerDraftKey();
  if (!scope) return;
  let draft;
  try { draft = read(scope); } catch { return; }
  if (!draft || typeof draft.text !== 'string' || draft.text.length > limits.entry) return;
  if (!host && guest.pending && (draft.pendingId === guest.pending.id ||
      (draft.text.trim() === guest.pending.text && Boolean(draft.audience) === guest.pending.private &&
      (draft.mode === 'speech' ? 'speech' : '') === guest.pending.style))) return;
  $('entry').value = draft.text;
  if (sessionMode === 'local') setMode(draft.mode === 'narration' ? 'narration' : 'action');
  else if (!host) setMode(draft.mode === 'speech' ? 'speech' : 'narration');
  if (typeof draft.audience === 'string' && draft.audience && sessionMode !== 'local') {
    const value = host ? draft.audience : 'private';
    if (host && ![...$('audience').options].some(item => item.value === value)) option($('audience'), value, 'Recipient unavailable');
    $('audience').value = value;
  }
  markAudience();
  $('send-state').textContent = 'Draft restored.';
}
$('entry').addEventListener('input', () => saveComposerDraft());

function dismissJoinNotice() {
  joinNoticePeer = null;
  $('join-notice').hidden = true;
  $('join-notice-text').textContent = '';
}

const canAssignCharacter = peer => host?.rules === "v20@1" && peer?.features === true;
const unclaimedSheets = () => tableSheets().filter(sheet => !host.seats.some(seat => seat.sheetId === sheet.id));
function refreshJoinChoice() {
  const assigning = $("approve-storyteller-choice").checked && !$("approve-storyteller-choice").disabled;
  $("approve-sheet-field").hidden = !assigning;
  $("approve-sheet").disabled = !assigning;
  $("approve-sheet").required = assigning;
  const free = unclaimedSheets();
  $("approve-choice-help").textContent = assigning ? "The player opens the assigned sheet after joining. Storyteller notes stay private." :
    free.some(sheet => sheet.joinable === true) ? "The player chooses from the unclaimed sheets you made available." :
    free.length ? "No sheets are offered to players yet. You can assign one here or make it available later." :
      "No sheets are available yet. The player can join the chat and choose a sheet when one is ready.";
}
$("approve-player-choice").onchange = $("approve-storyteller-choice").onchange = refreshJoinChoice;
function reviewJoin(peer) {
  if (!pendingJoin(peer) || $('join-dialog').open) return;
  reviewPeer = peer;
  $('join-dialog-name').textContent = `${peer.request.name} is asking to join the chronicle.`;
  const canAssign = canAssignCharacter(peer);
  $('approve-character').value = peer.request.name;
  $('approve-character').disabled = canAssign;
  $('approve-character-field').hidden = canAssign;
  $('approve-options').hidden = !canAssign;
  $('approve-player-choice').checked = true;
  $('approve-storyteller-choice').checked = false;
  $('approve-storyteller-choice').disabled = !canAssign || !unclaimedSheets().length;
  $('approve-sheet').replaceChildren();
  option($('approve-sheet'), '', 'Choose a character');
  if (canAssign) for (const sheet of unclaimedSheets()) option($('approve-sheet'), sheet.id, sheet.name);
  refreshJoinChoice();
  $('approve-error').hidden = true;
  $('join-dialog').showModal();
  $(canAssign ? 'approve-player-choice' : 'approve-character').focus();
  if (joinNoticePeer === peer) dismissJoinNotice();
}

function closeJoinReview() {
  reviewPeer = null;
  if ($('join-dialog').open) $('join-dialog').close();
}

function approveJoin(peer, character, sheetId = '') {
  if (!pendingJoin(peer)) throw Error('This player is no longer waiting for approval.');
  if (host.seats.length >= limits.seats) throw Error('All seven player seats are taken. Remove a seat to make room.');
  const capable = canAssignCharacter(peer);
  const sheet = capable && sheetId ? unclaimedSheets().find(item => item.id === sheetId) : null;
  if (sheetId && !sheet) throw Error('That character is no longer available. Choose another sheet or let the player choose.');
  const name = sheet?.name ?? clean(capable ? peer.request.name : character, 48);
  if (!name) throw Error('Enter a character name.');
  const seat = { id: id(), token: peer.request.token, name: peer.request.name, character: name, ...(sheet ? { sheetId: sheet.id } : {}) };
  setHost({ ...host, seats: [...host.seats, seat] });
  admit(peer, seat, Boolean(sheet));
}

function reviewModeration(seat, action) {
  const text = {
    'release-character': ['Release ' + seat.character + '?', 'The player keeps their seat and can choose another character. Old messages keep their original names. Any pending roll request is cancelled.', 'Release character'],
    kick: [`Kick ${seat.name}?`, 'End this connection. The player can rejoin their seat with a fresh invite.', 'Kick player'],
    ban: [`Ban ${seat.name}?`, 'Block this saved seat from rejoining the chronicle until you lift the ban.', 'Ban seat'],
    remove: [`Remove ${seat.character}'s seat?`, `This frees the seat and disconnects ${seat.name}. Journal entries stay.${seat.banned ? ' The ban is removed with it.' : ''}`, 'Remove seat']
  }[action];
  openConfirm({ seatId: seat.id, action }, ...text);
}

function moderateSeat(seatId, action) {
  const seat = host?.seats.find(item => item.id === seatId);
  if (!seat) throw Error('This player seat is no longer available.');
  if (action === 'release-character') {
    if (!seat.sheetId) return;
    const peer = connectedSeat(seatId);
    if (peer && !peer.characterReset) throw Error('Ask this player to update ChronicleDesk before changing their character.');
    const {sheetId, ...released} = seat;
    released.character = seat.name;
    setHost({ ...host, seats: host.seats.map(item => item === seat ? released : item) });
    rollRequests.delete(seat.id);
    if (peer) {
      send(peer, { type: 'character-reset', character: released.character });
      sendCheck(peer);
    }
    renderSeats();
    syncGuestCharacters();
    status(seat.character + ' is available again.');
    return;
  }
  if (action === 'kick') {
    const peer = connectedSeat(seatId);
    if (!peer) throw Error('This player is already disconnected.');
    for (const link of meteredHost?.links.values() ?? []) {
      if (link.seatToken === seat.token) revokeMeteredLink(link);
    }
    closePlayer(peer, 'kicked');
    notify(`${seat.name} was disconnected.`);
    return;
  }
  if (action === 'remove') {
    const peer = connectedSeat(seatId);
    setHost({ ...host, seats: host.seats.filter(item => item.id !== seatId) });
    for (const link of meteredHost?.links.values() ?? []) {
      if (link.seatToken === seat.token) revokeMeteredLink(link);
    }
    if (peer) closePlayer(peer);
    rollRequests.delete(seatId);
    syncGuestCharacters();
    renderSeats();
    status(`${seat.character}'s seat was removed.`);
    return;
  }
  const banned = action === 'ban';
  if (Boolean(seat.banned) === banned) return;
  setHost({ ...host, seats: host.seats.map(item => item.id === seatId ? { ...item, banned } : item) });
  if (banned) {
    for (const link of meteredHost?.links.values() ?? []) {
      if (link.seatToken === seat.token) revokeMeteredLink(link);
    }
  }
  const peer = banned && connectedSeat(seatId);
  if (peer) closePlayer(peer, 'banned');
  else renderSeats();
  status(banned ? `${seat.name}'s seat is banned.` : `${seat.name} can rejoin their seat.`);
}

const seatSheet = seat => tableSheets().find(sheet => sheet.id === seat?.sheetId);
function guestSheet(seat) {
  const sheet = seatSheet(seat);
  if (!sheet) return null;
  const { notes, player, joinable, ...publicSheet } = normalizeSheet(sheet);
  publicSheet.id = sheet.id;
  for (const key of ["blood", "willpower"]) {
    const value = ChronicleTurns.balance(host, sheet.id, key);
    if (value !== null) (publicSheet.resources ??= {})[key] = value;
  }
  // Bound the optional prose so this fits even through the manual pairing transport.
  if (JSON.stringify(publicSheet).length > limits.packet - 1000) {
    for (const field of sheetFields) if (field.type === "longtext" && publicSheet[field.key]) {
      publicSheet[field.key] = publicSheet[field.key].slice(0, 200);
    }
  }
  return publicSheet;
}
function syncGuestCharacters(selectFor = "") {
  if (host?.rules !== "v20@1") return;
  void Promise.resolve().then(broadcastWorld);
  const available = unclaimedSheets().filter(sheet => sheet.joinable === true);
  for (const peer of peers) {
    if (!peer.features || !peer.seat || peer.closed || peer.closing) continue;
    const seat = host.seats.find(item => item.id === peer.seat);
    if (!seat) continue;
    const sheet = guestSheet(seat);
    if (sheet) send(peer, { type: "your-sheet", sheet, selected: selectFor === seat.id });
    else {
      send(peer, { type: "character-choices", reset: true, available: available.length > 0 });
      for (let i = 0; i < available.length; i += 50) {
        send(peer, { type: "character-choices", choices: available.slice(i, i + 50).map(({id, name}) => ({id, name})),
          last: i + 50 >= available.length });
      }
    }
  }
}
function chooseGuestCharacter(peer, sheetId) {
  const seat = host.seats.find(item => item.id === peer.seat);
  const sheet = unclaimedSheets().find(item => item.id === sheetId && item.joinable === true);
  if (seat?.sheetId || !sheet) {
    syncGuestCharacters();
    throw Error("That character is no longer available.");
  }
  if (!seat || seat.banned) throw Error("Your seat is not available.");
  setHost({ ...host, seats: host.seats.map(item => item === seat ? { ...seat, sheetId, character: sheet.name } : item) });
  renderSeats();
  syncGuestCharacters(seat.id);
}
function renderGuestCharacters() {
  const list = $("guest-character-list");
  const focused = document.activeElement?.dataset.characterId;
  list.replaceChildren();
  const choices = guest?.characterChoices ?? [];
  $("guest-character-help").textContent = choices.length ? "Choose an available sheet to open it and play as that character." :
    "No sheets are available yet. You can still chat while the Storyteller prepares one.";
  for (const {id, name} of choices) {
    const row = element("li", "");
    const button = playerButton(name, () => {
      if (!guest?.admitted || guest.peer.closed) return status("Reconnect to choose a character.");
      send(guest.peer, { type: "choose-character", id });
    }, "ghost");
    button.dataset.characterId = id;
    row.append(button);
    list.append(row);
    if (focused === id) button.focus();
  }
}
function showGuestCharacters() {
  renderGuestCharacters();
  if (!$("guest-character-dialog").open) $("guest-character-dialog").showModal();
}
$("guest-character-later").onclick = () => $("guest-character-dialog").close();

function admit(peer, seat, assignedNow = false) {
  for (const existing of peers) {
    if (existing !== peer && existing.seat === seat.id) drop(existing);
  }
  peer.seat = seat.id;
  if (peer.metered?.link) { peer.metered.link.seatToken = seat.token; saveHostSession(); }
  send(peer, { type: 'welcome', title: host.title, rules: rulesets[host.rules].label, character: seat.character, ...(peer.features ? { seatId: seat.id, editMessages: peer.editMessages === true, declineRoll: true, freeRoll: true, callOut: true } : {}), ...(peer.portraits ? { portraits: true } : {}) });
  sendPortraits(peer);
  // shortcut: replay visible history on reconnect, switch to cursors when journals grow large.
  for (const entry of ChronicleTurns.visible(host)) {
    if (ChronicleTurns.shared(entry) && (!entry.audience || entry.audience === seat.id)) send(peer, { type: 'entry', entry: entryForPlayer(entry) });
  }
  renderSeats();
  broadcastPresence(peer);
  notify(`${seat.name} joined as ${seat.character}.`);
  if (peer.features) {
    syncGuestCharacters(assignedNow ? seat.id : '');
    sendCheck(peer);
  }
  if (tableMusic) send(peer, { type: 'audio', cue: { kind: 'music', id: tableMusic } });
  if (ChronicleTools.combat(host)) send(peer, { type: 'combat', combat: ChronicleTools.combatView(ChronicleTools.combat(host)) });
}

const canDeleteEntry = entry => !entry.turnId && !entry.deleted && ([ "action", "narration" ].includes(entry.kind) || (entry.kind === 'roll' && Boolean(host))) &&
  (Boolean(host) || (guest?.seatId && entry.id.startsWith(guest.seatId + ":")));
const canEditEntry = entry => entry.kind !== 'roll' && canDeleteEntry(entry) && (host ? !entry.id.includes(":") : guest?.canEdit);
// A Willpower roll can go only while no later Willpower booking or turn spend of that character depends on it.
function rollDeleteBlocker(entry) {
  const spend = ChronicleTurns.rollSpend(entry);
  if (!spend || !host) return '';
  const later = host.entries.slice(host.entries.indexOf(entry) + 1);
  const laterBooking = later.some(row => (row.kind === 'resource' && row.receipt?.actorId === spend.actorId && row.receipt.pool === 'willpower' && row.receipt.voidedAt == null) ||
    ChronicleTurns.rollSpend(row)?.actorId === spend.actorId);
  const laterTurn = (host.turns ?? []).some(turn => turn.actorId === spend.actorId && ['open', 'closed'].includes(turn.status) &&
    (turn.rollSpend?.key === 'willpower' || turn.resource?.key === 'willpower') && later.some(row => row.id === turn.actionId));
  return laterBooking || laterTurn ? 'Later Willpower changes depend on this roll. Undo those first.' : '';
}
let editingEntry = null;
function openEntryEdit(entry) {
  if (!canEditEntry(entry) || (!host && (!guest?.admitted || guest.peer.closed))) return;
  editingEntry = { id: entry.id, text: entry.text, posting: false };
  $("entry-edit-text").value = entry.text;
  $("entry-edit-audience").textContent = audienceLabel(entry.audience);
  $("entry-edit-feedback").textContent = "";
  $("entry-edit-save").disabled = false;
  if (!$("entry-edit-dialog").open) $("entry-edit-dialog").showModal();
}
function closeEntryEdit() {
  editingEntry = null;
  if ($("entry-edit-dialog").open) $("entry-edit-dialog").close();
}
$("entry-edit-cancel").onclick = closeEntryEdit;
$("entry-edit-dialog").onclose = () => { if (!$("entry-edit-dialog").open) editingEntry = null; };
$("entry-edit-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!editingEntry || editingEntry.posting) return;
  const next = clean($("entry-edit-text").value, limits.entry);
  if (!next) { $("entry-edit-feedback").textContent = "Enter a message."; return; }
  if (next === editingEntry.text) return closeEntryEdit();
  try {
    if (host) {
      editEntry(editingEntry.id, next);
      closeEntryEdit();
    } else {
      if (!guest?.admitted || guest.peer.closed) throw Error("Reconnect before editing a message.");
      editingEntry.posting = true;
      $("entry-edit-save").disabled = true;
      $("entry-edit-feedback").textContent = "Saving edit...";
      send(guest.peer, { type: "edit-entry", id: editingEntry.id, text: next });
    }
  } catch (error) { $("entry-edit-feedback").textContent = error.message; }
});
function editEntry(entryId, text, owner = "") {
  const entry = host?.entries.find(row => row.id === entryId);
  if (!entry || !canDeleteEntry(entry) || (owner ? !entry.id.startsWith(owner + ":") : !canEditEntry(entry))) throw Error("This message cannot be edited.");
  const next = clean(text, limits.entry);
  if (!next) throw Error("Enter a message.");
  const update = next === entry.text ? entry : { ...entry, text: next, editedAt: Date.now() };
  if (update !== entry) {
    setHost({ ...host, entries: host.entries.map(row => row === entry ? update : row) });
    replaceJournalEntry(update);
  }
  for (const peer of peers) if (peer.editMessages && peer.seat && !peer.closed && !peer.closing && (!entry.audience || entry.audience === peer.seat)) {
    send(peer, { type: "entry-edited", entry: entryForPlayer(update) });
  }
}
function removeEntryFromJournal(entryId) {
  const journal = $("journal");
  const node = [...journal.children].find(child => child.dataset.entryId === entryId);
  const restoreFocus = node?.contains(document.activeElement);
  node?.remove();
  queuePhone();
  $("empty").hidden = Boolean(journal.children.length);
  if (restoreFocus) journal.focus();
}
function reviewEntryDelete(entryId) {
  if (!host && (!guest?.admitted || guest.peer.closed)) return status("Reconnect before deleting a message.");
  const entry = host?.entries.find(row => row.id === entryId);
  if (entry?.kind === 'roll') {
    const blocker = rollDeleteBlocker(entry);
    if (blocker) return status(blocker);
    return openConfirm({ action: "delete-entry", entryId }, "Delete this dice result?",
      (sessionMode === "local" ? "This removes the roll from your journal." : "This removes the roll from the table journal for everyone.") +
      (ChronicleTurns.rollSpend(entry) ? " The Willpower spent on it is returned." : ""), "Delete roll");
  }
  openConfirm({ action: "delete-entry", entryId }, "Delete this message?",
    sessionMode === "local" ? "This removes the message from your journal." : "This removes the message from the table journal for everyone.", "Delete message");
}
function deleteEntry(entryId, owner = "") {
  const entry = host?.entries.find(row => row.id === entryId);
  if (!entry || !canDeleteEntry(entry) || (owner && !entry.id.startsWith(owner + ":"))) return;
  if (entry.kind === 'roll' && rollDeleteBlocker(entry)) return status(rollDeleteBlocker(entry));
  const spent = ChronicleTurns.rollSpend(entry);
  setHost({ ...host, entries: host.entries.map(row => { if (row !== entry) return row; const { receipt, ...rest } = row; return { ...rest, text: "[Deleted]", deleted: true }; }) });
  if (spent) afterWillpowerChange();
  removeEntryFromJournal(entryId);
  for (const peer of peers) if (peer.features && peer.seat && !peer.closed && !peer.closing && (!entry.audience || entry.audience === peer.seat)) {
    send(peer, { type: "entry-removed", id: entry.id, ...(entry.request ? { request: entry.request } : {}) });
  }
}

function checkAudience(audience) {
  if (audience && !host.seats.some(seat => seat.id === audience && !seat.banned)) {
    throw Error('This private audience is unavailable. Choose a different audience.');
  }
}

function commit(entry) {
  checkAudience(entry.audience);
  entry = { ...entry, at: Date.now() };
  setHost({ ...host, entries: [...host.entries, entry] });
  appendEntry(entry);
  if (sessionMode === 'coop' && (entry.kind === 'action' || entry.kind === 'narration')) renderSeats();
  // A new speaker shows up under People met right away, in co-op too.
  if (entry.kind === 'narration' && !entry.audience) renderNpcCards();
  for (const peer of peers) {
    if (peer.seat && !peer.closed && !peer.closing && (!entry.audience || entry.audience === peer.seat)) {
      send(peer, { type: 'entry', entry: entryForPlayer(entry) });
    }
  }
}

function receiveHost(peer, packet) {
  if (peer.closed || peer.closing) return;
  if (packet?.type === 'join' && !peer.request && !peer.seat) {
    const name = clean(packet.name, 48);
    if (!name || !validId(packet.token)) throw Error('Invalid join request.');
    const link = peer.metered?.link;
    if (link?.seatToken && link.seatToken !== packet.token) throw Error('This invite belongs to another player.');
    const seat = host.seats.find(item => item.token === packet.token);
    if (seat?.banned) {
      closePlayer(peer, 'banned');
      status(`${seat.name}'s banned seat was blocked from rejoining.`);
      return;
    }
    peer.features = packet.features === coopTools;
    peer.characterReset = peer.features && packet.characterReset === true;
    peer.editMessages = peer.features && packet.editMessages === true;
    peer.presence = packet.presence === true;
    peer.portraits = packet.portraits === true;
    if (seat) return admit(peer, seat);
    if ([...peers].some(item => pendingJoin(item) && item.request.token === packet.token)) {
      throw Error('Another join request is already open.');
    }
    peer.request = { name, token: packet.token };
    joinNoticePeer = peer;
    renderSeats();
    $('join-notice-text').textContent = `${name} is waiting for approval.`;
    $('join-notice').hidden = false;
    return;
  }
  if (peer.seat && peer.portraits && ['image-get', 'portrait-upload', 'portrait-clear'].includes(packet?.type)) {
    receivePortraitPacket(peer, packet);
    return;
  }
  if (peer.seat && peer.features && packet?.type === 'free-roll') {
    try { freeRoll(peer, packet); }
    catch (error) { send(peer, { type: 'table-feedback', text: error.message }); }
    return;
  }
  if (peer.seat && peer.features && packet?.type === 'answer-roll') {
    try { answerCheck(peer, packet.id, packet.decline === true, packet.willpower === true); }
    catch (error) { sendCheck(peer); send(peer, { type: 'table-feedback', text: error.message }); }
    return;
  }
  if (peer.seat && packet?.type === 'call-answer') {
    if (call?.peer === peer) answerCall(packet.id, packet.accept === true);
    return;
  }
  if (peer.seat && packet?.type === 'call-end') {
    if (call?.peer === peer && call.id === packet.id) endCall(call.state === 'active' ? 'ended' : call.incoming ? 'missed' : 'declined');
    return;
  }
  if (peer.seat && peer.features && packet?.type === 'call-out') {
    try { receiveCallOut(peer, packet); }
    catch (error) {
      if (validId(packet?.id)) send(peer, { type: 'call', call: { id: packet.id, state: 'ended', reason: 'busy' } });
      send(peer, { type: 'table-feedback', text: error.message });
    }
    return;
  }
  if (peer.seat && peer.features && packet?.type === 'choose-character') {
    try { chooseGuestCharacter(peer, packet.id); }
    catch (error) { send(peer, { type: 'table-feedback', text: error.message }); }
    return;
  }
  if (peer.seat && peer.editMessages && packet?.type === 'edit-entry') {
    try { editEntry(packet.id, packet.text, peer.seat); }
    catch (error) { send(peer, { type: 'edit-feedback', id: packet.id, text: error.message }); }
    return;
  }
  if (peer.seat && peer.features && packet?.type === 'delete-entry') {
    if (typeof packet.id === 'string') {
      try { deleteEntry(packet.id, peer.seat); }
      catch (error) { send(peer, { type: 'table-feedback', text: error.message }); }
    }
    return;
  }
  if (packet?.type !== 'action' || !peer.seat || !validId(packet.id) || typeof packet.private !== 'boolean') {
    throw Error('The peer sent an action outside its approved seat.');
  }
  const text = clean(packet.text, limits.entry);
  if (!text) throw Error('Invalid player action.');
  const entryId = peer.seat + ':' + packet.id;
  const prior = host.entries.find(entry => entry.id === entryId);
  if (prior) return send(peer, prior.deleted && peer.features ? { type: 'entry-removed', id: prior.id, request: prior.request } : { type: 'entry', entry: entryForPlayer(prior) });
  const seat = host.seats.find(item => item.id === peer.seat);
  try { commit({ id: entryId, request: packet.id, kind: 'action', style: packet.style === 'speech' ? 'speech' : '', author: seat.character, text, audience: packet.private ? seat.id : '' });
    if (packet.private) { notify(seat.character + ' whispered to you.'); ChronicleAudio.play('message'); } }
  catch (error) { status(`${seat.character}'s action was not saved. ${error.message}`); }
}

function renderPresence(players) {
  const list = $('guest-presence');
  $('guest-table').hidden = !players.length;
  list.replaceChildren(...players.map(item => {
    const row = element('li', '', 'presence-row');
    const dot = element('span', '', 'dot');
    dot.dataset.state = item.state === 'here' ? 'connected' : item.state === 'reconnecting' ? 'reconnecting' : 'disconnected';
    const mine = item.seat && item.seat === guest?.seatId;
    row.append(dot, element('strong', item.character + (mine ? ' (you)' : '')),
      element('small', item.name + ', ' + (item.state === 'here' ? 'here' : item.state === 'reconnecting' ? 'reconnecting' : 'not connected')));
    return row;
  }));
  const here = players.filter(item => item.state === 'here').length;
  $('guest-table-count').textContent = here + ' of ' + players.length + ' here';
}
function receiveGuest(peer, packet) {
  if (packet?.type === 'close') {
    const message = typeof packet.reason === 'string' && Object.hasOwn(seatCloseMessages, packet.reason)
      ? seatCloseMessages[packet.reason] : 'The Storyteller closed your seat.';
    peer.closing = true;
    drop(peer, message);
    return;
  }
  if (packet?.type === 'welcome' && !guest.admitted) {
    if (!clean(packet.title, 80) || !clean(packet.rules, 80) || !clean(packet.character, 48)) throw Error('Invalid table invitation.');
    guest.admitted = true;
    guest.since = Date.now();
    if (typeof setTimeout === 'function') setTimeout(showRecapCard, 1500);
    guest.seatId = validId(packet.seatId) ? packet.seatId : '';
    guest.canEdit = packet.editMessages === true && Boolean(guest.seatId);
    $('guest-check-decline').hidden = packet.declineRoll !== true;
    $('guest-check-no-decline').hidden = packet.declineRoll === true;
    guest.freeRoll = packet.freeRoll === true;
    guest.callOut = packet.callOut === true;
    // A Storyteller that sends faces: start with an empty map until it arrives.
    if (packet.portraits === true) guest.portraits = guest.portraits ?? {};
    guest.assemble = ChroniclePortraits.assembler();
    refreshPlayerRoll();
    if (guest.seatId) {
      guestEntries.clear();
      $('journal').replaceChildren();
      $('empty').hidden = false;
    }
    if (peer.metered) {
      clearTimeout(peer.timer);
      guest.canResume = true;
      guest.failures = 0;
      rememberMeteredGuest(guest.name);
    }
    guest.character = packet.character;
    guest.rulesLabel = packet.rules;
    $('tool-rules').hidden = packet.rules !== rulesets['v20@1'].label;
    $('table-more-toggle').hidden = $('tool-rules').hidden;
    $('heading').textContent = packet.title;
    $('subtitle').textContent = `${packet.character} · ${packet.rules}`;
    $('outgoing').hidden = true;
    if (typeof guest.pairingSidebar === 'boolean') {
      setTableSidebar(guest.pairingSidebar);
      delete guest.pairingSidebar;
    }
    $('composer').hidden = false;
    $('post').disabled = Boolean(guest.pending);
    if (!guest.draftLoaded) { restoreComposerDraft(); guest.draftLoaded = true; }
    $('guest-connection').textContent = `Connected as ${packet.character}.`;
    status('');
    if (guest.pending) {
      $('send-state').textContent = 'Resending your last unconfirmed action.';
      send(peer, guest.pending);
    }
    return;
  }
  if (guest.admitted && packet?.type === 'roll-request') {
    const check = packet.check;
    guest.check = check && validId(check.id) && clean(check.label, 260) ? check : null;
    showGuestCheck();
    refreshGuestWillpower();
    setGuestCheckBusy(false);
    return;
  }
  if (guest.admitted && packet?.type === 'character-reset' && clean(packet.character, 48)) {
    guest.sheet = null;
    renderVitals();
    refreshPlayerRoll();
    $('actor-resources').hidden = true;
    guest.offeredChoice = false;
    guest.characterChoices = [];
    guest.character = packet.character;
    $('subtitle').textContent = guest.character + ' / ' + guest.rulesLabel;
    $('guest-connection').textContent = 'Connected as ' + guest.character + '.';
    if ($('sheet-dialog').open) $('sheet-dialog').close();
    return;
  }
  if (guest.admitted && packet?.type === 'character-choices') {
    $('character-shortcut').hidden = false;
    if (packet.reset) {
      guest.characterChoices = [];
      if (!packet.available) renderGuestCharacters();
    } else if (Array.isArray(packet.choices)) {
      guest.characterChoices.push(...packet.choices.filter(item => validId(item?.id) && clean(item.name, 48)));
      if (packet.last) {
        if (!guest.offeredChoice && guest.characterChoices.length && !$('sheet-dialog').open) showGuestCharacters();
        else renderGuestCharacters();
        guest.offeredChoice = true;
      }
    }
    return;
  }
  if (guest.admitted && packet?.type === 'your-sheet') {
    const sheet = { ...normalizeSheet(packet.sheet), id: packet.sheet.id };
    const alreadyViewed = $('sheet-dialog').open;
    guest.sheet = sheet;
    refreshPlayerRoll();
    $('actor-resources').hidden = false;
    $('actor-resources').textContent = resourceSummary(sheet);
    refreshGuestWillpower();
    renderVitals();
    guest.character = sheet.name;
    $('subtitle').textContent = sheet.name + ' / ' + guest.rulesLabel;
    $('guest-connection').textContent = 'Connected as ' + sheet.name + '.';
    $('character-shortcut').hidden = false;
    if (packet.selected || alreadyViewed) {
      if ($('guest-character-dialog').open) $('guest-character-dialog').close();
      openSheetEditor(sheet);
    }
    return;
  }
  if (guest.admitted && guest.canEdit && packet?.type === 'edit-feedback' && editingEntry?.id === packet.id) {
    editingEntry.posting = false;
    $('entry-edit-save').disabled = false;
    $('entry-edit-feedback').textContent = clean(packet.text, 500);
    return;
  }
  if (guest.admitted && packet?.type === 'entry-removed' && clean(packet.id, 80)) {
    if (editingEntry?.id === packet.id) closeEntryEdit();
    guestEntries.delete(packet.id);
    removeEntryFromJournal(packet.id);
    queuePhone();
    acknowledgeAction(packet.request);
    return;
  }
  if (guest.admitted && guest.portraits && packet?.type === 'portraits') { readPortraits(packet); return; }
  if (guest.admitted && guest.portraits && packet?.type === 'image-part') {
    const data = guest.assemble(packet.id, packet.index, packet.count, packet.part);
    if (data) ChroniclePortraits.save(packet.id, data).catch(() => {}).finally(() => showImage(packet.id, ChroniclePortraits.cached(packet.id) ?? data));
    return;
  }
  if (guest.admitted && packet?.type === 'presence') {
    if (!Array.isArray(packet.players) || packet.players.length > limits.seats * 2) throw Error('Invalid table presence.');
    renderPresence(packet.players.map(item => ({ seat: clean(item?.seat, 80), character: clean(item?.character, 48), name: clean(item?.name, 48),
      state: ['here', 'away', 'reconnecting'].includes(item?.state) ? item.state : 'away' })).filter(item => item.character));
    return;
  }
  if (guest.admitted && packet?.type === 'table-feedback') { guest.awaitRoll = null; return notify(clean(packet.text, 500)); }
  if (guest.admitted && packet?.type === 'call') { readCallPacket(packet); return; }
  if (guest.admitted && packet?.type === 'nudge') {
    if (packet.reason === 'clear') clearTurnSignal();
    else turnSignal(packet.reason === 'combat' ? 'Your turn in the fight.' : 'The Storyteller is waiting for you.');
    return;
  }
  if (guest.admitted && packet?.type === 'combat') {
    const view = ChronicleTools.readCombatView(packet.combat);
    if (view !== undefined) { guest.combat = view; renderCombatBar(); }
    return;
  }
  if (guest.admitted && packet?.type === 'audio') {
    const cue = ChronicleAudio.readCue(packet.cue);
    if (cue) playCue(cue);
    return;
  }
  if (guest.admitted && packet?.type === 'world') {
    guest.world = readGuestWorld(packet.world);
    refreshWorld();
    return;
  }
  const entry = packet?.entry;
  const updated = guest.canEdit && packet?.type === 'entry-edited';
  if (!guest.admitted || (packet?.type !== 'entry' && !updated) || !entry || !clean(entry.id, 80) ||
      !clean(entry.author, 48) || !clean(entry.text, limits.entry) || !['action', 'narration', 'roll'].includes(entry.kind)) {
    throw Error('Invalid journal entry from the Storyteller.');
  }
  if (updated) {
    if (guestEntries.has(entry.id)) { guestEntries.set(entry.id, entry); replaceJournalEntry(entry); queuePhone(); }
    if (editingEntry?.id === entry.id && editingEntry.posting) closeEntryEdit();
    return;
  }
  if (!guestEntries.has(entry.id)) {
    guestEntries.set(entry.id, entry);
    appendEntry(entry);
    if (entry.kind === 'roll' && guest.awaitRoll === entry.id) {
      guest.awaitRoll = null;
      notify('Your roll: ' + entry.text.split('\n').at(-1), /^\d+ success/u.test(entry.text.split('\n').at(-1)) ? 'success' : 'failure');
    }
  }
  acknowledgeAction(entry.request);
}

function acknowledgeAction(request) {
  if (guest.pending && guest.pending.id === request) {
    try {
      localStorage.removeItem(key + 'pending:' + guest.table);
      const scope = composerDraftKey();
      if (scope && read(scope)?.pendingId === request) localStorage.removeItem(key + scope);
    } catch { /* A blocked browser store must not freeze the composer. */ }
    guest.pending = null;
    $('post').disabled = false;
    $('send-state').textContent = '';
  }
}

function submit(form, run) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    Promise.resolve().then(() => run(event)).catch(error => status(error.message));
  });
}

$('dismiss-notice').onclick = dismissJoinNotice;
$('review-notice').onclick = () => reviewJoin(joinNoticePeer);
$('close-request').onclick = closeJoinReview;
$('join-dialog').onclose = () => {
  if ($('join-dialog').open) return;
  reviewPeer = null;
  if (host && document.activeElement === document.body) $('side-heading').focus();
};
$('decline-request').onclick = () => {
  const peer = reviewPeer;
  if (!pendingJoin(peer)) return;
  closeJoinReview();
  closePlayer(peer, 'declined');
  status(`Declined ${peer.request.name}'s join request.`);
};
submit($('approve-form'), () => {
  try {
    const assigning = canAssignCharacter(reviewPeer) && $('approve-storyteller-choice').checked;
    if (assigning && !$('approve-sheet').value) throw Error('Choose a character sheet.');
    approveJoin(reviewPeer, $('approve-character').value, assigning ? $('approve-sheet').value : '');
  }
  catch (error) {
    $('approve-error').textContent = error.message;
    $('approve-error').hidden = false;
  }
});
$('cancel-moderation').onclick = () => $('moderation-dialog').close();
$('moderation-dialog').onclose = () => {
  if ($('moderation-dialog').open) return;
  moderation = null;
  if (host && document.activeElement === document.body) $('side-heading').focus();
};
$('confirm-moderation').onclick = async () => {
  if (!moderation) return;
  const { action, table, seatId, entryId } = moderation;
  try {
    if (action === 'delete') await deleteChronicle(table);
    else if (action === 'delete-entry') {
      if (host) deleteEntry(entryId);
      else if (guest?.admitted && !guest.peer.closed) send(guest.peer, { type: 'delete-entry', id: entryId });
      else throw Error('Reconnect before deleting a message.');
    }
    else if (action !== 'leave') moderateSeat(seatId, action);
    moderation = null;
    $('moderation-dialog').close();
    if (action === 'leave') leaveTable();
    if (action === 'delete') $('heading').focus();
  } catch (error) {
    $('moderation-error').textContent = error.message;
    $('moderation-error').hidden = false;
  }
};
$('featured-actions').onclick = () => { if (featuredChronicle) showChronicleMenu(featuredChronicle, $('featured-actions')); };

for (const [value, rules] of Object.entries(rulesets)) option($('rules'), value, rules.label);
try { refreshSaved(); } catch (error) { status('Browser storage is unavailable. Try opening the file in Chrome or Edge.'); }

if (globalThis.location?.protocol === 'http:' || globalThis.location?.protocol === 'https:') {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const validKey = value => /^[a-f0-9]{64}$/.test(value ?? '');
  const [table, invite, by, publishableKey] = ['table', 'metered', 'by', 'key'].map(name => fragment.get(name));
  if (canShareMeteredLink() && validId(table) && validId(invite) && validMeteredPeer(by) && validMeteredKey(publishableKey)) {
    const secret = fragment.get('resume');
    meteredInvite = { table, id: invite, by, key: publishableKey, secret: validId(secret) ? secret : null };
  }
  if (location.hostname === '127.0.0.1' && !fragment.has('invite')) {
    const token = fragment.get('host');
    if (validKey(token)) {
      sessionStorage.setItem(key + 'relay-host', token);
      history.replaceState(null, '', location.pathname);
    }
    relayHostKey = sessionStorage.getItem(key + 'relay-host');
  }
  if (!meteredInvite && validKey(fragment.get('invite'))) {
    relayInvite = fragment.get('invite');
    relayClaim = id();
  }
  if (meteredInvite || relayInvite) {
    $('library-view').hidden = true;
    $('join-landing').hidden = false;
    document.body.classList.add('invite-lobby');
    $('new-chronicle').hidden = true;
    $('nav-join').hidden = true;
    $('nav-settings').hidden = !meteredInvite;
    $('join-relay').hidden = false;
    $('heading').textContent = 'Join a table';
    $('subtitle').textContent = 'Enter a display name to request a seat.';
  }
}

$('new-chronicle').onclick = () => {
  $('create-feedback').textContent = '';
  $('create-setup').showModal();
};
$('nav-join').onclick = () => {
  $('join-feedback').textContent = '';
  $('join-setup').showModal();
};
$('nav-settings').onclick = event => {
  // Opened by an invite that still needs a relay key: show the connection fields straight away.
  $('connection-settings').open = !event;
  $('metered-settings').hidden = Boolean(meteredInvite);
  $('metered-key').value = networkSettings.meteredKey ?? '';
  $('turn-url').value = networkSettings.turn?.urls ?? '';
  $('turn-username').value = networkSettings.turn?.username ?? '';
  $('turn-password').value = networkSettings.turn?.credential ?? '';
  $('settings-feedback').textContent = '';
  $('turn-settings').showModal();
};
$('close-settings').onclick = () => {
  try {
    const meteredKey = $('metered-key').value.trim();
    if (meteredKey && !validMeteredKey(meteredKey)) throw Error('Enter a Metered Realtime Messaging publishable key beginning with pk_live_.');
    const next = { meteredKey, turn: readTurnFields() };
    write('network-settings', next);
    if (networkSettings.meteredKey !== next.meteredKey) stopMeteredHost();
    networkSettings = next;
    updateInviteControls();
    $('turn-settings').close();
  } catch (error) { $('settings-feedback').textContent = error.message; }
};
$('cancel-create').onclick = () => $('create-setup').close();
$('cancel-join').onclick = () => $('join-setup').close();

submit($('create'), event => {
  const title = clean($('title').value, 80);
  if (!title) throw Error('Enter a chronicle name.');
  const playMode = event.submitter?.value === 'coop' ? 'coop' : 'local';
  return openHost({ id: id(), title, rules: $('rules').value, seats: [], entries: [] }, true, playMode)
    .then(() => {
      $('create').reset();
      if (host?.rules === 'v20@1' && sessionMode === 'local' && !tableSheets().length) openMortalCreation();
    });
});
$('resume').onclick = () => resumeChronicle(featuredChronicle);
$('oneshots-retry').onclick = () => void renderOneshots();
if (!relayInvite && !meteredInvite) void renderOneshots();
$('quick-playtest').onclick = async () => {
  try {
    const existing = read('v20-playtest');
    const saved = validId(existing) && readTable(existing);
    if (saved?.playtest === true) return await openHost(saved, false, 'local');
    const sheet = { ...normalizeSheet({ name: "Rowan Vale", generation: 10, resources: { blood: 6, bloodMax: 13, willpower: 4, willpowerMax: 4 }, attributes: { Dexterity: 2, Wits: 3 }, abilities: { Stealth: 3, Awareness: 2 } }), id: id(), revision: 1 };
    const table = {
      id: id(), title: 'The Ashglass Archive', rules: 'v20@1', playtest: true, sheets: [sheet], seats: [],
      entries: [{ id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', audience: '', at: Date.now(),
        text: 'A light moves behind the archive door. A guard is approaching from the far end of the hall. Write what Rowan does, or use Roll for action to test Dexterity + Stealth (5d10).' }]
    };
    await openHost(table, true, 'local');
    if (host?.id === table.id) write('v20-playtest', table.id);
  } catch (error) { status(error.message); }
};

async function createRelayInvite() {
  if (!host || !relayHostKey || $('invite').disabled) return;
  const table = host.id;
  const currentScreen = screen;
  $('invite').disabled = true;
  try {
    if (!relayConnection) {
      const { room } = await relayRequest({ op: 'open', table }, relayHostKey);
      if (currentScreen !== screen) {
        void relayRequest({ op: 'leave', room }, relayHostKey, true).catch(() => {});
        return;
      }
      startRelay({ room, token: relayHostKey }, true);
    }
    const { url } = await relayRequest({ op: 'invite', room: relayConnection.room }, relayHostKey);
    if (currentScreen !== screen) return;
    $('relay-link').value = url;
    $('relay-share').hidden = false;
    $('revoke-metered').hidden = true;
    inviteStatus('The relay invite is ready. Send it to one player.');
  } catch (error) {
    if (currentScreen === screen) inviteStatus(error.message);
  } finally { $('invite').disabled = false; }
}
$('invite').onclick = () => {
  if (!host || sessionMode === 'local') return;
  if (networkSettings.meteredKey && canShareMeteredLink()) return createMeteredInvite();
  if (relayHostKey) return createRelayInvite();
  if (pairingEnabled) return createPairingInvite();
  $('nav-settings').onclick();
};
$('pair-invite').onclick = createPairingInvite;
$('revoke-metered').onclick = () => {
  for (const link of meteredHost?.links.values() ?? []) revokeMeteredLink(link);
  inviteStatus('Invite links revoked.');
};
$('rejoin-metered').onclick = () => {
  if (guest?.canResume && !guest.peer?.closing) {
    guest.failures = 0;
    scheduleMeteredGuest(guest, true);
    return;
  }
  leaveTable();
  $('join-relay').requestSubmit();
};

submit($('join-relay'), async () => {
  const button = $('join-relay').querySelector('button');
  if ((!relayInvite && !meteredInvite) || button.disabled || guest || host) return;
  const name = clean($('relay-name').value, 48);
  if (!name) throw Error('Enter your display name.');
  button.disabled = true;
  try {
    if (meteredInvite) return await startMeteredGuest(name);
    const session = await relayRequest({ op: 'join', claim: relayClaim }, relayInvite);
    const token = read('seat:' + session.table) || id();
    write('seat:' + session.table, token);
    const peer = {};
    guest = { table: session.table, peer, pending: read('pending:' + session.table), admitted: false };
    peers.add(peer);
    showTable('Join the table', 'Waiting for the Storyteller to approve your seat.', false);
    $('audience').replaceChildren();
    option($('audience'), '', 'Everyone');
    option($('audience'), 'private', 'Storyteller only');
    markAudience();
    guestEntries.clear();
    startRelay(session, false, peer);
    send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true });
    $('guest-connection').textContent = 'Join request sent. Waiting for the Storyteller.';
    status('');
  } finally { button.disabled = false; }
});

async function createPairingInvite() {
  let peer;
  try {
    if (!host || activeInvite || !pairingEnabled) return;
    peer = newPeer(id());
    activeInvite = peer;
    renderSeats();
    $('answer-form').hidden = false;
    $('answer').value = '';
    $('answer-file-label').textContent = 'Choose answer file';
    $('answer-paste').open = false;
    $('answer').disabled = true;
    $('answer-file').disabled = true;
    $('answer-form').querySelector('button').disabled = true;
    wire(peer, peer.pc.createDataChannel('chronicle'), receiveHost);
    inviteStatus('Gathering addresses for the offer…');
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    await gather(peer.pc);
    if (peer.closed) return;
    showCode('offer', peer);
    $('answer').disabled = false;
    $('answer-file').disabled = false;
    $('answer-form').querySelector('button').disabled = false;
    peer.timer = setTimeout(() => drop(peer, 'The offer expired. Generate a fresh invite.'), 600000);
    inviteStatus('Send the offer to one player, then load their answer file or paste their code.');
  } catch (error) { if (!peer?.closed) { drop(peer); inviteStatus(error.message); } }
}
$('cancel-invite').onclick = () => { drop(activeInvite); inviteStatus('Invite canceled.'); };

submit($('answer-form'), async () => {
  const peer = activeInvite;
  if (!peer || peer.applying) return;
  if (!$('answer').value.trim()) return inviteStatus('Load the answer file or paste the answer code.');
  let answer;
  try { answer = currentAnswer($('answer').value, peer); }
  catch (error) { return inviteStatus(error.message); }
  peer.applying = true;
  try {
    peer.remoteCandidates = candidateSummary(answer.sdp);
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
    if (peer.closed) return;
    clearTimeout(peer.timer);
    activeInvite = null;
    $('answer-form').hidden = true;
    $('outgoing').hidden = true;
    renderSeats();
    watchPairing(peer);
    showNetwork(peer);
    inviteStatus(answer.waitForPlayer === true
      ? 'Answer accepted. Ask the player to click Start connection now.'
      : 'Answer accepted. Connecting the data channel.');
  } catch (error) { drop(peer); inviteStatus(`Could not apply the answer. Generate a fresh offer. ${error.message}`); }
});

submit($('join'), async () => {
  if (guest || host || openingHost) return;
  if (!$('offer').value.trim()) throw Error('Load an offer file or paste an offer code.');
  const offer = decode($('offer').value, 'offer');
  const { sdp, candidates } = splitOffer(offer.sdp);
  const name = clean($('name').value, 48);
  if (!name) throw Error('Enter your display name.');
  const token = read('seat:' + offer.table) || id();
  write('seat:' + offer.table, token);
  const pending = read('pending:' + offer.table);
  const currentScreen = screen;
  const peer = newPeer(offer.invite);
  peer.remoteCandidates = candidateSummary(offer.sdp);
  peer.deferredCandidates = candidates;
  guest = { table: offer.table, peer, pending, admitted: false };
  showTable('Join the table', 'Send the answer to your Storyteller.', false);
  $('audience').replaceChildren();
  option($('audience'), '', 'Everyone');
  option($('audience'), 'private', 'Storyteller only');
    markAudience();
  guestEntries.clear();
  status('Gathering addresses for the answer…');
  peer.pc.ondatachannel = event => {
    if (event.channel.label !== 'chronicle' || peer.channel) return event.channel.close();
    wire(peer, event.channel, receiveGuest, () => {
      send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true });
      $('guest-connection').textContent = 'Connected. Waiting for the Storyteller to approve your seat.';
      status('');
    });
  };
  try {
    // Keep the host's candidates pending while the answer moves through chat.
    await peer.pc.setRemoteDescription({ type: 'offer', sdp });
    await peer.pc.setLocalDescription(await peer.pc.createAnswer());
    await gather(peer.pc);
    if (peer.closed) return;
    showCode('answer', peer);
    $('start-connection').disabled = false;
    $('start-checks').hidden = false;
    peer.timer = setTimeout(() => drop(peer, 'The answer expired. Ask the Storyteller for a fresh offer.'), 600000);
    status('Send this answer to the Storyteller. Click Start connection after they accept it.');
  } catch (error) { if (screen === currentScreen && !peer.closed) drop(peer, error.message); }
});

$('start-connection').onclick = async () => {
  const peer = guest?.peer;
  if (!peer || peer.closed || peer.channel?.readyState === 'open' || !peer.deferredCandidates || $('start-connection').disabled) return;
  $('start-connection').disabled = true;
  $('start-checks').hidden = true;
  $('outgoing').hidden = true;
  watchPairing(peer);
  status('Checking routes to the Storyteller.');
  try {
    for (const candidate of peer.deferredCandidates) {
      await peer.pc.addIceCandidate(candidate);
      if (peer.closed) return;
    }
    await peer.pc.addIceCandidate(null);
    peer.deferredCandidates = null;
    showNetwork(peer);
  } catch {
    if (!peer.closed && peer.channel?.readyState !== 'open') {
      drop(peer, 'Could not load the Storyteller’s network addresses. Generate a fresh offer.');
    }
  }
};

submit($('composer'), () => {
  const text = clean($('entry').value, limits.entry);
  if (!text) throw Error('Enter an action or narration.');
  const style = mode === 'speech' ? 'speech' : '';
  if (handleNpcCommand($('entry'))) return;
  if (host?.rules === 'v20@1' && sessionMode === 'local' && mode === 'action') {
    const scope = ChronicleTurns.actionScope(text);
    if (currentAI()?.model && currentAI().automatic !== false && scope.blocked && !scope.manualDiscipline) {
      $('send-state').textContent = ChronicleTurns.manualActionMessage(scope);
      return;
    }
    const actor = activeCharacter();
    if (!actor && tableSheets().length > 1) throw Error('Choose who you are playing as next to the composer.');
    setHost(ChronicleTurns.start(host,actor?.id,text,{turn:id(),action:id(),roll:id()},Date.now()));
    showDice(false);
    refreshLocalJournal();
    if (currentAI()?.automatic !== false && (currentAI()?.model || ArchiveScene.beat(host,text))) void runStoryteller();
  } else if (host && sessionMode === 'local' && mode === 'action') {
    commit({ id: id(), kind: 'action', author: activeCharacter()?.name || 'Player', text, audience: '' });
  } else if (host) {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Use Resolve turn to attach narration to the open action.');
    commit({ id: id(), kind: 'narration', style: 'script', author: 'Storyteller', text, audience: $('audience').value });
  }
  else {
    if (guest.pending || guest.peer.closed || !guest.admitted) return;
    const packet = { type: 'action', id: id(), text, style, private: Boolean($('audience').value) };
    write('pending:' + guest.table, packet);
    guest.pending = packet;
    saveComposerDraft(packet.id);
    $('post').disabled = true;
    $('send-state').textContent = 'Sending. Waiting for the Storyteller to confirm.';
    send(guest.peer, packet);
    clearTurnSignal();
  }
  $('entry').value = '';
  if (host) {
    $('send-state').textContent = '';
    saveComposerDraft();
  }
  hideNpcSuggestions($('entry'));
});

// Both paths share the V20 resolver and one journal write.
function executeManualV20Roll(requestId, values, stakes = "", audience = "") {
  if (!host || host.rules !== 'v20@1') throw Error('Open a V20 table as Storyteller to roll.');
  if (!validId(requestId)) throw Error('Invalid roll request ID.');
  const { attribute, attributeDots, ability, abilityDots, difficulty, specialty } = values;
  if (!Object.values(rollTraits).flat().includes(attribute) ||
      (ability !== '' && !Object.values(rollAbilities).flat().includes(ability)) ||
      ![attributeDots, abilityDots].every(dots => Number.isInteger(dots) && dots >= 0 && dots <= 10)) {
    throw Error('Invalid V20 trait or dot rating.');
  }
  if (typeof stakes !== 'string' || stakes.length > 80 || typeof audience !== 'string') throw Error('Invalid roll context.');
  const normalized = { attribute, attributeDots, ability, abilityDots: ability ? abilityDots : 0, difficulty, specialty };
  const request = { ...normalized, stakes: stakes.trim(), audience };
  const existing = host.entries.find(entry => entry.id === requestId);
  if (existing) {
    if (existing.receipt?.type !== 'manual-v20@1' || JSON.stringify(existing.receipt.request) !== JSON.stringify(request)) {
      throw Error('Roll request ID is already in use for a different action.');
    }
    return existing.receipt;
  }
  return storeV20Roll('manual-v20@1', requestId, request, normalized);
}

function executeSheetV20Roll(requestId, sheetId, values, stakes = '', audience = '', { willpower = false } = {}) {
  if (host?.rules !== 'v20@1' || !validId(requestId) || !validId(sheetId)) throw Error('Invalid character roll request.');
  if (typeof stakes !== 'string' || stakes.length > 80 || typeof audience !== 'string') throw Error('Invalid roll context.');
  const { attribute, ability, difficulty } = values;
  const request = { sheetId, attribute, ability, difficulty, stakes: stakes.trim(), audience, ...(willpower === true ? { willpower: true } : {}) };
  const existing = host.entries.find(entry => entry.id === requestId);
  if (existing) {
    if (existing.receipt?.type !== 'sheet-v20@1' || JSON.stringify(existing.receipt.request) !== JSON.stringify(request)) throw Error('Roll request ID is already in use for a different action.');
    return existing.receipt;
  }
  const sheet = tableSheets().find(item => item.id === sheetId);
  if (!sheet) throw Error('Choose a saved character sheet.');
  const resolved = derivePool(sheet, attribute, ability, difficulty);
  if (request.willpower && !(ChronicleTurns.balance(host, sheetId, 'willpower') > 0)) throw Error(sheet.name + ' has no Willpower left to spend.');
  return storeV20Roll('sheet-v20@1', requestId, request, { ...resolved, specialty: false }, { name: sheet.name, revision: sheet.revision });
}

const formatMinutes = minutes => minutes >= 60 ? (minutes / 60 | 0) + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '') : minutes + ' min';
// People met: speakers from the journal plus the scene NPC list, with private notes per name.
function npcIndex(table) {
  const players = new Set((table?.sheets ?? []).map(sheet => npcKey(String(sheet.name ?? ''))));
  const visible = ChronicleTurns.visible(table).filter(entry => !entry.audience && typeof entry.text === 'string');
  const people = new Map();
  const prose = [];
  for (const entry of visible) for (const raw of entry.text.split(/\r?\n/)) {
    const cue = entry.kind === 'narration' ? ChroniclePortraits.parseLine(raw, scriptCue) : null;
    if (!cue) { prose.push(raw); continue; }
    const id = npcKey(cue.name);
    if (players.has(id) || id === 'storyteller') continue;
    const person = people.get(id) ?? { name: cue.name, lines: 0, firstAt: entry.at ?? null, last: '' };
    person.lines++;
    person.last = cue.text;
    people.set(id, person);
  }
  // A one-off "Inside: ..." label is not a person; a name said twice or mentioned in the prose is.
  const text = prose.join('\n');
  const named = name => new RegExp('(^|[^\\p{L}])' + name.replace(/[.*+?^$\x7b\x7d()|[\]\\]/gu, '\\$&') + '($|[^\\p{L}])', 'u').test(text);
  for (const [id, person] of people) if (person.lines < 2 && !named(person.name)) people.delete(id);
  for (const name of Array.isArray(table?.sceneNpcs) ? table.sceneNpcs : []) {
    if (!people.has(npcKey(name))) people.set(npcKey(name), { name, lines: 0, firstAt: null, last: '' });
  }
  return [...people.values()];
}
const npcOpen = new Set();
// ---- Portraits and moods -------------------------------------------------------------------------------------
// Refresh every place that shows a face after the map changed.
function refreshPortraitViews() {
  const byId = new Map((host ? ChronicleTurns.visible(host) : [...(guestEntries?.values?.() ?? [])]).map(entry => [entry.id, entry]));
  for (const row of [...$('journal').children]) {
    if (!['script', 'speech'].includes(row.dataset?.style) && !row.querySelector?.('.script-speech')) continue;
    const entry = byId.get(row.dataset.entryId);
    if (entry) replaceJournalEntry(entry);
  }
  if (host) renderNpcCards();
  queuePhone();
  renderSheetFace();
  renderMoodChips();
  if ($('portrait-dialog').open) renderPortraitDialog();
}
function sendPortraits(peer) {
  if (!host || !peer.portraits) return;
  const figures = Object.entries(host.portraits ?? {});
  // Packets stay well under the channel limit: a few dozen faces per packet.
  const chunks = [[]];
  for (const pair of figures) {
    const last = chunks.at(-1);
    if (JSON.stringify(Object.fromEntries([...last, pair])).length > limits.packet - 2000) chunks.push([pair]);
    else last.push(pair);
  }
  chunks.forEach((chunk, index) => send(peer, { type: 'portraits', map: Object.fromEntries(chunk), first: index === 0, last: index === chunks.length - 1 }));
}
const broadcastPortraits = () => { for (const peer of peers) if (peer.seat && !peer.closed && !peer.closing) sendPortraits(peer); };
function readPortraits(packet) {
  if (packet.first === true) guest.portraitsNext = {};
  if (!guest.portraitsNext) return;
  Object.assign(guest.portraitsNext, ChroniclePortraits.validate(packet.map) ?? {});
  if (packet.last !== true) return;
  guest.portraits = guest.portraitsNext;
  guest.portraitsNext = null;
  refreshPortraitViews();
}
async function servePicture(peer, imageId) {
  const data = await ChroniclePortraits.load(imageId);
  if (!data || peer.closed || peer.closing) return;
  const parts = ChroniclePortraits.split(data);
  parts.forEach((part, index) => send(peer, { type: 'image-part', id: imageId, index, count: parts.length, part }));
}
function receivePortraitPacket(peer, packet) {
  const seat = host.seats.find(item => item.id === peer.seat);
  if (!seat) return;
  if (packet.type === 'image-get') {
    // Only faces this table shows, and each once per connection.
    peer.servedImages ??= new Set();
    if (!ChroniclePortraits.ids(host.portraits).includes(packet.id) || peer.servedImages.has(packet.id)) return;
    peer.servedImages.add(packet.id);
    servePicture(peer, packet.id);
    return;
  }
  const mood = ChroniclePortraits.moods.includes(packet.mood) ? packet.mood : null;
  if (!mood) throw Error('Invalid portrait mood.');
  if (packet.type === 'portrait-clear') {
    changePortrait(seat.character, mood, null).catch(error => status(error.message));
    return;
  }
  // A player's own face, in parts. A picture id the table already uses cannot be replaced from outside.
  peer.assemble ??= ChroniclePortraits.assembler();
  if (ChroniclePortraits.ids(host.portraits).includes(packet.id)) throw Error('Invalid portrait upload.');
  const data = peer.assemble(packet.id, packet.index, packet.count, packet.part);
  if (!data) return;
  changePortrait(seat.character, mood, data, packet.id)
    .then(() => status(`${seat.character} changed their ${ChroniclePortraits.labels[mood].toLowerCase()} picture.`))
    .catch(error => send(peer, { type: 'table-feedback', text: error.message }));
}
// Host: store a picture (or clear a mood) for a name and tell the table.
async function changePortrait(name, mood, data, imageId = id()) {
  if (!host) throw Error('Only the Storyteller saves pictures.');
  const old = ChroniclePortraits.figure(host.portraits, name)?.moods[mood] ?? null;
  if (data) await ChroniclePortraits.save(imageId, data);
  if (!host) return;
  const map = ChroniclePortraits.set(host.portraits, name, mood, data ? imageId : null);
  const { portraits: _old, ...rest } = host;
  setHost(Object.keys(map).length ? { ...rest, portraits: map } : rest);
  if (old && old !== imageId && !ChroniclePortraits.ids(host.portraits).includes(old)) ChroniclePortraits.remove([old]);
  broadcastPortraits();
  refreshPortraitViews();
}
// Player: send the own character's picture to the Storyteller, who keeps it for the table.
async function uploadOwnPortrait(mood, data) {
  if (!guest?.admitted || guest.peer.closed || !guest.portraits) throw Error('Reconnect before changing your picture.');
  const imageId = id();
  await ChroniclePortraits.save(imageId, data).catch(() => {});
  const parts = ChroniclePortraits.split(data);
  parts.forEach((part, index) => send(guest.peer, { type: 'portrait-upload', id: imageId, mood, index, count: parts.length, part }));
}
// Who may change whose face: the Storyteller anyone's, a player only their own character's.
const canEditPortrait = name => Boolean(host) || (Boolean(guest?.portraits) && ChroniclePortraits.key(name) === ChroniclePortraits.key(guest.character));
let portraitName = '';
let portraitMood = 'neutral';
function openPortraits(name) {
  if (!name || !canEditPortrait(name)) return;
  portraitName = name;
  $('portrait-feedback').textContent = '';
  renderPortraitDialog();
  if (!$('portrait-dialog').open) $('portrait-dialog').showModal();
}
function renderPortraitDialog() {
  $('portrait-title').textContent = portraitName;
  const figure = ChroniclePortraits.figure(portraitMap(), portraitName);
  $('portrait-moods').replaceChildren(...ChroniclePortraits.moods.map(mood => {
    const item = element('li', '', 'portrait-slot');
    const imageId = figure?.moods[mood];
    const pick = element('button', '', 'portrait-pick');
    pick.type = 'button';
    pick.setAttribute('aria-label', (imageId ? 'Change ' : 'Choose ') + ChroniclePortraits.labels[mood].toLowerCase() + ' picture');
    if (imageId) pick.append(portraitImage(imageId, 'portrait-pick-image', ''));
    else pick.append(element('span', '+', 'portrait-pick-empty'));
    pick.onclick = () => { portraitMood = mood; $('portrait-file').click(); };
    item.append(pick, element('span', ChroniclePortraits.labels[mood], 'portrait-slot-label'));
    if (imageId) {
      const clear = playerButton('Remove', () => clearPortrait(mood), 'ghost small portrait-clear');
      clear.setAttribute('aria-label', 'Remove ' + ChroniclePortraits.labels[mood].toLowerCase() + ' picture');
      item.append(clear);
    }
    return item;
  }));
}
function clearPortrait(mood) {
  if (host) changePortrait(portraitName, mood, null).catch(error => { $('portrait-feedback').textContent = error.message; });
  else if (guest?.admitted && !guest.peer.closed) {
    send(guest.peer, { type: 'portrait-clear', mood });
    $('portrait-feedback').textContent = 'Removing. The table updates in a moment.';
  }
}
$('portrait-file').onchange = async () => {
  const file = $('portrait-file').files?.[0];
  $('portrait-file').value = '';
  if (!file) return;
  $('portrait-feedback').textContent = 'Shrinking the picture…';
  try {
    const data = await ChroniclePortraits.shrink(file);
    if (host) await changePortrait(portraitName, portraitMood, data);
    else await uploadOwnPortrait(portraitMood, data);
    $('portrait-feedback').textContent = host ? 'Saved.' : 'Sent to the Storyteller. It appears for everyone in a moment.';
  } catch (error) { $('portrait-feedback').textContent = error.message; }
};
$('portrait-close').onclick = () => $('portrait-dialog').close();
$('portrait-done').onclick = () => $('portrait-dialog').close();
// The face beside the character sheet's title; a click opens the pictures for that character.
function renderSheetFace() {
  const button = $('sheet-face');
  const name = $('sheet-title').textContent;
  const editable = $('sheet-dialog').open && name && name !== 'New character' && canEditPortrait(name);
  const imageId = name ? ChroniclePortraits.pick(portraitMap(), name, 'neutral') : null;
  button.hidden = !(imageId || editable);
  button.disabled = !editable;
  button.title = editable ? 'Picture and moods' : '';
  if (imageId) button.replaceChildren(portraitImage(imageId, 'sheet-face-image', ''));
  else button.replaceChildren(element('span', 'Add picture', 'sheet-face-empty'));
}
$('sheet-face').onclick = () => openPortraits($('sheet-title').textContent);
// In the speech mode: the speaking character's moods, one tap puts "(mood) " before the line.
function renderMoodChips() {
  const box = $('mood-chips');
  const speaker = host ? (sessionMode === 'local' ? activeCharacter()?.name : '') : guest?.character;
  const figure = speaker && mode === 'speech' ? ChroniclePortraits.figure(portraitMap(), speaker) : null;
  const moods = figure ? ChroniclePortraits.moods.filter(mood => mood !== 'neutral' && figure.moods[mood]) : [];
  box.hidden = !moods.length;
  box.replaceChildren(...moods.map(mood => {
    const chip = element('button', '', 'mood-chip');
    chip.type = 'button';
    chip.title = ChroniclePortraits.labels[mood];
    chip.setAttribute('aria-label', 'Say it ' + ChroniclePortraits.labels[mood].toLowerCase());
    chip.append(portraitImage(figure.moods[mood], 'mood-chip-image', ''));
    chip.onclick = () => {
      const field = $('entry');
      const rest = ChroniclePortraits.parseSpeech(field.value).direction ? field.value.replace(/^\([^()\n]{1,24}\)[ \t]+/u, '') : field.value;
      field.value = '(' + mood + ') ' + rest;
      field.focus();
    };
    return chip;
  }));
}

function renderNpcCards() {
  const list = $('npc-card-list');
  if (list.contains?.(document.activeElement)) return;
  const people = host && host.rules === 'v20@1' ? npcIndex(host) : [];
  $('npc-cards').hidden = !people.length;
  list.replaceChildren(...people.map(person => {
    const item = element('li', '', 'npc-card');
    const card = element('details', '');
    card.open = npcOpen.has(npcKey(person.name));
    card.addEventListener('toggle', () => card.open ? npcOpen.add(npcKey(person.name)) : npcOpen.delete(npcKey(person.name)));
    const summary = element('summary', '');
    const detail = [person.lines ? person.lines + (person.lines === 1 ? ' line' : ' lines') : 'Scene list',
      Number.isFinite(person.firstAt) ? 'first ' + new Date(person.firstAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · ');
    summary.append(avatarInto(element('span', '', 'npc-card-face'), person.name), element('strong', person.name), element('span', detail, 'npc-card-meta'));
    card.append(summary);
    const saved = ChronicleNpcs.find(host, person.name);
    if (saved && (ChronicleNpcs.summary(saved) || saved.attitude)) card.append(element('p', [ChronicleNpcs.summary(saved), saved.attitude && ChronicleNpcs.attitudes[saved.attitude]].filter(Boolean).join(' · '), 'npc-card-role'));
    const tools = element('div', '', 'button-row npc-card-tools');
    const faces = playerButton(ChroniclePortraits.figure(host.portraits, person.name) ? 'Picture and moods' : 'Add picture', () => openPortraits(person.name), 'ghost small npc-card-faces');
    const directory = playerButton(saved ? 'Edit NPC' : 'Save as NPC', () => openNpcs(person.name), 'ghost small');
    directory.setAttribute('aria-label', (saved ? 'Edit ' : 'Save as NPC: ') + person.name);
    tools.append(faces, directory);
    card.append(tools);
    if (person.last) card.append(element('blockquote', '“' + person.last.slice(0, 160) + (person.last.length > 160 ? '…' : '') + '”', 'npc-card-quote'));
    const label = element('label', 'Your notes');
    const notes = document.createElement('textarea');
    Object.assign(notes, { rows: 2, maxLength: saved ? ChronicleNpcs.limits.note : 400, value: saved ? saved.note : host.npcNotes?.[person.name] ?? '' });
    notes.setAttribute('aria-label', 'Notes on ' + person.name);
    notes.addEventListener('change', () => saved ? changeDesk(table => ChronicleNpcs.save(table, { id: saved.id, note: notes.value })) : saveNpcNote(person.name, notes.value));
    label.append(notes);
    card.append(label);
    item.append(card);
    return item;
  }));
}
function saveNpcNote(name, value) {
  if (!host) return;
  const text = value.trim().slice(0, 400);
  const next = { ...(host.npcNotes ?? {}) };
  if (text) next[name] = text; else delete next[name];
  const { npcNotes: _old, ...rest } = host;
  setHost(Object.keys(next).length ? { ...rest, npcNotes: next } : rest);
}
function refreshScenePanel() {
  renderNpcCards();
  refreshWorld();
  const local = sessionMode === 'local' && host?.rules === 'v20@1';
  const view = local ? sceneView(host) : null;
  const notes = local && !engineScene(host);
  $('scene-panel').hidden = !view && !notes;
  $('scene-strip').hidden = !view;
  $('scene-empty').hidden = Boolean(view) || !notes;
  $('scene-fill').hidden = !notes;
  $('scene-fill').textContent = view ? 'Refresh from journal' : 'Fill from journal';
  if (!view) {
    $('scene-panel-heading').textContent = 'Not recorded yet';
    for (const key of ['scene-clock', 'scene-last-change']) $(key).textContent = '';
    $('scene-facts').replaceChildren();
    $('scene-carried').hidden = true;
    $('scene-last-change').hidden = true;
    return;
  }
  const left = view.deadline?.minutesLeft;
  const countdown = !view.deadline ? '' : left > 0 ? formatMinutes(left) + ' to the ' + view.deadline.label.toLowerCase() + ' at ' + view.deadline.at : view.deadline.label + ' reached';
  const urgent = Number.isInteger(left) && left <= 15;
  $('scene-panel-heading').textContent = view.location;
  $('scene-clock').textContent = [view.time, countdown].filter(Boolean).join(' · ');
  $('scene-clock').toggleAttribute('data-urgent', urgent);
  $('scene-strip').textContent = [view.location, view.time, countdown].filter(Boolean).join(' · ');
  $('scene-strip').toggleAttribute('data-urgent', urgent);
  $('scene-strip').setAttribute('aria-label', 'Scene: ' + $('scene-strip').textContent + '. Show scene details.');
  const facts = $('scene-facts');
  facts.replaceChildren();
  for (const fact of view.facts) {
    const row = element('div');
    row.append(element('dt', fact.label), element('dd', fact.value));
    facts.append(row);
  }
  $('scene-carried').replaceChildren(...view.carried.map(item => element('li', item)));
  $('scene-carried').hidden = !view.carried.length;
  const last = [...sceneTimeline(host).values()].reverse().find(mark => mark.changes.length);
  $('scene-last-change').hidden = !last;
  $('scene-last-change').textContent = last ? 'Last change: ' + last.changes.join('; ') + '.' : '';
}
// Fill or refresh a free chronicle's scene notes from its journal: one read-only request, saved only if it validates.
let sceneFillRun = null;
$('scene-fill').onclick = async () => {
  if (!host || sceneFillRun || engineScene(host)) return;
  const config = currentAI();
  if (!config?.model) return $('storyteller-settings').onclick();
  const table = host, run = new AbortController();
  sceneFillRun = run;
  $('scene-fill').disabled = true;
  $('scene-fill-status').textContent = 'Reading the journal…';
  const timeout = setTimeout(() => run.abort(), 180000);
  try {
    const scenario = table.scenarioId ? await scenarioGuide(table).catch(() => null) : null;
    const actor = activeCharacter();
    const note = await ChronicleStoryteller.summarizeScene({ endpoint: config.endpoint, provider: config.provider, model: config.model,
      character: actor, entries: ChronicleTurns.visible(table), scenarioGuide: scenario?.guide, signal: run.signal });
    if (host !== table) throw Error('The chronicle changed while the summary was written. Nothing was saved.');
    const afterTurnId = [...(table.turns ?? [])].reverse().find(turn => turn.status === 'closed')?.id ?? null;
    setHost({ ...table, sceneBaseline: { note, at: Date.now(), afterTurnId } });
    refreshLocalJournal();
    $('scene-fill-status').textContent = 'Scene notes filled from the journal.';
  } catch (error) {
    $('scene-fill-status').textContent = run.signal.aborted ? 'The summary timed out. Nothing was saved.' : error.message;
  } finally {
    clearTimeout(timeout);
    if (sceneFillRun === run) sceneFillRun = null;
    $('scene-fill').disabled = false;
  }
};
$('scene-strip').onclick = () => {
  if ($('table').hasAttribute?.('data-reading')) setReadingMode(false);
  toggleTableSidebar(true);
  $('scene-panel-heading').focus();
};
// Reading mode hides tools around the journal; it is a per-browser preference.
function setReadingMode(on, save = true) {
  $('table').toggleAttribute('data-reading', on);
  $('reading-mode').setAttribute('aria-pressed', String(on));
  if (save) try { write('reading-mode', on); } catch { /* This session still uses the chosen layout. */ }
}
$('reading-mode').onclick = () => setReadingMode($('reading-mode').getAttribute('aria-pressed') !== 'true');
let aiError = '';
function refreshAIStatus() {
  const button = $('ai-status');
  button.hidden = $('storyteller-settings').hidden || !host;
  const config = currentAI();
  const state = aiRun ? 'working' : !config?.model ? 'unset' : aiError ? 'error' : 'ready';
  button.dataset.state = state;
  $('ai-status-label').textContent = { unset: 'AI not set up', working: 'AI writing…', error: 'AI error', ready: 'AI ready' }[state];
  button.title = state === 'error' ? aiError : config?.model ? 'Storyteller model: ' + config.model : 'Choose a model for the AI Storyteller';
}
function refreshTurnUI() {
  refreshScenePanel();
  refreshAIStatus();
  const localV20 = sessionMode === 'local' && host?.rules === 'v20@1';
  $('turn-panel').hidden = !localV20;
  if (!localV20) { $('storyteller-cloud-active').hidden = true; $('storyteller-context-meter').hidden = true; return; }
  refreshActiveCharacter();
  const turn = ChronicleTurns.active(host);
  const receipt = turn && host.entries.find(entry => entry.id === turn.rollId)?.receipt;
  $('turn-panel').toggleAttribute('data-idle', !turn);
  $('turn-heading').hidden = !turn;
  const manual = mode === 'narration';
  const actionText = turn && host.entries.find(entry => entry.id === turn.actionId)?.text;
  const manualDiscipline = Boolean(actionText && ChronicleTurns.actionScope(actionText).manualDiscipline);
  $('turn-heading').textContent = manual ? 'Current turn' : 'Your action';
  $('turn-summary').textContent = turn ? (manual ? 'Manual Storyteller controls.' : manualDiscipline ? 'This Discipline needs manual resolution. No automated check.' : receipt ? 'Check recorded. The Storyteller handles the outcome.' : 'Action sent to the Storyteller.') : 'Write a player action to begin a turn.';
  $('turn-roll').hidden = !manual || !turn?.actorId || Boolean(receipt);
  $('turn-finish').hidden = !manual || !turn;
  $('turn-abort').textContent = manual ? 'Abort turn' : 'Cancel action';
  $('turn-abort').hidden = !turn;
  $('turn-undo').hidden = !manual || Boolean(turn) || !ChronicleTurns.latest(host);
  renderStoryteller(turn,receipt,manualDiscipline);
}
function refreshLocalJournal() {
  $('journal').replaceChildren();
  refreshSceneJump();
  $('empty').hidden = false;
  ChronicleTurns.visible(host).forEach(appendEntry);
  $('journal').scrollTop = $('journal').scrollHeight;
  refreshTurnUI();
  renderCharacterRoster();
}
function localTurnRoll(request, keepAI = false) {
  if (sessionMode !== 'local') throw Error('This turn flow is local only.');
  const next = ChronicleTurns.roll(host,request,{ derivePool, roll:rollV20, resolve:resolveV20, format:formatOutcome },Date.now());
  if (next.table !== host) setHost(next.table);
  if (!keepAI) cancelStoryteller();
  showDice(false);
  refreshLocalJournal();
  return next.entry.receipt;
}
$('turn-roll').onclick = () => {
  const turn = ChronicleTurns.active(host);
  if (!turn?.actorId) return;
  refreshRollSheets(turn.actorId);
  showDice(true);
};
function openResolveDialog(prefill = '') {
  if (mode !== 'narration' || !ChronicleTurns.active(host)) return;
  $('turn-feedback').textContent = '';
  $('turn-consequence').value = prefill;
  hideNpcSuggestions($('turn-consequence'));
  $('turn-resource').value = '';
  $('turn-amount').value = '1';
  $('turn-amount').disabled = true;
  $('turn-dialog').showModal();
}
$('turn-finish').onclick = () => openResolveDialog();
$('turn-cancel').onclick = () => $('turn-dialog').close();
$('turn-resource').onchange = () => { $('turn-amount').disabled = !$('turn-resource').value; };
$('turn-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (handleNpcCommand($('turn-consequence'))) return;
    const key = $('turn-resource').value;
    const spend = key ? { key, amount: $('turn-amount').valueAsNumber } : null;
    setHost(ChronicleTurns.finish(host,$('turn-consequence').value,spend,id(),Date.now(),'script'));
    $('turn-dialog').close();
    cancelStoryteller();
    showDice(false);
    refreshLocalJournal();
  } catch (error) { $('turn-feedback').textContent = error.message; }
});
for (const [button,abort] of [['turn-abort',true],['turn-undo',false]]) $(button).onclick = () => {
  try {
    setHost(ChronicleTurns.rollback(host,abort));
    cancelStoryteller();
    showDice(false);
    refreshLocalJournal();
    status(abort ? 'Turn aborted. Its entries were archived.' : 'Turn undone. Its entries were archived and any spend was restored.');
  } catch (error) { status(error.message); }
};

let aiSettings = {}, cloudChoice = null;
const currentAI = () => sessionMode === 'local' && cloudChoice?.tableId === host?.id ? cloudChoice : aiSettings;

let canonCandidate = null;
let canonAnswerRun = null;
const canonRevision = value => value.repository + ' / ' + value.branch + ' @ ' + value.commit;
function canonPanel() {
  clearCanonAnswer();
  const snapshot = host?.canon;
  $('canon-current').textContent = snapshot ? 'Pinned locally: ' + canonRevision(snapshot) : 'No canon pinned. Import a reviewed snapshot to use history independently of the journal.';
  $('canon-search-form').hidden = !snapshot;
  $('canon-ask').disabled = !aiSettings.model;
  $('canon-ask').title = aiSettings.model ? 'Answer from the snapshot without playing a turn' : 'Set up a local model in AI settings to ask a read-only canon question.';
  $('canon-query').value = '';
  $('canon-results').replaceChildren();
  $('canon-result-status').textContent = '';
  $('canon-pick').disabled = Boolean(ChronicleTurns.active(host));
  $('canon-checkpoint-save').disabled = $('canon-pick').disabled;
  $('canon-scene').value = host?.canonCheckpoint?.scene ?? '';
  $('canon-threads').value = host?.canonCheckpoint?.threads ?? '';
  $('canon-checkpoint-status').textContent = $('canon-pick').disabled ? 'Resolve or abort this turn before editing the checkpoint.' :
    host?.canonCheckpoint && host.canonCheckpoint.commit !== (snapshot?.commit ?? null)
      ? 'Checkpoint from a different revision. Review and save again before the AI can use it.' :
      host?.canonCheckpoint ? 'Saved for this revision.' : 'No checkpoint saved.';
  $('canon-feedback').textContent = $('canon-pick').disabled ? 'Resolve or abort this turn before changing its canon.' : '';
  $('canon-review').hidden = true;
  $('canon-review-sources').replaceChildren();
  canonCandidate = null;
}
function canonLink(packet, row) {
  const anchor = element('a', row.path + ':' + row.start + (row.end === row.start ? '' : '-' + row.end));
  anchor.href = ChronicleCanon.link(packet,row);
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}
$('canon-tool').onclick = () => {
  if (!host || sessionMode !== 'local' || host.rules !== 'v20@1') return;
  $('table-more').hidePopover?.();
  canonPanel();
  $('canon-dialog').showModal();
};
$('canon-checkpoint-save').onclick = () => {
  if (!host || ChronicleTurns.active(host)) return;
  try {
    const canonCheckpoint = ChronicleCanon.checkpoint({commit:host.canon?.commit ?? null,
      scene:$('canon-scene').value.trim(), threads:$('canon-threads').value.trim()});
    setHost({...host,canonCheckpoint});
    $('canon-checkpoint-status').textContent = 'Saved for this revision.';
  } catch (error) { $('canon-checkpoint-status').textContent = error.message; }
};
$('canon-close').onclick = () => $('canon-dialog').close();
$('canon-dialog').addEventListener('close', () => {
  canonCandidate = null;
  clearCanonAnswer();
  $('canon-review-sources').replaceChildren();
  $('canon-results').replaceChildren();
});
$('canon-pick').onclick = () => $('canon-file').click();
$('canon-search-form').onsubmit = event => {
  event.preventDefault();
  clearCanonAnswer();
  const list = $('canon-results');
  list.replaceChildren();
  if (!host?.canon) return;
  const query = $('canon-query').value.trim();
  if (!query) { $('canon-result-status').textContent = 'Enter a keyword or name.'; return; }
  const packet = ChronicleCanon.lookup(host.canon, query);
  $('canon-result-status').textContent = packet.queryMatched
    ? 'Matching source excerpts, not an AI answer. Check conflicting accounts against their sources.'
    : 'Unknown: no matching evidence in this snapshot. Try another name or spelling.';
  for (const row of packet.passages) {
    const item = element('li');
    item.append(canonLink(packet,row), element('span', ' (' + row.role + ')', 'hint'), element('pre',row.text));
    list.append(item);
  }
};
function clearCanonAnswer() {
  canonAnswerRun?.abort();
  canonAnswerRun = null;
  $('canon-ai-result').hidden = true;
  $('canon-ai-answer').textContent = '';
  $('canon-ai-stop').hidden = true;
  $('canon-ai-sources').replaceChildren();
  $('canon-ai-sources').hidden = true;
  $('canon-ai-source-status').hidden = true;
}
function showSourceStatus(statusId, listId, proposal, packet) {
  const status = $(statusId), list = $(listId);
  list.replaceChildren();
  for (const row of packet?.passages ?? []) if (proposal.sourceIds?.includes(row.id)) {
    const item = element('li');
    const link = canonLink(packet,row);
    link.prepend(row.id + ': ');
    item.append(link);
    list.append(item);
  }
  list.hidden = !list.childElementCount;
  status.hidden = !packet || proposal.kind !== 'narrate';
  status.textContent = list.hidden ? 'No canon source cited. Do not treat this draft as confirmed history.' :
    'Cited passages from the pinned revision. Check the claims against the sources.';
}
$('canon-query').addEventListener('input',clearCanonAnswer);
$('canon-ai-stop').onclick = clearCanonAnswer;
$('canon-ask').onclick = async () => {
  if (sessionMode !== 'local' || !host?.canon || !aiSettings.model || !$('canon-dialog').open) return;
  clearCanonAnswer();
  $('canon-results').replaceChildren();
  $('canon-result-status').textContent = '';
  const query = $('canon-query').value.trim();
  const table = host;
  $('canon-ai-result').hidden = false;
  const message = $('canon-ai-status');
  if (!query) { message.textContent = 'Enter a question about established history.'; return; }
  const run = new AbortController();
  canonAnswerRun = run;
  const timeout = setTimeout(() => run.abort(),180000);
  try {
    const packet = ChronicleCanon.lookup(ChronicleCanon.validate(table.canon),query,{forModel:true});
    if (!packet.queryMatched) { message.textContent = 'Unknown: no matching evidence in this snapshot. No question was sent to the model.'; return; }
    $('canon-ai-stop').hidden = false;
    message.textContent = 'Reading the snapshot with the local model...';
    const proposal = await ChronicleStoryteller.requestProposal({endpoint:aiSettings.endpoint,provider:aiSettings.provider,model:aiSettings.model,
      action:query,canon:packet,reference:true,signal:run.signal,
      profile:aiSettings.profiles?.[modelProfileKey(aiSettings.endpoint ?? defaultStorytellerEndpoint(aiSettings.provider),aiSettings.model,aiSettings.provider)]});
    if (canonAnswerRun !== run || host !== table || !$('canon-dialog').open) return;
    $('canon-ai-answer').textContent = proposal.text;
    showSourceStatus('canon-ai-source-status','canon-ai-sources',proposal,packet);
    message.textContent = 'Read-only answer. Nothing was added to the journal.';
  } catch (error) {
    if (canonAnswerRun === run && host === table) message.textContent = run.signal.aborted ? 'The canon answer timed out.' : error.message;
  } finally {
    clearTimeout(timeout);
    if (canonAnswerRun === run) { canonAnswerRun = null; $('canon-ai-stop').hidden = true; }
  }
};
$('canon-file').onchange = async () => {
  const input = $('canon-file');
  const file = input.files?.[0];
  input.value = '';
  if (!file || !host || ChronicleTurns.active(host)) return;
  const table = host;
  canonPanel();
  try {
    if (file.size > ChronicleCanon.maxBytes) throw Error('The canon snapshot is too large.');
    const candidate = ChronicleCanon.parse(await file.text());
    if (host !== table || !$('canon-dialog').open) return;
    if (table.canon && table.canon.repository.toLowerCase() !== candidate.repository.toLowerCase()) {
      throw Error('This chronicle is pinned to a different repository. Use a separate chronicle for this snapshot.');
    }
    const previous = new Map((table.canon?.sources ?? []).map(row => [row.path,row]));
    if (table.canon?.commit === candidate.commit && candidate.sources.some(row => previous.has(row.path) && previous.get(row.path).text !== row.text)) {
      throw Error('A source changed without a new commit. Export it again from Git.');
    }
    const paths = new Set(candidate.sources.map(row => row.path));
    const removed = [...previous.keys()].filter(path => !paths.has(path));
    $('canon-review-summary').textContent = 'Review ' + canonRevision(candidate) + (removed.length ? '. Removing: ' + removed.join(', ') : '.');
    for (const row of candidate.sources) {
      const was = previous.get(row.path);
      const change = !was ? 'added' : was.text !== row.text || was.role !== row.role ? 'changed' : 'unchanged';
      const detail = element('details');
      detail.append(element('summary',row.role + ' / ' + row.path + ' (' + change + ')'), element('pre',row.text));
      $('canon-review-sources').append(detail);
    }
    canonCandidate = {table, candidate};
    $('canon-review').hidden = false;
  } catch (error) {
    if (host === table && $('canon-dialog').open) $('canon-feedback').textContent = error.message;
  }
};
$('canon-approve').onclick = () => {
  if (!canonCandidate || host !== canonCandidate.table || ChronicleTurns.active(host)) return;
  try {
    setHost({...host,canon:canonCandidate.candidate});
    canonPanel();
    $('canon-feedback').textContent = 'Snapshot saved. New turns use this exact revision.';
  } catch (error) { $('canon-feedback').textContent = error.message; }
};

try { aiSettings = read('storyteller-local') ?? {}; } catch { /* Optional configuration. */ }
let aiRun = null, aiDraft = null, modelListRun = null, aiContextReport = null;
let researchedTurn = null;
const contextSettings = config => config?.compaction ?? ChronicleStoryteller.defaultCompaction;
function showContextSettings(config) {
  const {window,threshold} = contextSettings(config);
  $('storyteller-context-window').value = window;
  $('storyteller-compact-threshold').value = threshold;
}
function renderContextMeter() {
  const el = $('storyteller-context-meter');
  const report = aiContextReport?.table === host?.id ? aiContextReport?.report : null;
  el.hidden = !report;
  el.textContent = !report ? '' : report.compacted
    ? 'Estimated context: ' + report.before + '% → ' + report.used + '% · ' + report.recent + ' recent entries, ' + report.older + ' older excerpts'
    : 'Estimated context: ' + report.used + '% · auto-compacting at ' + report.threshold + '%';
}
const defaultStorytellerEndpoint = ChronicleStoryteller.defaultEndpoint;
function cancelStoryteller() {
  aiRun?.abort();
  aiRun = null;
  aiDraft = null;
  aiContextReport = null;
  $('research-sources').hidden = true;
  $('research-links').replaceChildren();
  renderContextMeter();
  $('storyteller-status').textContent = '';
  $('storyteller-elapsed').hidden = true;
}
function renderStoryteller(turn, receipt, manualDiscipline) {
  renderContextMeter();
  const cloud = cloudChoice === currentAI() ? cloudChoice.provider : null;
  $('storyteller-cloud-active').hidden = !cloud;
  $('storyteller-cloud-active').textContent = cloud ? 'Cloud Storyteller: ' + cloudProviderName[cloud] + ' · Scene context sent to provider' : '';
  $('storyteller-ask').hidden = !turn || manualDiscipline || Boolean(aiRun) || ['roll','research'].includes(aiDraft?.proposal.kind);
  $('storyteller-ask').disabled = Boolean(aiRun);
  $('storyteller-ask').textContent = receipt ? 'Ask AI for consequence' : 'Ask AI Storyteller';
  $('turn-roll').hidden ||= Boolean(aiRun);
  $('storyteller-stop').hidden = !aiRun;
  $('storyteller-proposal').hidden = !aiDraft || aiDraft.turnId !== turn?.id;
  if ($('storyteller-proposal').hidden) return;
  const proposed = aiDraft.proposal;
  $('storyteller-draft').textContent = proposed.kind === 'roll' ? 'Proposed check: ' + proposed.attribute + (proposed.ability ? ' + ' + proposed.ability : '') + ', difficulty ' + proposed.difficulty + (proposed.stakes ? '. ' + proposed.stakes : '.') : proposed.text;
  if (proposed.kind === 'research') $('storyteller-draft').textContent =
    (proposed.source === 'web' ? 'Send this query to public search engines via local SearXNG? ' : 'Search your local rule files for: ') + proposed.query;
  $('storyteller-apply').textContent = proposed.kind === 'research' ? 'Approve lookup' : 'Roll check';
}
function updateStorytellerModelPicker(models, selected = currentAI()?.model) {
  const picker = $('storyteller-model');
  picker.replaceChildren();
  option(picker,'','Choose a model');
  for (const model of models) option(picker,model,model);
  picker.value = models.includes(selected) ? selected : '';
}
const modelProfileKey = (endpoint,model,provider) => JSON.stringify(provider === 'llamacpp' ? [provider,endpoint,model] : [endpoint,model]);
const profileValues = new Map();
const profileGroup = $('storyteller-profile');
for (const [key,label,min,max,step] of ChronicleStoryteller.profileFields) {
  const input = document.createElement('input');
  Object.assign(input,{type:'number',min,max,step,placeholder:'Default'});
  const field = document.createElement('label');
  field.append(label,input);
  profileGroup.append(field);
  profileValues.set(key,input);
}
const thinkingChoice = document.createElement('select');
for (const [value,name] of [['','Default'],['on','On'],['off','Off']]) option(thinkingChoice,value,name);
const thinkingLabel = document.createElement('label');
thinkingLabel.append('Thinking',thinkingChoice);
profileGroup.append(thinkingLabel);
const presetPicker = $('storyteller-preset');
option(presetPicker,'','Custom or saved');
for (const name of Object.keys(ChronicleStoryteller.presets)) option(presetPicker,name,name);
function showProfile(profile = {}) {
  for (const [key,input] of profileValues) input.value = profile[key] ?? '';
  thinkingChoice.value = profile.thinking === true ? 'on' : profile.thinking === false ? 'off' : '';
}
function readProfile() {
  const values = Object.fromEntries([...profileValues].filter(([,input])=>input.value !== '').map(([key,input])=>[key,input.valueAsNumber]));
  if (thinkingChoice.value) values.thinking = thinkingChoice.value === 'on';
  return ChronicleStoryteller.normalizeProfile(values);
}
function loadProfileSelection() {
  presetPicker.value = '';
  try {
    const provider = selectedProvider();
    const key = modelProfileKey(ChronicleStoryteller.normalizeEndpoint($('storyteller-endpoint').value,provider),$('storyteller-model').value,provider);
    showProfile(aiSettings.profiles?.[key]);
  } catch { showProfile(); }
}
$('storyteller-model').onchange = loadProfileSelection;
$('storyteller-endpoint').onchange = () => {
  modelListRun?.abort();
  modelListRun = null;
  updateStorytellerModelPicker([], '');
  showProviderChoice();
  loadProfileSelection();
};
presetPicker.onchange = () => { if (presetPicker.value) showProfile(ChronicleStoryteller.presets[presetPicker.value]); };
profileGroup.addEventListener('input', () => { presetPicker.value = ''; });
const cloudProviderName = {openai:'OpenAI',anthropic:'Claude'};
let bridgeStatus = null, bridgeProbe = null;
const selectedProvider = () => $('storyteller-provider').value || 'local';
const localChoice = provider => (aiSettings.provider || 'local') === provider ? aiSettings : aiSettings.localChoices?.[provider] ?? {};
function showProviderChoice({ reset = false } = {}) {
  const provider = selectedProvider(), cloud = !ChronicleStoryteller.isLocalProvider(provider);
  for (const option of $('storyteller-provider').options) {
    if (!ChronicleStoryteller.isLocalProvider(option.value)) option.hidden = !bridgeStatus;
  }
  $('storyteller-endpoint-row').hidden = cloud || ChronicleStoryteller.pairedWifi;
  $('storyteller-profile-detail').hidden = cloud;
  $('storyteller-cloud-consent-row').hidden = !cloud;
  $('storyteller-refresh').disabled = Boolean(modelListRun) || (cloud && !bridgeStatus?.[provider]);
  $('storyteller-save').disabled = cloud && !bridgeStatus?.[provider];
  $('storyteller-provider-note').textContent = cloud
    ? 'Cloud: ' + cloudProviderName[provider] + ' receives the action, traits, recent public journal and relevant earlier public excerpts, selected canon, resume checkpoint and Storyteller instructions. API usage is billed separately. ' +
      (bridgeStatus?.[provider] ? 'The key is configured in the Windows tray.' : 'Add a key with API keys in the Windows tray, then reopen settings.')
    : ChronicleStoryteller.pairedWifi
      ? 'This model runs on the paired Windows PC. To change the llama.cpp port, restart Full access on Wi-Fi from its tray.'
    : provider === 'llamacpp'
      ? 'Start llama-server with a GGUF chat model on this computer, then load its models here. ChronicleDesk connects only to loopback.'
      : 'Lemonade runs on this computer. Your scene context is sent only to the local model server.';
  if (reset) {
    $('storyteller-cloud-consent').checked = false;
    if (!cloud) $('storyteller-endpoint').value = ChronicleStoryteller.pairedWifi ? defaultStorytellerEndpoint(provider) : localChoice(provider).endpoint ?? defaultStorytellerEndpoint(provider);
    const remembered = cloud ? (cloudChoice?.provider === provider && cloudChoice.tableId === host?.id ? cloudChoice.model : '') : localChoice(provider).model;
    updateStorytellerModelPicker(remembered ? [remembered] : [], remembered);
    loadProfileSelection();
    showContextSettings(cloud ? (cloudChoice?.provider === provider ? cloudChoice : null) : aiSettings);
  }
}
$('storyteller-provider').onchange = () => {
  modelListRun?.abort();
  modelListRun = null;
  $('storyteller-settings-feedback').textContent = '';
  showProviderChoice({reset:true});
};
$('storyteller-settings').onclick = () => {
  $('table-more').hidePopover?.();
  $('storyteller-endpoint').value = aiSettings.endpoint ?? defaultStorytellerEndpoint(aiSettings.provider);
  const config = currentAI() || aiSettings;
  showContextSettings(config);
  $('storyteller-provider').value = config.provider || 'local';
  updateStorytellerModelPicker(config.model ? [config.model] : [], config.model);
  $('storyteller-cloud-consent').checked = !ChronicleStoryteller.isLocalProvider(config.provider);
  $('storyteller-auto').checked = config.automatic !== false;
  $('storyteller-roll-mode').value = config.rollMode === 'ask' ? 'ask' : 'auto';
  $('storyteller-prompt').value = config.prompts?.[host?.id] ?? '';
  $('storyteller-oneshot-help').hidden = !host?.scenarioId;
  $('storyteller-core-prompt').textContent = ChronicleStoryteller.SYSTEM_PROMPT;
  loadProfileSelection();
  $('storyteller-settings-feedback').textContent = '';
  showProviderChoice();
  $('storyteller-dialog').showModal();
  bridgeProbe?.abort();
  const probe = new AbortController();
  bridgeProbe = probe;
  const probeTimer = setTimeout(() => probe.abort(),3000);
  void ChronicleStoryteller.cloudStatus({signal:probe.signal}).then(status => {
    if (bridgeProbe === probe && $('storyteller-dialog').open) { bridgeStatus = status; showProviderChoice(); }
  }).catch(() => {
    if (bridgeProbe === probe && $('storyteller-dialog').open) { bridgeStatus = null; showProviderChoice(); }
  }).finally(() => clearTimeout(probeTimer));
};
$('storyteller-cancel').onclick = () => $('storyteller-dialog').close();
$('storyteller-dialog').addEventListener('close', () => { modelListRun?.abort(); bridgeProbe?.abort(); bridgeProbe = null; modelListRun = null; });
$('storyteller-refresh').onclick = async () => {
  const provider = selectedProvider();
  const local = ChronicleStoryteller.isLocalProvider(provider);
  if (modelListRun || !local && !bridgeStatus?.[provider]) return;
  const run = new AbortController();
  modelListRun = run;
  $('storyteller-refresh').disabled = true;
  $('storyteller-settings-feedback').textContent = local ? 'Looking for local chat models...' : 'Loading models from ' + cloudProviderName[provider] + '...';
  const timeout = setTimeout(() => run.abort(), 15000);
  try {
    const endpoint = $('storyteller-endpoint').value;
    const models = await ChronicleStoryteller.listModels({endpoint,provider,signal:run.signal});
    if (modelListRun !== run || (local && endpoint !== $('storyteller-endpoint').value)) return;
    updateStorytellerModelPicker(models, local ? localChoice(provider).model : (currentAI()?.provider === provider ? currentAI().model : ''));
    loadProfileSelection();
    $('storyteller-settings-feedback').textContent = models.length ? models.length + ' chat models available.' : 'No supported chat models available for this provider.';
  } catch (error) { if (modelListRun === run) $('storyteller-settings-feedback').textContent = run.signal.aborted ? 'Model lookup timed out.' : error.message; }
  finally { clearTimeout(timeout); if (modelListRun === run) { modelListRun = null; $('storyteller-refresh').disabled = false; } }
};
$('storyteller-save').onclick = async () => {
  try {
    const provider = selectedProvider();
    const cloud = !ChronicleStoryteller.isLocalProvider(provider);
    const endpoint = cloud ? undefined : ChronicleStoryteller.normalizeEndpoint($('storyteller-endpoint').value,provider);
    const model = $('storyteller-model').value;
    if (!model) throw Error('Load models and select a chat model first.');
    if (cloud && (!bridgeStatus?.[provider] || !$('storyteller-cloud-consent').checked)) throw Error('Confirm cloud use for this solo game first.');
    const compaction = ChronicleStoryteller.normalizeCompaction({window:$('storyteller-context-window').valueAsNumber,threshold:$('storyteller-compact-threshold').valueAsNumber});
    const prompt = $('storyteller-prompt').value.trim();
    if (prompt.length > 8000) throw Error('Custom system prompt exceeds 8000 characters.');
    const table = host;
    if (table?.scenarioId) {
      await scenarioGuide(table);
      if (host?.id !== table.id || !$('storyteller-dialog').open) return;
    }
    if (!table || sessionMode !== 'local' || selectedProvider() !== provider) return;
    const next = { endpoint, model, compaction, automatic: $('storyteller-auto').checked, rollMode: $('storyteller-roll-mode').value === 'ask' ? 'ask' : 'auto',
      profiles: cloud ? {} : { ...(aiSettings.profiles ?? {}), [modelProfileKey(endpoint,model,provider)]:readProfile() },
      prompts: { ...(aiSettings.prompts ?? {}), ...(host ? {[host.id]:prompt} : {}) } };
    if (cloud) cloudChoice = {...next,provider,tableId:table.id};
    else {
      const previous = aiSettings.provider || 'local';
      next.localChoices = { ...aiSettings.localChoices, [previous]:{endpoint:aiSettings.endpoint,model:aiSettings.model},
        [provider]:{endpoint,model} };
      if (provider === 'llamacpp') next.provider = provider;
      write('storyteller-local',next);
      aiSettings = next;
      cloudChoice = null;
    }
    cancelStoryteller();
    $('storyteller-dialog').close();
    refreshTurnUI();
  } catch (error) { $('storyteller-settings-feedback').textContent = error.message; }
};
async function runStoryteller(_event, researchApproval) {
  const turn = ChronicleTurns.active(host);
  if (sessionMode !== 'local' || !turn || aiRun) return;
  const config = currentAI();
  const action = host.entries.find(entry => entry.id === turn.actionId);
  let receipt = host.entries.find(entry => entry.id === turn.rollId)?.receipt;
  const character = tableSheets().find(sheet => sheet.id === turn.actorId);
  const scope = ChronicleTurns.actionScope(action.text);
  if (scope.blocked && (!receipt || scope.manualDiscipline)) {
    $('storyteller-status').textContent = ChronicleTurns.manualActionMessage(scope);
    return;
  }
  if (!receipt && !scope.blocked && tableArchiveBeat()) return;
  if (!config?.model) return $('storyteller-settings').onclick();
  if (researchApproval && !ChronicleStoryteller.isLocalProvider(config.provider)) {
    $('storyteller-status').textContent = 'Select a local model for research.';
    return;
  }
  const run = new AbortController();
  aiRun = run;
  aiDraft = null;
  aiContextReport = null;
  aiError = '';
  refreshAIStatus();
  $('storyteller-status').textContent = 'Waiting for ' + config.model + '...';
  refreshTurnUI();
  const timeout = setTimeout(() => run.abort(), 180000);
  const started = Date.now();
  const tick = () => {
    const live = aiRun === run && !run.signal.aborted;
    $('storyteller-elapsed').hidden = !live;
    if (!live) return;
    $('storyteller-elapsed').textContent = Math.round((Date.now() - started) / 1000) + ' s of 180 s. Stop AI cancels without changing the turn.';
    setTimeout(tick, 1000);
  };
  tick();
  const isCurrent = () => aiRun === run && !run.signal.aborted && ChronicleTurns.active(host)?.id === turn.id;
  function tableArchiveBeat() {
    try {
      const next = ChronicleTurns.resolveArchiveBeat(host,id(),Date.now());
      if (!next) return false;
      setHost(next);
      aiDraft = null;
      aiContextReport = null;
      showDice(false);
      refreshLocalJournal();
      $('storyteller-status').textContent = '';
    } catch (error) { $('storyteller-status').textContent = error.message; }
    return true;
  }
  try {
    const table = host;
    const scenario = table.scenarioId ? await scenarioGuide(table) : null;
    const guide = scenario?.guide;
    if (!isCurrent()) return;
    const canon = host.canon ? ChronicleCanon.lookup(ChronicleCanon.validate(host.canon),action.text,{forModel:true}) : null;
    const savedCheckpoint = host.canonCheckpoint && ChronicleCanon.checkpoint(host.canonCheckpoint);
    const checkpoint = savedCheckpoint?.commit === (canon?.commit ?? null) ? savedCheckpoint : null;
    const concludePlanned = () => {
      const planned = ChronicleTurns.plannedOutcome(receipt);
      if (table.sceneProtocol !== undefined || !planned) return false;
      let prose = planned.text;
      if (scope.deferredAttack) prose += scenario?.language !== 'en' && /\b(?:ich|wir)\b/i.test(action.text)
        ? '\n\nNur das Anschleichen wurde aufgelöst. Der Angriff bleibt offen.'
        : '\n\nOnly the approach was resolved. The attack remains unresolved.';
      setHost(ChronicleTurns.finish(host,prose,null,id(),Date.now(),'script',true));
      showDice(false);
      refreshLocalJournal();
      $('storyteller-status').textContent = '';
      return true;
    };
    if (concludePlanned()) return;
    let reviewedResearch;
    const rulesQuery = !receipt && !researchApproval && researchedTurn !== turn.id && ChronicleStoryteller.canResearch() &&
      ChronicleStoryteller.isLocalProvider(config.provider) ? ChronicleStoryteller.rulesLookup(action.text) : null;
    if (rulesQuery) {
      // Offer the local book first; nothing is searched until the player approves.
      aiDraft = {turnId:turn.id,proposal:{kind:'research',source:'rules',query:rulesQuery}};
      $('storyteller-status').textContent = 'Rules question. Approve the local rulebook lookup, or discard it to ask the Storyteller directly.';
      return;
    }
    if (researchApproval) {
      $('storyteller-status').textContent = 'Looking up approved sources…';
      const results = await ChronicleStoryteller.research({...researchApproval,signal:run.signal});
      if (!isCurrent()) return;
      const list = $('research-links');
      list.replaceChildren();
      for (const hit of results) {
        const li = document.createElement('li');
        if (hit.url) {
          const a = document.createElement('a');
          Object.assign(a,{href:hit.url,textContent:hit.title,target:'_blank',rel:'noopener noreferrer'});
          li.append(a);
        } else li.textContent = hit.title;
        list.append(li);
      }
      $('research-sources').hidden = results.length === 0;
      if (!results.length) { $('storyteller-status').textContent = 'No matching sources. The turn is still open.'; return; }
      reviewedResearch = {source:researchApproval.source,results};
    }
    const propose = () => ChronicleStoryteller.requestProposal({ allowResearch:ChronicleStoryteller.canResearch() && researchedTurn !== turn.id, reviewedResearch, endpoint:config.endpoint, provider:config.provider, model:config.model, action: action.text, character, canon, checkpoint, archiveScene:ArchiveScene.context(table), sceneState:SceneLog.state(table), sceneNotes:ChronicleTurns.sceneNotes(table), world:ChronicleWorld.storytellerView(table, turn.actorId), portraits:ChroniclePortraits.storytellerView(table.portraits), npcs:ChronicleNpcs.storytellerView(table, Array.isArray(table.sceneNpcs) ? table.sceneNpcs : []), graded:true,
      profile:config.profiles?.[modelProfileKey(config.endpoint ?? defaultStorytellerEndpoint(config.provider),config.model,config.provider)], systemPrompt:config.prompts?.[table.id], scenarioGuide:guide, scenarioId:scenario?.scenarioId, responseLanguage:scenario?.language,
      ...(guide ? { historyLimit: 36 } : {}),
      compaction:contextSettings(config),
      onContext: report => {
        if (isCurrent()) { aiContextReport = {table:table.id,report}; renderContextMeter(); }
      },
      entries: ChronicleTurns.visible(host).filter(entry => entry.turnId !== turn.id && ChronicleTurns.shared(entry)), receipt, signal: run.signal,
      onRetry: reason => {
        if (aiRun === run) $('storyteller-status').textContent = reason === 'length'
          ? 'The model hit its token limit. Retrying once with a larger budget.'
          : reason === 'tool' ? 'The model returned a tool call. Retrying once for plain JSON.'
          : reason === 'continuity' ? 'The reply contradicted the saved scene. Retrying once.'
          : 'The proposal did not match this turn. Retrying once.';
      } });
    let proposal = await propose();
    if (!isCurrent()) return;
    if (proposal.kind === 'research') {
      aiDraft = {turnId:turn.id,proposal};
      $('storyteller-status').textContent = 'The Storyteller asked to look something up. No search has run.';
      return;
    }
    if (reviewedResearch && reviewedResearch.source === 'rules' && ChronicleStoryteller.rulesLookup(action.text)) {
      // A pure rules question closes as a read-only OOC answer, so play can continue without aborting.
      const cited = [...new Set(reviewedResearch.results.map(hit => hit.title))].slice(0,2);
      const prose = proposal.text + (cited.length ? '\n\nSource: ' + cited.join('; ') : '');
      setHost(ChronicleTurns.finish(host,prose,null,id(),Date.now(),'script',true));
      aiDraft = null;
      showDice(false);
      refreshLocalJournal();
      $('storyteller-status').textContent = 'Rules answer saved. The scene, clock and resources are unchanged.';
      return;
    }
    if (reviewedResearch) {
      $('storyteller-status').textContent = 'Research only. The turn is still open.';
      const li = document.createElement('li');
      li.textContent = proposal.text;
      $('research-links').prepend(li);
      $('research-sources').open = true;
      return;
    }
    if (proposal.kind === 'roll') {
      derivePool(character,proposal.attribute,proposal.ability,proposal.difficulty);
      if (!receipt && config.rollMode !== 'ask') {
        receipt = localTurnRoll(proposal,true);
        if (concludePlanned()) return;
        $('storyteller-status').textContent = 'Storyteller check rolled. Waiting for the consequence...';
        proposal = await propose();
        if (!isCurrent()) return;
      }
    }
    if (proposal.kind === 'narrate') {
      const prose = proposal.text + (scope.deferredAttack ? scenario?.language !== 'en' && /\b(?:ich|wir)\b/i.test(action.text) ? '\n\nNur das Anschleichen wurde aufgelöst. Der Angriff bleibt offen.' : '\n\nOnly the approach was resolved. The attack remains unresolved.' : '');
      setHost(ChronicleTurns.finish(host,prose,null,id(),Date.now(),'script',true,ChronicleCanon.evidence(canon,proposal.sourceIds),proposal.sceneEvents,proposal.sceneNote));
      aiDraft = null;
      showDice(false);
      refreshLocalJournal();
      $('storyteller-status').textContent = '';
      return;
    }
    aiDraft = { turnId: turn.id, proposal };
    $('storyteller-status').textContent = 'The Storyteller wants a check. Roll when ready.';
  } catch (error) {
    if (aiRun === run) $('storyteller-status').textContent = aiError = run.signal.aborted ? 'AI request timed out. Any recorded roll stays in the journal.' :
      receipt ? 'The roll is saved. ' + error.message.replace(/ No dice or resources were changed\.$/, '') : error.message;
  } finally {
    clearTimeout(timeout);
    if (aiRun === run) { aiRun = null; refreshTurnUI(); }
  }
}
$('storyteller-ask').onclick = runStoryteller;

let findHits = [], findIndex = -1;
function markFind(query) {
  const needle = query.trim().toLocaleLowerCase();
  findHits = [];
  for (const item of $('journal').children) {
    const hit = Boolean(needle) && String(item.textContent ?? '').toLocaleLowerCase().includes(needle);
    item.toggleAttribute('data-find-hit', hit);
    item.removeAttribute('data-find-current');
    if (hit) findHits.push(item);
  }
}
function runJournalFind(step = 0) {
  const query = $('journal-find-input').value;
  if (!step) { markFind(query); findIndex = findHits.length - 1; }
  else if (findHits.length) {
    findHits[findIndex]?.removeAttribute('data-find-current');
    findIndex = (findIndex + step + findHits.length) % findHits.length;
  }
  const current = findHits[findIndex];
  current?.setAttribute('data-find-current', '');
  current?.scrollIntoView?.({ block: 'center' });
  $('journal-find-count').textContent = !query.trim() ? '' : findHits.length ? (findIndex + 1) + ' of ' + findHits.length : 'No matches';
}
function openJournalFind() {
  $('table-more').hidePopover?.();
  $('journal-find').hidden = false;
  $('journal-find-input').focus();
  $('journal-find-input').select?.();
  runJournalFind();
}
function closeJournalFind(focus = true) {
  $('journal-find').hidden = true;
  $('journal-find-input').value = '';
  markFind('');
  $('journal-find-count').textContent = '';
  if (focus) $('entry').focus?.();
}
$('journal-find-input').addEventListener('input', () => runJournalFind());
$('journal-find-input').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); runJournalFind(event.shiftKey ? 1 : -1); }
  else if (event.key === 'Escape') { event.preventDefault(); closeJournalFind(); }
});
$('journal-find-prev').onclick = () => runJournalFind(-1);
$('journal-find-next').onclick = () => runJournalFind(1);
$('journal-find-close').onclick = () => closeJournalFind();
$('tool-find').onclick = openJournalFind;

function openShortcuts() {
  $('table-more').hidePopover?.();
  if (!$('shortcuts-dialog').open) $('shortcuts-dialog').showModal();
}
$('tool-shortcuts').onclick = openShortcuts;
$('close-shortcuts').onclick = () => $('shortcuts-dialog').close();
const typingTarget = target => Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"]'));
function tableShortcut(event) {
  if (event.defaultPrevented || event.isComposing || quickWheel?.isOpen()) return;
  const atTable = !$('table').hidden && Boolean(host || guest);
  const letter = String(event.key ?? '').toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && letter === 'k' && atTable) { event.preventDefault(); openJournalFind(); return; }
  if (event.ctrlKey || event.metaKey || event.altKey || typingTarget(event.target) || document.querySelector?.('dialog[open]')) return;
  if (event.key === '?') { event.preventDefault(); openShortcuts(); return; }
  if (!atTable) return;
  if (letter === 'r' && !$('tool-dice').hidden) { event.preventDefault(); $('tool-dice').onclick(); }
  else if (letter === 's') { event.preventDefault(); toggleTableSidebar($('table-sidebar').hidden); }
  else if (letter === 'w' && !$('composer').hidden) { event.preventDefault(); $('entry').focus(); }
  else if (letter === 'm' && (host?.rules === 'v20@1' || guest?.world)) { event.preventDefault(); openMaps(); }
  else if (letter === 'q' && quickWheel) { event.preventDefault(); quickWheel.open(); }
}
document.addEventListener?.('keydown', tableShortcut);

// Quick wheel (src/chronicle-wheel.js): hold the middle mouse button at the table and swipe to a section, or
// press Q. Sections: the current character's sheet, dice, sound and music, the people met, the map.
function quickWheelSections() {
  const sections = [];
  const sheetHint = sheet => 'Open ' + sheet.name + '’s sheet';
  if (host) {
    const sheets = tableSheets();
    const current = activeCharacter() ?? sheets.find(sheet => sheet.id === ChronicleTurns.active(host)?.actorId) ?? sheets[0] ?? null;
    if (current || host.rules === 'v20@1') sections.push({
      id: 'sheet', label: current ? current.name : 'Characters', icon: '◉', hint: current ? sheetHint(current) : 'Characters at the table',
      run: () => current ? openSheetEditor(current, true) : $('character-shortcut').onclick(),
      items: sheets.length > 1 ? sheets.map(sheet => ({ label: sheet.name, hint: sheetHint(sheet), pressed: sheet.id === current?.id, run: () => openSheetEditor(sheet, true) })) : []
    });
  } else if (guest?.sheet) {
    const name = guest.sheet.name || guest.character;
    sections.push({
      id: 'sheet', label: name || 'My sheet', icon: '◉', hint: 'Open your sheet', run: () => openSheetEditor(guest.sheet),
      items: name && canEditPortrait(name) ? [{ label: 'Picture and moods', run: () => openPortraits(name) }] : []
    });
  }
  if (!$('tool-dice').hidden) {
    let items = [];
    if (host?.rules === 'v20@1' && tableSheets().length > 1) items = tableSheets().map(sheet => ({ label: sheet.name, hint: 'Roll for ' + sheet.name, run: () => showDice(true, '', sheet.id) }));
    if (!host && guest?.sheet) items = recentRolls(guest.sheet).map(roll => ({
      label: roll.attribute + (roll.ability ? ' + ' + roll.ability : ''), hint: 'Roll ' + roll.attribute + (roll.ability ? ' + ' + roll.ability : '') + ', difficulty ' + roll.difficulty,
      run: () => { openPlayerRoll(roll.attribute, roll.ability); $('player-roll-difficulty').value = String(roll.difficulty); updatePlayerRoll(); }
    }));
    sections.push({ id: 'dice', label: 'Roll', icon: '⚄', hint: 'Open the dice', run: () => $('tool-dice').onclick(), items });
  }
  const sound = ChronicleAudio.settings();
  const playing = ChronicleAudio.nowPlaying();
  const toggle = { label: sound.on ? 'Sound off' : 'Sound on', hint: sound.on ? 'Mute this device' : 'Turn sound on for this device',
    run: () => { ChronicleAudio.configure({ on: !sound.on }); if (!sound.on) ChronicleAudio.unlock(); saveSound(); status(sound.on ? 'Sound is off on this device.' : 'Sound is on.'); } };
  sections.push({
    id: 'sound', label: 'Sound', icon: '♪', hint: playing ? 'Now playing: ' + ChronicleAudio.label(playing) : 'Sound and music',
    run: openSound,
    items: [toggle, ...(host ? [{ id: null, label: 'Silence', mood: 'Fade the music out' }, ...ChronicleAudio.music].map(track => ({
      label: track.label, hint: track.mood, pressed: track.id ? playing === track.id : !playing, run: () => tableCue({ kind: 'music', id: track.id })
    })) : [])]
  });
  if (host?.rules === 'v20@1') {
    // The NPC directory: who is in this scene first, then active NPCs, then people met who have no entry yet.
    const seen = new Set();
    const people = [];
    const add = (name, npc) => { const id = npcKey(name); if (!seen.has(id)) { seen.add(id); people.push({ name, npc: npc ?? ChronicleNpcs.find(host, name), scene: npcNames().some(item => npcKey(item) === id) }); } };
    for (const name of npcNames()) add(name);
    for (const npc of ChronicleNpcs.sorted(host)) if (npc.status === 'active') add(npc.name, npc);
    for (const person of npcIndex(host)) add(person.name);
    sections.push({
      id: 'npcs', label: 'NPCs', icon: '☍', hint: 'NPC directory', run: () => openNpcs(),
      items: people.map(person => ({ label: person.name, pressed: person.scene,
        hint: [person.scene ? 'In this scene' : '', person.npc ? ChronicleNpcs.summary(person.npc) : 'Not in the directory yet'].filter(Boolean).join(' · '),
        run: () => openNpcs(person.name) }))
    });
  }
  if (host?.rules === 'v20@1' || guest?.world) sections.push({ id: 'map', label: 'Map', icon: '⌖', hint: 'Open the map', run: openMaps, items: [] });
  return sections;
}
const quickWheel = (typeof ChronicleWheel === 'undefined' ? null : ChronicleWheel.mount({
  sections: quickWheelSections,
  canOpen: () => !$('table').hidden && Boolean(host || guest?.admitted) && !document.querySelector('dialog[open]')
})) ?? null;

// Story so far: a recap written by the Storyteller model from the public journal, kept in this browser.
const recapKey = tableId => 'recap:' + tableId;
function readRecap(table) {
  try {
    const recap = read(recapKey(table.id));
    return recap && typeof recap.text === 'string' && recap.text.length <= 4000 && Number.isFinite(recap.at) ? recap : null;
  } catch { return null; }
}
const shortDate = at => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function showRecap() {
  if (!host) return;
  $('table-more').hidePopover?.();
  $('recap-offer').hidden = true;
  const saved = readRecap(host);
  const newer = saved ? host.entries.filter(entry => Number.isFinite(entry.at) && entry.at > saved.at).length : 0;
  $('recap-text').replaceChildren(...(saved ? saved.text.split(/\n\s*\n/u).map(part => element('p', part.trim()))
    : [element('p', 'No recap yet. The AI Storyteller can write one from the public journal.', 'muted')]));
  $('recap-meta').textContent = saved ? 'Written ' + shortDate(saved.at) + (newer ? ' · ' + newer + (newer === 1 ? ' newer entry' : ' newer entries') : ' · up to date') : '';
  $('recap-refresh').textContent = saved ? 'Update recap' : 'Write recap';
  $('recap-refresh').hidden = sessionMode !== 'local' || host.rules !== 'v20@1';
  $('recap-status').textContent = '';
  if (!$('recap-dialog').open) $('recap-dialog').showModal();
}
let recapRun = null;
$('recap-refresh').onclick = async () => {
  if (!host || recapRun) return;
  const config = currentAI();
  if (!config?.model) { $('recap-status').textContent = 'Choose a model under More > AI settings first.'; return; }
  const table = host, run = new AbortController();
  recapRun = run;
  $('recap-refresh').disabled = true;
  $('recap-status').textContent = 'Reading the journal…';
  const timeout = setTimeout(() => run.abort(), 180000);
  try {
    const saved = readRecap(table);
    const visible = ChronicleTurns.visible(table);
    // An update reads the earlier recap and what came after it, plus a little overlap for continuity.
    const start = saved ? Math.max(0, visible.findIndex(entry => Number.isFinite(entry.at) && entry.at > saved.at) - 4) : 0;
    const entries = saved && start >= 0 ? visible.slice(start) : visible;
    const scenario = table.scenarioId ? await scenarioGuide(table).catch(() => null) : null;
    const text = await ChronicleStoryteller.summarizeStory({ endpoint: config.endpoint, provider: config.provider, model: config.model,
      character: activeCharacter(), entries, previous: saved?.text, scenarioGuide: scenario?.guide, signal: run.signal });
    if (host?.id !== table.id) throw Error('The chronicle changed while the recap was written. Nothing was saved.');
    write(recapKey(table.id), { text, at: Date.now() });
    showRecap();
    $('recap-status').textContent = 'Recap updated.';
  } catch (error) {
    if (recapRun === run) $('recap-status').textContent = run.signal.aborted ? 'The recap was stopped. Nothing was saved.' : error.message;
  } finally {
    clearTimeout(timeout);
    if (recapRun === run) recapRun = null;
    $('recap-refresh').disabled = false;
  }
};
$('recap-dialog').addEventListener('close', () => recapRun?.abort());
$('close-recap').onclick = () => $('recap-dialog').close();
$('tool-recap').onclick = $('recap-open').onclick = showRecap;

// In-world clock, calendar and money. The Storyteller (or the solo player) changes them; co-op players see
// the clock, public calendar entries, their own money and the party funds.
const World = ChronicleWorld;
const worldPeers = () => [...peers].filter(peer => peer.features && peer.seat && !peer.closed && !peer.closing);
function worldFor(seatId) {
  const seat = host?.seats.find(item => item.id === seatId);
  const view = World.publicView(host, seatSheet(seat)?.id);
  // Keep the packet within the pairing transport: nearest open entries first, then trim notes.
  view.calendar = view.calendar.filter(event => !event.done).slice(0, 20);
  while (JSON.stringify(view).length > limits.packet - 1500 && view.calendar.length) view.calendar.pop();
  // A big map loses its notes first, then the places farthest from the character.
  if (view.map && JSON.stringify(view).length > limits.packet - 1500) view.map.places = view.map.places.map(place => ({ ...place, note: '' }));
  while (view.map && JSON.stringify(view).length > limits.packet - 1500 && view.map.places.length > 1) {
    const here = view.map.places.find(place => place.id === view.map.here) ?? view.map.places[0];
    const far = view.map.places.reduce((a, b) => b.id !== here.id && Math.hypot(b.x - here.x, b.y - here.y) >= Math.hypot(a.x - here.x, a.y - here.y) ? b : a, here);
    view.map.places = view.map.places.filter(place => place.id !== far.id);
    view.map.routes = view.map.routes.filter(route => route.a !== far.id && route.b !== far.id);
  }
  return view;
}
function broadcastWorld() {
  if (!host) return;
  for (const peer of worldPeers()) send(peer, { type: 'world', world: worldFor(peer.seat) });
}
// What this screen shows: the table itself, or the last view the Storyteller sent a guest.
function worldView() {
  if (host) {
    const actor = activeCharacter();
    return { ...World.publicView(host, sessionMode === 'local' ? actor?.id : null), calendar: World.agenda(host, { secret: true }), host: true };
  }
  return guest?.world ? { ...guest.world, host: false } : null;
}
const worldMoney = (view, cents) => {
  const symbol = view.currency || '$';
  const table = { world: { currency: symbol } };
  return World.formatMoney(table, cents);
};
const worldAmount = (view, item, cents) => item?.kind === 'count' ?
  World.formatAmount({ world: { accounts: [{ id: 'x', owner: 'party', name: 'x', kind: 'count', unit: item.unit }] } }, 'x', cents) : worldMoney(view, cents);
function relative(minutes) {
  if (minutes == null) return '';
  return minutes === 0 ? 'now' : minutes > 0 ? 'in ' + World.duration(minutes) : World.duration(-minutes) + ' ago';
}
function refreshWorld() {
  const view = worldView();
  const v20 = (host?.rules ?? '') === 'v20@1' || Boolean(guest?.world);
  const card = $('world-card');
  const hasPhone = Boolean(view?.phone?.own || view?.phone?.contacts?.length || view?.map);
  const hasAnything = view && (view.now || view.calendar.length || view.accounts.length || view.items?.length || hasPhone);
  card.hidden = !v20 || (!view?.host && !hasAnything);
  $('tool-world').hidden = !v20 || (!host && !guest?.world);
  $('tool-calendar').hidden = $('tool-world').hidden;
  $('tool-money').hidden = $('tool-world').hidden;
  $('tool-inventory').hidden = $('tool-world').hidden;
  // The Storyteller bar has Phone and Health for the host; the menu keeps them only for players.
  // Players get the phone next to Characters: guests once they have one, and in solo play always,
  // since the person at the screen plays the characters too. The co-op Storyteller uses the bar.
  $('player-phone').hidden = !v20 || (host ? sessionMode !== 'local' : !hasPhone);
  $('tool-phone').hidden = true;
  $('tool-health').hidden = true;
  renderStBar();
  renderCombatBar();
  $('phone-open').hidden = Boolean(view?.host) || !hasPhone;
  if ($('phone-dialog').open) renderPhone();
  if (card.hidden || !view) return;
  $('world-now').textContent = view.now ? World.shortWhen(view.now, true) : view.host ? 'Not set yet' : 'Not set';
  $('world-phase').textContent = view.now ? (World.phase(view.now) === 'night' ? 'Night' : 'Day') : '';
  $('world-phase').dataset.phase = view.now ? World.phase(view.now) : '';
  const here = view.now ? World.toMinutes(view.now) : null;
  const next = view.calendar.filter(event => !event.done && (here == null || World.toMinutes(event.at) >= here))[0];
  const late = here == null ? [] : view.calendar.filter(event => !event.done && World.toMinutes(event.at) < here);
  // Time, calendar and money are three separate blocks; each opens its own page.
  $('world-calendar-block').hidden = !view.host && !view.calendar.length;
  $('world-next').textContent = late.length ? 'Passed: ' + late.map(event => event.title).join(', ') :
    next ? next.title + (here == null ? ' · ' + World.shortWhen(next.at) : ' · ' + relative(World.toMinutes(next.at) - here)) : 'Nothing planned';
  $('world-next').toggleAttribute('data-late', late.length > 0);
  $('world-quick').hidden = !view.host || !view.now;
  const money = $('world-money');
  // One net worth per owner who has anything booked; the details are one click away.
  const parts = financeOwners(view).map(owner => ({ owner, lines: financeLines(view, owner.id) }))
    .filter(({ lines }) => lines.some(item => item.balance != null)).map(({ owner, lines }) => {
      const net = financeTotals(lines).net;
      const row = element('span', '', 'world-money-row' + (net < 0 ? ' world-owed' : ''));
      row.append(element('span', owner.name), element('strong', worldMoney(view, net)));
      return row;
    });
  money.replaceChildren(...(parts.length ? parts : [element('span', 'Nothing booked yet', 'world-next')]));
  $('world-money-block').hidden = !view.host && !view.accounts.length;
  // Inventory: how many things each owner carries.
  const carried = inventoryOwners(view).map(owner => [owner.name, inventoryLines(view, owner.id).length]).filter(([, count]) => count);
  $('world-inventory').textContent = carried.length ? carried.map(([name, count]) => name + ' ' + count).join(' · ') : 'Nothing carried';
  $('world-inventory-block').hidden = !view.host && !view.items?.length;
  if ($('world-dialog').open) renderWorldDialog();
}
let worldTab = 'clock';
let worldPick = 'party';
const worldTitles = { clock: 'Time', calendar: 'Calendar', money: 'Finances', inventory: 'Inventory' };
let invOwner = null;
// The same owners as Finances; a player always sees their own pack and the group's.
function inventoryOwners(view) {
  if (view.host) return financeOwners(view);
  const items = view.items ?? [];
  const named = owner => items.find(item => item.owner === owner)?.ownerName ?? view.accounts.find(item => item.owner === owner)?.ownerName;
  return [{ id: 'own', name: named('own') ?? 'You' }, { id: 'party', name: named('party') ?? 'Coterie' }];
}
function inventoryLines(view, owner) {
  return view.host ? World.itemsOf(host, owner) : (view.items ?? []).filter(item => item.owner === owner);
}
function renderInventory(view) {
  const owners = inventoryOwners(view);
  if (!owners.some(owner => owner.id === invOwner)) invOwner = (owners.find(owner => owner.id === (view.host ? (sessionMode === 'local' && activeCharacter()?.id) || 'party' : 'own')) ?? owners[0])?.id ?? null;
  $('inv-owners').replaceChildren(...owners.map(owner => {
    const tab = playerButton(owner.name + (inventoryLines(view, owner.id).length ? ' · ' + inventoryLines(view, owner.id).length : ''), () => { invOwner = owner.id; $('world-feedback').textContent = ''; renderWorldDialog(); }, 'fin-owner');
    tab.setAttribute('aria-pressed', String(owner.id === invOwner));
    return tab;
  }));
  $('inv-owners').hidden = owners.length < 2;
  const ownerName = owners.find(owner => owner.id === invOwner)?.name ?? '';
  const lines = inventoryLines(view, invOwner);
  $('inv-list').replaceChildren(...lines.map(item => {
    const row = element('div', '', 'world-line fin-line inv-line');
    const name = element('span', '', 'inv-name');
    name.append(element('span', item.name));
    if (item.note) name.append(element('small', item.note, 'inv-note'));
    row.append(name);
    if (!view.host) { row.append(element('strong', '×' + item.qty, 'inv-qty')); return row; }
    const tools = element('span', '', 'inv-tools');
    const less = playerButton('−', () => changeWorld(table => World.setQuantity(table, item.id, item.qty - 1)), 'ghost small inv-step');
    less.setAttribute('aria-label', (item.qty > 1 ? 'One less ' : 'Remove ') + item.name);
    const more = playerButton('+', () => changeWorld(table => World.setQuantity(table, item.id, item.qty + 1)), 'ghost small inv-step');
    more.setAttribute('aria-label', 'One more ' + item.name);
    const give = document.createElement('select');
    give.className = 'inv-give';
    give.setAttribute('aria-label', 'Give ' + item.name + ' to');
    give.append(new Option('Give to…', ''), ...owners.filter(owner => owner.id !== invOwner).map(owner => new Option(owner.name, owner.id)));
    give.onchange = () => { if (give.value) changeWorld(table => World.updateItem(table, item.id, { owner: give.value })); };
    const drop = playerButton('×', () => changeWorld(table => World.removeItem(table, item.id)), 'ghost small inv-step');
    drop.setAttribute('aria-label', 'Remove ' + item.name);
    tools.append(less, element('strong', String(item.qty), 'inv-qty'), more, give, drop);
    row.append(tools);
    return row;
  }));
  $('inv-empty').textContent = lines.length ? '' : view.host ? ownerName + ' carries nothing yet.' : 'Nothing here yet.';
  $('inv-add-heading').textContent = 'Add an item for ' + ownerName;
}
let finOwner = null;
// Whose finances can be shown: the Storyteller sees the group and every character, a player their own and the group's.
function financeOwners(view) {
  if (view.host) return [{ id: 'party', name: World.groupName(host) }, ...tableSheets().map(sheet => ({ id: sheet.id, name: sheet.name || 'Unnamed character' }))];
  return ['own', 'party'].filter(owner => view.accounts.some(item => item.owner === owner))
    .map(owner => ({ id: owner, name: view.accounts.find(item => item.owner === owner)?.ownerName ?? (owner === 'own' ? 'You' : 'Coterie') }));
}
function financeLines(view, owner) {
  if (view.host) return World.allAccounts(host).filter(item => item.owner === owner).map(item => ({ ...item, balance: World.balance(host, item.id) }));
  return view.accounts.filter(item => item.owner === owner);
}
function financeTotals(lines) {
  const money = lines.filter(item => item.kind !== 'count').map(item => item.balance ?? 0);
  const assets = money.filter(value => value > 0).reduce((sum, value) => sum + value, 0);
  const debts = money.filter(value => value < 0).reduce((sum, value) => sum + value, 0);
  return { assets, debts, net: assets + debts };
}
const financeMode = () => [...(document.querySelectorAll?.('input[name="fin-mode"]') ?? [])].find(input => input.checked)?.value ?? 'set';
function openWorld(tab = worldTab) {
  $('table-more').hidePopover?.();
  worldTab = worldTitles[tab] ? tab : 'clock';
  $('world-feedback').textContent = '';
  renderWorldDialog();
  if (!$('world-dialog').open) $('world-dialog').showModal();
}
const toInput = when => when ? when : '';
function worldAccounts() {
  return World.allAccounts(host).map(item => [item.id, World.accountName(host, item.id)]);
}
function renderWorldDialog() {
  const view = worldView();
  if (!view) return;
  $('world-title').textContent = worldTitles[worldTab];
  for (const tab of ['clock', 'calendar', 'money', 'inventory']) $('world-pane-' + tab).hidden = tab !== worldTab;
  renderInventory(view);
  for (const node of $('world-dialog').querySelectorAll?.('[data-host-only]') ?? []) node.hidden = !view.host;
  // Clock
  $('world-clock-now').textContent = view.now ? World.longWhen(view.now) : 'The in-world date and time are not set yet.';
  $('world-clock-hint').textContent = !view.now ? (view.host ? 'Set when the story starts. Then let time pass as the story moves on.' : 'The Storyteller has not set the date yet.') :
    World.phase(view.now) === 'night' ? 'Night: between dusk (18:00) and dawn (06:00).' : 'Day: between dawn (06:00) and dusk (18:00).';
  $('world-advance').hidden = !view.host || !view.now;
  $('world-set-heading').textContent = view.now ? 'Jump to a date and time' : 'Set the date and time';
  if (view.host && document.activeElement !== $('world-set-when')) $('world-set-when').value = toInput(view.now);
  const log = $('world-clock-log');
  log.replaceChildren();
  const history = host ? World.clockLog(host).slice(-12).reverse() : [];
  for (const item of history) {
    const minutes = item.from ? World.toMinutes(item.to) - World.toMinutes(item.from) : null;
    log.append(element('li', (item.kind === 'set' || minutes == null ? 'Set to ' : (minutes >= 0 ? '+' : '') + World.duration(minutes) + ' → ') + World.shortWhen(item.to, true) + (item.note ? ' · ' + item.note : '')));
  }
  log.hidden = !history.length;
  log.previousElementSibling.hidden = !history.length;
  $('world-clock-undo').hidden = !view.host || !history.length;
  // Calendar
  if (view.host && !$('world-event-when').value) $('world-event-when').value = toInput(view.now);
  const here = view.now ? World.toMinutes(view.now) : null;
  const agenda = $('world-agenda');
  agenda.replaceChildren();
  for (const event of view.calendar) {
    const minutes = here == null ? null : World.toMinutes(event.at) - here;
    const state = event.done ? 'done' : minutes == null ? 'open' : minutes < 0 ? 'overdue' : 'upcoming';
    const row = element('li', '', 'world-event');
    row.dataset.state = state;
    const when = element('span', World.shortWhen(event.at, true), 'world-event-when');
    const what = element('div', '', 'world-event-body');
    what.append(element('strong', event.title));
    const meta = [event.done ? 'Done' : relative(minutes), event.hidden ? 'Storyteller only' : ''].filter(Boolean).join(' · ');
    if (meta) what.append(element('small', meta));
    if (event.note) what.append(element('p', event.note));
    row.append(when, what);
    if (view.host) {
      const tools = element('div', '', 'world-event-tools');
      tools.append(playerButton(event.done ? 'Reopen' : 'Done', () => changeWorld(table => World.updateEvent(table, event.id, { done: !event.done })), 'ghost small'),
        playerButton('Remove', () => changeWorld(table => World.removeEvent(table, event.id)), 'ghost small'));
      tools.lastChild.setAttribute('aria-label', 'Remove ' + event.title);
      row.append(tools);
    }
    agenda.append(row);
  }
  $('world-agenda-empty').hidden = view.calendar.length > 0;
  // Finances: one owner at a time, like a banking app. The net worth is money minus debts.
  const owners = financeOwners(view);
  if (!owners.some(owner => owner.id === finOwner)) finOwner = (owners.find(owner => owner.id === (view.host ? (sessionMode === 'local' && activeCharacter()?.id) || 'party' : 'own')) ?? owners[0])?.id ?? null;
  $('fin-owners').replaceChildren(...owners.map(owner => {
    const tab = playerButton(owner.name, () => { finOwner = owner.id; worldPick = null; $('world-feedback').textContent = ''; $('fin-rename-row').hidden = true; renderWorldDialog(); }, 'fin-owner');
    tab.setAttribute('aria-pressed', String(owner.id === finOwner));
    return tab;
  }));
  $('fin-owners').hidden = owners.length < 2;
  const shown = financeLines(view, finOwner);
  if (view.host && !shown.some(item => item.id === worldPick)) worldPick = shown[0]?.id ?? null;
  const totals = financeTotals(shown);
  $('fin-owner-name').textContent = owners.find(owner => owner.id === finOwner)?.name ?? '';
  $('fin-net').textContent = worldMoney(view, totals.net);
  $('fin-net').toggleAttribute('data-owed', totals.net < 0);
  $('fin-split').textContent = totals.debts ? 'Assets ' + worldMoney(view, totals.assets) + ' · Debts ' + worldMoney(view, totals.debts) : shown.length ? '' : view.host ? 'Add a resource below, like Loose cash or a Bank account.' : 'Nothing has been booked for you yet.';
  $('world-balances').replaceChildren(...shown.map(item => {
    const amount = item.balance == null ? (item.kind === 'debt' ? 'Nothing owed' : '—') : worldAmount(view, item, item.balance);
    const row = view.host ? document.createElement('button') : element('div', '');
    row.className = 'world-line fin-line' + (item.balance == null ? ' world-empty' : item.balance < 0 ? ' world-owed' : '');
    if (view.host) {
      row.type = 'button';
      row.setAttribute('aria-pressed', String(item.id === worldPick));
      row.onclick = () => { worldPick = item.id; $('world-feedback').textContent = ''; $('fin-rename-row').hidden = true; renderWorldDialog(); $('world-book-amount').focus?.(); };
    }
    const name = element('span', item.name, 'world-line-name');
    if (item.kind !== 'money') name.append(element('small', item.kind === 'debt' ? 'Debt' : item.unit, 'world-kind'));
    row.append(name, element('strong', amount));
    return row;
  }));
  if (view.host) {
    $('world-currency-symbol').value = document.activeElement === $('world-currency-symbol') ? $('world-currency-symbol').value : view.currency;
    const picked = worldPick ? World.account(host, worldPick) : null;
    $('world-book').hidden = !picked;
    $('world-book-heading').textContent = picked?.name ?? '';
    const debt = picked?.kind === 'debt';
    const setting = financeMode() === 'set';
    $('fin-mode-set').textContent = debt ? 'Set what is owed' : 'Set balance';
    $('fin-mode-change').textContent = debt ? 'Borrow or repay' : 'Add or spend';
    $('world-book-label').textContent = setting ? (debt ? 'Owed now' : 'New balance') : 'Change';
    $('world-book-amount').placeholder = setting ? (debt ? 'e.g. 24000' : 'e.g. 180') : (debt ? '-500 borrows, +200 repays' : '+100 or -12.50');
    $('world-remove-line').hidden = !(picked && picked.id !== picked.owner && World.balance(host, picked.id) == null);
    $('world-account-heading').textContent = 'Add a resource for ' + ($('fin-owner-name').textContent || 'the ' + World.groupName(host).toLowerCase());
  }
  const moneyLog = $('world-money-log');
  moneyLog.replaceChildren();
  const account = view.host ? worldPick : null;
  const bookedIn = view.host && account ? World.account(host, account) : null;
  const items = view.host ? (account ? World.history(host, account, 15).map(row => ({ ...row, item: bookedIn })) : []) : shown.flatMap(item => (item.recent ?? []).map(row => ({ ...row, name: item.name, item }))).sort((a, b) => b.at - a.at).slice(0, 15);
  $('world-history-heading').textContent = view.host && bookedIn ? 'Recent activity: ' + bookedIn.name : 'Recent activity';
  for (const item of items) {
    const row = element('li', '', item.amount < 0 ? 'world-minus' : 'world-plus');
    row.append(element('strong', (item.amount > 0 ? '+' : '') + worldAmount(view, item.item, item.amount)), element('span', [item.name, item.note].filter(Boolean).join(' · ')));
    moneyLog.append(row);
  }
  if (view.host && items.length) {
    const undo = playerButton('Undo latest', () => changeWorld(table => World.undoMoney(table, account, Date.now())), 'ghost small');
    undo.setAttribute('aria-label', 'Undo the latest booking of ' + World.accountName(host, account));
    const row = element('li', '', 'world-log-tools');
    row.append(undo);
    moneyLog.append(row);
  }
  if (!items.length) moneyLog.append(element('li', 'Nothing yet.', 'hint'));
}
// Applies one world change, notes it in the journal if asked, refreshes this screen and tells the players.
function changeWorld(change, journalText = '', { journal = false } = {}) {
  try {
    if (!host) throw Error('Only the Storyteller can change this.');
    let next = change(host);
    if (journalText && (journal || $('world-journal').checked)) {
      const entry = { id: id(), kind: 'narration', style: 'time', author: 'Clock', text: journalText, audience: '' };
      const log = World.clockLog(next);
      if (log.length) next = { ...next, world: { ...next.world, clock: { ...next.world.clock, log: [...log.slice(0, -1), { ...log.at(-1), entryId: entry.id }] } } };
      setHost(next);
      commit(entry);
    } else setHost(next);
    $('world-feedback').textContent = '';
    refreshWorld();
    refreshActiveCharacter();
    broadcastWorld();
    return true;
  } catch (error) {
    $('world-feedback').textContent = error.message;
    if (!$('world-dialog').open) status(error.message);
    return false;
  }
}
// "Two hours pass. It is now Friday, 12 March 1999, 23:40. Reached: Ship leaves."
function clockLine(before, after, note) {
  const minutes = before ? World.toMinutes(after.now) - World.toMinutes(before) : null;
  const reached = World.reached(after.table, before, after.now);
  return [minutes != null && minutes > 0 ? World.duration(minutes) + ' later.' : 'The date is set.', 'It is now ' + World.longWhen(after.now) + '.',
    note ? note.endsWith('.') ? note : note + '.' : '', reached.length ? 'Reached: ' + reached.map(event => event.title).join(', ') + '.' : ''].filter(Boolean).join(' ');
}
// The journal line needs the new time, so advancing builds the change first and then applies it.
function moveClock(build, note = '') {
  if (!host) return;
  const before = World.now(host);
  let next;
  try { next = build(host); } catch (error) { $('world-feedback').textContent = error.message; if (!$('world-dialog').open) status(error.message); return; }
  changeWorld(() => next, clockLine(before, { now: World.now(next), table: next }, note));
}
const clockAdvance = (minutes, note = '') => moveClock(table => World.advanceClock(table, minutes, note, id(), Date.now()), note);
const clockUntil = hhmm => { try { clockAdvance(World.untilTimeOfDay(host, hhmm), hhmm === '18:00' ? 'Dusk' : hhmm === '06:00' ? 'Dawn' : ''); } catch (error) { $('world-feedback').textContent = error.message; } };
document.addEventListener?.('click', event => {
  const button = event.target?.closest?.('[data-advance],[data-until]');
  if (!button || !host) return;
  if (button.dataset.advance) clockAdvance(Number(button.dataset.advance));
  else clockUntil(button.dataset.until);
});
$('world-time-open').onclick = () => openWorld('clock');
$('world-calendar-open').onclick = () => openWorld('calendar');
$('world-money-open').onclick = () => openWorld('money');
$('tool-world').onclick = () => openWorld('clock');
$('tool-calendar').onclick = () => openWorld('calendar');
$('tool-money').onclick = () => openWorld('money');
$('tool-inventory').onclick = () => openWorld('inventory');
$('world-inventory-open').onclick = () => openWorld('inventory');
$('inv-add').addEventListener('submit', event => {
  event.preventDefault();
  const ok = changeWorld(table => World.addItem(table, { owner: invOwner ?? 'party', name: $('inv-name').value, qty: $('inv-qty').value, note: $('inv-note').value }, id()));
  if (ok) { $('inv-name').value = ''; $('inv-qty').value = ''; $('inv-note').value = ''; $('inv-name').focus?.(); }
});
$('world-set').addEventListener('submit', event => {
  event.preventDefault();
  moveClock(table => World.setClock(table, $('world-set-when').value, '', id(), Date.now()));
});
$('world-clock-undo').onclick = () => {
  if (!host) return;
  const last = World.clockLog(host).at(-1);
  if (changeWorld(table => World.undoClock(table)) && last?.entryId) deleteEntry(last.entryId);
};
$('world-event').addEventListener('submit', event => {
  event.preventDefault();
  const ok = changeWorld(table => World.addEvent(table, { at: $('world-event-when').value, title: $('world-event-title').value, note: '', hidden: $('world-event-secret').checked }, id()));
  if (ok) { $('world-event-title').value = ''; $('world-event-secret').checked = false; }
});
$('world-book').addEventListener('submit', event => {
  event.preventDefault();
  const ok = changeWorld(table => financeMode() === 'set' ? World.setBalance(table, worldPick, $('world-book-amount').value, $('world-book-note').value, id(), Date.now()) :
    World.book(table, worldPick, $('world-book-amount').value, $('world-book-note').value, id(), Date.now()));
  if (ok) { $('world-book-amount').value = ''; $('world-book-note').value = ''; }
});
$('world-remove-line').onclick = () => { if (changeWorld(table => World.removeAccount(table, worldPick))) { worldPick = null; renderWorldDialog(); } };
for (const input of document.querySelectorAll?.('input[name="fin-mode"]') ?? []) input.onchange = () => renderWorldDialog();
$('fin-rename').onclick = () => {
  const row = $('fin-rename-row');
  row.hidden = !row.hidden;
  if (!row.hidden) { $('fin-rename-name').value = World.account(host, worldPick)?.name ?? ''; $('fin-rename-name').focus?.(); }
};
$('fin-rename-save').onclick = () => { if (changeWorld(table => World.renameAccount(table, worldPick, $('fin-rename-name').value))) $('fin-rename-row').hidden = true; };
$('world-account').addEventListener('submit', event => {
  event.preventDefault();
  const owner = finOwner ?? 'party';
  const kind = [...(document.querySelectorAll?.('input[name="world-account-kind"]') ?? [])].find(input => input.checked)?.value ?? 'money';
  const resourceId = id();
  const start = $('world-account-start').value.trim();
  const ok = changeWorld(table => {
    const added = World.addAccount(table, { owner, name: $('world-account-name').value, kind, unit: '' }, resourceId);
    return start && Number(start.replace(',', '.')) !== 0 ? World.setBalance(added, resourceId, start, '', id(), Date.now()) : added;
  });
  if (ok) { $('world-account-name').value = ''; $('world-account-start').value = ''; worldPick = resourceId; renderWorldDialog(); }
});
$('world-currency').addEventListener('submit', event => {
  event.preventDefault();
  changeWorld(table => World.setCurrency(table, $('world-currency-symbol').value));
});
// A guest keeps only a checked copy of what the Storyteller sent.
function readGuestWorld(input) {
  const when = value => { try { return typeof value === 'string' && World.normalizeWhen(value) === value ? value : null; } catch { return null; } };
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const cents = value => Number.isInteger(value) && Math.abs(value) <= World.limits.maxCents ? value : null;
  if (!input || typeof input !== 'object') return null;
  return {
    now: when(input.now),
    currency: text(input.currency, 6) || '$',
    calendar: (Array.isArray(input.calendar) ? input.calendar : []).slice(0, 40).filter(event => when(event?.at) && text(event?.title, 80))
      .map(event => ({ id: text(event.id, 80), at: event.at, title: text(event.title, 80), note: text(event.note, 160), done: event.done === true, hidden: false })),
    accounts: (Array.isArray(input.accounts) ? input.accounts : []).slice(0, 26).filter(item => text(item?.name, 40) && cents(item?.balance) != null)
      .map(item => ({ id: text(item.id, 80), owner: item.owner === 'party' ? 'party' : 'own', ownerName: text(item.ownerName, 60) || null, name: text(item.name, 40), kind: ['money', 'debt', 'count'].includes(item.kind) ? item.kind : 'money',
        unit: item.kind === 'count' ? text(item.unit, 24) : '', balance: item.balance,
        recent: (Array.isArray(item.recent) ? item.recent : []).slice(0, 8).filter(row => cents(row?.amount) && Number.isFinite(row?.at)).map(row => ({ amount: row.amount, note: text(row.note, 160), at: row.at })) })),
    items: (Array.isArray(input.items) ? input.items : []).slice(0, 120).filter(item => text(item?.name, 60) && Number.isInteger(item?.qty) && item.qty >= 1 && item.qty <= World.limits.maxQuantity)
      .map(item => ({ id: text(item.id, 80), owner: item.owner === 'party' ? 'party' : 'own', ownerName: text(item.ownerName, 60) || null, name: text(item.name, 60), qty: item.qty, note: text(item.note, 120) })),
    phone: {
      own: World.fictional(input.phone?.own) ? input.phone.own : null,
      contacts: (Array.isArray(input.phone?.contacts) ? input.phone.contacts : []).slice(0, World.limits.contacts)
        .filter(item => text(item?.name, 48) && World.fictional(item?.number)).map(item => ({ id: text(item.id, 80), name: text(item.name, 48), number: item.number }))
    }
  };
}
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
  if (host) return sessionMode === 'local' ? activeCharacter() ?? null : null;
  return guest?.sheet ?? null;
}
function phoneContacts() {
  if (!host) return guest?.world?.phone?.contacts ?? [];
  const owner = phoneOwner();
  return owner ? World.visibleContacts(host, owner.id) : phoneAsPlayer ? [] : World.contacts(host);
}
function phoneEntries() {
  if (host) return (sessionMode === 'local' ? ChronicleTurns.visible(host) : host.entries ?? []).filter(entry => !entry.deleted);
  return [...guestEntries.values()];
}
function phoneMessages(name) {
  const messages = [];
  for (const entry of phoneEntries()) {
    if (entry.kind === 'roll') continue;
    for (const part of phoneLines(entry.text) ?? []) {
      if (part.dir && part.name.toLowerCase() === name.toLowerCase()) messages.push({ ...part, author: entry.kind === 'action' ? entry.author : '', at: entry.at, worldAt: entryWorldTime(entry), entryId: entry.id });
    }
  }
  return messages;
}
// Every character gets a number of their own the first time the Storyteller opens the phone.
function ensurePhoneNumbers() {
  if (!host || host.rules !== 'v20@1') return;
  const missing = tableSheets().filter(sheet => !World.ownNumbers(host)[sheet.id]);
  if (missing.length) changeWorld(table => missing.reduce((next, sheet) => World.ensureOwnNumber(next, sheet.id), table));
}
// The phone opens as the Storyteller (every contact, writing for them too) or as a player, who sees only
// their character's contacts and only ever texts or calls as that character.
let phoneAsPlayer = false;
function openPhone(contactId = null, { asPlayer = false, app = contactId ? 'messages' : phoneApp } = {}) {
  phoneAsPlayer = asPlayer || !host;
  if (app === 'maps' && phoneApp !== 'maps') mapView = null;
  phoneApp = app;
  $('table-more').hidePopover?.();
  if (phoneUnread) { phoneUnread = 0; renderStBar(); }
  ensurePhoneNumbers();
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
  for (const [name, button] of [['messages', $('phone-app-messages')], ['maps', $('phone-app-maps')]]) button.setAttribute('aria-pressed', String(phoneApp === name));
  $('phone-map-view').hidden = phoneApp !== 'maps';
  if (phoneApp === 'maps') { $('phone-list-view').hidden = true; $('phone-thread-view').hidden = true; renderMap(); return; }
  const current = contacts.find(item => item.id === phoneContact);
  if (phoneContact && !current) phoneContact = null;
  $('phone-list-view').hidden = Boolean(current);
  $('phone-thread-view').hidden = !current;
  if (!current) {
    const list = $('phone-contacts');
    list.replaceChildren();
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
    $('phone-empty').hidden = contacts.length > 0;
    $('phone-empty').textContent = isHost ? 'No contacts yet. Add the people the characters can text.' : 'No contacts yet. The Storyteller adds them.';
    if (isHost) {
      const known = $('phone-add-owner');
      const keep = known.value;
      known.replaceChildren();
      option(known, 'all', 'Everyone');
      for (const sheet of tableSheets()) option(known, sheet.id, sheet.name);
      known.value = [...known.options].some(choice => choice.value === keep) ? keep : 'all';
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
// A text from a character is an action: a turn for the AI Storyteller in solo play, a packet to the co-op Storyteller.
function sendPhoneText(text) {
  if (host?.rules === 'v20@1' && sessionMode === 'local') {
    const actor = activeCharacter();
    if (!actor && tableSheets().length > 1) throw Error('Choose who you are playing as next to the composer.');
    setHost(ChronicleTurns.start(host, actor?.id, text, { turn: id(), action: id(), roll: id() }, Date.now()));
    showDice(false);
    refreshLocalJournal();
    if (currentAI()?.automatic !== false && (currentAI()?.model || ArchiveScene.beat(host, text))) void runStoryteller();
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
$('phone-send').addEventListener('submit', event => {
  event.preventDefault();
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
    commit({ id: id(), kind: 'narration', author: 'Storyteller', text, audience: sessionMode === 'local' ? '' : seat?.id ?? '' });
    $('phone-text').value = '';
    $('phone-feedback').textContent = '';
  } catch (error) { $('phone-feedback').textContent = error.message; }
};
$('phone-back').onclick = () => { phoneContact = null; renderPhone(); };
$('phone-app-messages').onclick = () => { phoneApp = 'messages'; $('phone-feedback').textContent = ''; renderPhone(); };
$('phone-app-maps').onclick = () => { phoneApp = 'maps'; $('phone-feedback').textContent = ''; renderPhone(); };

// Maps: the city as places (nodes) and routes (edges with kilometres), in the phone. Players see the places their
// character knows and where they are; the Storyteller sees and edits everything.
const CityMap = ChronicleMap;
const svgNS = 'http://www.w3.org/2000/svg';
let mapSelected = null;
let mapEditing = false;
let mapMode = 'walk';
function openMaps() {
  openPhone(null, { asPlayer: !host || sessionMode === 'local', app: 'maps' });
}
const mapEditor = () => Boolean(host) && !phoneAsPlayer;
// The map this screen may show: all of it for the Storyteller, the character's view for a player.
function mapData() {
  if (host) {
    if (!CityMap.hasMap(host) && !mapEditor()) return null;
    if (mapEditor()) return { places: CityMap.places(host), routes: CityMap.routes(host), at: CityMap.positions(host), here: phoneOwner() ? CityMap.positions(host)[phoneOwner().id] ?? null : null };
    const view = CityMap.publicView(host, phoneOwner()?.id ?? null);
    return view && { ...view, at: {} };
  }
  const view = guest?.world?.map;
  return view ? { ...view, at: {} } : null;
}
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
};
function mapPoint(event) {
  const frame = $('map-svg');
  const matrix = frame.getScreenCTM?.();
  if (!matrix) return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100 };
}
const minutesText = minutes => minutes < 60 ? minutes + ' min' : World.duration(minutes);
function renderMap() {
  const data = mapData();
  const editor = mapEditor();
  const owner = phoneOwner();
  for (const node of $('phone-map-view').querySelectorAll('[data-host-only]')) node.hidden = !editor;
  if (!editor) mapEditing = false;
  $('map-editing').checked = mapEditing;
  $('map-edit-hint').hidden = !mapEditing;
  if (!mapEditing) $('map-add').hidden = true;
  $('map-brooklyn').hidden = !editor || (data?.places ?? []).some(place => place.name === 'Williamsburg');
  $('map-clear').hidden = !editor || !mapEditing || !(data?.places ?? []).length;
  if ($('map-clear').hidden) mapClearArmed(false);
  const places = data?.places ?? [];
  const byId = new Map(places.map(place => [place.id, place]));
  if (mapSelected && !byId.has(mapSelected)) mapSelected = null;
  const here = data?.here ? byId.get(data.here) : null;
  $('map-here').textContent = here ? (owner ? owner.name + ' is at ' : 'You are at ') + here.name : owner ? owner.name + ' is not on the map yet.' : editor ? 'Storyteller view: every place and every character.' : '';
  $('map-here').hidden = !$('map-here').textContent;
  $('map-empty').hidden = places.length > 0;
  $('map-empty').textContent = editor ? 'No places yet. Turn on Edit the map and tap where a place goes, or add the Brooklyn starter map.' : 'No map yet. The Storyteller adds places as you learn about them.';
  const frame = $('map-svg');
  frame.replaceChildren();
  frame.toggleAttribute('data-editing', mapEditing);
  if (!places.length && !mapEditing) { frame.setAttribute('viewBox', '0 0 10 10'); renderMapCard(data, byId); return; }
  // Fit every place, with room for labels; an empty map in edit mode shows a 10 km square. Zoom and pan change mapView.
  const xs = places.map(place => place.x); const ys = places.map(place => place.y);
  let [minX, maxX, minY, maxY] = places.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : [0, 10, 0, 10];
  const fullSpan = Math.max(maxX - minX, maxY - minY, 2);
  const pad = fullSpan * 0.1;
  mapFit = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
  const view = mapBox(mapView ?? mapFit);
  ({ minX, minY } = { minX: view.x, minY: view.y });
  maxX = view.x + view.w; maxY = view.y + view.h;
  frame.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '));
  frame.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const span = Math.max(view.w, view.h);
  const unit = Math.min(view.w, view.h) / 22;
  frame.style.setProperty('--map-unit', String(unit));
  const path = here && mapSelected && mapSelected !== here.id ? CityMap.shortestPath(data, here.id, mapSelected) : null;
  const onPath = new Set(path?.legs.map(route => route.id) ?? []);
  const grid = svg('g', { class: 'map-grid' });
  const step = span > 60 ? 5 : 1;
  for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) grid.append(svg('line', { x1: x, y1: minY, x2: x, y2: maxY, 'stroke-width': unit * (x % 5 ? .04 : .09) }));
  for (let y = Math.ceil(minY / step) * step; y <= maxY; y += step) grid.append(svg('line', { x1: minX, y1: y, x2: maxX, y2: y, 'stroke-width': unit * (y % 5 ? .04 : .09) }));
  frame.append(grid);
  const lines = svg('g', { class: 'map-routes' });
  for (const route of data.routes) {
    const a = byId.get(route.a); const b = byId.get(route.b);
    if (!a || !b) continue;
    const line = svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'stroke-width': unit * (onPath.has(route.id) ? .32 : .16), class: onPath.has(route.id) ? 'map-route on-path' : 'map-route' });
    lines.append(line);
    if (span < 14 || onPath.has(route.id)) {
      const label = svg('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, 'font-size': unit * .62, class: 'map-km', 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
      label.textContent = route.km + ' km';
      lines.append(label);
    }
  }
  frame.append(lines);
  const nodes = svg('g', { class: 'map-places' });
  const crowd = new Map();
  for (const [sheetId, placeId] of Object.entries(data.at ?? {})) crowd.set(placeId, [...(crowd.get(placeId) ?? []), tableSheets().find(sheet => sheet.id === sheetId)?.name ?? '?']);
  for (const place of places) {
    const group = svg('g', { class: 'map-place', 'data-kind': place.kind, tabindex: 0, role: 'button', 'aria-label': place.name + ', ' + CityMap.kinds[place.kind].label + (place.id === here?.id ? ', you are here' : '') });
    if (place.id === mapSelected) group.classList.add('selected');
    if (place.hidden) group.classList.add('secret');
    if (place.id === here?.id || crowd.has(place.id)) group.append(svg('circle', { cx: place.x, cy: place.y, r: unit * 1.25, class: 'map-here-ring' }));
    group.append(svg('circle', { cx: place.x, cy: place.y, r: unit * .78, class: 'map-dot', 'stroke-width': unit * .12 }));
    const icon = svg('text', { x: place.x, y: place.y, 'font-size': unit * .9, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'map-icon' });
    icon.textContent = CityMap.kinds[place.kind].icon;
    const label = svg('text', { x: place.x, y: place.y + unit * 1.55, 'font-size': unit * .78, 'text-anchor': 'middle', 'dominant-baseline': 'hanging', class: 'map-label', 'stroke-width': unit * .22 });
    label.textContent = place.name;
    group.append(icon, label);
    if (crowd.has(place.id)) {
      const who = svg('text', { x: place.x, y: place.y - unit * 1.5, 'font-size': unit * .66, 'text-anchor': 'middle', class: 'map-who', 'stroke-width': unit * .2 });
      who.textContent = crowd.get(place.id).join(', ');
      group.append(who);
    }
    const choose = () => { mapSelected = mapSelected === place.id && !mapEditing ? null : place.id; $('map-add').hidden = true; renderMap(); };
    group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } });
    group.addEventListener('pointerdown', event => {
      event.stopPropagation();
      if (!mapEditing) return;
      // Dragging moves the place; a tap without movement selects it.
      const start = mapPoint(event);
      let moved = null;
      group.setPointerCapture?.(event.pointerId);
      group.onpointermove = move => {
        const point = mapPoint(move);
        if (!point || !start || (!moved && Math.hypot(point.x - start.x, point.y - start.y) < unit * .5)) return;
        moved = point;
        group.setAttribute('transform', 'translate(' + (point.x - place.x) + ' ' + (point.y - place.y) + ')');
      };
      group.onpointerup = () => {
        group.onpointermove = group.onpointerup = null;
        if (moved) { mapSelected = place.id; changeWorld(table => CityMap.updatePlace(table, place.id, { x: moved.x, y: moved.y })); renderMap(); }
        else choose();
      };
    });
    group.addEventListener('click', event => { event.stopPropagation(); if (!mapEditing) choose(); });
    nodes.append(group);
  }
  frame.append(nodes);
  renderMapCard(data, byId, path);
}
// The visible part of the map, in kilometres: centre and size, stretched to the frame's shape.
let mapView = null;
let mapFit = null;
function mapBox(view) {
  const rect = $('map-frame').getBoundingClientRect?.();
  const aspect = rect?.width && rect?.height ? rect.width / rect.height : 1;
  let { w, h } = view;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  return { x: view.x - w / 2, y: view.y - h / 2, w, h };
}
function zoomMap(factor, around = null) {
  if (!mapFit) return;
  const view = mapView ?? mapFit;
  const box = mapBox(view);
  const span = Math.max(box.w, box.h) * factor;
  if (span < 0.4 || span > Math.max(mapFit.w, mapFit.h) * 3) return;
  const focus = around ?? { x: view.x, y: view.y };
  mapView = { x: focus.x + (view.x - focus.x) * factor, y: focus.y + (view.y - focus.y) * factor, w: box.w * factor, h: box.h * factor };
  renderMap();
}
// Empty map: drag or pinch to move and zoom; a tap adds a place in edit mode and clears the selection otherwise.
const mapPointers = new Map();
let mapGesture = null;
$('map-svg').addEventListener('pointerdown', event => {
  if (event.target.closest?.('.map-place')) return;
  mapPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  $('map-svg').setPointerCapture?.(event.pointerId);
  const rect = $('map-svg').getBoundingClientRect();
  const box = mapBox(mapView ?? mapFit ?? { x: 5, y: 5, w: 10, h: 10 });
  mapGesture = { start: [...mapPointers.values()].map(point => ({ ...point })), box, perPixel: Math.max(box.w / rect.width, box.h / rect.height), moved: false, tap: mapPoint(event) };
});
$('map-svg').addEventListener('pointermove', event => {
  if (!mapGesture || !mapPointers.has(event.pointerId)) return;
  mapPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const now = [...mapPointers.values()];
  const { start, box, perPixel } = mapGesture;
  if (now.length !== start.length) { mapGesture = null; return; }
  const centre = list => ({ x: list.reduce((sum, p) => sum + p.x, 0) / list.length, y: list.reduce((sum, p) => sum + p.y, 0) / list.length });
  const a = centre(start); const b = centre(now);
  const spread = list => list.length > 1 ? Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y) : 1;
  const factor = now.length > 1 ? Math.min(4, Math.max(.25, spread(start) / Math.max(1, spread(now)))) : 1;
  if (!mapGesture.moved && Math.hypot(b.x - a.x, b.y - a.y) < 6 && factor === 1) return;
  mapGesture.moved = true;
  const w = box.w * factor; const h = box.h * factor;
  mapView = { x: box.x + box.w / 2 - (b.x - a.x) * perPixel, y: box.y + box.h / 2 - (b.y - a.y) * perPixel, w, h };
  const live = mapBox(mapView);
  $('map-svg').setAttribute('viewBox', [live.x, live.y, live.w, live.h].join(' '));
});
const endMapGesture = event => {
  if (!mapPointers.delete(event.pointerId) || !mapGesture) return;
  const { moved, tap } = mapGesture;
  if (mapPointers.size) return;
  mapGesture = null;
  if (moved) { renderMap(); return; }
  if (mapEditing && tap) {
    mapSelected = null;
    $('map-add-x').value = tap.x;
    $('map-add-y').value = tap.y;
    fillKnown($('map-add-known'), null);
    renderMap();
    $('map-add').hidden = false;
    $('map-add-name').focus();
  } else if (!mapEditing && mapSelected) { mapSelected = null; renderMap(); }
};
$('map-svg').addEventListener('pointerup', endMapGesture);
$('map-svg').addEventListener('pointercancel', event => { mapPointers.delete(event.pointerId); mapGesture = null; });
$('map-svg').addEventListener('wheel', event => { event.preventDefault(); zoomMap(event.deltaY > 0 ? 1.2 : 1 / 1.2, mapPoint(event)); }, { passive: false });
$('map-zoom-in').onclick = () => zoomMap(1 / 1.5);
$('map-zoom-out').onclick = () => zoomMap(1.5);
$('map-zoom-fit').onclick = () => { mapView = null; renderMap(); };
$('map-editing').onchange = () => { mapEditing = $('map-editing').checked; renderMap(); };
$('map-add-cancel').onclick = () => { $('map-add').hidden = true; };
$('map-brooklyn').onclick = () => { if (changeWorld(table => CityMap.loadBrooklyn(table, id))) renderMap(); };
// Clearing the map takes a second tap: the first one only asks.
let mapClearTimer = null;
function mapClearArmed(on) {
  if (mapClearTimer) { clearTimeout(mapClearTimer); mapClearTimer = null; }
  $('map-clear').dataset.armed = on ? 'true' : '';
  $('map-clear').textContent = on ? 'Tap again to remove every place' : 'Clear map';
  if (on && typeof setTimeout === 'function') mapClearTimer = setTimeout(() => mapClearArmed(false), 5000);
}
$('map-clear').onclick = () => {
  if ($('map-clear').dataset.armed !== 'true') return mapClearArmed(true);
  mapClearArmed(false);
  mapSelected = null;
  if (changeWorld(table => CityMap.clear(table))) renderMap();
};
function fillKinds(select, value) {
  select.replaceChildren();
  for (const [key, item] of Object.entries(CityMap.kinds)) option(select, key, item.icon + ' ' + item.label);
  select.value = value;
}
function fillKnown(select, place) {
  select.replaceChildren();
  option(select, 'all', 'Everyone');
  option(select, 'secret', 'Storyteller only');
  for (const sheet of tableSheets()) option(select, sheet.id, 'Only ' + sheet.name);
  select.value = !place || !place.hidden ? 'all' : place.known.length === 1 ? place.known[0] : 'secret';
}
const knownPatch = value => value === 'all' ? { hidden: false, known: [] } : value === 'secret' ? { hidden: true, known: [] } : { hidden: true, known: [value] };
$('map-add').addEventListener('submit', event => {
  event.preventDefault();
  const placeId = id();
  const ok = changeWorld(table => CityMap.addPlace(table, { name: $('map-add-name').value, kind: $('map-add-kind').value, x: Number($('map-add-x').value), y: Number($('map-add-y').value), ...knownPatch($('map-add-known').value) }, placeId));
  if (!ok) { $('phone-feedback').textContent = $('world-feedback').textContent; return; }
  $('map-add-name').value = '';
  $('map-add').hidden = true;
  mapSelected = placeId;
  renderMap();
});
// Applies a map change from the phone and shows its error there.
function mapChange(change) {
  const ok = changeWorld(change);
  $('phone-feedback').textContent = ok ? '' : $('world-feedback').textContent;
  renderMap();
  return ok;
}
// Solo play: the character travels at once, the clock moves on and the journal says so.
function travelTo(placeId, mode) {
  const owner = phoneOwner();
  if (!host || !owner) return;
  let moved;
  try { moved = CityMap.travel(host, [owner.id], placeId, mode); } catch (error) { $('phone-feedback').textContent = error.message; return; }
  const note = owner.name + ' ' + CityMap.modes[mode].verb + ' from ' + moved.from.name + ' to ' + moved.to.name + ' (' + moved.km + ' km' + (moved.path.length > 2 ? ', via ' + moved.path.slice(1, -1).join(', ') : '') + ')';
  const before = World.now(host);
  if (before) {
    const next = World.advanceClock(moved.table, moved.minutes, note, id(), Date.now());
    changeWorld(() => next, clockLine(before, { now: World.now(next), table: next }, note), { journal: true });
  } else changeWorld(() => moved.table, note + ', ' + minutesText(moved.minutes) + '.', { journal: true });
  $('phone-feedback').textContent = '';
  renderMap();
}
// Co-op player: the trip is an action for the Storyteller, written into the message box.
function headTo(place, mode, minutes) {
  const line = 'I head to ' + place.name + ' ' + (mode === 'walk' ? 'on foot' : mode === 'transit' ? 'by subway' : 'by car') + (minutes ? ' (about ' + minutesText(minutes) + ')' : '') + '.';
  $('phone-dialog').close();
  $('entry').value = $('entry').value.trim() ? $('entry').value.trim() + ' ' + line : line;
  $('entry').focus();
}
function renderMapCard(data, byId, path = null) {
  const card = $('map-card');
  card.replaceChildren();
  const place = mapSelected ? byId.get(mapSelected) : null;
  card.hidden = !place;
  if (!place) return;
  const editor = mapEditor();
  const owner = phoneOwner();
  const head = element('div', '', 'map-card-head');
  head.append(element('strong', CityMap.kinds[place.kind].icon + ' ' + place.name), element('small', CityMap.kinds[place.kind].label + (place.hidden ? ' · secret' : '')));
  card.append(head);
  if (place.note && !mapEditing) card.append(element('p', place.note, 'map-note'));
  const here = data.here;
  if (!mapEditing) {
    if (here === place.id) card.append(element('p', (owner ? owner.name + ' is' : 'You are') + ' here.', 'map-note'));
    else if (here && !path) card.append(element('p', 'No known route leads here yet.', 'map-note'));
    else if (path) {
      card.append(element('p', path.km + ' km' + (path.path.length > 2 ? ' via ' + path.path.slice(1, -1).map(item => byId.get(item)?.name).join(', ') : ''), 'map-note'));
      const modes = element('div', '', 'map-modes');
      modes.setAttribute('role', 'radiogroup');
      modes.setAttribute('aria-label', 'How to travel');
      for (const [key, mode] of Object.entries(CityMap.modes)) {
        const chip = playerButton(mode.label + ' · ' + minutesText(CityMap.minutes(path.km, key)), () => { mapMode = key; renderMap(); }, 'phone-chip');
        chip.setAttribute('role', 'radio');
        chip.setAttribute('aria-checked', String(mapMode === key));
        modes.append(chip);
      }
      card.append(modes);
      const minutes = CityMap.minutes(path.km, mapMode);
      if (host && owner) card.append(playerButton('Go there · ' + minutesText(minutes), () => travelTo(place.id, mapMode), 'phone-pill map-go'));
      else if (!host) card.append(playerButton('Head there', () => headTo(place, mapMode, minutes), 'phone-pill map-go'));
    }
  }
  if (!editor) return;
  // The Storyteller's tools for the chosen place: details, who knows it, who is there, its routes.
  if (!mapEditing) { card.append(playerButton('Edit this place', () => { mapEditing = true; renderMap(); }, 'phone-pill ghost-pill')); }
  if (!mapEditing) return;
  const form = element('form', '', 'map-edit');
  const name = Object.assign(document.createElement('input'), { value: place.name, maxLength: 48, required: true });
  const kind = document.createElement('select'); fillKinds(kind, place.kind);
  const known = document.createElement('select'); fillKnown(known, place);
  const note = Object.assign(document.createElement('textarea'), { value: place.note, maxLength: 200, rows: 2, placeholder: 'What the characters know about it' });
  const field = (label, input) => { const row = element('label', label); row.append(input); return row; };
  form.append(field('Name', name), field('Kind', kind), field('Known by', known), field('Note', note), Object.assign(element('button', 'Save', 'phone-pill'), { type: 'submit' }));
  form.onsubmit = event => { event.preventDefault(); mapChange(table => CityMap.updatePlace(table, place.id, { name: name.value, kind: kind.value, note: note.value, ...knownPatch(known.value) })); };
  card.append(form);
  const sheets = tableSheets();
  if (sheets.length) {
    const who = element('div', '', 'map-modes');
    who.append(element('small', 'Here now:'));
    for (const sheet of sheets) {
      const there = CityMap.positions(host)[sheet.id] === place.id;
      const chip = playerButton(sheet.name, () => mapChange(table => CityMap.setPosition(table, sheet.id, there ? null : place.id)), 'phone-chip');
      chip.setAttribute('aria-pressed', String(there));
      who.append(chip);
    }
    card.append(who);
  }
  const list = element('ul', '', 'map-route-list');
  for (const route of CityMap.routes(host).filter(item => item.a === place.id || item.b === place.id)) {
    const other = CityMap.place(host, route.a === place.id ? route.b : route.a);
    const row = element('li', '');
    const km = Object.assign(document.createElement('input'), { value: String(route.km), inputMode: 'decimal', size: 4 });
    km.setAttribute('aria-label', 'Kilometres to ' + other.name);
    km.onchange = () => mapChange(table => CityMap.updateRoute(table, route.id, km.value));
    const remove = playerButton('×', () => mapChange(table => CityMap.removeRoute(table, route.id)), 'map-x');
    remove.setAttribute('aria-label', 'Remove the route to ' + other.name);
    row.append(element('span', '→ ' + other.name), km, element('small', 'km'), remove);
    list.append(row);
  }
  card.append(element('small', 'Routes', 'map-sub'), list);
  const others = CityMap.places(host).filter(item => item.id !== place.id && !CityMap.routeBetween(host, place.id, item.id))
    .sort((a, b) => Math.hypot(a.x - place.x, a.y - place.y) - Math.hypot(b.x - place.x, b.y - place.y));
  if (others.length) {
    const connect = element('form', '', 'map-connect');
    const to = document.createElement('select');
    for (const item of others) option(to, item.id, item.name + ' (' + CityMap.suggestedKm(place, item) + ' km)');
    const km = Object.assign(document.createElement('input'), { placeholder: 'km', inputMode: 'decimal', size: 4 });
    km.setAttribute('aria-label', 'Distance in kilometres (empty: from the map)');
    connect.append(to, km, Object.assign(element('button', 'Connect', 'phone-pill'), { type: 'submit' }));
    connect.onsubmit = event => { event.preventDefault(); mapChange(table => CityMap.addRoute(table, place.id, to.value, km.value.trim() || null, id())); };
    card.append(connect);
  }
  card.append(playerButton('Remove place', () => { if (mapChange(table => CityMap.removePlace(table, place.id))) { mapSelected = null; renderMap(); } }, 'phone-pill danger-pill'));
}
fillKinds($('map-add-kind'), 'other');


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
  if (sessionMode === 'local') { const actor = activeCharacter(); return actor ? [{ sheetId: actor.id, name: actor.name, seatId: '' }] : []; }
  return host.seats.filter(seat => !seat.banned && seatSheet(seat) && callPeer(seat.id) && (contact.owner === 'all' || seat.sheetId === contact.owner))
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
$('phone-call').onclick = () => !host ? startPlayerCall() : phoneAsPlayer ? startSoloCallOut() : startCall();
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
$('phone-region').onchange = () => { if (changeWorld(table => World.setPhoneRegion(table, $('phone-region').value))) renderPhone(); };
$('phone-open').onclick = () => openPhone();
$('tool-phone').onclick = () => openPhone();
// Health: the Storyteller fills and heals each character's seven health boxes. Players see theirs on their
// sheet; the change can be noted in the journal (privately to that player in co-op), where the AI reads it too.
let healthFocus = null;
function openHealth(sheetId = null) {
  if (!host || host.rules !== 'v20@1') return;
  $('table-more').hidePopover?.();
  healthFocus = sheetId;
  $('health-feedback').textContent = '';
  renderHealth();
  if (!$('health-dialog').open) $('health-dialog').showModal();
  if (sheetId) document.getElementById('health-' + sheetId)?.scrollIntoView?.({ block: 'nearest' });
}
function renderHealth() {
  const list = $('health-list');
  list.replaceChildren();
  const sheets = tableSheets();
  for (const sheet of sheets) {
    const state = healthState({ ...sheet, damage: ChronicleSheets.damageOf(sheet) });
    const row = element('li', '', 'health-row');
    row.id = 'health-' + sheet.id;
    if (sheet.id === healthFocus) row.dataset.focus = '';
    const seat = host.seats.find(item => item.sheetId === sheet.id && !item.banned);
    const who = element('div', '', 'health-who');
    who.append(element('strong', sheet.name), element('small', [seat ? seat.name : sessionMode === 'local' ? 'You' : 'No player', healthLabel(state)].join(' · ')));
    if (state.note) who.append(element('small', state.note, 'health-note'));
    const track = healthTrack(state);
    track.classList.add('health-big');
    const tools = element('div', '', 'health-tools');
    const add = (type, label) => {
      const button = playerButton(label, () => changeHealth(sheet.id, damage => ChronicleSheets.addDamage(damage, type, healthAmount()), type), 'ghost small health-add');
      button.dataset.type = type;
      button.setAttribute('aria-label', 'Add ' + healthAmount() + ' ' + type + ' damage to ' + sheet.name);
      return button;
    };
    const heal = playerButton('Heal', () => changeHealth(sheet.id, damage => ChronicleSheets.healDamage(damage, healthAmount()), 'heal'), 'ghost small');
    heal.setAttribute('aria-label', 'Heal ' + sheet.name + ' by ' + healthAmount());
    const clear = playerButton('Clear', () => changeHealth(sheet.id, () => ({ bashing: 0, lethal: 0, aggravated: 0 }), 'clear'), 'ghost small');
    clear.setAttribute('aria-label', 'Clear all damage of ' + sheet.name);
    tools.append(add('bashing', '/ Bashing'), add('lethal', '× Lethal'), add('aggravated', '✱ Aggravated'), heal, clear);
    row.append(who, track, tools);
    list.append(row);
  }
  $('health-empty').hidden = sheets.length > 0;
}
const healthAmount = () => { const value = $('health-amount').valueAsNumber; return Number.isInteger(value) && value >= 1 && value <= 20 ? value : 1; };
function healthJournalLine(sheet, before, after, kind) {
  const now = ChronicleSheets.woundState(after);
  const diff = type => after[type] - before[type];
  const added = ChronicleSheets.health.types.filter(type => diff(type) > 0).map(type => diff(type) + ' ' + type);
  const what = kind === 'clear' ? sheet.name + ' is free of injuries.' : kind === 'heal' ? sheet.name + ' heals.' :
    sheet.name + ' takes ' + (added.length ? added.join(' and ') : 'more') + ' damage.';
  const state = now.level ? now.label + ((penaltyText(now) ? ', ' + penaltyText(now) : '')) : 'Uninjured';
  return what + ' Health: ' + state + (now.note ? ' (' + now.note + ')' : '') + '.';
}
function changeHealth(sheetId, change, kind) {
  try {
    const sheet = tableSheets().find(item => item.id === sheetId);
    if (!sheet) throw Error('That character no longer exists.');
    const before = ChronicleSheets.damageOf(sheet);
    const after = change(before);
    if (JSON.stringify(after) === JSON.stringify(before) && ChronicleSheets.tracked(sheet)) { $('health-feedback').textContent = kind === 'heal' ? sheet.name + ' has no damage to heal.' : 'Nothing changed.'; return; }
    saveHostSheet(sheetId, { ...sheet, damage: after });
    healthFocus = sheetId;
    if ($('health-journal').checked) {
      if (sessionMode === 'local' && ChronicleTurns.active(host)) $('health-feedback').textContent = 'Saved. The journal note waits: resolve the open turn first.';
      else {
        const seat = host.seats.find(item => item.sheetId === sheetId && !item.banned);
        commit({ id: id(), kind: 'narration', style: 'time', author: 'Health', text: healthJournalLine(sheet, before, after, kind), audience: sessionMode === 'local' ? '' : seat?.id ?? '' });
        $('health-feedback').textContent = '';
      }
    } else $('health-feedback').textContent = '';
    refreshActiveCharacter();
    renderHealth();
    if (sessionMode === 'coop') renderSeats();
  } catch (error) { $('health-feedback').textContent = error.message; }
}
$('health-amount').addEventListener('input', () => renderHealth());
$('tool-health').onclick = () => openHealth();

// Sound and music (src/chronicle-audio.js). Sound settings belong to this device. The Storyteller's music and
// effect cues reach every player at the table, who hears them once their own sound is on.
let tableMusic = null;
let soundHinted = false;
let lastAutoSound = 0;
const heardEntries = new Set();
try { ChronicleAudio.configure(read('sound') ?? {}); } catch { /* Defaults: sound off. */ }
function saveSound() {
  try { write('sound', ChronicleAudio.settings()); } catch { /* Applies to this tab. */ }
}
// Browsers start audio only after a click or key press; the first one wakes sound that was left on.
for (const kind of ['pointerdown', 'keydown']) document.addEventListener?.(kind, () => ChronicleAudio.unlock(), true);
function playCue(cue) {
  if (cue.kind === 'sfx') ChronicleAudio.play(cue.id);
  else ChronicleAudio.playMusic(cue.id);
  if (!host && cue.id) askForSound(cue);
  if ($('sound-dialog').open) renderSound();
}
// A player whose sound is off (or not yet allowed by the browser) is asked once when the Storyteller plays something.
// "Not now" holds for this tab; the sound settings stay where they were.
let soundAskCue = null;
function askForSound(cue) {
  const off = !ChronicleAudio.settings().on;
  if (!off && !ChronicleAudio.blocked()) return hideSoundAsk();
  if (soundHinted || !ChronicleAudio.available()) return;
  try { if (sessionStorage.getItem(key + 'sound-declined')) return; } catch { /* Ask anyway. */ }
  soundAskCue = cue;
  const what = cue.kind === 'music' ? 'music (' + ChronicleAudio.label(cue.id) + ')' : 'a sound (' + ChronicleAudio.label(cue.id) + ')';
  $('sound-ask-text').textContent = off ? 'The Storyteller is playing ' + what + '. Turn on sound?' : 'The Storyteller is playing ' + what + '. Tap to hear it.';
  $('sound-ask-on').textContent = off ? 'Turn on sound' : 'Play';
  $('sound-ask').hidden = false;
}
function hideSoundAsk() { $('sound-ask').hidden = true; soundAskCue = null; }
$('sound-ask-on').onclick = () => {
  const cue = soundAskCue;
  hideSoundAsk();
  soundHinted = true;
  ChronicleAudio.configure({ on: true });
  saveSound();
  ChronicleAudio.unlock();
  if (cue?.kind === 'sfx') ChronicleAudio.play(cue.id);
  status('Sound is on. Change volume under More, Sound & music.');
  if ($('sound-dialog').open) renderSound();
};
$('sound-ask-later').onclick = () => {
  hideSoundAsk();
  soundHinted = true;
  try { sessionStorage.setItem(key + 'sound-declined', '1'); } catch { /* This page only. */ }
  status('Sound stays off. Turn it on any time under More, Sound & music.');
};
// The Storyteller plays music or an effect for the whole table.
function tableCue(cue) {
  if (!host || !ChronicleAudio.readCue(cue)) return;
  if (cue.kind === 'music') tableMusic = cue.id;
  playCue(cue);
  for (const peer of peers) {
    if (peer.seat && !peer.closed && !peer.closing) send(peer, { type: 'audio', cue });
  }
}
// New journal entries play their effect: dice for rolls, a chime for texts, a blow for wounds. History
// replayed on joining stays quiet, and a burst of entries plays one effect at most.
function entrySound(entry) {
  if (!entry?.id || heardEntries.has(entry.id)) return;
  heardEntries.add(entry.id);
  const settings = ChronicleAudio.settings();
  if (!settings.on || !settings.auto || Date.now() - lastAutoSound < 400) return;
  if (host ? !Number.isFinite(entry.at) || Math.abs(Date.now() - entry.at) > 15000 : Date.now() - (guest?.since ?? 0) < 3000) return;
  const effect = ChronicleAudio.cueForEntry(entry);
  if (effect && ChronicleAudio.play(effect)) lastAutoSound = Date.now();
}
function openSound() {
  renderSound();
  if (!$('sound-dialog').open) $('sound-dialog').showModal();
}
function renderSound() {
  const settings = ChronicleAudio.settings();
  $('sound-on').checked = settings.on;
  $('sound-music-volume').value = String(Math.round(settings.music * 100));
  $('sound-effects-volume').value = String(Math.round(settings.effects * 100));
  $('sound-auto').checked = settings.auto;
  $('sound-unsupported').hidden = ChronicleAudio.available();
  const playing = ChronicleAudio.nowPlaying();
  $('sound-now').textContent = playing ? 'Now playing: ' + ChronicleAudio.label(playing) + (settings.on ? '.' : ' (sound is off on this device).') : 'No music playing.';
  $('sound-host').hidden = !host;
  if (!host) return;
  $('sound-host-hint').textContent = sessionMode === 'coop' ? 'Music and effects play for everyone at the table who has sound on.' : 'Music and effects play on this device.';
  const pick = (item, cue, pressed) => {
    const button = playerButton('', () => tableCue(cue), 'ghost sound-pick');
    button.append(element('span', item.label), element('small', item.mood ?? ''));
    if (pressed !== null) button.setAttribute('aria-pressed', String(pressed));
    return button;
  };
  $('sound-music').replaceChildren(...[{ id: null, label: 'Silence', mood: 'Fade the music out' }, ...ChronicleAudio.music]
    .map(item => pick(item, { kind: 'music', id: item.id }, playing === item.id)));
  $('sound-effects').replaceChildren(...ChronicleAudio.effects.map(item => pick(item, { kind: 'sfx', id: item.id }, null)));
}
$('sound-on').onchange = () => {
  ChronicleAudio.configure({ on: $('sound-on').checked });
  if ($('sound-on').checked && ChronicleAudio.unlock()) ChronicleAudio.play('message');
  saveSound();
  renderSound();
};
$('sound-music-volume').oninput = () => { ChronicleAudio.configure({ music: Number($('sound-music-volume').value) / 100 }); saveSound(); };
$('sound-effects-volume').oninput = () => { ChronicleAudio.configure({ effects: Number($('sound-effects-volume').value) / 100 }); saveSound(); };
$('sound-effects-volume').onchange = () => ChronicleAudio.play('message');
$('sound-auto').onchange = () => { ChronicleAudio.configure({ auto: $('sound-auto').checked }); saveSound(); };
$('tool-sound').onclick = openSound;

// Table comfort tools (src/chronicle-tools.js): the Storyteller bar, private notes, scene presets, group rolls,
// initiative, the "your turn" signal, vitals, roll suggestions, the last-time card, journal filters and the
// session summary.
const rollDie = () => { const value = new Uint32Array(1); crypto.getRandomValues(value); return 1 + value[0] % 10; };
function changeDesk(change, feedback = null) {
  try {
    if (!host) throw Error('Only the Storyteller can change this.');
    setHost(change(host));
    if (feedback) $(feedback).textContent = '';
    return true;
  } catch (error) {
    if (feedback) $(feedback).textContent = error.message; else status(error.message);
    return false;
  }
}
function renderStBar() {
  const bar = $('st-bar');
  bar.hidden = !host;
  if (!host) return;
  const v20 = host.rules === 'v20@1';
  $('st-group').hidden = !v20 || sessionMode !== 'coop';
  for (const key of ['st-health', 'st-phone', 'st-fight']) $(key).hidden = !v20;
  if (sessionMode !== 'local') $('recap-card-full').hidden = true;
  const waiting = groupRoll ? groupRoll.members.filter(item => !item.result).length : 0;
  const fight = ChronicleTools.combat(host);
  stAlert('st-phone', phoneUnread ? phoneUnread + ' new' : '');
  stAlert('st-group', waiting ? waiting + ' waiting' : groupRoll ? 'done' : '');
  stAlert('st-fight', fight ? 'Round ' + fight.round : '');
}
// The Storyteller bar shows icons only; a button with news unfolds into icon, name and what is new.
function stAlert(key, news) {
  const button = $(key);
  const label = button.querySelector?.('.st-label');
  const name = button.title || key;
  if (label) label.textContent = news ? name + ' · ' + news : name;
  button.toggleAttribute?.('data-alert', Boolean(news));
  if (news) button.dataset.alert = news; else delete button.dataset.alert;
  button.setAttribute('aria-label', news ? name + ', ' + news : name);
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
  }
  if (!name) return;
  if (document.querySelectorAll?.('dialog[open]')?.length) {
    if (host) { phoneUnread++; renderStBar(); }
    return;
  }
  openPhone(phoneContacts().find(contact => contact.name === name)?.id ?? null);
}
$('st-group').onclick = () => showDice(true, 'group');
$('st-fight').onclick = () => openCombat();
$('st-health').onclick = () => openHealth();
$('st-phone').onclick = () => openPhone();
$('st-sound').onclick = () => openSound();
$('st-presets').onclick = () => openPresets();
$('st-notes').onclick = () => openNotes();
$('st-import').onclick = () => openImport();
$('st-summary').onclick = () => openSummary();

// Storyteller notes: only on this device and in its backups, never sent to players or the AI.
let notesTimer = null;
function openNotes() {
  if (!host) return;
  $('notes-text').value = ChronicleTools.notes(host);
  $('notes-state').textContent = '';
  if (!$('notes-dialog').open) $('notes-dialog').showModal();
}
function saveNotes() {
  if (notesTimer) { clearTimeout(notesTimer); notesTimer = null; }
  if (!host || ChronicleTools.notes(host) === $('notes-text').value) return;
  if (changeDesk(table => ChronicleTools.setNotes(table, $('notes-text').value), 'notes-state')) $('notes-state').textContent = 'Saved.';
}
$('notes-text').addEventListener('input', () => {
  $('notes-state').textContent = '';
  if (notesTimer) clearTimeout(notesTimer);
  notesTimer = typeof setTimeout === 'function' ? setTimeout(saveNotes, 700) : null;
});
$('notes-dialog').addEventListener('close', saveNotes);

// Import: a JSON block, usually written by an AI chat, adds places, routes, scenes, items, contacts, events and notes.
// Check runs the import on a copy and lists every entry; Import runs it again on the current chronicle and saves.
let importChecked = null;
function openImport() {
  if (!host) return;
  $('import-state').textContent = '';
  $('import-copy-state').textContent = '';
  $('import-report').replaceChildren();
  importChecked = null;
  $('import-apply').disabled = true;
  if (!$('import-dialog').open) $('import-dialog').showModal();
  $('import-text').focus();
}
function renderImportReport(report) {
  const words = { add: 'New', update: 'Changed', skip: 'Already there', error: 'Problem' };
  $('import-report').replaceChildren(...report.map(row => {
    const item = element('li', '');
    item.dataset.action = row.action;
    item.append(element('small', (ChronicleImport.labels[row.section] ?? row.section) + ' · ' + words[row.action]), element('strong', row.name));
    if (row.detail) item.append(element('span', row.detail));
    return item;
  }));
}
function checkImport() {
  importChecked = null;
  $('import-apply').disabled = true;
  try {
    if (!host) throw Error('Only the Storyteller can import.');
    const data = ChronicleImport.parse($('import-text').value);
    const result = ChronicleImport.run(host, data, id);
    renderImportReport(result.report);
    const changes = result.counts.add + result.counts.update;
    $('import-state').textContent = ChronicleImport.summary(result.counts) + '.' + (changes ? ' Import to save it.' : '');
    if (changes) { importChecked = $('import-text').value; $('import-apply').disabled = false; }
  } catch (error) {
    $('import-report').replaceChildren();
    $('import-state').textContent = error.message;
  }
}
$('import-check').onclick = checkImport;
$('import-text').addEventListener('input', () => { if (importChecked !== null && importChecked !== $('import-text').value) { importChecked = null; $('import-apply').disabled = true; $('import-state').textContent = 'Changed. Check again before importing.'; } });
$('import-apply').onclick = () => {
  if (importChecked === null || importChecked !== $('import-text').value) return checkImport();
  let result = null;
  const ok = changeWorld(table => { result = ChronicleImport.run(table, ChronicleImport.parse(importChecked), id); return result.table; });
  if (!ok || !result) { $('import-state').textContent = $('world-feedback').textContent || 'Nothing was imported.'; return; }
  renderImportReport(result.report);
  $('import-state').textContent = 'Imported: ' + ChronicleImport.summary(result.counts) + '.';
  importChecked = null;
  $('import-apply').disabled = true;
  if ($('presets-dialog').open) renderPresets();
  if ($('npcs-dialog').open) renderNpcs();
  renderNpcCards();
};
$('import-copy-guide').onclick = async () => {
  const text = ChronicleImport.guide(host);
  try { await navigator.clipboard.writeText(text); $('import-copy-state').textContent = 'Copied. Paste it into the chat with what you want.'; }
  catch { $('import-text').value = text; $('import-text').select(); $('import-copy-state').textContent = 'Copying is blocked here: the format is in the box, press Ctrl+C.'; }
};

// Scene presets.
let editingPreset = null;
function presetSummary(item) {
  return [item.location, item.time, item.music && ChronicleAudio.label(item.music), item.npcs.length && item.npcs.join(', ')].filter(Boolean).join(' · ');
}
function openPresets() {
  if (!host) return;
  fillPresetForm(null);
  renderPresets();
  if (!$('presets-dialog').open) $('presets-dialog').showModal();
}
function fillPresetForm(item) {
  editingPreset = item?.id ?? null;
  $('preset-name').value = item?.name ?? '';
  $('preset-location').value = item?.location ?? '';
  $('preset-time').value = item?.time ?? '';
  const music = $('preset-music');
  if (music.options.length < 2) { option(music, '', 'Keep the music'); for (const track of ChronicleAudio.music) option(music, track.id, track.label); }
  music.value = item?.music ?? '';
  $('preset-npcs').value = (item?.npcs ?? []).join(', ');
  $('preset-save').textContent = item ? 'Save changes' : 'Save preset';
  $('preset-feedback').textContent = '';
}
function renderPresets() {
  const list = $('preset-list');
  const items = ChronicleTools.presets(host);
  $('preset-empty').hidden = items.length > 0;
  list.replaceChildren(...items.map(item => {
    const row = element('li', '', 'preset-row');
    const text = element('div', '', 'preset-text');
    text.append(element('strong', item.name), element('small', presetSummary(item)));
    const tools = element('div', '', 'button-row');
    const apply = playerButton('Start scene', () => applyPreset(item.id), 'primary small');
    apply.setAttribute('aria-label', 'Start scene ' + item.name);
    const change = playerButton('Edit', () => fillPresetForm(item), 'ghost small');
    change.setAttribute('aria-label', 'Edit ' + item.name);
    const remove = playerButton('Remove', () => { if (changeDesk(table => ChronicleTools.removePreset(table, item.id), 'preset-feedback')) renderPresets(); }, 'ghost small');
    remove.setAttribute('aria-label', 'Remove ' + item.name);
    tools.append(apply, change, remove);
    row.append(text, tools);
    return row;
  }));
}
function savePreset() {
  const draft = { id: editingPreset ?? undefined, name: $('preset-name').value, location: $('preset-location').value, time: $('preset-time').value, music: $('preset-music').value,
    npcs: $('preset-npcs').value.split(',').map(name => name.trim()).filter(Boolean) };
  if (changeDesk(table => ChronicleTools.savePreset(table, draft, id()), 'preset-feedback')) { fillPresetForm(null); renderPresets(); $('preset-feedback').textContent = 'Saved.'; }
}
// Starts a scene: music for everyone, the clock on to the preset's time, its NPCs, and a scene line in the journal.
function applyPreset(presetId) {
  const item = ChronicleTools.presets(host).find(row => row.id === presetId);
  if (!item) return;
  try {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first.');
    if (item.music) tableCue({ kind: 'music', id: item.music });
    if (item.time && host.world?.clock) clockAdvance(World.untilTimeOfDay(host, item.time), item.name);
    if (item.npcs.length) setSceneNpcs(item.npcs);
    if (item.location || item.time) commit({ id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', text: ChronicleTools.presetLine(item), audience: '' });
    status(item.name + ' started.');
    if ($('presets-dialog').open) $('presets-dialog').close();
  } catch (error) { $('preset-feedback').textContent = error.message; }
}
$('preset-form').addEventListener('submit', event => { event.preventDefault(); savePreset(); });
$('preset-current').onclick = () => {
  $('preset-music').value = tableMusic ?? '';
  $('preset-npcs').value = npcNames().join(', ');
  const now = host?.world?.clock ? World.storytellerView(host)?.now : '';
  if (typeof now === 'string' && /T\d\d:\d\d$/u.test(now)) $('preset-time').value = now.slice(-5);
};
$('preset-new').onclick = () => fillPresetForm(null);

// NPC directory (src/chronicle-npcs.js): the Storyteller's cast for the whole chronicle, beside the scene list.
let editingNpc = null;
const inScene = name => npcNames().some(item => npcKey(item) === npcKey(name));
// People met in the journal or the scene list who are not in the directory yet.
const npcsUnsaved = () => host ? npcIndex(host).filter(person => !ChronicleNpcs.find(host, person.name)) : [];
function openNpcs(name = null) {
  if (!host) return;
  $('npc-feedback').textContent = '';
  const npc = name ? ChronicleNpcs.find(host, name) : null;
  if (name) fillNpcForm(npc ?? { name, note: host.npcNotes?.[name] ?? '' }, true); else closeNpcForm();
  renderNpcs();
  if (!$('npcs-dialog').open) $('npcs-dialog').showModal();
  if (name) $('npc-role').focus(); else $('npc-search').focus();
}
function fillNpcForm(npc, show = true) {
  editingNpc = npc?.id ?? null;
  for (const [select, values] of [[$('npc-attitude'), ChronicleNpcs.attitudes], [$('npc-status'), ChronicleNpcs.statuses]]) {
    if (!select.options.length) for (const [value, label] of Object.entries(values)) option(select, value, label);
  }
  $('npc-name').value = npc?.name ?? '';
  $('npc-role').value = npc?.role ?? '';
  $('npc-faction').value = npc?.faction ?? '';
  $('npc-place').value = npc?.place ?? '';
  $('npc-attitude').value = npc?.attitude ?? '';
  $('npc-status').value = npc?.status ?? 'active';
  $('npc-note').value = npc?.note ?? '';
  $('npc-delete').hidden = !editingNpc;
  $('npc-face').hidden = !npc?.name;
  $('npc-face').textContent = npc?.name && ChroniclePortraits.figure(host?.portraits, npc.name) ? 'Picture and moods' : 'Add picture';
  $('npc-save').textContent = editingNpc ? 'Save changes' : 'Add NPC';
  $('npc-places').replaceChildren(...(host ? ChronicleMap.places(host) : []).map(place => new Option(place.name)));
  $('npc-form').hidden = !show;
  $('npc-new').hidden = show;
}
function closeNpcForm() {
  editingNpc = null;
  $('npc-form').hidden = true;
  $('npc-new').hidden = false;
}
function npcBadge(text, kind, value) {
  const badge = element('span', text, 'npc-badge');
  badge.dataset[kind] = value;
  return badge;
}
function renderNpcs() {
  if (!host) return;
  const query = $('npc-search').value;
  const filter = $('npc-filter').value;
  const all = ChronicleNpcs.sorted(host);
  const shown = all.filter(npc => ChronicleNpcs.matches(npc, query) && (filter === 'all' || (filter === 'active' ? npc.status === 'active'
    : filter === 'scene' ? inScene(npc.name) : npc.status !== 'active')));
  $('npc-empty').hidden = shown.length > 0;
  $('npc-empty').textContent = all.length ? 'No NPC matches.' : 'No NPCs yet. Add the first one, or let the AI write them with Import.';
  const unsaved = npcsUnsaved();
  $('npc-met-offer').hidden = !unsaved.length;
  $('npc-met-text').textContent = unsaved.length === 1 ? unsaved[0].name + ' from People met is not in the directory yet.'
    : unsaved.length + ' people met are not in the directory yet: ' + unsaved.slice(0, 4).map(person => person.name).join(', ') + (unsaved.length > 4 ? ' …' : '') + '.';
  $('npc-list').replaceChildren(...shown.map(npc => {
    const row = element('li', '', 'npc-row');
    if (npc.status !== 'active') row.dataset.status = npc.status;
    const face = avatarInto(element('button', '', 'npc-row-face'), npc.name);
    face.type = 'button';
    face.title = 'Picture and moods';
    face.setAttribute('aria-label', 'Picture of ' + npc.name);
    face.onclick = () => openPortraits(npc.name);
    const text = element('div', '', 'npc-row-text');
    const title = element('div', '', 'npc-row-title');
    title.append(element('strong', npc.name));
    if (npc.attitude) title.append(npcBadge(ChronicleNpcs.attitudes[npc.attitude], 'attitude', npc.attitude));
    if (npc.status !== 'active') title.append(npcBadge(ChronicleNpcs.statuses[npc.status], 'status', npc.status));
    text.append(title);
    const line = ChronicleNpcs.summary(npc);
    if (line) text.append(element('small', line));
    if (npc.note) text.append(element('p', npc.note.length > 140 ? npc.note.slice(0, 140) + '…' : npc.note, 'npc-row-note'));
    const tools = element('div', '', 'button-row npc-row-tools');
    const here = inScene(npc.name);
    const scene = playerButton(here ? 'In scene ✓' : 'Into scene', () => toggleNpcScene(npc.name), here ? 'small npc-in-scene' : 'ghost small');
    scene.setAttribute('aria-pressed', String(here));
    scene.setAttribute('aria-label', (here ? 'Take ' + npc.name + ' out of the scene' : 'Put ' + npc.name + ' into the scene'));
    const edit = playerButton('Edit', () => { fillNpcForm(npc); $('npc-name').focus(); $('npc-form').scrollIntoView?.({ block: 'nearest' }); }, 'ghost small');
    edit.setAttribute('aria-label', 'Edit ' + npc.name);
    tools.append(scene, edit);
    row.append(face, text, tools);
    return row;
  }));
  updateNpcTool();
}
function toggleNpcScene(name) {
  try {
    if (inScene(name)) {
      setSceneNpcs(npcNames().filter(item => npcKey(item) !== npcKey(name)));
      $('npc-feedback').textContent = name + ' left the scene.';
    } else $('npc-feedback').textContent = addSceneNpc(name);
  } catch (error) { $('npc-feedback').textContent = error.message; }
  renderNpcs();
  renderNpcCards();
}
// A renamed character or NPC keeps their portrait and mood faces, unless the new name already has its own.
function movePortrait(table, from, to) {
  if (!from || !to || npcKey(from) === npcKey(to)) return table;
  const face = ChroniclePortraits.figure(table.portraits, from);
  if (!face || ChroniclePortraits.figure(table.portraits, to)) return table;
  const portraits = { ...table.portraits };
  delete portraits[ChroniclePortraits.key(from)];
  portraits[ChroniclePortraits.key(to)] = { ...face, name: to };
  return { ...table, portraits };
}
// A rename carries the face, the scene place and old People met notes along.
function renameNpcData(table, from, to) {
  if (!from || npcKey(from) === npcKey(to)) return table;
  let next = movePortrait(table, from, to);
  if (Array.isArray(next.sceneNpcs)) next = { ...next, sceneNpcs: next.sceneNpcs.map(item => npcKey(item) === npcKey(from) ? to : item) };
  return next;
}
// Notes written on a People met card move into the directory entry.
function takeNpcNote(table, name) {
  if (!table.npcNotes?.[name]) return table;
  const notes = { ...table.npcNotes };
  delete notes[name];
  const { npcNotes: _old, ...rest } = table;
  return Object.keys(notes).length ? { ...rest, npcNotes: notes } : rest;
}
function saveNpc() {
  const before = editingNpc ? ChronicleNpcs.byId(host, editingNpc) : null;
  const draft = { id: editingNpc ?? undefined, name: $('npc-name').value, role: $('npc-role').value, faction: $('npc-faction').value, place: $('npc-place').value,
    attitude: $('npc-attitude').value, status: $('npc-status').value, note: $('npc-note').value };
  let saved = null;
  const ok = changeDesk(table => {
    let next = ChronicleNpcs.save(table, draft, id());
    saved = ChronicleNpcs.find(next, draft.name);
    next = takeNpcNote(next, saved.name);
    if (before) next = takeNpcNote(renameNpcData(next, before.name, saved.name), before.name);
    return next;
  }, 'npc-feedback');
  if (!ok) return;
  if (before && before.name !== saved.name) { broadcastPortraits(); refreshPortraitViews(); }
  closeNpcForm();
  renderNpcs();
  renderNpcCards();
  $('npc-feedback').textContent = (before ? 'Saved ' : 'Added ') + saved.name + '.';
}
$('npc-form').addEventListener('submit', event => { event.preventDefault(); saveNpc(); });
$('npc-new').onclick = () => { fillNpcForm(null); $('npc-feedback').textContent = ''; $('npc-name').focus(); };
$('npc-cancel').onclick = () => { closeNpcForm(); $('npc-feedback').textContent = ''; };
$('npc-face').onclick = () => openPortraits($('npc-name').value.trim() || ChronicleNpcs.byId(host, editingNpc)?.name);
$('npc-delete').onclick = () => {
  const npc = editingNpc && ChronicleNpcs.byId(host, editingNpc);
  if (!npc || !confirm('Delete ' + npc.name + ' from the directory? Their picture and journal lines stay.')) return;
  if (changeDesk(table => ChronicleNpcs.remove(table, npc.id), 'npc-feedback')) { closeNpcForm(); renderNpcs(); renderNpcCards(); $('npc-feedback').textContent = 'Deleted ' + npc.name + '.'; }
};
$('npc-search').addEventListener('input', renderNpcs);
$('npc-filter').addEventListener('change', renderNpcs);
$('npc-met-add').onclick = () => {
  const people = npcsUnsaved();
  let added = 0;
  const ok = changeDesk(table => {
    let next = table;
    for (const person of people) {
      try { next = takeNpcNote(ChronicleNpcs.save(next, { name: person.name, note: next.npcNotes?.[person.name] ?? '' }, id()), person.name); added++; }
      catch { /* Too long a name or a full directory: leave that one. */ }
    }
    return next;
  }, 'npc-feedback');
  if (ok) { renderNpcs(); renderNpcCards(); $('npc-feedback').textContent = 'Added ' + added + (added === 1 ? ' NPC.' : ' NPCs.') + ' Fill in roles with Edit.'; }
};
$('st-npcs').onclick = () => openNpcs();

// Group rolls: one request to several players; the answers gather in a panel.
let groupRoll = null;
let groupInputs = [];
function groupSeats() {
  return host ? host.seats.filter(seat => !seat.banned && connectedSeat(seat.id)?.features && seatSheet(seat)) : [];
}
function renderGroupChoices() {
  const box = $('roll-group');
  groupInputs = [];
  box.replaceChildren(element('legend', 'Players'));
  for (const seat of groupSeats()) {
    const label = element('label', '', 'check');
    const input = document.createElement('input');
    Object.assign(input, { type: 'checkbox', value: seat.id, checked: true });
    input.onchange = () => { input.dataset.auto = ''; updateRoll(); };
    const why = element('small', '', 'hint group-roll-why');
    input.why = why;
    label.append(input, element('span', ' ' + seat.character), why);
    box.append(label);
    groupInputs.push(input);
  }
}
// Why a player cannot roll this pool, before the request goes out.
function groupBlocker(seat, values) {
  if (rollRequests.has(seat.id)) return 'has an open roll request';
  try { derivePool(seatSheet(seat), values.attribute, values.ability, values.difficulty); return ''; }
  catch (error) {
    if (/Untrained Knowledge/u.test(error.message)) return 'untrained in ' + values.ability;
    if (/missing trait rating/u.test(error.message)) return 'rating missing on the sheet';
    return /difficulty/iu.test(error.message) ? '' : 'cannot roll this';
  }
}
function updateGroupRoll(values, traits) {
  for (const input of groupInputs) {
    const seat = host.seats.find(item => item.id === input.value);
    const blocked = seat ? groupBlocker(seat, values) : 'not at the table';
    if (blocked && !input.disabled) { input.dataset.auto = input.checked ? 'off' : ''; input.checked = false; }
    if (!blocked && input.disabled && input.dataset.auto === 'off') { input.checked = true; input.dataset.auto = ''; }
    input.disabled = Boolean(blocked);
    if (input.why) input.why.textContent = blocked ? ' (' + blocked + ')' : '';
  }
  const chosen = groupInputs.filter(input => input.checked).length;
  $('roll-group').hidden = false;
  $('roll-sheet-row').hidden = true;
  $('roll-button').hidden = true;
  $('request-roll').hidden = false;
  $('request-roll').disabled = chosen === 0;
  $('request-roll').textContent = 'Request from ' + chosen + (chosen === 1 ? ' player' : ' players');
  $('roll-willpower-row').hidden = true;
  $('use-manual-pool').hidden = true;
  for (const field of ['attributeDots', 'abilityDots', 'specialty']) $('roll').elements.namedItem(field).disabled = true;
  $('roll-audience').textContent = 'Each checked player rolls their own pool. The results go in the table journal and gather in one panel.';
  $('roll-hint').textContent = chosen ? '' : 'Check at least one player.';
  renderOdds(null);
  renderRollSummary('Group roll', traits, chosen + ' players', values.difficulty);
}
function requestGroupRoll() {
  try {
    if ($('audience').value) throw Error('A group roll goes to the table journal. Clear the private audience first.');
    const chosen = groupInputs.filter(input => input.checked).map(input => host.seats.find(seat => seat.id === input.value)).filter(Boolean);
    if (!chosen.length) throw Error('Check at least one player.');
    const busy = chosen.find(seat => rollRequests.has(seat.id));
    if (busy) throw Error(busy.character + ' still has an open roll request.');
    const { attribute, ability, difficulty } = rollValues();
    const stakes = clean($('stakes').value, 80);
    const group = { id: id(), label: checkLabel({ attribute, ability }) + ', difficulty ' + difficulty + (stakes ? ': ' + stakes : ''), members: [] };
    for (const seat of chosen) {
      const sheet = seatSheet(seat);
      let pool;
      try { pool = derivePool(sheet, attribute, ability, difficulty); }
      catch (error) { group.members.push({ seatId: seat.id, character: seat.character, requestId: '', result: 'Cannot roll: ' + error.message }); continue; }
      const requestId = id();
      rollRequests.set(seat.id, { id: requestId, sheetId: sheet.id, revision: sheet.revision, attribute, ability, difficulty, audience: '', stakes,
        pool: pool.attributeDots + pool.abilityDots, effectiveDifficulty: pool.difficulty, group: group.id });
      group.members.push({ seatId: seat.id, character: seat.character, requestId, result: '' });
      sendCheck(connectedSeat(seat.id));
    }
    groupRoll = group;
    $('stakes').value = '';
    renderGroupPanel();
    status('Group roll requested from ' + chosen.length + ' players.');
    showDice(false);
  } catch (error) { $('roll-error').textContent = error.message; }
}
function groupAnswer(check, result) {
  if (!groupRoll || check.group !== groupRoll.id) return;
  const member = groupRoll.members.find(item => item.requestId === check.id);
  if (!member) return;
  member.result = result;
  renderGroupPanel();
  if (groupRoll.members.every(item => item.result)) {
    const passed = groupRoll.members.filter(item => /^\d+ success/u.test(item.result)).length;
    notify('Group roll complete: ' + passed + ' of ' + groupRoll.members.length + ' succeeded.');
  } else notify(member.character + ': ' + result);
}
function renderGroupPanel() {
  const panel = $('group-roll-panel');
  panel.hidden = !groupRoll || !host;
  if (host) renderStBar();
  if (panel.hidden) return;
  const done = groupRoll.members.filter(item => item.result).length;
  const passed = groupRoll.members.filter(item => /^\d+ success/u.test(item.result)).length;
  $('group-roll-title').textContent = 'Group roll: ' + groupRoll.label;
  $('group-roll-count').textContent = done + ' of ' + groupRoll.members.length + ' answered' + (done ? ', ' + passed + ' succeeded' : '');
  $('group-roll-list').replaceChildren(...groupRoll.members.map(item => {
    const row = element('li', '', 'group-roll-row');
    row.dataset.result = !item.result ? 'waiting' : /^\d+ success/u.test(item.result) ? 'success' : /^Botch/u.test(item.result) ? 'botch' : 'failure';
    row.append(element('strong', item.character), element('span', item.result || 'Waiting…'));
    return row;
  }));
  $('group-roll-cancel').hidden = done === groupRoll.members.length;
}
$('group-roll-cancel').onclick = () => {
  if (!groupRoll || !host) return;
  for (const item of groupRoll.members) {
    const check = rollRequests.get(item.seatId);
    if (item.result || check?.id !== item.requestId) continue;
    rollRequests.delete(item.seatId);
    item.result = 'Cancelled';
    const peer = connectedSeat(item.seatId);
    if (peer) sendCheck(peer);
  }
  renderGroupPanel();
};
$('group-roll-close').onclick = () => { groupRoll = null; renderGroupPanel(); };

// Initiative: the fight is saved with the chronicle; players see the order and whose turn it is.
let combatNpcs = [];
let combatPicks = [];
function combatState() { return host ? ChronicleTools.combat(host) : guest?.combat ?? null; }
function broadcastCombat() {
  const view = ChronicleTools.combatView(ChronicleTools.combat(host));
  for (const peer of peers) if (peer.seat && !peer.closed && !peer.closing) send(peer, { type: 'combat', combat: view });
  const current = view?.order[view.turn];
  const seat = current?.sheetId && host.seats.find(item => item.sheetId === current.sheetId && !item.banned);
  if (seat && connectedSeat(seat.id)) nudge(seat.id, 'combat');
}
function afterCombatChange(roundLine = false) {
  const state = ChronicleTools.combat(host);
  if (roundLine && state) commit({ id: id(), kind: 'narration', style: 'time', author: 'Initiative', text: ChronicleTools.initiativeLine(state), audience: '' });
  broadcastCombat();
  renderCombatBar();
  if ($('combat-dialog').open) renderCombat();
}
function openCombat() {
  if (!host) return;
  combatNpcs = [];
  renderCombat();
  if (!$('combat-dialog').open) $('combat-dialog').showModal();
}
function renderCombat() {
  const state = ChronicleTools.combat(host);
  $('combat-setup').hidden = Boolean(state);
  $('combat-running').hidden = !state;
  if (!state) {
    const seated = new Set(host.seats.filter(seat => !seat.banned).map(seat => seat.sheetId));
    combatPicks = [];
    $('combat-pcs').replaceChildren(...tableSheets().map(sheet => {
      const label = element('label', '', 'check');
      const input = document.createElement('input');
      Object.assign(input, { type: 'checkbox', value: sheet.id, checked: sessionMode === 'local' || seated.has(sheet.id) });
      combatPicks.push(input);
      label.append(input, element('span', ' ' + sheet.name + ' (initiative ' + ChronicleTools.rating(sheet) + ')'));
      return label;
    }));
    $('combat-npc-list').replaceChildren(...combatNpcs.map((npc, index) => {
      const row = element('li', '', 'combat-row');
      row.append(element('span', npc.name + ' (initiative ' + npc.rating + ')'), playerButton('Remove', () => { combatNpcs.splice(index, 1); renderCombat(); }, 'ghost small'));
      return row;
    }));
    return;
  }
  $('combat-round').textContent = 'Round ' + state.round;
  $('combat-order').replaceChildren(...state.order.map((item, index) => {
    const row = element('li', '', 'combat-row');
    if (index === state.turn) row.setAttribute('aria-current', 'true');
    const name = element('span', '', 'combat-name');
    name.append(element('strong', String(item.total)), element('span', ' ' + item.name), element('small', ' rating ' + item.rating + ' + roll ' + item.roll));
    const tools = element('div', '', 'button-row');
    if (item.sheetId && host.rules === 'v20@1') tools.append(playerButton('Health', () => openHealth(item.sheetId), 'ghost small'));
    const remove = playerButton('Remove', () => { if (changeDesk(table => ChronicleTools.removeCombatant(table, item.id), 'combat-feedback')) afterCombatChange(); }, 'ghost small');
    remove.setAttribute('aria-label', 'Remove ' + item.name + ' from the fight');
    tools.append(remove);
    row.append(name, tools);
    return row;
  }));
}
function readNpcFighter(nameKey, ratingKey) {
  const name = clean($(nameKey).value, 48);
  const rating = Number($(ratingKey).value);
  if (!name) throw Error('Enter a name for the NPC.');
  if (!Number.isInteger(rating) || rating < 0 || rating > 20) throw Error('Initiative rating is Dexterity + Wits, 0 to 20.');
  $(nameKey).value = '';
  return { name, rating, sheetId: '' };
}
$('combat-npc-form').addEventListener('submit', event => {
  event.preventDefault();
  try { combatNpcs.push(readNpcFighter('combat-npc-name', 'combat-npc-rating')); $('combat-feedback').textContent = ''; renderCombat(); }
  catch (error) { $('combat-feedback').textContent = error.message; }
});
$('combat-start').onclick = () => {
  const fighters = [...combatPicks.filter(input => input.checked).map(input => tableSheets().find(sheet => sheet.id === input.value)).filter(Boolean)
    .map(sheet => ({ name: sheet.name, sheetId: sheet.id, rating: ChronicleTools.rating(sheet) })), ...combatNpcs];
  if (changeDesk(table => ChronicleTools.startCombat(table, fighters, rollDie, id), 'combat-feedback')) { combatNpcs = []; afterCombatChange(true); }
};
$('combat-add-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const fighter = readNpcFighter('combat-add-name', 'combat-add-rating');
    if (changeDesk(table => ChronicleTools.addCombatant(table, fighter, rollDie, id), 'combat-feedback')) afterCombatChange();
  } catch (error) { $('combat-feedback').textContent = error.message; }
});
function nextCombatTurn() {
  const before = ChronicleTools.combat(host)?.round;
  if (changeDesk(table => ChronicleTools.nextTurn(table, rollDie))) afterCombatChange(ChronicleTools.combat(host)?.round !== before);
}
$('combat-next').onclick = nextCombatTurn;
$('combat-bar-next').onclick = nextCombatTurn;
$('combat-bar-manage').onclick = () => openCombat();
$('combat-end').onclick = () => {
  if (!changeDesk(table => ChronicleTools.endCombat(table), 'combat-feedback')) return;
  commit({ id: id(), kind: 'narration', style: 'time', author: 'Initiative', text: 'The fight is over.', audience: '' });
  afterCombatChange();
};
function renderCombatBar() {
  const state = combatState();
  const bar = $('combat-bar');
  bar.hidden = !state;
  if (!state) return;
  $('combat-bar-round').textContent = 'Round ' + state.round;
  const mine = myNames();
  $('combat-bar-order').replaceChildren(...state.order.map((item, index) => {
    const chip = element('li', '', 'combat-chip');
    chip.append(element('span', item.name), element('small', String(item.total)));
    if (index === state.turn) { chip.setAttribute('aria-current', 'true'); chip.dataset.current = ''; }
    if (mine.includes(item.name)) chip.dataset.mine = '';
    return chip;
  }));
  $('combat-bar-next').hidden = !host;
  $('combat-bar-manage').hidden = !host;
}

// "Your turn": a banner and a soft chime on the player's screen.
function turnSignal(text) {
  $('turn-signal-text').textContent = text;
  $('turn-signal').hidden = false;
  if (typeof document.title === 'string' && !document.title.startsWith('● ')) document.title = '● ' + document.title;
  ChronicleAudio.play('turn');
}
function clearTurnSignal() {
  $('turn-signal').hidden = true;
  if (typeof document.title === 'string' && document.title.startsWith('● ')) document.title = document.title.slice(2);
}
function nudge(seatId, reason = 'turn') {
  const peer = connectedSeat(seatId);
  const seat = host?.seats.find(item => item.id === seatId);
  if (!peer || !seat) return status('That player is not connected.');
  send(peer, { type: 'nudge', reason });
  if (reason === 'turn') status(seat.character + ' was told it is their turn.');
}
$('turn-signal-dismiss').onclick = clearTurnSignal;
$('turn-signal-write').onclick = () => { clearTurnSignal(); $('entry').focus(); };

// Vitals: blood, willpower and health of your own character, always above the message box.
function vitalsSheet() {
  if (host) return sessionMode === 'local' && host.rules === 'v20@1' ? activeCharacter() : null;
  return guest?.sheet ?? null;
}
function renderVitals() {
  const box = $('vitals');
  const sheet = vitalsSheet();
  box.hidden = !sheet;
  if (!sheet) { box.replaceChildren(); return; }
  const health = healthState(sheet);
  const parts = [element('strong', sheet.name, 'vitals-name')];
  const item = (label, value, track) => {
    const cell = element('span', '', 'vitals-item');
    cell.append(element('small', label), track ?? element('span', ''), element('span', value, 'vitals-value'));
    return cell;
  };
  parts.push(item('Health', healthLabel(health), Number.isInteger(health?.level) ? healthTrack(health) : null));
  for (const key of sheetPools(sheet)) {
    const { now, cap } = poolState(sheet, key);
    parts.push(item(key === 'blood' ? 'Blood' : 'Willpower', now == null ? '?' : cap ? now + '/' + cap : String(now)));
  }
  const disciplines = clean(sheet.disciplines, 1500);
  if (disciplines) {
    const cell = item('Disciplines', disciplines.length > 60 ? disciplines.slice(0, 57) + '…' : disciplines);
    cell.title = disciplines;
    parts.push(cell);
  }
  box.replaceChildren(...parts);
  box.setAttribute('aria-label', sheet.name + ', ' + healthLabel(health) + '. Open the sheet');
}
$('vitals').onclick = () => { const sheet = vitalsSheet(); if (sheet) openSheetEditor(sheet, Boolean(host)); };

// Roll suggestions from what the player writes.
function renderPoolHints() {
  const box = $('pool-hints');
  const sheet = vitalsSheet();
  const writing = host ? sessionMode === 'local' && mode === 'action' : Boolean(guest?.admitted);
  const ideas = sheet && writing ? ChronicleTools.suggestPools($('entry').value, sheet) : [];
  box.hidden = !ideas.length;
  box.replaceChildren(...(ideas.length ? [element('small', 'Roll?', 'pool-hints-label')] : []), ...ideas.map(idea => {
    const chip = playerButton(idea.label + (Number.isInteger(idea.dice) ? ' · ' + idea.dice + ' dice' : ''), () => usePoolHint(idea, sheet), 'ghost small pool-hint');
    chip.title = 'Suggested for ' + idea.reason;
    return chip;
  }));
}
function usePoolHint(idea, sheet) {
  if (!host && guest?.freeRoll && guest.sheet) return openPlayerRoll(idea.attribute, idea.ability ?? '');
  if (!host) {
    // Without free rolls the suggestion goes to the Storyteller with the action.
    const note = '(Roll? ' + idea.label + ')';
    if (!$('entry').value.includes(note)) $('entry').value = ($('entry').value.trimEnd() + ' ' + note).trim();
    renderPoolHints();
    return;
  }
  showDice(true, '', sheet.id);
  for (const [name, value] of [['attribute', idea.attribute], ['ability', idea.ability]]) {
    const input = [...($('roll').querySelectorAll?.('.trait-picker-' + name + ' input') ?? [])].find(item => item.value === value);
    if (input) input.checked = true;
  }
  updateRoll();
}
$('entry').addEventListener('input', renderPoolHints);

// "Last time": a short card when the chronicle opens or a player joins.
function showRecapCard() {
  const entries = host ? ChronicleTurns.visible(host) : [...guestEntries.values()];
  const card = host || guest?.admitted ? ChronicleTools.recap(entries, { location: host ? ChronicleTurns.sceneNotes(host)?.location ?? '' : '', now: $('world-card').hidden ? '' : $('world-now').textContent }) : null;
  $('recap-card').hidden = !card;
  if (!card) return;
  $('recap-offer').hidden = true;
  $('recap-card-where').textContent = [card.scene, card.location, card.now].filter(Boolean).join(' · ');
  $('recap-card-where').hidden = !$('recap-card-where').textContent;
  $('recap-card-story').replaceChildren(...card.story.map(text => element('li', text)));
  $('recap-card-who').textContent = card.actors.length ? 'Last to act: ' + card.actors.join(', ') + '.' : '';
  $('recap-card-teaser').textContent = card.story.at(-1) ?? '';
  $('recap-card-details').open = false;
  $('recap-card-when').textContent = card.lastAt ? 'Last entry ' + new Date(card.lastAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('recap-card-full').hidden = !(host?.rules === 'v20@1' && sessionMode === 'local');
}
$('recap-card-close').onclick = () => { $('recap-card').hidden = true; };
$('recap-card-full').onclick = () => { $('recap-card').hidden = true; $('recap-open').onclick?.(); };

// Journal filters.
let journalFilter = 'all';
function myNames() {
  if (!host) return guest?.character ? [guest.character] : [];
  return sessionMode === 'local' ? tableSheets().map(sheet => sheet.name) : ['Storyteller'];
}
function applyJournalFilter() {
  const names = myNames();
  for (const row of $('journal').children) {
    const entry = host ? host.entries.find(item => item.id === row.dataset?.entryId) : guestEntries.get(row.dataset?.entryId);
    row.hidden = journalFilter !== 'all' && Boolean(entry) && !ChronicleTools.shows(entry, journalFilter, names);
  }
}
$('journal-filter').onchange = () => {
  journalFilter = ChronicleTools.filters.includes($('journal-filter').value) ? $('journal-filter').value : 'all';
  // Players' view also hides the Storyteller tools, so the table looks as it does from a player's seat.
  $('table').toggleAttribute('data-player-view', journalFilter === 'player');
  applyJournalFilter();
};

// End of session: what happened, experience per character, and a summary in the journal.
let summaryAwards = [];
function summarySheets() {
  if (sessionMode === 'local') return tableSheets();
  const seated = new Set(host.seats.filter(seat => !seat.banned).map(seat => seat.sheetId));
  return tableSheets().filter(sheet => seated.has(sheet.id));
}
function openSummary() {
  if (!host) return;
  const summary = ChronicleTools.sessionSummary(host);
  const facts = [
    ['Entries', String(summary.entries)],
    ['Rolls', summary.rolls ? summary.rolls + ' (' + summary.successes + ' successful, ' + summary.failures + ' failed, ' + summary.botches + ' botched)' : 'None'],
    ['Scenes', summary.scenes.join('; ') || 'None marked'],
    ['Wounds', summary.wounds.join(' ') || 'None'],
    ['Phone', summary.texts || summary.calls ? summary.texts + ' texts, ' + summary.calls + ' calls' : 'None'],
    ['Took part', summary.actors.join(', ') || 'Nobody acted yet']
  ];
  $('summary-since').textContent = summary.since ? 'Since the last summary on ' + shortDate(summary.since) + '.' : 'Since the chronicle began.';
  $('summary-facts').replaceChildren(...facts.flatMap(([label, value]) => [element('dt', label), element('dd', value)]));
  summaryAwards = [];
  $('summary-xp').replaceChildren(...summarySheets().map(sheet => {
    const row = element('fieldset', '', 'summary-xp-row');
    row.append(element('legend', sheet.name));
    const award = { sheetId: sheet.id, name: sheet.name, inputs: [] };
    for (const criterion of ChronicleTools.xpCriteria) {
      const label = element('label', '', 'check');
      const input = document.createElement('input');
      Object.assign(input, { type: 'checkbox', checked: criterion.id === 'automatic', value: criterion.id });
      input.onchange = renderSummaryTotals;
      label.append(input, element('span', ' ' + criterion.label));
      award.inputs.push(input);
      row.append(label);
    }
    award.total = element('small', '', 'summary-xp-total');
    row.append(award.total);
    summaryAwards.push(award);
    return row;
  }));
  $('summary-xp-empty').hidden = summaryAwards.length > 0;
  $('summary-apply-xp').disabled = host.rules !== 'v20@1';
  $('summary-threads').value = '';
  $('summary-feedback').textContent = '';
  renderSummaryTotals();
  if (!$('summary-dialog').open) $('summary-dialog').showModal();
}
const awardPoints = award => award.inputs.filter(input => input.checked).length;
function renderSummaryTotals() {
  for (const award of summaryAwards) award.total.textContent = awardPoints(award) + ' XP';
}
$('summary-post').onclick = () => {
  try {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first.');
    const awards = summaryAwards.map(award => ({ sheetId: award.sheetId, name: award.name, points: awardPoints(award) }));
    const text = ChronicleTools.summaryText(ChronicleTools.sessionSummary(host), awards, $('summary-threads').value);
    if ($('summary-apply-xp').checked && host.rules === 'v20@1') {
      for (const award of awards) {
        const sheet = tableSheets().find(item => item.id === award.sheetId);
        if (sheet && award.points) saveHostSheet(sheet.id, { ...sheet, xp: Math.min(100000, (sheet.xp ?? 0) + award.points) });
      }
      if (sessionMode === 'coop') syncGuestCharacters();
      refreshActiveCharacter();
    }
    commit({ id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', text, audience: '' });
    setHost(ChronicleTools.markSummary(host, Date.now()));
    $('summary-dialog').close();
    status('Session summary posted.');
  } catch (error) { $('summary-feedback').textContent = error.message; }
};

// Development mock: a co-op table with three fake connected players, all in this browser tab. Their packets
// land in a small panel where you act as them (answer calls and roll requests, send actions). Nothing leaves
// this tab and no relay or pairing is used.
const mockPlayers = new Set();
function mockTable() {
  const sheet = (draft, extra = {}) => ({ ...normalizeSheet(draft), id: id(), revision: 1, joinable: true, ...extra });
  const ana = sheet({ name: 'Ana Kovač', kind: 'mortal', concept: 'Night-shift nursing student', humanity: 7, health: 'Uninjured', resources: { willpower: 5, willpowerMax: 5 },
    attributes: { Strength: 2, Dexterity: 2, Stamina: 2, Charisma: 2, Manipulation: 2, Appearance: 2, Perception: 3, Intelligence: 3, Wits: 2 }, abilities: { Medicine: 3, Alertness: 2, Empathy: 2, Drive: 1 } });
  const ben = sheet({ name: 'Ben Ruiz', clan: 'Brujah', generation: 12, concept: 'Bouncer with a grudge', humanity: 6, damage: { bashing: 2 }, resources: { blood: 8, bloodMax: 11, willpower: 4, willpowerMax: 4 },
    attributes: { Strength: 3, Dexterity: 3, Stamina: 3, Charisma: 2, Manipulation: 2, Appearance: 2, Perception: 2, Intelligence: 2, Wits: 3 }, abilities: { Brawl: 3, Intimidation: 2, Streetwise: 2, Athletics: 2 } });
  const cleo = sheet({ name: 'Cleo Hart', clan: 'Toreador', generation: 11, concept: 'Gallery owner', humanity: 7, damage: { lethal: 1, aggravated: 1 }, resources: { blood: 10, bloodMax: 12, willpower: 6, willpowerMax: 6 },
    attributes: { Strength: 1, Dexterity: 3, Stamina: 2, Charisma: 3, Manipulation: 3, Appearance: 4, Perception: 3, Intelligence: 2, Wits: 2 }, abilities: { Expression: 3, Etiquette: 3, Subterfuge: 2, Empathy: 2 } });
  const sheets = [ana, ben, cleo];
  const seats = sheets.map((item, n) => ({ id: id(), token: id(), name: 'Mock player ' + (n + 1), character: item.name, sheetId: item.id }));
  let table = { id: id(), title: 'Mock co-op table', rules: 'v20@1', sheets, seats, entries: [{ id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', audience: '', at: Date.now(),
    text: 'Development table. Three mock players sit here; act as them in the Mock players panel. Try Health, Phone, calls and roll requests.' }] };
  table = World.setClock(table, '1999-03-12T22:30', 'Mock night', id(), Date.now());
  table = World.addContact(table, { name: 'Iona' }, id());
  table = World.addContact(table, { name: 'Landlord', owner: ana.id }, id());
  const debt = id();
  table = World.addAccount(table, { owner: ana.id, name: 'Student debt', kind: 'debt' }, debt);
  table = World.book(table, debt, '-24000', 'Loan', id(), Date.now());
  table = World.book(table, ana.id, '180', 'Wages', id(), Date.now());
  for (const item of sheets) table = World.ensureOwnNumber(table, item.id);
  return table;
}
async function openMockTable() {
  try {
    const existing = read('v20-mock');
    const saved = validId(existing) && readTable(existing);
    const table = saved?.seats?.length ? saved : mockTable();
    await openHost(table, !saved, 'local');
    if (host?.id !== table.id) return;
    write('v20-mock', table.id);
    $('enable-coop').onclick();
    startMockPlayers();
  } catch (error) { status(error.message); }
}
function startMockPlayers() {
  stopMockPlayers();
  for (const seat of host.seats.filter(item => item.sheetId && !item.banned)) {
    const peer = { mock: true, features: true, editMessages: true, portraits: true, characterReset: false, closed: false, closing: false, relayId: 'mock-' + seat.id,
      log: [], check: null, call: null, sheet: null };
    peer.relay = { active: true, asHost: true, players: new Map(), rejected: new Set(), outbox: { push: ({ packet }) => { try { mockReceive(peer, packet); } catch (error) { console.warn(error); } } } };
    peers.add(peer);
    mockPlayers.add(peer);
    admit(peer, seat);
  }
  syncGuestCharacters();
  broadcastWorld();
  $('mock-panel').hidden = false;
  renderMockPanel();
}
function stopMockPlayers() {
  for (const peer of mockPlayers) { peer.closed = true; peers.delete(peer); }
  mockPlayers.clear();
  $('mock-panel').hidden = true;
}
// What a mock player's screen would get from the Storyteller.
function mockReceive(peer, packet) {
  if (!packet || typeof packet !== 'object') return;
  const short = packet.type === 'entry' ? 'entry: ' + String(packet.entry?.text ?? '').slice(0, 60) :
    packet.type === 'call' ? 'call: ' + packet.call?.state + (packet.call?.name ? ' from ' + packet.call.name : '') :
    packet.type === 'roll-request' ? 'roll request: ' + (packet.check?.label ?? 'cancelled') :
    packet.type === 'your-sheet' ? 'sheet: ' + (packet.sheet?.name ?? '') :
    packet.type === 'audio' ? (packet.cue?.kind === 'music' ? 'music: ' + (ChronicleAudio.label(packet.cue.id) || 'silence') : 'sound: ' + ChronicleAudio.label(packet.cue?.id)) : packet.type;
  // Repeated packets (world updates) collapse into one line with a count.
  const last = peer.log[0]?.match(/^(.*?)(?: ×(\d+))?$/u);
  if (last && last[1] === short) peer.log[0] = short + ' ×' + (Number(last[2] ?? 1) + 1);
  else peer.log = [short, ...peer.log].slice(0, 6);
  if (packet.type === 'roll-request') peer.check = packet.check && validId(packet.check.id) ? packet.check : null;
  if (packet.type === 'your-sheet') peer.sheet = packet.sheet;
  if (packet.type === 'call') peer.call = packet.call?.state === 'ended' ? null : packet.call;
  if (!$('mock-panel').hidden) void Promise.resolve().then(renderMockPanel);
}
function mockAct(peer, packet) {
  try { receiveHost(peer, packet); } catch (error) { status(error.message); }
  renderMockPanel();
}
function renderMockPanel() {
  const list = $('mock-list');
  list.replaceChildren();
  for (const peer of mockPlayers) {
    const seat = host?.seats.find(item => item.id === peer.seat);
    if (!seat) continue;
    const row = element('li', '', 'mock-player');
    const sheet = seatSheet(seat);
    const head = element('div', '', 'mock-head');
    head.append(element('strong', seat.character), element('small', seat.name + (sheet ? ' · ' + healthLabel(healthState(sheet)) : '')));
    row.append(head);
    const tools = element('div', '', 'mock-tools');
    if (peer.call?.state === 'ringing') tools.append(playerButton('Answer ' + peer.call.name, () => mockAct(peer, { type: 'call-answer', id: peer.call.id, accept: true }), 'small'),
      playerButton('Decline', () => mockAct(peer, { type: 'call-answer', id: peer.call.id, accept: false }), 'ghost small'));
    if (peer.call?.state === 'active') tools.append(playerButton('Hang up', () => mockAct(peer, { type: 'call-end', id: peer.call.id }), 'ghost small'));
    if (peer.check) tools.append(playerButton('Roll: ' + peer.check.label.slice(0, 40), () => { const check = peer.check; peer.check = null; mockAct(peer, { type: 'answer-roll', id: check.id, decline: false, willpower: false }); }, 'small'),
      playerButton('Decline roll', () => { const check = peer.check; peer.check = null; mockAct(peer, { type: 'answer-roll', id: check.id, decline: true }); }, 'ghost small'));
    const form = element('form', '', 'mock-say');
    const input = document.createElement('input');
    input.placeholder = 'Act as ' + seat.character;
    input.maxLength = 500;
    input.setAttribute('aria-label', 'Action for ' + seat.character);
    const send = element('button', 'Send', 'ghost small');
    form.append(input, send);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      mockAct(peer, { type: 'action', id: id(), text, style: '', private: false });
    });
    row.append(tools, form);
    const log = element('ol', '', 'mock-log');
    for (const line of peer.log) log.append(element('li', line));
    row.append(log);
    list.append(row);
  }
}
$('mock-coop').onclick = openMockTable;
$('mock-close').onclick = () => { $('mock-panel').hidden = true; };
$('mock-reconnect').onclick = () => { if (host && sessionMode === 'coop') startMockPlayers(); };
$('recap-dismiss').onclick = () => { $('recap-offer').hidden = true; };
$('ai-status').onclick = () => $('storyteller-settings').onclick();
$('storyteller-stop').onclick = () => { cancelStoryteller(); $('storyteller-status').textContent = 'AI stopped. Any recorded roll stays in the journal.'; refreshTurnUI(); };
$('storyteller-discard').onclick = () => {
  if (aiDraft?.proposal.kind === 'research') researchedTurn = aiDraft.turnId;
  cancelStoryteller(); refreshTurnUI();
};
$('storyteller-apply').onclick = () => {
  const draft = aiDraft;
  if (!draft || draft.turnId !== ChronicleTurns.active(host)?.id) return;
  try {
    if (draft.proposal.kind === 'research') {
      researchedTurn = draft.turnId;
      void runStoryteller(null,{source:draft.proposal.source,query:draft.proposal.query});
    } else if (draft.proposal.kind === 'roll') {
      localTurnRoll(draft.proposal);
      $('storyteller-status').textContent = 'Roll saved. Waiting for the consequence...';
      void runStoryteller();
    }
  } catch (error) { $('storyteller-status').textContent = error.message; }
};


let gmReview = null;
let gmRun = null;
function openGmFlag(entryId) {
  const turn = ChronicleTurns.gmTurn(host,entryId);
  if (!turn || sessionMode !== 'local' || $('gm-flag-dialog').open) return;
  gmReview = {tableId:host.id,entryId};
  $('gm-flag-category').value = turn.gmFlag?.category ?? 'rules';
  $('gm-flag-note').value = turn.gmFlag?.note ?? '';
  const revise = Boolean(currentAI()?.model && !aiRun && ChronicleTurns.canCorrect(host,entryId));
  $('gm-flag-submit').disabled = false;
  $('gm-flag-submit').textContent = revise ? 'Flag & ask GM to correct' : 'Save flag';
  $('gm-flag-help').textContent = revise
    ? 'The GM can revise this reply using the same recorded roll. No new roll or resource change.'
    : 'This flag is saved locally. Earlier replies are not rewritten after play moves on.';
  $('gm-flag-status').textContent = turn.gmFlag?.correctedAt ? 'A correction was already saved.' : '';
  $('gm-flag-dialog').showModal();
}
function cancelGmFlag() {
  gmRun?.abort();
  gmRun = null;
  gmReview = null;
  if ($('gm-flag-dialog').open) $('gm-flag-dialog').close();
}
$('gm-flag-close').onclick = cancelGmFlag;
$('gm-flag-dialog').addEventListener('close', () => { if (!$('gm-flag-dialog').open) cancelGmFlag(); });
$('gm-flag-form').addEventListener('submit',async event => {
  event.preventDefault();
  const review = gmReview;
  if (gmRun || !review || host?.id !== review.tableId) return;
  const feedback = $('gm-flag-status');
  const {entryId} = review;
  let run, timeout;
  try {
    setHost(ChronicleTurns.flagGm(host,entryId,$('gm-flag-category').value,$('gm-flag-note').value,Date.now()));
    const table = host;
    const turn = ChronicleTurns.gmTurn(table,entryId);
    const prior = table.entries.find(row => row.id === entryId);
    replaceJournalEntry(prior);
    const config = currentAI();
    if (!config?.model || aiRun || !ChronicleTurns.canCorrect(table,entryId)) {
      feedback.textContent = 'Flag saved. The journal and rolls were not changed.';
      return;
    }
    run = new AbortController();
    gmRun = run;
    timeout = setTimeout(() => run.abort(),180000);
    $('gm-flag-submit').disabled = true;
    feedback.textContent = 'Flag saved. The Storyteller is revisiting the reply...';
    const action = table.entries.find(row => row.id === turn.actionId);
    const receipt = table.entries.find(row => row.id === turn.rollId)?.receipt;
    const scenario = table.scenarioId ? await scenarioGuide(table) : null;
    const guide = scenario?.guide;
    if (gmRun !== run || gmReview !== review || host !== table) return;
    const query = [action.text,turn.gmFlag.note,prior.text].filter(Boolean).join(' ');
    const canon = table.canon ? ChronicleCanon.lookup(ChronicleCanon.validate(table.canon),query,{forModel:true}) : null;
    const checkpoint = table.canonCheckpoint?.commit === (canon?.commit ?? null) ? table.canonCheckpoint : null;
    const proposal = await ChronicleStoryteller.requestProposal({endpoint:config.endpoint,provider:config.provider,model:config.model,action:action.text,
      character:tableSheets().find(sheet => sheet.id === turn.actorId),canon,checkpoint,receipt,signal:run.signal,
      correction:{category:turn.gmFlag.category,note:turn.gmFlag.note,previous:prior.text},
      archiveScene:ArchiveScene.context(table,turn.id), sceneState:SceneLog.state(table),
      profile:config.profiles?.[modelProfileKey(config.endpoint ?? defaultStorytellerEndpoint(config.provider),config.model,config.provider)],
      systemPrompt:config.prompts?.[table.id], scenarioGuide:guide, scenarioId:scenario?.scenarioId, responseLanguage:scenario?.language,
      ...(guide ? { historyLimit: 36 } : {}),
      compaction:contextSettings(config),
      onContext: report => {
        if (gmRun === run && gmReview === review && host === table) { aiContextReport = {table:table.id,report}; renderContextMeter(); }
      },
      entries:ChronicleTurns.visible(table).filter(row => row.turnId !== turn.id && ChronicleTurns.shared(row))});
    if (gmRun !== run || gmReview !== review || !$('gm-flag-dialog').open) return;
    if (host !== table) throw Error('The table changed while the GM was reviewing. The original reply was kept.');
    const next = ChronicleTurns.correctGm(table,entryId,proposal.text,Date.now(),ChronicleCanon.evidence(canon,proposal.sourceIds));
    setHost(next.table);
    replaceJournalEntry(next.entry);
    feedback.textContent = 'Reply corrected. Recorded rolls and resources are unchanged.';
  } catch (error) {
    if (gmReview === review) feedback.textContent = run?.signal.aborted ? 'Review stopped. The flag is saved; the original reply stayed.' : error.message;
  } finally {
    clearTimeout(timeout);
    if (gmRun === run) gmRun = null;
    if (gmReview === review) $('gm-flag-submit').disabled = false;
  }
});

function storeV20Roll(type, requestId, request, normalized, character) {
  const { audience } = request;
  const { difficulty, specialty } = normalized;
  checkAudience(audience);
  const rules = rulesets['v20@1'];
  const pool = rules.pool(normalized);
  if (!pool) throw Error('The dice pool is empty. Add at least one dot.');
  const raw = rollV20(pool, difficulty, specialty);
  const result = request.willpower === true ? resolveV20(raw.dice, difficulty, specialty, true) : raw;
  const receipt = Object.freeze({ type, requestId, rng: 'Web Crypto getRandomValues', request: Object.freeze(request), ...(character ? { character: Object.freeze({ ...character, pool, ...normalized }) } : {}), result });
  const heading = [character?.name, rules.title(normalized), request.stakes].filter(Boolean).join(': ');
  const text = heading + '\n[' + result.dice.join(', ') + '] \u00b7 Difficulty ' + difficulty + (specialty ? ' \u00b7 Specialty' : '') + '\n' + formatOutcome(result) + (result.willpower_success ? ' (+1 Willpower success)' : '');
  commit({ id: requestId, kind: 'roll', author: 'Storyteller', text, audience, receipt });
  return receipt;
}

$('roll').addEventListener('submit', event => {
  event.preventDefault();
  if (!host || !$('mechanics').open) return;
  if ($('roll-target').value) { requestRoll(); return; }
  if ($('roll-button').disabled) return;
  $('roll-error').textContent = '';
  try {
    const rules = rulesets[host.rules];
    const values = rollValues();
    if (host.rules === 'v20@1') {
      const sheet = selectedSheet();
      const args = [values, clean($('stakes').value, 80), $('audience').value];
      if (sessionMode === 'local' && ChronicleTurns.active(host)) localTurnRoll({...values, stakes:args[1],
        specialty: !$('roll').elements.namedItem('specialty').disabled && values.specialty === true,
        willpower: !$('roll-willpower').disabled && $('roll-willpower').checked === true });
      else if (sheet) { executeSheetV20Roll(id(), sheet.id, ...args, { willpower: !$('roll-willpower').disabled && $('roll-willpower').checked === true }); afterWillpowerChange(); }
      else executeManualV20Roll(id(), ...args);
    } else {
      const outcome = rules.roll(values);
      const heading = clean($('stakes').value, 80) || 'Dice roll';
      commit({ id: id(), kind: 'roll', author: 'Storyteller', text: heading + '\n' + outcome, audience: $('audience').value });
    }
    $('stakes').value = '';
    showDice(false);
    $('entry').focus();
  } catch (error) { $('roll-error').textContent = error.message; }
});
$('roll').addEventListener('input', event => { if (event.target === $('roll-check')) return; $('roll-error').textContent = ''; updateRoll(); });

$('roll-check').addEventListener('change', () => applyCheck($('roll-check').value));
function refreshRollTargets(selection = "") {
  const picker = $("roll-target");
  picker.replaceChildren();
  option(picker, "", "Roll yourself");
  if (sessionMode === "coop" && host?.rules === "v20@1" && groupSeats().length > 1) option(picker, "group", "Several players at once");
  if (sessionMode === "coop" && host?.rules === "v20@1") {
    for (const seat of host.seats) if (!seat.banned && connectedSeat(seat.id)?.features && seatSheet(seat)) {
      option(picker, seat.id, seat.character + " (" + seat.name + ")");
    }
  }
  picker.value = [...picker.options].some(option => option.value === selection) ? selection : "";
  $("roll-target-row").hidden = picker.options.length <= 1;
  renderGroupChoices();
}
const checkLabel = check => [check.attribute, check.ability].filter(Boolean).join(" + ");
function sendCheck(peer) {
  const check = rollRequests.get(peer.seat);
  send(peer, { type: "roll-request", check: check ? { id: check.id, label: checkLabel(check) + " / " + check.pool + "d10 / Difficulty " + check.effectiveDifficulty + (check.stakes ? ": " + check.stakes : "") } : null });
}
function requestRoll() {
  if (!host || !$("mechanics").open || $("request-roll").disabled) return;
  $("roll-error").textContent = "";
  if ($("roll-target").value === "group") return requestGroupRoll();
  try {
    const seat = host.seats.find(item => item.id === $("roll-target").value && !item.banned);
    const peer = connectedSeat(seat?.id);
    const sheet = seatSheet(seat);
    if (!seat || !peer?.features || !sheet) throw Error("That player needs to be connected with a selected sheet.");
    if (rollRequests.has(seat.id)) {
      rollRequests.delete(seat.id);
      status("Roll request cancelled.");
    } else {
      const {attribute, ability, difficulty} = rollValues();
      const audience = $("audience").value;
      if (audience && audience !== seat.id) throw Error("A private roll must use this player as its audience.");
      const pool = derivePool(sheet, attribute, ability, difficulty);
      rollRequests.set(seat.id, { id: id(), sheetId: sheet.id, revision: sheet.revision, attribute, ability, difficulty, audience,
        stakes: clean($("stakes").value, 80), pool: pool.attributeDots + pool.abilityDots, effectiveDifficulty: pool.difficulty });
      status("Roll requested from " + seat.character + ".");
      $("stakes").value = "";
    }
    sendCheck(peer);
    showDice(false);
  } catch (error) { $("roll-error").textContent = error.message; }
}
function answerCheck(peer, requestId, decline = false, willpower = false) {
  const check = rollRequests.get(peer.seat);
  if (!check || check.id !== requestId) return sendCheck(peer);
  const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
  if (!seat) throw Error('Your seat is not available.');
  if (decline) {
    rollRequests.delete(peer.seat);
    sendCheck(peer);
    if (check.group) groupAnswer(check, 'Declined');
    else notify(seat.character + ' declined ' + checkLabel(check) + '.');
    if ($('mechanics').open) updateRoll();
    return;
  }
  const sheet = seatSheet(seat);
  if (sheet?.id !== check.sheetId || sheet.revision !== check.revision) {
    rollRequests.delete(peer.seat);
    groupAnswer(check, 'Sheet changed, ask again');
    throw Error("The character sheet changed. Ask the Storyteller for a new roll request.");
  }
  executeSheetV20Roll(check.id, sheet.id, check, check.stakes, check.audience, { willpower });
  rollRequests.delete(peer.seat);
  const result = host.entries.find(entry => entry.id === check.id)?.text.split('\n').at(-1) ?? 'Rolled';
  if (check.group) groupAnswer(check, result);
  if (willpower) afterWillpowerChange();
  sendCheck(peer);
  if (!check.group) notify(seat.character + ' rolled ' + checkLabel(check) + ': ' + result + '.');
  if ($('mechanics').open) updateRoll();
}
function setGuestCheckBusy(busy) {
  $('guest-check-roll').disabled = busy;
  $('guest-check-decline').disabled = busy;
  $('guest-check-roll').textContent = busy ? 'Rolling…' : 'Roll the dice';
}
// A roll request fills the player's screen so it cannot be missed. "Read the journal first" shrinks it to a
// bar at the top of the journal; the request stays until the player rolls or declines.
function showGuestCheck() {
  const check = guest?.check;
  const panel = $('guest-check');
  const wasHidden = panel.hidden;
  panel.hidden = !check;
  $('guest-check-text').textContent = check?.label ?? '';
  if (!check) { panel.removeAttribute('data-minimized'); placeGuestCheck(); clearTurnSignal(); return; }
  // "Wits + Alertness / 4d10 / Difficulty 6: what it is for"
  const [traits, pool = '', rest = ''] = check.label.split(' / ');
  const colon = rest.indexOf(': ');
  $('guest-check-title').textContent = traits;
  $('guest-check-pool').textContent = [pool.replace('d10', ' dice'), colon >= 0 ? rest.slice(0, colon) : rest].filter(Boolean).join(' · ');
  $('guest-check-stakes').textContent = colon >= 0 ? rest.slice(colon + 2) : '';
  $('guest-check-stakes').hidden = colon < 0;
  if (wasHidden) {
    panel.removeAttribute('data-minimized');
    $('guest-check-later').textContent = 'Read the journal first';
    placeGuestCheck();
    clearTurnSignal();
    ChronicleAudio.play('turn');
    if (typeof document.title === 'string' && !document.title.startsWith('● ')) document.title = '● ' + document.title;
    $('guest-check-roll').focus?.();
  }
}
// Full size it sits in the browser's top layer, above every panel and tab on phones too.
function placeGuestCheck() {
  const panel = $('guest-check');
  const full = !panel.hidden && !panel.hasAttribute?.('data-minimized');
  try {
    if (full && !panel.matches?.(':popover-open')) panel.showPopover?.();
    if (!full && panel.matches?.(':popover-open')) panel.hidePopover?.();
  } catch { /* Without popover support it stays in the page. */ }
}
$('guest-check-later').onclick = () => {
  const panel = $('guest-check');
  const small = panel.hasAttribute?.('data-minimized');
  panel.toggleAttribute('data-minimized', !small);
  $('guest-check-later').textContent = small ? 'Read the journal first' : 'Show the roll';
  placeGuestCheck();
  if (small) $('guest-check-roll').focus?.();
};
function respondToCheck(decline) {
  if (!guest?.check || !guest.admitted || guest.peer.closed) return;
  setGuestCheckBusy(true);
  if (!decline) guest.awaitRoll = guest.check.id;
  send(guest.peer, { type: "answer-roll", id: guest.check.id, ...(decline ? { decline: true } : !$('guest-check-wp-row').hidden && $('guest-check-willpower').checked ? { willpower: true } : {}) });
  $('guest-check-willpower').checked = false;
}
// Shows the Willpower choice on a requested roll when the guest's sheet has Willpower left.
function refreshGuestWillpower() {
  const left = guest?.sheet?.resources?.willpower;
  $('guest-check-wp-row').hidden = !guest?.check || !(left > 0);
  $('guest-check-wp-left').textContent = left > 0 ? '(' + left + ' left)' : '';
}
// Balances changed outside a booking: refresh this screen and the players' sheets.
function afterWillpowerChange() {
  refreshActiveCharacter();
  if (sessionMode === 'coop') syncGuestCharacters();
  if ($('mechanics').open) updateRoll();
}
$('guest-check-roll').onclick = () => respondToCheck(false);
$('guest-check-decline').onclick = () => respondToCheck(true);
$("request-roll").onclick = requestRoll;
$("roll-target").onchange = () => { $("roll-error").textContent = ""; updateRoll(); };
$("tool-dice").onclick = () => host ? showDice(true) : openPlayerRoll();

// Free rolls: a player picks a pool from their own sheet; the Storyteller's table rolls it into the journal.
function refreshPlayerRoll() {
  if (host) return;
  $('tool-dice').hidden = !(guest?.admitted && guest.freeRoll && guest.sheet);
  refreshMobileTabs();
  if ($('player-roll-dialog').open && $('tool-dice').hidden) $('player-roll-dialog').close();
}
function openPlayerRoll(attribute = '', ability = '') {
  const sheet = guest?.sheet;
  if (!sheet || !guest.freeRoll) return;
  const traits = $('player-roll-attribute');
  const skills = $('player-roll-ability');
  // Grouped like the sheet, each with this character's rating, so the pool is clear before rolling.
  const keep = [traits.value, skills.value];
  const fill = (select, groups, none) => {
    select.replaceChildren();
    if (none) option(select, '', none);
    for (const [group, list] of Object.entries(groups)) {
      const box = document.createElement('optgroup');
      box.label = group;
      for (const name of list) {
        const dots = traitDots(sheet, name);
        const item = document.createElement('option');
        item.value = name;
        item.textContent = name + (Number.isInteger(dots) ? ' · ' + dots : '');
        box.append(item);
      }
      select.append(box);
    }
  };
  fill(traits, rollTraits);
  fill(skills, rollAbilities, 'No ability');
  traits.value = attribute || keep[0] || 'Dexterity';
  skills.value = attribute ? ability ?? '' : keep[1] ?? '';
  renderRecentRolls(sheet);
  $('player-roll-error').textContent = '';
  $('player-roll-wp-row').hidden = !(sheet.resources?.willpower > 0);
  $('player-roll-willpower').checked = false;
  updatePlayerRoll();
  if (!$('player-roll-dialog').open) $('player-roll-dialog').showModal();
}
// The last few pools a player rolled with this character, one tap to set them again. Kept on this device only.
const recentRollsKey = sheet => 'recent-rolls:' + sheet.id;
function recentRolls(sheet) {
  let list = [];
  try { list = read(recentRollsKey(sheet)) ?? []; } catch { return []; }
  return Array.isArray(list) ? list.filter(item => item && typeof item.attribute === 'string' && typeof item.ability === 'string' && Number.isInteger(item.difficulty)).slice(0, 6) : [];
}
function rememberRoll(sheet, values) {
  if (!sheet?.id) return;
  const same = item => item.attribute === values.attribute && item.ability === values.ability && item.difficulty === values.difficulty;
  const list = [{ attribute: values.attribute, ability: values.ability, difficulty: values.difficulty }, ...recentRolls(sheet).filter(item => !same(item))].slice(0, 6);
  try { write(recentRollsKey(sheet), list); } catch { /* Only a shortcut. */ }
}
function renderRecentRolls(sheet) {
  const box = $('player-roll-recent');
  const list = recentRolls(sheet);
  box.hidden = !list.length;
  box.replaceChildren(...(list.length ? [element('small', 'Again:', 'pool-hints-label')] : []), ...list.map(item => {
    const label = item.attribute + (item.ability ? ' + ' + item.ability : '') + ' · ' + item.difficulty;
    const chip = playerButton(label, () => {
      $('player-roll-attribute').value = item.attribute;
      $('player-roll-ability').value = item.ability;
      $('player-roll-difficulty').value = String(item.difficulty);
      updatePlayerRoll();
      $('player-roll-send').focus();
    }, 'ghost small pool-hint');
    chip.title = item.attribute + (item.ability ? ' + ' + item.ability : '') + ', difficulty ' + item.difficulty;
    return chip;
  }));
}
function playerRollValues() {
  return { attribute: $('player-roll-attribute').value, ability: $('player-roll-ability').value, difficulty: Number($('player-roll-difficulty').value) };
}
function updatePlayerRoll() {
  const { attribute, ability, difficulty } = playerRollValues();
  let ready = false;
  try {
    const pool = derivePool(guest.sheet, attribute, ability, difficulty);
    $('player-roll-pool').textContent = (pool.attributeDots + pool.abilityDots) + ' dice · Difficulty ' + pool.difficulty;
    ready = true;
  } catch (error) { $('player-roll-pool').textContent = error.message; }
  $('player-roll-send').disabled = !ready;
}
function sendPlayerRoll() {
  try {
    if (!guest?.admitted || guest.peer.closed) throw Error('You are not connected to the table.');
    const values = playerRollValues();
    derivePool(guest.sheet, values.attribute, values.ability, values.difficulty);
    const rollId = id();
    guest.awaitRoll = rollId;
    send(guest.peer, { type: 'free-roll', id: rollId, ...values, stakes: clean($('player-roll-stakes').value, 80),
      ...(!$('player-roll-wp-row').hidden && $('player-roll-willpower').checked ? { willpower: true } : {}) });
    rememberRoll(guest.sheet, values);
    $('player-roll-stakes').value = '';
    $('player-roll-dialog').close();
    status('Rolling…');
  } catch (error) { $('player-roll-error').textContent = error.message; }
}
for (const key of ['player-roll-attribute', 'player-roll-ability', 'player-roll-difficulty']) $(key).addEventListener('input', updatePlayerRoll);
for (const key of ['player-roll-attribute', 'player-roll-ability']) $(key).addEventListener('change', updatePlayerRoll);
$('player-roll-form').addEventListener('submit', event => { event.preventDefault(); sendPlayerRoll(); });
// Host side of a free roll: only the player's own sheet, in the table journal.
function freeRoll(peer, packet) {
  if (host.rules !== 'v20@1') throw Error('This table does not use V20 sheets.');
  if (!validId(packet.id) || typeof packet.attribute !== 'string' || typeof packet.ability !== 'string') throw Error('Invalid roll.');
  const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
  const sheet = seatSheet(seat);
  if (!seat || !sheet) throw Error('Choose a character before you roll.');
  const values = { attribute: packet.attribute, ability: packet.ability, difficulty: packet.difficulty };
  executeSheetV20Roll(packet.id, sheet.id, values, clean(packet.stakes ?? '', 80), '', { willpower: packet.willpower === true });
  if (packet.willpower === true) afterWillpowerChange();
  const result = host.entries.find(entry => entry.id === packet.id)?.text.split('\n').at(-1) ?? 'Rolled';
  notify(seat.character + ' rolled ' + checkLabel(values) + ': ' + result + '.');
}
for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => { setMode(button.dataset.mode); saveComposerDraft(); };
$('tool-private').onclick = () => {
  if ($('audience-field').hidden) {
    if ($('audience').options.length < 2) return status('There is no player seat to write to yet.');
    $('audience-field').hidden = false;
    $('audience').selectedIndex = 1;
  } else {
    $('audience-field').hidden = true;
    $('audience').value = '';
  }
  markAudience();
  saveComposerDraft();
};
$('pairing-fallback').checked = pairingEnabled;
$('pairing-fallback').disabled = lanGuestPage;
$('pairing-fallback').onchange = () => {
  pairingEnabled = $('pairing-fallback').checked;
  try { localStorage.setItem(pairingSetting, pairingEnabled ? 'on' : 'off'); } catch { /* Applies to this tab only. */ }
  if (!pairingEnabled && activeInvite) drop(activeInvite, 'Invite canceled.');
  updateInviteControls();
};
updateInviteControls();

async function copyField(field, reveal, announce = status) {
  try { await navigator.clipboard.writeText(field.value); announce('Copied.'); }
  catch {
    if (reveal) reveal.open = true;
    field.select();
    announce('Selected. Press Ctrl+C or use your browser’s copy command.');
  }
};
$('copy').onclick = () => copyField($('code'), $('outgoing-code'), host ? inviteStatus : status);
$('copy-relay').onclick = () => copyField($('relay-link'), undefined, inviteStatus);
// On phones the system share sheet sends the invite straight to a messenger.
$('share-relay').hidden = typeof globalThis.navigator?.share !== 'function';
$('share-relay').onclick = async () => {
  const url = $('relay-link').value;
  if (!url) return;
  try { await navigator.share({ title: 'ChronicleDesk: ' + (host?.title ?? 'Chronicle'), text: 'Join my chronicle at ChronicleDesk.', url }); }
  catch (error) { if (error?.name !== 'AbortError') copyField($('relay-link'), undefined, inviteStatus); }
};

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function outgoingPairingFile() {
  if ($('outgoing').hidden || !outgoingPairingType) return null;
  return new File([$('code').value + '\n'], `ChronicleDesk-${outgoingPairingType}.txt`, { type: 'text/plain' });
}

$('save-pairing-file').onclick = () => {
  const file = outgoingPairingFile();
  if (file) downloadFile(file, file.name);
};
acceptPairingFile('offer', () => host || guest || openingHost ? null : screen,
  code => decode(code, 'offer'), 'Offer loaded. Enter your display name and select Generate answer.');
acceptPairingFile('answer', () => host && !activeInvite?.applying ? activeInvite ?? null : null,
  currentAnswer, 'Answer loaded. Select Connect player.');

let ruleLookup = null;
function renderRules() {
  ruleLookup?.abort();
  ruleLookup = null;
  $('rules-local-results').replaceChildren();
  $('rules-search-local').hidden = !ChronicleStoryteller.canResearch();
  $('rules-search-local').disabled = $('rules-query').value.trim().length < 3;
  const arena = $('rules-results');
  const matches = ChronicleReference.search($('rules-query').value);
  arena.replaceChildren();
  $('rules-count').textContent = matches.length ? matches.length + (matches.length === 1 ? ' rule' : ' rules') : 'No matches. Try a trait or mechanic name.';
  for (const [category, title, pages, body, , pdfPages] of matches) {
    const card = element('article', '', 'rule-reference');
    card.append(element('h3', title), element('p', body), element('small', category + ' / V20 book p. ' + pages + ' (PDF ' + pdfPages + ')'));
    arena.append(card);
  }
}
$('tool-rules').onclick = () => {
  $('table-more').hidePopover?.();
  $('rules-query').value = '';
  renderRules();
  $('rules-dialog').showModal();
};
$('rules-query').oninput = renderRules;
$('rules-search-local').onclick = async () => {
  const box = $('rules-local-results');
  const controller = new AbortController();
  ruleLookup?.abort();
  ruleLookup=controller;
  box.replaceChildren(element('p','Searching the local V20 book…','hint'));
  try {
    const hits=await ChronicleStoryteller.research({source:'rules',query:$('rules-query').value.trim(),signal:controller.signal});
    if (ruleLookup!==controller) return;
    box.replaceChildren();
    if (!hits.length) box.append(element('p','No local passage found. Try the exact name of the rule.','hint'));
    for (const hit of hits) {
      const row=element('article','','rule-reference');
      row.append(element('h3',hit.title),element('p',hit.snippet));
      box.append(row);
    }
  } catch (error) {
    if (ruleLookup===controller) box.replaceChildren(element('p',error.message,'hint'));
  } finally { if(ruleLookup===controller) ruleLookup=null; }
};
$('rules-dialog').addEventListener('close',()=>{ruleLookup?.abort();ruleLookup=null;});
$('close-rules').onclick = () => $('rules-dialog').close();
$('local-transcript').onclick = $('table-transcript').onclick = () => {
  if (!host) return;
  const transcript = new Blob([ChronicleTurns.publicTranscript(host)], { type: 'text/plain;charset=utf-8' });
  downloadFile(transcript, 'ChronicleDesk-transcript-' + host.id + '.txt');
  status('Public transcript downloaded. Private entries are not included.');
};
$('local-backup').onclick = $('backup').onclick = () => {
  try {
    if (!host) return;
    exportTable(host).catch(error => status(error.message));
  } catch (error) { status(error.message); }
};

$('import-chronicle').onclick = () => $('chronicle-file').click();
$('chronicle-file').onchange = async () => {
  if (host || guest || openingHost) return;
  const input = $('chronicle-file');
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > ChronicleBackup.maxFileChars * 2) throw Error('The chronicle backup is too large.');
    const raw = await file.text();
    if (host || guest || openingHost) return;
    const { table, images } = ChronicleBackup.restoreWithImages(raw, id(), id);
    for (const [imageId, data] of Object.entries(images)) await ChroniclePortraits.save(imageId, data).catch(() => {});
    await openHost(table,true,'local');
    if (host?.id === table.id) status('Imported as a separate chronicle. Existing saves were not changed.');
  } catch (error) { status(error.message); }
};

const hasPlayers = () => Boolean(host) && [...peers].some(peer => peer.seat && !peer.closed && !peer.closing);

$('leave').onclick = () => {
  if (hasPlayers()) openConfirm({ action: 'leave' }, 'Close the table?', 'Connected players will be disconnected and need fresh invites to return.', 'Close table');
  else leaveTable();
};

window.addEventListener('beforeunload', event => { if (hasPlayers()) event.preventDefault(); });
$('audience').addEventListener('change', () => { markAudience(); saveComposerDraft(); });
$('entry').addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing && !$('post').disabled) {
    event.preventDefault();
    $('composer').requestSubmit();
  }
});


const sceneNpcLimit = 36;
const npcNames = () => Array.isArray(host?.sceneNpcs) ? host.sceneNpcs : [];
const npcKey = name => name.normalize('NFKC').toLowerCase();
function updateNpcTool() {
  const count = npcNames().length;
  $('scene-npcs-tool').textContent = count ? 'Scene NPCs (' + count + ')' : 'Scene NPCs';
}
function setSceneNpcs(names) {
  if (!host) throw Error('Open a chronicle as Storyteller first.');
  setHost({ ...host, sceneNpcs: names });
  updateNpcTool();
}
function addSceneNpc(value) {
  const parts = value.trim().split(/\s+/).map((part, i) =>
    i && /^(of|the|de|van|von)$/.test(part) ? part : part.replace(/^\p{Ll}/u, letter => letter.toUpperCase()));
  const name = clean(parts.join(' '), 48);
  if (!name || !scriptCue.test(name + ': line')) throw Error('Enter a name such as Vanessa or Dr. Morgan, up to 48 characters.');
  if (npcNames().some(item => npcKey(item) === npcKey(name))) return name + ' is already in this scene.';
  if (npcNames().length >= sceneNpcLimit) throw Error('This scene already has 36 NPCs. Remove a name first.');
  setSceneNpcs([...npcNames(), name]);
  return 'Added ' + name + ' to this scene.';
}
function renderSceneNpcs() {
  $('scene-npc-list').replaceChildren();
  $('scene-npc-empty').hidden = npcNames().length > 0;
  $('clear-scene-npcs').hidden = npcNames().length === 0;
  for (const name of npcNames()) {
    const row = element('li', '', 'scene-npc-row');
    const remove = playerButton('Remove', () => {
      try {
        setSceneNpcs(npcNames().filter(value => value !== name));
        renderSceneNpcs();
        $('scene-npc-name').focus();
        $('scene-npc-feedback').textContent = 'Removed ' + name + '.';
      } catch (error) { $('scene-npc-feedback').textContent = error.message; }
    }, 'ghost');
    remove.setAttribute('aria-label', 'Remove ' + name + ' from the scene');
    row.append(element('strong', name), remove);
    $('scene-npc-list').append(row);
  }
}
$('scene-npcs-tool').onclick = () => {
  if (!host || $('scene-npcs-dialog').open) return;
  $('scene-npc-feedback').textContent = '';
  $('scene-npc-name').value = '';
  renderSceneNpcs();
  $('scene-npcs-dialog').showModal();
};
$('close-scene-npcs').onclick = $('done-scene-npcs').onclick = () => $('scene-npcs-dialog').close();
$('clear-scene-npcs').onclick = () => {
  try {
    setSceneNpcs([]);
    renderSceneNpcs();
    $('scene-npc-name').focus();
    $('scene-npc-feedback').textContent = 'Scene list cleared.';
  } catch (error) { $('scene-npc-feedback').textContent = error.message; }
};
$('scene-npc-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    $('scene-npc-feedback').textContent = addSceneNpc($('scene-npc-name').value);
    $('scene-npc-name').value = '';
    renderSceneNpcs();
    $('scene-npc-name').focus();
  } catch (error) { $('scene-npc-feedback').textContent = error.message; }
});

const npcCommand = text => /^\/npc(?:[ \t]+([^\r\n]*))?$/i.exec(text.trim());
function handleNpcCommand(editor) {
  if (!host) return false;
  const command = npcCommand(editor.value);
  if (!command) return false;
  const feedback = $(editor.id === 'turn-consequence' ? 'turn-feedback' : 'send-state');
  try {
    feedback.textContent = addSceneNpc(command[1] ?? '');
    editor.value = '';
    if (editor.id === 'entry') saveComposerDraft();
    hideNpcSuggestions(editor);
  } catch (error) { feedback.textContent = error.message; }
  editor.focus();
  return true;
}
const isSceneEditor = editor => Boolean(host && (editor.id === 'turn-consequence' || mode === 'narration'));
const npcBox = editor => $(editor.id + '-npc-suggestions');
function hideNpcSuggestions(editor) {
  const box = npcBox(editor);
  box.hidden = true;
  box.replaceChildren();
}
function npcMatch(editor) {
  if (!isSceneEditor(editor) || editor.selectionStart !== editor.selectionEnd) return null;
  const end = editor.selectionStart;
  if (!Number.isInteger(end) || (end < editor.value.length && editor.value[end] !== '\n')) return null;
  const lineStart = end ? editor.value.lastIndexOf('\n', end - 1) + 1 : 0;
  const line = editor.value.slice(lineStart, end);
  const prefix = line.trim();
  if (!prefix || prefix.includes(':') || prefix.startsWith('/') || prefix.startsWith('\\')) return null;
  const lowered = npcKey(prefix);
  const scene = npcNames();
  const cast = ChronicleNpcs.list(host).filter(npc => npc.status === 'active' && !scene.some(name => npcKey(name) === npcKey(npc.name))).map(npc => npc.name);
  const names = scene.filter(name => npcKey(name).startsWith(lowered));
  names.sort((left, right) => Number(npcKey(right) === lowered) - Number(npcKey(left) === lowered) || left.localeCompare(right));
  names.push(...cast.filter(name => npcKey(name).startsWith(lowered)).sort((left, right) => left.localeCompare(right)));
  return names.length ? { start: lineStart + line.length - line.trimStart().length, end, names } : null;
}
function applyNpcSuggestion(editor, match, name) {
  const cue = name + ': ';
  if (editor.value.length - (match.end - match.start) + cue.length > editor.maxLength) {
    hideNpcSuggestions(editor);
    return false;
  }
  editor.setRangeText(cue, match.start, match.end, 'end');
  hideNpcSuggestions(editor);
  editor.focus();
  return true;
}
function renderNpcSuggestions(editor) {
  hideNpcSuggestions(editor);
  const match = npcMatch(editor);
  if (!match) return;
  const box = npcBox(editor);
  box.append(element('span', 'Tab to complete', 'npc-suggestion-hint'));
  for (const name of match.names.slice(0, 6)) {
    const choice = playerButton(name, () => applyNpcSuggestion(editor, match, name), 'npc-suggestion');
    choice.addEventListener('mousedown', event => event.preventDefault());
    box.append(choice);
  }
  box.hidden = false;
}
for (const editor of [$('entry'), $('turn-consequence')]) {
  editor.addEventListener('input', () => renderNpcSuggestions(editor));
  editor.addEventListener('click', () => renderNpcSuggestions(editor));
  editor.addEventListener('blur', event => {
    if (!npcBox(editor).contains(event.relatedTarget)) hideNpcSuggestions(editor);
  });
  editor.addEventListener('keyup', event => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) renderNpcSuggestions(editor);
  });
  editor.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter' && host && npcCommand(editor.value)) {
      event.preventDefault();
      handleNpcCommand(editor);
    } else if (event.key === 'Escape' && !npcBox(editor).hidden) {
      event.preventDefault();
      hideNpcSuggestions(editor);
    } else if (event.key === 'Tab' && !npcBox(editor).hidden) {
      const match = npcMatch(editor);
      if (match && applyNpcSuggestion(editor, match, match.names[0])) event.preventDefault();
    }
  });
}

function leaveTable() {
  screen++;
  dropCall();
  for (const dialog of ['health-dialog', 'phone-dialog', 'sound-dialog', 'notes-dialog', 'presets-dialog', 'combat-dialog', 'summary-dialog']) if ($(dialog).open) $(dialog).close();
  groupRoll = null;
  combatNpcs = [];
  journalFilter = 'all';
  $('journal-filter').value = 'all';
  $('table').removeAttribute('data-player-view');
  for (const panel of ['recap-card', 'combat-bar', 'turn-signal', 'group-roll-panel', 'vitals', 'pool-hints', 'st-bar']) $(panel).hidden = true;
  clearTurnSignal();
  stopMockPlayers();
  tableMusic = null;
  hideSoundAsk();
  ChronicleAudio.playMusic(null);
  heardEntries.clear();
  closeEntryEdit();
  $('entry-menu').hidePopover?.();
  $('table-more').hidePopover?.();
  if ($('scene-npcs-dialog').open) $('scene-npcs-dialog').close();
  if ($('npcs-dialog').open) $('npcs-dialog').close();
  hideNpcSuggestions($('entry'));
  hideNpcSuggestions($('turn-consequence'));
  if ($('mechanics').open) $('mechanics').close();
  if ($('rules-dialog').open) $('rules-dialog').close();
  if ($('character-panel').open) $('character-panel').close();
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  if ($('resources-dialog').open) $('resources-dialog').close();
  if ($('guest-character-dialog').open) $('guest-character-dialog').close();
  $('guest-check').hidden = true;
  rollRequests.clear();
  if ($('turn-dialog').open) $('turn-dialog').close();
  if ($('storyteller-dialog').open) $('storyteller-dialog').close();
  if ($('canon-dialog').open) $('canon-dialog').close();
  cancelStoryteller();
  cloudChoice = null;
  cancelGmFlag();
  document.body.classList.remove('at-table');
  void applyScenarioTheme(null);
  $('recap-offer').hidden = true;
  if ($('recap-dialog').open) $('recap-dialog').close();
  introThen = null;
  if ($('intro-dialog').open) $('intro-dialog').close();
  if ($('world-dialog').open) $('world-dialog').close();
  if (guest) guest.world = null;
  $('world-card').hidden = true;
  closeJournalFind(false);
  delete document.body.dataset.writingRole;
  dismissJoinNotice();
  closeJoinReview();
  moderation = null;
  if ($('moderation-dialog').open) $('moderation-dialog').close();
  stopRelay(relayConnection);
  stopMeteredHost();
  if (host) forgetHostSession(host.id);
  lastPresence = '';
  $('guest-table').hidden = true;
  host = null;
  clearTimeout(guest?.retryTimer);
  if (guest?.peer?.metered || guest?.canResume) rememberMeteredGuest(null);
  guest = null;
  sessionMode = 'guest';
  for (const peer of peers) drop(peer);
  releaseHost?.();
  releaseHost = null;
  $('table').hidden = true;
  $('lobby').hidden = false;
  $('leave').hidden = true;
  $('new-chronicle').hidden = Boolean(relayInvite || meteredInvite);
  updateInviteControls();
  $('invite-status').textContent = '';
  $('outgoing').hidden = true;
  $('answer-form').hidden = true;
  $('start-checks').hidden = true;
  $('relay-share').hidden = true;
  $('relay-link').value = '';
  $('rejoin-metered').hidden = true;
  $('heading').textContent = relayInvite || meteredInvite ? 'Join a table' : lanGuestPage ? 'Join a LAN table' : 'Chronicles';
  $('heading').focus();
  $('subtitle').textContent = relayInvite || meteredInvite ? 'Enter a display name to request a seat.' : lanGuestPage ? 'Guest access on your local network' : 'Saved on this device';
  $('offer').value = '';
  $('offer-file-label').textContent = 'Choose offer file';
  $('offer-paste').open = false;
  status('');
  refreshSaved();
};

function wakeMetered() {
  if (meteredHost && !meteredHost.socket && !meteredHost.ready) {
    const session = meteredHost;
    clearTimeout(session.retryTimer);
    session.retryTimer = null;
    void connectMeteredHost(session).catch(() => scheduleMeteredHost(session));
  }
  if (guest?.canResume && guest.peer?.closed && !guest.peer.closing) {
    guest.failures = 0;
    scheduleMeteredGuest(guest, true);
  }
}
window.addEventListener('online', wakeMetered);
window.addEventListener('pageshow', event => { if (event.persisted) wakeMetered(); });
document.addEventListener?.('visibilitychange', () => { if (!document.hidden) wakeMetered(); });

if (meteredInvite) {
  let name;
  try { name = clean(sessionStorage.getItem(key + 'resume:' + meteredInvite.id), 48); } catch { /* Optional storage. */ }
  if (name) {
    $('relay-name').value = name;
    guest = { table: meteredInvite.table, name, canResume: true, failures: 0 };
    showTable('Rejoin the table', 'Restoring your seat.', false);
    option($('audience'), '', 'Everyone');
    option($('audience'), 'private', 'Storyteller only');
    markAudience();
    scheduleMeteredGuest(guest, true);
  }
} else {
  // A Storyteller tab that was hosting co-op and is reloaded goes straight back to the table and reopens it.
  let hosting = null;
  try { hosting = sessionStorage.getItem(key + 'hosting'); } catch { /* Optional storage. */ }
  const table = validId(hosting) && readHostSession(hosting) ? readTable(hosting) : null;
  if (table) resumeChronicle(table);
}

// Installable web app: offline support on the hosted HTTPS page, and an Install button where the browser offers one.
// The Windows app and paired Wi-Fi serve their own copy and stay without a service worker.
if (globalThis.location?.protocol === 'https:' && !document.documentElement?.hasAttribute?.('data-paired-wifi') && globalThis.navigator?.serviceWorker) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* The page works without it. */ }); });
}
let installPrompt = null;
window.addEventListener?.('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('install-app').hidden = false;
});
window.addEventListener?.('appinstalled', () => { installPrompt = null; $('install-app').hidden = true; status('ChronicleDesk is installed. Open it from your home screen or start menu.'); });
$('install-app').onclick = async () => {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = null;
  $('install-app').hidden = true;
  try { await prompt.prompt(); } catch { /* The browser may refuse a second prompt. */ }
};
