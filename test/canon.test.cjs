const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const canon = require('../src/chronicle-canon.js');
const {requestProposal} = require('../src/storyteller-provider.js');
const backup = require('../src/chronicle-backup.js');
const files = [
  ['policy','POLICY.md','Keep unresolved events open.'],
  ['ledger','events.md','# Night 4\n\nFor the Negatives, Mara asked Rowan to return the sealed envelope to locker 12.\n\nThe later evening ended without delivery.'],
  ['character','characters/rowan.md','Rowan starts as a mortal.'],
  ['world','world.md','The station closes at dawn.'],
  ['pending','pending.md','The appointment at the station remains open.']
].map(([role,path,text])=>({role,path,text}));
const snapshot = {format:canon.format,repository:'Example/Fixture',branch:'main',commit:'a'.repeat(40),sources:files};
const fixture = {id:'11111111-1111-4111-8111-111111111111',title:'Fixture',rules:'v20@1',seats:[],entries:[]};
test('offline Negatives retrieval returns exact committed line, unknown does not invent an answer', () => {
  const clean = canon.parse(JSON.stringify(snapshot));
  const result = canon.lookup(clean,'Was war mit den Negatives?');
  assert.match(result.passages[0].text,/sealed envelope to locker 12/);
  assert.equal(result.passages[0].start,3);
  assert.equal(canon.link(result,result.passages[0]),'https://github.com/Example/Fixture/blob/'+snapshot.commit+'/events.md#L3-L3');
  assert.deepEqual(canon.lookup(clean,'Beatrice Llewellyn').passages,[]);
  assert.equal(canon.lookup(clean,'Beatrice Llewellyn',{forModel:true}).queryMatched,false);
  assert.deepEqual(canon.lookup(clean,'Negatives',{forModel:true}).passages.map(row=>row.role),['ledger','policy','pending']);
});
test('reject incomplete snapshot, unsafe path, duplicate source and unsafe extra fields', () => {
  for (const bad of [{...snapshot,commit:'latest'}, {...snapshot,sources:files.slice(1)}, {...snapshot,sources:[...files,files[0]]},
    {...snapshot,sources:[...files,{...files[0],path:'../private.md'}]}, {...snapshot,credentials:'bad'}]) assert.throws(()=>canon.validate(bad));
});
test('backup preserves pinned canon and reviewed checkpoint without changing the existing save identity', () => {
  const canonCheckpoint = {commit:snapshot.commit, scene:'Outside the station.', threads:'Return the sealed envelope.'};
  const text = backup.serialize({...fixture,canon:snapshot,canonCheckpoint});
  const result = backup.restore(text,'22222222-2222-4222-8222-222222222222');
  assert.deepEqual(result.canon,snapshot);
  assert.deepEqual(result.canonCheckpoint,canonCheckpoint);
  assert.notEqual(result.id,fixture.id);
});
test('AI sees selected canon separately from recent speculation and cannot cite a missing passage', async () => {
  const packet = canon.lookup(snapshot,'What was the Negatives commission?',{forModel:true});
  let reply = {kind:'narrate',text:'Mara asked for a sealed envelope to go to locker 12.',sources:['C1']};
  let calls = 0;
  const fetchImpl = async (url, opts) => {
    if (url.includes('/models')) return Response.json({data:[{id:'local',downloaded:true,recipe:'llamacpp'}]});
    ++calls;
    const {messages} = JSON.parse(opts.body);
    assert.match(messages[0].content,/ambiguous or contradictory/);
    const context = JSON.parse(messages[1].content);
    assert.equal(context.pinnedCanon.commit, snapshot.commit);
    assert.match(context.pinnedCanon.passages[0].text,/locker 12/);
    assert.match(context.worldJournal[0].text,/photographer/);
    assert.equal(context.localResumeCheckpoint.scene,'At the station');
    assert.doesNotMatch(messages[1].content,/PRIVATE TEST/);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]});
  };
  const args = {model:'local',action:'What was the Negatives commission?',canon:packet, fetchImpl,
    checkpoint:{commit:snapshot.commit,scene:'At the station',threads:''},
    entries:[{kind:'narration',text:'Rumor: a photographer was involved.'},{kind:'narration',audience:'other',text:'PRIVATE TEST'}]};
  assert.deepEqual((await requestProposal(args)).sourceIds,['C1']);
  reply = {...reply,sources:['C99']};
  await assert.rejects(requestProposal(args));
  assert.equal(calls,3);
});
test('packer pins a synthetic Git commit and excludes dirty contents', async () => {
  const {makeSnapshot} = await import('../canon-pack.mjs');
  const cwd = fs.mkdtempSync(join(os.tmpdir(),'chronicle-canon-'));
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  try {
    git('init','-b','main');
    git('remote','add','origin','https://github.com/Example/Fixture.git');
    for (const item of files) {
      if (item.path.includes('/')) fs.mkdirSync(join(cwd,item.path.split('/')[0]),{recursive:true});
      fs.writeFileSync(join(cwd,item.path),item.text);
    }
    git('add','--all');
    git('-c','user.name=Canon Test','-c','user.email=canon@example.invalid','-c','commit.gpgsign=false','commit','-m','synthetic ledger');
    fs.writeFileSync(join(cwd,'events.md'),'DIRTY');
    const before = git('status','--porcelain');
    const result = makeSnapshot(cwd,'main',files.map(({path,role})=>({path,role})));
    assert.equal(result.commit,git('rev-parse','HEAD'));
    assert.equal(result.repository,snapshot.repository);
    assert.equal(result.sources[1].text,files[1].text);
    assert.equal(git('status','--porcelain'),before);
  } finally { fs.rmSync(cwd,{recursive:true,force:true}); }
});

function replyViaLocalModel(body, check = () => {}) {
  return async (url, opts) => {
    if (url.includes('/models')) return Response.json({data:[{id:'local',downloaded:true,recipe:'llamacpp'}]});
    check(JSON.parse(opts.body));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(body)}}]});
  };
}
test('recover Gemma-style inline IDs, including groups and duplicates, but reject unknown IDs anywhere', async () => {
  const action = 'Negatives';
  const packet = canon.lookup(snapshot,action,{forModel:true});
  const args = {model:'local',action,canon:packet};
  const text = 'Locker 12 (Sources: [C1], [C2, C1]).';
  const restored = await requestProposal({...args,fetchImpl:replyViaLocalModel({kind:'narrate',text,sources:['C2']})});
  assert.deepEqual(restored.sourceIds,['C2','C1']);
  const inlineOnly = await requestProposal({...args,fetchImpl:replyViaLocalModel({kind:'narrate',text})});
  assert.deepEqual(inlineOnly.sourceIds,['C1','C2']);
  for (const body of [
    {kind:'narrate',text:'Fake source [C99].'},
    {kind:'narrate',text:'Fake mixed source [C1, C99].',sources:['C1']},
    {kind:'narrate',text:'Fake structured source.',sources:['C99']},
    {kind:'narrate',text:'Wrong type.',sources:[1]}
  ]) await assert.rejects(requestProposal({...args,fetchImpl:replyViaLocalModel(body)}),/not supplied/);
});
test('read-only question omits game-state context and cannot accept a check, even on retry', async () => {
  const action = 'Negatives';
  const packet = canon.lookup(snapshot,action,{forModel:true});
  let completions = 0;
  const args = {model:'local',action,canon:packet,reference:true,
    entries:[{kind:'narration',text:'Do not include this local speculation.'}],
    character:{name:'Rowan',attributes:{Dexterity:3},abilities:{Stealth:2}}};
  const valid = {kind:'narrate',text:'Mara wants the envelope returned.',sources:['C1']};
  const omitGameContext = ({messages}) => {
    const context = JSON.parse(messages[1].content);
    assert.equal(context.readOnlyCanonQuestion,true);
    assert.deepEqual(context.worldJournal,[]);
    assert.equal(context.character,null);
    assert.equal(context.verifiedRoll,null);
    assert.match(messages[0].content,/READ-ONLY CANON QUESTION/);
  };
  assert.deepEqual((await requestProposal({...args,fetchImpl:replyViaLocalModel(valid,omitGameContext)})).sourceIds,['C1']);
  await assert.rejects(requestProposal({...args,fetchImpl:replyViaLocalModel({
    kind:'roll',attribute:'Dexterity',ability:'Stealth',difficulty:6,stakes:'Automatic roll'
  },(body)=>{++completions;omitGameContext(body);})}),/cannot roll dice/);
  assert.equal(completions,2);
});
test('read-only no-match stops before any model traffic', async () => {
  const packet = canon.lookup(snapshot,'Zeraphilo',{forModel:true});
  let attempts = 0;
  await assert.rejects(requestProposal({model:'local',action:'Zeraphilo',canon:packet,reference:true,
    fetchImpl:async()=>{++attempts;throw Error('Network should not be reached.');}}),/No matching canon/);
  assert.equal(attempts,0);
});
