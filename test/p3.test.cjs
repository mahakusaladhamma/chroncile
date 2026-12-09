const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID:id} = require('node:crypto');
const Turns = require('../src/chronicle-turns');
const Sheets = require('../src/v20-sheets');
const Backup = require('../src/chronicle-backup');
const Storyteller = require('../src/storyteller-provider');
const player = require('../scenarios/oneshots.json').scenarios[0].player;
const fresh = () => ({id:id(),title:'Free chronicle',rules:'v20@1',seats:[],turns:[],entries:[],sheets:[{...Sheets.normalizeSheet(player),id:id(),revision:1}]});
const play = (table,action,text) => Turns.finish(Turns.start(table,table.sheets[0].id,action,{turn:id(),action:id(),roll:id()},100),text,null,id(),101,'script',true,null);
const models = {data:[{id:'m',downloaded:true,recipe:'llamacpp',labels:['chat']}]};

test('a recap is plain prose from the public journal and an update reads the earlier recap',async()=>{
  let sent;
  const fetchImpl = async (url,opts) => {
    if (String(url).endsWith('/models?downloaded=true')) return Response.json(models);
    sent = JSON.parse(opts.body);
    return Response.json({choices:[{finish_reason:'stop',message:{content:'<think>plan</think>You reached the quay.\n\nThe gate is still locked.'}}]});
  };
  const t = play(fresh(),'I walk to the quay.','You reach the quay. Iona waits.');
  const text = await Storyteller.summarizeStory({endpoint:Storyteller.DEFAULT_ENDPOINT,model:'m',character:{name:'Mara'},entries:Turns.visible(t),previous:'Earlier: you met Iona.',fetchImpl});
  assert.equal(text,'You reached the quay.\n\nThe gate is still locked.');
  const ask = JSON.parse(sent.messages[1].content);
  assert.equal(ask.earlierRecap,'Earlier: you met Iona.');
  assert.ok(ask.worldJournal.some(row => /Iona waits/.test(row.text)));
  assert.equal(sent.response_format,undefined);
  await assert.rejects(Storyteller.summarizeStory({endpoint:Storyteller.DEFAULT_ENDPOINT,model:'m',entries:[],
    fetchImpl:async url => String(url).endsWith('/models?downloaded=true') ? Response.json(models) : Response.json({choices:[{finish_reason:'stop',message:{content:'  '}}]})}),/empty recap/);
});

test('NPC notes survive a backup round trip and are validated',()=>{
  const t = {...play(fresh(),'I wait.','Iona: Locker nine.'),npcNotes:{Iona:'Signed something. Protects Tom.'}};
  assert.equal(Backup.restore(Backup.serialize(t),id()).npcNotes.Iona,'Signed something. Protects Tom.');
  assert.throws(()=>Backup.restore(Backup.serialize({...t,npcNotes:{Iona:'x'.repeat(401)}}),id()),/Invalid NPC notes/);
  assert.throws(()=>Backup.restore(Backup.serialize({...t,npcNotes:['Iona']}),id()),/Invalid NPC notes/);
});

test('each prebuilt character has a short, spoiler-free introduction',()=>{
  const {scenarios} = require('../scenarios/oneshots.json');
  // Names and facts that only the private guides know.
  const hidden = /\b(Danny|Vale|Magpie|Keir|Noor|Ruth|Calder|Clause 9|pump house|H-17|ghoul|leaseholder's appendix|feeding rights)\b/i;
  for (const scenario of scenarios) {
    assert.ok(Array.isArray(scenario.intro) && scenario.intro.length >= 3 && scenario.intro.length <= 6, scenario.id);
    for (const part of scenario.intro) {
      assert.ok(part.title.length <= 40 && part.text.length <= 900, scenario.id + ': ' + part.title);
      assert.doesNotMatch(part.text, hidden, scenario.id + ': ' + part.title);
      assert.ok(!scenario.world.some(section => section.includes(part.text)), 'intro copies the guide');
    }
    assert.ok(scenario.intro.some(part => part.text.includes(scenario.player.clan)), scenario.id + ' names the clan');
  }
});

test('every dialog opens with the shared header: its title and a close button on one line',()=>{
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
  const dialogs = [...html.matchAll(/<dialog id="([^"]+)"[\s\S]*?<\/dialog>/g)];
  assert.ok(dialogs.length >= 20);
  for (const [body, name] of dialogs) {
    const header = /<header class="dialog-header[^"]*">([\s\S]*?)<\/header>/.exec(body);
    assert.ok(header, name + ' has a dialog header');
    assert.match(header[1], /<h2 id=/, name + ' header holds the title');
    assert.match(header[1], /class="dialog-close"/, name + ' header holds the close button');
    const target = /data-dismiss="([^"]+)"/.exec(header[1])?.[1];
    if (target) assert.match(html, new RegExp('id="' + target + '"'), name + ' close button points at an existing action');
  }
});
