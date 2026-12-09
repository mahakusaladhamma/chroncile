const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID:id} = require('node:crypto');
const archive = require('../src/archive-scene.js');
const turns = require('../src/chronicle-turns.js');
const backup = require('../src/chronicle-backup.js');
const {requestProposal} = require('../src/storyteller-provider.js');
const setup = (version = 1) => ({
  id:id(), title:'Archive test', rules:'v20@1', scenarioId:archive.scenarioId,
  ...(version ? {archiveVersion:version} : {}), sheets:[], entries:[], turns:[], seats:[]
});
const start = (table,text) => turns.start(table,null,text,{turn:id(), action:id(), roll:id()},1);
function play(table,text) {
  const resolved = turns.resolveArchiveBeat(start(table,text),id(),2);
  assert.ok(resolved, 'Missing supported beat for ' + text);
  assert.equal(turns.active(resolved),undefined);
  assert.ok(!resolved.entries.some(entry => entry.kind === 'roll'));
  return resolved;
}

test('following Nessa stays at the desk; the service key opens only the route to Noor', () => {
  let table = play(setup(),'I follow Nessa inside.');
  assert.equal(archive.context(table).location,'Front desk');
  assert.match(table.entries.at(-1).text,/Nessa.*front desk/);
  assert.doesNotMatch(table.entries.at(-1).text,/voice|listening room|signed by you/i);
  table = play(table,'I enter the listening room.');
  assert.equal(archive.context(table).location,'Front desk');
  table = play(table,'I use my service shaft key.');
  assert.match(archive.context(table).location,/anteroom/);
  table = play(table,'I enter the listening room.');
  assert.match(archive.context(table).location,/anteroom/);
  table = play(table,'I ask Noor to let me in.');
  assert.equal(archive.context(table).location,'Listening room');
  assert.deepEqual(archive.context(table).npcsPresent,['Noor']);
  assert.deepEqual(archive.context(turns.rollback(table,false)).npcsPresent,[]);
});

test('direct questions do not advance time and inspecting is not custody or knowledge transfer', () => {
  let table = setup();
  const baseline = archive.state(table).custody;
  table = play(table,'Who carried C-12?');
  assert.match(table.entries.at(-1).text,/don’t know/);
  assert.equal(archive.context(table).time,'00:45');
  table = play(play(table,'Ich folge Nessa hinein.'),'I read both records.');
  assert.equal(archive.context(table).time,'01:10');
  table = play(table,'What time is it?');
  assert.match(table.entries.at(-1).text,/01:10/);
  assert.equal(archive.context(table).time,'01:10');
  table = play(play(table,'I use the service shaft key.'),'I use the intercom.');
  table = play(table,'I look inside the box.');
  assert.deepEqual(archive.state(table).custody,baseline);
  assert.deepEqual(archive.context(table).knowsCard,[]);
  table = play(table,'I read the card.');
  assert.deepEqual(archive.context(table).knowsCard,['Eden']);
  assert.deepEqual(archive.state(table).custody,baseline);
  table = play(table,'I ask Noor to keep the card separately.');
  assert.match(archive.state(table).custody.card,/filed separately/);
  assert.equal(archive.state(table).custody.cassette,baseline.cassette);
  assert.deepEqual(archive.state(turns.rollback(table,false)).custody,baseline);
});

test('explicit paperwork skip stops at a choice, survives restore, supports refusal and Undo', () => {
  let table = play(setup(),'I follow Nessa.');
  const before = archive.state(table);
  table = play(table,'I ask Nessa to finish the routine paperwork offscreen and come back when I need to decide whether to accept the courtesy hold.');
  assert.equal(archive.context(table).time,'01:35');
  assert.equal(archive.state(table).hold,'pending');
  assert.equal(archive.state(table).paperwork,true);
  assert.deepEqual(archive.state(table).custody,before.custody);
  assert.equal(archive.state(table).discrepancy,false);
  const localReload = JSON.parse(JSON.stringify(table));
  assert.deepEqual(archive.state(localReload),archive.state(table));
  const restored = backup.restore(backup.serialize(localReload),id());
  assert.deepEqual(archive.state(restored),archive.state(table));
  for (const action of ["What would it cost?", "I'll think about it.", "I don't accept the hold.", 'I say "I accept the hold."', 'I accept the hold but only if I take the tape.', 'I accept the hold and take the tape.']) {
    assert.equal(turns.resolveArchiveBeat(start(restored,action),id(),2),null);
  }
  table = play(restored,'I decline the hold.');
  assert.equal(archive.state(table).hold,'refused');
  const leaving = play(table,'I leave the station.');
  assert.equal(archive.state(leaving).room,'outside');
  assert.equal(archive.state(leaving).hold,'refused');
  assert.deepEqual(archive.state(turns.rollback(turns.rollback(leaving,false),false)),archive.state(restored));
  assert.deepEqual(archive.state(turns.rollback(restored,false)),before);
  const accepted = play(restored,'I accept the hold.');
  assert.equal(archive.state(accepted).hold,'accepted');
  assert.deepEqual(archive.state(accepted).custody,before.custody);
});

test('documented discrepancy stays distinct from a courtesy hold', () => {
  let table = play(play(play(setup(),'I follow Nessa.'),'I compare the two records.'),'I wait for the handover.');
  table = play(table,'I ask Vale for a private hold.');
  assert.equal(archive.context(table).courtesyHold,'pending');
  table = play(table,'I show Vale the redacted contradiction.');
  assert.equal(archive.state(table).discrepancy,true);
  assert.equal(archive.context(table).courtesyHold,'withdrawn');
  assert.match(table.entries.at(-1).text,/no name/i);
  assert.equal(turns.resolveArchiveBeat(start(table,'I accept the hold.'),id(),2),null);
  assert.equal(archive.state(turns.rollback(table,false)).hold,'pending');
});

test('legacy saves do not invent a starting state; invalid scene histories fail restore', () => {
  const legacy = backup.restore(backup.serialize(setup(0)),id());
  assert.equal(archive.state(legacy),null);
  assert.equal(turns.resolveArchiveBeat(start(legacy,'I follow Nessa.'),id(),2),null);
  const good = backup.serialize(play(setup(),'I follow Nessa.'));
  const corrupted = JSON.parse(good);
  corrupted.chronicle.turns[0].archiveBeat = 'accept';
  assert.throws(()=>backup.restore(JSON.stringify(corrupted),id()),/Invalid archive scene transition/);
  delete corrupted.chronicle.archiveVersion;
  assert.throws(()=>backup.restore(JSON.stringify(corrupted),id()),/version is missing/);
});

test('model deltas cannot alter tracked state; compacted prompts retain the authoritative snapshot', async () => {
  const archiveScene = archive.context(play(play(setup(),'I follow Nessa.'),'I skip the routine paperwork.'));
  const reply = {kind:'narrate',text:'Vale looks at his cart.'};
  let onContext;
  let posted;
  const req = {
    model:'local-model', action:'What does Vale look like?', archiveScene, historyLimit:36,
    entries:Array.from({length:36},(_,index)=>({kind:'narration',text:('Vale entry ' + index + ' ').repeat(100)})),
    compaction:{window:4096, threshold:75}, profile:{max_tokens:256}, onContext:report=>{onContext = report;}
  };
  const fetchFor = result => async (url,options) => {
    if (url.endsWith('downloaded=true')) return Response.json({data:[{id:req.model,downloaded:true,recipe:'llamacpp',labels:['chat']}]});
    posted = JSON.parse(options.body);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]});
  };
  assert.deepEqual(await requestProposal({...req,fetchImpl:fetchFor(reply)}),reply);
  assert.ok(onContext.compacted);
  assert.deepEqual(JSON.parse(posted.messages[1].content).archiveScene,archiveScene);
  assert.match(posted.messages[0].content,/archiveScene is current authoritative state/);
  await assert.rejects(requestProposal({...req,fetchImpl:fetchFor({...reply,archiveBeat:'accept'})}),/unsupported mechanics/);
});

test('free narration catches explicit false changes but permits questions, options and old records', () => {
  const snapshot = archive.context(play(play(setup(),'I follow Nessa.'),'I skip routine paperwork.'));
  const bad = new Map([
    ['Nessa ushers you straight into the listening room.','room'],
    ['You sign the release; Vale folds it away.','signature'],
    ['You agreed to the courtesy hold.','hold'],
    ['The private hold is confirmed.','hold'],
    ['Vale hands you the cassette.','custody'],
    ['01:55. Nessa pulls up a chair.','clock'],
    ['The clock now reads 01:10.','clock'],
    ['“Magpie,” he says.','unseen-card']
  ]);
  for (const [prose,reason] of bad) assert.equal(archive.narrationConflict(snapshot,prose),reason,prose);
  for (const prose of [
    '01:35. Vale leans against the desk.',
    'Friday’s register reads “RETURNED 01:10 – C-12.”',
    '“The cassette stays in the listening room,” says Nessa.',
    'Vale asks whether you accept the hold.',
    '“If you accept the hold, it stays with the station.”',
    '“Did you sign the form?” Vale asks.',
    'You did not sign the form. The offer is still open.'
  ]) assert.equal(archive.narrationConflict(snapshot,prose),'',prose);
});

test('one repair request rejects invented commitments without replaying the rejected prose', async () => {
  const snapshot = archive.context(play(play(setup(),'I follow Nessa.'),'I skip routine paperwork.'));
  const safe = {kind:'narrate',text:'Vale considers the counteroffer. “What would the public record say?”'};
  const rejected = {kind:'narrate',text:'You sign the release. Vale agrees to hold the cassette.'};
  const requests = [];
  const reasons = [];
  const fetchFor = (...results) => async (url,options) => {
    if (url.endsWith('downloaded=true')) return Response.json({data:[{id:'local-model',downloaded:true,recipe:'llamacpp',labels:['chat']}]});
    requests.push(JSON.parse(options.body));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(results.shift())}}]});
  };
  const options = {model:'local-model',action:'Would a neutral record work instead?',archiveScene:snapshot,
    systemPrompt:'The sealed card reads A. Keir / Magpie / internal only.',
    entries:[{kind:'narration',text:'Earlier, the GM guessed Magpie.'}],onRetry:reason=>reasons.push(reason)};
  assert.deepEqual(await requestProposal({...options,fetchImpl:fetchFor(rejected,safe)}),safe);
  assert.deepEqual(reasons,['continuity']);
  assert.equal(requests.length,2);
  assert.ok(requests.every(body=>!JSON.stringify(body).includes('Magpie') && !JSON.stringify(body).includes('A. Keir')));
  assert.match(requests[1].messages[0].content,/archive scene \(signature\)/);
  assert.doesNotMatch(JSON.stringify(requests[1]), /You sign the release/);
  await assert.rejects(requestProposal({...options,fetchImpl:fetchFor(rejected,rejected)}),/archive scene \(signature\)/);
});

test('invalid graded branches are rejected before any roll; archive OOC does not roll', async () => {
  const archiveScene = archive.context(play(play(setup(),'I follow Nessa.'),'I skip routine paperwork.'));
  const good = {kind:'roll',attribute:'Manipulation',ability:'Subterfuge',difficulty:7,stakes:'Win agreement to discuss options',
    outcomes:{botch:'Vale loses patience.',failure:'Vale does not budge.',marginal:'Vale hears you out.',solid:'Vale reads the draft.',strong:'Vale agrees to discuss a receipt.'}};
  const bad = {...good,outcomes:{...good.outcomes,strong:'You now hold the cassette.'}};
  const fetchFor = reply => async (url,options) => url.endsWith('downloaded=true')
    ? Response.json({data:[{id:'local-model',downloaded:true,recipe:'llamacpp',labels:['chat']}]})
    : Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]});
  const options = {model:'local-model',action:'I try to persuade Vale to discuss the draft.',graded:true,archiveScene,
    character:{name:'Eden',attributes:{Manipulation:3},abilities:{Subterfuge:2}}};
  await assert.rejects(requestProposal({...options,fetchImpl:fetchFor(bad)}),/archive scene \(custody\)/);
  await assert.rejects(requestProposal({...options,action:'OOC: What did I sign?',fetchImpl:fetchFor(good)}),/without a roll/);
  assert.equal((await requestProposal({...options,fetchImpl:fetchFor(good)})).kind,'roll');
});
