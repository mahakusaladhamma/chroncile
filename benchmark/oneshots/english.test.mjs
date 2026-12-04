
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {fixtures,runEnglish} from './english.mjs';
import Storyteller from '../../src/storyteller-provider.js';

test('new English editions do not replace IDs used by saved German editions', async () => {
 const data=JSON.parse(readFileSync(new URL('../../scenarios/oneshots.json',import.meta.url),'utf8'));
 assert.equal(data.scenarios.length,2);
 assert.equal(data.legacy.length,2);
 assert.equal(new Set([...data.scenarios,...data.legacy].map(item=>item.id)).size,4);
 for(const scenario of fixtures()) {
   assert.equal(scenario.language,'en');
   assert(scenario.world.join('\n\n').length < 6500);
   const report=await runEnglish(scenario,{model:'fixture',propose:async args=>{
     assert.equal(args.responseLanguage,'en');
     assert(args.systemPrompt.includes(scenario.world.at(-1)));
     for(const row of scenario.routes.stress.turns) assert(!args.systemPrompt.includes(row.check));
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
