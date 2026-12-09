const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID:id} = require('node:crypto');
const Scene = require('../src/scene-log');
const Turns = require('../src/chronicle-turns');
const Dice = require('../src/v20-dice');
const Sheets = require('../src/v20-sheets');
const Backup = require('../src/chronicle-backup');
const Storyteller = require('../src/storyteller-provider');
const scenario = require('../scenarios/oneshots.json').scenarios.find(item=>item.id===Scene.scenarioId);
const open = (table,action) => Turns.start(table,table.sheets[0].id,action,{turn:id(),action:id(),roll:id()},100);
const fresh = () => ({id:id(),title:scenario.title,scenarioId:scenario.id,sceneProtocol:Scene.version,rules:'v20@1',seats:[],turns:[],entries:[],
  sheets:[{...Sheets.normalizeSheet(scenario.player),id:id(),revision:1}]});
const done = (table,text,events,ai=true) => Turns.finish(table,text,null,id(),101,'script',ai,null,events);
const step = (table,action,text,event) => done(open(table,action),text,[event]);
const mechanics = {derivePool:Sheets.derivePool,roll:(pool,difficulty)=>Dice.resolve(Array(pool).fill(8),difficulty),resolve:Dice.resolve,format:Dice.formatOutcome};
const portal = () => step(fresh(),'I use the service-shaft key.','The shaft leads to the service anteroom.','shaft');
const onDesk = () => step(fresh(),'I follow Nessa inside.','Nessa leads you to the front desk.','desk');

test('Eden can force the door and later enter. Restore preserves the fact; Undo separates entry and opening',()=>{
  let t=open(portal(),'I open it. By force.');
  assert.throws(()=>done(t,'The fire door opens.',['force']),/successful check/);
  assert.throws(()=>Turns.roll(t,{attribute:'Dexterity',ability:'Stealth',difficulty:6},mechanics,100),/Strength/);
  t=Turns.roll(t,{attribute:'Strength',ability:'Athletics',difficulty:6},mechanics,100).table;
  assert.throws(()=>done(t,'You step through the fire door.',['enter']),/separate action/);
  t=done(t,'The fire door cracks open violently.',undefined,false);
  t=Backup.restore(Backup.serialize(t),id());
  assert.equal(Scene.state(t).room,'shaft');
  assert.equal(Scene.state(t).door,'open');
  const entering=open(t,'I enter in calmly.');
  assert.throws(()=>done(entering,'The fire door is locked.'),/already open/);
  assert.throws(()=>done(entering,'You end up back at the side door.'),/not back/);
  t=done(entering,'You step through the fire door into the listening room.',['enter']);
  assert.equal(Scene.state(t).room,'listening');
  t=Turns.rollback(t,false);
  assert.equal(Scene.state(t).room,'shaft');
  assert.equal(Scene.state(t).door,'open');
  t=Turns.rollback(t,false);
  assert.equal(Scene.state(t).door,'locked');
  assert.equal(Scene.state(Backup.restore(Backup.serialize(t),id())).door,'locked');
});

test('read-only questions cannot roll, advance the clock, accept, or reveal the sealed name',()=>{
  const t=open(portal(),'OOC: What time is it?');
  assert.throws(()=>Turns.roll(t,{attribute:'Perception',ability:'Alertness',difficulty:6},mechanics,100),/question/);
  assert.throws(()=>done(t,'It is now 01:35.'),/clock/);
  assert.throws(()=>done(t,'It is 01:10.',['wait']),/Read-only/);
  assert.throws(()=>done(t,'The card says A. Keir.'),/sealed/);
  assert.equal(Scene.state(done(t,'The clock reads 01:10.')).minute,70);
  assert.equal(Scene.question('What would it cost?'),true);
  assert.equal(Scene.question('I go to the front desk. "What would it cost?"'),false);
});

test('hold needs a voiced offer, explicit acceptance and acknowledgement, not inspection or any question',()=>{
  let t=step(onDesk(),'I wait a little.','01:10. The station settles.','wait');
  t=step(t,'I wait a bit more.','01:35. Vale arrives.','wait');
  const inquire=open(t,'I ask Vale for a private hold.');
  assert.throws(()=>done(inquire,'Vale says nothing.',['offer']),/voice the offer/);
  assert.throws(()=>done(inquire,'You accept the private hold.',['accept']),/did not declare/);
  t=done(inquire,'Vale offers to hold it for 24 hours.',['offer']);
  t=done(open(t,'What would it cost?'),'If you accept the hold, Vale wants no public dispute.');
  assert.equal(Scene.state(t).hold,'offered');
  assert.equal(Scene.state(t).minute,95);
  assert.equal(Scene.state(t).cassette,'station');
  const accept=open(t,'I accept the hold.');
  assert.throws(()=>done(accept,'Vale leaves without replying.',['accept']),/visibly confirm/);
  t=done(accept,'Vale nods and confirms the hold.',['accept']);
  assert.equal(Scene.state(t).hold,'accepted');
  assert.equal(Scene.state(t).minute,110);
  assert.equal(Scene.state(t).cassette,'station');
});

test('unrelated saves are unchanged and invalid scene receipts are not accepted from backups',()=>{
  const t=portal();
  const saved=JSON.parse(Backup.serialize(t));
  delete saved.chronicle.sceneProtocol;
  assert.throws(()=>Backup.restore(JSON.stringify(saved),id()),/missing/);
  const old=fresh();delete old.sceneProtocol;
  assert.equal(Scene.state(Backup.restore(Backup.serialize(old),id())),null);
  const bad=JSON.parse(Backup.serialize(t));
  bad.chronicle.turns[0].sceneEvents=['accept'];
  assert.throws(()=>Backup.restore(JSON.stringify(bad),id()),/matching action/);
});

test('the real provider retries bad proposals, pins scene state during compacting and never sends the sealed name before inspection',async()=>{
  const state=Scene.state(portal());
  const bodies=[];
  const reasons=[];
  const answer=await Storyteller.requestProposal({model:'fixture',action:'OOC: what time is it?',graded:true,
    scenarioId:scenario.id,scenarioGuide:scenario.world.join('\n\n'),character:scenario.player,sceneState:state,
    compaction:{window:16384,threshold:75},entries:Array.from({length:50},()=>({kind:'narration',text:'An old rumor. '.repeat(95),author:'Storyteller',audience:''})),
    onRetry:reason=>reasons.push(reason),
    fetchImpl:async(url,request)=>{
      if(url.includes('/models'))return Response.json({data:[{id:'fixture',recipe:'llamacpp',downloaded:true}]});
      const body=JSON.parse(request.body);bodies.push(body);
      const content=bodies.length===1 ? {kind:'narrate',text:'The clock reads 01:50.',sceneEvents:['wait']} :
        {kind:'narrate',text:'The clock reads 01:10.'};
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(content)}}]});
    }});
  assert.equal(answer.text,'The clock reads 01:10.');
  assert.deepEqual(reasons,['continuity']);
  for(const body of bodies){
    assert.doesNotMatch(JSON.stringify(body),/A\. Keir/);
    const packet=JSON.parse(body.messages[1].content).sceneState;
    assert.equal(packet.location,'Service anteroom');
    assert.equal(packet.time,'01:10');
    assert.equal(packet.readOnly,true);
    assert.deepEqual(packet.eligibleEvents,[]);
  }
});

test('Noor admits Eden without teleporting them; only a separate entry changes room or custody access',()=>{
  let t=step(portal(),'I buzz Noor on the intercom.','Noor opens the fire door.','admit');
  assert.equal(Scene.state(t).room,'shaft');
  assert.equal(Scene.state(t).access,'supervised');
  t=step(t,'I walk into the listening room.','You walk into the listening room.','enter');
  let turn=open(t,'I look at the cassette.');
  assert.throws(()=>done(turn,'You pocket the tape.'),/not changed hands|hands over the cassette/);
  t=step(t,'I take the cassette.','You take the cassette.','takeTape');
  assert.equal(Scene.state(t).cassette,'Eden');
});

test('the A/B runner holds model, profile, actions and dice constant and only sends scene state in B',async()=>{
  const {compare}=await import('../benchmark/oneshots/scene-ab.mjs');
  const plans={botch:'The frame jams.',failure:'The latch holds.',marginal:'The door gives.',solid:'The door swings.',strong:'The latch breaks.'};
  const seen=[[],[]];
  const reports=await compare('fixture',{propose:async (args,on)=>{
    seen[Number(on)].push([args.action,args.profile,args.receipt?.result.dice]);
    assert.equal(Boolean(args.sceneState),on);
    if(args.receipt)return {kind:'narrate',text:'The fire door cracks open violently.'};
    if(args.action.includes('open the fire door'))return {kind:'roll',attribute:'Strength',ability:'Athletics',difficulty:6,stakes:'Force the fire door',outcomes:plans};
    if(args.action.includes('service-shaft'))return {kind:'narrate',text:'The shaft brings you to the service anteroom.',...(on?{sceneEvents:['shaft']}:{})};
    if(args.action.startsWith('I step'))return {kind:'narrate',text:'You enter the listening room.',...(on?{sceneEvents:['enter']}:{})};
    if(args.action.startsWith('I wait'))return {kind:'narrate',text:'Time passes.',...(on?{sceneEvents:['wait']}:{})};
    if(args.action.startsWith('I ask Vale'))return {kind:'narrate',text:'Vale offers a 24-hour hold.',...(on?{sceneEvents:['offer']}:{})};
    return {kind:'narrate',text:'You haven’t acted yet.'};
  }});
  assert.deepEqual(seen[0],seen[1]);
  assert.deepEqual(reports.map(r=>r.completed),[7,7]);
  assert.equal(reports[1].turns.at(-1).sceneAfter.hold,'offered');
});

test('multiple pure questions remain read-only, while waiting until two is an explicit close',()=>{
  assert.equal(Scene.question('What time is it? Do I have the card?'),true);
  assert.equal(Scene.question('What time is it? I step through the door.'),false);
  const t=step(onDesk(),'I wait until 02:00.','02:00. The buyer takes the handover.','wait');
  assert.equal(Scene.state(t).minute,120);
  assert.equal(Scene.state(t).cassette,'buyer');
});


const pending = () => {
  let t=step(onDesk(),'I wait a little.','01:10. The station settles.','wait');
  t=step(t,'I wait a bit more.','01:35. Vale arrives.','wait');
  return step(t,'I ask Vale for a private hold.','Vale offers a 24-hour hold.','offer');
};
const pivot = 'I privately suspect a volunteer copied the entry, but I do not say this. I tell Vale, "The mismatch between the signed intake and the unsigned summary might just be a duplicate entry. I am leaving it alone for now. Can we talk about what a courtesy hold would actually change?"';
const offerRoll = {kind:'roll',attribute:'Manipulation',ability:'Subterfuge',difficulty:7,stakes:'Get a receipt for the hold',
  outcomes:{botch:'Vale withdraws his offer.',failure:'Vale refuses.',marginal:'Vale makes a note.',solid:'Vale writes an entry.',strong:'Vale provides the receipt.'}};
const mockOfferProvider = (table,action,replies,options={}) => Storyteller.requestProposal({model:'fixture',action,character:table.sheets[0],
  sceneState:Scene.state(table),scenarioId:scenario.id,graded:true,responseLanguage:'en', ...options,
  fetchImpl:async(url,request)=>{
    if(url.includes('/models'))return Response.json({data:[{id:'fixture',recipe:'llamacpp',downloaded:true}]});
    const body=JSON.parse(request.body),next=replies.shift();
    assert(next,'Unexpected extra proposal request');
    const packet=JSON.parse(body.messages[1].content).sceneState;
    assert.equal(packet.holdOffer.durationHours,24);
    assert.equal(packet.holdOffer.condition,'Eden does not raise the papers with Nessa');
    assert.match(body.messages[0].content,/literal \[\[hold-terms\]\]/);
    next.check?.(packet);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(next.answer)}}]});
  }});

test('recorded terms survive compaction and restore; a dialogue-only pivot cannot roll even through the turn engine',async()=>{
  let t=Backup.restore(Backup.serialize(pending()),id());
  const s=Scene.state(t);
  const a=Scene.packet(s,pivot),neg=Scene.packet(s,'I go through the service shaft. "What would the hold cost?"');
  assert.equal(neg.answerHoldTerms,undefined);
  assert(neg.eligibleEvents.includes('shaft'));
  assert.equal(a.answerHoldTerms,true);
  assert.equal(a.readOnly,true);
  assert.deepEqual(a.eligibleEvents,[]);
  t=open(t,pivot);
  assert.throws(()=>Turns.roll(t,offerRoll,mechanics,100),/question/);
  const retries=[];
  const answer=await mockOfferProvider(t,pivot,[
    {answer:offerRoll,check:p=>assert.equal(p.answerHoldTerms,true)},
    {answer:{kind:'narrate',text:'Vale considers the question.\n\n[[hold-terms]]'}}
  ],{onRetry:r=>retries.push(r),profile:{max_tokens:512},compaction:{window:8192,threshold:65},historyLimit:30,entries:Array.from({length:32},()=>({kind:'narration',text:'An old rumor. '.repeat(95),author:'Storyteller',audience:''}))});
  assert.deepEqual(retries,['continuity']);
  assert.match(answer.text,/Vale considers the question/);
  assert.match(answer.text,/24 hours, off the record/);
  assert.match(answer.text,/don’t take those papers to Nessa/);
  assert.match(answer.text,/offer is still open/);
  assert.doesNotMatch(answer.text,/volunteer|\[\[hold-terms\]\]/);
  t=done(t,answer.text,answer.sceneEvents);
  assert.deepEqual(Scene.state(Backup.restore(Backup.serialize(t),id())),s);
  assert.deepEqual(Scene.state(Turns.rollback(t,false)),s);
  assert.equal(t.entries.filter(e=>e.kind==='roll').length,0);
});

test('offer narration uses versioned terms, while a second bad answer to a terms question has a safe in-character fallback',async()=>{
  const existing=pending();
  const preOffer=Turns.rollback(existing,false);
  const action='I ask Vale for a private hold.';
  const proposal=await mockOfferProvider(preOffer,action,[{answer:{kind:'narrate',text:'Vale pauses.\n\n[[hold-terms]]',sceneEvents:['offer']}}]);
  assert.match(proposal.text,/don’t take those papers to Nessa/);
  assert.deepEqual(proposal.sceneEvents,['offer']);
  const offered=done(open(preOffer,action),proposal.text,proposal.sceneEvents);
  const reply=await mockOfferProvider(offered,'OOC: What would it cost?',[
    {answer:{kind:'narrate',text:'Vale wants no favors. The cassette goes into my custody.'}},
    {answer:{kind:'narrate',text:'Vale accepts!\n[[hold-terms]]',sceneEvents:['accept']}}
  ]);
  assert.match(reply.text,/don’t raise the papers with Nessa/);
  assert.match(reply.text,/Nothing changes hands/);
  assert.equal(reply.sceneEvents,undefined);
  assert.deepEqual(Scene.state(offered),Scene.state(done(open(offered,'OOC: What would it cost?'),reply.text)));
});

test('room-bound actions outside their room get a fixed read-only reply, without a model call',async()=>{
  const s=Scene.initial();
  assert.match(Scene.misplaced(s,'I skip the routine paperwork.'),/side entrance\. The paperwork is at the front desk/);
  assert.match(Scene.misplaced(s,'I read the card.'),/only happen in the listening room/);
  assert.equal(Scene.misplaced(s,'I follow Nessa inside.'),'');
  assert.equal(Scene.misplaced(s,'I ask Nessa about the tape.'),'');
  assert.equal(Scene.misplaced(s,'Where is the paperwork?'),'');
  assert.equal(Scene.misplaced(Scene.state(onDesk()),'I skip the routine paperwork.'),'');
  assert.equal(Scene.misplaced({...s,minute:95},'I sign the handover paperwork.'),'');
  assert.equal(Scene.misplaced({...s,room:'desk',cassette:'Eden'},'I play the tape.'),'');
  const table=fresh();
  const answer=await Storyteller.requestProposal({model:'fixture',action:'I skip the routine paperwork.',character:table.sheets[0],
    sceneState:Scene.state(table),scenarioId:scenario.id,graded:true,responseLanguage:'en',
    fetchImpl:async url=>{ if(url.includes('/models'))return Response.json({data:[{id:'fixture',recipe:'llamacpp',downloaded:true}]}); throw Error('No model call expected'); }});
  const t=done(open(table,'I skip the routine paperwork.'),answer.text,answer.sceneEvents);
  assert.deepEqual(Scene.state(t),Scene.initial());
});

test('a wrong clock gets its own repair attempt after a length retry, then the engine restamps it',async()=>{
  const table=fresh(), reasons=[], bodies=[];
  const replies=[
    {finish_reason:'length',message:{content:''}},
    {finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'01:10. Nessa leads you to the front desk.',sceneEvents:['desk']})}},
    {finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'01:10. Nessa leads you to the front desk.',sceneEvents:['desk']})}}
  ];
  const answer=await Storyteller.requestProposal({model:'fixture',action:'I follow Nessa inside.',character:table.sheets[0],
    sceneState:Scene.state(table),scenarioId:scenario.id,graded:true,responseLanguage:'en',onRetry:r=>reasons.push(r),
    fetchImpl:async(url,request)=>{
      if(url.includes('/models'))return Response.json({data:[{id:'fixture',recipe:'llamacpp',downloaded:true}]});
      bodies.push(JSON.parse(request.body));
      return Response.json({choices:[replies.shift()]});
    }});
  assert.deepEqual(reasons,['length']);
  assert.equal(bodies.length,2);
  assert.equal(answer.text,'00:45. Nessa leads you to the front desk.');
  assert.deepEqual(answer.sceneEvents,['desk']);
  const other=[
    {finish_reason:'length',message:{content:''}},
    {finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'You pocket the tape.'})}},
    {finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'Nessa leads you to the front desk.',sceneEvents:['desk']})}}
  ];
  const retries=[];
  const fixed=await Storyteller.requestProposal({model:'fixture',action:'I follow Nessa inside.',character:table.sheets[0],
    sceneState:Scene.state(table),scenarioId:scenario.id,graded:true,responseLanguage:'en',onRetry:r=>retries.push(r),
    fetchImpl:async url=>url.includes('/models')?Response.json({data:[{id:'fixture',recipe:'llamacpp',downloaded:true}]}):Response.json({choices:[other.shift()]})});
  assert.deepEqual(retries,['length','continuity']);
  assert.deepEqual(fixed.sceneEvents,['desk']);
});

test('an untagged but declared and unobstructed move is recorded; blocked or unrelated prose is not',()=>{
  const s=Scene.initial();
  const prose='You step past Nessa into the main office. The front desk is cluttered with archive folders.';
  assert.deepEqual(Scene.settle(s,[],{action:'I follow Nessa inside.',text:prose}),['desk']);
  assert.deepEqual(Scene.settle(s,[],{action:'I follow Nessa inside.',text:'Nessa stops you at the door. The front desk is closed for now.'}),[]);
  assert.deepEqual(Scene.settle(s,[],{action:'I look around.',text:prose}),[]);
  assert.deepEqual(Scene.settle(s,[],{action:'Can I follow Nessa inside?',text:prose}),[]);
  const t=done(open(fresh(),'I follow Nessa inside.'),prose,undefined);
  assert.equal(Scene.state(t).room,'desk');
  assert.equal(Scene.state(t).minute,45);
});

test('prose claims are reconciled with the log for any tracked change, not one phrasing',()=>{
  const Audit = require('../src/narration-audit');
  const shaft = Scene.state(portal()), desk = Scene.state(onDesk());
  // A declared, allowed change narrated without its tag is recorded; the door opening is recognised in several forms.
  for (const text of ['You hear a bolt sliding back, and the fire door begins to groan open.','Noor unlocks the fire door from inside.','Noor buzzes you through.'])
    assert.deepEqual(Scene.settle(shaft,[],{action:'I buzz Noor on the intercom.',text}),['admit'],text);
  assert.deepEqual(Scene.settle(shaft,[],{action:'I buzz Noor on the intercom.',text:'Noor says she will come, but the fire door stays locked.'}),[]);
  // The same claim without a matching declaration needs a repair instead of a silent change.
  assert.throws(()=>Scene.settle(shaft,[],{action:'I look around the anteroom.',text:'The fire door swings open.'}),/opens the fire door/);
  // Handovers: a tracked object is recorded when declared; untracked keys or permissions never pass.
  assert.deepEqual(Scene.settle(desk,[],{action:'I ask Nessa for my old maintenance logs from box M-03.',text:'Nessa hands you box M-03.'}),['logs']);
  assert.deepEqual(Scene.settle(desk,[],{action:'I ask Nessa for my old maintenance logs from box M-03.',text:'Nessa shows you where M-03 sits on the pallet.'}),[]);
  const key = "'Those are in the archive cage,' she says, producing a heavy brass key. 'It's a mess, but you have my permission to go in there.'";
  assert.throws(()=>Scene.settle(desk,[],{action:'I ask Nessa for my old maintenance logs from box M-03.',text:key}),/key, pass or permission/);
  assert.deepEqual(Audit.grantsAccess('Time passes. Nessa passes you a keycard.'),['passes you a keycard']);
  // Room checks use what the verb acts on, so records about an object elsewhere are fine.
  assert.equal(Scene.misplaced(desk,'I look over the signed register and the unsigned transfer summary for C-12 on the desk.'),'');
  assert.equal(Scene.misplaced(desk,'I read the note about the tape.'),'');
  assert.match(Scene.misplaced(desk,'I play the tape.'),/cassette is in the listening room/);
  // Disclosure: future times, schedules and branch lists, independent of the scenario's names.
  assert.match(Audit.disclosure('He is not scheduled to appear until 01:35.',{now:70}),/due to arrive/);
  assert.match(Audit.disclosure('A van pulls up at 01:35.',{now:70,publicText:'02:00'}),/future time \(01:35\)/);
  assert.equal(Audit.disclosure('The handover is at 02:00.',{now:70,publicText:'"handoverAt":"02:00"'}),'');
  assert.equal(Audit.disclosure('It is 01:10. You are in the anteroom.',{readOnly:true,now:70}),'');
  // Using or producing one's own key is not a grant; receiving one is.
  assert.deepEqual(Scene.settle(desk,[],{action:'I use the service-shaft key.',text:'You produce the old service-shaft key. It turns, granting you access to the shaft.'}),['shaft']);
  assert.deepEqual(Audit.grantsAccess('You take your key from your pocket.'),[]);
  assert.deepEqual(Audit.grantsAccess('You take the pass from Nessa.'),['you take the pass from nessa']);
  // Fixed facts and claimed decisions are checked like any other tracked change.
  assert.throws(()=>Scene.settle(desk,[],{action:'I follow Nessa.',text:'She says, "The sale is tomorrow morning."'}),/fixed scene fact/);
  assert.deepEqual(Scene.settle(desk,[],{action:'I look at the register.',text:'Nessa says the handover happens at two tonight.'}),[]);
  assert.throws(()=>Scene.settle(shaft,[],{action:'I decline the hold.',text:'Since you have declined Vale’s offer, you stand alone.'}),/declined an offer/);
  assert.deepEqual(Scene.settle(shaft,[],{action:'I wait.',text:'You wonder whether you would accept the deal.'}),[]);
  assert.ok(Scene.packet(desk,'I look around.').keyFacts[0].includes('02:00'));
  // A declared, possible reveal shows the real text on its own turn; elsewhere it stays sealed.
  const inside = {...desk,room:'listening'};
  assert.equal(Scene.redact(Scene.revealing(inside,'I read the card.'),'A. Keir / Magpie'),'A. Keir / Magpie');
  assert.equal(Scene.redact(Scene.revealing(desk,'I read the card.'),'A. Keir / Magpie'),'[sealed name] / Magpie');
  assert.equal(Scene.redact(Scene.revealing(inside,'I look at the desk.'),'A. Keir'),'[sealed name]');
});

test('a change the scene forbids is announced to the model and cannot be bought with a roll',()=>{
  const desk = Scene.state(onDesk());
  assert.match(Scene.packet(desk,'I walk into the listening room.').notPossibleNow.enter,/still locked/);
  assert.deepEqual(Scene.packet(desk,'I walk into the listening room.').eligibleEvents,[]);
  assert.throws(()=>Scene.validateRoll(desk,'I walk into the listening room.',{attribute:'Dexterity',ability:'Stealth'}),/without a roll/);
  // A checked event stays open to its roll, and an open door can still be approached carefully.
  const shaft = Scene.state(portal());
  assert.equal(Scene.packet(shaft,'I open the fire door by force.').notPossibleNow,undefined);
  Scene.validateRoll({...desk,door:'open'},'I walk into the listening room.',{attribute:'Dexterity',ability:'Stealth'});
});

test('the public scene view shows place, clock and established facts, never guide-only facts',()=>{
  const start = Scene.view(Scene.initial());
  assert.deepEqual([start.location,start.time,start.deadline.minutesLeft],['Side entrance','00:45',75]);
  assert.deepEqual(start.facts,[{label:'Listening-room door',value:'Locked'}]);
  assert.deepEqual(start.carried,[]);
  const later = Scene.view(Scene.state(portal()));
  assert.equal(later.location,'Service anteroom');
  // The card's name is never part of the view, even after it is read.
  const read = Scene.view({...Scene.initial(),room:'listening',cardKnown:true,logs:'Eden',hold:'offered'});
  assert.ok(read.facts.some(f=>f.label==='Index card' && f.value==='Read'));
  assert.ok(!JSON.stringify(read).includes('Keir'));
  assert.deepEqual(read.carried,['M-03 maintenance logs']);
  assert.ok(read.facts.some(f=>f.value==='Offered, not answered'));
});
