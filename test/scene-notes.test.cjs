const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID:id} = require('node:crypto');
const Turns = require('../src/chronicle-turns');
const Sheets = require('../src/v20-sheets');
const Backup = require('../src/chronicle-backup');
const Storyteller = require('../src/storyteller-provider');
const player = require('../scenarios/oneshots.json').scenarios[0].player;
const fresh = () => ({id:id(),title:'Free chronicle',rules:'v20@1',seats:[],turns:[],entries:[],sheets:[{...Sheets.normalizeSheet(player),id:id(),revision:1}]});
const play = (table,action,text,note) => Turns.finish(Turns.start(table,table.sheets[0].id,action,{turn:id(),action:id(),roll:id()},100),text,null,id(),101,'script',true,null,undefined,note);
const models = {data:[{id:'m',downloaded:true,recipe:'llamacpp',labels:['chat']}]};
const reply = body => async url => String(url).endsWith('/models?downloaded=true') ? Response.json(models) : Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(body)}}]});
const req = {endpoint:Storyteller.DEFAULT_ENDPOINT,model:'m',character:{name:'Mara',attributes:{Wits:2},abilities:{Alertness:2}}};

test('scene notes merge per turn: omitted keys stay, given lists replace, undone turns drop out',()=>{
  let t = play(fresh(),'I walk to the quay.','You reach the quay.',{location:'Old quay',time:'23:10',facts:[{label:'Gate',value:'Locked'}],carried:['Brass key']});
  t = play(t,'I unlock the gate.','The gate swings open.',{facts:{Gate:'Open'}});
  assert.deepEqual(JSON.parse(JSON.stringify(Turns.sceneNotes(t))),{location:'Old quay',time:'23:10',facts:[{label:'Gate',value:'Open'}],carried:['Brass key']});
  // Before the second turn, the earlier note holds.
  assert.equal(Turns.sceneNotes(t,t.turns[1].id).facts[0].value,'Locked');
  t = Turns.rollback(t,false);
  assert.equal(Turns.sceneNotes(t).facts[0].value,'Locked');
  assert.equal(play(fresh(),'I wait.','Nothing happens.').turns[0].sceneNote,undefined);
  for (const bad of [{},{where:'x'},{location:'a\nb'},{facts:Array(9).fill(0).map((_,i)=>({label:'F'+i,value:'v'}))},{facts:[{label:'Gate',value:'a'},{label:'gate',value:'b'}]},{carried:'key'}])
    assert.throws(()=>Turns.sceneNote(bad),/Invalid scene note/);
});

test('a journal baseline and per-turn notes survive a backup round trip',()=>{
  let t = play(fresh(),'I walk to the quay.','You reach the quay.',{location:'Old quay'});
  t = {...t,sceneBaseline:{note:Turns.sceneNote({location:'Dock office',carried:['Ledger']}),at:5,afterTurnId:t.turns[0].id}};
  assert.deepEqual(JSON.parse(JSON.stringify(Turns.sceneNotes(t))),{location:'Dock office',time:'',facts:[],carried:['Ledger']});
  const back = Backup.restore(Backup.serialize(t),id());
  assert.equal(back.sceneBaseline.note.location,'Dock office');
  assert.equal(back.turns[0].sceneNote.location,'Old quay');
  assert.throws(()=>Backup.restore(Backup.serialize({...t,sceneBaseline:{note:{where:'x'},at:5}}),id()),/Invalid scene note/);
});

test('the Storyteller is asked for scene notes in a free chronicle and its note is validated, not trusted',async()=>{
  let sent;
  const note = {location:'Canteen',facts:[{label:'Iona',value:'Present'}]};
  const proposal = await Storyteller.requestProposal({...req,action:'I sit down with Iona.',sceneNotes:null,
    fetchImpl:async(url,options)=>{ if (options?.body) sent=JSON.parse(options.body); return reply({kind:'narrate',text:'Iona nods.',scene:note})(url); }});
  assert.deepEqual(JSON.parse(JSON.stringify(proposal.sceneNote)),note);
  assert.match(sent.messages[0].content,/SCENE NOTES/);
  assert.deepEqual(JSON.parse(sent.messages.at(-1).content).sceneNotes,{});
  // A malformed note costs only the note.
  const loose = await Storyteller.requestProposal({...req,action:'I sit down.',sceneNotes:null,fetchImpl:reply({kind:'narrate',text:'Fine.',scene:{location:'x'.repeat(200)}})});
  assert.equal(loose.text,'Fine.'); assert.equal(loose.sceneNote,undefined);
  // A question changes no state.
  const asked = await Storyteller.requestProposal({...req,action:'Where am I?',sceneNotes:null,fetchImpl:reply({kind:'narrate',text:'The canteen.',scene:note})});
  assert.equal(asked.sceneNote,undefined);
  // Without a ledger request the key stays unsupported.
  await assert.rejects(()=>Storyteller.requestProposal({...req,action:'I sit down.',fetchImpl:reply({kind:'narrate',text:'Fine.',scene:note})}),/unsupported/);
});

test('a journal summary fills the ledger once, drops unknowns and never carries the private guide',async()=>{
  const entries=[{id:id(),kind:'narration',author:'Storyteller',audience:'',at:1,text:'You wait in the shuttered canteen. Iona slides a brass key across the table.'}];
  const note = await Storyteller.summarizeScene({...req,entries,fetchImpl:reply({location:'Shuttered canteen',time:'',facts:[],carried:['Brass key']})});
  assert.deepEqual(JSON.parse(JSON.stringify(note)),{location:'Shuttered canteen',carried:['Brass key']});
  await assert.rejects(()=>Storyteller.summarizeScene({...req,entries,scenarioGuide:'Silas is due to arrive at 01:30.',
    fetchImpl:reply({location:'Canteen',facts:[{label:'Silas',value:'Due to arrive at 01:30'}]})}),/private guide/);
  await assert.rejects(()=>Storyteller.summarizeScene({...req,entries,fetchImpl:reply({nonsense:true})}),/Nothing was saved/);
});
