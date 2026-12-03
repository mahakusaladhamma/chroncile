const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_ENDPOINT, normalizeEndpoint, listModels, requestProposal } = require('./src/storyteller-provider.js');

const model = { id: 'my-local-model', downloaded: true, recipe: 'llamacpp', labels: ['chat'] };
const models = { data: [model, model, { ...model, id: 'cloud', cloud_provider: 'external' },
  { ...model, id: 'router', recipe: 'collection.router' }, { ...model, id: 'not-installed', downloaded: false },
  { ...model, id: 'vision-only', labels: ['image'] }, { id: 'unknown' }] };
const req = { endpoint: DEFAULT_ENDPOINT, model: model.id, action: 'I hide by the door.',
  character: { name: 'Rowan', attributes: { Dexterity: 2, Stamina: null }, abilities: { Stealth: 3 } } };
const roll = { kind: 'roll', attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Remain hidden.' };
const narrate = { kind: 'narrate', text: 'The guard moves past the doorway.' };
function fake(proposal, validate = () => {}) {
  return async (url, options) => {
    validate(url, options);
    if (url.endsWith('/models?downloaded=true')) return Response.json(models);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(proposal) } }] });
  };
}

test('allow only explicit loopback URLs and recognized API paths', () => {
  assert.equal(normalizeEndpoint(), DEFAULT_ENDPOINT);
  assert.equal(normalizeEndpoint('http://localhost:13305/'), 'http://localhost:13305/v1');
  assert.equal(normalizeEndpoint('http://[::1]:13305/api/v1/'), 'http://[::1]:13305/api/v1');
  for (const url of ['https://localhost.evil.net/v1', 'http://127.1/v1', 'http://localhost:99999/v1', 'http://localhost/a',
    'http://localhost@evil.net/v1', 'http://localhost/v1?x=1', 'http://localhost/v1#x', 'ftp://localhost/v1', 'http://%6cocalhost/v1']) {
    assert.throws(() => normalizeEndpoint(url), /local Lemonade|loopback/);
  }
});

test('model picker returns only downloaded, explicitly local chat models', async () => {
  const list = await listModels({ fetchImpl: fake(narrate, (url, options) => {
    assert.equal(url, DEFAULT_ENDPOINT + '/models?downloaded=true');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
  }) });
  assert.deepEqual(list, [model.id]);
  let requests = 0;
  await assert.rejects(() => requestProposal({ ...req, model: 'cloud', fetchImpl: fake(narrate, () => requests++) }), /verified downloaded/);
  assert.equal(requests, 1);
});

test('roll proposal contains no dice or resource mutations; prompt excludes private data', async () => {
  let context;
  const result = await requestProposal({ ...req, entries: [
    { kind: 'narration', author: 'ST', text: 'The light went out.', audience: '' },
    { kind: 'narration', text: 'PRIVATE SEAT', audience: 'seat-one' },
    { kind: 'action', text: 'PRIVATE FLAG', private: true },
    { kind: 'roll', text: 'CANCELLED', undone: true }
  ], fetchImpl: fake(roll, (url, opts) => {
    if (opts.method !== 'POST') return;
    assert.equal(url, DEFAULT_ENDPOINT + '/chat/completions');
    const body = JSON.parse(opts.body);
    assert.deepEqual(body.messages.map(m => m.role), ['system', 'user']);
    assert.equal(body.stream, false);
    assert.ok(!body.tools);
    context = JSON.parse(body.messages[1].content);
  }) });
  assert.deepEqual(result, roll);
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(context.worldJournal.map(e => e.text), ['The light went out.']);
  assert.deepEqual(context.character.attributes, { Dexterity: 2 });
  assert.equal(context.verifiedRoll, null);
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: fake({ ...roll, dice: [10] }) }), /unsupported mechanics/);
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: fake({ ...roll, difficulty: 1 }) }), /unsupported mechanics/);
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: fake({ ...roll, ability: 'Firearms' }) }), /unknown traits/);
});

test('a follow-up carries only saved dice and cannot request another roll', async () => {
  const saved = { result: { dice: [6, 8, 2, 3, 5], difficulty: 6, successes: 2, outcome: 'success' }, token: 'not shared' };
  const expected = await requestProposal({ ...req, receipt: saved, fetchImpl: fake(narrate, (_, opts) => {
    if (opts.method !== 'POST') return;
    assert.deepEqual(JSON.parse(JSON.parse(opts.body).messages[1].content).verifiedRoll, saved.result);
    assert.ok(!opts.body.includes('not shared'));
  }) });
  assert.deepEqual(expected, narrate);
  await assert.rejects(() => requestProposal({ ...req, receipt: saved, fetchImpl: fake(roll) }), /unsupported mechanics/);
});

test('truncated responses, redirects, and aborted actions never return a proposal', async () => {
  const truncated = async url => url.includes('/models') ? Response.json(models) : Response.json({
    choices: [{ finish_reason: 'length', message: { content: JSON.stringify(narrate) } }]
  });
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: truncated }), /truncated/);
  await assert.rejects(() => listModels({ fetchImpl: async () => ({ redirected: true }) }), /redirect/);
  const controller = new AbortController();
  await assert.rejects(() => requestProposal({ ...req, signal: controller.signal, fetchImpl: fake(narrate, (_, opts) => {
    assert.equal(opts.signal, controller.signal);
    if (opts.method === 'POST') controller.abort();
  }) }), { name: 'AbortError' });
});

test('only one JSON object is accepted; a single JSON code fence is tolerated', async () => {
  const wrap = content => async url => url.includes('/models') ? Response.json(models) : Response.json({
    choices: [{ message: { content } }]
  });
  const fence = String.fromCharCode(96).repeat(3);
  assert.deepEqual(await requestProposal({ ...req, fetchImpl: wrap(fence + 'json\n' + JSON.stringify(narrate) + '\n' + fence) }), narrate);
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: wrap('I suggest ' + JSON.stringify(narrate)) }), /one JSON proposal/);
});

test('retry a cut-off answer once with a larger budget and unchanged safe context', async () => {
  const bodies = [], reasons = [];
  const fetchImpl = async (url, opts) => {
    if (url.includes('/models')) return Response.json(models);
    bodies.push(JSON.parse(opts.body));
    return bodies.length === 1 ? Response.json({choices:[{finish_reason:'length',message:{content:'{broken'}}]})
      : Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(roll)}}]});
  };
  assert.deepEqual(await requestProposal({...req,fetchImpl,onRetry:x=>reasons.push(x)}),roll);
  assert.deepEqual(bodies.map(body=>body.max_tokens),[2048,4096]);
  assert.deepEqual(reasons,['length']);
  assert.deepEqual(bodies[0].messages[1],bodies[1].messages[1]);
  assert.ok(bodies.every(body=>!body.tools));
});

test('tool replies never execute and a provider block is not retried', async () => {
  const postCount = [];
  const provider = finish => async (url, opts) => {
    if (url.includes('/models')) return Response.json(models);
    postCount.push(opts.method);
    return Response.json({choices:[{finish_reason:finish,message:{tool_calls:[{function:{name:'not_permitted'}}]}}]});
  };
  await assert.rejects(() => requestProposal({...req,fetchImpl:provider('tool_calls')}),/unsupported tool call after retrying/);
  assert.equal(postCount.length,2);
  await assert.rejects(() => requestProposal({...req,fetchImpl:provider('content_filter')}),/provider blocked/);
  assert.equal(postCount.length,3);
});

test('aborting at the retry boundary prevents a second generation request', async () => {
  const controller = new AbortController();
  let posts = 0;
  const fetchImpl = async url => url.includes('/models') ? Response.json(models) : (posts++, Response.json({choices:[{finish_reason:'length'}]}));
  await assert.rejects(() => requestProposal({...req, fetchImpl, signal: controller.signal, onRetry: () => controller.abort()}),{name:'AbortError'});
  assert.equal(posts,1);
});

test('Godot-style profile and custom prompt are passed without weakening the proposal contract', async () => {
  const profile = { temperature:0.3, top_p:0.85, top_k:20, thinking:false, max_tokens:1024 };
  const result = await requestProposal({...req, profile, systemPrompt:'Use terse dialogue.', fetchImpl:fake(narrate, (_,opts) => {
    if (opts.method !== 'POST') return;
    const body = JSON.parse(opts.body);
    assert.equal(body.temperature,0.3); assert.equal(body.top_p,0.85); assert.equal(body.top_k,20);
    assert.equal(body.enable_thinking,false); assert.equal(body.max_tokens,1024);
    assert.equal(body.seed,undefined);
    assert.match(body.messages[0].content,/Use terse dialogue/);
    assert.match(body.messages[0].content,/engine own all mechanical results/);
  })});
  assert.deepEqual(result,narrate);
  await assert.rejects(() => requestProposal({...req,profile:{top_k:0.5},fetchImpl:fake(narrate)}),/Top K/);
  await assert.rejects(() => requestProposal({...req,profile:{tools:[]},fetchImpl:fake(narrate)}),/Unsupported model setting/);
});

test('a malformed or repeat-roll consequence is repaired once using the same receipt', async () => {
  const bodies = [], reasons = [];
  const saved = {dice:[2,6],difficulty:6,successes:1,outcome:'success'};
  const fetchImpl = async (url, opts) => {
    if (url.includes('/models')) return Response.json(models);
    bodies.push(JSON.parse(opts.body));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(bodies.length === 1 ? roll : narrate)}}]});
  };
  assert.deepEqual(await requestProposal({...req,receipt:saved,fetchImpl,onRetry:x=>reasons.push(x)}),narrate);
  assert.deepEqual(reasons,['format']);
  assert.deepEqual(bodies[1].messages[1],bodies[0].messages[1]);
  assert.deepEqual(bodies[0].response_format,{type:'json_object'});
  assert.match(bodies[0].messages[0].content,/check has already happened/);
});

test('GM correction reuses the exact existing check and may not ask for a new roll', async () => {
  const request = {attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Close the distance unseen'};
  const receipt = {request,result:{dice:[9,7],difficulty:6,successes:2,outcome:'success'}};
  const args = {...req,receipt,character:{...req.character,pronouns:'they/them'},
    correction:{category:'rules',note:'Stealth does not resolve a knockout.',previous:'Rowan knocks the guard out.'}};
  const corrected = await requestProposal({...args,fetchImpl:fake({kind:'narrate',text:'Rowan is behind the guard.'},(url,opts)=>{
    if (url.includes('/models')) return;
    const {messages}=JSON.parse(opts.body);
    assert.match(messages[0].content,/Revise only the flagged/);
    const context=JSON.parse(messages[1].content);
    assert.deepEqual(context.verifiedRoll.check,{attribute:request.attribute,ability:request.ability,stakes:request.stakes});
    assert.equal(context.character.pronouns,'they/them');
    assert.equal(context.correction.category,'rules');
  })});
  assert.equal(corrected.text,'Rowan is behind the guard.');
  await assert.rejects(requestProposal({...args,receipt:null,fetchImpl:fake(roll)}),/cannot make a new roll/);
});
