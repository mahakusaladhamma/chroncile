
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixtures,newBackup,play,guides} from './run.mjs';
import Backup from '../src/chronicle-backup.js';

const items = fixtures();
test('two fixture packs import as independent saves, without guide, route, or rubric', () => {
  assert.equal(items.length,2);
  for (const fixture of items) {
    const raw = newBackup(fixture);
    const first = Backup.restore(raw,randomUUID());
    const second = Backup.restore(raw,randomUUID());
    assert.notEqual(first.id,second.id);
    assert.deepEqual(first.entries,second.entries);
    assert.equal(first.sheets[0].name,fixture.player.name);
    assert(!raw.includes(fixture.world[0]));
    assert(!raw.includes('"routes"'));
  }
});

test('each route preserves actual narration after restore and never sends its scoring key', async () => {
  for (const fixture of items) for (const [route,scenario] of Object.entries(fixture.routes)) {
    let calls = 0;
    const trial = await play(fixture,route,{model:'fixture',propose:async args=>{
      assert.equal(args.systemPrompt,guides(fixture));
      assert.equal(args.action,scenario.turns[calls].action);
      if (calls > 0) assert(args.entries.some(entry=>entry.text === 'Actual prior narration ' + (calls-1)));
      const wire = JSON.stringify({guide:args.systemPrompt,action:args.action,entries:args.entries});
      for (const step of scenario.turns) assert(!wire.includes(step.check));
      assert(!wire.includes(scenario.label));
      return {kind:'narrate',text:'Actual prior narration ' + calls++};
    }});
    assert.equal(trial.completed,5);
    assert.equal(trial.unexpectedChecks,0);
    assert.equal(trial.turns.find(row=>row.reload).restoreVerified,true);
    assert(trial.review.every(row=>row.rating === null));
  }
});
test('failed turns are recorded, not silently replaced or scored',async()=>{
  const result = await play(items[0],Object.keys(items[0].routes)[0],{model:'fixture',propose:async()=>{ throw Error('Fixture stop'); }});
  assert.equal(result.completed,0);
  assert.equal(result.turns.length,1);
  assert.equal(result.turns[0].error,'Fixture stop');
  assert.equal(result.review[0].rating,null);
});
