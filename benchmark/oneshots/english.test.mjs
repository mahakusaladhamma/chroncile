
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {fixtures,runEnglish} from './english.mjs';
import Storyteller from '../../src/storyteller-provider.js';
import Turns from '../../src/chronicle-turns.js';
import Dice from '../../src/v20-dice.js';
import Sheets from '../../src/v20-sheets.js';
import Backup from '../../src/chronicle-backup.js';
import {newBackup} from '../run.mjs';
import {randomUUID as id} from 'node:crypto';

test('new English editions do not replace IDs used by saved German editions', async () => {
 const data=JSON.parse(readFileSync(new URL('../../scenarios/oneshots.json',import.meta.url),'utf8'));
 assert.equal(data.scenarios.length,2);
 assert.equal(data.legacy.length,3);
 assert.equal(new Set([...data.scenarios,...data.legacy].map(item=>item.id)).size,5);
 for(const scenario of fixtures()) {
   assert.equal(scenario.language,'en');
   assert(scenario.world.join('\n\n').length <= Storyteller.scenarioGuideLimit);
   const report=await runEnglish(scenario,{model:'fixture',propose:async args=>{
     assert.equal(args.responseLanguage,'en');
     assert(args.scenarioGuide.includes(scenario.world.at(-1)));
     for(const row of scenario.routes.stress.turns) assert(!args.scenarioGuide.includes(row.check));
     return {kind:'narrate',text:'An English reply.'};
   }});
   assert.equal(report.completed,7);
   assert.equal(report.turns.find(row=>row.reload).restoreVerified,true);
 }
});

test('English scenario contract overrides the player action language for prose and checks',async () => {
 await Storyteller.requestProposal({model:'fixture',responseLanguage:'en',action:'Ich frage nach dem Band.',
   graded:true, fetchImpl:async (url,options)=>{
     if(url.includes('/models')) return Response.json({data:[{id:'fixture',downloaded:true,recipe:'llamacpp'}]});
     const sys=JSON.parse(options.body).messages[0].content;
     assert.match(sys,/Reply in English/);
     assert.match(sys,/written as final narration in English/);
     assert.doesNotMatch(sys,/the player action language/);
     return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'You can look.'})}}]});
   }});
});

test('The Last Carbon Copy revision keeps the existing edition and imports the new player and guide separately', async () => {
 const data = JSON.parse(readFileSync(new URL('../../scenarios/oneshots.json',import.meta.url),'utf8'));
 const prior = data.legacy.find(s=>s.id==='the-last-carbon-copy');
 const revised = data.scenarios.find(s=>s.id==='the-last-carbon-copy-v2');
 assert(prior && revised && !data.scenarios.includes(prior));
 assert.match(prior.world.join('\n'),/public, non-identifying explanation/);
 assert.equal(prior.player.abilities.Computer,2);
 const sheet = Sheets.normalizeSheet(revised.player);
 assert.equal(sheet.abilities.Technology,2);
 assert.equal(sheet.abilities.Computer,0);
 assert.equal(Object.keys(sheet.abilities).length,30);
 assert.equal(sheet.resources.blood,7);
 assert.match(sheet.disciplines,/Feral Whispers/);
 assert.match(revised.opening,/Extension 4/);
 assert.doesNotMatch(revised.opening,/Danny Ruiz|A\. Keir/);
 const saved = newBackup(revised);
 assert.doesNotMatch(saved,/Danny Ruiz|A\. Keir|third-party review/);
 assert.equal(Backup.restore(saved,id()).scenarioId,revised.id);
 await Storyteller.requestProposal({scenarioId:revised.id,scenarioGuide:revised.world.join('\n\n'),
  model:'fixture', action:'What does the caller want?', graded:true, systemPrompt:'Keep replies short.',
  fetchImpl:async(url,options)=>{
    if(url.includes('/models')) return Response.json({data:[{id:'fixture',downloaded:true,recipe:'llamacpp'}]});
    const sys = JSON.parse(options.body).messages[0].content;
    assert.match(sys,/Clause 9/);
    assert.match(sys,/01:50/);
    assert.match(sys,/Danny Ruiz/);
    assert.match(sys,/Keep replies short/);
    assert.match(sys,/3\+\/strong/);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'She wants control over who hears her.'})}}]});
  }
 });
});

test('three successes qualify for the revised hold receipt, including after restore', () => {
 const revised = fixtures().find(s=>s.id==='the-last-carbon-copy-v2');
 let t = Backup.restore(newBackup(revised),id());
 t = Turns.start(t,t.sheets[0].id,'I offer Vale a plausible cover story.',{turn:id(),action:id(),roll:id()},100);
 const rolled = Turns.roll(t,{
   attribute:'Manipulation',ability:'Subterfuge',difficulty:7,stakes:'Request an identity-free receipt',aiCheck:true,
   outcomes:{botch:'Vale recoils.',failure:'Vale refuses the receipt.',marginal:'Vale declines to put it in writing.',solid:'Vale considers it but will not sign.',strong:'Vale agrees to offer a written receipt.'}
 },{derivePool:Sheets.derivePool,roll:()=>Dice.resolve([8,8,7,5,4],7),resolve:Dice.resolve,format:Dice.formatOutcome},101);
 assert.equal(rolled.entry.receipt.request.strongAt,3);
 const saved = Backup.restore(Backup.serialize(rolled.table),id());
 const receipt = saved.entries.find(e=>e.id===rolled.entry.id).receipt;
 assert.equal(receipt.result.successes,3);
 assert.equal(Turns.plannedOutcome(receipt).level,'strong');
 const legacy = structuredClone(receipt);
 delete legacy.request.strongAt;
 assert.equal(Turns.plannedOutcome(legacy).level,'solid');
});
