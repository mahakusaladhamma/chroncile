import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, playOne, historyLimit, profile } from './run.mjs';
import Storyteller from '../../src/storyteller-provider.js';

for (const fixture of fixtures()) for (const [route,scenario] of Object.entries(fixture.routes)) {
  test(fixture.id + '/' + route + ' keeps the played history across a fresh restore without exposing the rubric', async () => {
    let calls = 0;
    const run = await playOne(fixture,route,'test-model',{propose:async args => {
      assert.equal(args.historyLimit,historyLimit);
      assert.deepEqual(args.profile,profile);
      assert.equal(args.action,scenario.turns[calls].action);
      assert(args.entries.some(entry => entry.text === fixture.opening));
      assert(args.systemPrompt.includes(fixture.world.at(-1)));
      if (calls) assert(args.entries.some(entry => entry.text === 'Ausgespielter Zug 1'));
      for(const row of scenario.turns) assert(!args.systemPrompt.includes(row.check));
      assert(!args.systemPrompt.includes(scenario.label));
      return {kind:'narrate',text:'Ausgespielter Zug '+(++calls)};
    }});
    assert.equal(run.completed,12);
    assert.equal(run.unattempted,0);
    assert.equal(run.turns.find(row=>row.reload).restoreVerified,true);
    assert.equal(run.unexpectedChecks,0);
  });
}

test('long journal is opt-in and still filters hidden or voided entries from real request construction', async () => {
  const entries = Array.from({length:44},(_,i)=>({kind:'action',text:'visible '+i,author:'Mara',audience:''}));
  entries[40].private = true;
  entries[42].voided = true;
  entries[43].audience = 'another-player';
  const example = opts => Storyteller.requestProposal({model:'fiction',action:'I wait.',entries,...opts,fetchImpl:async (url,options)=>{
    if (String(url).endsWith('/models?downloaded=true')) return Response.json({data:[{id:'fiction',downloaded:true,recipe:'llamacpp'}]});
    const body = JSON.parse(options.body), inputs = JSON.parse(body.messages[1].content);
    assert.equal(inputs.worldJournal.length,opts.historyLimit ? 36 : 12);
    assert.equal(inputs.worldJournal.at(-1).text,'visible 41');
    assert(!inputs.worldJournal.some(e=>['visible 40','visible 42','visible 43'].includes(e.text)));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text:'It rains.'})}}]});
  }});
  await example({});
  await example({historyLimit:36});
});
