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
  const valid = ['clear', 'humanist', 'book', 'classic', 'typewriter'].includes(value) ? value : 'clear';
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
// The website pages (downloads, FAQ) live only on the web version, not in the desktop app or on a LAN guest page.
if (lanGuestPage || globalThis.location?.hostname === '127.0.0.1' || globalThis.location?.hostname === 'localhost') $('download-windows').hidden = $('nav-help').hidden = true;
// Show the newest desktop release on GitHub next to the download link.
if (!$('download-windows').hidden && typeof fetch === 'function' && globalThis.location?.protocol === 'https:') {
  fetch('https://api.github.com/repos/mahakusaladhamma/chroncile/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-cache' })
    .then(response => response.ok ? response.json() : null)
    .then(release => {
      const version = /^desktop-v(\d+\.\d+\.\d+)$/.exec(release?.tag_name || '')?.[1];
      if (!version) return;
      const link = $('download-windows');
      link.textContent = 'Download app · v' + version;
      const published = Date.parse(release.published_at);
      link.title = 'ChronicleDesk ' + version + (Number.isFinite(published) ? ', released ' + new Date(published).toLocaleDateString() : '');
    })
    .catch(() => { /* Offline or rate-limited: the button keeps its plain label. */ });
}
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
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const read = name => JSON.parse(localStorage.getItem(key + name) ?? 'null');
const write = (name, value) => {
  try { localStorage.setItem(key + name, JSON.stringify(value)); }
  catch { throw Error('Could not save in this browser. Storage may be full or blocked. Export your journal, then free up space.'); }
};
const isTable = table => Boolean(table) && validId(table.id) && typeof table.title === 'string' &&
  Object.hasOwn(rulesets, table.rules) && Array.isArray(table.seats) && Array.isArray(table.entries);
// Saved chronicles: IndexedDB where the browser has it (moved there once from localStorage), else localStorage.
let tableStore;
function openTableStore() {
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key + 'tables') : null;
  return ChronicleStorage.tableStore({
    key, local: localStorage, backend: ChronicleStorage.indexedBackend(), channel,
    onError: error => notify('Could not save the chronicle in this browser: ' + (error?.message || 'storage error') + ' Export a backup now.', 'failure'),
    onChange: () => { if (!$('lobby').hidden) { try { refreshSaved(); } catch { /* The library shows it on the next visit. */ } } }
  });
}
try { tableStore = openTableStore(); } catch { tableStore = null; }
// The vault (src/chronicle-vault.js): characters and NPCs outside any chronicle, in their own store beside the chronicles.
let vaultStore;
try {
  vaultStore = ChronicleStorage.tableStore({
    key: key + 'vault-', local: localStorage, backend: ChronicleStorage.indexedBackend(globalThis.indexedDB, 'chronicledesk-vault'),
    channel: typeof BroadcastChannel === 'function' ? new BroadcastChannel(key + 'vault') : null,
    onError: error => notify('Could not save the vault in this browser: ' + (error?.message || 'storage error') + ' Export the vault now.', 'failure'),
    onChange: () => { try { if ($('vault-dialog').open) renderVault(); } catch { /* Shown on the next visit. */ } }
  });
} catch { vaultStore = null; }
function readTable(tableId) {
  try {
    const table = tableStore.get(tableId);
    return isTable(table) ? table : null;
  } catch { return null; }
}
function status(message) {
  const target = $('create-setup').open ? 'create-feedback' : $('join-setup').open ? 'join-feedback' : 'status';
  $(target).textContent = message;
  if (target === 'status' && $('table').hasAttribute('data-voice') && /^Table reopened|^Sound is on|^Sound stays off/.test(message) && typeof setTimeout === 'function') {
    setTimeout(() => { if ($(target).textContent === message) $(target).textContent = ''; }, 5000);
  }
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

const { attributes, abilities, rollTraits, rollAbilities, traitDots, normalizeSheet, derivePool, sheetFields, isMortal, isGhoul, hiddenFields, parseRatedList } = ChronicleSheets;

// Game systems and add-ons (src/systems.js). The core asks what the table's system supports instead of naming V20;
// isV20 is left only where the V20 dice and their journal receipts themselves are meant.
const supports = (table, feature) => ChronicleSystems.supports(table, feature);
const hasAddon = (table, name) => ChronicleSystems.hasAddon(table, name);
const isV20 = table => table?.rules === 'v20@1';
// The system of what this screen shows: the Storyteller's table, or for a guest the one the welcome named.
const tableSystem = () => host ? ChronicleSystems.of(host) : ChronicleSystems.byLabel(guest?.rulesLabel ?? '');
const systemUI = () => ChronicleSystems.ui(tableSystem()?.id);
// Sheets of a system's own kind (D&D 5e) bring their own format; V20 sheets stay the default.
const sheetSystem = sheet => ChronicleSystems.forSheet(sheet);
const normalizeAnySheet = sheet => sheetSystem(sheet)?.sheets.normalize(sheet) ?? normalizeSheet(sheet);
const v20System = ChronicleSystems.get('v20@1');
// The dice roller of each system, keyed by table.rules, with the label shown to people and co-op guests.
const rulesets = Object.fromEntries(ChronicleSystems.list().map(system => [system.id, { label: system.label, ...system.roll }]));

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
      for (const [items, archived] of [[data.scenarios, false], [legacy, true]]) for (const { id: scenarioId, title, premise, opening, player, world, language, accent, tone, duration, texture, intro } of items) {
        if (typeof scenarioId !== 'string' || !scenarioIdPattern.test(scenarioId) || catalog.has(scenarioId) ||
          !clean(title, 80) || !clean(premise, 600) || !clean(opening, limits.entry) ||
          !Array.isArray(world) || !world.length || world.some(section => typeof section !== 'string' || !section.trim())) {
          throw Error('Invalid Oneshot definition.');
        }
        // A prebuilt character's introduction: player-facing only, short titled sections.
        if (intro !== undefined && (!Array.isArray(intro) || intro.length > 6 ||
          intro.some(part => !clean(part?.title, 40) || !clean(part?.text, 900)))) throw Error('Invalid Oneshot character introduction.');
        const guide = world.join('\n\n');
        if (guide.length > ChronicleStoryteller.scenarioGuideLimit) throw Error('Oneshot guide exceeds the Storyteller prompt limit.');
        catalog.set(scenarioId, {
          scenarioId, title, premise, opening, player: normalizeSheet(player), guide, archived, language,
          accent: typeof accent === 'string' && /^#[0-9a-f]{6}$/iu.test(accent) ? accent : '',
          tone: clean(tone, 60) ? tone.trim() : '', duration: clean(duration, 30) ? duration.trim() : '',
          texture: ['paper', 'neon'].includes(texture) ? texture : '',
          intro: (intro ?? []).map(part => ({ title: part.title.trim(), text: part.text.trim() }))
        });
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
async function startOneshot({ scenarioId, title, opening, player }) {
  if (host || guest || openingHost) return;
  const table = {
    id: id(), title, scenarioId, rules: 'v20@1', seats: [], turns: [],
    ...(scenarioId === ArchiveScene.scenarioId ? { archiveVersion: ArchiveScene.version } : {}),
    ...(scenarioId === SceneLog.scenarioId ? { sceneProtocol: SceneLog.version } : {}),
    sheets: [{ ...player, id: id(), revision: 1 }],
    entries: [{ id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', audience: '', at: Date.now(), text: opening }]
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
  netEvent(peer, 'setup', `New connection as ${host ? 'Storyteller' : 'player'}. ICE servers: ${ChronicleNetLog.describeServers(iceServers)}. ` +
    (networkSettings.turn ? 'Own TURN relay from Settings.' : managedIce.length ? 'Managed TURN relay.' : 'No TURN relay.'));
  peer.pc.onicecandidate = event => {
    if (event.candidate?.type) peer.candidates.add(event.candidate.type);
    if (event.candidate) netEvent(peer, 'candidate', 'Local ' + ChronicleNetLog.candidateLabel(ChronicleNetLog.describeCandidate(event.candidate)));
    showNetwork(peer);
  };
  peer.pc.onicecandidateerror = event => {
    if (Number.isInteger(event.errorCode)) {
      netEvent(peer, 'error', `ICE server ${ChronicleNetLog.serverLabel(event.url) || 'unknown'} answered ${event.errorCode}${event.errorText ? ' ' + event.errorText : ''}`);
    }
    if (!/^turns?:/i.test(event.url) || !Number.isInteger(event.errorCode)) return;
    peer.relayErrors.add(event.errorCode);
    showNetwork(peer);
  };
  peer.pc.onicegatheringstatechange = () => { netEvent(peer, 'state', 'Address discovery: ' + peer.pc.iceGatheringState); showNetwork(peer); };
  peer.pc.oniceconnectionstatechange = () => { netEvent(peer, 'state', 'ICE: ' + peer.pc.iceConnectionState); showNetwork(peer); };
  peer.pc.onsignalingstatechange = () => netEvent(peer, 'state', 'Signaling: ' + peer.pc.signalingState);
  peer.pc.onconnectionstatechange = () => {
    netEvent(peer, 'state', 'Connection: ' + peer.pc.connectionState);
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
    const route = ChronicleNetLog.routeFromStats(await peer.pc.getStats());
    if (!route) return;
    peer.route = route.route;
    noteRoute(peer, route, true);
    watchRoute(peer);
    showNetwork(peer);
  } catch { /* ICE diagnostics are still available. */ }
}

// Connection details log: every connection in this browser keeps its own event list (see chronicle-netlog.js).
const connectionLogs = [];
const connectionLogLimit = 40;
let netRenderQueued = false;
function peerLog(peer, transport) {
  if (!peer.netLog) {
    peer.netLog = ChronicleNetLog.create({ role: host ? 'host' : 'guest', transport: transport || (peer.relay ? 'relay server' : 'webrtc') });
    connectionLogs.push(peer.netLog);
    if (connectionLogs.length > connectionLogLimit) connectionLogs.splice(0, connectionLogs.length - connectionLogLimit);
  }
  return peer.netLog;
}
function netEvent(peer, kind, text) {
  if (!peer) return;
  const log = peerLog(peer);
  if (peer.metered && log.transport === 'webrtc') log.transport = 'webrtc, Metered signaling';
  ChronicleNetLog.record(log, kind, text);
  if (netRenderQueued) return;
  netRenderQueued = true;
  setTimeout(() => { netRenderQueued = false; renderConnectionLogs(); }, 250);
}
function setRemoteCandidates(peer, sdp) {
  const list = ChronicleNetLog.sdpCandidates(sdp);
  peer.remoteCandidates = candidateSummary(sdp);
  netEvent(peer, 'remote', 'Remote candidates: ' + ChronicleNetLog.summarizeCandidates(list));
}
function noteRoute(peer, route, force = false) {
  const log = peerLog(peer);
  const changed = route.key !== peer.routeKey;
  log.route = ChronicleNetLog.routeText({ ...route, rtt: null });
  log.rtt = route.rtt;
  peer.routeSamples = (peer.routeSamples ?? 0) + 1;
  if (changed) {
    peer.routeKey = route.key;
    netEvent(peer, 'route', (peer.routeSamples > 1 ? 'Route changed to ' : 'Selected route ') + ChronicleNetLog.routeText(route));
  } else if (force || peer.routeSamples % 8 === 0) {
    netEvent(peer, 'stats', `Round trip ${route.rtt ?? '?'} ms, sent ${ChronicleNetLog.bytes(route.bytesSent)}, received ${ChronicleNetLog.bytes(route.bytesReceived)}`);
  }
}
// Samples the selected route every 15 seconds while connected, so a later route switch or lag shows up in the log.
function watchRoute(peer) {
  if (peer.routeTimer || peer.closed || !peer.pc) return;
  peer.routeTimer = setTimeout(async () => {
    peer.routeTimer = null;
    if (peer.closed) return;
    if (peer.pc.connectionState === 'connected') {
      try {
        const route = ChronicleNetLog.routeFromStats(await peer.pc.getStats());
        if (route) { peer.route = route.route; noteRoute(peer, route); }
      } catch { /* Keep the last known route. */ }
    }
    watchRoute(peer);
  }, 15000);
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
  netEvent(peer, 'note', `Connection interrupted. Waiting ${meteredGrace / 1000} s for it to recover.`);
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
  netEvent(peer, peer.closing ? 'close' : message ? 'error' : 'close', message || 'Connection closed.');
  if (peer.netLog) peer.netLog.endedAt = Date.now();
  clearTimeout(peer.routeTimer);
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
  if (peer.previewPort) return peer.previewPort.postMessage(packet);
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
  netEvent(peer, 'close', 'Storyteller closed this seat' + (reason ? ': ' + reason : '') + '.');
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
const siteMeteredKey = document.querySelector('meta[name="chronicledesk-metered-key"]')?.content;
if (!networkSettings.meteredKey && validMeteredKey(siteMeteredKey)) networkSettings.meteredKey = siteMeteredKey;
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
  const signal = {};
  peerLog(signal, 'Metered signaling');
  netEvent(signal, 'setup', 'Connecting to Metered signaling.');

  function finish(message, notify = true) {
    if (closed) return;
    netEvent(signal, notify ? 'error' : 'close', message);
    signal.netLog.endedAt = Date.now();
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
        netEvent(signal, 'state', `Signaling connected. Metered offered ${connection.iceServers.length} ICE server entr${connection.iceServers.length === 1 ? 'y' : 'ies'}.`);
        resolve(connection);
      } else if (frame?.type === 'ack') {
        pending.get(frame.requestId)?.ok();
      } else if (frame?.type === 'error') {
        const message = {
          peer_not_found: 'The other browser is no longer available. Ask the Storyteller for a fresh invite.',
          send_not_authorized: 'Enable Send for the publishable key in Metered.',
          channel_not_authorized: 'For table codes, enable Publish and Subscribe on chronicledesk-* and Send in Metered. You can also use an individual link with Send.',
          over_message_quota: 'Metered signaling has reached its message quota.'
        }[frame.code] || 'Metered could not deliver a signaling message.';
        netEvent(signal, 'error', 'Metered: ' + (typeof frame.code === 'string' ? frame.code.slice(0, 40) + '. ' : '') + message);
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
  if (link.discovery) void meteredHost?.socket?.unsubscribe(meteredChannel(link.id)).catch(() => { });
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
  lockLobby(session);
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
    .filter(link => !link.group || link.seatToken)
    .map(link => ({ id: link.id, secret: link.secret, expires: link.expires, seatToken: link.seatToken ?? '', group: !!link.group }));
  const room = meteredHost.room;
  const lobby = room && room.expires > now ? { code: room.code, expires: room.expires } : null;
  try {
    if (links.length || lobby) write('host-session:' + host.id, { savedAt: now, meteredKey: meteredHost.key, links, lobby });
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
  const lobby = saved.lobby;
  const restoreCode = LobbyCode.normalize(lobby?.code) && Number.isFinite(lobby.expires) && lobby.expires > now && lobby.expires <= now + inviteLifetime;
  if (!links.length && !restoreCode) return forgetHostSession(host.id);
  const session = { key: networkSettings.meteredKey, links: new Map(), failures: 0 };
  for (const link of links) session.links.set(link.id, { id: link.id, secret: link.secret, expires: link.expires, group: !!link.group, ...(link.seatToken ? { seatToken: link.seatToken } : {}) });
  meteredHost = session;
  const table = host.id;
  status('Reopening the table for your players…');
  try {
    if (restoreCode) {
      const room = await makeLobby(lobby.code, lobby.expires);
      if (meteredHost !== session) return;
      session.room = room;
    }
    await connectMeteredHost(session);
    if (meteredHost !== session || host?.id !== table) return;
    const found = session.room || [...session.links.values()].some(link => link.discovery);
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
      await socket.send(from, { kind: 'unavailable', invite: signal.invite, attempt: signal.attempt }).catch(() => { });
      return;
    }
    if (link.peer && !link.peer.seat) {
      if (link.peer.metered.from === from && link.peer.metered.attempt === signal.attempt) return;
      if (discovered) return;
      await socket.send(from, { kind: 'busy', invite: link.id, attempt: signal.attempt }).catch(() => { });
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
      setRemoteCandidates(peer, signal.sdp);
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
      if (session.socket === connection && signal.kind === 'pair' && channel === session.room?.channel) {
        void answerLobby(session, connection, from, signal);
        return;
      }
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
      const room = session.room;
      if (room) {
        try {
          await connection.subscribe(room.channel);
          if (session.room === room && session.socket === connection) displayLobby(session, room);
        } catch (error) {
          if (session.room === room) {
            lockLobby(session);
            inviteStatus('Could not reopen the table code. ' + error.message);
          }
        }
      }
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
    else void connection.unsubscribe(meteredChannel(link.id)).catch(() => { });
  } catch { link.discovery = false; /* Send-only keys can still use the original peer ID. */ }
}

async function makeLobby(code, expires) {
  return { ...await LobbyCode.derive(code), code, expires, recent: new Map() };
}

function lockLobby(session) {
  const room = session?.room;
  if (!room) return;
  session.room = null;
  clearTimeout(room.timer);
  void session.socket?.unsubscribe(room.channel).catch(() => { });
  for (const link of session.links.values()) {
    if (link.group && !link.seatToken) revokeMeteredLink(link);
  }
  $('lobby-share').hidden = true;
  $('lobby-code').value = $('lobby-url').value = '';
  $('lobby-scan').open = false;
  $('lobby-qr').width = 0;
  $('create-lobby').textContent = 'Create table code';
  saveHostSession();
}

function displayLobby(session, room) {
  clearTimeout(room.timer);
  room.timer = setTimeout(() => {
    if (session.room !== room) return;
    lockLobby(session);
    inviteStatus('Table code expired. Create a new code to invite more players.');
  }, Math.max(0, room.expires - Date.now()));
  $('create-lobby').textContent = 'Replace table code';
  $('lobby-code').value = room.code;
  $('lobby-expiry').textContent = 'Open until ' + new Date(room.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · Approval required';
  // A phone scanning a desktop host's QR cannot open the host's loopback address.
  const loopback = ['localhost', '127.0.0.1'].includes(location.hostname);
  const url = new URL(loopback ? 'https://mahakusaladhamma.github.io/chroncile/' : location.href);
  url.search = '';
  url.hash = new URLSearchParams({ pair: room.code, key: session.key });
  $('lobby-url').value = url.href;
  $('lobby-url').hidden = true;
  $('lobby-share').hidden = false;
  $('lobby-scan').open = false;
}

// Each verified request gets an individual invite. Locking a room never invalidates
// an admitted player's private reconnect channel.
async function answerLobby(session, socket, from, signal) {
  const room = session.room;
  const current = () => meteredHost === session && session.socket === socket && session.room === room && Date.now() < room.expires;
  if (!room || !current() || !validId(signal.attempt)) return;
  const request = await room.open(['pair', from, signal.attempt], signal);
  if (request !== true || !current()) return;
  const now = Date.now();
  for (const [peer, time] of room.recent) if (now - time >= 30000) room.recent.delete(peer);
  if (room.recent.has(from) || room.recent.size >= 16) return;
  room.recent.set(from, now);
  for (const link of session.links.values()) {
    if (!link.seatToken && link.expires <= now) revokeMeteredLink(link);
  }
  let link;
  try {
    let reply = { error: 'busy' };
    if (session.links.size < limits.seats * 2) {
      link = { id: id(), secret: id(), group: true, expires: Math.min(room.expires, now + 120000) };
      session.links.set(link.id, link);
      await subscribeMeteredLink(socket, link);
      if (!current() || !link.discovery || !session.links.has(link.id)) throw Error('Could not open the player channel.');
      reply = { id: link.id, secret: link.secret, table: host.id };
    }
    const sealed = await room.seal(['paired', socket.peerId, from, signal.attempt], reply);
    if (current()) await socket.send(from, { kind: 'paired', attempt: signal.attempt, ...sealed });
  } catch (error) {
    if (meteredHost === session && link && !link.seatToken) revokeMeteredLink(link);
    if (current()) inviteStatus(error.message);
  }
}

async function createMeteredInvite(group = false) {
  if (!host || $('invite').disabled || $('create-lobby').disabled) return;
  if (!networkSettings.meteredKey || !canShareMeteredLink()) return $('nav-settings').onclick();
  $('invite').disabled = $('create-lobby').disabled = true;
  const currentScreen = screen;
  try {
    if (!meteredHost) meteredHost = { key: networkSettings.meteredKey, links: new Map(), failures: 0 };
    const session = meteredHost;
    inviteStatus('Connecting to Metered signaling…');
    try {
      if (!session.socket?.peerId || session.ready) await connectMeteredHost(session);
    } catch (error) {
      if (meteredHost === session && !session.links.size && !session.room) stopMeteredHost();
      else scheduleMeteredHost(session);
      throw error;
    }
    if (currentScreen !== screen || meteredHost !== session || !session.socket?.peerId) return;
    const now = Date.now();
    for (const link of meteredHost.links.values()) {
      if (link.expires <= now && !link.seatToken) revokeMeteredLink(link);
    }
    if (group) {
      const socket = session.socket;
      const room = await makeLobby(LobbyCode.generate(), now + inviteLifetime);
      if (meteredHost !== session || socket !== session.socket) return;
      await socket.subscribe(room.channel);
      if (meteredHost !== session || socket !== session.socket) return;
      lockLobby(session);
      session.room = room;
      displayLobby(session, room);
      saveHostSession();
      inviteStatus('Share this code with your group. New devices can use the QR code or group link.');
      return;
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
  } finally { $('invite').disabled = $('create-lobby').disabled = false; }
}

let lobbySearch;
function cancelLobbySearch() {
  if (lobbySearch && !guest && meteredInvite?.group) meteredInvite = null;
  lobbySearch?.abort();
  lobbySearch = null;
  $('join-submit').disabled = $('switch-join').disabled = false;
}

async function findLobby(code, apiKey, signal) {
  const room = await LobbyCode.derive(code);
  signal.throwIfAborted();
  const attempt = id();
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error, invite) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      connection.close();
      if (error) reject(error);
      else resolve(invite);
    };
    const cancel = () => finish(signal.reason);
    const { connection, ready } = openMetered(apiKey, async (from, message) => {
      if (message.kind !== 'paired' || message.attempt !== attempt) return;
      const result = await room.open(['paired', from, connection.peerId, attempt], message);
      if (result?.error === 'busy') return finish(Error('Too many open invitations. Please try again later.'));
      if (validId(result?.id) && validId(result.table) && validId(result.secret)) {
        finish(null, { id: result.id, table: result.table, secret: result.secret, by: from, key: apiKey, group: true });
      }
    }, message => finish(Error(message)));
    const timer = setTimeout(() => finish(Error('No table found. Check the code and connection setup, or ask for a new group link.')), 15000);
    signal.addEventListener('abort', cancel, { once: true });
    ready.then(async () => {
      const sealed = await room.seal(['pair', connection.peerId, attempt], true);
      if (!done) await connection.publish(room.channel, { kind: 'pair', attempt, ...sealed });
    }).catch(error => finish(error));
  });
}

async function joinLobby() {
  if (lobbySearch || !$('join-setup').open) return;
  const name = clean($('name').value, 48);
  if (!name) throw Error('Enter your display name.');
  const code = LobbyCode.normalize($('join-code').value);
  if (!code) throw Error('Enter the eight characters of your table code.');
  const apiKey = $('join-key').value.trim();
  if (!validMeteredKey(apiKey)) {
    $('join-key-details').open = true;
    throw Error('Use the group link or QR code once, or enter the host’s publishable key.');
  }
  const search = lobbySearch = new AbortController();
  $('join-submit').disabled = $('switch-join').disabled = true;
  status('Looking for the table…');
  try {
    const invite = await findLobby(code, apiKey, search.signal);
    if (lobbySearch !== search || guest || host || !$('join-setup').open) return;
    meteredInvite = invite;
    await startMeteredGuest(name, null, search.signal);
  } catch (error) {
    if (!search.signal.aborted) throw error;
  } finally {
    if (lobbySearch === search) cancelLobbySearch();
  }
}

function rememberMeteredGuest(name) {
  if (!meteredInvite) return;
  const slot = key + 'resume:' + meteredInvite.id;
  if (name) {
    try { write('guest-metered-key', meteredInvite.key); } catch { /* Optional setup for future joins. */ }
  }
  try {
    if (meteredInvite.group) {
      if (name) sessionStorage.setItem(key + 'paired', JSON.stringify(meteredInvite));
      else sessionStorage.removeItem(key + 'paired');
    }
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
    if (state.peer) netEvent(state.peer, 'note', 'Reconnect attempt ' + state.failures + ' of ' + guestRetryLimit + '.');
    try { await startMeteredGuest(state.name, state); }
    catch (error) {
      if (guest === state) $('guest-connection').textContent = error.message;
    } finally {
      state.retrying = false;
      if (guest === state && (!state.peer || state.peer.closed)) scheduleMeteredGuest(state);
    }
  }, immediate ? 0 : meteredRetryDelays[Math.min(state.failures, meteredRetryDelays.length - 1)]);
}

async function startMeteredGuest(name, resume = null, signal = null) {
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
        setRemoteCandidates(peer, signal.sdp);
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
    if (signal?.aborted || currentScreen !== screen || (resume && guest !== resume)) return connection.close();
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
        send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true, xp: true, stage: true, castMap: true, layout: true, netlog: true });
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
  throw Object.assign(Error(message), { retry: response.ok || response.status >= 500 || response.status === 429 });
}

function stopRelay(connection) {
  if (!connection?.active) return;
  connection.active = false;
  if (relayConnection === connection) relayConnection = null;
  const { room, player, token } = connection;
  void relayRequest({ op: 'leave', room, player }, token, true).catch(() => { });
}

function receiveRelay(connection, { from, packet }) {
  if (connection.asHost) {
    if (connection.rejected.has(from)) return;
    let peer = connection.players.get(from);
    if (!peer && packet.type === 'join') {
      peer = { relay: connection, relayId: from };
      peers.add(peer);
      netEvent(peer, 'setup', 'Player arrived through the relay server.');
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
    netEvent(peer, 'channel', 'Data channel open.');
    clearTimeout(peer.timer);
    if (peer === guest?.peer) {
      $('start-checks').hidden = true;
      $('outgoing').hidden = true;
    }
    try { opened?.(); } catch (error) { drop(peer, error.message); }
  };
  channel.onerror = event => {
    // Closing a channel ourselves also fires an abort error; only unexpected errors belong in the log.
    if (!peer.closing && !peer.closed) netEvent(peer, 'error', 'Data channel error: ' + (event?.error?.message || 'unknown'));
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

// Voice play keeps the same room, permissions, journal and draft.
let voicePage = 'log';
function refreshVoiceReference() {
  const panel = $('voice-reference');
  if (!panel || !$('table').hasAttribute('data-voice')) return;
  const sheet = host ? null : guest?.sheet;
  const view = worldView();
  $('voice-stats').hidden = !sheet || !!sheetSystem(sheet);
  $('voice-items').hidden = !view || !!host && !supports(host, 'world');
  if (voicePage !== 'log' && $('voice-' + voicePage).hidden) voicePage = 'log';
  for (const page of ['stats', 'items']) $('voice-' + page).setAttribute('aria-pressed', String(page === voicePage));
  renderLayout();
  panel.replaceChildren();
  $('reference-owner').hidden = voicePage !== 'items';
  panel.hidden = voicePage === 'log';
  if (panel.hidden) return;
  if (voicePage === 'stats') {
    panel.append(element('strong', sheet.name));
    for (const [label, traits] of [['Attributes', sheet.attributes], ['Abilities', sheet.abilities]]) {
      panel.append(element('h4', label));
      for (const [name, value] of Object.entries(traits ?? {})) {
        const text = name + ' · ' + value;
        const roll = () => label === 'Attributes' ? openPlayerRoll(name, '') : openPlayerRoll('', name);
        panel.append(guest.admitted && guest.freeRoll ? playerButton(text, roll, 'ghost small') : element('span', text, 'voice-trait'));
      }
    }
  } else {
    const allOwners = inventoryOwners(view);
    const selected = allOwners.find(owner => owner.id === moneyFocus ||
      (moneyFocus.startsWith('account:') && financeLines(view, owner.id).some(item => 'account:' + item.id === moneyFocus)));
    const picker = $('reference-owner');
    picker.replaceChildren(new Option('All owners', 'total'), ...allOwners.map(owner => new Option(owner.name, owner.id)));
    picker.value = selected?.id ?? 'total';
    const owners = selected ? [selected] : allOwners;
    for (const owner of owners) {
      const lines = inventoryLines(view, owner.id);
      if (!lines.length) continue;
      panel.append(element('h4', owner.name));
      for (const item of lines) {
        const row = element('div', item.name + ' × ' + item.qty, 'voice-item');
        if (item.note) row.append(element('small', item.note));

        if (/phone|mobile|handset/i.test(item.name) && phoneEnabled() && (host || view.phone?.own)) {
          row.append(playerButton('Open phone', () => openPhone(), 'ghost small'));
        }
        panel.append(row);
      }
    }
    if (!panel.children.length) panel.append(element('p', 'No items carried.'));
    if (host) panel.append(playerButton('Manage inventory', () => {
      if (selected) invOwner = selected.id;
      openWorld('inventory');
    }, 'ghost small'));
  }
}

const layoutDefaults = { stage: true, journal: true, width: 61, style: 'portrait', density: 'comfortable', caption: false };
let layout = { ...layoutDefaults };
let backdropURL = '';
const workspaceOrigins = new Map();
const mobileOrigins = new Map();
const phoneLayout = globalThis.matchMedia?.('(max-width: 760px), (max-width: 960px) and (max-height: 500px)');
let logObserver;
function moveControl(parent, ...ids) {
  placeControls(workspaceOrigins, parent, ...ids);
}
function placeControls(origins, parent, ...ids) {
  for (const id of ids) {
    const node = $(id);
    if (node.parentNode && !origins.has(node)) {
      const marker = document.createComment(id);
      node.before(marker);
      origins.set(node, marker);
    }
    $(parent).append(node);
  }
}
function restoreControls(origins) {
  for (const [node, marker] of origins) marker.replaceWith(node);
  origins.clear();
}
// The phone layout borrows live controls from the current workspace. Restore
// that layer first so a rotation or mode change never duplicates an action.
function mountMobileControls() {
  if (!phoneLayout?.matches || $('table').hidden) return;
  const voice = $('table').hasAttribute('data-voice');
  const move = (parent, ...ids) => placeControls(mobileOrigins, parent, ...ids);
  $('scene-open').querySelector('span').textContent = 'Scene layout';
  $('view-toggle').textContent = 'Stage layout';
  $('voice-write').textContent = $('table').hasAttribute('data-writing') ? 'Hide' : 'Write';
  move('mobile-invite', 'invite-toggle');
  move('mobile-world', 'world-card');
  move('mobile-actions', voice && host ? 'audience-field' : 'journal-filter');
  if (host) move('mobile-actions', ...(voice ? [] : ['st-npcs']), 'st-phone');
  else move('mobile-actions', 'player-phone');
  if (voice) move('mobile-actions', 'voice-write');
  else move('mobile-actions', 'reading-mode');
  if (voice && host) move('mobile-journal', 'journal-filter');
  move('mobile-journal', 'scene-jump', 'tool-find', 'tool-recap', 'tool-intro');
  move('mobile-play', 'character-shortcut');
  if ($('table').hasAttribute('data-solo')) move('mobile-play', 'actor-resources');
  if (voice) move('mobile-play', 'voice-stats', 'voice-items');
  move('mobile-play', 'guest-network', 'tool-inventory', 'tool-money', 'tool-world', 'tool-calendar', 'tool-rules', 'tool-sound');
  if (host) move('mobile-story', 'scene-open', 'st-presets', 'st-group', 'st-fight', 'st-health',
    'st-sound', 'st-lore', 'st-notes', 'st-import', 'st-summary', 'canon-tool');
  if (voice) move('mobile-settings', 'view-toggle');
  else move('mobile-settings', 'voice-mode');
  move('mobile-settings', 'nav-settings', 'storyteller-settings', 'ai-status', 'nav-llm-lab',
    'nav-help', 'tool-shortcuts', 'download-windows', 'leave');
}
function resetMobileControls() {
  if (mobileOrigins.size) {
    $('scene-open').querySelector('span').textContent = 'Layout';
    $('view-toggle').textContent = 'Layout';
    $('voice-write').textContent = 'Write';
  }
  $('table-more').hidePopover?.();
  $('table-more').style.removeProperty?.('left');
  $('table-more').style.removeProperty?.('top');
  restoreControls(mobileOrigins);
  $('table').removeAttribute('data-mobile-stage');
}
// Some keyboards resize only the visual viewport. Keep the composer within
// the visible area without interfering with pinch zoom or desktop resizing.
function fitMobileComposer() {
  const viewport = window.visualViewport;
  const height = viewport && viewport.scale === 1 ? viewport.height : window.innerHeight;
  const writing = phoneLayout?.matches && !$('table').hidden && $('composer').contains(document.activeElement);
  document.body.toggleAttribute('data-compact-input', Boolean(writing && height < 540));
  if (writing && height) document.body.style.setProperty('--play-height', height + 'px');
  else document.body.style.removeProperty?.('--play-height');
}
window.visualViewport?.addEventListener('resize', fitMobileComposer);
$('composer').addEventListener('focusin', fitMobileComposer);
$('composer').addEventListener('focusout', () => setTimeout(fitMobileComposer, 150));
phoneLayout?.addEventListener?.('change', () => {
  fitMobileComposer();
  if ($('table').hidden) return;
  resetMobileControls();
  mountMobileControls();
  setTableSidebar(initialSidebarOpen());
  renderLayout();
  refreshMobileTabs();
});
function mountVoiceControls(enabled) {
  logObserver?.disconnect();
  if (!enabled) {
    for (const row of $('journal').children) {
      row.summaryButton?.remove();
      row.summaryButton = null;
      row.removeAttribute('data-folded');
    }
  }
  restoreControls(workspaceOrigins);
  $('voice-journal-heading').hidden = !enabled;
  $('session-meta').hidden = !enabled;
  $('connection-count').hidden = !enabled;
  $('reference-bar').hidden = true;
  renderCastStrip();
  $('world-quick').toggleAttribute('popover', enabled && !!host);
  $('clock-steps').hidden = !enabled || !host || $('world-quick').hidden;
  $('voice-mode').textContent = enabled ? 'Classic view' : 'Voice';
  $('voice-mode').title = enabled ? 'Return to classic view' : 'Open cinematic workspace';
  $('stage-caption').textContent = '';
  $('stage-weather').value = '';
  renderStageTime(enabled ? worldView() : null);
  $('connection-count').textContent = '';
  clearBackdrop();
  if (!enabled) return;
  moveControl('voice-character-tools', 'character-shortcut');
  moveControl('voice-actions', 'scene-open', 'invite-toggle', 'table-more-toggle', 'tool-dice');
  moveControl('voice-journal-tools', 'scene-jump', 'journal-filter', 'sidebar-toggle');
  moveControl('voice-stage', 'npc-stage');
  moveControl('view-options', 'voice-mode');
  moveControl('voice-bar', 'player-phone');
  moveControl('table-more', 'nav-help', 'nav-llm-lab', 'nav-settings', 'leave');
  if (host) {
    moveControl('voice-audience', 'audience-field');
    moveControl('voice-bar', 'voice-audience', 'st-phone');
    moveControl('voice-actions', 'st-sound');
    moveControl('cast-list', 'st-npcs');
    moveControl('table-more', 'st-presets', 'st-group', 'st-fight', 'st-health', 'st-lore', 'st-notes', 'st-import', 'st-summary');
  }
  $('voice-layout').before($('voice-bar'));
  $('empty').before($('recap-card'), $('journal-find'));
  $('voice-journal-heading').before($('voice-reference'));
  $('voice-scene-name').textContent = host ? selectedRoom()?.name || ChronicleTurns.sceneNotes(host)?.location || 'Speaker stage' : guest?.room || 'Speaker stage';
  layout = { ...layoutDefaults };
  try {
    const saved = read('cinema-layout');
    if (saved && typeof saved.stage === 'boolean' && typeof saved.journal === 'boolean' &&
      saved.width >= 35 && saved.width <= 75) layout = { ...layoutDefaults, ...saved };
  } catch { /* Optional local setting. */ }
  observeJournalEvents();
}
function observeJournalEvents() {
  if (typeof MutationObserver === 'function') {
    logObserver = new MutationObserver(groupEvents);
    logObserver.observe($('journal'), { childList: true });
  }
  groupEvents();
}
function renderLayout(save = false) {
  const table = $('table');
  if (!table.hasAttribute('data-voice')) return;
  if (!layout.stage && !layout.journal && voicePage === 'log') layout.journal = true;
  // A phone shows one page at a time without rewriting desktop split preferences.
  const mobile = phoneLayout?.matches;
  const stage = table.hasAttribute('data-mobile-stage');
  table.toggleAttribute('data-stage-off', mobile ? !stage : !layout.stage);
  table.toggleAttribute('data-log-off', mobile ? voicePage !== 'log' : !layout.journal);
  table.toggleAttribute('data-side-off', mobile ? stage : !layout.journal && voicePage === 'log');
  table.dataset.presentation = layout.style;
  table.dataset.density = layout.density;
  table.style.setProperty?.('--stage-width', layout.width + '%');
  $('workspace-divider').setAttribute('aria-valuenow', String(layout.width));
  $('stage-style').value = layout.style;
  $('workspace-density').value = layout.density;
  $('caption-toggle').checked = layout.caption;
  $('stage-toggle').setAttribute('aria-pressed', String(layout.stage));
  $('journal-toggle').setAttribute('aria-pressed', String(layout.journal));
  $('reference-bar').hidden = voicePage === 'log';
  $('reference-title').textContent = voicePage === 'stats' ? 'Traits' : 'Inventory';
  $('reference-size').textContent = layout.journal ? 'Expand' : 'Restore journal';
  $('stage-caption').hidden = !layout.caption || !$('stage-caption').textContent;
  if (save) try { write('cinema-layout', layout); } catch { /* Keep in session. */ }
}
$('stage-toggle').onclick = () => {
  layout.stage = !layout.stage;
  renderLayout(true);
};
$('journal-toggle').onclick = () => {
  layout.journal = !layout.journal;
  if (!layout.journal && voicePage === 'log') layout.stage = true;
  renderLayout(true);
};
$('reference-size').onclick = () => { layout.journal = !layout.journal; renderLayout(true); };
$('reference-close').onclick = () => { voicePage = 'log'; refreshVoiceReference(); };
$('stage-style').onchange = () => { layout.style = $('stage-style').value; renderLayout(true); };
$('workspace-density').onchange = () => { layout.density = $('workspace-density').value; renderLayout(true); };
$('caption-toggle').onchange = () => { layout.caption = $('caption-toggle').checked; renderLayout(true); };
$('reset-view').onclick = () => { layout = { ...layoutDefaults }; voicePage = 'log'; refreshVoiceReference(); renderLayout(true); };
$('stage-focus').onclick = () => {
  $('view-options').hidePopover?.();
  if (phoneLayout?.matches) $('tab-stage').onclick();
  else {
    layout.stage = true;
    renderLayout();
  }
  $('voice-stage').requestFullscreen?.().catch(() => status('Fullscreen unavailable.'));
};
function clearBackdrop() {
  if (backdropURL) URL.revokeObjectURL(backdropURL);
  backdropURL = '';
  $('voice-stage').style.removeProperty?.('--scene-image');
  $('stage-background').value = '';
}
$('stage-background').onchange = () => {
  const file = $('stage-background').files[0];
  if (!file || !['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) return;
  clearBackdrop();
  backdropURL = URL.createObjectURL(file);
  $('voice-stage').style.setProperty('--scene-image', 'url("' + backdropURL + '")');
};
$('reset-background').onclick = clearBackdrop;
function resizeStage(width) {
  layout.width = Math.max(35, Math.min(75, Math.round(width)));
  renderLayout(true);
}
$('workspace-divider').onpointerdown = event => event.currentTarget.setPointerCapture(event.pointerId);
$('workspace-divider').onpointermove = event => {
  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
  const box = $('voice-layout').getBoundingClientRect();
  if (box.width) resizeStage((event.clientX - box.left) * 100 / box.width);
};
$('workspace-divider').onkeydown = event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  resizeStage(layout.width + (event.key === 'ArrowLeft' ? -2 : 2));
};
function showCastMenu() {
  if (!host) return;
  const list = $('cast-list');
  const present = npcNames();
  const here = name => present.some(other => npcKey(other) === npcKey(name));
  const away = ChronicleNpcs.list(host).filter(npc => npc.status === 'active' && !here(npc.name))
    .map(npc => npc.name).sort((left, right) => left.localeCompare(right));
  list.replaceChildren($('st-npcs'));
  if (!present.length && !away.length) list.append(element('p', 'No active NPCs yet. Create them in the directory.', 'hint'));
  for (const name of [...present, ...away]) {
    const on = here(name);
    const row = element('div', '', 'cast-row');
    const toggle = playerButton(on ? 'Remove' : 'Bring in', () => {
      try {
        if (!on && npcNames().length >= sceneNpcLimit) throw Error('This scene already has ' + sceneNpcLimit + ' NPCs. Remove one first.');
        setSceneNpcs(on ? npcNames().filter(other => npcKey(other) !== npcKey(name)) : [...npcNames(), name]);
        showCastMenu();
        [...list.children].find(item => item.dataset.name === name)?.lastElementChild?.focus();
      } catch (error) { status(error.message); }
    });
    toggle.setAttribute('aria-label', (on ? 'Remove ' + name + ' from' : 'Bring ' + name + ' into') + ' the scene');
    row.dataset.name = name;
    row.toggleAttribute('data-on', on);
    row.append(playerButton(name, () => { list.hidePopover(); openNpcs(name); }), toggle);
    list.append(row);
  }
}
$('cast-toggle').onclick = showCastMenu;
function groupEvents() {
  if (!$('table').hasAttribute('data-voice') && !$('table').hasAttribute('data-solo')) return;
  let caption = '';
  let run = [];
  function flush() {
    if (run.length > 1) {
      const members = run;
      const first = members[0];
      const last = members.at(-1);
      const label = first.dataset.eventType + ' · ' + members.length + (first.dataset.eventType === 'Dice' ? ' rolls' : ' changes');
      const summary = playerButton(label, () => {
        first.groupOpen = !first.groupOpen;
        update();
      }, 'event-summary');
      const detail = last.querySelector('.outcome')?.textContent || last.querySelector('.entry-body p')?.textContent;
      if (detail) summary.append(element('span', detail.slice(0, 160)));
      first.append(summary);
      first.summaryButton = summary;
      function update() {
        summary.setAttribute('aria-expanded', String(!!first.groupOpen));
        for (const row of members) row.toggleAttribute('data-folded', !first.groupOpen);
      }
      update();
    }
    run = [];
  }
  for (const row of $('journal').children) {
    row.summaryButton?.remove();
    row.summaryButton = null;
    row.removeAttribute('data-folded');
    if (row.hidden || !row.dataset?.eventType || row.dataset.sceneMark) {
      flush();
      if (!row.hidden && row.publicLine) caption = row.publicLine;
      continue;
    }
    if (run.length && run[0].eventKey !== row.eventKey) flush();
    run.push(row);
  }
  flush();
  $('stage-caption').textContent = caption;
  $('stage-caption').hidden = !layout.caption || !caption;
}
function setupVoice(available, enabled = available) {
  const table = $('table');
  resetMobileControls();
  table.removeAttribute('data-solo');
  $('voice-bar').hidden = !enabled;
  $('voice-mode').hidden = !available;
  table.toggleAttribute('data-voice', enabled);
  table.toggleAttribute('data-voice-host', enabled && Boolean(host));
  table.removeAttribute('data-writing');
  if (available) {
    let reading = false;
    try { reading = !enabled && read('reading-mode') === true; } catch { /* Optional preference. */ }
    setReadingMode(reading, false);
  }
  mountVoiceControls(enabled);
  $('voice-info').removeAttribute('data-reference');
  $('voice-audience').hidden = !(enabled && host);
  if (enabled && host) $('audience-field').hidden = false;
  else if (available) $('audience-field').hidden = !$('audience').value;
  if (available) $('table-more-toggle').hidden = false;
  $('voice-mode').setAttribute('aria-pressed', String(enabled));
  $('voice-mode').onclick = () => {
    $('view-options').hidePopover?.();
    setupVoice(true, !enabled);
  };
  $('voice-write').setAttribute('aria-expanded', 'false');
  $('voice-reference').replaceChildren();
  $('voice-reference').hidden = true;
  voicePage = 'log';
  $('voice-journal-heading').hidden = !enabled;
  for (const page of ['log', 'stats', 'items']) $('voice-' + page).onclick = () => {
    if (phoneLayout?.matches) {
      showMobilePage(false);
      if (page !== 'log' && table.hasAttribute('data-writing')) $('voice-write').onclick();
    }
    else if (page === 'log') layout.journal = true;
    voicePage = voicePage === page ? 'log' : page;
    refreshVoiceReference();
  };
  $('voice-write').onclick = () => {
    const writing = table.toggleAttribute('data-writing');
    $('voice-write').setAttribute('aria-expanded', String(writing));
    $('voice-write').textContent = writing && phoneLayout?.matches ? 'Hide' : 'Write';
    if (writing) {
      $('voice-log').click();
      $('entry').focus();
    }
  };
  $('voice-write').textContent = 'Write';
  if (available) mountMobileControls();
  refreshMobileTabs();
  refreshVoiceReference();
}
function focusComposer() {
  if ($('table').hasAttribute('data-voice')) {
    if (!$('table').hasAttribute('data-writing')) {
      $('voice-write').click();
      return;
    }
    if (voicePage !== 'log' || !layout.journal || $('table').hasAttribute('data-mobile-stage')) $('voice-log').click();
  }
  $('entry').focus();
}
function mountSoloControls() {
  $('table').toggleAttribute('data-solo', true);
  moveControl('table-more', 'st-lore', 'st-presets', 'st-notes', 'st-import', 'st-summary');
  mountMobileControls();
  $('world-quick').toggleAttribute('popover', true);
  $('clock-steps').hidden = $('world-quick').hidden;
  observeJournalEvents();
}
function showTable(title, caption, asHost) {
  $('scene-open').hidden = !asHost;
  SceneSync.reset();
  SceneEditor.reset();
  moneyFocus = 'total';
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
  $('heading').focus({ focusVisible: false });
  $('subtitle').textContent = caption;
  const local = asHost && sessionMode === 'local';
  setupVoice(!local);
  if (local) mountSoloControls();
  $('side-heading').textContent = asHost ? 'Players' : 'Connection';
  $('side-heading').hidden = local;
  $('host-controls').hidden = !asHost || local;
  $('local-controls').hidden = !local;
  $('enable-coop').hidden = Boolean(asHost && host?.scenarioId);
  $('connection-details').hidden = local;
  renderConnectionLogs();
  $('solo-action').hidden = !local;
  $('recap-card-full').hidden = !local || !supports(host, 'storyteller');
  $('tool-private').hidden = local;
  $('character-shortcut').hidden = !asHost || !supports(host, 'sheets');
  $('sidebar-label').textContent = local ? 'Table' : asHost ? 'Players' : 'Connection';
  $('guest-connection-bar').hidden = asHost;
  setTableSidebar(initialSidebarOpen());
  let reading = false;
  try { reading = read('reading-mode') === true; } catch { /* Optional preference. */ }
  setReadingMode(reading && !$('table').hasAttribute('data-voice'), false);
  $('rejoin-metered').hidden = true;
  $('guest-connection').textContent = 'Pairing in progress.';
  updateInviteControls();
  $('tool-dice').hidden = !asHost;
  // The host has Sound in the Storyteller bar; players keep it in the menu.
  $('tool-sound').hidden = asHost;
  refreshMobileTabs();
  $('tool-rules').hidden = !asHost || !supports(host, 'reference');
  $('table-more-toggle').hidden = false;
  $('storyteller-settings').hidden = !local || !supports(host, 'storyteller');
  $('canon-tool').hidden = $('storyteller-settings').hidden;
  document.querySelector('[data-mode="speech"]').hidden = asHost;
  $('mode-ooc').hidden = asHost;
  $('audience-field').hidden = !$('table').hasAttribute('data-voice-host');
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
  if (host?.scenarioId) void loadOneshots().then(catalog => { if (host) $('tool-intro').hidden = !catalog.get(host.scenarioId)?.intro?.length; }).catch(() => { });
  $('recap-offer').hidden = !(supports(host, 'storyteller') && sessionMode === 'local' && host.entries.length >= 6);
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
  $('empty').textContent = !asHost ? 'No journal entries to show yet.' : local
    ? 'Write your first action or set the scene as Storyteller.'
    : 'Write the first entry to start the scene.';
  setMode(local ? 'action' : asHost ? 'narration' : 'speech');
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
// Quoted passages are speech. Without quotes, the whole spoken post is dialogue.
function playerSpeech(entry) {
  const block = element('div', '', 'player-lines');
  const words = String(entry.text);
  const quotes = [...words.matchAll(/"([^"\n]+)"|\u201e([^\u201c\n]+)\u201c|\u201c([^\u201d\n]+)\u201d|\u00ab([^\u00bb\n]+)\u00bb/gu)];
  const say = text => {
    const line = ChroniclePortraits.parseSpeech(text);
    const box = dialogueBox({ ...line, name: entry.author });
    box.dataset.player = '';
    block.append(box);
  };
  if (!quotes.length) say(words);
  else {
    let pos = 0;
    for (const match of quotes) {
      const action = words.slice(pos, match.index).trim();
      if (action) block.append(proseParagraph(action));
      say(match.slice(1).find(Boolean));
      pos = match.index + match[0].length;
    }
    if (words.slice(pos).trim()) block.append(proseParagraph(words.slice(pos).trim()));
  }
  return block;
}
function speechView(entry) {
  if (entry.kind === 'action') return playerSpeech(entry);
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
  SceneEditor.refresh();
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
  if ($('table').hasAttribute('data-voice') && navigator.clipboard?.writeText) {
    panel.append(playerButton('Copy entry', async () => {
      panel.hidePopover();
      try { await navigator.clipboard.writeText(entry.text); }
      catch { status('Could not copy this entry. Select the text to copy it manually.'); }
    }, 'ghost entry-edit'));
  }
  if (canEditEntry(entry)) panel.append(playerButton('Edit message', () => { panel.hidePopover(); openEntryEdit(entry); }, 'ghost entry-edit'));
  if (canDeleteEntry(entry)) panel.append(playerButton(entry.kind === 'roll' ? 'Delete roll' : 'Delete message', () => { panel.hidePopover(); reviewEntryDelete(entry.id); }, 'ghost entry-delete'));
  positionMenu(panel, button, 168);
  panel.showPopover({ source: button });
  panel.children[0]?.focus();
}
$('table-more').addEventListener('toggle', event => {
  if (event.newState !== 'open') return;
  const panel = $('table-more');
  if (phoneLayout?.matches) {
    panel.scrollTop = 0;
    return;
  }
  const box = $('table-more-toggle').getBoundingClientRect();
  const menu = panel.getBoundingClientRect();
  const root = document.documentElement;
  const below = root.clientHeight - box.bottom;
  const top = below >= menu.height + 8 ? box.bottom + 5 : Math.max(8, box.top - menu.height - 5);
  panel.style.left = Math.max(8, Math.min(box.right - menu.width, root.clientWidth - menu.width - 8)) + 'px';
  panel.style.top = top + 'px';
});
$('table-more').addEventListener('click', event => {
  if (phoneLayout?.matches && event.target.closest('button:not([popovertarget]),a')) $('table-more').hidePopover?.();
});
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
  const summary = !entry.deleted && entry.kind === 'narration' && entry.style === 'scene' &&
    entry.author === 'Storyteller' && ChronicleTools.readSummary(entry.text);
  item.dataset.kind = entry.kind;
  item.dataset.entryId = entry.id;
  const eventType = entry.kind === 'roll' ? 'Dice' : entry.style === 'time'
    ? ({ Clock: 'Time', Health: 'Health', Bookkeeping: 'Resources' })[entry.author] : '';
  if (typeof eventType === 'string' && eventType && !entry.deleted) {
    item.dataset.eventType = eventType;
    item.eventKey = JSON.stringify([eventType, entry.author, entry.audience ?? '', entry.private, entry.seat]);
  }
  if (!entry.deleted && !entry.audience && !entry.private && ChronicleTurns.shared(entry) &&
    ['scene', 'speech', 'script'].includes(entry.style)) item.publicLine = entry.text.slice(0, 320);
  const mark = host ? sceneTimeline(host).get(entry.id) : null;
  const divider = mark?.divider || (entry.style === 'scene' && !(host && sceneTimeline(host).size) ? (summary ? 'Session summary' : 'Scene') : '');
  if (summary) item.dataset.summary = '';
  if (divider) item.dataset.sceneMark = divider;
  if (entry.style === 'scene' || entry.style === 'speech' || entry.style === 'ooc' || (entry.kind === 'narration' && ['script', 'time'].includes(entry.style))) item.dataset.style = entry.style;
  const margin = element('div', '', 'entry-margin');
  const author = element('strong', entryAuthor(entry));
  const authorSheet = ['action', 'roll'].includes(entry.kind) ? (host?.sheets ?? []).find(sheet => sheet.name === author.textContent) : null;
  const authorGlyph = authorSheet ? clanGlyph(authorSheet) : null;
  if (authorGlyph) margin.append(authorGlyph);
  margin.append(author);
  if (entry.kind === 'roll') margin.append(element('small', 'Dice roll'));
  if (!ChronicleTurns.shared(entry)) margin.append(element('small', 'Storyteller only', 'private-mark'));
  if (item.dataset.style && !summary) margin.append(element('small', entry.style === 'ooc' ? 'OOC' : entry.style === 'speech' ? 'Says' : 'Scene'));
  if (entry.audience) {
    item.dataset.private = '';
    const seat = host?.seats.find(candidate => candidate.id === entry.audience) ?? host?.archivedSeats?.find(candidate => candidate.id === entry.audience);
    margin.append(element('small', entry.channel || (seat && entry.kind !== 'action' ? `Private: ${seat.character}` : 'Private'), 'private-mark'));
  }
  if (Number.isFinite(entry.at) && !Number.isNaN(new Date(entry.at).getTime())) {
    // The in-world time when the clock is set; the real time stays on hover.
    const worldAt = entryWorldTime(entry);
    const time = element('small', worldAt ? World.shortWhen(worldAt) : realShort(entry.at), worldAt ? 'entry-world-time' : '');
    if (worldAt) time.title = realStamp(entry.at);
    margin.append(time);
  }
  const body = element('div', '', 'entry-body');
  const texts = !summary && entry.kind !== 'roll' && !entry.deleted && phoneLines(entry.text);
  if (texts) item.dataset.texts = '';
  body.append(summary ? summaryCard(summary) : texts ? textsView(entry, texts) : item.dataset.style === 'script' ? scriptView(entry.text) : entry.style === 'speech' && !entry.deleted ? speechView(entry) :
    (entry.kind === 'roll' && rollView(entry.text, Number.isFinite(entry.at) && Date.now() - entry.at < 8000)) || proseParagraph(entry.text));
  if (entry.kind === 'roll' && $('table').hasAttribute('data-voice')) {
    const outcome = body.querySelector('.outcome');
    if (outcome) {
      const receipt = element('details', '', 'voice-receipt');
      const label = body.firstElementChild?.textContent;
      receipt.append(element('summary', [label, outcome.textContent, body.querySelector('.roll-meta').textContent].filter(Boolean).join(' · ')), ...body.childNodes);
      body.append(receipt);
    }
  }
  if (mark?.changes.length) {
    const changes = element('ul', '', 'scene-changes');
    changes.setAttribute('aria-label', 'What changed');
    for (const line of mark.changes) changes.append(element('li', line));
    body.append(changes);
  }
  if (Number.isFinite(entry.editedAt)) margin.append(element("small", "Edited", "entry-edited"));
  item.append(margin, body);
  const aiTurn = sessionMode === 'local' && ChronicleTurns.gmTurn(host, entry.id);
  if (aiTurn) {
    const flag = playerButton('\u2691', () => openGmFlag(entry.id), 'ghost gm-flag');
    flag.setAttribute('aria-label', aiTurn.gmFlag ? 'View Storyteller mistake flag' : 'Flag a Storyteller mistake');
    flag.setAttribute('aria-haspopup', 'dialog');
    flag.title = aiTurn.gmFlag?.correctedAt ? 'Storyteller corrected this reply' : 'Flag a rules or continuity mistake';
    flag.toggleAttribute('data-flagged', Boolean(aiTurn.gmFlag));
    margin.append(flag);
    const versions = ChronicleTurns.swipes(host, entry.id);
    const swipeable = ChronicleTurns.canSwipe(host, entry.id);
    if (swipeable || versions?.texts.length > 1) body.append(swipeBar(entry.id, versions, swipeable));
    try {
      if (aiTurn.aiEvidence) {
        const evidence = ChronicleCanon.validateEvidence(aiTurn.aiEvidence);
        const details = element('details', '', 'gm-evidence');
        details.append(element('summary', evidence.passages.length ? 'Cited canon passages' : 'No canon source cited'));
        for (const row of evidence.passages) {
          const anchor = canonLink(evidence, row);
          anchor.prepend(row.id + ': ');
          details.append(anchor);
        }
        if (!evidence.passages.length) details.append(element('small', 'This narration is not a confirmed canon reference.'));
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
    const message = ChronicleWorld.parseText(line) ?? ChronicleWorld.parseGroup(line) ?? ChronicleWorld.parseCall(line);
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
function visibleToSeat(entry, seat) {
  return ChronicleTurns.shared(entry) && (entry.recipients ? entry.recipients.includes(seat) : !entry.audience || entry.audience === seat);
}
function entryForPlayer(entry) {
  if (entry.recipients) {
    const { recipients, ...safe } = entry;
    entry = safe;
  }
  const worldAt = host ? World.timeAt(host, entry?.at) : null;
  return worldAt ? { ...entry, worldAt } : entry;
}
function textBubble(message, sender, at) {
  const bubble = element('div', '', 'text-bubble');
  bubble.dataset.dir = message.dir;
  const number = message.group ? '' : phoneNumberOf(message.name);
  const head = message.group ? (message.sender || sender || 'Someone') + ' in ' + message.name
    : message.dir === 'out' ? (sender ? sender + ' → ' : 'To ') + message.name : message.name;
  if (message.group) bubble.dataset.group = '';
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
  if (!$('table').hasAttribute('data-voice')) $('recap-card').hidden = true;
  entrySound(entry);
  notePhoneEntry(entry);
  renderPoolHints();
}
// Opening a chronicle renders the whole journal at once: one DOM insert and one scene list, not one layout per entry.
function appendEntries(entries) {
  if (!entries.length) return;
  queuePhone();
  const fragment = document.createDocumentFragment();
  let marks = false;
  for (const entry of entries) {
    const item = makeEntry(entry);
    if (item.dataset.sceneMark) marks = true;
    if (journalFilter !== 'all') item.hidden = !ChronicleTools.shows(entry, journalFilter, myNames());
    fragment.append(item);
    entrySound(entry);
    notePhoneEntry(entry);
  }
  $('empty').hidden = true;
  $('journal').append(fragment);
  if (marks) refreshSceneJump();
  $('recap-card').hidden = true;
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
  if (phoneLayout?.matches) {
    $('table-more').hidePopover?.();
    $('tab-journal').onclick();
  }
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
  for (const tableId of tableStore.ids()) {
    const table = readTable(tableId);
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
    void tableStore.remove(table.id);
    for (const prefix of ['draft:local:', 'draft:coop:', 'solo-actor:']) localStorage.removeItem(key + prefix + table.id);
    actorChoices.delete(table.id);
  });
  // Its pictures go too, unless another saved chronicle still shows the same one.
  const kept = new Set([...savedChronicles.filter(item => item.id !== table.id).flatMap(item => ChroniclePortraits.ids(item.portraits)),
    ...ChronicleVault.imageIds(vaultRecords(), ChroniclePortraits.ids)]);
  for (const record of vaultRecords()) if (ChronicleVault.isLinked(record, table.id)) void vaultStore.put(ChronicleVault.unlink(record, table.id));
  ChroniclePortraits.remove(ChroniclePortraits.ids(table.portraits).filter(imageId => !kept.has(imageId)));
  refreshSaved();
  status(`${table.title} was deleted.`);
}

// ── Vault ───────────────────────────────────────────────────────────────────────────────────────────────
// Characters and NPCs that outlive one chronicle (src/chronicle-vault.js). A linked copy in a chronicle has the
// entry's id; saving the chronicle updates the entry, opening a chronicle pulls the newest version in.
const vaultRecords = () => {
  if (!vaultStore) return [];
  const out = [];
  for (const recordId of vaultStore.ids()) { try { const record = vaultStore.get(recordId); if (record?.kind) out.push(record); } catch { /* A damaged entry stays unlisted. */ } }
  return out;
};
const vaultGet = recordId => { try { return vaultStore?.get(recordId) ?? null; } catch { return null; } };
const vaultLinked = tableId => recordId => { const record = vaultGet(recordId); return record && ChronicleVault.isLinked(record, tableId) ? record : null; };
const rulesLabel = rules => rulesets[rules]?.label ?? rules;
// Current Blood and Willpower after this chronicle's bookings: part of the character's timestamped state here.
function vaultPools(table, sheet) {
  const pools = {};
  for (const pool of ChronicleVault.bookedPools) {
    const value = ChronicleTurns.balance(table, sheet.id, pool);
    if (Number.isInteger(value)) pools[pool] = Math.max(0, value);
  }
  return Object.keys(pools).length ? pools : null;
}
const worldNow = table => { try { return World.now(table) ?? null; } catch { return null; } };
function syncVault(before, next) {
  if (!vaultStore || !next?.id) return;
  try {
    const updates = ChronicleVault.push(before?.id === next.id ? before : null, next, vaultLinked(next.id), {
      poolsOf: sheet => vaultPools(next, sheet), world: worldNow(next), portraitOf: name => ChroniclePortraits.figure(next.portraits, name)
    });
    for (const record of updates) void vaultStore.put(record);
  } catch (error) { status('Vault: ' + error.message); }
}
// A renamed character keeps their seat label and picture; a renamed NPC also keeps their scene place.
function renameSheetData(table, sheetId, from, to) {
  const next = movePortrait(table, from, to);
  return { ...next, seats: next.seats.map(seat => seat.sheetId === sheetId ? { ...seat, character: to } : seat) };
}
// A vault picture shows in a chronicle that has none for that name yet.
function withVaultPortraits(table, records) {
  let portraits = table.portraits;
  for (const record of records) {
    if (!record.portrait || ChroniclePortraits.figure(portraits, record.name)) continue;
    const present = record.kind === 'character' ? (table.sheets ?? []).some(sheet => sheet.id === record.id) : Boolean(ChronicleNpcs.byId(table, record.id));
    if (present) portraits = { ...portraits, [ChroniclePortraits.key(record.name)]: { ...record.portrait, name: record.name } };
  }
  return portraits === table.portraits ? table : { ...table, portraits };
}
function pullVault(table) {
  const records = vaultRecords().filter(record => ChronicleVault.isLinked(record, table.id));
  if (!records.length) return table;
  try {
    let { table: next, renames } = ChronicleVault.pull(table, records);
    for (const { kind, id: itemId, from, to } of renames) next = kind === 'npc' ? renameNpcData(next, from, to) : renameSheetData(next, itemId, from, to);
    return withVaultPortraits(next, records);
  } catch (error) { status('Vault: ' + error.message); return table; }
}
// Save a chronicle's character or NPC into the vault, linked to that chronicle.
function saveToVault(kind, item) {
  if (!host || !vaultStore) throw Error('This browser cannot keep a vault.');
  if (!vaultGet(item.id) && vaultRecords().length >= ChronicleVault.limits.records) throw Error('The vault holds at most ' + ChronicleVault.limits.records + ' entries.');
  const record = ChronicleVault.capture(kind, host, item, {
    pools: kind === 'character' ? vaultPools(host, item) : null, world: worldNow(host), portrait: ChroniclePortraits.figure(host.portraits, item.name)
  }, vaultGet(item.id));
  void vaultStore.put(record);
  return record;
}
function unlinkFromVault(item) {
  const record = vaultGet(item.id);
  if (record && host) void vaultStore.put(ChronicleVault.unlink(record, host.id));
}
// A chronicle's entry is in sync with the vault when the entry exists and lists this chronicle.
const inVault = item => Boolean(host && item && vaultLinked(host.id)(item.id));
const vaultLinkCount = item => Object.keys(vaultGet(item.id)?.links ?? {}).length;
// The roster's vault button: save a sheet, or stop syncing it.
function vaultToggle(kind, item, rerender) {
  const linked = inVault(item);
  const count = linked ? vaultLinkCount(item) : 0;
  const button = playerButton(linked ? 'Vault ✓' : 'Save to vault', () => {
    try {
      if (!linked) { saveToVault(kind, item); status(item.name + ' is in the vault now and can join other ' + rulesLabel(host.rules) + ' chronicles.'); }
      else if (confirm('Stop syncing ' + item.name + ' with the vault? This chronicle keeps its copy; the vault keeps its own.')) { unlinkFromVault(item); status(item.name + ' no longer syncs with the vault.'); }
    } catch (error) { status(error.message); }
    rerender();
  }, linked ? 'small npc-in-scene' : 'ghost small');
  button.title = linked ? 'In the vault' + (count > 1 ? ', in ' + count + ' chronicles' : '') + '. Click to stop syncing.' : 'Keep this ' + (kind === 'npc' ? 'NPC' : 'character') + ' outside the chronicle, for other chronicles';
  return button;
}
// Add a vault entry to a chronicle: the open one, or a saved one from the library (only when no tab has it open).
function addVaultRecordTo(table, record) {
  let next = withVaultPortraits(ChronicleVault.addTo(table, record), [record]);
  void vaultStore.put(ChronicleVault.link(record, next));
  return next;
}
async function addVaultToSaved(record, tableId) {
  if (!navigator.locks) throw Error('This browser cannot safely change a saved chronicle here.');
  await navigator.locks.request(key + tableId, { ifAvailable: true }, lock => {
    if (!lock) throw Error('This chronicle is open in another tab. Add ' + record.name + ' there instead.');
    const table = readTable(tableId);
    if (!table) throw Error('That chronicle is missing or damaged.');
    void tableStore.put(addVaultRecordTo(table, record));
  });
}

// The vault dialog: the library's view of everything, or a picker from inside a chronicle (pick = 'character' | 'npc').
let vaultPick = null;
function openVault(pick = null) {
  vaultPick = pick;
  $('vault-feedback').textContent = '';
  $('vault-search').value = '';
  const rules = $('vault-rules');
  rules.replaceChildren();
  option(rules, 'all', 'All rulesets');
  for (const [rulesId, ruleset] of Object.entries(rulesets)) option(rules, rulesId, ruleset.label);
  rules.value = pick && host ? host.rules : 'all';
  rules.disabled = Boolean(pick);
  $('vault-kind').value = pick ?? 'all';
  $('vault-kind').disabled = Boolean(pick);
  $('vault-kicker').textContent = pick ? 'Add to ' + host.title : 'Across chronicles';
  $('vault-title').textContent = pick === 'character' ? 'Characters in the vault' : pick === 'npc' ? 'NPCs in the vault' : 'Vault';
  $('vault-actions').hidden = Boolean(pick);
  renderVault();
  if (!$('vault-dialog').open) $('vault-dialog').showModal();
  $('vault-search').focus();
}
function vaultDetail(record) {
  const data = record.data ?? {};
  const what = record.kind === 'character'
    ? [data.kind === 'dnd5e' ? [data.race, data.class, data.level ? 'level ' + data.level : ''].filter(Boolean).join(' ') : data.clan || ({ mortal: 'Mortal', ghoul: 'Ghoul' })[data.kind] || '', data.concept].filter(Boolean).join(', ')
    : [data.role, data.faction, ChronicleNpcs.statuses[data.status] && data.status !== 'active' ? ChronicleNpcs.statuses[data.status] : ''].filter(Boolean).join(' · ');
  return [ChronicleVault.kinds[record.kind], rulesLabel(record.rules), what].filter(Boolean).join(' · ');
}
// "Blood 4 · Willpower 3 · Hurt" or "HP 7" for the newest state of a vault character.
function vaultStateLine(values = {}) {
  const parts = [];
  if (Number.isInteger(values.blood)) parts.push('Blood ' + values.blood);
  if (Number.isInteger(values.willpower)) parts.push('Willpower ' + values.willpower);
  if (values.damage) { try { const wound = ChronicleSheets.woundOf?.({ damage: values.damage }); if (wound?.label) parts.push(wound.label); } catch { /* Shown without wounds. */ } }
  if (Number.isInteger(values.hp?.current)) parts.push('HP ' + values.hp.current);
  return parts.join(' · ');
}
function renderVault() {
  const all = ChronicleVault.sorted(vaultRecords().map(record => ChronicleVault.prune(record, savedChronicles.concat(host ? [host] : []).concat(featuredChronicle ?? []))));
  const kind = $('vault-kind').value, rules = $('vault-rules').value, query = $('vault-search').value;
  const shown = all.filter(record => (kind === 'all' || record.kind === kind) && (rules === 'all' || record.rules === rules) && ChronicleVault.matches(record, query));
  $('vault-empty').hidden = shown.length > 0;
  $('vault-empty').textContent = all.length ? (query ? 'Nothing matches.' : vaultPick ? 'Nothing in the vault plays by ' + rulesLabel(host.rules) + ' yet.' : 'Nothing here for this filter.')
    : 'The vault is empty. Open a chronicle and choose Save to vault on a character, or in an NPC’s ⋯ menu.';
  $('vault-list').replaceChildren(...shown.map(record => {
    const row = element('li', '', 'npc-row vault-row');
    row.dataset.kind = record.kind;
    const face = element('span', '', 'npc-row-face');
    const picture = record.portrait?.moods?.neutral ?? Object.values(record.portrait?.moods ?? {})[0];
    if (picture) { face.replaceChildren(portraitImage(picture, 'avatar-image', '')); face.toggleAttribute('data-face', true); }
    else face.textContent = record.name.slice(0, 1).toUpperCase();
    const text = element('div', '', 'npc-row-text');
    const title = element('div', '', 'npc-row-title');
    title.append(element('strong', record.name));
    text.append(title, element('small', vaultDetail(record)));
    const titles = Object.values(record.links ?? {});
    text.append(element('p', titles.length ? 'In ' + titles.join(', ') : 'Not in any chronicle on this device', 'npc-row-note'));
    const newest = ChronicleVault.latestState(record);
    if (newest) text.append(element('p', 'Latest state: ' + (record.links?.[newest.tableId] ?? 'another chronicle') + (newest.world ? ' · ' + newest.world.replace('T', ' ') : '') +
      ' · saved ' + new Date(newest.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + (vaultStateLine(newest.values) ? ' · ' + vaultStateLine(newest.values) : ''), 'npc-row-note'));
    const tools = element('div', '', 'button-row npc-row-tools');
    if (vaultPick) {
      const here = record.kind === 'character' ? tableSheets().some(sheet => sheet.id === record.id) : Boolean(ChronicleNpcs.byId(host, record.id));
      const add = playerButton(here ? 'In this chronicle ✓' : 'Add', () => addVaultToHost(record), here ? 'small npc-in-scene' : 'small');
      add.disabled = here;
      add.setAttribute('aria-label', here ? record.name + ' is in this chronicle' : 'Add ' + record.name + ' to this chronicle');
      tools.append(add);
    } else {
      const more = playerButton('⋯', () => showVaultMenu(record, more), 'ghost small npc-more');
      more.setAttribute('aria-label', 'More for ' + record.name);
      more.setAttribute('aria-haspopup', 'menu');
      tools.append(more);
    }
    row.append(face, text, tools);
    return row;
  }));
}
function addVaultToHost(record) {
  if (!host) return;
  // The newest version, also when the dialog was drawn before another tab saved.
  const fresh = vaultGet(record.id) ?? record;
  if (!changeDesk(table => addVaultRecordTo(table, fresh), 'vault-feedback')) return;
  $('vault-feedback').textContent = fresh.name + ' joined ' + host.title + '.';
  if (fresh.kind === 'character') {
    refreshActiveCharacter();
    renderCharacterRoster();
    if (sessionMode === 'coop') { syncGuestCharacters(); renderSeats(); }
  } else { if ($('npcs-dialog').open) renderNpcs(); renderNpcCards(); }
  broadcastPortraits();
  refreshPortraitViews();
  renderVault();
}
function showVaultMenu(record, anchor) {
  const panel = $('vault-menu');
  if (panel.matches?.(':popover-open')) panel.hidePopover();
  const close = action => () => { panel.hidePopover(); action(); };
  const items = [];
  const targets = savedChronicles.concat(featuredChronicle ?? []).filter(table => table.rules === record.rules && !table.scenarioId)
    .filter((table, index, list) => list.findIndex(other => other.id === table.id) === index)
    .filter(table => !(record.kind === 'character' ? (table.sheets ?? []).some(sheet => sheet.id === record.id) : ChronicleNpcs.byId(table, record.id)));
  if (targets.length) {
    items.push(element('p', 'Add to chronicle', 'npc-menu-head'));
    for (const table of targets) {
      const choice = playerButton(table.title, close(() => addVaultToSaved(vaultGet(record.id) ?? record, table.id)
        .then(() => { refreshSaved(); renderVault(); $('vault-feedback').textContent = record.name + ' joined ' + table.title + '.'; })
        .catch(error => { $('vault-feedback').textContent = error.message; })), 'ghost npc-menu-phone');
      choice.setAttribute('aria-label', 'Add ' + record.name + ' to ' + table.title);
      items.push(choice);
    }
  } else items.push(element('p', 'No other ' + rulesLabel(record.rules) + ' chronicle to add ' + record.name + ' to.', 'npc-menu-note'));
  items.push(playerButton('Remove from vault…', close(() => {
    if (!confirm('Remove ' + record.name + ' from the vault? Every chronicle keeps its own copy, but they stop syncing.')) return;
    void vaultStore.remove(record.id);
    $('vault-feedback').textContent = record.name + ' was removed from the vault.';
    renderVault();
  }), 'ghost'));
  panel.replaceChildren(...items);
  positionMenu(panel, anchor, 220);
  panel.showPopover({ source: anchor });
  const box = anchor.getBoundingClientRect();
  if (box.bottom + 5 + panel.offsetHeight > document.documentElement.clientHeight) panel.style.top = Math.max(8, box.top - panel.offsetHeight - 5) + 'px';
  panel.querySelector('button')?.focus();
}
// Imported entries are checked with their ruleset's own sheet rules before anything is stored.
function checkVaultRecord(record) {
  if (record.kind === 'character') normalizeAnySheet(ChronicleVault.materialize(record));
  else ChronicleNpcs.validate([ChronicleVault.materialize(record)]);
}
$('open-vault').onclick = () => openVault();
$('vault-search').oninput = $('vault-kind').onchange = $('vault-rules').onchange = () => renderVault();
$('vault-export').onclick = () => {
  const records = vaultRecords();
  if (!records.length) { $('vault-feedback').textContent = 'The vault is empty.'; return; }
  downloadFile(new Blob([JSON.stringify(ChronicleVault.exportBundle(records), null, 1)], { type: 'application/json' }), 'ChronicleDesk-vault-' + new Date().toISOString().slice(0, 10) + '.json');
  $('vault-feedback').textContent = 'Exported ' + records.length + (records.length === 1 ? ' entry' : ' entries') + '. Pictures stay in this browser.';
};
$('vault-import').onclick = () => $('vault-file').click();
$('vault-file').onchange = async () => {
  const input = $('vault-file');
  const file = input.files?.[0];
  input.value = '';
  if (!file || !vaultStore) return;
  try {
    if (file.size > 20_000_000) throw Error('This vault file is too large.');
    const result = ChronicleVault.importBundle(JSON.parse(await file.text()), vaultRecords(), { known: rules => Object.hasOwn(rulesets, rules), check: checkVaultRecord });
    for (const record of [...result.added, ...result.updated]) void vaultStore.put(record);
    $('vault-feedback').textContent = 'Imported ' + result.added.length + ' new, updated ' + result.updated.length + (result.skipped.length ? ', kept ' + result.skipped.length + ' newer or different here' : '') + '.';
    renderVault();
  } catch (error) { $('vault-feedback').textContent = error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message; }
};
$('roster-vault').onclick = () => openVault('character');
$('npc-vault').onclick = () => openVault('npc');

// World knowledge for one AI turn: the acting character, the NPCs named in the scene and the recent journal decide what fits.
function loreForTurn(table, actorId, actionText) {
  if (!table?.lore) return null;
  const names = { party: World.groupName(table) };
  for (const sheet of table.sheets ?? []) names['sheet:' + sheet.id] = sheet.name || 'Unnamed character';
  for (const npc of ChronicleNpcs.sorted(table)) names['npc:' + npc.id] = npc.name;
  const present = (Array.isArray(table.sceneNpcs) ? table.sceneNpcs : []).map(name => ChronicleNpcs.find(table, name)).filter(Boolean).map(npc => 'npc:' + npc.id);
  const recent = (table.entries ?? []).slice(-6).map(entry => entry.text ?? '').join(' ');
  const key = ChronicleNpcs.list(table).filter(npc => npc.central).map(npc => 'npc:' + npc.id);
  return ChronicleLore.contextFor(table, { actor: actorId ? 'sheet:' + actorId : null, present, text: actionText + ' ' + recent, names, key });
}

// Agent mode: the Storyteller looks knowledge up by tool call instead of getting a large selection up front.
// Read-only views over the table; each answer is small (a few KB).
function agentKnowledge(table, actorId) {
  const names = { party: World.groupName(table) };
  for (const sheet of table.sheets ?? []) names['sheet:' + sheet.id] = sheet.name || 'Unnamed character';
  for (const npc of ChronicleNpcs.sorted(table)) names['npc:' + npc.id] = npc.name;
  const present = (Array.isArray(table.sceneNpcs) ? table.sceneNpcs : []).map(name => ChronicleNpcs.find(table, name)).filter(Boolean).map(npc => 'npc:' + npc.id);
  const key = ChronicleNpcs.list(table).filter(npc => npc.central).map(npc => 'npc:' + npc.id);
  return {
    memory: query => table.lore ? ChronicleLore.contextFor(table, { actor: actorId ? 'sheet:' + actorId : null, present, text: query, names, key, budget: 3200 }) : null,
    npc: name => {
      const npc = ChronicleNpcs.find(table, name);
      if (!npc) return null;
      const ref = 'npc:' + npc.id;
      const profile = ChronicleNpcs.storytellerView(table, [npc.name]).find(row => row.name === npc.name) ?? { name: npc.name };
      // The reaction tool speaks as this NPC. Keep private preparation out of their answer.
      delete profile.note;
      const memory = table.lore ? ChronicleLore.contextFor(table, { actor: ref, present: [ref], text: npc.name, names, key: [ref], budget: 2200 }) : null;
      return {
        ...profile, ...(memory?.character ? { knows: memory.character } : {}),
        ...Object.fromEntries(['relationships', 'commitments', 'permissions', 'custody'].filter(kind => memory?.[kind]).map(kind => [kind, memory[kind]]))
      };
    }
  };
}

function resumeChronicle(table) {
  if (!table) return;
  // A chronicle that was hosting co-op recently reopens as co-op, so connected players can find it again.
  const coop = !table.scenarioId && Boolean(readHostSession(table.id));
  return openHost(table, false, 'local').then(() => { if (coop && host?.id === table.id && sessionMode === 'local') $('enable-coop').onclick(); })
    .catch(error => status(error.message));
}

function setHost(next) {
  try { void tableStore.put(next); }
  catch { throw Error('Could not save in this browser. Storage may be full or blocked. Export your journal, then free up space.'); }
  const changedCast = host && (host.npcs !== next.npcs || host.lore !== next.lore || host.seats !== next.seats || host.sheets !== next.sheets);
  const before = host;
  host = next;
  syncVault(before, next);
  if (changedCast) for (const peer of peers) sendCastMap(peer);
  watchStorage();
}

// Storage: a meter in the library, and one warning at the table when a save crosses 70 % or 90 %.
const storageItems = () => [...Object.keys(localStorage).map(name => [name, localStorage.getItem(name)]), ...tableStore.sizes()];
// IndexedDB has far more room than localStorage: the meter uses the browser's own estimate once it is known.
let storageQuota = null;
const storageBudget = () => tableStore?.kind === 'localstorage' || !storageQuota ? ChronicleStorage.budget : Math.max(ChronicleStorage.budget, Math.floor(storageQuota / 2));
try { navigator.storage?.estimate?.().then(estimate => { if (Number.isFinite(estimate?.quota)) storageQuota = estimate.quota; }).catch(() => { }); } catch { /* Keep the localStorage budget. */ }
let storageLevel = null;
let storagePersistAsked = false;
function watchStorage() {
  if (!storagePersistAsked) {
    storagePersistAsked = true;
    // Ask the browser not to clear saved chronicles when the disk runs low (Safari otherwise may after weeks unused).
    try { navigator.storage?.persist?.().catch(() => { }); } catch { /* Optional. */ }
  }
  let report;
  try { report = ChronicleStorage.report(storageItems(), key, storageBudget()); } catch { return; }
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
  try { report = ChronicleStorage.report(storageItems(), key, storageBudget()); } catch { box.hidden = true; return; }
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
          // Linked vault entries may have changed in another chronicle since this one was saved.
          if (!create) {
            const pulled = pullVault(host);
            if (pulled !== host) { void tableStore.put(pulled); host = pulled; }
          }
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
          $('mechanics').classList.toggle('trait-roll', supports(table, 'trait-rolls'));
          refreshActiveCharacter();
          refreshRollSheets(activeCharacter()?.id);
          updateRoll();
          appendEntries(ChronicleTurns.visible(host));
          refreshTurnUI();
          $('journal').scrollTop = $('journal').scrollHeight;
          if (sessionMode === 'coop') renderSeats();
          else renderLocalAudience();
          restoreComposerDraft();
          renderCharacterRoster();
          refreshWorld();
          showRecapCard();
          renderAiChanges();
          status(sessionMode === 'local'
            ? (host.scenarioId && !aiSettings.model ? 'To play this Oneshot, choose a local model under More > AI settings.' : '')
            : phoneLayout?.matches ? '' : 'Use Invite above the journal to add a player.');
        } catch (error) { host = null; reject(error); return; }
        return new Promise(unlock => { releaseHost = unlock; resolve(); });
      }).catch(reject);
    });
  } finally { openingHost = false; }
}

// Checks the Storyteller calls for come from the game system (V20: Frenzy, Rötschreck, Humanity in v20-system.js).
const v20Checks = v20System.checks;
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
  const local = sessionMode === 'local' && supports(host, 'sheets');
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
  if (sheetSystem(sheet)) return sheetSystem(sheet).sheets.summary(sheet);
  const health = healthState(sheet);
  return [...(health ? [healthLabel(health)] : []), ...sheetPools(sheet).map(pool => (pool === 'willpower' ? 'WP ' : 'Blood ') +
    ((table ? ChronicleTurns.balance(table, sheet.id, pool) : sheet.resources?.[pool]) ?? '?'))].join(' · ');
}
// Mortals have no blood pool.
const sheetPools = sheet => v20System.resources.pools(sheet);
// "Mortal · Concept" or "Clan · Generation 10 · Concept" for headers and lists.
function sheetLine(sheet, extra = []) {
  if (sheetSystem(sheet)) return sheetSystem(sheet).sheets.line(sheet, extra);
  return (isGhoul(sheet) ? ['Ghoul' + (sheet.clan ? ' (' + sheet.clan + ' domitor)' : ''), sheet.concept] : isMortal(sheet) ? ['Mortal', sheet.concept] : [sheet.clan, sheet.generation ? 'Generation ' + sheet.generation : '', sheet.concept])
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
function healthLabel(state) {
  if (!state?.level) return state?.label || 'Uninjured';
  const penalty = ChronicleSheets.health.penalties[state.level - 1];
  return [state.label, penaltyText({ level: state.level, penalty })].filter(Boolean).join(' · ');
}
function healthNote(state) {
  const text = state?.text ?? '';
  if (text === state?.label || /^[^(]*\((?:[^()]*\bBruised\b[^()]*)\)\s*$/u.test(text)) return '';
  if (!state?.boxes) return text;
  return text.replace(/^(?:uninjured|unhurt|healthy|unverletzt|bruised|hurt|injured|wounded|mauled|crippled|incapacitated)(?=$|[,;·\n(])[,;·\s]*/iu, '');
}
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
  if (sheetSystem(actor)) {
    // A sheet of its own system: its name, one line, and the vitals that system names.
    const open = playerButton('', () => openSheetEditor(actor, true), 'ghost small actor-card-open');
    open.setAttribute('aria-label', 'Open the sheet for ' + actor.name);
    const who = element('span', '', 'actor-card-name');
    who.append(element('strong', actor.name));
    open.append(who, element('span', sheetLine(actor) + ' · Sheet', 'actor-card-hint'));
    card.append(open, ...sheetSystem(actor).sheets.vitals(actor).map(item => line(item.label, item.value)));
    return;
  }
  const health = healthState(actor);
  const open = playerButton('', () => openSheetEditor(actor, true), 'ghost small actor-card-open');
  open.setAttribute('aria-label', 'Open the sheet for ' + actor.name);
  const who = element('span', '', 'actor-card-name');
  const glyph = clanGlyph(actor);
  if (glyph) who.append(glyph);
  who.append(element('strong', actor.name));
  const kindLabel = isGhoul(actor) ? 'Ghoul' : isMortal(actor) ? 'Mortal' : clean(actor.clan, 48) || 'Vampire';
  open.append(who, element('span', kindLabel ? kindLabel + ' · Sheet' : 'Sheet', 'actor-card-hint'));
  const healthTrackNode = Number.isInteger(health?.level) ? healthTrack(health) : null;
  let healthRow;
  if (supports(host, 'health')) {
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
let editingRevision = null;
let sheetInputs = [];
let sheetDetails = [];
function refreshRollSheets(selection = "") {
  const picker = $('roll-sheet');
  picker.replaceChildren();
  option(picker, '', 'Manual dice pool');
  for (const sheet of tableSheets()) option(picker, sheet.id, sheet.name);
  picker.value = tableSheets().some(sheet => sheet.id === selection) ? selection : '';
  $('roll-sheet-row').hidden = !supports(host, 'trait-rolls');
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
  $('roster-vault').hidden = !host || !vaultRecords().some(record => record.kind === 'character' && record.rules === host.rules);
  for (const sheet of tableSheets()) {
    const row = element('li', '', 'character-card');
    const actions = element('div', '', 'button-row');
    actions.append(playerButton('Open sheet', () => openSheetEditor(sheet, true), 'small'), playerButton('Roll', () => {
      $('character-panel').close();
      showDice(true, '', sheet.id);
    }, 'ghost small'));
    if (!sheetSystem(sheet)) {
      for (const kind of ChronicleSheets.kinds) {
        if (kind === (sheet.kind ?? 'vampire')) continue;
        const label = { vampire: 'Embrace', ghoul: 'Become Ghoul', mortal: 'Become Mortal' }[kind];
        actions.append(playerButton(label, () => openSheetEditor(sheet, false, kind), 'ghost small'));
      }
    }
    const current = sheetPools(sheet).map(key => {
      const points = ChronicleTurns.balance(host, sheet.id, key);
      return points === null ? '' : (key === 'blood' ? 'Blood ' : 'Willpower ') + points;
    }).filter(Boolean);
    const traits = sheetLine(sheet, current);
    actions.append(vaultToggle('character', sheet, renderCharacterRoster));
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
  if (!supports(host, 'sheets') || $('character-panel').open) return;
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
  setupVoice(true);
  $('local-controls').hidden = true;
  $('connection-details').hidden = false;
  renderConnectionLogs();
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
  $('resource-amount-field').hidden = !['feed', 'recover', 'blood-spend', 'willpower-spend'].includes(input.kind);
  $('resource-amount').disabled = $('resource-amount-field').hidden;
  $('resource-amount').max = ['recover', 'willpower-spend'].includes(input.kind) ? 10 : 100;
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
  renderBoost(sheet);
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
        const reversed = ChronicleTurns.undoResource(host, sheet.id, entry.id, Date.now());
        if (receipt.healing) saveHealthChange(sheet, reversed, 'undo');
        else setHost(reversed);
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
// Blood boost (src/v20-mechanics.js): the Blood is a normal booking, the dots sit on the sheet until the scene ends.
function renderBoost(sheet) {
  const show = Boolean(sheet) && !isMortal(sheet) && supports(host, 'resources');
  $('resource-boost').hidden = !show;
  if (!show) return;
  const active = V20Mechanics.boosts(sheet);
  $('boost-active').textContent = active.length ? 'Active: ' + active.map(([trait, dots]) => trait + ' +' + dots).join(', ') + '. Rolls add these dots.' : 'No boost active. Max ' + V20Mechanics.traitMax(sheet) + ' dots per Attribute, ' + V20Mechanics.bloodPerTurn(sheet) + ' Blood per turn at this generation.';
  $('boost-clear').hidden = !active.length;
}
$('boost-apply').onclick = () => {
  try {
    const sheet = tableSheets().find(item => item.id === resourceActor);
    if (!sheet) return;
    const plan = V20Mechanics.boost(sheet, $('boost-attribute').value, $('boost-amount').valueAsNumber, ChronicleTurns.balance(host, sheet.id, 'blood'));
    setHost(ChronicleTurns.postResource(host, sheet.id, { kind: 'blood-spend', amount: plan.blood, note: plan.note }, id(), Date.now()).table);
    saveHostSheet(sheet.id, { ...tableSheets().find(item => item.id === sheet.id), boost: plan.boost });
    refreshAfterResource();
    $('resource-feedback').textContent = 'Boosted. ' + plan.overTurn;
  } catch (error) { $('resource-feedback').textContent = error.message; }
};
$('boost-clear').onclick = () => {
  try {
    const sheet = tableSheets().find(item => item.id === resourceActor);
    if (!sheet) return;
    const { boost, ...rest } = sheet;
    saveHostSheet(sheet.id, rest);
    refreshAfterResource();
    $('resource-feedback').textContent = 'Boosts cleared.';
  } catch (error) { $('resource-feedback').textContent = error.message; }
};
// Healing with Blood from the health dialog: one Blood per bashing or lethal level, booked like any spend.
function healWithBlood(sheetId) {
  changeHealth(sheetId, null, 'blood');
}
function refreshAfterResource() {
  refreshLocalJournal();
  if (sessionMode === 'coop') syncGuestCharacters();
  renderResourceBook();
}
function openResources(actorId) {
  const sheet = tableSheets().find(item => item.id === actorId);
  if (!sheet || !supports(host, 'resources')) return;
  resourceActor = actorId;
  $('resources-title').textContent = sheet.name + ' / Resources';
  $('resource-form').reset();
  for (const choice of $('resource-kind').options ?? []) choice.hidden = choice.disabled = isMortal(sheet) && ['awaken', 'feed', 'blood-spend'].includes(choice.value);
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

let editingNpcSheet = null;
function openNpcSheet(npc) {
  const kind = npc.profile?.kind;
  const sheet = npc.sheet ?? { name:npc.name, kind:kind === 'ghoul' ? 'ghoul' : ['mortal','hunter'].includes(kind) ? 'mortal' : 'vampire',
    attributes:{}, abilities:{}, ...(npc.profile?.clan && kind === 'vampire' ? { clan:npc.profile.clan } : {}) };
  openSheetEditor(sheet, false, null, npc.id);
}
function openSheetEditor(sheet, viewing = false, targetKind = null, npcId = null) {
  editingNpcSheet = npcId;
  // A system with its own sheets draws them itself (dnd5e-ui.js).
  const screens = systemUI();
  if (screens?.openSheet && (!sheet || sheetSystem(sheet))) { screens.openSheet(sheet, { viewing: !host || viewing }); return; }
  const readOnly = !host || viewing;
  if ((!host && (!sheet || !guest?.admitted)) || (host && !supports(host, 'sheets'))) return;
  $('sheet-host-tools').hidden = readOnly || !!npcId;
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
  // Experience: the Storyteller awards and spends on any sheet; a co-op player spends on their own.
  const xpOpen = Boolean(sheet && readOnly && (host ? supports(host, 'experience') : guest?.xp && guest.sheet?.id === sheet.id));
  $('sheet-xp').hidden = !xpOpen;
  $('sheet-xp').textContent = 'Experience (' + ChronicleSheets.experience.left(sheet) + ')';
  $('sheet-xp').onclick = () => { if (xpOpen) openXpSpend(sheet); };
  $('cancel-sheet').textContent = readOnly ? 'Close' : 'Cancel';
  $('sheet-debug').hidden = Boolean(sheet);
  $('sheet-joinable').checked = Boolean(sheet?.joinable);
  $('sheet-name').readOnly = readOnly || !!npcId;
  if ($('sheet-dialog').open) $('sheet-dialog').close();
  editingSheet = sheet?.id ?? null;
  editingRevision = sheet?.revision ?? null;
  $('sheet-kicker').textContent = readOnly ? (isGhoul(sheet) ? 'V20 / Ghoul' : isMortal(sheet) ? 'V20 / Mortal' : 'V20 / Vampire') : sheet ? 'V20 / Editing character' : 'V20 / New character';
  if (npcId) $('sheet-kicker').textContent = 'Storyteller / Private NPC sheet';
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
      group.append(element('legend', category));
      for (const name of names) {
        const field = document.createElement('label');
        const input = document.createElement('input');
        Object.assign(input, { type: 'number', min: 0, max: 10, step: 1, value: sheet?.[kind]?.[name] ?? '' });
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
  for (const [value, label] of [['vampire', 'Vampire'], ['mortal', 'Mortal human'], ['ghoul', 'Ghoul']]) option(kindInput, value, label);
  const originalKind = sheet?.kind ?? 'vampire';
  kindInput.value = targetKind ?? originalKind;
  kindField.append('Kind', kindInput);
  const groups = new Map([
    ['Identity', editGroup('Identity', true)],
    ['Advantages', editGroup('Disciplines & advantages')],
    ['State', editGroup('Health & progression')],
    ['Resources', editGroup('Resource values')],
    ['Details', editGroup('Merits, flaws & notes')]
  ]);
  const transitionHint = element('p', '', 'hint sheet-wide');
  groups.get('Identity').append(kindField, transitionHint);
  for (const field of sheetFields) {
    const [section, key] = field.key.split(".");
    const value = key ? sheet?.[section]?.[key] : sheet?.[section];
    const input = document.createElement(field.type === 'longtext' ? 'textarea' : 'input');
    if (field.type === 'integer') Object.assign(input, { type: 'number', step: 1, min: field.min, max: field.max });
    if (field.type === 'longtext') input.rows = 2;
    if (field.key === 'pronouns' && !readOnly) {
      input.id = 'sheet-pronouns';
      input.placeholder = 'Optional; choose or type your own';
      input.setAttribute('list', 'sheet-pronouns-options');
      const list = document.createElement('datalist');
      list.id = 'sheet-pronouns-options';
      for (const pronouns of ['she/her', 'he/him', 'they/them', 'she/they', 'he/they', 'any pronouns']) {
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
    if (key && ['blood', 'willpower'].includes(key) && sheetBalanceLocked(sheet?.id, key)) {
      input.disabled = true;
      input.title = 'Starting value is locked while the ledger depends on it.';
    }
    const label = document.createElement('label');
    if (field.type === 'longtext') label.className = 'sheet-wide';
    label.append(field.label, input);
    groups.get(field.group).append(label);
    sheetDetails.push({ field, input, label });
  }
  let lastKind = originalKind;
  const clanValues = new Map();
  const showKind = () => {
    const kind = kindInput.value;
    const changing = sheet && kind !== originalKind;
    transitionHint.hidden = !changing;
    transitionHint.textContent = changing ? 'Changing ' + originalKind + ' to ' + kind +
      '. Save to apply. Inactive fields are kept privately. Temporary boosts end.' +
      (kind === 'vampire' ? ' Review clan, generation, sire and starting Blood.' :
        kind === 'ghoul' ? ' Review the domitor\'s clan and Disciplines.' : '') : '';
    const restored = sheet && kind !== lastKind ? ChronicleSheets.transitionSheet(sheet, kind) : null;
    const hidden = hiddenFields(kindInput.value);
    for (const { field, label, input } of sheetDetails) {
      label.hidden = hidden.includes(field.key);
      if (field.key === 'clan' && lastKind !== kind) {
        clanValues.set(lastKind, input.value);
        input.value = clanValues.get(kind) ?? restored?.clan ?? '';
      } else if (restored && hiddenFields(lastKind).includes(field.key) && !label.hidden && input.value === '') {
        const [section, key] = field.key.split('.');
        input.value = (key ? restored[section]?.[key] : restored[section]) ?? '';
      }
      if (field.key.startsWith('boost.')) label.hidden ||= Boolean(changing);
      input.disabled = label.hidden || (['resources.blood', 'resources.willpower'].includes(field.key) && sheetBalanceLocked(sheet?.id, field.key.split('.')[1]));
      if (changing && !label.hidden && ChronicleSheets.vampireOnly.includes(field.key)) {
        const section = label.closest?.('details');
        if (section) section.open = true;
      }
      // A ghoul's clan field names its domitor's clan, which makes those Disciplines cheaper.
      if (field.key === 'clan') label.firstChild.textContent = kindInput.value === 'ghoul' ? "Domitor's clan" : field.label;
    }
    groups.get('Advantages').closest?.('details')?.querySelector?.('summary')?.replaceChildren(hidden.includes('disciplines') ? 'Advantages' : 'Disciplines & advantages');
    lastKind = kind;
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
  if (Number.isInteger(sheet.xp) || Number.isInteger(sheet.xpTotal)) {
    const xpStat = metric('Experience', sheet.xp ?? 0, null, 'sheet-xp');
    if (Number.isInteger(sheet.xpTotal)) xpStat.append(element('p', sheet.xpTotal + ' earned', 'sheet-health-note'));
  }
  const health = healthState(sheet);
  const healthStat = metric('Health', health ? healthLabel(health) : null, null, 'sheet-health');
  if (Number.isInteger(health?.level)) healthStat.append(healthTrack(health));
  if (health?.note) healthStat.append(element('p', health.note, 'sheet-health-note'));
  if (supports(host, 'health') && sheet.id && tableSheets().some(item => item.id === sheet.id)) healthStat.append(playerButton('Change', () => openHealth(sheet.id), 'ghost small sheet-health-change'));
  // Free notes beyond the level and its legend stay readable.
  const woundNote = healthNote(health);
  if (woundNote) healthStat.append(element('p', woundNote, 'sheet-health-note'));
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
    if (['pronouns', 'clan', 'generation', 'concept', 'path', 'humanity', 'health', 'nature', 'demeanor'].includes(field.key) || rated.some(item => item[2] === field.key) ||
      hiddenFields(sheet.kind ?? 'vampire').includes(field.key) || ['xp', 'xpTotal'].includes(field.key) ||
      field.key.startsWith('resources.') || (!host && ['notes', 'player'].includes(field.key))) continue;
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
  sections.setAttribute('role', 'group');
  sections.setAttribute('aria-label', 'Character sheet sections');
  const pages = [[traits, 'Traits'], [profile, 'Profile']];
  const buttons = pages.map(([page, label], index) => {
    page.id = 'sheet-page-' + index;
    const button = playerButton(label, () => {
      buttons.forEach((tab, i) => {
        tab.setAttribute('aria-pressed', String(i === index));
        pages[i][0].hidden = i !== index;
      });
    }, 'ghost small');
    button.setAttribute('aria-controls', page.id);
    button.setAttribute('aria-pressed', String(index === 0));
    page.hidden = index !== 0;
    return button;
  });
  sections.append(...buttons);
  view.append(sections, traits, profile);
}
const sheetBalanceLocked = (sheetId, key) => Boolean(host && sheetId && (host.turns?.some(turn => turn.actorId === sheetId &&
  ((turn.status === 'closed' && turn.resource?.key === key) || (['open', 'closed'].includes(turn.status) && turn.rollSpend?.key === key))) ||
  ChronicleTurns.resourceEntries(host, sheetId).some(({ receipt }) => receipt.pool === key && receipt.voidedAt == null)));
function saveHostSheet(sheetId, draft) {
  if (!supports(host, 'sheets')) throw Error('Open a V20 table as Storyteller first.');
  const previous = sheetId && tableSheets().find(sheet => sheet.id === sheetId);
  if (sheetId && !previous) throw Error('That character sheet no longer exists.');
  const custom = sheetSystem(draft);
  const sheet = {
    ...normalizeAnySheet(draft), joinable: Boolean(draft.joinable), ...(clean(draft.player, 48) ? { player: clean(draft.player, 48) } : {}),
    id: previous?.id ?? id(), revision: (previous?.revision ?? 0) + 1
  };
  if (!custom && previous) {
    const kind = sheet.kind ?? 'vampire';
    const changing = kind !== (previous.kind ?? 'vampire');
    if (changing && ChronicleTurns.active(host)?.actorId === sheetId) throw Error('Finish the open turn before changing character kind.');
    const inactive = changing ? ChronicleSheets.transitionSheet(previous, kind).inactive : previous.inactive;
    if (inactive) sheet.inactive = inactive;
    if (changing) delete sheet.boost;
  }
  if (!custom) for (const key of ['blood', 'willpower']) {
    if (key === 'blood' && isMortal(sheet)) continue;
    const locked = sheetBalanceLocked(sheet.id, key);
    if (locked && sheet.resources?.[key] !== (previous?.resources?.[key] ?? previous?.inactive?.['resources.' + key])) throw Error('Undo dependent turns and bookings before changing starting ' + key + '.');
    const cap = ChronicleTurns.resourceCapacity(sheet, key);
    const current = locked ? ChronicleTurns.balance(previous?.inactive?.['resources.' + key] != null ? { ...host, sheets: [sheet] } : host, sheet.id, key) : sheet.resources?.[key];
    if (cap !== null && current > cap && (cap !== ChronicleTurns.resourceCapacity(previous, key) || sheet.resources?.[key] !== previous?.resources?.[key])) {
      throw Error('Current ' + key + ' is above its capacity (' + cap + ').');
    }
  }
  const renamed = previous && previous.name !== sheet.name;
  setHost(movePortrait({
    ...host, sheets: previous ? tableSheets().map(old => old.id === sheet.id ? sheet : old) : [...tableSheets(), sheet],
    seats: host.seats.map(seat => seat.sheetId === sheet.id ? { ...seat, character: sheet.name } : seat)
  }, renamed ? previous.name : '', sheet.name));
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
  for (const { kind, name, input } of sheetInputs) input.value = kind === 'attributes' ? 3 : name === 'Stealth' ? 3 : 2;
  const sample = { clan: 'Brujah', concept: 'Playtest character', generation: 13, humanity: 7, xp: 0, 'resources.blood': 8, 'resources.bloodMax': 10, 'resources.willpower': 5, 'resources.willpowerMax': 5, health: 'Uninjured' };
  for (const { field, input } of sheetDetails) input.value = sample[field.key] ?? '';
  $('sheet-feedback').textContent = 'Test values filled in. Save to add a new sheet.';
};
$('new-sheet').onclick = () => openSheetEditor(null);

// Character creation, freebies and experience live in src/v20-creation.js.
wireCreation();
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
    const kind = ['mortal', 'ghoul'].includes($('sheet-kind')?.value) ? $('sheet-kind').value : undefined;
    const draft = { name: $('sheet-name').value, kind, joinable: $('sheet-joinable').checked, attributes: {}, abilities: {} };
    for (const { kind, name, input } of sheetInputs) if (input.value !== '') draft[kind][name] = input.valueAsNumber;
    for (const { field, input } of sheetDetails) {
      if (input.value === '' || hiddenFields(kind ?? 'vampire').includes(field.key)) continue;
      const [section, key] = field.key.split('.');
      const value = field.type === 'integer' ? input.valueAsNumber : input.value;
      if (key) (draft[section] ??= {})[key] = value;
      else draft[section] = value;
    }
    if (editingNpcSheet) {
      const npc = ChronicleNpcs.byId(host, editingNpcSheet);
      if (!npc) throw Error('This NPC no longer exists.');
      const profile = { ...npc.profile, kind:kind === 'mortal' && npc.profile?.kind === 'hunter' ? 'hunter' : kind || 'vampire' };
      setHost(ChronicleNpcs.save(host, { id:npc.id, profile, sheet:draft }));
      $('sheet-dialog').close();
      return;
    }
    if (editingSheet && editingRevision !== (tableSheets().find(item => item.id === editingSheet)?.revision ?? null))
      throw Error('This character changed during editing. Reopen the sheet to review the latest values.');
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
  const v20 = supports(host, 'checks');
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
  $('roll-sheet-row').hidden = !supports(host, 'trait-rolls') || Boolean(target);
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
    for (const field of ['attributeDots', 'abilityDots', 'specialty']) $('roll').elements.namedItem(field).disabled = true;
    $('request-roll').textContent = request ? 'Cancel request' : 'Request roll';
    const privateSeat = request ? request.audience : $('audience').value;
    const context = (request ? 'Waiting for ' : 'Request from ') + target.character;
    $('roll-audience').textContent = 'Only ' + target.character + ' gets the request. ' + (privateSeat && roomOf(target.id)?.id === privateSeat ? 'Result in ' + roomOf(target.id).name : privateSeat === target.id ? 'The result stays private.' : 'The result goes in the table journal.');
    if (request) {
      $('roll-hint').textContent = checkLabel(request) + ' is waiting for the player.';
      renderRollSummary(context, checkLabel(request), request.pool + 'd10', request.effectiveDifficulty);
    } else try {
      if (privateSeat && privateSeat !== target.id && roomOf(target.id)?.id !== privateSeat) throw Error('Clear the private audience or select the same player.');
      const pool = derivePool(seatSheet(target), values.attribute, values.ability, values.difficulty);
      $('roll-hint').textContent = (pool.wound ? rules.title(pool) + ' · ' : '') + rules.pool(pool) + 'd10 / Difficulty ' + pool.difficulty;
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
  renderRollContest(v20 && !active);
  if (active?.actorId) $('roll-sheet').value = active.actorId;
  const sheet = supports(host, 'trait-rolls') ? selectedSheet() : null;
  if (v20) annotateTraitChips(sheet);
  if (supports(host, 'trait-rolls')) {
    $('roll-sheet').disabled = Boolean(active);
    $('edit-sheet').disabled = !sheet;
    for (const field of ['attributeDots', 'abilityDots', 'specialty']) $('roll').elements.namedItem(field).disabled = Boolean(sheet);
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
  $('roll-button').textContent = rules.pool ? (pool >= 1 ? `Roll ${pool}d10` : 'Roll') : rules.button ? rules.button(values) : `Roll d${values.sides || ''}`;
  $('roll-hint').textContent = rules.hint?.(values) ?? '';
  const manualDice = rules.pool ? (pool >= 1 ? pool + 'd10' : 'No valid pool') : rules.dice ? rules.dice(values) : (values.sides ? 'd' + values.sides : '');
  renderRollSummary(v20 ? 'Manual pool' : 'Manual roll', traits, manualDice, v20 ? (values.difficulty || '?') : null);
  if (v20 && pool >= 1) renderOdds(pool, values.difficulty, values.specialty === true);
}

const modes = {
  ooc: ['Out of character', 'Table talk', 'Out of character', 'Speak as yourself, outside the scene.'],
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
  renderStage();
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
  if (sessionMode === 'local' && supports(host, 'turns')) refreshTurnUI();
}

function initialSidebarOpen() {
  // The phone's Table page covers the journal. Keep its state separate from the desktop split.
  if (phoneLayout?.matches) return false;
  let saved;
  try { saved = read('table-sidebar'); } catch { /* Optional preference. */ }
  return typeof saved === 'boolean' ? saved : Boolean(host) && sessionMode !== 'local';
}
function setTableSidebar(open) {
  const sidebar = $('table-sidebar');
  if (!open && sidebar.contains?.(document.activeElement)) $(phoneLayout?.matches ? 'tab-scene' : 'sidebar-toggle').focus();
  sidebar.hidden = !open;
  $('sidebar-toggle').setAttribute('aria-expanded', String(open));
  $('table').toggleAttribute('data-sidebar-open', open);
  refreshMobileTabs();
}
function showMobilePage(stage) {
  if (!$('table-sidebar').hidden) setTableSidebar(false);
  $('table').toggleAttribute('data-mobile-stage', stage);
  refreshMobileTabs();
}
function refreshMobileTabs() {
  const scene = !$('table-sidebar').hidden;
  const stage = $('table').hasAttribute('data-mobile-stage');
  const active = scene ? 'tab-scene' : stage ? 'tab-stage' : 'tab-journal';
  for (const id of ['tab-journal', 'tab-stage', 'tab-scene']) {
    if (active === id) $(id).setAttribute('aria-current', 'page');
    else $(id).removeAttribute('aria-current');
  }
  $('tab-stage').hidden = !$('table').hasAttribute('data-voice');
  $('tab-scene').setAttribute('aria-expanded', String(scene));
  $('tab-dice').hidden = $('tool-dice').hidden;
  $('tab-sheet').hidden = $('character-shortcut').hidden && !guest?.sheet;
}
$('tab-journal').onclick = () => {
  if ($('table').hasAttribute('data-voice')) $('voice-log').onclick();
  else setTableSidebar(false);
  const journal = $('journal');
  journal.scrollTop = journal.scrollHeight;
};
$('tab-stage').onclick = () => {
  if (!$('table').hasAttribute('data-voice')) return;
  if ($('table').hasAttribute('data-writing')) $('voice-write').onclick();
  showMobilePage(true);
  renderLayout();
};
$('tab-scene').onclick = () => {
  const open = $('table-sidebar').hidden;
  setTableSidebar(open);
  if (open) $('close-sidebar').focus();
};
$('tab-sheet').onclick = () => {
  const actor = host && sessionMode === 'local' ? activeCharacter() : null;
  if (actor) openSheetEditor(actor, true);
  else $('character-shortcut').onclick();
};
$('tab-dice').onclick = () => $('tool-dice').onclick();
function toggleTableSidebar(open) {
  setTableSidebar(open);
  if (typeof guest?.pairingSidebar === 'boolean') guest.pairingSidebar = open;
  if (phoneLayout?.matches) return;
  try { write('table-sidebar', open); } catch { /* This session still uses the selected layout. */ }
}
$('sidebar-toggle').onclick = () => {
  const open = $('table-sidebar').hidden;
  toggleTableSidebar(open);
  if (open && phoneLayout?.matches) $('close-sidebar').focus();
};
$('close-sidebar').onclick = () => toggleTableSidebar(false);

function updateRollAudience() {
  const seat = host.seats.find(item => item.id === $('audience').value);
  $('roll-audience').textContent = sessionMode === 'local' ? 'Saved to your local journal.' :
    selectedRoom() ? 'Room: ' + selectedRoom().name : seat ? 'Visible only to the Storyteller and ' + seat.character + '.' : 'Visible to everyone at the table.';
}
function showDice(open, target = '', explicitSheet = '') {
  const dialog = $('mechanics');
  const rollSheet = open && !target && explicitSheet ? tableSheets().find(sheet => sheet.id === explicitSheet) : null;
  if (rollSheet && sheetSystem(rollSheet) && systemUI()?.openRoll) { systemUI().openRoll(rollSheet); return; }
  if (!open) {
    if (dialog.open) dialog.close();
    return;
  }
  if (!host || dialog.open) return;
  $('roll-error').textContent = '';
  refreshRollTargets(target);
  if (!target && supports(host, 'trait-rolls')) {
    if (explicitSheet) refreshRollSheets(explicitSheet);
    else if (sessionMode === 'local') refreshRollSheets(ChronicleTurns.active(host)?.actorId ?? activeCharacter()?.id);
  }
  $('roll-willpower').checked = false;
  $('roll-npc-quick').hidden = target !== '' || !quickSystem() || !quickPeople().scene.length && !ChronicleNpcs.list(host).length;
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
  $('create-lobby').hidden = !networkSettings.meteredKey || !canShareMeteredLink();
  $('invite-toggle').hidden = !host || sessionMode !== 'coop';
  if ($('invite-toggle').hidden) invitePanel.hidePopover?.();
  $('invite').hidden = !relay && !pairingEnabled;
  $('invite').textContent = relay ? 'Individual link' : 'Manual exchange';
  $('pair-invite').hidden = !relay || !pairingEnabled;
  $('invite-help').hidden = relay || pairingEnabled;
  $('invite-settings').hidden = relay || pairingEnabled;
  if (!$('create-lobby').disabled) $('invite').disabled = !relay && Boolean(activeInvite);
  $('pair-invite').disabled = Boolean(activeInvite);
  $('nav-join').hidden = (!pairingEnabled && !canShareMeteredLink()) || Boolean(relayInvite || meteredInvite) || !$('table').hidden;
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
    return {
      seat: seat.id, character: seat.character, name: seat.name,
      state: !connected ? 'away' : connected.pc?.connectionState === 'disconnected' ? 'reconnecting' : 'here'
    };
  });
}
function broadcastPresence(force = null) {
  if (!host || sessionMode !== 'coop') return;
  const players = presenceList();
  const text = JSON.stringify([players, sceneRooms()]);
  if (text === lastPresence && !force) return;
  lastPresence = text;
  for (const peer of peers) {
    if ((force ? peer === force : true) && peer.presence && peer.seat && !peer.closed && !peer.closing) send(peer, { type: 'presence', players, room: roomOf(peer.seat)?.name ?? '', roomId: roomOf(peer.seat)?.id ?? '' });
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

function sceneRooms() { return host?.world?.rooms ?? []; }
function roomOf(seat) { return sceneRooms().find(room => room.seats.includes(seat)); }
const roomStages = new Map(), roomMusic = new Map();
let stageScope = '';
function selectedRoom() { return sceneRooms().find(r => r.id === $('audience').value); }
function switchStage() {
  const next = selectedRoom()?.id ?? '';
  if (next === stageScope) return;
  roomStages.set(stageScope, { ...roomStages.get(stageScope), focus: stageFocus, mood: stageMood });
  stageScope = next;
  SceneEditor.refresh();
  stageFocus = roomStages.get(next)?.focus ?? null;
  stageMood = roomStages.get(next)?.mood ?? null;
  speakAsFocus = true;
  renderStage();
}
function saveRooms(rooms) {
  const before = new Map(host.seats.map(s => [s.id, roomOf(s.id)?.id]));
  const world = { ...host.world, rooms };
  if (world.layouts) world.layouts = Object.fromEntries(Object.entries(world.layouts).filter(([key]) =>
    key === 'main' || rooms.some(r => r.id === key)));
  setHost({ ...host, world });
  SceneSync.broadcast();
  SceneEditor.refresh();
  renderSeats();
  for (const peer of peers) if (peer.seat && !peer.closed && !peer.closing && before.get(peer.seat) !== roomOf(peer.seat)?.id) {
    sendStage(peer);
    sendPortraits(peer);
    send(peer, { type: 'audio', cue: { kind: 'music', id: musicFor(peer.seat) } });
  }
}
submit($('room-create'), () => {
  const name = clean($('room-name').value, 40);
  if (!name || sceneRooms().some(room => room.name.toLowerCase() === name.toLowerCase())) throw Error('Choose a unique room name.');
  if (sceneRooms().length >= 20) throw Error('Close a room first.');
  saveRooms([...sceneRooms(), { id: id(), name, seats: [] }]);
  $('room-name').value = '';
});
function moveToRoom(seat, destination) {
  saveRooms(sceneRooms().map(room => ({
    ...room, seats: [
      ...room.seats.filter(s => s !== seat), ...(room.id === destination ? [seat] : [])
    ]
  })));
}
function renderRooms() {
  $('rooms-panel').hidden = sessionMode !== 'coop' || !host;
  const list = $('room-list');
  list.replaceChildren();
  for (const room of sceneRooms()) {
    option($('audience'), room.id, 'Room: ' + room.name);
    const row = element('div', '', 'world-row');
    row.append(playerButton(room.name, () => {
      $('audience').value = room.id;
      markAudience();
      saveComposerDraft();
      focusComposer();
    }, 'ghost small'), playerButton('Close room', () => {
      if (host.world?.layouts?.[room.id]?.items.length && !confirm('Close this room and remove its layout? Export the layout first to reuse it.')) return;
      saveRooms(sceneRooms().filter(r => r.id !== room.id));
    }, 'ghost small'));
    list.append(row);
  }
  if (!sceneRooms().length) return;
  for (const seat of host.seats.filter(s => !s.banned)) {
    const label = element('label', seat.character || seat.name);
    const picker = document.createElement('select');
    option(picker, '', 'Everyone');
    for (const room of sceneRooms()) option(picker, room.id, room.name);
    picker.value = roomOf(seat.id)?.id ?? '';
    picker.onchange = () => moveToRoom(seat.id, picker.value);
    label.append(picker);
    list.append(label);
  }
}
function renderSeats() {
  $('connection-count').textContent = host.seats.filter(seat => !seat.banned && connectedSeat(seat.id)).length + ' connected';
  const audience = $('audience').value;
  const focused = document.activeElement?.dataset?.focusKey;
  $('audience').replaceChildren();
  option($('audience'), '', 'Everyone');
  renderRooms();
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
    if (seatHealth && Number.isInteger(seatHealth.level) && supports(host, 'health')) {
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
    actions.append(playerButton('Connection log', () => openConnections(seat.id), 'ghost'));
    actions.append(playerButton('Remove seat', () => reviewModeration(seat, 'remove'), 'ghost'));
    for (const button of actions.children) button.dataset.focusKey = seat.id + button.textContent;
    line.append(dot, identity, toggle, actions);
    row.append(line);
    $('seats').append(row);
  }
  if (audience && !sceneRooms().some(room => room.id === audience) && !host.seats.some(seat => seat.id === audience)) option($('audience'), audience, 'Removed seat: choose an audience');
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
  if ($('connections-dialog').open) renderConnectionsDialog();
  if (focused) document.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`)?.focus();
}

function markAudience() {
  if (host && sessionMode === 'coop') switchStage();
  const value = $('audience').value;
  if (value || $('table').hasAttribute('data-voice-host')) $('audience-field').hidden = false;
  $('voice-scene-name').textContent = host
    ? selectedRoom()?.name || ChronicleTurns.sceneNotes(host)?.location || 'Speaker stage'
    : guest?.room || 'Speaker stage';
  $('composer-audience').textContent = audienceLabel(value);
  $('tool-private').setAttribute('aria-pressed', String(Boolean(value)));
  $('composer').toggleAttribute('data-private', Boolean(value));
}

function audienceLabel(value) {
  if (sessionMode === 'local') return 'Local journal';
  if (!value) return !host && guest?.room ? 'To: ' + guest.room : 'To: Everyone';
  const room = sceneRooms().find(r => r.id === value);
  if (room) return 'Room: ' + room.name;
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
    else write(scope, { text: $('entry').value, mode, ...(!host && guest?.roomId ? { roomId: guest.roomId } : {}), audience: $('audience').value, ...(pendingId ? { pendingId } : {}) });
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
      (['speech', 'ooc'].includes(draft.mode) ? draft.mode : '') === guest.pending.style))) return;
  $('entry').value = draft.text;
  if (sessionMode === 'local') setMode(draft.mode === 'narration' ? 'narration' : 'action');
  else if (!host) setMode(['speech', 'ooc'].includes(draft.mode) ? draft.mode : 'narration');
  if (!host && draft.roomId && draft.roomId !== guest.roomId) draft.audience = 'private';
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

const canAssignCharacter = peer => supports(host, 'sheets') && peer?.features === true;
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
    const { sheetId, ...released } = seat;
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
  if (sheetSystem(sheet)) {
    const { notes, player, joinable, ...shown } = sheetSystem(sheet).sheets.normalize(sheet);
    return { ...shown, id: sheet.id };
  }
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
  SceneSync.broadcast();
  if (!supports(host, 'sheets')) return;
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
        send(peer, {
          type: "character-choices", choices: available.slice(i, i + 50).map(({ id, name }) => ({ id, name })),
          last: i + 50 >= available.length
        });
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
  for (const { id, name } of choices) {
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
  const log = peerLog(peer);
  log.seat = seat.id;
  log.label = seat.character === seat.name ? seat.name : seat.character + ' (' + seat.name + ')';
  netEvent(peer, 'note', 'Seated as ' + seat.character + '.');
  if (peer.metered?.link) {
    const link = peer.metered.link;
    link.seatToken = seat.token;
    if (link.group) {
      for (const old of meteredHost?.links.values() ?? []) {
        if (old !== link && old.group && old.seatToken === seat.token) revokeMeteredLink(old);
      }
    }
    saveHostSession();
  }
  sendGuestSnapshot(peer, seat, assignedNow);
}
function sendCastMap(peer, force = false) {
  if (!host || !peer.castMap || !peer.seat || peer.closed || peer.closing) return;
  const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
  if (!seat) return;
  const sheet = seatSheet(seat);
  const projected = ChronicleCast.project(host, sheet ? 'sheet:' + sheet.id : 'party');
  const digest = JSON.stringify(projected);
  if (!force && peer.lastCast === digest) return;
  for (const packet of ChronicleCast.chunks(projected)) send(peer, packet);
  peer.lastCast = digest;
}
function sendGuestSnapshot(peer, seat, assignedNow = false, preview = false) {
  send(peer, { type: 'welcome', title: host.title, rules: rulesets[host.rules].label, character: seat.character, ...(peer.features ? { seatId: seat.id, editMessages: peer.editMessages === true, declineRoll: true, freeRoll: true, callOut: true, ...(peer.xp && supports(host, 'experience') ? { xp: true } : {}) } : {}), ...(peer.portraits ? { portraits: true } : {}) });
  SceneSync.sync(peer, true);
  sendCastMap(peer, true);
  sendPortraits(peer);
  sendStage(peer);
  // shortcut: replay visible history on reconnect, switch to cursors when journals grow large.
  for (const entry of ChronicleTurns.visible(host)) {
    if (visibleToSeat(entry, seat.id)) send(peer, { type: 'entry', entry: entryForPlayer(entry) });
  }
  renderSeats();
  broadcastPresence(peer);
  if (!preview) notify(`${seat.name} joined as ${seat.character}.`);
  if (peer.features) {
    syncGuestCharacters(assignedNow ? seat.id : '');
    sendCheck(peer);
  }
  if (musicFor(seat.id)) send(peer, { type: 'audio', cue: { kind: 'music', id: musicFor(seat.id) } });
  if (ChronicleTools.combat(host)) send(peer, { type: 'combat', combat: ChronicleTools.combatView(ChronicleTools.combat(host)) });
}

const canDeleteEntry = entry => !entry.turnId && !entry.deleted && (["action", "narration"].includes(entry.kind) || (entry.kind === 'roll' && Boolean(host))) &&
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
  if (owner && (phoneLines(next) || phoneLines(entry.text))) {
    const original = phoneLines(entry.text), edited = phoneLines(next);
    if (!World.hasPhone(host, host.seats.find(s => s.id === owner)?.sheetId) ||
      original?.length !== 1 || edited?.length !== 1 || original[0].name !== edited[0].name ||
      original[0].group !== edited[0].group || edited[0].dir !== 'out' || edited[0].call)
      throw Error('Phone edits must keep the original recipient.');
  }
  const update = next === entry.text ? entry : { ...entry, text: next, editedAt: Date.now() };
  if (update !== entry) {
    setHost({ ...host, entries: host.entries.map(row => row === entry ? update : row) });
    replaceJournalEntry(update);
  }
  for (const peer of peers) if (peer.editMessages && peer.seat && !peer.closed && !peer.closing && visibleToSeat(entry, peer.seat)) {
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
  for (const peer of peers) if (peer.features && peer.seat && !peer.closed && !peer.closing && visibleToSeat(entry, peer.seat)) {
    send(peer, { type: "entry-removed", id: entry.id, ...(entry.request ? { request: entry.request } : {}) });
  }
}

function checkAudience(audience) {
  if (sceneRooms().some(room => room.id === audience && host.seats.some(s => !s.banned && room.seats.includes(s.id)))) return;
  if (audience && !host.seats.some(seat => seat.id === audience && !seat.banned)) {
    throw Error('This private audience is unavailable. Choose a different audience.');
  }
}

function commit(entry) {
  const room = sceneRooms().find(item => item.id === entry.audience);
  if (room) {
    const recipients = host.seats.filter(seat => !seat.banned && room.seats.includes(seat.id)).map(seat => seat.id);
    if (!recipients.length) throw Error('Move a player into this room before writing.');
    entry = { ...entry, recipients, channel: room.name };
  } else if (!entry.recipients) checkAudience(entry.audience);
  if (entry.recipients && (!entry.audience || !entry.recipients.length)) throw Error('There are no recipients available.');
  entry = { ...entry, at: Date.now() };
  setHost({ ...host, entries: [...host.entries, entry] });
  publishEntry(entry);
}
function publishEntry(entry) {
  appendEntry(entry);
  if (sessionMode === 'coop' && (entry.kind === 'action' || entry.kind === 'narration')) renderSeats();
  // A new speaker shows up under People met right away, in co-op too.
  if (entry.kind === 'narration' && !entry.audience) renderNpcCards();
  for (const peer of peers) {
    if (peer.seat && !peer.closed && !peer.closing && visibleToSeat(entry, peer.seat)) {
      send(peer, { type: 'entry', entry: entryForPlayer(entry) });
    }
  }
}

function receiveHost(peer, packet) {
  if (peer.closed || peer.closing) return;
  if (['layout-move', 'layout-refresh', 'layout-ping', 'layout-inspect'].includes(packet?.type)) return SceneSync.fromPlayer(peer, packet);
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
    peer.stage = packet.stage === true;
    peer.castMap = packet.castMap === true;
    peer.layout = packet.layout === true;
    peer.xp = peer.features && packet.xp === true;
    peer.netlog = packet.netlog === true;
    netEvent(peer, 'note', 'Join request from ' + name + '.');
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
  if (peer.seat && peer.netlog && packet?.type === 'netlog') {
    const remote = ChronicleNetLog.readPacket(packet.log);
    if (!remote) throw Error('Invalid connection log.');
    const log = peerLog(peer);
    remote.label = log.label;
    log.remote = remote;
    log.remoteAt = Date.now();
    renderConnectionLogs();
    status((host.seats.find(item => item.id === peer.seat)?.name ?? 'A player') + ' sent their connection log.');
    return;
  }
  if (peer.seat && peer.portraits && ['image-get', 'portrait-upload', 'portrait-clear'].includes(packet?.type)) {
    receivePortraitPacket(peer, packet);
    return;
  }
  // A player rolls on their own sheet of a system with its own sheets; this table rolls the dice and keeps the receipt.
  if (peer.seat && peer.features && packet?.type === 'system-roll') {
    try {
      const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
      const sheet = seatSheet(seat);
      if (!seat || !sheet || !sheetSystem(sheet)) throw Error('Choose a character before you roll.');
      if (!validId(packet.id) || !packet.request || typeof packet.request !== 'object') throw Error('Invalid roll.');
      const entry = executeSystemRoll(packet.id, sheet.id, packet.request, clean(packet.stakes ?? '', 80), packet.private === true ? seat.id : roomOf(seat.id)?.id ?? '');
      notify(seat.character + ': ' + entry.text.split('\n').slice(1).join(' · ') + '.');
    } catch (error) { send(peer, { type: 'table-feedback', text: error.message }); }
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
  if (peer.seat && peer.xp && packet?.type === 'xp-spend') {
    try { receiveXpSpend(peer, packet); }
    catch (error) { send(peer, { type: 'table-feedback', text: error.message }); }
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
  try {
    let target = { audience: packet.private ? seat.id : roomOf(seat.id)?.id ?? '' };
    const lines = phoneLines(text);
    if (lines) {
      if (!World.hasPhone(host, seat.sheetId)) throw Error('A phone is required.');
      const part = lines[0];
      if (lines.length !== 1 || part.dir !== 'out' || part.call) throw Error('Send one phone message at a time.');
      if (part.group) {
        const group = World.visibleGroups(host, seat.sheetId).find(item => item.name === part.name);
        if (!group) throw Error('This group is not in your phone.');
        target = groupAudience(group);
      } else {
        if (!World.visibleContacts(host, seat.sheetId).some(item => item.name === part.name)) throw Error('That contact is not in your phone.');
        target = { audience: seat.id };
      }
    } else if (!packet.private && packet.roomId !== undefined && packet.roomId !== target.audience) {
      throw Error('Your room changed. Review the recipient and resend.');
    }
    if (packet.private) target = { audience: seat.id };
    commit({ id: entryId, request: packet.id, kind: 'action', style: ['speech', 'ooc'].includes(packet.style) ? packet.style : '', author: packet.style === 'ooc' ? seat.name : seat.character, text, ...target });
    if (packet.private) { notify(seat.character + ' whispered to you.'); ChronicleAudio.play('message'); }
  }
  catch (error) {
    status(seat.character + ': ' + error.message);
    send(peer, { type: 'table-feedback', rejected: packet.id, text: error.message });
  }
}

function renderPresence(players) {
  $('connection-count').textContent = players.filter(player => player.state === 'here').length + ' connected';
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
  if (guest?.admitted && peer === guest.peer && packet?.type === 'layout-frame') return SceneSync.incoming(peer, packet);
  if (guest?.admitted && peer === guest.peer && packet?.type === 'layout-ping') return SceneEditor.ping(packet.x, packet.y);
  if (packet?.type === 'netlog-request' && peer === guest?.peer) {
    netEvent(peer, 'note', 'The Storyteller asked for this log.');
    send(peer, { type: 'netlog', log: ChronicleNetLog.forPacket(peerLog(peer)) });
    status('The Storyteller asked for your connection log. It was sent.');
    return;
  }
  if (packet?.type === 'close') {
    const message = typeof packet.reason === 'string' && Object.hasOwn(seatCloseMessages, packet.reason)
      ? seatCloseMessages[packet.reason] : 'The Storyteller closed your seat.';
    peer.closing = true;
    drop(peer, message);
    return;
  }
  if (packet?.type === 'welcome' && !guest.admitted) {
    if (!clean(packet.title, 80) || !clean(packet.rules, 80) || !clean(packet.character, 48)) throw Error('Invalid table invitation.');
    delete guest.castView;
    $('guest-network').hidden = true;
    guest.admitted = true;
    guest.since = Date.now();
    peerLog(peer).label = clean(packet.character, 48) + ' at ' + clean(packet.title, 80);
    netEvent(peer, 'note', 'Seat approved by the Storyteller.');
    if (typeof setTimeout === 'function') setTimeout(showRecapCard, 1500);
    guest.seatId = validId(packet.seatId) ? packet.seatId : '';
    guest.canEdit = packet.editMessages === true && Boolean(guest.seatId);
    $('guest-check-decline').hidden = packet.declineRoll !== true;
    $('guest-check-no-decline').hidden = packet.declineRoll === true;
    guest.freeRoll = packet.freeRoll === true;
    guest.callOut = packet.callOut === true;
    guest.xp = packet.xp === true;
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
    $('tool-rules').hidden = !supports(ChronicleSystems.byLabel(packet.rules)?.id, 'reference');
    $('table-more-toggle').hidden = false;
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
    refreshMobileTabs();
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
    const sheet = { ...normalizeAnySheet(packet.sheet), id: packet.sheet.id };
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
    if (data) ChroniclePortraits.save(packet.id, data).catch(() => { }).finally(() => showImage(packet.id, ChroniclePortraits.cached(packet.id) ?? data));
    return;
  }
  if (guest.admitted && packet?.type === 'presence') {
    const previousRoom = guest.roomId;
    guest.room = clean(packet.room || '', 40);
    $('voice-scene-name').textContent = guest.room || 'Speaker stage';
    guest.roomId = validId(packet.roomId) ? packet.roomId : '';
    if (previousRoom !== undefined && previousRoom !== guest.roomId && $('entry').value.trim() && !$('audience').value) {
      $('audience').value = 'private';
      $('send-state').textContent = 'Room changed. Your draft is now addressed to the Storyteller only.';
      saveComposerDraft();
    }
    if ($('audience').options?.[0]) $('audience').options[0].textContent = guest.room || 'Everyone';
    markAudience();
    if (!Array.isArray(packet.players) || packet.players.length > limits.seats * 2) throw Error('Invalid table presence.');
    renderPresence(packet.players.map(item => ({
      seat: clean(item?.seat, 80), character: clean(item?.character, 48), name: clean(item?.name, 48),
      state: ['here', 'away', 'reconnecting'].includes(item?.state) ? item.state : 'away'
    })).filter(item => item.character));
    return;
  }
  if (guest.admitted && packet?.type === 'table-feedback') {
    if (guest.pending && packet.rejected === guest.pending.id) {
      const pending = guest.pending;
      acknowledgeAction(packet.rejected);
      if (!$('entry').value && !phoneLines(pending.text)) {
        $('entry').value = pending.text;
        saveComposerDraft();
      }
    }
    guest.awaitRoll = null;
    return notify(clean(packet.text, 500));
  }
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
  if (guest.admitted && peer === guest.peer && packet?.type === 'cast-map') {
    if (ChronicleCast.receive(guest, packet)) {
      $('guest-network').hidden = false;
      if (!host && $('cast-dialog').open) CastUI.render(true);
    }
    return;
  }
  if (guest.admitted && packet?.type === 'stage') { readGuestStage(packet); return; }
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
// Chronicles kept in IndexedDB arrive a moment after start; the library is drawn again then (see openTableStore).
if (tableStore && !tableStore.ready) void tableStore.whenReady.then(() => { try { if (!$('lobby').hidden) refreshSaved(); } catch { /* Shown on the next visit. */ } });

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
function selectJoinMode(manual) {
  $('manual-join').hidden = !manual;
  $('code-join').hidden = manual;
  $('switch-join').hidden = !pairingEnabled || !canShareMeteredLink();
  $('switch-join').textContent = manual ? 'Use table code' : 'Use manual offer';
  $('join-submit').textContent = manual ? 'Generate answer' : 'Request to join';
  $('join-feedback').textContent = '';
}
$('switch-join').onclick = () => selectJoinMode($('manual-join').hidden);
$('join-setup').onclose = () => { if (!guest) cancelLobbySearch(); };
$('nav-join').onclick = () => {
  let saved;
  try { saved = read('guest-metered-key'); } catch { /* Optional. */ }
  $('join-key').value = validMeteredKey(saved) ? saved : networkSettings.meteredKey || '';
  $('join-key-details').open = !$('join-key').value;
  $('join-code').value = '';
  selectJoinMode(!canShareMeteredLink());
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
$('cancel-join').onclick = () => { cancelLobbySearch(); $('join-setup').close(); };

submit($('create'), event => {
  const title = clean($('title').value, 80);
  if (!title) throw Error('Enter a chronicle name.');
  const playMode = event.submitter?.value === 'coop' ? 'coop' : 'local';
  return openHost({ id: id(), title, rules: $('rules').value, ...($('rules').value === 'v20@1' ? { world: { requirePhone: true } } : {}), seats: [], entries: [] }, true, playMode)
    .then(() => {
      $('create').reset();
      if (supports(host, 'creation') && sessionMode === 'local' && !tableSheets().length) openMortalCreation();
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
      entries: [{
        id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', audience: '', at: Date.now(),
        text: 'A light moves behind the archive door. A guard is approaching from the far end of the hall. Write what Rowan does, or use Roll for action to test Dexterity + Stealth (5d10).'
      }]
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
        void relayRequest({ op: 'leave', room }, relayHostKey, true).catch(() => { });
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
$('create-lobby').onclick = () => createMeteredInvite(true);
$('lock-lobby').onclick = () => {
  lockLobby(meteredHost);
  inviteStatus('Table code locked. Approved players can still reconnect.');
};
$('copy-lobby').onclick = () => copyField($('lobby-code'), undefined, inviteStatus);
$('lobby-link').onclick = async () => {
  const field = $('lobby-url');
  try { await navigator.clipboard.writeText(field.value); inviteStatus('Group link copied.'); }
  catch { field.hidden = false; field.select(); inviteStatus('Copy the selected group link.'); }
};
$('lobby-scan').ontoggle = () => {
  if (!$('lobby-scan').open || !$('lobby-url').value) return;
  try {
    const matrix = lobbyQrMatrix($('lobby-url').value);
    const canvas = $('lobby-qr');
    const size = (matrix.length + 8) * 6;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000';
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + 4) * 6, (y + 4) * 6, 6, 6);
    }));
  } catch { inviteStatus('QR code unavailable. Copy the group link instead.'); }
};
$('pair-invite').onclick = createPairingInvite;
$('revoke-metered').onclick = () => {
  for (const link of meteredHost?.links.values() ?? []) if (!link.group) revokeMeteredLink(link);
  inviteStatus('Invite links revoked.');
};
$('rejoin-metered').onclick = () => {
  if (guest?.canResume && !guest.peer?.closing) {
    guest.failures = 0;
    scheduleMeteredGuest(guest, true);
    return;
  }
  if (meteredInvite?.group) {
    const name = guest?.name;
    leaveTable();
    $('nav-join').onclick();
    $('name').value = name || '';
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
    netEvent(peer, 'setup', 'Joining through the relay server.');
    showTable('Join the table', 'Waiting for the Storyteller to approve your seat.', false);
    $('audience').replaceChildren();
    option($('audience'), '', 'Everyone');
    option($('audience'), 'private', 'Storyteller only');
    markAudience();
    guestEntries.clear();
    startRelay(session, false, peer);
    send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true, xp: true, stage: true, castMap: true, layout: true, netlog: true });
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
    setRemoteCandidates(peer, answer.sdp);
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
  if (!$('code-join').hidden && canShareMeteredLink()) return joinLobby();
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
  setRemoteCandidates(peer, offer.sdp);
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
      send(peer, { type: 'join', name, token, features: coopTools, characterReset: true, editMessages: true, presence: true, portraits: true, xp: true, stage: true, castMap: true, layout: true, netlog: true });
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
  const style = ['speech', 'ooc'].includes(mode) ? mode : '';
  if (handleNpcCommand($('entry'))) return;
  if (supports(host, 'turns') && sessionMode === 'local' && mode === 'action') {
    const scope = ChronicleTurns.actionScope(text);
    if (currentAI()?.model && currentAI().automatic !== false && scope.blocked && !scope.manualDiscipline) {
      $('send-state').textContent = ChronicleTurns.manualActionMessage(scope);
      return;
    }
    const actor = activeCharacter();
    if (!actor && tableSheets().length > 1) throw Error('Choose who you are playing as next to the composer.');
    setHost(ChronicleTurns.start(host, actor?.id, text, { turn: id(), action: id(), roll: id() }, Date.now()));
    showDice(false);
    refreshLocalJournal();
    if (currentAI()?.automatic !== false && (currentAI()?.model || ArchiveScene.beat(host, text))) void runStoryteller();
  } else if (host && sessionMode === 'local' && mode === 'action') {
    commit({ id: id(), kind: 'action', author: activeCharacter()?.name || 'Player', text, audience: '' });
  } else if (host) {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Use Resolve turn to attach narration to the open action.');
    commit({ id: id(), kind: 'narration', style: 'script', author: 'Storyteller', text: clean(spokenByFocus(text), limits.entry), audience: $('audience').value });
  }
  else {
    if (guest.pending || guest.peer.closed || !guest.admitted) return;
    const packet = { type: 'action', id: id(), text, style, private: Boolean($('audience').value), roomId: guest.roomId || '' };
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
  if (!host || !isV20(host)) throw Error('Open a V20 table as Storyteller to roll.');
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
  if (!isV20(host) || !validId(requestId) || !validId(sheetId)) throw Error('Invalid character roll request.');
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
  SceneEditor.refresh();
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
  renderStage();
  if ($('portrait-dialog').open) renderPortraitDialog();
}
function portraitsFor(peer) {
  const names = new Set([...SceneSync.visibleTokens(peer), ...stageView(peer.seat).cast, ...host.seats.filter(s => !s.banned).map(s => s.character)]
    .filter(Boolean).map(name => ChroniclePortraits.key(name)));
  return Object.fromEntries(Object.entries(host.portraits ?? {}).filter(([key]) => names.has(key)));
}
function sendPortraits(peer) {
  if (!host || !peer.portraits) return;
  const figures = Object.entries(portraitsFor(peer));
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
    if (!ChroniclePortraits.ids(portraitsFor(peer)).includes(packet.id) || peer.servedImages.has(packet.id)) return;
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
  await ChroniclePortraits.save(imageId, data).catch(() => { });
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
  const people = host && supports(host, 'world') ? npcIndex(host) : [];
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
    const directory = playerButton(saved ? 'Edit NPC' : 'Save as NPC', () => openNpcDirectory(person.name), 'ghost small');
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
  const local = sessionMode === 'local' && supports(host, 'storyteller');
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
    const note = await ChronicleStoryteller.summarizeScene({
      endpoint: config.endpoint, provider: config.provider, model: config.model,
      character: actor, entries: ChronicleTurns.visible(table), scenarioGuide: scenario?.guide, signal: run.signal
    });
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
  const localV20 = sessionMode === 'local' && supports(host, 'turns');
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
  renderStoryteller(turn, receipt, manualDiscipline);
}
function refreshLocalJournal() {
  $('journal').replaceChildren();
  refreshSceneJump();
  $('empty').hidden = false;
  appendEntries(ChronicleTurns.visible(host));
  $('journal').scrollTop = $('journal').scrollHeight;
  refreshTurnUI();
  renderCharacterRoster();
}
function localTurnRoll(request, keepAI = false) {
  if (sessionMode !== 'local') throw Error('This turn flow is local only.');
  const next = ChronicleTurns.roll(host, request, { derivePool, roll: rollV20, resolve: resolveV20, format: formatOutcome }, Date.now());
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
    setHost(ChronicleTurns.finish(host, $('turn-consequence').value, spend, id(), Date.now(), 'script'));
    $('turn-dialog').close();
    cancelStoryteller();
    showDice(false);
    refreshLocalJournal();
  } catch (error) { $('turn-feedback').textContent = error.message; }
});
for (const [button, abort] of [['turn-abort', true], ['turn-undo', false]]) $(button).onclick = () => {
  try {
    setHost(ChronicleTurns.rollback(host, abort));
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
  anchor.href = ChronicleCanon.link(packet, row);
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}
$('canon-tool').onclick = () => {
  if (!host || sessionMode !== 'local' || !supports(host, 'storyteller')) return;
  $('table-more').hidePopover?.();
  canonPanel();
  $('canon-dialog').showModal();
};
$('canon-checkpoint-save').onclick = () => {
  if (!host || ChronicleTurns.active(host)) return;
  try {
    const canonCheckpoint = ChronicleCanon.checkpoint({
      commit: host.canon?.commit ?? null,
      scene: $('canon-scene').value.trim(), threads: $('canon-threads').value.trim()
    });
    setHost({ ...host, canonCheckpoint });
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
    item.append(canonLink(packet, row), element('span', ' (' + row.role + ')', 'hint'), element('pre', row.text));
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
    const link = canonLink(packet, row);
    link.prepend(row.id + ': ');
    item.append(link);
    list.append(item);
  }
  list.hidden = !list.childElementCount;
  status.hidden = !packet || proposal.kind !== 'narrate';
  status.textContent = list.hidden ? 'No canon source cited. Do not treat this draft as confirmed history.' :
    'Cited passages from the pinned revision. Check the claims against the sources.';
}
$('canon-query').addEventListener('input', clearCanonAnswer);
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
  const timeout = setTimeout(() => run.abort(), 180000);
  try {
    const packet = ChronicleCanon.lookup(ChronicleCanon.validate(table.canon), query, { forModel: true });
    if (!packet.queryMatched) { message.textContent = 'Unknown: no matching evidence in this snapshot. No question was sent to the model.'; return; }
    $('canon-ai-stop').hidden = false;
    message.textContent = 'Reading the snapshot with the local model...';
    const proposal = await ChronicleStoryteller.requestProposal({
      endpoint: aiSettings.endpoint, provider: aiSettings.provider, model: aiSettings.model,
      action: query, canon: packet, reference: true, signal: run.signal,
      profile: aiSettings.profiles?.[modelProfileKey(aiSettings.endpoint ?? defaultStorytellerEndpoint(aiSettings.provider), aiSettings.model, aiSettings.provider)]
    });
    if (canonAnswerRun !== run || host !== table || !$('canon-dialog').open) return;
    $('canon-ai-answer').textContent = proposal.text;
    showSourceStatus('canon-ai-source-status', 'canon-ai-sources', proposal, packet);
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
    const previous = new Map((table.canon?.sources ?? []).map(row => [row.path, row]));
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
      detail.append(element('summary', row.role + ' / ' + row.path + ' (' + change + ')'), element('pre', row.text));
      $('canon-review-sources').append(detail);
    }
    canonCandidate = { table, candidate };
    $('canon-review').hidden = false;
  } catch (error) {
    if (host === table && $('canon-dialog').open) $('canon-feedback').textContent = error.message;
  }
};
$('canon-approve').onclick = () => {
  if (!canonCandidate || host !== canonCandidate.table || ChronicleTurns.active(host)) return;
  try {
    setHost({ ...host, canon: canonCandidate.candidate });
    canonPanel();
    $('canon-feedback').textContent = 'Snapshot saved. New turns use this exact revision.';
  } catch (error) { $('canon-feedback').textContent = error.message; }
};

try { aiSettings = read('storyteller-local') ?? {}; } catch { /* Optional configuration. */ }
// A Strata server started with an API key needs it on every request; the key stays in this browser's settings.
function applyStoredApiKey() {
  try { ChronicleStoryteller.setLocalApiKey('strata', aiSettings.provider === 'strata' ? aiSettings.apiKey : ''); } catch { /* Ignore an unusable stored key. */ }
}
applyStoredApiKey();
let aiRun = null, aiDraft = null, modelListRun = null, aiContextReport = null;
let researchedTurn = null;
const contextSettings = config => config?.compaction ?? ChronicleStoryteller.defaultCompaction;
function showContextSettings(config) {
  const { window, threshold } = contextSettings(config);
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
  $('storyteller-ask').hidden = !turn || manualDiscipline || Boolean(aiRun) || ['roll', 'research'].includes(aiDraft?.proposal.kind);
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
  option(picker, '', 'Choose a model');
  for (const model of models) option(picker, model, model);
  picker.value = models.includes(selected) ? selected : '';
}
const modelProfileKey = (endpoint, model, provider) => JSON.stringify(provider === 'llamacpp' || provider === 'strata' ? [provider, endpoint, model] : [endpoint, model]);
const profileValues = new Map();
const profileGroup = $('storyteller-profile');
for (const [key, label, min, max, step] of ChronicleStoryteller.profileFields) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'number', min, max, step, placeholder: 'Default' });
  const field = document.createElement('label');
  field.append(label, input);
  profileGroup.append(field);
  profileValues.set(key, input);
}
const thinkingChoice = document.createElement('select');
for (const [value, name] of [['', 'Default'], ['on', 'On'], ['off', 'Off']]) option(thinkingChoice, value, name);
const thinkingLabel = document.createElement('label');
thinkingLabel.append('Thinking', thinkingChoice);
profileGroup.append(thinkingLabel);
const presetPicker = $('storyteller-preset');
option(presetPicker, '', 'Custom or saved');
for (const name of Object.keys(ChronicleStoryteller.presets)) option(presetPicker, name, name);
function showProfile(profile = {}) {
  for (const [key, input] of profileValues) input.value = profile[key] ?? '';
  thinkingChoice.value = profile.thinking === true ? 'on' : profile.thinking === false ? 'off' : '';
}
function readProfile() {
  const values = Object.fromEntries([...profileValues].filter(([, input]) => input.value !== '').map(([key, input]) => [key, input.valueAsNumber]));
  if (thinkingChoice.value) values.thinking = thinkingChoice.value === 'on';
  return ChronicleStoryteller.normalizeProfile(values);
}
function loadProfileSelection() {
  presetPicker.value = '';
  try {
    const provider = selectedProvider();
    const key = modelProfileKey(ChronicleStoryteller.normalizeEndpoint($('storyteller-endpoint').value, provider), $('storyteller-model').value, provider);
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
const cloudProviderName = { openai: 'OpenAI', anthropic: 'Claude' };
let bridgeStatus = null, bridgeProbe = null;
const selectedProvider = () => $('storyteller-provider').value || 'local';
const localChoice = provider => (aiSettings.provider || 'local') === provider ? aiSettings : aiSettings.localChoices?.[provider] ?? {};
function showProviderChoice({ reset = false } = {}) {
  const provider = selectedProvider(), cloud = !ChronicleStoryteller.isLocalProvider(provider);
  for (const option of $('storyteller-provider').options) {
    if (!ChronicleStoryteller.isLocalProvider(option.value)) option.hidden = !bridgeStatus;
  }
  $('storyteller-endpoint-row').hidden = cloud || ChronicleStoryteller.pairedWifi;
  $('storyteller-key-row').hidden = provider !== 'strata' || ChronicleStoryteller.pairedWifi;
  $('storyteller-profile-detail').hidden = cloud;
  $('storyteller-cloud-consent-row').hidden = !cloud;
  $('storyteller-refresh').disabled = Boolean(modelListRun) || (cloud && !bridgeStatus?.[provider]);
  $('storyteller-save').disabled = cloud && !bridgeStatus?.[provider];
  $('storyteller-provider-note').textContent = cloud
    ? 'Cloud: ' + cloudProviderName[provider] + ' receives the action, traits, recent public journal and relevant earlier public excerpts, selected canon, resume checkpoint and Storyteller instructions. API usage is billed separately. ' +
    (bridgeStatus?.[provider] ? 'The key is configured in the desktop app.' : 'Add a key with API keys in the Windows tray (or k in the macOS/Linux terminal window), then reopen settings.')
    : ChronicleStoryteller.pairedWifi
      ? 'This model runs on the paired Windows PC. To change the llama.cpp port, restart Full access on Wi-Fi from its tray.'
      : provider === 'strata'
        ? 'Run strata launch (or open the Strata app) on this computer, then load its model here. Strata serves one model at a time. ChronicleDesk connects only to loopback.'
        : provider === 'llamacpp'
          ? 'Start llama-server with a GGUF chat model on this computer, then load its models here. ChronicleDesk connects only to loopback.'
          : 'Lemonade runs on this computer. Your scene context is sent only to the local model server.';
  if (reset) {
    $('storyteller-cloud-consent').checked = false;
    if (!cloud) $('storyteller-endpoint').value = ChronicleStoryteller.pairedWifi ? defaultStorytellerEndpoint(provider) : localChoice(provider).endpoint ?? defaultStorytellerEndpoint(provider);
    $('storyteller-key').value = provider === 'strata' ? localChoice(provider).apiKey ?? '' : '';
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
  showProviderChoice({ reset: true });
};
$('storyteller-settings').onclick = () => {
  $('table-more').hidePopover?.();
  $('storyteller-endpoint').value = aiSettings.endpoint ?? defaultStorytellerEndpoint(aiSettings.provider);
  $('storyteller-key').value = aiSettings.provider === 'strata' ? aiSettings.apiKey ?? '' : '';
  const config = currentAI() || aiSettings;
  showContextSettings(config);
  $('storyteller-provider').value = config.provider || 'local';
  updateStorytellerModelPicker(config.model ? [config.model] : [], config.model);
  $('storyteller-cloud-consent').checked = !ChronicleStoryteller.isLocalProvider(config.provider);
  $('storyteller-auto').checked = config.automatic !== false;
  $('storyteller-roll-mode').value = config.rollMode === 'ask' ? 'ask' : 'auto';
  $('storyteller-narration').value = ChronicleStoryteller.normalizeNarration(config.narration);
  $('storyteller-agent').checked = config.agent === true;
  $('storyteller-lorebook').value = config.lorebooks?.[host?.id] ?? '';
  $('storyteller-note').value = config.notes?.[host?.id]?.text ?? '';
  $('storyteller-note-depth').value = ChronicleStoryteller.normalizeNoteDepth(config.notes?.[host?.id]?.depth);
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
  const probeTimer = setTimeout(() => probe.abort(), 3000);
  void ChronicleStoryteller.cloudStatus({ signal: probe.signal }).then(status => {
    if (bridgeProbe === probe && $('storyteller-dialog').open) { bridgeStatus = status; showProviderChoice(); }
  }).catch(() => {
    if (bridgeProbe === probe && $('storyteller-dialog').open) { bridgeStatus = null; showProviderChoice(); }
  }).finally(() => clearTimeout(probeTimer));
};
$('storyteller-cancel').onclick = () => $('storyteller-dialog').close();
$('storyteller-dialog').addEventListener('close', () => { modelListRun?.abort(); bridgeProbe?.abort(); bridgeProbe = null; modelListRun = null; applyStoredApiKey(); });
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
    if (provider === 'strata') ChronicleStoryteller.setLocalApiKey(provider, $('storyteller-key').value);
    const models = await ChronicleStoryteller.listModels({ endpoint, provider, signal: run.signal });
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
    const endpoint = cloud ? undefined : ChronicleStoryteller.normalizeEndpoint($('storyteller-endpoint').value, provider);
    const model = $('storyteller-model').value;
    if (!model) throw Error('Load models and select a chat model first.');
    const apiKey = provider === 'strata' ? $('storyteller-key').value.trim() : '';
    if (apiKey) ChronicleStoryteller.setLocalApiKey(provider, apiKey);
    if (cloud && (!bridgeStatus?.[provider] || !$('storyteller-cloud-consent').checked)) throw Error('Confirm cloud use for this solo game first.');
    const compaction = ChronicleStoryteller.normalizeCompaction({ window: $('storyteller-context-window').valueAsNumber, threshold: $('storyteller-compact-threshold').valueAsNumber });
    const prompt = $('storyteller-prompt').value.trim();
    if (prompt.length > 8000) throw Error('Custom system prompt exceeds 8000 characters.');
    const lorebook = $('storyteller-lorebook').value.trim();
    ChronicleStoryteller.parseLorebook(lorebook);
    const noteText = $('storyteller-note').value.trim();
    if (noteText.length > ChronicleStoryteller.authorsNoteLimit) throw Error("The author's note exceeds " + ChronicleStoryteller.authorsNoteLimit + ' characters.');
    const authorsNote = { text: noteText, depth: ChronicleStoryteller.normalizeNoteDepth($('storyteller-note-depth').value) };
    const table = host;
    if (table?.scenarioId) {
      await scenarioGuide(table);
      if (host?.id !== table.id || !$('storyteller-dialog').open) return;
    }
    if (!table || sessionMode !== 'local' || selectedProvider() !== provider) return;
    const next = {
      endpoint, model, compaction, automatic: $('storyteller-auto').checked, rollMode: $('storyteller-roll-mode').value === 'ask' ? 'ask' : 'auto', narration: ChronicleStoryteller.normalizeNarration($('storyteller-narration').value),
      agent: !cloud && $('storyteller-agent').checked,
      profiles: cloud ? {} : { ...(aiSettings.profiles ?? {}), [modelProfileKey(endpoint, model, provider)]: readProfile() },
      prompts: { ...(aiSettings.prompts ?? {}), ...(host ? { [host.id]: prompt } : {}) },
      lorebooks: { ...(aiSettings.lorebooks ?? {}), ...(host ? { [host.id]: lorebook } : {}) },
      notes: { ...(aiSettings.notes ?? {}), ...(host ? { [host.id]: authorsNote } : {}) }
    };
    if (cloud) cloudChoice = { ...next, provider, tableId: table.id };
    else {
      const previous = aiSettings.provider || 'local';
      next.localChoices = {
        ...aiSettings.localChoices,
        [previous]: { endpoint: aiSettings.endpoint, model: aiSettings.model, ...(aiSettings.apiKey ? { apiKey: aiSettings.apiKey } : {}) },
        [provider]: { endpoint, model, ...(apiKey ? { apiKey } : {}) }
      };
      if (provider === 'llamacpp' || provider === 'strata') next.provider = provider;
      if (apiKey) next.apiKey = apiKey;
      write('storyteller-local', next);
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
  const timeout = setTimeout(() => run.abort(), config.agent === true ? 420000 : 180000);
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
      const next = ChronicleTurns.resolveArchiveBeat(host, id(), Date.now());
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
    const canon = host.canon ? ChronicleCanon.lookup(ChronicleCanon.validate(host.canon), action.text, { forModel: true }) : null;
    const savedCheckpoint = host.canonCheckpoint && ChronicleCanon.checkpoint(host.canonCheckpoint);
    const checkpoint = savedCheckpoint?.commit === (canon?.commit ?? null) ? savedCheckpoint : null;
    const concludePlanned = () => {
      const planned = ChronicleTurns.plannedOutcome(receipt);
      // Medium and long narration let the Storyteller tell the selected outcome in full instead of posting its one-line plan.
      if (table.sceneProtocol !== undefined || !planned || ChronicleStoryteller.normalizeNarration(config.narration) !== 'short') return false;
      let prose = planned.text;
      if (scope.deferredAttack) prose += scenario?.language !== 'en' && /\b(?:ich|wir)\b/i.test(action.text)
        ? '\n\nNur das Anschleichen wurde aufgelöst. Der Angriff bleibt offen.'
        : '\n\nOnly the approach was resolved. The attack remains unresolved.';
      setHost(ChronicleTurns.finish(host, prose, null, id(), Date.now(), 'script', true));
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
      aiDraft = { turnId: turn.id, proposal: { kind: 'research', source: 'rules', query: rulesQuery } };
      $('storyteller-status').textContent = 'Rules question. Approve the local rulebook lookup, or discard it to ask the Storyteller directly.';
      return;
    }
    if (researchApproval) {
      $('storyteller-status').textContent = 'Looking up approved sources…';
      const results = await ChronicleStoryteller.research({ ...researchApproval, signal: run.signal });
      if (!isCurrent()) return;
      const list = $('research-links');
      list.replaceChildren();
      for (const hit of results) {
        const li = document.createElement('li');
        if (hit.url) {
          const a = document.createElement('a');
          Object.assign(a, { href: hit.url, textContent: hit.title, target: '_blank', rel: 'noopener noreferrer' });
          li.append(a);
        } else li.textContent = hit.title;
        list.append(li);
      }
      $('research-sources').hidden = results.length === 0;
      if (!results.length) { $('storyteller-status').textContent = 'No matching sources. The turn is still open.'; return; }
      reviewedResearch = { source: researchApproval.source, results };
    }
    const propose = () => ChronicleStoryteller.requestProposal({
      narration: ChronicleStoryteller.normalizeNarration(config.narration), allowResearch: ChronicleStoryteller.canResearch() && researchedTurn !== turn.id, reviewedResearch, endpoint: config.endpoint, provider: config.provider, model: config.model, action: action.text, character, canon, checkpoint, archiveScene: ArchiveScene.context(table), sceneState: SceneLog.state(table), sceneNotes: ChronicleTurns.sceneNotes(table), world: ChronicleWorld.storytellerView(table, turn.actorId), portraits: ChroniclePortraits.storytellerView(table.portraits), npcs: ChronicleNpcs.storytellerView(table, Array.isArray(table.sceneNpcs) ? table.sceneNpcs : []), lore: loreForTurn(table, turn.actorId, action.text), bookkeeping: supports(table, 'resources') ? { vampire: character?.kind !== 'mortal' } : null, graded: true,
      profile: config.profiles?.[modelProfileKey(config.endpoint ?? defaultStorytellerEndpoint(config.provider), config.model, config.provider)], systemPrompt: config.prompts?.[table.id], scenarioGuide: guide, scenarioId: scenario?.scenarioId, responseLanguage: scenario?.language,
      ...(guide ? { historyLimit: 36 } : {}),
      compaction: contextSettings(config),
      agent: config.agent === true, knowledge: agentKnowledge(table, turn.actorId),
      lorebook: config.lorebooks?.[table.id], authorsNote: config.notes?.[table.id],
      onAgentStep: step => {
        if (aiRun === run) $('storyteller-status').textContent = step === 'lookup' ? 'The Storyteller is looking something up…' : step === 'narrate' ? 'The Storyteller is writing…' : 'The Storyteller is planning…';
      },
      onContext: report => {
        if (isCurrent()) { aiContextReport = { table: table.id, report }; renderContextMeter(); }
      },
      entries: ChronicleTurns.visible(host).filter(entry => entry.turnId !== turn.id && ChronicleTurns.shared(entry)), receipt, signal: run.signal,
      onRetry: reason => {
        if (aiRun === run) $('storyteller-status').textContent = reason === 'length'
          ? 'The model hit its token limit. Retrying once with a larger budget.'
          : reason === 'tool' ? 'The model returned a tool call. Retrying once for plain JSON.'
            : reason === 'continuity' ? 'The reply contradicted the saved scene. Retrying once.'
              : 'The proposal did not match this turn. Retrying once.';
      }
    });
    let proposal = await propose();
    if (!isCurrent()) return;
    if (proposal.kind === 'research') {
      aiDraft = { turnId: turn.id, proposal };
      $('storyteller-status').textContent = 'The Storyteller asked to look something up. No search has run.';
      return;
    }
    if (reviewedResearch && reviewedResearch.source === 'rules' && ChronicleStoryteller.rulesLookup(action.text)) {
      // A pure rules question closes as a read-only OOC answer, so play can continue without aborting.
      const cited = [...new Set(reviewedResearch.results.map(hit => hit.title))].slice(0, 2);
      const prose = proposal.text + (cited.length ? '\n\nSource: ' + cited.join('; ') : '');
      setHost(ChronicleTurns.finish(host, prose, null, id(), Date.now(), 'script', true));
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
      derivePool(character, proposal.attribute, proposal.ability, proposal.difficulty);
      if (!receipt && config.rollMode !== 'ask') {
        receipt = localTurnRoll(proposal, true);
        if (concludePlanned()) return;
        $('storyteller-status').textContent = 'Storyteller check rolled. Waiting for the consequence...';
        proposal = await propose();
        if (!isCurrent()) return;
      }
    }
    if (proposal.kind === 'narrate') {
      const prose = proposal.text + (scope.deferredAttack ? scenario?.language !== 'en' && /\b(?:ich|wir)\b/i.test(action.text) ? '\n\nNur das Anschleichen wurde aufgelöst. Der Angriff bleibt offen.' : '\n\nOnly the approach was resolved. The attack remains unresolved.' : '');
      setHost(ChronicleTurns.finish(host, prose, null, id(), Date.now(), 'script', true, ChronicleCanon.evidence(canon, proposal.sourceIds), proposal.sceneEvents, proposal.sceneNote));
      if (proposal.changes?.length) setHost(ChronicleChanges.propose(host, { id: id(), turnId: turn.id, actorId: turn.actorId, at: Date.now(), changes: proposal.changes }));
      renderAiChanges();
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

// Bookkeeping the AI proposed with its narration: the Storyteller ticks what happened and applies it in one go.
function renderAiChanges() {
  const rows = host && sessionMode !== 'guest' ? ChronicleChanges.open(host).slice(-3) : [];
  $('ai-changes').hidden = !rows.length;
  if (!rows.length) return;
  const currency = World.currency(host);
  $('ai-changes-list').replaceChildren(...rows.flatMap(row => {
    const actor = tableSheets().find(sheet => sheet.id === row.actorId)?.name ?? 'The character';
    return row.changes.map((change, index) => {
      if (change.state !== 'open') return null;
      const item = element('li', '', 'ai-change');
      const label = document.createElement('label');
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
      box.dataset.proposal = row.id;
      box.dataset.index = String(index);
      label.append(box, document.createTextNode(' ' + ChronicleChanges.describe(change, { actor, currency })));
      item.append(label);
      return item;
    }).filter(Boolean);
  }));
}
function applyAiChange(row, change) {
  if (change.type === 'damage') {
    const sheet = tableSheets().find(item => item.id === row.actorId);
    if (!sheet) throw Error('That character no longer exists.');
    requireTypedHealth(sheet);
    saveHostSheet(sheet.id, { ...sheet, damage: ChronicleSheets.addDamage(ChronicleSheets.damageOf(sheet), change.kind, change.amount) });
    return;
  }
  setHost(ChronicleChanges.apply(host, change, { actorId: row.actorId, newId: id, at: Date.now(), findNpc: ChronicleNpcs.find }));
}
function settleAiChanges(applyTicked) {
  if (!host) return;
  const boxes = [...$('ai-changes-list').querySelectorAll('input[type=checkbox]')];
  const done = [], failed = [];
  for (const box of boxes) {
    const row = ChronicleChanges.pending(host).find(item => item.id === box.dataset.proposal);
    const index = Number(box.dataset.index);
    const change = row?.changes[index];
    if (!change || change.state !== 'open') continue;
    if (!applyTicked || !box.checked) { setHost(ChronicleChanges.mark(host, row.id, index, 'dismissed')); continue; }
    const actor = tableSheets().find(sheet => sheet.id === row.actorId)?.name ?? 'The character';
    try {
      applyAiChange(row, change);
      setHost(ChronicleChanges.mark(host, row.id, index, 'applied'));
      // Blood and Willpower bookings write their own journal line.
      if (!['blood', 'willpower', 'agenda', 'feeling'].includes(change.type) && !(change.type === 'fact' && !['party','character'].includes(change.knownBy))) done.push(ChronicleChanges.describe(change, { actor, currency: World.currency(host) }));
    } catch (error) { failed.push(ChronicleChanges.describe(change, { actor }) + ': ' + error.message); }
  }
  if (done.length && !ChronicleTurns.active(host)) commit({ id: id(), kind: 'narration', style: 'time', author: 'Bookkeeping', text: done.join('. ') + '.', audience: '' });
  refreshLocalJournal();
  refreshWorld();
  refreshActiveCharacter();
  if (sessionMode === 'coop') { syncGuestCharacters(); broadcastWorld(); }
  renderAiChanges();
  $('ai-changes-feedback').textContent = failed.length ? 'Not applied: ' + failed.join(' · ') : '';
  if (failed.length) $('ai-changes').hidden = false;
}
$('ai-changes-apply').onclick = () => settleAiChanges(true);
$('ai-changes-dismiss').onclick = () => settleAiChanges(false);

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
  if (phoneLayout?.matches && !$('table-sidebar').hidden) setTableSidebar(false);
  if (voicePage !== 'log' || !layout.journal || $('table').hasAttribute('data-mobile-stage')) $('voice-log').click();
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
  if (focus) ($('table').hasAttribute('data-voice') ? $('journal') : $('entry')).focus?.();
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
  else if (letter === 'w' && !$('composer').hidden) { event.preventDefault(); focusComposer(); }
  else if (letter === 'm' && (supports(host, 'world') || guest?.world)) { event.preventDefault(); openMaps(); }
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
    if (current || supports(host, 'sheets')) sections.push({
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
    if (supports(host, 'sheets') && tableSheets().length > 1) items = tableSheets().map(sheet => ({ label: sheet.name, hint: 'Roll for ' + sheet.name, run: () => showDice(true, '', sheet.id) }));
    if (!host && guest?.sheet) items = recentRolls(guest.sheet).map(roll => ({
      label: roll.attribute + (roll.ability ? ' + ' + roll.ability : ''), hint: 'Roll ' + roll.attribute + (roll.ability ? ' + ' + roll.ability : '') + ', difficulty ' + roll.difficulty,
      run: () => { openPlayerRoll(roll.attribute, roll.ability); $('player-roll-difficulty').value = String(roll.difficulty); updatePlayerRoll(); }
    }));
    sections.push({ id: 'dice', label: 'Roll', icon: '⚄', hint: 'Open the dice', run: () => $('tool-dice').onclick(), items });
  }
  const sound = ChronicleAudio.settings();
  const playing = ChronicleAudio.nowPlaying();
  const toggle = {
    label: sound.on ? 'Sound off' : 'Sound on', hint: sound.on ? 'Mute this device' : 'Turn sound on for this device',
    run: () => { ChronicleAudio.configure({ on: !sound.on }); if (!sound.on) ChronicleAudio.unlock(); saveSound(); status(sound.on ? 'Sound is off on this device.' : 'Sound is on.'); }
  };
  // Keep the quick wheel's ten-item limit from hiding individual songs.
  const musicItem = track => ({
    label: track.label, hint: track.mood, pressed: playing === track.id, run: () => tableCue({ kind: 'music', id: track.id })
  });
  const soundItems = [toggle];
  if (host) soundItems.push(musicItem({ id: null, label: 'Silence', mood: 'Fade the music out' }),
    ...ChronicleAudio.music.filter(track => track.playlist).map(musicItem));
  sections.push({
    id: 'sound', label: 'Sound', icon: '♫', hint: playing ? 'Now playing: ' + ChronicleAudio.label(playing) : 'Sound and music',
    run: openSound, items: soundItems
  });
  if (host) sections.push({
    id: 'tracks', label: 'Tracks', icon: '♪', hint: 'Looping tracks and soundscapes', run: openSound,
    items: ChronicleAudio.music.filter(track => !track.playlist).map(musicItem)
  });
  if (supports(host, 'world')) {
    // The NPC directory: who is in this scene first, then active NPCs, then people met who have no entry yet.
    const seen = new Set();
    const people = [];
    const add = (name, npc) => { const id = npcKey(name); if (!seen.has(id)) { seen.add(id); people.push({ name, npc: npc ?? ChronicleNpcs.find(host, name), scene: npcNames().some(item => npcKey(item) === id) }); } };
    for (const name of npcNames()) add(name);
    for (const npc of ChronicleNpcs.sorted(host)) if (npc.status === 'active') add(npc.name, npc);
    for (const person of npcIndex(host)) add(person.name);
    sections.push({
      id: 'npcs', label: 'NPCs', icon: '☍', hint: 'NPC directory', run: () => openNpcs(),
      items: people.map(person => ({
        label: person.name, pressed: person.scene,
        hint: [person.scene ? 'In this scene' : '', person.npc ? ChronicleNpcs.summary(person.npc) : 'Not in the directory yet'].filter(Boolean).join(' · '),
        run: () => openNpcs(person.name)
      }))
    });
  }
  if (host && quickSystem()) {
    const { scene, others } = quickPeople();
    const people = [...scene, ...others.filter(name => ChronicleNpcs.find(host, name)?.combat)].slice(0, 10);
    if (people.length) sections.push({
      id: 'npc-rolls', label: 'NPC rolls', icon: '⚔', hint: 'NPC quick rolls: attack, dodge, soak…', run: () => openQuickRolls(stageFocus),
      items: people.map(name => ({ label: name, pressed: stageFocus ? npcKey(stageFocus) === npcKey(name) : false, hint: 'Quick rolls for ' + name, run: () => openQuickRolls(name) }))
    });
  }
  if (supports(host, 'world') || guest?.world) sections.push({ id: 'map', label: 'Map', icon: '⌖', hint: 'Open the map', run: openMaps, items: [] });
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
  $('recap-refresh').hidden = sessionMode !== 'local' || !supports(host, 'storyteller');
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
    const text = await ChronicleStoryteller.summarizeStory({
      endpoint: config.endpoint, provider: config.provider, model: config.model,
      character: activeCharacter(), entries, previous: saved?.text, scenarioGuide: scenario?.guide, signal: run.signal
    });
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
  // Fit social summaries into the remaining space without displacing calendar or map data.
  const profiles = view.phone?.socials;
  if (profiles) delete view.phone.socials;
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
  if (profiles) {
    view.phone.socials = profiles;
    while (profiles.length && JSON.stringify(view).length > limits.packet - 100) {
      profiles.pop();
      view.phone.socialsTruncated = true;
    }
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
function renderStageTime(view) {
  const when = view?.now ? World.shortWhen(view.now, true).split(', ') : [];
  $('session-phase').textContent = view?.now ? (World.phase(view.now) === 'night' ? 'Night session' : 'Day session') : 'External voice';
  $('session-date').textContent = when[0] || '';
  $('stage-time').textContent = [when[1], $('stage-weather').value.trim()].filter(Boolean).join(' \u00b7 ');
}
$('stage-weather').oninput = () => renderStageTime(worldView());
function refreshWorld() {
  const view = worldView();
  if ($('table').hasAttribute('data-voice')) renderStageTime(view);
  financePreference();
  refreshVoiceReference();
  const v20 = supports(host, 'world') || Boolean(guest?.world);
  const card = $('world-card');
  const hasPhone = Boolean(view?.phone?.own || view?.phone?.contacts?.length || view?.phone?.socials?.length || view?.map);
  // Without the phone add-on the map still opens in the phone's frame, from the map shortcut and the quick wheel.
  const hasAnything = view && (view.now || view.calendar.length || view.accounts.length || view.items?.length || hasPhone);
  card.hidden = !v20 || (!view?.host && !hasAnything);
  $('tool-world').hidden = !v20 || (!host && !guest?.world);
  $('tool-calendar').hidden = $('tool-world').hidden;
  $('tool-money').hidden = $('tool-world').hidden || (!host && view?.financeOff);
  $('tool-inventory').hidden = $('tool-world').hidden;
  // The Storyteller bar has Phone and Health for the host; the menu keeps them only for players.
  // Players get the phone next to Characters: guests once they have one, and in solo play always,
  // since the person at the screen plays the characters too. The co-op Storyteller uses the bar.
  $('player-phone').hidden = !v20 || !phoneEnabled() || (host ? sessionMode !== 'local' : !hasPhone);
  $('tool-phone').hidden = true;
  $('tool-health').hidden = true;
  renderStBar();
  renderCombatBar();
  $('phone-open').hidden = Boolean(view?.host) || !hasPhone || !phoneEnabled();
  if ($('phone-dialog').open) renderPhone();
  if (card.hidden || !view) {
    if (!host && $('world-dialog').open) $('world-dialog').close();
    return;
  }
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
  $('clock-steps').hidden = $('world-quick').hidden || !$('world-quick').hasAttribute('popover');

  if ($('table').hasAttribute('data-voice') && next) {
    const more = view.calendar.filter(event => !event.done && (here == null || World.toMinutes(event.at) >= here)).length - 1;
    $('world-next').textContent = next.title + (more ? ' +' + more : '') + (late.length ? ' · ' + late.length + ' passed' : '');
  }
  const money = $('world-money');
  // Keep the selected owner across updates within this table.
  const owners = financeOwners(view);
  const accounts = owners.flatMap(owner => financeLines(view, owner.id)
    .filter(item => !host || World.accountVisible(host, item.id))
    .map(item => ({ ...item, label: owner.name + ' / ' + item.name })));
  const focus = $('world-money-focus');
  focus.replaceChildren(new Option('Total', 'total'), ...owners.map(owner => new Option(owner.name, owner.id)),
    ...accounts.map(item => new Option(item.label, 'account:' + item.id)));
  const single = accounts.find(item => 'account:' + item.id === moneyFocus);
  const focused = owners.find(owner => owner.id === moneyFocus);
  focus.value = single || focused ? moneyFocus : 'total';
  focus.hidden = owners.length < 2 && !accounts.length;
  if (moneyFocus.startsWith('account:') && !single) {
    focus.append(new Option('Account unavailable', moneyFocus));
    focus.value = moneyFocus;
    focus.hidden = false;
  }
  const shown = single ? [single] : moneyFocus.startsWith('account:') ? [] : accounts.filter(item => (!focused || item.owner === focused.id) && item.kind !== 'count');
  if (!shown.some(item => item.balance != null)) money.replaceChildren(element('span', !single && moneyFocus.startsWith('account:') ? 'Select an account' : 'Nothing booked yet', 'world-next'));
  else {
    const net = single ? single.balance : financeTotals(shown).net;
    const row = element('span', '', 'world-money-row' + (net < 0 ? ' world-owed' : ''));
    row.append(element('span', single?.name || focused?.name || 'Total'), element('strong', worldAmount(view, single, net)));
    money.replaceChildren(row);
  }
  $('world-money-block').hidden = hideStrip || Boolean(view.financeOff) || (!view.host && !view.accounts.length);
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
    if (hasAddon(host, 'phone')) {
      const device = playerButton(item.phone ? 'Phone linked' : 'Link phone', () =>
        changeWorld(table => World.updateItem(table, item.id, { phone: !item.phone })), 'ghost small');
      device.setAttribute('aria-pressed', String(Boolean(item.phone)));
      tools.append(device);
    }
    tools.append(less, element('strong', String(item.qty), 'inv-qty'), more, give, drop);
    row.append(tools);
    return row;
  }));
  $('inv-empty').textContent = lines.length ? '' : view.host ? ownerName + ' carries nothing yet.' : 'Nothing here yet.';
  $('inv-add-heading').textContent = 'Add an item for ' + ownerName;
}
let finOwner = null;
// Whose funds the status strip shows: 'total' by default, or one owner id.
let moneyFocus = 'total', moneyScope = '', hideStrip = false;
function financePreference() {
  const scope = 'finance-strip:' + (host?.id || guest?.table) + ':' +
    (host ? sessionMode === 'local' ? activeCharacter()?.id : 'host' : guest?.sheet?.id || guest?.seatId);
  if (scope === moneyScope) return;
  moneyScope = scope;
  let saved;
  try { saved = read(scope); } catch { /* Optional display preference. */ }
  moneyFocus = saved?.focus || 'total';
  hideStrip = saved?.hidden === true;
}
function saveFinancePreference() {
  try { write(moneyScope, { focus: moneyFocus, hidden: hideStrip }); } catch { /* Session only. */ }
  refreshWorld();
}
function tableOption(name, value) {
  changeWorld(table => ({ ...table, world: { ...table.world, [name]: value } }));
}
$('finance-strip').onchange = () => { hideStrip = !$('finance-strip').checked; saveFinancePreference(); };
$('finance-enabled').onchange = () => tableOption('financeOff', !$('finance-enabled').checked);
$('require-phone').onchange = () => tableOption('requirePhone', $('require-phone').checked);
$('finance-archive').onclick = () => {
  const ids = host.world?.hiddenAccounts ?? [];
  if (worldPick) tableOption('hiddenAccounts', ids.includes(worldPick) ? ids.filter(i => i !== worldPick) : [...ids, worldPick]);
};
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
  $('finance-enabled').checked = !view.financeOff;
  $('finance-details').hidden = Boolean(view.financeOff);
  $('finance-strip').disabled = Boolean(view.financeOff);
  $('finance-strip').checked = !hideStrip;
  $('require-phone').checked = Boolean(host?.world?.requirePhone);
  $('world-title').textContent = worldTitles[worldTab];
  if (!view.host && view.financeOff && worldTab === 'money') {
    $('world-dialog').close();
    return;
  }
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
  const totals = financeTotals(shown.filter(item => !host || World.accountVisible(host, item.id)));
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
    if (view.host && !World.accountVisible(host, item.id)) name.append(element('small', 'Archived', 'world-kind'));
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
    $('finance-archive').hidden = !picked;
    $('finance-archive').textContent = picked && !World.accountVisible(host, picked.id) ? 'Restore' : 'Archive';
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
    if (call?.sheetId && !World.hasPhone(host, call.sheetId)) endCall('ended');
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
$('reference-owner').onchange = $('world-money-focus').onchange = event => {
  moneyFocus = event?.currentTarget?.value ?? $('world-money-focus').value;
  if (host && !moneyFocus.startsWith('account:')) invOwner = moneyFocus === 'total' ? 'party' : moneyFocus;
  saveFinancePreference();
};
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
    financeOff: input.financeOff === true,
    now: when(input.now),
    currency: text(input.currency, 6) || '$',
    calendar: (Array.isArray(input.calendar) ? input.calendar : []).slice(0, 40).filter(event => when(event?.at) && text(event?.title, 80))
      .map(event => ({ id: text(event.id, 80), at: event.at, title: text(event.title, 80), note: text(event.note, 160), done: event.done === true, hidden: false })),
    accounts: (Array.isArray(input.accounts) ? input.accounts : []).slice(0, 26).filter(item => text(item?.name, 40) && cents(item?.balance) != null)
      .map(item => ({
        id: text(item.id, 80), owner: item.owner === 'party' ? 'party' : 'own', ownerName: text(item.ownerName, 60) || null, name: text(item.name, 40), kind: ['money', 'debt', 'count'].includes(item.kind) ? item.kind : 'money',
        unit: item.kind === 'count' ? text(item.unit, 24) : '', balance: item.balance,
        recent: (Array.isArray(item.recent) ? item.recent : []).slice(0, 8).filter(row => cents(row?.amount) && Number.isFinite(row?.at)).map(row => ({ amount: row.amount, note: text(row.note, 160), at: row.at }))
      })),
    items: (Array.isArray(input.items) ? input.items : []).slice(0, 120).filter(item => text(item?.name, 60) && Number.isInteger(item?.qty) && item.qty >= 1 && item.qty <= World.limits.maxQuantity)
      .map(item => ({ id: text(item.id, 80), owner: item.owner === 'party' ? 'party' : 'own', ownerName: text(item.ownerName, 60) || null, name: text(item.name, 60), qty: item.qty, note: text(item.note, 120) })),
    phone: input.phone == null ? null : {
      own: World.fictional(input.phone?.own) ? input.phone.own : null,
      socials: World.readSocials(input.phone?.socials),
      socialsTruncated: input.phone?.socialsTruncated === true,
      contacts: (Array.isArray(input.phone?.contacts) ? input.phone.contacts : []).slice(0, World.limits.contacts)
        .filter(item => text(item?.name, 48) && World.fictional(item?.number)).map(item => ({ id: text(item.id, 80), name: text(item.name, 48), number: item.number })),
      groups: (Array.isArray(input.phone?.groups) ? input.phone.groups : []).slice(0, World.limits.groups)
        .filter(item => text(item?.name, 48) && !String(item.name).includes('·')).map(item => ({
          id: text(item.id, 80), name: text(item.name, 48),
          people: (Array.isArray(item.people) ? item.people : []).slice(0, World.limits.groupMembers).map(name => text(name, 48)).filter(Boolean)
        }))
    }
  };
}
// The phone add-on (src/addon-phone.js) connects its buttons here.
wirePhone();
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


// Health: the Storyteller fills and heals each character's seven health boxes. Players see theirs on their
// sheet; the change can be noted in the journal (privately to that player in co-op), where the AI reads it too.
let healthFocus = null;
function openHealth(sheetId = null) {
  if (!host || !supports(host, 'health')) return;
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
    const state = healthState(sheet) ?? healthState({ damage: {} });
    const legacy = !ChronicleSheets.tracked(sheet) && state.level;
    const amount = healthAmount();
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
    if (legacy) {
      who.append(element('small', 'Choose the type of the existing wounds, or edit the sheet for mixed damage.'));
      for (const type of ChronicleSheets.health.types) {
        tools.append(playerButton('Mark ' + state.level + ' as ' + type, () =>
          changeHealth(sheet.id, damage => ChronicleSheets.addDamage(damage, type, state.level), 'classify'), 'ghost small'));
      }
    }
    const add = (type, label) => {
      const button = playerButton(label, () => changeHealth(sheet.id, damage => ChronicleSheets.addDamage(damage, type, healthAmount()), type), 'ghost small health-add');
      button.dataset.type = type;
      button.disabled = !amount;
      button.setAttribute('aria-label', 'Add ' + (amount ?? '') + ' ' + type + ' damage to ' + sheet.name);
      return button;
    };
    const heal = playerButton('Heal', () => changeHealth(sheet.id, damage => ChronicleSheets.healDamage(damage, healthAmount(), $('health-type').value || null), 'heal'), 'ghost small');
    heal.disabled = !amount || !state.level;
    heal.setAttribute('aria-label', 'Heal ' + sheet.name + ' by ' + (amount ?? ''));
    const clear = playerButton('Clear', () => changeHealth(sheet.id, () => ({ bashing: 0, lethal: 0, aggravated: 0 }), 'clear'), 'ghost small');
    clear.setAttribute('aria-label', 'Clear all damage of ' + sheet.name);
    if (legacy) tools.append(clear);
    else tools.append(add('bashing', '/ Bashing'), add('lethal', '× Lethal'), add('aggravated', '✱ Aggravated'), heal, clear);
    if (!legacy && !isMortal(sheet) && supports(host, 'resources')) {
      const blood = playerButton('Heal with Blood', () => healWithBlood(sheet.id), 'ghost small');
      blood.disabled = !amount || !state.level;
      blood.setAttribute('aria-label', 'Heal ' + sheet.name + ' by ' + (amount ?? '') + ' with Blood');
      tools.append(blood);
    }
    row.append(who, track, tools);
    list.append(row);
  }
  $('health-empty').hidden = sheets.length > 0;
}
const healthAmount = () => { const value = $('health-amount').valueAsNumber; return Number.isInteger(value) && value >= 1 && value <= 20 ? value : null; };
function healthJournalLine(sheet, before, after, kind) {
  const now = ChronicleSheets.woundState(after);
  const diff = type => after[type] - before[type];
  const added = ChronicleSheets.health.types.filter(type => diff(type) > 0).map(type => diff(type) + ' ' + type);
  const what = kind === 'undo' ? sheet.name + ' reverses Blood healing.' :
    kind === 'classify' ? sheet.name + ' records existing wounds as ' + added.join(' and ') + '.' :
      kind === 'clear' ? sheet.name + ' is free of injuries.' : kind === 'heal' ? sheet.name + ' heals.' :
        sheet.name + ' takes ' + (added.length ? added.join(' and ') : 'more') + ' damage.';
  const state = now.level ? now.label + ((penaltyText(now) ? ', ' + penaltyText(now) : '')) : 'Uninjured';
  return what + ' Health: ' + state + (now.note ? ' (' + now.note + ')' : '') + '.';
}
function requireTypedHealth(sheet) {
  if (!ChronicleSheets.tracked(sheet) && ChronicleSheets.woundOf(sheet))
    throw Error('Set the existing wound types in Health first.');
}
function saveHealthChange(sheet, next, kind) {
  const after = next.sheets.find(item => item.id === sheet.id).damage;
  const text = healthJournalLine(sheet, ChronicleSheets.damageOf(sheet), after, kind === 'blood' ? 'heal' : kind);
  let feedback = text;
  let entry;
  if ($('health-journal').checked) {
    const local = sessionMode === 'local';
    const seat = host.seats.find(item => item.sheetId === sheet.id && !item.banned);
    if (local && ChronicleTurns.active(host)) feedback += ' Note skipped during an open turn.';
    else if (!local && !seat?.id) feedback += ' No private note sent. No player assigned.';
    else {
      entry = { id: id(), kind: 'narration', style: 'time', author: 'Health', text, audience: local ? '' : seat.id, at: Date.now() };
      next = { ...next, entries: [...next.entries, entry] };
    }
  }
  setHost(next);
  healthFocus = sheet.id;
  $('health-feedback').textContent = feedback;
  if (entry) publishEntry(entry);
  refreshActiveCharacter();
  if (sessionMode === 'coop') { syncGuestCharacters(); renderSeats(); }
  else if (kind === 'blood') refreshLocalJournal();
  renderHealth();
}
function changeHealth(sheetId, change, kind) {
  try {
    const sheet = tableSheets().find(item => item.id === sheetId);
    if (!sheet || !supports(host, 'health')) throw Error('That character no longer exists.');
    if (kind !== 'clear' && kind !== 'classify') {
      requireTypedHealth(sheet);
      if (!healthAmount()) throw Error('Enter a whole number from 1 to 20.');
    }
    if (kind === 'blood') return saveHealthChange(sheet, ChronicleTurns.postHealing(host, sheetId, healthAmount(), id(), Date.now()), kind);
    const before = ChronicleSheets.damageOf(sheet);
    const after = change(before);
    if (ChronicleSheets.health.types.every(type => after[type] === before[type]) && !(kind === 'clear' && ChronicleSheets.woundOf(sheet))) {
      $('health-feedback').textContent = 'Nothing changed.';
      return;
    }
    saveHealthChange(sheet, ChronicleTurns.withDamage(host, sheetId, after), kind);
  } catch (error) { $('health-feedback').textContent = error.message; }
}
$('health-amount').addEventListener('input', () => {
  $('health-feedback').textContent = healthAmount() ? '' : 'Enter a whole number from 1 to 20.';
  renderHealth();
});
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
function musicFor(seat) {
  const room = roomOf(seat);
  return room ? roomMusic.get(room.id) ?? null : tableMusic;
}
function tableCue(cue) {
  if (!host || !ChronicleAudio.readCue(cue)) return;
  const room = selectedRoom();
  if (cue.kind === 'music') {
    if (room) roomMusic.set(room.id, cue.id);
    else { tableMusic = cue.id; for (const r of sceneRooms()) roomMusic.set(r.id, cue.id); }
  }
  playCue(cue);
  for (const peer of peers) {
    if (peer.seat && !peer.closed && !peer.closing && (!room || room.seats.includes(peer.seat))) send(peer, { type: 'audio', cue });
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
  $('st-group').hidden = !supports(host, 'checks') || sessionMode !== 'coop';
  $('st-health').hidden = !supports(host, 'health');
  $('st-phone').hidden = !hasAddon(host, 'phone');
  $('st-fight').hidden = !supports(host, 'combat');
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
  const draft = {
    id: editingPreset ?? undefined, name: $('preset-name').value, location: $('preset-location').value, time: $('preset-time').value, music: $('preset-music').value,
    npcs: $('preset-npcs').value.split(',').map(name => name.trim()).filter(Boolean)
  };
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

// The stage: portraits of the scene NPCs above the composer. The Storyteller taps one to put them in focus
// (speaking now, with an optional mood); every player sees the same focus. In focus, a Storyteller post without
// its own "Name:" line is spoken by that NPC. Over voice chat the stage alone shows who is talking.
var stageFocus = null;
var stageMood = null;
var speakAsFocus = true;
var guestStage = null;
function stageCast() { return host ? npcNames() : guestStage?.cast ?? []; }
// Players see the NPC in focus and those the Storyteller made visible; the rest of the scene list stays private.
function stageShown(scope = stageScope) { return scope ? roomStages.get(scope)?.shown ?? [] : host?.stageShown ?? []; }
function saveStageShown(next) {
  if (stageScope) roomStages.set(stageScope, { ...roomStages.get(stageScope), shown: next });
  else setHost({ ...host, stageShown: next });
}
function stageView(seat) {
  const scope = seat ? roomOf(seat)?.id ?? '' : stageScope;
  const state = scope === stageScope ? { focus: stageFocus, mood: stageMood } : roomStages.get(scope);
  const focus = state?.focus ?? null;
  const visible = new Set([...stageShown(scope), ...(focus ? [focus] : [])].map(npcKey));
  const cast = npcNames().filter(name => visible.has(npcKey(name))).slice(0, 36);
  return { cast, focus: cast.includes(focus) ? focus : null, mood: state?.mood ?? null };
}
function toggleStageShown(name) {
  if (!host) return;
  const shown = stageShown().some(item => npcKey(item) === npcKey(name));
  const next = shown ? stageShown().filter(item => npcKey(item) !== npcKey(name)) : [...stageShown(), name];
  saveStageShown(next);
  renderStage();
  broadcastStage();
}
function sendStage(peer) {
  if (host && peer.stage && peer.seat && !peer.closed && !peer.closing) send(peer, { type: 'stage', ...stageView(peer.seat) });
}
function broadcastStage() { for (const peer of peers) sendStage(peer); if (host) broadcastPortraits(); }
function readGuestStage(packet) {
  const cast = Array.isArray(packet.cast) ? packet.cast.filter(name => typeof name === 'string' && name.trim() && name.length <= 48).slice(0, 36) : [];
  const focus = typeof packet.focus === 'string' && cast.some(name => npcKey(name) === npcKey(packet.focus)) ? packet.focus : null;
  guestStage = { cast, focus, mood: focus && ChroniclePortraits.moods.includes(packet.mood) ? packet.mood : null };
  renderStage();
}
function setStageFocus(name, mood = null) {
  if (!host) return;
  stageFocus = name && npcNames().some(item => npcKey(item) === npcKey(name)) ? name : null;
  stageMood = stageFocus ? mood : null;
  speakAsFocus = true;
  renderStage();
  broadcastStage();
}
// The scene list changed: drop a focus on someone who left.
function syncStage() {
  if (host && stageShown().some(item => !npcNames().some(name => npcKey(name) === npcKey(item)))) {
    const next = stageShown().filter(item => npcNames().some(name => npcKey(name) === npcKey(item)));
    saveStageShown(next);
  }
  if (host && stageFocus && !npcNames().some(item => npcKey(item) === npcKey(stageFocus))) { stageFocus = null; stageMood = null; }
  if ($('qr-dialog').open) renderQuickRolls();
  renderStage();
  broadcastStage();
}
function stageFace(name, mood, className) {
  const face = element('span', '', className);
  const imageId = ChroniclePortraits.pick(portraitMap(), name, mood);
  if (imageId) face.append(portraitImage(imageId, 'avatar-image', ''));
  else face.textContent = String(name).trim().slice(0, 1).toUpperCase();
  face.toggleAttribute('data-face', Boolean(imageId));
  return face;
}
function renderStage() {
  const box = $('npc-stage');
  const cast = stageCast();
  const focus = host ? stageFocus : guestStage?.focus ?? null;
  const mood = host ? stageMood : guestStage?.mood ?? null;
  box.hidden = !cast.length || (!host && !guest);
  box.toggleAttribute('data-focus', Boolean(focus));
  box.replaceChildren(...cast.map((name, index) => {
    const focused = focus && npcKey(name) === npcKey(focus);
    const item = element(host ? 'button' : 'div', '', 'stage-npc');
    if (host) {
      item.type = 'button';
      const shown = stageShown().some(entry => npcKey(entry) === npcKey(name));
      item.title = (focused ? 'Click: take ' + name + ' out of focus' : 'Click: put ' + name + ' in focus' + (index < 9 ? ' (Alt+' + (index + 1) + ')' : '')) +
        '\nRight-click or Shift+click: ' + (shown ? 'hide from players' : 'show to players') + (index < 9 ? ' (Alt+Shift+' + (index + 1) + ')' : '');
      item.setAttribute('aria-pressed', String(Boolean(focused)));
      item.setAttribute('aria-label', name + (focused ? ', in focus' : '') + (shown || focused ? ', players see them' : ', hidden from players'));
      if (!shown && !focused) item.dataset.hidden = '';
      item.onclick = event => event.shiftKey ? toggleStageShown(name) : setStageFocus(focused ? null : name);
      item.oncontextmenu = event => {
        event.preventDefault();
        if ($('table').hasAttribute('data-voice')) openNpcs(name);
        else toggleStageShown(name);
      };
      if ($('table').hasAttribute('data-voice')) item.title = 'Click to focus · Shift-click to toggle visibility · Right-click for character';
    }
    if (focused) item.dataset.focused = '';
    item.append(stageFace(name, focused ? mood : 'neutral', 'stage-face'), element('span', name, 'stage-name'));
    if (host && item.dataset.hidden !== undefined) item.append(element('span', 'Hidden', 'stage-hidden'));
    else if (host && !focused) item.append(element('span', 'Visible', 'stage-shown'));
    if (focused && host && quickSystem()) {
      const rolls = element('span', '⚔', 'stage-rolls');
      rolls.setAttribute('role', 'button');
      rolls.tabIndex = 0;
      rolls.title = 'Quick rolls for ' + name + ': attack, dodge, soak… (Alt+R)';
      rolls.setAttribute('aria-label', 'Quick rolls for ' + name);
      const open = event => { event.stopPropagation(); openQuickRolls(name); };
      rolls.onclick = open;
      rolls.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(event); } };
      item.append(rolls);
    }
    if (focused && host) {
      const figure = ChroniclePortraits.figure(portraitMap(), name);
      const moods = figure ? ChroniclePortraits.moods.filter(entry => entry !== 'neutral' && figure.moods[entry]) : [];
      if (moods.length) {
        const row = element('span', '', 'stage-moods');
        for (const entry of moods) {
          const chip = element('span', '', 'stage-mood');
          chip.setAttribute('role', 'button');
          chip.tabIndex = 0;
          chip.title = ChroniclePortraits.labels[entry];
          chip.setAttribute('aria-label', name + ' ' + ChroniclePortraits.labels[entry].toLowerCase());
          chip.toggleAttribute('data-active', entry === mood);
          chip.append(portraitImage(figure.moods[entry], 'mood-chip-image', ''));
          const pick = event => { event.stopPropagation(); setStageFocus(name, entry === mood ? null : entry); };
          chip.onclick = pick;
          chip.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(event); } };
          row.append(chip);
        }
        item.append(row);
      }
    }
    return item;
  }));
  renderCastStrip();
  renderSpeakAs();
}
// The voice workspace shows players' view on its stage, so the Storyteller gets the whole scene list in a strip
// that stays in place: tap a face to focus it, tap the eye to show or hide it for the players.
function renderCastStrip() {
  const strip = $('cast-strip');
  strip.hidden = !host || !$('table').hasAttribute('data-voice');
  const list = $('cast-strip-list');
  if (strip.hidden) { list.replaceChildren(); return; }
  const active = list.contains?.(document.activeElement) ? document.activeElement : null;
  const held = active && { name: active.closest('.cast-chip')?.dataset.name, part: ['cast-eye', 'cast-rolls'].find(name => active.classList.contains(name)) ?? 'cast-face' };
  const cast = npcNames();
  list.replaceChildren(...(cast.length ? cast.map((name, index) => {
    const focused = Boolean(stageFocus && npcKey(stageFocus) === npcKey(name));
    const shown = stageShown().some(entry => npcKey(entry) === npcKey(name));
    const chip = element('div', '', 'cast-chip');
    chip.dataset.name = name;
    chip.toggleAttribute('data-focused', focused);
    chip.toggleAttribute('data-shown', shown || focused);
    const face = playerButton('', () => setStageFocus(focused ? null : name), 'cast-face');
    face.append(stageFace(name, focused ? stageMood : 'neutral', 'cast-portrait'), element('span', name, 'cast-name'));
    face.setAttribute('aria-pressed', String(focused));
    face.setAttribute('aria-label', name + (focused ? ', in focus' : ''));
    face.title = (focused ? 'Take out of focus' : 'Put in focus') + (index < 9 ? ' (Alt+' + (index + 1) + ')' : '') + '\nRight-click: open character';
    face.oncontextmenu = event => { event.preventDefault(); openNpcs(name); };
    // Players always see whoever is in focus, so the eye only decides once the focus is gone.
    const eye = playerButton('', () => toggleStageShown(name), 'cast-eye');
    eye.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>' + (shown || focused ? '' : '<path d="M4 20 20 4"/>') + '</svg>';
    eye.disabled = focused;
    eye.setAttribute('aria-pressed', String(shown || focused));
    eye.setAttribute('aria-label', 'Players see ' + name);
    eye.title = focused ? 'In focus: players see them' : (shown ? 'Hide from players' : 'Show to players') + (index < 9 ? ' (Alt+Shift+' + (index + 1) + ')' : '');
    chip.append(face, eye);
    if (quickSystem()) {
      const rolls = playerButton('⚔', () => openQuickRolls(name), 'cast-rolls');
      rolls.setAttribute('aria-label', 'Quick rolls for ' + name);
      rolls.title = 'Quick rolls: attack, dodge, soak…';
      chip.append(rolls);
    }
    return chip;
  }) : [element('span', 'Nobody yet', 'hint')]));
  if (held?.name) [...list.children].find(item => item.dataset.name === held.name)?.querySelector('.' + held.part)?.focus();
}
// The composer says who a Storyteller post will be spoken by, and lets the narrator take it back.
function renderSpeakAs() {
  const chip = $('speak-as');
  const show = Boolean(host && stageFocus && mode === 'narration');
  chip.hidden = !show;
  if (!show) return;
  chip.setAttribute('aria-pressed', String(speakAsFocus));
  chip.textContent = speakAsFocus ? 'Speaking as ' + stageFocus + (stageMood ? ' (' + ChroniclePortraits.labels[stageMood].toLowerCase() + ')' : '') : 'Narrating · ' + stageFocus + ' in focus';
  chip.title = speakAsFocus ? 'Click to write as narrator instead' : 'Click to speak as ' + stageFocus;
}
// A Storyteller post while an NPC is in focus: plain text becomes that NPC's line.
function spokenByFocus(text) {
  if (!host || !stageFocus || !speakAsFocus || mode !== 'narration') return text;
  if (text.split(/\r?\n/u).some(line => ChroniclePortraits.parseLine(line, scriptCue))) return text;
  return stageFocus + (stageMood ? ' (' + stageMood + ')' : '') + ': ' + text.replace(/\s*\r?\n\s*/gu, ' ');
}
$('speak-as').onclick = () => { speakAsFocus = !speakAsFocus; renderSpeakAs(); };
// Alt+R: quick rolls for the NPC in focus (or the first in the scene).
document.addEventListener?.('keydown', event => {
  if (!host || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== 'KeyR' || !quickSystem() || $('qr-dialog').open) return;
  if (document.querySelector?.('dialog[open]')) return;
  event.preventDefault();
  openQuickRolls(stageFocus);
});
document.addEventListener?.('keydown', event => {
  if (!host || !event.altKey || event.ctrlKey || event.metaKey || !/^Digit[1-9]$/u.test(event.code) || !$('npc-stage') || $('npc-stage').hidden) return;
  const name = npcNames()[Number(event.code.slice(5)) - 1];
  if (!name) return;
  event.preventDefault();
  if (event.shiftKey) return toggleStageShown(name);
  setStageFocus(stageFocus && npcKey(stageFocus) === npcKey(name) ? null : name);
});

// NPC directory (src/chronicle-npcs.js): the Storyteller's cast for the whole chronicle, beside the scene list.
let editingNpc = null;
const inScene = name => npcNames().some(item => npcKey(item) === npcKey(name));
// People met in the journal or the scene list who are not in the directory yet.
const npcsUnsaved = () => host ? npcIndex(host).filter(person => !ChronicleNpcs.find(host, person.name)) : [];
function openNpcs(name = null) {
  if (!host) return;
  if (name && !ChronicleNpcs.find(host, name)) return openNpcDirectory(name);
  CastUI.open(name);
}
function openNpcDirectory(name = null) {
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
  $('npc-key').checked = npc?.central === true;
  $('npc-motive').value = npc?.motive ?? '';
  $('npc-voice').value = npc?.voice ?? '';
  CastUI.profile(npc);
  renderNpcMemory(npc);
  $('npc-delete').hidden = !editingNpc;
  $('npc-face').hidden = !npc?.name;
  $('npc-face').textContent = npc?.name && ChroniclePortraits.figure(host?.portraits, npc.name) ? 'Picture and moods' : 'Add picture';
  $('npc-save').textContent = editingNpc ? 'Save changes' : 'Add NPC';
  $('npc-places').replaceChildren(...(host ? ChronicleMap.places(host) : []).map(place => new Option(place.name)));
  $('npc-form').hidden = !show;
  $('npc-new').hidden = show;
}
// An NPC's long-term memory is their part of World knowledge: what they know or believe, their ties and open promises.
function renderNpcMemory(npc) {
  const ref = npc?.id ? 'npc:' + npc.id : null;
  const memory = ref && host ? ChronicleLore.memoryOf(host, ref) : null;
  $('npc-memory').hidden = !memory;
  if (!memory) return;
  const name = ref => ref === 'party' ? World.groupName(host) : ref.startsWith('sheet:') ? tableSheets().find(sheet => 'sheet:' + sheet.id === ref)?.name ?? 'Someone removed'
    : ref.startsWith('npc:') ? ChronicleNpcs.byId(host, ref.slice(4))?.name ?? 'Someone removed' : ref.replace(/^name:/u, '');
  $('npc-memory-text').textContent = memory.knows + (memory.knows === 1 ? ' thing they know' : ' things they know') + ', ' + memory.about + ' about them, ' +
    memory.ties.length + (memory.ties.length === 1 ? ' relationship' : ' relationships') + ', ' + memory.promises.length + ' open ' + (memory.promises.length === 1 ? 'promise' : 'promises') + '.';
  $('npc-memory-list').replaceChildren(
    ...memory.ties.map(tie => element('li', (tie.from === ref ? 'Towards ' + name(tie.to) : 'From ' + name(tie.from)) + ': ' + ChronicleLore.dimensions.filter(key => tie[key]).map(key => key + ' ' + tie[key]).join(' · '))),
    ...memory.promises.slice(0, 5).map(item => element('li', 'Open: ' + item.text)),
    ...memory.recent.map(item => element('li', 'Knows: ' + item.text)));
  $('npc-memory-open').onclick = () => { $('npcs-dialog').close(); $('lore-kind').value = 'facts'; openLore(); $('lore-holder').value = ref; renderLore(); };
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
    : filter === 'scene' ? inScene(npc.name) : filter === 'key' ? npc.central === true : npc.status !== 'active')));
  $('npc-empty').hidden = shown.length > 0;
  $('npc-vault').hidden = !vaultRecords().some(record => record.kind === 'npc' && record.rules === host.rules);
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
    if (npc.central) title.append(npcBadge('Key', 'key', 'key'));
    if (inVault(npc)) title.append(npcBadge('Vault', 'vault', 'yes'));
    const contact = npcContact(npc.name);
    if (contact) title.append(npcBadge('☎ ' + npcPhoneLabel(contact.owner), 'phone', 'yes'));
    text.append(title);
    const line = ChronicleNpcs.summary(npc);
    if (line) text.append(element('small', line));
    if (npc.note) text.append(element('p', npc.note.length > 140 ? npc.note.slice(0, 140) + '…' : npc.note, 'npc-row-note'));
    const tools = element('div', '', 'button-row npc-row-tools');
    const here = inScene(npc.name);
    const scene = playerButton(here ? 'In scene ✓' : 'Into scene', () => toggleNpcScene(npc.name), here ? 'small npc-in-scene' : 'ghost small');
    scene.setAttribute('aria-pressed', String(here));
    scene.setAttribute('aria-label', (here ? 'Take ' + npc.name + ' out of the scene' : 'Put ' + npc.name + ' into the scene'));
    const more = playerButton('⋯', () => showNpcMenu(npc, more), 'ghost small npc-more');
    Object.assign(more, { title: 'More for ' + npc.name });
    more.setAttribute('aria-label', 'More for ' + npc.name);
    more.setAttribute('aria-haspopup', 'menu');
    tools.append(scene, more);
    // The name and text open the editor, so the row needs no separate Edit button.
    text.classList.add('npc-row-open');
    text.title = 'Edit ' + npc.name;
    text.onclick = () => editNpc(npc);
    row.append(face, text, tools);
    return row;
  }));
  updateNpcTool();
}
function editNpc(npc) {
  fillNpcForm(npc);
  $('npc-name').focus();
  $('npc-form').scrollIntoView?.({ block: 'nearest' });
}
// Phone contacts are unique by name; their owner is one character's phone or everyone's.
const npcContact = name => hasAddon(host, 'phone') ? World.contacts(host).find(item => npcKey(item.name) === npcKey(name)) ?? null : null;
const npcPhoneLabel = owner => owner === 'all' ? 'All phones' : tableSheets().find(sheet => sheet.id === owner)?.name ?? 'Phone';
function addNpcToPhone(npc, owner) {
  try {
    ensurePhoneNumbers();
    setHost(World.addContact(host, { name: npc.name, owner }, id()));
    refreshWorld();
    broadcastWorld();
    $('npc-feedback').textContent = npc.name + ' is now in ' + (owner === 'all' ? 'every phone.' : npcPhoneLabel(owner) + '\'s phone.');
  } catch (error) { $('npc-feedback').textContent = error.message; }
  renderNpcs();
}
// The ⋯ menu of a row: edit, picture, and which phone the NPC goes into.
function showNpcMenu(npc, anchor) {
  const panel = $('npc-menu');
  if (panel.matches?.(':popover-open')) panel.hidePopover();
  const close = action => () => { panel.hidePopover(); action(); };
  const items = [playerButton('Edit', close(() => editNpc(npc)), 'ghost'),
  playerButton(ChroniclePortraits.figure(host.portraits, npc.name) ? 'Picture and moods' : 'Add picture', close(() => openPortraits(npc.name)), 'ghost')];
  if (quickSystem()) items.push(playerButton('Quick rolls', close(() => openQuickRolls(npc.name)), 'ghost'));
  if (inVault(npc)) {
    const count = vaultLinkCount(npc);
    items.push(element('p', 'In the vault' + (count > 1 ? ' · in ' + count + ' chronicles' : ''), 'npc-menu-note'),
      playerButton('Stop syncing with the vault', close(() => { unlinkFromVault(npc); $('npc-feedback').textContent = npc.name + ' no longer syncs with the vault. This copy stays.'; renderNpcs(); }), 'ghost'));
  } else items.push(playerButton('Save to vault', close(() => {
    try { saveToVault('npc', npc); $('npc-feedback').textContent = npc.name + ' is in the vault now and can join other ' + rulesLabel(host.rules) + ' chronicles.'; }
    catch (error) { $('npc-feedback').textContent = error.message; }
    renderNpcs();
  }), 'ghost'));
  if (hasAddon(host, 'phone')) {
    const contact = npcContact(npc.name);
    if (contact) items.push(element('p', 'In ' + (contact.owner === 'all' ? 'every phone' : npcPhoneLabel(contact.owner) + '\'s phone') + ' · ' + contact.number, 'npc-menu-note'),
      playerButton('Open in phone', close(() => { $('npcs-dialog').close(); openPhone(contact.id); }), 'ghost'));
    else {
      items.push(element('p', 'Add to phone', 'npc-menu-head'));
      for (const [owner, label] of [['all', 'All phones'], ...tableSheets().map(sheet => [sheet.id, sheet.name])]) {
        const choice = playerButton(label, close(() => addNpcToPhone(npc, owner)), 'ghost npc-menu-phone');
        choice.setAttribute('aria-label', 'Add ' + npc.name + ' to ' + (owner === 'all' ? 'all phones' : label + '\'s phone'));
        items.push(choice);
      }
    }
  }
  panel.replaceChildren(...items);
  positionMenu(panel, anchor, 200);
  panel.showPopover({ source: anchor });
  // Taller than the shared menus: open upwards when it would run off the bottom.
  const box = anchor.getBoundingClientRect();
  if (box.bottom + 5 + panel.offsetHeight > document.documentElement.clientHeight) panel.style.top = Math.max(8, box.top - panel.offsetHeight - 5) + 'px';
  panel.querySelector('button')?.focus();
}
// NPC quick rolls (src/chronicle-combat.js): attack, damage, dodge, soak, initiative and saves in one click.
let quickName = null;
let quickBonus = null; // V20: { name, dice } extra damage dice from the last successful attack.
const quickLog = [];
function quickKey() { return key + 'qr-hidden'; }
function quickSystem() { return host ? ChronicleCombat.systemOf(host.rules) : null; }
function quickNpc() { return quickName ? ChronicleNpcs.find(host, quickName) ?? { name: quickName } : null; }
// Who can be picked: the scene first, then active NPCs from the directory.
function quickPeople() {
  const seen = new Set(), scene = [], others = [];
  for (const name of npcNames()) if (!seen.has(npcKey(name))) { seen.add(npcKey(name)); scene.push(name); }
  for (const npc of ChronicleNpcs.sorted(host)) if (npc.status === 'active' && !seen.has(npcKey(npc.name))) { seen.add(npcKey(npc.name)); others.push(npc.name); }
  return { scene, others };
}
function openQuickRolls(name = null) {
  if (!host || !quickSystem()) return;
  const { scene, others } = quickPeople();
  const keep = quickName && [...scene, ...others].some(item => npcKey(item) === npcKey(quickName)) ? quickName : null;
  quickName = name ?? keep ?? (stageFocus && scene.find(item => npcKey(item) === npcKey(stageFocus))) ?? scene[0] ?? others[0] ?? null;
  try { $('qr-hidden').checked = localStorage.getItem(quickKey()) === 'on'; } catch { /* Off by default. */ }
  $('qr-feedback').textContent = quickName ? '' : 'Put an NPC in the scene or add one to the NPC directory first.';
  renderQuickRolls();
  if (!$('qr-dialog').open) $('qr-dialog').showModal();
  $('qr-actions').querySelector('button:not([disabled])')?.focus();
}
function renderQuickRolls() {
  const system = quickSystem();
  if (!host || !system) return;
  const { scene, others } = quickPeople();
  if (quickName && ![...scene, ...others].some(item => npcKey(item) === npcKey(quickName)) && !ChronicleNpcs.find(host, quickName)) quickName = null;
  $('qr-scene').replaceChildren(...scene.slice(0, 12).map((name, index) => {
    const chip = playerButton(name, () => { quickName = name; $('qr-feedback').textContent = ''; renderQuickRolls(); }, 'ghost small qr-chip');
    chip.setAttribute('aria-pressed', String(npcKey(name) === npcKey(quickName ?? '')));
    chip.prepend(stageFace(name, 'neutral', 'qr-face'));
    if (index < 9) chip.title = 'Alt+' + (index + 1);
    return chip;
  }));
  $('qr-scene').hidden = !scene.length;
  const picker = $('qr-npc');
  picker.replaceChildren(new Option(quickName ? '' : 'Choose an NPC…', ''));
  picker.options[0].hidden = Boolean(quickName);
  for (const [label, names] of [['In the scene', scene], ['NPC directory', others]]) {
    if (!names.length) continue;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const name of names) group.append(new Option(name, name));
    picker.append(group);
  }
  picker.value = quickName ?? '';
  for (const label of $('qr-dialog').querySelectorAll('[data-system]')) label.hidden = label.dataset.system !== system;
  const npc = quickNpc();
  const shown = npc ? ChronicleCombat.view(npc, system) : null;
  const notes = [];
  if (shown?.ac != null) notes.push('AC ' + shown.ac);
  if (shown?.weapon) notes.push(shown.weapon);
  if (shown?.wound) notes.push(shown.wound.label + (shown.wound.penalty ? ' (' + shown.wound.penalty + ' dice)' : ''));
  if (npc && system === 'v20' && npc.sheet) notes.push('Pools from the V20 sheet unless set under Stats');
  if (npc?.profile?.pools) notes.push(npc.profile.pools);
  if (shown && ![...shown.rows, ...shown.extra].some(row => row.value != null)) notes.push('No stats yet: open Stats below and fill in what you need');
  $('qr-summary').textContent = notes.join(' · ');
  const bonus = quickBonus && npc && npcKey(quickBonus.name) === npcKey(npc.name) ? quickBonus.dice : 0;
  const rows = shown ? [...shown.rows, ...shown.extra] : [];
  $('qr-actions').replaceChildren(...rows.map((row, index) => {
    const button = playerButton('', () => quickRoll(row.id), 'qr-action');
    const extra = row.id === 'damage' && bonus ? ' +' + bonus : '';
    button.append(element('span', row.label + extra, 'qr-label'), element('small', ChronicleCombat.badge(system, row), 'qr-value'));
    button.disabled = row.value == null;
    button.title = (row.value == null ? 'Add a value under Stats' : row.hint || (row.from === 'stats' ? 'From the stat block' : '')) +
      (extra ? '\nIncludes ' + bonus + ' extra dice from the last attack' : '') + (index < 9 ? '\nKey ' + (index + 1) : '');
    if (row.id.startsWith('extra:')) button.dataset.extra = '';
    return button;
  }));
  $('qr-log').replaceChildren(...quickLog.map(item => {
    const line = element('li', '', item.hidden ? 'qr-hidden' : '');
    line.append(element('strong', item.name + ' · ' + item.label), element('span', item.short));
    if (item.hidden) line.append(element('small', 'Hidden'));
    return line;
  }));
  renderQuickStats(npc, system);
}
function renderQuickStats(npc, system) {
  $('qr-stats-box').hidden = !npc;
  if (!npc) return;
  $('qr-stats-name').textContent = npc.name;
  $('qr-stats-hint').textContent = (ChronicleNpcs.find(host, npc.name) ? '' : npc.name + ' joins the NPC directory when you save. ') +
    (system === 'v20' ? 'Dice pools. Leave a field empty to use the NPC’s V20 sheet, if it has one.' : 'Bonuses as in a stat block, damage like 1d8+3. Attack rolls damage along with it.');
  const block = npc.combat?.[system] ?? {};
  const fromSheet = system === 'v20' ? ChronicleCombat.sheetPools(npc.sheet) : {};
  $('qr-stat-fields').replaceChildren(...ChronicleCombat.stats[system].map(field => {
    const label = element('label', field.label);
    const input = document.createElement('input');
    input.name = field.key;
    if (field.type) { input.maxLength = field.max; input.placeholder = field.type === 'dice' ? '1d8+3' : field.key === 'weapon' ? (system === 'v20' ? 'Knife (Str+1)' : 'Longsword') : ''; }
    else Object.assign(input, { type: 'number', min: field.min, max: field.max, step: 1 });
    if (!field.type && fromSheet[field.key]) input.placeholder = fromSheet[field.key].value + ' (sheet)';
    input.value = block[field.key] ?? '';
    label.append(input);
    return label;
  }));
  const rows = [...(block.extra ?? []), {}].slice(0, ChronicleCombat.limits.extra);
  $('qr-extra-rows').replaceChildren(...rows.map(item => {
    const row = element('div', '', 'qr-extra-row');
    const field = (name, value, attrs) => { const input = document.createElement('input'); input.dataset.field = name; Object.assign(input, attrs); input.value = value ?? ''; return input; };
    row.append(field('name', item.name, { maxLength: ChronicleCombat.limits.name, placeholder: system === 'v20' ? 'Claws, Obfuscate…' : 'Bite, Multiattack…', ariaLabel: 'Name' }));
    if (system === 'v20') row.append(field('pool', item.pool, { type: 'number', min: 1, max: 20, placeholder: 'Dice', ariaLabel: 'Dice pool' }),
      field('difficulty', item.difficulty, { type: 'number', min: 2, max: 10, placeholder: 'Diff 6', ariaLabel: 'Difficulty' }));
    else row.append(field('bonus', item.bonus, { type: 'number', min: -10, max: 30, placeholder: '+0', ariaLabel: 'Bonus' }),
      field('damage', item.damage, { maxLength: 24, placeholder: 'Damage (optional)', ariaLabel: 'Damage' }));
    return row;
  }));
}
function readQuickStats(system) {
  const block = {};
  const number = input => input.value === '' ? undefined : input.valueAsNumber;
  for (const field of ChronicleCombat.stats[system]) {
    const input = $('qr-stat-fields').querySelector('[name="' + field.key + '"]');
    block[field.key] = field.type ? input.value : number(input);
  }
  block.extra = [...$('qr-extra-rows').children].map(row => {
    const get = name => row.querySelector('[data-field="' + name + '"]');
    return system === 'v20' ? { name: get('name').value, pool: number(get('pool')), difficulty: number(get('difficulty')) }
      : { name: get('name').value, bonus: number(get('bonus')), damage: get('damage').value };
  }).filter(item => item.name.trim());
  return block;
}
$('qr-stats').addEventListener('submit', event => {
  event.preventDefault();
  const system = quickSystem(), npc = quickNpc();
  if (!npc || !system) return;
  try {
    const combat = ChronicleCombat.withBlock(npc.combat, system, readQuickStats(system));
    setHost(ChronicleNpcs.save(host, npc.id ? { id: npc.id, combat: combat ?? null } : { name: npc.name, combat }, id()));
    $('qr-feedback').textContent = 'Stats saved for ' + npc.name + '.';
    renderQuickRolls();
    if ($('npcs-dialog').open) renderNpcs();
  } catch (error) { $('qr-feedback').textContent = error.message; }
});
function quickRoll(actionId) {
  const system = quickSystem(), npc = quickNpc();
  if (!host || !system || !npc) return;
  $('qr-feedback').textContent = '';
  try {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Finish the open turn first.');
    const number = (input, fallback) => input.value === '' ? fallback : input.valueAsNumber;
    const bonusDice = actionId === 'damage' && quickBonus && npcKey(quickBonus.name) === npcKey(npc.name) ? quickBonus.dice : 0;
    const options = system === 'v20'
      ? { difficulty: actionId.startsWith('extra:') && $('qr-difficulty').valueAsNumber === 6 ? undefined : number($('qr-difficulty'), 6), dice: number($('qr-dice'), 0), bonusDice }
      : { mode: $('qr-mode').value, dc: number($('qr-dc'), null), bonus: number($('qr-bonus'), 0) };
    const request = ChronicleCombat.plan(npc, system, actionId, options);
    const result = ChronicleCombat.roll(request);
    const hidden = $('qr-hidden').checked;
    const rollId = id();
    const receipt = { type: 'npc-roll@1', requestId: rollId, rng: 'Web Crypto getRandomValues', request: { ...(npc.id ? { npcId: npc.id } : {}), action: actionId, options }, result };
    commit({ id: rollId, kind: 'roll', author: 'Storyteller', text: ChronicleCombat.format(result), audience: hidden ? '' : $('audience').value, receipt, ...(hidden ? { storytellerOnly: true } : {}) });
    if (actionId === 'damage') quickBonus = null;
    if (system === 'v20' && actionId === 'attack') quickBonus = ChronicleCombat.extraDamage(result) ? { name: npc.name, dice: ChronicleCombat.extraDamage(result) } : null;
    quickLog.unshift({ name: npc.name, label: result.label, short: ChronicleCombat.short(result), hidden });
    quickLog.length = Math.min(quickLog.length, 8);
    renderQuickRolls();
  } catch (error) { $('qr-feedback').textContent = error.message; }
}
$('qr-npc').onchange = () => { quickName = $('qr-npc').value || null; $('qr-feedback').textContent = ''; renderQuickRolls(); };
$('qr-hidden').onchange = () => { try { localStorage.setItem(quickKey(), $('qr-hidden').checked ? 'on' : 'off'); } catch { /* This tab only. */ } };
$('qr-dialog').addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return;
  const digit = /^Digit([1-9])$/u.exec(event.code ?? '')?.[1];
  if (!digit) return;
  event.preventDefault();
  if (event.altKey) {
    const name = quickPeople().scene[Number(digit) - 1];
    if (name) { quickName = name; renderQuickRolls(); }
    return;
  }
  $('qr-actions').children[Number(digit) - 1]?.click();
});
$('roll-npc-quick').onclick = () => { showDice(false); openQuickRolls(); };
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
  if (!before && ChronicleNpcs.find(host, $('npc-name').value)) {
    $('npc-feedback').textContent = 'This name is already in the directory. Edit the existing NPC instead.';
    return;
  }
  const draft = {
    id: editingNpc ?? undefined, name: $('npc-name').value, role: $('npc-role').value, faction: $('npc-faction').value, place: $('npc-place').value,
    attitude: $('npc-attitude').value, status: $('npc-status').value, note: $('npc-note').value,
    profile: CastUI.readProfile(), central: $('npc-key').checked, motive: $('npc-motive').value, voice: $('npc-voice').value
  };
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
  if ($('cast-dialog').open) { $('npcs-dialog').close(); CastUI.open(saved.name); }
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
CastUI.bind();
$('st-npcs').onclick = () => openNpcs();
// World knowledge (src/chronicle-lore.js): facts, who knows or believes them, relationships, promises and debts,
// permissions and who holds what. The Storyteller's private record; one dialog with a list and a form per kind.
let editingLore = null;
const loreShown = 150;
function loreRefs() {
  const sheets = (host?.sheets ?? []).map(sheet => ['sheet:' + sheet.id, sheet.name || 'Unnamed character']);
  const npcs = ChronicleNpcs.sorted(host).map(npc => ['npc:' + npc.id, npc.name]);
  return [['party', World.groupName(host)], ...sheets, ...npcs];
}
function loreName(ref) {
  if (ref === 'party') return World.groupName(host);
  if (String(ref).startsWith('name:')) return String(ref).slice(5);
  return loreRefs().find(([value]) => value === ref)?.[1] ?? 'Someone removed';
}
function fillSelect(select, pairs, selected = '') {
  select.replaceChildren(...pairs.map(([value, label]) => Object.assign(document.createElement('option'), { value, textContent: label })));
  if (selected !== undefined) select.value = selected;
}
// The form fields of each kind: [field, label, type, options]. Types: text, area, choice, ref, refs.
const loreFields = {
  facts: [['text', 'Fact', 'area'], ['truth', 'Truth', 'choice', () => Object.entries(ChronicleLore.truths)], ['about', 'About', 'refs'], ['at', 'When (in-world)', 'text'], ['source', 'Source', 'text']],
  relationships: [['from', 'From', 'ref'], ['to', 'Towards', 'ref'],
    ['label', 'Connection label (shared when revealed)', 'text'], ['style', 'Map line', 'choice', () => Object.entries(ChronicleLore.linkStyles)],
    ['knownTo', 'Reveal label to (both people must be visible)', 'refs'], ['source', 'Source', 'text'],
    ['at', 'Since', 'text'], ['ended', 'Ended (removes from map)', 'text'], ...ChronicleLore.dimensions.map(name => [name, name === 'bond' ? 'Blood bond or other tie' : name[0].toUpperCase() + name.slice(1), 'text']), ['notes', 'Notes', 'area']],
  commitments: [['text', 'What was promised or is owed', 'area'], ['parties', 'Between', 'refs'], ['kind', 'Kind', 'choice', () => Object.entries(ChronicleLore.commitmentKinds)],
  ['status', 'Status', 'choice', () => Object.entries(ChronicleLore.commitmentStatuses)], ['due', 'Due (in-world)', 'text']],
  permissions: [['grantor', 'Granted by', 'ref'], ['grantee', 'Granted to', 'ref'], ['right', 'Right (hunt, access, feed …)', 'text'], ['scope', 'Where or what', 'text'],
  ['status', 'Status', 'choice', () => Object.entries(ChronicleLore.permissionStatuses)]],
  custody: [['item', 'Item', 'text'], ['holder', 'Held by', 'ref'], ['owner', 'Owned by', 'ref', true], ['location', 'Kept where', 'text'], ['notes', 'Notes', 'area']],
  threads: [['title', 'Title', 'text'], ['status', 'Status', 'choice', () => Object.entries(ChronicleLore.threadStatuses)], ['premise', 'Premise: what it is about', 'area'],
  ['next', 'Next step or trigger', 'area'], ['parties', 'Involves', 'refs'], ['notes', 'Preparation notes (only you and the AI see them)', 'area']]
};
// Longer limits for the bigger text fields; everything else takes 400 (areas) or 120 (lines).
const loreLengths = { 'threads.premise': ChronicleLore.limits.premise, 'threads.notes': ChronicleLore.limits.prep, 'custody.notes': 600, 'relationships.notes': 600 };
function openLore() {
  if (!host) return;
  editingLore = null;
  $('lore-form').hidden = true;
  $('lore-feedback').textContent = '';
  fillSelect($('lore-holder'), [['', 'Storyteller: everything'], ...loreRefs().map(([value, label]) => [value, 'As known by ' + label])], $('lore-holder').value || '');
  renderLore();
  if (!$('lore-dialog').open) $('lore-dialog').showModal();
}
function loreSummary(kind, record) {
  if (kind === 'relationships') return [loreName(record.from) + ' → ' + loreName(record.to),
  [record.label, record.ended && 'Ended ' + record.ended].filter(Boolean).join(' · ') + ' ' + ChronicleLore.dimensions.filter(name => record[name]).map(name => name + ': ' + record[name]).join(' · ') + (record.notes ? ' — ' + record.notes : '')];
  if (kind === 'commitments') return [record.text, [ChronicleLore.commitmentKinds[record.kind], ChronicleLore.commitmentStatuses[record.status], record.parties.map(loreName).join(', '), record.due && 'due ' + record.due].filter(Boolean).join(' · ')];
  if (kind === 'permissions') return [loreName(record.grantor) + ' lets ' + loreName(record.grantee) + ' ' + record.right + (record.scope ? ' (' + record.scope + ')' : ''), ChronicleLore.permissionStatuses[record.status]];
  if (kind === 'custody') return [record.item, ['held by ' + loreName(record.holder), record.owner && 'owned by ' + loreName(record.owner), record.location].filter(Boolean).join(' · ')];
  if (kind === 'threads') return [record.title, [ChronicleLore.threadStatuses[record.status], (record.parties ?? []).map(loreName).join(', '), record.next || record.premise].filter(Boolean).join(' · ')];
  const knowers = ChronicleLore.list(host, 'knowledge').filter(item => item.fact === record.id);
  return [record.text, [record.truth !== 'established' && ChronicleLore.truths[record.truth], record.at, knowers.length ? knowers.length + (knowers.length === 1 ? ' knows' : ' know') : 'nobody knows yet'].filter(Boolean).join(' · ')];
}
function renderLore() {
  if (!host) return;
  const kind = $('lore-kind').value;
  const holder = $('lore-holder').value;
  const query = $('lore-search').value.trim().toLowerCase();
  const counts = ChronicleLore.counts(host);
  $('lore-counts').textContent = counts.facts + ' facts, ' + counts.knowledge + ' knowledge entries, ' + counts.relationships + ' relationships, ' + counts.commitments + ' promises and debts, ' + counts.threads + (counts.threads === 1 ? ' story thread.' : ' story threads.');
  $('lore-holder').hidden = kind !== 'facts';
  let rows;
  if (kind === 'facts' && holder) {
    // What one character could act on: their own view of each fact.
    rows = ChronicleLore.holderView(host, holder, { query }).map(view => ({
      record: ChronicleLore.byId(host, 'facts', view.fact), lines: [view.text,
      [ChronicleLore.stances[view.stance], view.perspective].filter(Boolean).join(': ')]
    }));
  } else {
    rows = ChronicleLore.list(host, kind).map(record => ({ record, lines: loreSummary(kind, record) }))
      .filter(row => !query || row.lines.join(' ').toLowerCase().includes(query));
  }
  const total = rows.length;
  rows = rows.slice(-loreShown).reverse();
  $('lore-empty').hidden = total > 0;
  $('lore-empty').textContent = query || holder ? 'Nothing matches.' : 'Nothing recorded yet.';
  $('lore-list').replaceChildren(...rows.map(({ record, lines }) => {
    const row = element('li', '', 'npc-row lore-row');
    const text = element('div', '', 'npc-row-text');
    text.append(element('p', lines[0]));
    if (lines[1]) text.append(element('small', lines[1]));
    const edit = playerButton('Edit', () => fillLoreForm(kind, record), 'ghost small');
    row.append(text, edit);
    return row;
  }), ...(total > loreShown ? [element('li', 'Showing the newest ' + loreShown + ' of ' + total + '. Search to narrow it down.', 'hint')] : []));
}
function fillLoreForm(kind, record = null) {
  editingLore = { kind, id: record?.id ?? null };
  const refs = loreRefs();
  $('lore-fields').replaceChildren(...loreFields[kind].map(([name, label, type, extra]) => {
    const wrap = element('label', label);
    if (type === 'area' || ['text', 'notes'].includes(name) && type !== 'text') wrap.className = 'lore-wide';
    let input;
    if (type === 'area') { const max = loreLengths[kind + '.' + name] ?? 400; input = document.createElement('textarea'); input.rows = max > 1000 ? 6 : 2; input.maxLength = max; input.value = record?.[name] ?? ''; }
    else if (type === 'choice') { input = document.createElement('select'); fillSelect(input, extra(), record?.[name] ?? extra()[0][0]); }
    else if (type === 'ref') {
      // A second person field (towards, granted to) starts on someone else than the first.
      const fallback = extra ? '' : (['to', 'grantee'].includes(name) ? refs[1] ?? refs[0] : refs[0])?.[0];
      input = document.createElement('select'); fillSelect(input, [...(extra ? [['', 'Nobody / unknown']] : []), ...refs], record?.[name] ?? fallback);
    }
    else if (type === 'refs') {
      input = document.createElement('select'); input.multiple = true; fillSelect(input, refs, undefined);
      for (const item of input.options) item.selected = (record?.[name] ?? []).includes(item.value);
    } else { input = document.createElement('input'); input.maxLength = name === 'label' ? 60 : ['at','ended','due'].includes(name) ? 40 : 120; input.value = record?.[name] ?? ''; }
    input.dataset.field = name;
    input.dataset.type = type;
    wrap.append(input);
    return wrap;
  }));
  $('lore-knowers').hidden = kind !== 'facts' || !record;
  if (kind === 'facts' && record) renderKnowers(record.id);
  $('lore-delete').hidden = !record;
  $('lore-form').hidden = false;
  $('lore-feedback').textContent = '';
  $('lore-fields').querySelector('textarea, input, select')?.focus();
  $('lore-form').scrollIntoView?.({ block: 'nearest' });
}
function renderKnowers(factId) {
  const knowers = ChronicleLore.list(host, 'knowledge').filter(item => item.fact === factId);
  $('lore-knower-list').replaceChildren(...knowers.map(item => {
    const row = element('li', '');
    row.append(element('strong', loreName(item.holder)), element('span', ChronicleLore.stances[item.stance]));
    if (item.perspective) row.append(element('small', item.perspective));
    row.append(playerButton('Remove', () => { if (changeDesk(table => ChronicleLore.remove(table, 'knowledge', item.id), 'lore-feedback')) { renderKnowers(factId); renderLore(); } }, 'ghost small'));
    return row;
  }));
  fillSelect($('lore-knower-holder'), loreRefs(), $('lore-knower-holder').value || undefined);
  fillSelect($('lore-knower-stance'), Object.entries(ChronicleLore.stances), $('lore-knower-stance').value || 'knows');
}
function readLoreForm() {
  const draft = {};
  for (const input of $('lore-fields').querySelectorAll('[data-field]')) {
    draft[input.dataset.field] = input.dataset.type === 'refs' ? [...input.selectedOptions].map(item => item.value) : input.value;
  }
  if (Object.hasOwn(draft, 'owner') && !draft.owner) draft.owner = null;
  return draft;
}
$('st-lore').onclick = () => openLore();
$('lore-kind').onchange = () => { $('lore-form').hidden = true; editingLore = null; renderLore(); };
$('lore-holder').onchange = renderLore;
$('lore-search').oninput = renderLore;
$('lore-new').onclick = () => fillLoreForm($('lore-kind').value);
$('lore-cancel').onclick = () => { $('lore-form').hidden = true; editingLore = null; };
$('lore-form').onsubmit = event => {
  event.preventDefault();
  if (!editingLore) return;
  const { kind } = editingLore;
  let saved = null;
  const ok = changeDesk(table => {
    const result = ChronicleLore.save(table, kind, { ...readLoreForm(), ...(editingLore.id ? { id: editingLore.id } : {}) }, id());
    saved = result.record;
    return result.table;
  }, 'lore-feedback');
  if (!ok) return;
  const added = kind === 'facts' && !editingLore.id;
  renderLore();
  if (added) fillLoreForm(kind, saved); else { $('lore-form').hidden = true; editingLore = null; }
  $('lore-feedback').textContent = 'Saved.' + (added ? ' Now add who knows it.' : '');
};
$('lore-delete').onclick = () => {
  if (!editingLore?.id) return;
  const { kind, id: recordId } = editingLore;
  if (changeDesk(table => ChronicleLore.remove(table, kind, recordId), 'lore-feedback')) {
    $('lore-form').hidden = true; editingLore = null;
    $('lore-feedback').textContent = kind === 'facts' ? 'Fact deleted, with everyone’s knowledge of it.' : 'Deleted.';
    renderLore();
  }
};
$('lore-knower-add').onclick = () => {
  if (editingLore?.kind !== 'facts' || !editingLore.id) return;
  const factId = editingLore.id;
  if (changeDesk(table => ChronicleLore.save(table, 'knowledge', { holder: $('lore-knower-holder').value, fact: factId, stance: $('lore-knower-stance').value, perspective: $('lore-knower-view').value }, id()).table, 'lore-feedback')) {
    $('lore-knower-view').value = '';
    renderKnowers(factId);
    renderLore();
  }
};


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
      rollRequests.set(seat.id, {
        id: requestId, sheetId: sheet.id, revision: sheet.revision, attribute, ability, difficulty, audience: '', stakes,
        pool: ChronicleSheets.poolDice(pool), effectiveDifficulty: pool.difficulty, group: group.id
      });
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
    if (item.sheetId && supports(host, 'health')) tools.append(playerButton('Health', () => openHealth(item.sheetId), 'ghost small'));
    if (!item.sheetId && quickSystem()) {
      const rolls = playerButton('Rolls', () => { $('combat-dialog').close(); openQuickRolls(item.name); }, 'ghost small');
      rolls.setAttribute('aria-label', 'Quick rolls for ' + item.name);
      tools.append(rolls);
    }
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
// An NPC with an initiative value in their quick-roll stats (or V20 sheet) brings it along.
for (const [nameKey, ratingKey] of [['combat-npc-name', 'combat-npc-rating'], ['combat-add-name', 'combat-add-rating']]) $(nameKey).addEventListener('change', () => {
  const npc = host && quickSystem() === 'v20' ? ChronicleNpcs.find(host, $(nameKey).value) : null;
  const rating = npc ? ChronicleCombat.view(npc, 'v20').rows.find(row => row.id === 'initiative')?.value : null;
  if (Number.isInteger(rating)) $(ratingKey).value = String(rating);
});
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
  // An NPC's turn: their quick rolls are one click away.
  const current = state.order[state.turn];
  $('combat-bar-rolls').hidden = !(host && current && !current.sheetId && quickSystem());
  $('combat-bar-rolls').textContent = '⚔ ' + (current?.name ?? '');
  $('combat-bar-rolls').title = current ? 'Quick rolls for ' + current.name : '';
  $('combat-bar-rolls').onclick = () => { if (current) openQuickRolls(current.name); };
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
$('turn-signal-write').onclick = () => { clearTurnSignal(); focusComposer(); };

// Vitals: blood, willpower and health of your own character, always above the message box.
function vitalsSheet() {
  if (host) return sessionMode === 'local' && supports(host, 'resources') ? activeCharacter() : null;
  return guest?.sheet ?? null;
}
function renderVitals() {
  refreshVoiceReference();
  const box = $('vitals');
  const sheet = vitalsSheet();
  box.hidden = !sheet;
  if (!sheet) { box.replaceChildren(); return; }
  if (sheetSystem(sheet)) {
    box.replaceChildren(element('strong', sheet.name, 'vitals-name'), ...sheetSystem(sheet).sheets.vitals(sheet).map(item => {
      const cell = element('span', '', 'vitals-item');
      cell.append(element('small', item.label), element('span', item.value, 'vitals-value'));
      return cell;
    }));
    box.setAttribute('aria-label', sheet.name + '. Open the sheet');
    return;
  }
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
  $('recap-card-full').hidden = !(supports(host, 'storyteller') && sessionMode === 'local');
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
  if (phoneLayout?.matches && $('table').hasAttribute('data-voice')) {
    $('table-more').hidePopover?.();
    $('voice-log').onclick();
  }
  journalFilter = ChronicleTools.filters.includes($('journal-filter').value) ? $('journal-filter').value : 'all';
  // Players' view also hides the Storyteller tools, so the table looks as it does from a player's seat.
  $('table').toggleAttribute('data-player-view', journalFilter === 'player');
  applyJournalFilter();
  groupEvents();
};

// End of session: what happened, experience per character, and a summary in the journal.
function summaryCard(summary) {
  const card = element('article', '', 'session-card');
  const banner = element('div', '', 'session-banner');
  banner.append($('summary-sky').content.cloneNode(true), element('h3', 'Session summary'));
  card.append(banner);
  if (summary.Rolls) {
    const stats = element('div', '', 'session-rolls');
    const bar = element('div', '', 'session-bar');
    bar.setAttribute('aria-hidden', 'true');
    const labels = [summary.Rolls[0] === 1 ? 'Roll' : 'Rolls', 'Successful', 'Failed', 'Botched'];
    summary.Rolls.forEach((value, i) => {
      const metric = element('div', '');
      metric.append(element('strong', String(value)), element('span', labels[i]));
      stats.append(metric);
      if (i) {
        const segment = element('span', '');
        segment.style.flexGrow = String(value);
        bar.append(segment);
      }
    });
    stats.append(bar);
    card.append(stats);
  }
  const row = (title, path, style = '') => {
    const block = element('div', '', 'session-row ' + style);
    const label = element('div', '', 'session-label');
    const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    icon.append(svg('path', { d: path }));
    label.append(icon, element('span', title));
    const value = element('div', '', 'session-value');
    block.append(label, value);
    card.append(block);
    return value;
  };
  if (summary.Scenes) row('Scenes', 'M3 5h18v14H3zM3 10h18M8 5l-3 5m10-5-3 5m9-5-3 5').textContent = summary.Scenes;
  if (summary.Wounds) row('Wounds', 'M2 12h5l3-9 4 18 3-9h5').textContent = summary.Wounds;
  if (summary.Phone) row('Phone', 'M6 4q0-2 2-2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2zM10 18h4').textContent =
    summary.Phone.replace(/^1 texts\b/u, '1 text').replace(/\b1 calls\b/u, '1 call').replace(/\.$/u, '').replace(', ', '  ·  ');
  if (summary.Experience) {
    const awards = row('Experience', 'M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z', 'session-xp');
    for (const { name, points } of summary.Experience) {
      const award = element('div', '');
      award.append(element('span', name), element('strong', '+' + points + ' XP'));
      awards.append(award);
    }
  }
  if (summary['Open threads']) row('Open threads', 'M6 3h12v18l-6-5-6 5z', 'session-threads').textContent = summary['Open threads'];
  return card;
}

let summaryAwards = [];
let summaryPreview = null;
function summarySheets() {
  if (sessionMode === 'local') return tableSheets();
  const seated = new Set(host.seats.filter(seat => !seat.banned).map(seat => seat.sheetId));
  return tableSheets().filter(sheet => seated.has(sheet.id));
}
function openSummary() {
  if (!host) return;
  summaryPreview = ChronicleTools.sessionSummary(host);
  const { entries, since, actors } = summaryPreview;
  $('summary-since').textContent = entries + (entries === 1 ? ' entry' : ' entries') +
    (since ? ' since ' + shortDate(since) : ' since the chronicle began') + (actors.length ? ' · ' + actors.join(', ') : '');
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
  $('summary-apply-xp').disabled = !supports(host, 'experience');
  $('summary-threads').value = '';
  $('summary-feedback').textContent = '';
  renderSummaryTotals();
  if (!$('summary-dialog').open) $('summary-dialog').showModal();
}
const awardPoints = award => award.inputs.filter(input => input.checked).length;
const selectedAwards = () => summaryAwards.map(award => ({ sheetId: award.sheetId, name: award.name, points: awardPoints(award) }));
function renderSummaryTotals() {
  for (const award of summaryAwards) award.total.textContent = awardPoints(award) + ' XP';
  if (!summaryPreview) return;
  const text = ChronicleTools.summaryText(summaryPreview, selectedAwards(), $('summary-threads').value);
  const parsed = ChronicleTools.readSummary(text);
  $('summary-facts').replaceChildren(parsed ? summaryCard(parsed) : proseParagraph(text));
}
$('summary-threads').oninput = renderSummaryTotals;
$('summary-post').onclick = () => {
  try {
    if (sessionMode === 'local' && ChronicleTurns.active(host)) throw Error('Resolve the open turn first.');
    const awards = selectedAwards();
    const text = ChronicleTools.summaryText(ChronicleTools.sessionSummary(host), awards, $('summary-threads').value);
    if ($('summary-apply-xp').checked && supports(host, 'experience')) {
      for (const award of awards) {
        const sheet = tableSheets().find(item => item.id === award.sheetId);
        if (sheet && award.points) saveHostSheet(sheet.id, { ...ChronicleSheets.experience.award(sheet, award.points), joinable: sheet.joinable });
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
let previewPeer = null;
function closeMockView() {
  previewPeer?.viewPort?.close();
  if (previewPeer) previewPeer.viewPort = null;
  previewPeer = null;
  $('mock-preview').hidden = true;
  $('mock-screen').replaceChildren();
}
// Only an embedded dev client receives a local port. Normal guests use the existing transports.
function connectMockGuest(port, table, name) {
  if (!embeddedMock || host || guest) return;
  const peer = { previewPort: port };
  guest = { table, name, peer, admitted: false, pending: read('pending:' + table) };
  peers.add(peer);
  showTable('Player view', 'Connecting to the dev table', false);
  $('leave').hidden = true;
  $('audience').replaceChildren();
  option($('audience'), '', 'Everyone');
  option($('audience'), 'private', 'Storyteller only');
  markAudience();
  port.onmessage = ({ data }) => {
    if (peer.closed || guest?.peer !== peer) return;
    try { receiveGuest(peer, data); } catch (error) { status(error.message); }
  };
}
function attachMockView(peer, port) {
  const seat = host?.seats.find(item => item.id === peer.seat && !item.banned);
  if (!seat || peer.closed || peer.closing || !mockPlayers.has(peer)) { port.close(); return; }
  peer.viewPort?.close();
  peer.viewPort = port;
  port.onmessage = ({ data }) => {
    if (peer.viewPort === port && mockPlayers.has(peer) && !peer.closed) mockAct(peer, data);
  };
  sendGuestSnapshot(peer, seat, false, true);
  if (peer.call) send(peer, { type: 'call', call: peer.call });
}
function openMockView(peer) {
  closeMockView();
  if (!peer || peer.closed || !mockPlayers.has(peer)) return;
  previewPeer = peer;
  const seats = $('mock-seat');
  seats.replaceChildren();
  for (const player of mockPlayers) {
    const seat = host.seats.find(item => item.id === player.seat && !item.banned);
    if (seat && !player.closed) option(seats, seat.id, seat.character);
  }
  seats.value = peer.seat;
  const frame = document.createElement('iframe');
  frame.title = 'Player view';
  frame.onload = () => {
    if (previewPeer !== peer || !frame.isConnected) return;
    try {
      const channel = new MessageChannel();
      frame.contentWindow.connectMockGuest(channel.port2, host.id + '-' + peer.seat, seats.selectedOptions[0].textContent);
      attachMockView(peer, channel.port1);
    } catch (error) { closeMockView(); status('Player view unavailable: ' + error.message); }
  };
  frame.src = location.pathname + '?dev-player=1#dev-player';
  $('mock-preview').hidden = false;
  $('mock-screen').replaceChildren(frame);
}
$('mock-seat').onchange = () => openMockView([...mockPlayers].find(peer => peer.seat === $('mock-seat').value));
$('mock-size').onchange = () => { $('mock-preview').dataset.size = $('mock-size').value; };
$('mock-return').onclick = closeMockView;
$('mock-reopen').onclick = () => {
  $('mock-panel').hidden = false;
  $('mock-reopen').hidden = true;
  renderMockPanel();
};
$('mock-require-phone').onchange = () => {
  if (mockPlayers.size) tableOption('requirePhone', $('mock-require-phone').checked);
};
function toggleMockDevice(owner) {
  if (!mockPlayers.size) return;
  changeWorld(table => {
    const items = World.itemsOf(table, owner);
    const linked = items.filter(item => item.phone);
    if (linked.length) return linked.reduce((next, item) => World.updateItem(next, item.id, { phone: false }), table);
    const existing = items.find(item => item.name === 'Dev phone');
    const device = existing?.id ?? id();
    const next = existing ? table : World.addItem(table, { owner, name: 'Dev phone', qty: 1 }, device);
    return World.updateItem(next, device, { phone: true });
  });
  renderMockPanel();
}
function mockTable() {
  const sheet = (draft, extra = {}) => ({ ...normalizeSheet(draft), id: id(), revision: 1, joinable: true, ...extra });
  const ana = sheet({
    name: 'Ana Kovač', kind: 'mortal', concept: 'Night-shift nursing student', humanity: 7, health: 'Uninjured', resources: { willpower: 5, willpowerMax: 5 },
    attributes: { Strength: 2, Dexterity: 2, Stamina: 2, Charisma: 2, Manipulation: 2, Appearance: 2, Perception: 3, Intelligence: 3, Wits: 2 }, abilities: { Medicine: 3, Alertness: 2, Empathy: 2, Drive: 1 }
  });
  const ben = sheet({
    name: 'Ben Ruiz', clan: 'Brujah', generation: 12, concept: 'Bouncer with a grudge', humanity: 6, damage: { bashing: 2 }, resources: { blood: 8, bloodMax: 11, willpower: 4, willpowerMax: 4 },
    attributes: { Strength: 3, Dexterity: 3, Stamina: 3, Charisma: 2, Manipulation: 2, Appearance: 2, Perception: 2, Intelligence: 2, Wits: 3 }, abilities: { Brawl: 3, Intimidation: 2, Streetwise: 2, Athletics: 2 }
  });
  const cleo = sheet({
    name: 'Cleo Hart', clan: 'Toreador', generation: 11, concept: 'Gallery owner', humanity: 7, damage: { lethal: 1, aggravated: 1 }, resources: { blood: 10, bloodMax: 12, willpower: 6, willpowerMax: 6 },
    attributes: { Strength: 1, Dexterity: 3, Stamina: 2, Charisma: 3, Manipulation: 3, Appearance: 4, Perception: 3, Intelligence: 2, Wits: 2 }, abilities: { Expression: 3, Etiquette: 3, Subterfuge: 2, Empathy: 2 }
  });
  const sheets = [ana, ben, cleo];
  const seats = sheets.map((item, n) => ({ id: id(), token: id(), name: 'Mock player ' + (n + 1), character: item.name, sheetId: item.id }));
  let table = {
    id: id(), title: 'Mock co-op table', rules: 'v20@1', sheets, seats, entries: [{
      id: id(), kind: 'narration', style: 'scene', author: 'Storyteller', audience: '', at: Date.now(),
      text: 'Development table. Three mock players sit here; act as them in the Mock players panel. Try Health, Phone, calls and roll requests.'
    }]
  };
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
    const peer = {
      mock: true, features: true, xp: true, presence: true, stage: true, castMap: true, layout: true, editMessages: true, portraits: true, characterReset: false, closed: false, closing: false, relayId: 'mock-' + seat.id,
      log: [], check: null, call: null, sheet: null
    };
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
  closeMockView();
  $('mock-reopen').hidden = true;
  mockPhoneSeat = null;
  for (const peer of mockPlayers) { peer.closed = true; peers.delete(peer); }
  mockPlayers.clear();
  $('mock-panel').hidden = true;
}
// What a mock player's screen would get from the Storyteller.
function mockReceive(peer, packet) {
  peer.viewPort?.postMessage(packet);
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
  $('mock-require-phone').checked = Boolean(host?.world?.requirePhone);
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
    tools.append(playerButton('Player view', () => openMockView(peer), 'small'),
      playerButton('Phone', () => openMockPhone(peer), 'ghost small'));
    if (sheet) {
      const linked = World.itemsOf(host, sheet.id).some(item => item.phone);
      tools.append(playerButton(linked ? 'Unlink phone' : 'Link phone', () => toggleMockDevice(sheet.id), 'ghost small'));
    }
    if (peer.call?.state === 'ringing' && !peer.call.outgoing) tools.append(playerButton('Answer ' + peer.call.name, () => mockAct(peer, { type: 'call-answer', id: peer.call.id, accept: true }), 'small'),
      playerButton('Decline', () => mockAct(peer, { type: 'call-answer', id: peer.call.id, accept: false }), 'ghost small'));
    if (peer.call?.state === 'active' || peer.call?.outgoing) tools.append(playerButton('Hang up', () => mockAct(peer, { type: 'call-end', id: peer.call.id }), 'ghost small'));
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
$('mock-close').onclick = () => { $('mock-panel').hidden = true; $('mock-reopen').hidden = false; };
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
      void runStoryteller(null, { source: draft.proposal.source, query: draft.proposal.query });
    } else if (draft.proposal.kind === 'roll') {
      localTurnRoll(draft.proposal);
      $('storyteller-status').textContent = 'Roll saved. Waiting for the consequence...';
      void runStoryteller();
    }
  } catch (error) { $('storyteller-status').textContent = error.message; }
};


let gmReview = null;
// Swipes: ask for another version of the latest Storyteller reply, then flip between the versions.
let swipeRun = null;
function swipeBar(entryId, versions, live) {
  const bar = element('div', '', 'swipe-bar');
  const count = versions?.texts.length ?? 1, index = versions?.index ?? 0;
  if (count > 1) {
    const back = playerButton('\u2039', () => pickSwipe(entryId, index - 1), 'ghost');
    back.setAttribute('aria-label', 'Previous version');
    back.disabled = !live || index === 0;
    const forward = playerButton('\u203a', () => pickSwipe(entryId, index + 1), 'ghost');
    forward.setAttribute('aria-label', 'Next version');
    forward.disabled = !live || index === count - 1;
    bar.append(back, element('span', (index + 1) + ' / ' + count, 'swipe-count'), forward);
  }
  if (live) {
    const again = playerButton('\u21bb', () => swipeReply(entryId), 'ghost swipe-again');
    again.setAttribute('aria-label', 'Ask the Storyteller for another version');
    again.title = 'Another version (same outcome; rolls and resources stay)';
    again.disabled = Boolean(swipeRun || aiRun || gmRun) || count >= ChronicleTurns.swipeLimit;
    bar.append(again);
  }
  return bar;
}
function pickSwipe(entryId, index) {
  if (!host || sessionMode !== 'local' || swipeRun) return;
  try {
    const next = ChronicleTurns.pickSwipe(host, entryId, index, Date.now());
    setHost(next.table);
    replaceJournalEntry(next.entry);
  } catch (error) { $('storyteller-status').textContent = error.message; }
}
async function swipeReply(entryId) {
  const config = currentAI();
  if (!host || sessionMode !== 'local' || swipeRun || aiRun || gmRun) return;
  if (!config?.model) return $('storyteller-settings').onclick();
  const table = host;
  if (!ChronicleTurns.canSwipe(table, entryId)) return;
  const turn = ChronicleTurns.gmTurn(table, entryId);
  const action = table.entries.find(row => row.id === turn.actionId);
  const receipt = table.entries.find(row => row.id === turn.rollId)?.receipt;
  const character = tableSheets().find(sheet => sheet.id === turn.actorId);
  const run = new AbortController();
  swipeRun = run;
  const timeout = setTimeout(() => run.abort(), config.agent === true ? 420000 : 180000);
  replaceJournalEntry(table.entries.find(row => row.id === entryId));
  $('storyteller-status').textContent = 'The Storyteller is writing another version…';
  try {
    const proposal = await ChronicleStoryteller.requestProposal({
      narration: ChronicleStoryteller.normalizeNarration(config.narration), endpoint: config.endpoint, provider: config.provider, model: config.model,
      action: action.text, character, receipt, signal: run.signal, variantOf: ChronicleTurns.swipes(table, entryId).texts,
      sceneNotes: ChronicleTurns.sceneNotes(table), world: ChronicleWorld.storytellerView(table, turn.actorId), portraits: ChroniclePortraits.storytellerView(table.portraits),
      npcs: ChronicleNpcs.storytellerView(table, Array.isArray(table.sceneNpcs) ? table.sceneNpcs : []), lore: loreForTurn(table, turn.actorId, action.text),
      profile: config.profiles?.[modelProfileKey(config.endpoint ?? defaultStorytellerEndpoint(config.provider), config.model, config.provider)], systemPrompt: config.prompts?.[table.id],
      compaction: contextSettings(config), agent: config.agent === true, knowledge: agentKnowledge(table, turn.actorId),
      lorebook: config.lorebooks?.[table.id], authorsNote: config.notes?.[table.id],
      entries: ChronicleTurns.visible(table).filter(row => row.turnId !== turn.id && ChronicleTurns.shared(row))
    });
    if (swipeRun !== run) return;
    if (host !== table) throw Error('The table changed while the Storyteller was writing. Nothing was replaced.');
    const next = ChronicleTurns.addSwipe(table, entryId, proposal.text, Date.now());
    setHost(next.table);
    $('storyteller-status').textContent = 'New version saved. Rolls, resources and bookkeeping are unchanged.';
  } catch (error) {
    if (swipeRun === run) $('storyteller-status').textContent = run.signal.aborted ? 'The Storyteller took too long. The reply was kept.' : error.message;
  } finally {
    clearTimeout(timeout);
    if (swipeRun === run) {
      swipeRun = null;
      const entry = host?.entries.find(row => row.id === entryId);
      if (entry) replaceJournalEntry(entry);
    }
  }
}

let gmRun = null;
function openGmFlag(entryId) {
  const turn = ChronicleTurns.gmTurn(host, entryId);
  if (!turn || sessionMode !== 'local' || $('gm-flag-dialog').open) return;
  gmReview = { tableId: host.id, entryId };
  $('gm-flag-category').value = turn.gmFlag?.category ?? 'rules';
  $('gm-flag-note').value = turn.gmFlag?.note ?? '';
  const revise = Boolean(currentAI()?.model && !aiRun && ChronicleTurns.canCorrect(host, entryId));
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
$('gm-flag-form').addEventListener('submit', async event => {
  event.preventDefault();
  const review = gmReview;
  if (gmRun || !review || host?.id !== review.tableId) return;
  const feedback = $('gm-flag-status');
  const { entryId } = review;
  let run, timeout;
  try {
    setHost(ChronicleTurns.flagGm(host, entryId, $('gm-flag-category').value, $('gm-flag-note').value, Date.now()));
    const table = host;
    const turn = ChronicleTurns.gmTurn(table, entryId);
    const prior = table.entries.find(row => row.id === entryId);
    replaceJournalEntry(prior);
    const config = currentAI();
    if (!config?.model || aiRun || !ChronicleTurns.canCorrect(table, entryId)) {
      feedback.textContent = 'Flag saved. The journal and rolls were not changed.';
      return;
    }
    run = new AbortController();
    gmRun = run;
    timeout = setTimeout(() => run.abort(), 180000);
    $('gm-flag-submit').disabled = true;
    feedback.textContent = 'Flag saved. The Storyteller is revisiting the reply...';
    const action = table.entries.find(row => row.id === turn.actionId);
    const receipt = table.entries.find(row => row.id === turn.rollId)?.receipt;
    const scenario = table.scenarioId ? await scenarioGuide(table) : null;
    const guide = scenario?.guide;
    if (gmRun !== run || gmReview !== review || host !== table) return;
    const query = [action.text, turn.gmFlag.note, prior.text].filter(Boolean).join(' ');
    const canon = table.canon ? ChronicleCanon.lookup(ChronicleCanon.validate(table.canon), query, { forModel: true }) : null;
    const checkpoint = table.canonCheckpoint?.commit === (canon?.commit ?? null) ? table.canonCheckpoint : null;
    const proposal = await ChronicleStoryteller.requestProposal({
      endpoint: config.endpoint, provider: config.provider, model: config.model, action: action.text,
      narration: ChronicleStoryteller.normalizeNarration(config.narration),
      character: tableSheets().find(sheet => sheet.id === turn.actorId), canon, checkpoint, receipt, signal: run.signal,
      correction: { category: turn.gmFlag.category, note: turn.gmFlag.note, previous: prior.text },
      archiveScene: ArchiveScene.context(table, turn.id), sceneState: SceneLog.state(table),
      profile: config.profiles?.[modelProfileKey(config.endpoint ?? defaultStorytellerEndpoint(config.provider), config.model, config.provider)],
      systemPrompt: config.prompts?.[table.id], scenarioGuide: guide, scenarioId: scenario?.scenarioId, responseLanguage: scenario?.language,
      ...(guide ? { historyLimit: 36 } : {}),
      compaction: contextSettings(config),
      onContext: report => {
        if (gmRun === run && gmReview === review && host === table) { aiContextReport = { table: table.id, report }; renderContextMeter(); }
      },
      entries: ChronicleTurns.visible(table).filter(row => row.turnId !== turn.id && ChronicleTurns.shared(row))
    });
    if (gmRun !== run || gmReview !== review || !$('gm-flag-dialog').open) return;
    if (host !== table) throw Error('The table changed while the GM was reviewing. The original reply was kept.');
    const next = ChronicleTurns.correctGm(table, entryId, proposal.text, Date.now(), ChronicleCanon.evidence(canon, proposal.sourceIds));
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

// Opposed and extended rolls (src/v20-mechanics.js): the own roll goes first, then the opponent's or the task's record.
function renderRollContest(available) {
  $('roll-contest').hidden = !available;
  if (!available) return;
  const kind = $('roll-contest-kind').value;
  $('roll-opposed-fields').hidden = kind !== 'opposed';
  $('roll-extended-fields').hidden = kind !== 'extended';
  if (kind !== 'extended') return;
  const picker = $('roll-project');
  const chosen = picker.value;
  const open = V20Mechanics.activeProjects(host.entries);
  picker.replaceChildren(new Option('New task…', ''), ...open.map(project => new Option(project.name + ' (' + project.progress + ' of ' + project.target + ')', project.id)));
  picker.value = open.some(project => project.id === chosen) ? chosen : '';
  $('roll-project-name-field').hidden = $('roll-project-target-field').hidden = Boolean(picker.value);
}
function readRollContest() {
  if ($('roll-contest').hidden) return null;
  const kind = $('roll-contest-kind').value;
  if (kind === 'opposed') {
    const opponent = { name: clean($('roll-opp-name').value, 48), pool: $('roll-opp-pool').valueAsNumber, difficulty: $('roll-opp-difficulty').valueAsNumber };
    if (!opponent.name) throw Error('Name the opponent.');
    if (!Number.isInteger(opponent.pool) || opponent.pool < 1 || opponent.pool > 20) throw Error('Give the opponent 1 to 20 dice.');
    if (!Number.isInteger(opponent.difficulty) || opponent.difficulty < 2 || opponent.difficulty > 10) throw Error('The opponent needs a difficulty from 2 to 10.');
    return { kind, opponent };
  }
  if (kind === 'extended') {
    const known = $('roll-project').value;
    if (known) return { kind, project: { id: known } };
    const project = { id: id(), name: clean($('roll-project-name').value, 80), target: $('roll-project-target').valueAsNumber };
    if (!project.name) throw Error('Name the extended task.');
    if (!Number.isInteger(project.target) || project.target < 1 || project.target > 100) throw Error('Set how many successes the task needs (1 to 100).');
    return { kind, project };
  }
  return null;
}
function settleRollContest(contest, rollId, receipt, ownName, audience) {
  if (contest.kind === 'opposed') {
    const { receipt: opposed, text } = V20Mechanics.contest({ requestId: id(), againstId: rollId, ownName, own: receipt.result, opponent: contest.opponent });
    commit({ id: opposed.requestId, kind: 'roll', author: 'Storyteller', text, audience, receipt: opposed });
  } else {
    const { receipt: step, text } = V20Mechanics.extend(host.entries, { requestId: id(), rollId, result: receipt.result, project: contest.project });
    commit({ id: step.requestId, kind: 'system', author: 'Storyteller', text, audience, receipt: step });
    if (step.status !== 'active') $('roll-project').value = '';
    $('roll-project-name').value = '';
  }
}
$('roll-contest-kind').addEventListener('change', () => renderRollContest(true));
$('roll-project').addEventListener('change', () => renderRollContest(true));

$('roll').addEventListener('submit', event => {
  event.preventDefault();
  if (!host || !$('mechanics').open) return;
  if ($('roll-target').value) { requestRoll(); return; }
  if ($('roll-button').disabled) return;
  $('roll-error').textContent = '';
  try {
    const rules = rulesets[host.rules];
    const values = rollValues();
    if (isV20(host)) {
      const sheet = selectedSheet();
      const args = [values, clean($('stakes').value, 80), $('audience').value];
      if (sessionMode === 'local' && ChronicleTurns.active(host)) localTurnRoll({
        ...values, stakes: args[1],
        specialty: !$('roll').elements.namedItem('specialty').disabled && values.specialty === true,
        willpower: !$('roll-willpower').disabled && $('roll-willpower').checked === true
      });
      else {
        const contest = readRollContest();
        const rollId = id();
        const receipt = sheet ? executeSheetV20Roll(rollId, sheet.id, ...args, { willpower: !$('roll-willpower').disabled && $('roll-willpower').checked === true }) : executeManualV20Roll(rollId, ...args);
        if (sheet) afterWillpowerChange();
        if (contest) settleRollContest(contest, rollId, receipt, sheet?.name || 'The roller', args[2]);
      }
    } else {
      const outcome = rules.roll(values);
      const heading = clean($('stakes').value, 80) || 'Dice roll';
      commit({ id: id(), kind: 'roll', author: 'Storyteller', text: heading + '\n' + outcome, audience: $('audience').value });
    }
    $('stakes').value = '';
    showDice(false);
    focusComposer();
  } catch (error) { $('roll-error').textContent = error.message; }
});
$('roll').addEventListener('input', event => { if (event.target === $('roll-check')) return; $('roll-error').textContent = ''; updateRoll(); });

$('roll-check').addEventListener('change', () => applyCheck($('roll-check').value));
function refreshRollTargets(selection = "") {
  const picker = $("roll-target");
  picker.replaceChildren();
  option(picker, "", "Roll yourself");
  if (sessionMode === "coop" && supports(host, 'checks') && groupSeats().length > 1) option(picker, "group", "Several players at once");
  if (sessionMode === "coop" && supports(host, 'checks')) {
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
      const { attribute, ability, difficulty } = rollValues();
      const audience = $("audience").value;
      if (audience && audience !== seat.id && roomOf(seat.id)?.id !== audience) throw Error("A private roll must use this player as its audience.");
      const pool = derivePool(sheet, attribute, ability, difficulty);
      rollRequests.set(seat.id, {
        id: id(), sheetId: sheet.id, revision: sheet.revision, attribute, ability, difficulty, audience,
        stakes: clean($("stakes").value, 80), pool: ChronicleSheets.poolDice(pool), effectiveDifficulty: pool.difficulty
      });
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
  if (check.audience && check.audience !== seat.id && roomOf(seat.id)?.id !== check.audience) {
    rollRequests.delete(seat.id);
    throw Error('Room changed. Request the roll again.');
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
  refreshVoiceReference();
  if (host) return;
  $('tool-dice').hidden = !(guest?.admitted && guest.freeRoll && guest.sheet);
  refreshMobileTabs();
  if ($('player-roll-dialog').open && $('tool-dice').hidden) $('player-roll-dialog').close();
}
function openPlayerRoll(attribute = '', ability = '') {
  const sheet = guest?.sheet;
  if (!sheet || !guest.freeRoll) return;
  if (sheetSystem(sheet) && systemUI()?.openRoll) { systemUI().openRoll(sheet); return; }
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
    $('player-roll-pool').textContent = ChronicleSheets.poolDice(pool) + ' dice' + (pool.wound ? ' (' + pool.woundLabel + ' ' + pool.wound + ')' : '') + ' · Difficulty ' + pool.difficulty;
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
    send(guest.peer, {
      type: 'free-roll', id: rollId, ...values, stakes: clean($('player-roll-stakes').value, 80),
      ...(!$('player-roll-wp-row').hidden && $('player-roll-willpower').checked ? { willpower: true } : {})
    });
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
// A roll on a sheet of a system with its own sheets (D&D 5e). The Storyteller's table draws the dice; a retry with
// the same id returns the saved entry instead of rolling again.
function executeSystemRoll(requestId, sheetId, request, stakes = '', audience = '') {
  if (!host || !validId(requestId)) throw Error('Invalid roll.');
  const existing = host.entries.find(entry => entry.id === requestId);
  if (existing) return existing;
  const sheet = tableSheets().find(item => item.id === sheetId);
  const system = sheetSystem(sheet);
  if (!system) throw Error('Choose a character before you roll.');
  checkAudience(audience);
  const asked = Object.fromEntries(Object.entries(request).filter(([key, value]) => ['kind', 'skill', 'ability', 'attack', 'damage', 'mode', 'dc', 'bonus', 'critical'].includes(key) &&
    ['string', 'number', 'boolean'].includes(typeof value)).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 40) : value]));
  const result = system.sheets.roll(sheet, asked);
  const receipt = Object.freeze({
    type: system.receipts[0], requestId, rng: 'Web Crypto getRandomValues', request: Object.freeze(asked),
    character: Object.freeze({ id: sheet.id, name: sheet.name, revision: sheet.revision }), result: Object.freeze(result)
  });
  const text = [sheet.name, result.label, stakes].filter(Boolean).join(': ') + '\n' + system.sheets.format(result);
  const entry = { id: requestId, kind: 'roll', author: 'Storyteller', text, audience, receipt };
  commit(entry);
  return entry;
}
// The Storyteller changes a sheet of a system with its own sheets (hit points, a rest, a level).
function changeSystemSheet(sheetId, change) {
  const sheet = tableSheets().find(item => item.id === sheetId);
  if (!host || !sheetSystem(sheet)) throw Error('That character sheet no longer exists.');
  const saved = saveHostSheet(sheet.id, { ...change(sheet), joinable: sheet.joinable, player: sheet.player });
  renderCharacterRoster();
  refreshActiveCharacter();
  renderVitals();
  return saved;
}
function freeRoll(peer, packet) {
  if (!isV20(host)) throw Error('This table does not use V20 sheets.');
  if (!validId(packet.id) || typeof packet.attribute !== 'string' || typeof packet.ability !== 'string') throw Error('Invalid roll.');
  const seat = host.seats.find(item => item.id === peer.seat && !item.banned);
  const sheet = seatSheet(seat);
  if (!seat || !sheet) throw Error('Choose a character before you roll.');
  const values = { attribute: packet.attribute, ability: packet.ability, difficulty: packet.difficulty };
  executeSheetV20Roll(packet.id, sheet.id, values, clean(packet.stakes ?? '', 80), roomOf(seat.id)?.id ?? '', { willpower: packet.willpower === true });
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
  ruleLookup = controller;
  box.replaceChildren(element('p', 'Searching the local V20 book…', 'hint'));
  try {
    const hits = await ChronicleStoryteller.research({ source: 'rules', query: $('rules-query').value.trim(), signal: controller.signal });
    if (ruleLookup !== controller) return;
    box.replaceChildren();
    if (!hits.length) box.append(element('p', 'No local passage found. Try the exact name of the rule.', 'hint'));
    for (const hit of hits) {
      const row = element('article', '', 'rule-reference');
      row.append(element('h3', hit.title), element('p', hit.snippet));
      box.append(row);
    }
  } catch (error) {
    if (ruleLookup === controller) box.replaceChildren(element('p', error.message, 'hint'));
  } finally { if (ruleLookup === controller) ruleLookup = null; }
};
$('rules-dialog').addEventListener('close', () => { ruleLookup?.abort(); ruleLookup = null; });
$('close-rules').onclick = () => $('rules-dialog').close();
$('local-transcript').onclick = $('table-transcript').onclick = () => {
  if (!host) return;
  const transcript = new Blob([ChronicleTurns.publicTranscript(host)], { type: 'text/plain;charset=utf-8' });
  downloadFile(transcript, 'ChronicleDesk-transcript-' + host.id + '.txt');
  status('Public transcript downloaded. Private entries are not included.');
};
// Connection details log UI: the sidebar shows the latest events, the Storyteller gets a full manager with bans.
let connectionsView = null;
const netTime = at => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function currentNetLog() {
  if (guest?.peer?.netLog) return guest.peer.netLog;
  return connectionLogs.filter(log => log.transport !== 'Metered signaling').at(-1) ?? connectionLogs.at(-1);
}
function renderConnectionLogs() {
  const log = currentNetLog();
  const events = log ? log.events.slice(-12).reverse() : [];
  $('net-events').replaceChildren(...events.map(event => {
    const row = element('li', '');
    row.dataset.kind = event.kind;
    row.append(element('time', netTime(event.at)), element('span', event.text + (event.repeat ? ` (×${event.repeat})` : '')));
    return row;
  }));
  $('net-events-empty').hidden = events.length > 0;
  $('net-manage').hidden = !host || sessionMode === 'local';
  if ($('connections-dialog').open) renderConnectionsDialog();
}
function connectionRow(title, details, buttons) {
  const row = element('li', '', 'connection-row');
  const text = element('div', '');
  text.append(element('strong', title));
  for (const line of details.filter(Boolean)) text.append(element('small', line));
  const actions = element('div', '', 'button-row');
  actions.append(...buttons.filter(Boolean));
  row.append(text, actions);
  return row;
}
function showLogButton(log) {
  if (!log) return null;
  const button = playerButton(connectionsView === log.id ? 'Showing log' : 'Show log', () => {
    connectionsView = log.id;
    renderConnectionsDialog();
    $('connections-log').focus();
  }, 'ghost small');
  button.setAttribute('aria-pressed', String(connectionsView === log.id));
  return button;
}
function seatConnectionDetails(seat, peer, log, count) {
  const state = peer ? (peer.pc?.connectionState === 'disconnected' ? 'reconnecting' : peer.relay ? 'connected through the relay server' : 'connected') : 'not connected';
  return [
    seat.name + ' · ' + state + (peer?.pc ? ` · ICE ${peer.pc.iceConnectionState}` : ''),
    log?.route ? 'Route: ' + log.route + (Number.isFinite(log.rtt) ? ` · ${log.rtt} ms` : '') : log ? 'No route chosen yet.' : 'No connection recorded since this page loaded.',
    log?.lastError ? 'Last error: ' + log.lastError : '',
    count > 1 ? count + ' connections this session' : '',
    log?.remote ? 'Player log received at ' + netTime(log.remoteAt) : ''
  ];
}
function renderConnectionsDialog() {
  if (!host) return;
  const logsFor = seatId => connectionLogs.filter(log => log.seat === seatId);
  const seats = host.seats.filter(seat => !seat.banned);
  $('connections-seats').replaceChildren(...seats.map(seat => {
    const peer = connectedSeat(seat.id);
    const logs = logsFor(seat.id);
    const log = peer?.netLog ?? logs.at(-1);
    const ask = peer && !peer.relay && peer.netlog ? playerButton('Ask for player log', () => {
      send(peer, { type: 'netlog-request' });
      $('connections-feedback').textContent = 'Asked ' + seat.name + ' for their side of the log.';
    }, 'ghost small') : null;
    if (ask && log) ask.title = "Shows the player's own view next to yours";
    return connectionRow(seat.character, seatConnectionDetails(seat, peer, log, logs.length), [
      showLogButton(log), ask,
      peer ? playerButton('Kick', () => reviewModeration(seat, 'kick'), 'ghost small') : null,
      playerButton('Ban', () => reviewModeration(seat, 'ban'), 'danger small')
    ]);
  }));
  $('connections-seats-empty').hidden = seats.length > 0;
  const banned = host.seats.filter(seat => seat.banned);
  $('connections-bans').replaceChildren(...banned.map(seat => connectionRow(seat.character, [seat.name + ' · banned'], [
    showLogButton(logsFor(seat.id).at(-1)),
    playerButton('Lift ban', () => {
      try { moderateSeat(seat.id, 'unban'); renderConnectionsDialog(); }
      catch (error) { $('connections-feedback').textContent = error.message; }
    }),
    playerButton('Remove seat', () => reviewModeration(seat, 'remove'), 'ghost small')
  ])));
  $('connections-bans-empty').hidden = banned.length > 0;
  const seatIds = new Set(host.seats.map(seat => seat.id));
  const other = connectionLogs.filter(log => !seatIds.has(log.seat)).reverse();
  $('connections-other').replaceChildren(...other.map(log => connectionRow(log.label || (log.transport === 'Metered signaling' ? 'Metered signaling' : 'Connection attempt'), [
    `Started ${netTime(log.startedAt)}${log.endedAt ? ', ended ' + netTime(log.endedAt) : ''} · ${ChronicleNetLog.status(log)}`,
    log.lastError ? 'Last error: ' + log.lastError : ''
  ], [showLogButton(log)])));
  $('connections-other-empty').hidden = other.length > 0;
  const shown = connectionLogs.find(log => log.id === connectionsView);
  $('connections-export-one').disabled = !shown;
  $('connections-log-title').textContent = shown ? 'Log · ' + (shown.label || 'connection') : 'Log';
  $('connections-log').textContent = shown ? netLogSections([shown]).map(section => ChronicleNetLog.formatLog(section.log, section.heading)).join('\n\n')
    : 'Choose Show log on a player or connection.';
}
function netLogSections(logs) {
  return logs.flatMap(log => [{ log }, ...(log.remote ? [{ log: log.remote, heading: 'Player side' + (log.label ? ' · ' + log.label : '') + ', received ' + netTime(log.remoteAt) }] : [])]);
}
function exportConnectionLogs(logs) {
  const text = ChronicleNetLog.exportText(netLogSections(logs), {
    side: host ? 'Storyteller' : 'player', table: host?.title ?? '', agent: navigator.userAgent
  });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  downloadFile(new Blob([text], { type: 'text/plain;charset=utf-8' }), `ChronicleDesk-connection-log-${stamp}.txt`);
}
function openConnections(seatId = '') {
  if (!host) return;
  const log = seatId && (connectedSeat(seatId)?.netLog ?? connectionLogs.filter(item => item.seat === seatId).at(-1));
  if (log) connectionsView = log.id;
  $('connections-feedback').textContent = '';
  renderConnectionsDialog();
  if (!$('connections-dialog').open) $('connections-dialog').showModal();
}
$('open-connections').onclick = $('net-manage').onclick = () => openConnections();
$('net-export').onclick = () => {
  const logs = guest ? connectionLogs.filter(log => log.role === 'guest') : connectionLogs;
  exportConnectionLogs(logs);
  status(logs.length ? 'Connection log downloaded. It contains no IP addresses, ports or passwords.' : 'Nothing recorded yet. The file says so.');
};
$('connections-export').onclick = () => {
  exportConnectionLogs(connectionLogs);
  $('connections-feedback').textContent = 'All logs downloaded.';
};
$('connections-export-one').onclick = () => {
  const shown = connectionLogs.find(log => log.id === connectionsView);
  if (!shown) return;
  exportConnectionLogs(shown.seat ? connectionLogs.filter(log => log.seat === shown.seat) : [shown]);
  $('connections-feedback').textContent = 'Log downloaded.';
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
    for (const [imageId, data] of Object.entries(images)) await ChroniclePortraits.save(imageId, data).catch(() => { });
    await openHost(table, true, 'local');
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
  syncStage();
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
  $('guest-network').hidden = true;
  if ($('cast-dialog').open) $('cast-dialog').close();
  SceneSync.reset();
  SceneEditor.reset();
  screen++;
  dropCall();
  for (const dialog of ['health-dialog', 'phone-dialog', 'sound-dialog', 'notes-dialog', 'presets-dialog', 'combat-dialog', 'summary-dialog']) if ($(dialog).open) $(dialog).close();
  groupRoll = null;
  combatNpcs = [];
  journalFilter = 'all';
  $('journal-filter').value = 'all';
  $('table').removeAttribute('data-player-view');
  for (const panel of ['recap-card', 'combat-bar', 'turn-signal', 'group-roll-panel', 'vitals', 'pool-hints', 'st-bar', 'ai-changes']) $(panel).hidden = true;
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
  stageFocus = null; stageMood = null; guestStage = null;
  stageScope = ''; roomStages.clear(); roomMusic.clear();
  renderStage();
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
  setupVoice(false);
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
  if (meteredInvite?.group) meteredInvite = null;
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
  if (meteredHost?.room?.expires <= Date.now()) {
    lockLobby(meteredHost);
    inviteStatus('Table code expired. Create a new code to invite more players.');
  }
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

const embeddedMock = globalThis.location?.hash === '#dev-player' && window.frameElement?.parentElement?.id === 'mock-screen';
if (canShareMeteredLink() && !meteredInvite && !relayInvite && !embeddedMock) {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const code = LobbyCode.normalize(fragment.get('pair'));
  if (code && validMeteredKey(fragment.get('key'))) {
    $('nav-join').onclick();
    $('join-code').value = code;
    $('join-key').value = fragment.get('key');
    $('join-key-details').open = false;
    globalThis.history?.replaceState(null, '', location.pathname + location.search);
  } else if (!location.hash) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key + 'paired'));
      if (saved?.group && validMeteredKey(saved.key) && validMeteredPeer(saved.by) && validId(saved.table) &&
        validId(saved.secret) && validId(saved.id) && sessionStorage.getItem(key + 'resume:' + saved.id)) meteredInvite = saved;
    } catch { /* Optional tab recovery. */ }
  }
}
if (embeddedMock) {
  $('lobby').hidden = true;
} else if (meteredInvite) {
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
  const reopen = () => { const table = validId(hosting) && readHostSession(hosting) ? readTable(hosting) : null; if (table) resumeChronicle(table); };
  if (!tableStore || tableStore.ready) reopen();
  else void tableStore.whenReady.then(reopen);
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
