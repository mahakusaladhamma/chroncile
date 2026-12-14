const test = require('node:test');
const assert = require('node:assert/strict');
const { STRATA_ENDPOINT, normalizeEndpoint, isLocalProvider, defaultEndpoint, setLocalApiKey, listModels, requestProposal, runLab } = require('../src/storyteller-provider.js');

const model = 'qwen4-35b-a3b';
const req = { model, provider: 'strata', action: 'I hide by the door.',
  character: { name: 'Rowan', attributes: { Dexterity: 2 }, abilities: { Stealth: 3 } } };
const narrate = { kind: 'narrate', text: 'The guard moves past the doorway.' };
// Strata lists only the loaded model, with OpenAI fields and no Lemonade "downloaded"/"recipe" fields.
const strataModels = { object: 'list', data: [{ id: model, object: 'model', owned_by: 'strata', context_length: 32768 }] };

test('Strata is a local, loopback-only provider on the llama-server port', () => {
  assert.equal(isLocalProvider('strata'), true);
  assert.equal(STRATA_ENDPOINT, 'http://127.0.0.1:8080/v1');
  assert.equal(defaultEndpoint('strata'), STRATA_ENDPOINT);
  assert.equal(normalizeEndpoint('http://localhost:8090/v1/', 'strata'), 'http://localhost:8090/v1');
  assert.throws(() => normalizeEndpoint('http://192.168.1.5:8080/v1', 'strata'), /loopback Strata/);
});

test('Strata models list and turns use the llama.cpp-style API with thinking switched off', async () => {
  setLocalApiKey('strata', '');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(url);
    assert.equal(options.headers.Authorization, undefined);
    if (url.endsWith('/models')) return Response.json(strataModels);
    const body = JSON.parse(options.body);
    assert.equal(body.model, model);
    assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
    assert.equal(body.reasoning_effort, 'none');
    assert.equal(body.enable_thinking, undefined);
    assert.equal(body.cache_prompt, undefined);
    return Response.json({ choices: [{ message: { content: JSON.stringify(narrate) }, finish_reason: 'stop' }] });
  };
  assert.deepEqual(await listModels({ provider: 'strata', fetchImpl }), [model]);
  assert.deepEqual(await requestProposal({ ...req, profile: { thinking: false }, fetchImpl }), narrate);
  assert.deepEqual(calls, [STRATA_ENDPOINT + '/models', STRATA_ENDPOINT + '/models', STRATA_ENDPOINT + '/chat/completions']);
  await assert.rejects(requestProposal({ ...req, model: 'other', fetchImpl }), /not the one Strata is serving/);
});

test('A Strata API key is sent as a bearer token to Strata only', async () => {
  setLocalApiKey('strata', 'sk-strata-123');
  const seen = [];
  const fetchImpl = async (url, options) => { seen.push([url, options.headers.Authorization]); return Response.json(strataModels); };
  await listModels({ provider: 'strata', fetchImpl });
  await listModels({ provider: 'llamacpp', fetchImpl });
  assert.deepEqual(seen.map(row => row[1]), ['Bearer sk-strata-123', undefined]);
  assert.throws(() => setLocalApiKey('strata', 'bad key\n'), /unsupported characters/);
  setLocalApiKey('strata', '');
  seen.length = 0;
  await listModels({ provider: 'strata', fetchImpl });
  assert.equal(seen[0][1], undefined);
});

test('Strata gives its own key, origin, loading and connection hints', async () => {
  const fail = status => async () => new Response('', { status });
  await assert.rejects(listModels({ provider: 'strata', fetchImpl: fail(401) }), /needs an API key/);
  setLocalApiKey('strata', 'wrong');
  await assert.rejects(listModels({ provider: 'strata', fetchImpl: fail(401) }), /rejected the API key/);
  setLocalApiKey('strata', '');
  await assert.rejects(listModels({ provider: 'strata', fetchImpl: fail(403) }), /cors_origins/);
  await assert.rejects(listModels({ provider: 'strata', fetchImpl: fail(503) }), /loading its model/);
  await assert.rejects(listModels({ provider: 'strata', fetchImpl: async () => { throw TypeError('fetch failed'); } }), /Could not reach Strata.*cors_origins/s);
});

test('Agent mode on Strata reports missing tool support in Strata terms', async () => {
  const fetchImpl = async url => url.endsWith('/models') ? Response.json(strataModels) : new Response('', { status: 400 });
  await assert.rejects(requestProposal({ ...req, agent: true, fetchImpl }), /strata connect --check/);
});

test('LLM Lab can talk to Strata', async () => {
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/models')) return Response.json(strataModels);
    assert.deepEqual(JSON.parse(options.body).chat_template_kwargs, { enable_thinking: true });
    return Response.json({ choices: [{ message: { content: 'Hello' }, finish_reason: 'stop' }] });
  };
  const out = await runLab({ provider: 'strata', model, prompt: 'Hi', profile: { thinking: true }, fetchImpl });
  assert.match(JSON.stringify(out), /Hello/);
});
