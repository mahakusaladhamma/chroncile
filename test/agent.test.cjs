const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/v20-system.js');
const { LLAMA_CPP_ENDPOINT, requestProposal } = require('../src/storyteller-provider.js');
const ChronicleAgent = require('../src/storyteller-agent.js');

const character = { name: 'Ana', attributes: { Dexterity: 3, Wits: 2 }, abilities: { Stealth: 2, Alertness: 1 } };
const base = { provider: 'llamacpp', endpoint: LLAMA_CPP_ENDPOINT, model: 'local-gguf', character, agent: true,
  entries: [{ kind: 'narration', author: 'ST', text: 'The bar is loud. Mick polishes glasses.', audience: '' },
    { kind: 'action', author: 'Ana', text: 'I ask Mick about the back office.', audience: '' }] };
const call = (name, args, id = name) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
// A fake llama-server: answers each chat request with the next scripted message and records what it was sent.
function server(script) {
  const sent = [];
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'local-gguf' }] });
    const body = JSON.parse(options.body);
    sent.push(body);
    const next = script.shift();
    if (!next) throw Error('unexpected request');
    return Response.json({ choices: [{ finish_reason: next.tool_calls ? 'tool_calls' : 'stop', message: { content: '', ...next } }] });
  };
  return { sent, fetchImpl };
}

test('agent mode looks things up with tools, plans, then narrates through the narrate tool', async () => {
  ChronicleAgent.reset();
  const asked = [];
  const knowledge = { memory: query => { asked.push(['memory', query]); return { character: [{ text: 'Mick keeps the keys in the back office.' }] }; },
    npc: name => (asked.push(['npc', name]), name === 'Mick' ? { name: 'Mick', role: 'Barkeeper', motive: 'Keep the bar quiet.' } : null) };
  const { sent, fetchImpl } = server([
    { tool_calls: [call('search_memory', { query: 'Mick keys' })] },
    { tool_calls: [call('ask_npc', { name: 'Mick', situation: 'Ana asks about the back office.' })] },
    { content: 'Mick: "Office is closed, love."' },
    { tool_calls: [call('plan', { beats: 'Mick deflects, glances at the office door.' })] },
    { tool_calls: [call('narrate', { text: 'Mick shrugs and glances at the office door. "Closed tonight."', changes: [{ type: 'time', minutes: 5 }] })] }
  ]);
  const steps = [];
  const result = await requestProposal({ ...base, action: 'I ask Mick whether the office is open tonight.', knowledge,
    npcs: [{ name: 'Mick', present: true, key: true }], bookkeeping: { vampire: true }, onAgentStep: step => steps.push(step), fetchImpl });
  assert.equal(result.kind, 'narrate');
  assert.match(result.text, /office door/);
  assert.deepEqual(result.changes.map(change => change.type), ['time']);
  assert.deepEqual(asked, [['memory', 'Mick keys'], ['npc', 'Mick']]);
  const turns = sent.filter(body => body.tools);
  // The system prompt and the tool list are identical in every request: the cached prefix never changes.
  assert.ok(turns.length === 4 && turns.every(body => body.messages[0].content === turns[0].messages[0].content && JSON.stringify(body.tools) === JSON.stringify(turns[0].tools)));
  assert.ok(turns.every(body => body.cache_prompt === true && !body.response_format));
  // The NPC speaks from a separate conversation that holds only the dossier.
  const npc = sent.find(body => !body.tools);
  assert.match(npc.messages[0].content, /one non-player character/);
  assert.doesNotMatch(npc.messages[1].content, /back office\.","stance/);
  assert.ok(steps.includes('narrate'));
  // The turn packet is small: no lore dump, only the recent journal and the sheet.
  assert.ok(turns[0].messages[1].content.length < 2500);
});

test('a roll request keeps the conversation and continues it with the verified roll', async () => {
  ChronicleAgent.reset();
  const { sent, fetchImpl } = server([
    { tool_calls: [call('request_roll', { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Slip into the office unseen' })] },
    { tool_calls: [call('narrate', { text: 'You slip through the door while Mick turns away.' })] }
  ]);
  const action = 'I sneak into the back office.';
  const roll = await requestProposal({ ...base, action, fetchImpl });
  assert.deepEqual({ ...roll }, { kind: 'roll', attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Slip into the office unseen' });
  const receipt = { request: { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Slip into the office unseen' },
    result: { dice: [8, 9, 3], difficulty: 6, successes: 2, outcome: 'success' } };
  const story = await requestProposal({ ...base, action, receipt, fetchImpl });
  assert.equal(story.kind, 'narrate');
  const [first, second] = sent;
  // The second request extends the first: same messages, then the tool result and the narrator's cue.
  assert.deepEqual(second.messages.slice(0, first.messages.length), first.messages);
  const tool = second.messages.find(message => message.role === 'tool');
  assert.equal(JSON.parse(tool.content).verifiedRoll.successes, 2);
  assert.match(second.messages.at(-1).content, /NARRATE NOW/);
});

test('agent mode still runs every classic check on the result', async () => {
  ChronicleAgent.reset();
  const { fetchImpl } = server([
    { tool_calls: [call('request_roll', { attribute: 'Charisma', ability: 'Stealth', difficulty: 6, stakes: 'x' })] },
    { tool_calls: [call('request_roll', { attribute: 'Charisma', ability: 'Stealth', difficulty: 6, stakes: 'x' })] }
  ]);
  await assert.rejects(() => requestProposal({ ...base, action: 'I sneak past.', fetchImpl }), /unknown traits|unsupported/);
});

test('plain text while planning becomes the plan; plain text while narrating becomes the narration', async () => {
  ChronicleAgent.reset();
  const { sent, fetchImpl } = server([{ content: 'Mick answers, nothing to roll.' }, { content: 'Mick nods. "Sure, love."' }]);
  const result = await requestProposal({ ...base, action: 'I order a drink.', fetchImpl });
  assert.equal(result.text, 'Mick nods. "Sure, love."');
  assert.equal(sent.length, 2);
});

test('without agent mode the classic single JSON request is unchanged', async () => {
  const { sent, fetchImpl } = server([{ content: JSON.stringify({ kind: 'narrate', text: 'Fine.' }) }]);
  await requestProposal({ ...base, agent: false, action: 'I order a drink.', fetchImpl });
  assert.ok(!sent[0].tools && sent[0].response_format);
});

test('a server without tool support gets a clear hint', async () => {
  ChronicleAgent.reset();
  const fetchImpl = async url => url.endsWith('/models') ? Response.json({ data: [{ id: 'local-gguf' }] }) : new Response('no', { status: 500 });
  await assert.rejects(() => requestProposal({ ...base, action: 'I order a drink.', fetchImpl }), /--jinja/);
});

const { parseLorebook, lorebookFor } = require('../src/storyteller-provider.js');
const Turns = require('../src/chronicle-turns.js');

test('lorebook entries enter a turn only when a keyword comes up', async () => {
  const book = parseLorebook('Elysium, museum\nThe Elysium meets in the museum after closing.\n\nMick\nMick owes the Baron a favour.\n\n*\nIt always rains.');
  assert.equal(book.length, 3);
  assert.deepEqual(lorebookFor(book, 'I walk to the Museum.'), ['The Elysium meets in the museum after closing.', 'It always rains.']);
  assert.deepEqual(lorebookFor(book, 'Mickey waves.'), ['It always rains.']);
  assert.throws(() => parseLorebook('Only keys'), /needs a line of keys/);
  // Classic mode: the hits and the author's note ride in the turn data; the note goes last by default.
  const { sent, fetchImpl } = server([{ content: JSON.stringify({ kind: 'narrate', text: 'Rain on the glass.' }) }]);
  await requestProposal({ ...base, agent: false, action: 'I ask Mick for a drink.', lorebook: 'Mick\nMick owes the Baron a favour.\n\nElysium\nNo violence.',
    authorsNote: { text: 'Keep it slow and tense.' }, fetchImpl });
  const context = JSON.parse(sent[0].messages[1].content);
  assert.deepEqual(context.lorebook, ['Mick owes the Baron a favour.']);
  assert.equal(Object.keys(context).at(-1), 'authorsNote');
  assert.match(sent[0].messages[0].content, /LOREBOOK/);
});

test('agent mode puts the author\'s note last and keeps the system prompt stable', async () => {
  ChronicleAgent.reset();
  const { sent, fetchImpl } = server([
    { tool_calls: [call('plan', { beats: 'Mick pours.' })] },
    { tool_calls: [call('narrate', { text: 'Mick pours a drink.' })] }
  ]);
  await requestProposal({ ...base, action: 'I order a drink from Mick.', lorebook: 'Mick\nMick owes the Baron a favour.', authorsNote: { text: 'Slow and tense.', depth: 'end' }, fetchImpl });
  assert.match(sent[0].messages[1].content, /AUTHOR'S NOTE: Slow and tense\.$/);
  assert.match(sent[1].messages.at(-1).content, /AUTHOR'S NOTE: Slow and tense\.$/);
  assert.match(sent[0].messages[1].content, /"lorebook":\["Mick owes the Baron a favour\."\]/);
  assert.equal(sent[0].messages[0].content, sent[1].messages[0].content);
});

test('a swipe asks for a narration only and passes the earlier versions', async () => {
  ChronicleAgent.reset();
  const roll = { kind: 'roll', attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'x' };
  const { sent, fetchImpl } = server([{ content: JSON.stringify(roll) }, { content: JSON.stringify(roll) }]);
  await assert.rejects(() => requestProposal({ ...base, agent: false, action: 'I hide.', variantOf: ['You hide.'], fetchImpl }), /recorded outcome|unsupported/);
  assert.deepEqual(JSON.parse(sent[0].messages[1].content).previousVersions, ['You hide.']);
});

test('swipes keep every version and flip between them on the latest AI reply', () => {
  const turn = { id: 't1', status: 'closed', ai: true, actorId: 's1', actionId: 'a1', rollId: 'r1', consequenceId: 'n1', at: 1 };
  let table = { id: 'x', rules: 'v20@1', turns: [turn], entries: [{ id: 'a1', kind: 'action', text: 'I hide.' }, { id: 'n1', kind: 'narration', text: 'You hide.', turnId: 't1' }] };
  assert.ok(Turns.canSwipe(table, 'n1'));
  let next = Turns.addSwipe(table, 'n1', 'You duck behind the bar.', 5);
  table = next.table;
  assert.deepEqual(table.turns[0].swipes, { texts: ['You hide.', 'You duck behind the bar.'], index: 1 });
  assert.equal(table.entries[1].text, 'You duck behind the bar.');
  next = Turns.pickSwipe(table, 'n1', 0, 6);
  assert.equal(next.table.entries[1].text, 'You hide.');
  assert.throws(() => Turns.addSwipe(next.table, 'n1', 'You hide.', 7), /already have/);
  assert.ok(!Turns.canSwipe({ ...table, scenarioId: 'oneshot' }, 'n1'));
});
