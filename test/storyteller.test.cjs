const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_ENDPOINT, normalizeEndpoint, listModels, requestProposal } = require('../src/storyteller-provider.js');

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


test('auto-compacting respects the percentage, keeps history when it fits and supports off', async () => {
  const {normalizeCompaction,defaultCompaction} = require('../src/storyteller-provider.js');
  assert.deepEqual(normalizeCompaction(),{window:16384,threshold:80});
  assert.deepEqual(normalizeCompaction({...defaultCompaction,threshold:0}),{window:16384,threshold:0});
  for (const cfg of [null,{window:1,threshold:80},{window:16384,threshold:49},{window:16384,threshold:96}]) assert.throws(() => normalizeCompaction(cfg));
  const entries = Array.from({length:35},(_,i) => ({kind:'narration',text:'Row '+i+': '+'walking past the empty loading bay. '.repeat(11)}));
  const send = async threshold => {
    let report, payload, posts = 0;
    await requestProposal({...req,entries,compaction:{window:9216,threshold},onContext:result=>report=result,fetchImpl:fake(narrate,(_,options)=>{
      if(options.method === 'POST') { posts++; payload=JSON.parse(JSON.parse(options.body).messages[1].content); }
    })});
    assert.equal(posts,1);
    return {report,payload};
  };
  const full = await send(95);
  assert.equal(full.report.compacted,false);
  assert.equal(full.payload.worldJournal.length,35);
  const reduced = await send(70);
  assert.equal(reduced.report.compacted,true);
  assert.ok(reduced.report.before >= 70 && reduced.report.used <= 60);
  assert.ok(reduced.payload.worldJournal.length > 0 && reduced.payload.worldJournal.length < 35);
  assert.equal(reduced.payload.worldJournal.at(-1).text,entries.at(-1).text.trim());
  const off = await send(0);
  assert.equal(off.report,undefined);
  assert.equal(off.payload.worldJournal.length,12);
});

test('long journal keeps canon, current action, verified roll and exact relevant old excerpts without mutations', async () => {
  const old = 'The Alabaster key was deposited with Imani.';
  const entries = [
    {kind:'narration',text:old},{kind:'narration',text:'Alabaster SECRET',audience:'other-seat'},
    {kind:'narration',text:'Alabaster REMOVED',deleted:true},{kind:'narration',text:'Alabaster SEALED',private:true},
    {kind:'narration',text:'Alabaster RETRACTED',undone:true},
    ...Array.from({length:140},(_,i)=>({kind:'action',text:'Shift '+i+' '+ 'Enter the recently abandoned warehouse. '.repeat(30)})),
    {kind:'narration',text:'Imani just arrived at dusk.'}
  ];
  const original=JSON.stringify(entries), action='I ask about the Alabaster key.';
  const canon={commit:'a1', passages:[{id:'C1',text:'Imani keeps the key.'}]};
  const checkpoint={commit:'a1',scene:'An unfinished negotiation'};
  const receipt={result:{dice:[7,3],difficulty:6,successes:1,outcome:'success'}};
  let ctx, info, serialized;
  await requestProposal({...req,action,entries,canon,checkpoint,receipt,compaction:{window:8192,threshold:80},
    onContext:r=>info=r,fetchImpl:fake(narrate,(_,options)=>{ if(options.method === 'POST') {
      serialized=options.body;
      const body=JSON.parse(serialized);
      assert.match(body.messages[0].content,/attempt, not an outcome/);
      ctx=JSON.parse(body.messages[1].content);
    } })});
  assert.ok(info.before>100 && info.used<=70);
  assert.deepEqual(ctx.earlierJournalExcerpts.map(x=>x.text),[old]);
  assert.equal(ctx.worldJournal.at(-1).text,entries.at(-1).text);
  assert.equal(ctx.playerAction,action);
  assert.deepEqual(ctx.verifiedRoll,receipt.result);
  assert.deepEqual(ctx.pinnedCanon,canon);
  assert.deepEqual(ctx.localResumeCheckpoint,checkpoint);
  assert.doesNotMatch(serialized,/SECRET|REMOVED|SEALED|RETRACTED/);
  assert.equal(JSON.stringify(entries),original);
});

test('cloud obeys Windows transport size, including JSON escaping and multibyte content', async () => {
  const entries = Array.from({length:160},(_,i)=>({kind:'narration',text:i+' '+ '\"🥀漢字 '.repeat(240)}));
  let sent=0, ctx, report;
  await requestProposal({...req,provider:'openai',entries,compaction:{window:131072,threshold:95},onContext:r=>report=r,
    fetchImpl:fake(narrate,(url,opts)=>{
      assert.match(url,/^\/api\/storyteller\/openai\//);
      sent++;
      assert.ok(Buffer.byteLength(opts.body)<=128*1024);
      const body=JSON.parse(opts.body);
      assert.ok(body.messages[1].content.length<=90000);
      ctx=JSON.parse(body.messages[1].content);
    })});
  assert.equal(sent,1);
  assert.equal(report.compacted,true);
  assert.ok(ctx.worldJournal.length>0);
  assert.equal(ctx.worldJournal.at(-1).text,entries.at(-1).text.trim());
});

test('fixed context that cannot fit is not silently stripped or sent', async () => {
  let posts=0;
  await assert.rejects(() => requestProposal({...req,systemPrompt:'界'.repeat(7000),compaction:{window:4096,threshold:80},
    fetchImpl:fake(narrate,(_,options)=>posts+=options.method==='POST'?1:0)}),/exceed the context budget/);
  assert.equal(posts,0);
});


test('German movement, reading and quoted dialogue do not trigger the combat guard', () => {
  const { actionScope } = require('../src/chronicle-turns.js');
  for (const action of ['Ich trete einen Schritt weiter.', 'Ich trete zwei Schritte zurück.',
    'Ich trete näher und frage nach der Kassette.', 'Ich trete aus dem Raum.',
    'Ich schlage das Buch auf.', 'Ich schlage die Mappe auf und lese.',
    '„Ich trete dich“, zitiere ich aus dem Brief.']) assert.equal(actionScope(action).blocked,false,action);
  for (const action of ['Ich trete die Person.', 'Ich schlage den Wachmann.',
    'Ich schlage das Buch auf, dann attackiere ich den Wächter.', 'Ich trete näher, dann trete ich den Wächter.'])
    assert.equal(actionScope(action).blocked,true,action);
});


test('reported Disciplines stop before a model request or unrelated engine roll', async () => {
  const turns = require('../src/chronicle-turns.js');
  const attack = 'Ich knocke sie aus, mit einem gezielten Schlag unter der Verwendung von Potence.';
  const vanish = 'Ich habe keinen Vorwand geäußert. Ich bin Nosferatu. Ich würde Obfuscate benutzen um zu verschwinden.';
  assert.equal(turns.actionScope('Ich knocke sie aus.').blocked,true);
  for (const action of [attack,vanish,'I use Obfuscate to disappear.','Ich schleiche mich heran und benutze Obfuscate.']) {
    assert.equal(turns.actionScope(action).manualDiscipline,true,action);
    let requests=0;
    await assert.rejects(() => requestProposal({...req,action,graded:true,fetchImpl:fake(roll,()=>requests++)}),/requires a manual ruling/);
    assert.equal(requests,0);
    const table=turns.start({id:'table',rules:'v20@1',turns:[],entries:[],sheets:[{...req.character,id:'actor'}]},'actor',action,
      {turn:'turn',action:'action',roll:'roll'},1);
    let consulted=0;
    assert.throws(() => turns.roll(table,{...roll,aiCheck:true},{derivePool:()=>{consulted++;}},2),/requires a manual ruling/);
    assert.equal(consulted,0);
    assert.equal(table.entries.length,1);
  }
  for(const action of ['Was kann Obfuscate?', 'Kann ich Obfuscate benutzen?', 'I ask how Obfuscate works.',
    'Ich will Obfuscate nicht benutzen.', 'I do not use Obfuscate.', 'I look around without using Obfuscate.', '„Ich würde Obfuscate benutzen“, sage ich.']) {
    assert.equal(turns.actionScope(action).blocked,false,action);
  }
  assert.equal(turns.actionScope('I sneak past the guard, then punch him.').deferredAttack,true);
});

test('llama.cpp uses the standard model list, text filtering, and native JSON chat', async () => {
  const {LLAMA_CPP_ENDPOINT} = require('../src/storyteller-provider.js');
  const model = 'local-gguf';
  const calls = [];
  const fetchImpl = async (url,options) => {
    calls.push(url);
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,undefined);
    if (url.endsWith('/models')) return Response.json({data:[
      {id:model,object:'model',architecture:{output_modalities:['text']}},
      {id:'older-gguf',object:'model'},
      {id:'image-only',architecture:{output_modalities:['image']}},
      {id:'embed',capabilities:['embedding']},
      {id:'failed',status:{failed:true}},
      {id:'cloud',cloud_provider:'external'}]});
    const body = JSON.parse(options.body);
    assert.equal(body.model,model);
    assert.deepEqual(body.response_format,{type:'json_object'});
    assert.deepEqual(body.chat_template_kwargs,{enable_thinking:false});
    assert.equal(body.enable_thinking,undefined);
    assert.equal(body.temperature,.2);
    return Response.json({choices:[{message:{content:JSON.stringify(narrate)},finish_reason:'stop'}]});
  };
  assert.deepEqual(await listModels({provider:'llamacpp',fetchImpl}),[model,'older-gguf']);
  assert.deepEqual(await requestProposal({...req,endpoint:undefined,model,provider:'llamacpp',profile:{thinking:false,temperature:.2},fetchImpl}),narrate);
  assert.deepEqual(calls,[LLAMA_CPP_ENDPOINT+'/models',LLAMA_CPP_ENDPOINT+'/models',LLAMA_CPP_ENDPOINT+'/chat/completions']);
  await assert.rejects(requestProposal({...req,endpoint:'http://192.168.1.1:8080',provider:'llamacpp',model,fetchImpl}),/loopback llama\.cpp/);
  await assert.rejects(requestProposal({...req,endpoint:undefined,provider:'llamacpp',model:'unlisted',fetchImpl}),/not listed by llama-server/);
  assert.equal(calls.at(-1),LLAMA_CPP_ENDPOINT+'/models');
});

test('llama.cpp gives its own auth and loading errors without trying another backend', async () => {
  let calls = 0;
  const fail = status => async () => { calls++; return new Response('',{status}); };
  await assert.rejects(listModels({provider:'llamacpp',fetchImpl:fail(401)}),/without an API key/);
  await assert.rejects(listModels({provider:'llamacpp',fetchImpl:fail(503)}),/still loading/);
  assert.equal(calls,2);
});

test('Lab uses only explicit messages, preserves raw data and shows returned reasoning', async () => {
  const {runLab,LLAMA_CPP_ENDPOINT} = require('../src/storyteller-provider');
  const model = 'gguf-alias';
  const upstream = {choices:[{message:{content:'Final answer.',reasoning_content:'Local trace.'},finish_reason:'stop'}],
    usage:{prompt_tokens:4,completion_tokens:10},timings:{predicted_per_second:12}};
  const calls = [];
  const out = await runLab({provider:'llamacpp',model,prompt:'My test',systemPrompt:'My system',json:true,
    entries:[{text:'PRIVATE CHRONICLE'}],profile:{thinking:false,max_tokens:128,temperature:.1},fetchImpl:async(url,opts)=>{
      calls.push(url);
      if (url.endsWith('/models')) return Response.json({data:[{id:model}]});
      const sent = JSON.parse(opts.body);
      assert.deepEqual(sent.messages,[{role:'system',content:'My system'},{role:'user',content:'My test'}]);
      assert.deepEqual(sent.chat_template_kwargs,{enable_thinking:false});
      assert.deepEqual(sent.response_format,{type:'json_object'});
      assert.ok(!sent.tools && !opts.body.includes('PRIVATE CHRONICLE'));
      return Response.json(upstream);
    }});
  assert.deepEqual(calls,[LLAMA_CPP_ENDPOINT+'/models',LLAMA_CPP_ENDPOINT+'/chat/completions']);
  assert.equal(out.answer,'Final answer.');
  assert.equal(out.reasoning,'Local trace.');
  assert.deepEqual(out.response,upstream);
  assert.equal(out.finish,'stop');
  assert.equal(out.usage.completion_tokens,10);
});

test('Lab displays inline and incomplete thinking without treating it as an answer', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const attempt = (content,finish_reason,thinking) => runLab({model:model.id,prompt:'test',profile:thinking === undefined ? {} : {thinking},fetchImpl:async(url,opts)=>{
    if (url.endsWith('downloaded=true')) return Response.json(models);
    const sent = JSON.parse(opts.body);
    assert.equal(sent.enable_thinking,thinking);
    assert.ok(!Object.hasOwn(sent,'response_format'));
    return Response.json({choices:[{message:{content},finish_reason}]});
  }});
  const tag = await attempt('<think>test reasoning</think>\nDone.','stop',true);
  assert.equal(tag.reasoning,'test reasoning');
  assert.equal(tag.answer,'Done.');
  const partial = await attempt('<think>partial','length',false);
  assert.equal(partial.reasoning,'partial');
  assert.equal(partial.answer,'');
  assert.equal(partial.finish,'length');
  const normal = await attempt('Only an answer.','stop',undefined);
  assert.equal(normal.reasoning,'');
});

test('Lab refuses cloud and nonloopback endpoints without a request', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const fetchImpl = () => { throw Error('Unexpected request'); };
  await assert.rejects(runLab({provider:'openai',prompt:'test',fetchImpl}),/local only/);
  await assert.rejects(runLab({provider:'llamacpp',endpoint:'http://192.168.1.1:8080',prompt:'test',fetchImpl}),/loopback/);
});

function labSSE(fetchBody, onRequest = ()=>{}) {
  return async (url,options) => {
    if (url.endsWith('downloaded=true')) return Response.json(models);
    const sent = JSON.parse(options.body);
    assert.equal(sent.stream,true);
    assert.match(options.headers.Accept,/text\/event-stream/);
    onRequest(sent);
    return new Response(fetchBody(),{headers:{'Content-Type':'text/event-stream; charset=utf-8'}});
  };
}
const eventFrame = (delta,finish_reason=null) => 'data: '+JSON.stringify({choices:[{index:0,delta,finish_reason}]})+'\r\n\r\n';
test('Lab streams structured Reasoning before the answer and preserves raw events', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const bytes = new TextEncoder();
  const reason = eventFrame({reasoning_content:'Prüfung'});
  const progress = [];
  let feed;
  const stream = new ReadableStream({start(controller){feed=controller;}});
  let first;
  const observed = new Promise(resolve=>{first=resolve;});
  const result = runLab({model:model.id,prompt:'test',stream:true,fetchImpl:labSSE(()=>stream),onUpdate:x=>{
    progress.push(x);
    if (x.reasoning) first();
  }});
  const encoded = bytes.encode(reason);
  for (const byte of encoded) feed.enqueue(Uint8Array.of(byte));
  await observed;
  assert.equal(progress.at(-1).answer,'');
  assert.equal(progress.at(-1).reasoning,'Prüfung');
  feed.enqueue(bytes.encode(eventFrame({content:'Antwort'},'stop')+'data: {"usage":{"completion_tokens":9},"choices":[]}\n\ndata: [DONE]\n\n'));
  const final = await result;
  assert.equal(final.answer,'Antwort');
  assert.equal(final.finish,'stop');
  assert.equal(final.usage.completion_tokens,9);
  assert.ok(final.streamed && final.firstMs >= 0);
  assert.match(final.response,/\[DONE\]/);
});

test('Lab never puts split think delimiters or inline reasoning into the answer', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const chunks = ['<th','ink>One',' thought</th','ink>','Final answer'];
  const bytes = new TextEncoder();
  const updates = [];
  const result = await runLab({model:model.id,prompt:'test',stream:true,onUpdate:x=>updates.push(x),
    fetchImpl:labSSE(()=>new ReadableStream({start(c){
      for (const part of chunks) c.enqueue(bytes.encode(eventFrame({content:part})));
      c.enqueue(bytes.encode(eventFrame({},'length')));
      c.close();
    }}))});
  assert.ok(updates.every(x=>!x.answer || x.answer === 'Final answer'));
  assert.ok(updates.every(x=>!x.reasoning.includes('</th')));
  assert.equal(result.reasoning,'One thought');
  assert.equal(result.answer,'Final answer');
  assert.equal(result.finish,'length');
});

test('Lab cancels an open stream and rejects a disconnected stream without losing its progress', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const bytes = new TextEncoder();
  let cancelled = false;
  const abort = new AbortController();
  const fetchImpl = labSSE(()=>new ReadableStream({
    start(c){c.enqueue(bytes.encode(eventFrame({reasoning:'partial'})));},
    cancel(){cancelled = true;}
  }));
  await assert.rejects(runLab({model:model.id,prompt:'test',stream:true,fetchImpl,signal:abort.signal,onUpdate:x=>{
    assert.equal(x.reasoning,'partial');
    abort.abort();
  }}),{name:'AbortError'});
  assert.equal(cancelled,true);
  let progress;
  await assert.rejects(runLab({model:model.id,prompt:'test',stream:true,onUpdate:x=>{progress=x;},
    fetchImpl:labSSE(()=>new ReadableStream({start(c){c.enqueue(bytes.encode(eventFrame({content:'half'})));c.close();}}))}),/before the server sent a finish signal/);
  assert.equal(progress.answer,'half');
});

test('Lab shows a compatible server single response without falsely labelling it as streamed', async () => {
  const {runLab} = require('../src/storyteller-provider');
  const r = await runLab({model:model.id,prompt:'test',stream:true,fetchImpl:async(url)=>url.endsWith('downloaded=true')
    ? Response.json(models)
    : Response.json({choices:[{message:{content:'Whole answer'},finish_reason:'stop'}]})});
  assert.equal(r.request.stream,true);
  assert.equal(r.streamed,false);
  assert.equal(r.answer,'Whole answer');
});

test('local models start without thinking by default; an explicit thinking profile keeps it on through the length retry', async () => {
  for (const [profile, expected] of [[undefined, [false, false]], [{thinking:true}, [true, true]]]) {
    const bodies = [];
    const fetchImpl = async (url, opts) => {
      if (url.includes('/models')) return Response.json(models);
      bodies.push(JSON.parse(opts.body));
      return bodies.length === 1 ? Response.json({choices:[{finish_reason:'length',message:{content:'',reasoning_content:'Thinking about the scene...'}}]})
        : Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(roll)}}]});
    };
    assert.deepEqual(await requestProposal({...req,profile,fetchImpl}),roll);
    assert.deepEqual(bodies.map(body=>body.enable_thinking),expected);
  }
});

test('a private guide stays private: branch and schedule leaks get one repair, then a sealed OOC answer', async () => {
  const sequence = (replies, seen = []) => async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json(models);
    seen.push(JSON.parse(options.body).messages[0].content);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(replies.shift()) } }] });
  };
  const guide = 'HIDDEN TRUTH: the courier arrives at 01:35. If the player does nothing, the ledger is sold.';
  const leak = { kind: 'narrate', text: 'It depends entirely on what you do. If you warn the clerk, the ledger will be held. If you do nothing, the ledger goes with the sale.' };
  const seen = [];
  const sealed = await requestProposal({ ...req, action: 'OOC: What happens to the ledger in the end?', scenarioGuide: guide, fetchImpl: sequence([leak, leak], seen) });
  assert.match(sealed.text, /^\(OOC\) That hasn’t been decided in play yet/);
  assert.equal(seen.length, 2);
  assert.match(seen[0], /never quote or hint at its hidden facts/);
  assert.match(seen[1], /revealed private scenario information/);
  const fixed = { kind: 'narrate', text: 'The hall stays quiet. Nobody else has come in.' };
  assert.deepEqual(await requestProposal({ ...req, action: 'I wait by the door.', scenarioGuide: guide,
    fetchImpl: sequence([{ kind: 'narrate', text: 'The hall stays quiet. The courier is not scheduled to arrive until 01:35.' }, fixed]) }), fixed);
  // Without a private guide, ordinary conditional rules talk is untouched.
  const rules = { kind: 'narrate', text: '(OOC) If you spend blood, you heal. If you speak, the effect ends.' };
  assert.deepEqual(await requestProposal({ ...req, action: 'OOC: How does healing work?', fetchImpl: sequence([rules]) }), rules);
});

test('a question gets an answer first: no roll until the player declares the action', async () => {
  const { questionOnly, checkOffer } = require('../src/narration-audit.js');
  for (const text of ['Can I climb over it?', 'Is the gate locked? How high is it?', 'Kann ich darüber klettern?', 'OOC: what does Athletics cover?'])
    assert.equal(questionOnly(text), true, text);
  for (const text of ['I climb over the gate.', 'I climb over it. Will it hold?', 'I ask Noor, "Can you open it?"', 'Climb over it!'])
    assert.equal(questionOnly(text), false, text);
  const climb = { ...req, action: 'Can I climb over it?', character: { name: 'Mara', attributes: { Dexterity: 2 }, abilities: { Athletics: 2 } } };
  const gate = { kind: 'roll', attribute: 'Dexterity', ability: 'Athletics', difficulty: 7, stakes: 'Climb the welded gate quietly.' };
  const answer = { kind: 'narrate', text: 'The gate is about two metres of welded steel; a quiet climb would take some agility.' };
  const sequence = (replies, seen) => async (url, options) => {
    if (url.endsWith('/models?downloaded=true')) return Response.json(models);
    const body = JSON.parse(options.body);
    seen.push({ system: body.messages[0].content, context: JSON.parse(body.messages[1].content) });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(replies[Math.min(seen.length - 1, replies.length - 1)]) } }] });
  };
  let seen = [];
  assert.deepEqual(await requestProposal({ ...climb, fetchImpl: sequence([gate, answer], seen) }), answer);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].context.playerIsAsking, true);
  assert.match(seen[0].system, /THE PLAYER IS ONLY ASKING/);
  assert.match(seen[1].system, /previous reply requested a roll, but the player only asked a question/);
  seen = [];
  assert.deepEqual(await requestProposal({ ...climb, fetchImpl: sequence([gate], seen) }),
    { kind: 'narrate', text: 'That would take a Dexterity + Athletics roll at difficulty 7 (Climb the welded gate quietly). Do you want to try?' });
  assert.equal(checkOffer(gate, 'Kann ich darüber klettern?', 'de'), 'Das wäre ein Wurf auf Dexterity + Athletics, Schwierigkeit 7 (Climb the welded gate quietly). Willst du es versuchen?');
  // A declared action with a question attached still rolls.
  seen = [];
  assert.deepEqual(await requestProposal({ ...climb, action: 'I climb over the gate. Will it hold?', fetchImpl: sequence([gate], seen) }), { ...gate, stakes: gate.stakes });
  assert.equal(seen[0].context.playerIsAsking, undefined);
});

test('a difficulty sent as a quoted number is read as that number', async () => {
  assert.deepEqual(await requestProposal({ ...req, fetchImpl: fake({ ...roll, difficulty: '7' }) }), { ...roll, difficulty: 7 });
  await assert.rejects(() => requestProposal({ ...req, fetchImpl: fake({ ...roll, difficulty: 'hard' }) }), /unsupported mechanics/);
});

test('the Storyteller sees the whole V20 sheet: identity, advantages, pools and wounds', async () => {
  let sent;
  const character = { name: 'Hailey', clan: 'Toreador', generation: 12, sect: 'Camarilla', nature: 'Visionary', demeanor: 'Bon Vivant',
    disciplines: 'Auspex 2, Presence 1', backgrounds: 'Herd 2, Resources 1', virtues: 'Conscience 3, Self-Control 2, Courage 3',
    humanity: 6, flaws: 'Prey Exclusion (children)', weakness: 'Entranced by beauty.', notes: 'Private player notes',
    damage: { bashing: 2, lethal: 1 }, resources: { blood: 4, bloodMax: 11, willpower: 3, willpowerMax: 5 },
    attributes: { Wits: 3 }, abilities: { Subterfuge: 2 } };
  await requestProposal({ ...req, character, fetchImpl: fake(narrate, (url, options) => { if (url.endsWith('/chat/completions')) sent = JSON.parse(options.body); }) });
  const system = sent.messages[0].content;
  const sheet = JSON.parse(sent.messages[1].content).character;
  assert.equal(sheet.clan, 'Toreador');
  assert.equal(sheet.generation, 12);
  assert.equal(sheet.disciplines, 'Auspex 2, Presence 1');
  assert.equal(sheet.humanity, 6);
  assert.equal(sheet.bloodPool, '4/11');
  assert.equal(sheet.willpower, '3/5');
  assert.deepEqual(sheet.damage, { bashing: 2, lethal: 1 });
  assert.equal(sheet.wound, 'Injured (-1 dice)');
  assert.equal(sheet.notes, undefined, 'free player notes stay out of the prompt');
  assert.match(system, /CHARACTER SHEET:/);
  assert.match(system, /HEALTH: character\.wound/);
});

test('ghouls are framed as living servants and mortals carry no blood pool', async () => {
  const bodies = [];
  const capture = fake(narrate, (url, options) => { if (url.endsWith('/chat/completions')) bodies.push(JSON.parse(options.body)); });
  await requestProposal({ ...req, character: { ...req.character, kind: 'ghoul', clan: 'Ventrue', disciplines: 'Potence 1', resources: { blood: 2, bloodMax: 3 } }, fetchImpl: capture });
  await requestProposal({ ...req, character: { ...req.character, kind: 'mortal', resources: { blood: 2, bloodMax: 3, willpower: 4 } }, fetchImpl: capture });
  const ghoul = JSON.parse(bodies[0].messages[1].content).character;
  assert.equal(ghoul.kind, 'ghoul');
  assert.equal(ghoul.bloodPool, '2/3');
  assert.match(bodies[0].messages[0].content, /GHOUL CHARACTER/);
  const mortal = JSON.parse(bodies[1].messages[1].content).character;
  assert.equal(mortal.bloodPool, undefined);
  assert.equal(mortal.willpower, '4');
  assert.doesNotMatch(bodies[1].messages[0].content, /GHOUL CHARACTER/);
});

test('narration length changes the prose limit and a rolled outcome is narrated as committed', async () => {
  const bodies = [];
  const capture = fake(narrate, (url, options) => { if (url.endsWith('/chat/completions')) bodies.push(JSON.parse(options.body)); });
  await requestProposal({ ...req, fetchImpl: capture });
  await requestProposal({ ...req, narration: 'long', fetchImpl: capture });
  await requestProposal({ ...req, narration: 'nonsense', fetchImpl: capture });
  assert.match(bodies[0].messages[0].content, /no more than 600 characters/);
  assert.match(bodies[1].messages[0].content, /one or two short paragraphs, no more than 1600 characters/);
  assert.doesNotMatch(bodies[1].messages[0].content, /no more than 600 characters/);
  assert.match(bodies[2].messages[0].content, /no more than 600 characters/);
  const outcomes = { botch: 'B.', failure: 'F.', marginal: 'M.', solid: 'The guard looks away.', strong: 'S.' };
  const receipt = { request: { attribute: 'Dexterity', ability: 'Stealth', difficulty: 6, stakes: 'Stay hidden', outcomes },
    result: { dice: [8, 9, 3], difficulty: 6, successes: 2, outcome: 'success' } };
  await requestProposal({ ...req, receipt, narration: 'medium', fetchImpl: capture });
  const last = bodies.at(-1);
  assert.match(last.messages[0].content, /plannedOutcome is the outcome you committed to/);
  assert.deepEqual(JSON.parse(last.messages[1].content).verifiedRoll.plannedOutcome, { level: 'solid', text: 'The guard looks away.' });
});
