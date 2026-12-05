import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import Sheets from '../../src/v20-sheets.js';
import Storyteller from '../../src/storyteller-provider.js';
import { play, guides } from '../run.mjs';

export const profile = Object.freeze({ temperature: 0.2, max_tokens: 2048, thinking: false });
export const historyLimit = 36;
const timeoutMs = 180000;
const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export function fixtures() {
  // The original full-session baseline remains reproducible with its original material.
  const { legacy } = load('../../scenarios/oneshots.json');
  const routes = load('./routes.json');
  const scenarios = legacy.filter(scenario => Object.hasOwn(routes,scenario.id));
  assert.equal(scenarios.length, 2);
  assert.deepEqual(Object.keys(routes).sort(), scenarios.map(item => item.id).sort());
  return scenarios.map(scenario => {
    const {id,title,opening,premise,player,world} = scenario;
    assert(/^[a-z0-9-]+$/.test(id) && title.length && opening.length > 100 && premise.length);
    assert.equal(guides(scenario).length < 8000, true);
    assert.deepEqual(Sheets.normalizeSheet(player).abilities,player.abilities);
    for(const plan of Object.values(routes[id])) {
      assert(plan.turns.length >= 12);
      assert.equal(plan.turns.filter(turn => turn.reload).length, 1);
      assert(plan.turns[6].reload);
      assert.equal(new Set(plan.turns.map(turn=>turn.id)).size,plan.turns.length);
      assert(plan.turns.every(turn=>turn.action.length > 3 && turn.check.length > 3));
    }
    return {...scenario, routes:routes[id]};
  });
}
export async function playOne(fixture, route, model, options = {}) {
  const propose = options.propose ?? (args => Storyteller.requestProposal(args));
  const result = await play(fixture, route, {model,profile,historyLimit,timeoutMs,propose});
  for (const row of result.turns) if (row.generatedCheck) {
    const expectedOptional = fixture.routes[route].turns.find(step => step.id === row.id)?.optionalCheck;
    row.needsCheckReview = !expectedOptional;
  }
  result.unattempted = result.expected - result.turns.length;
  return result;
}
async function main() {
  const [command, out, ...args] = process.argv.slice(2);
  const items = fixtures();
  if (command === 'check') {
    for (const {id,routes} of items) console.log(id, Object.keys(routes));
    return;
  }
  if (command !== 'run' || !out || !args.length)
    throw Error('Usage: node benchmark/oneshots/run.mjs check | run <new-report-dir> <model-id>... [--alternate]');
  const alternate = args.includes('--alternate');
  const models = args.filter(arg=>arg !== '--alternate');
  assert(models.every(model=>/^[\w.:-]+$/.test(model)));
  const available = await Storyteller.listModels({signal:AbortSignal.timeout(15000)});
  for(const name of models) assert(available.includes(name), 'Model is not downloaded: '+name);
  mkdirSync(out, {recursive:true});
  for (const [mi, model] of models.entries()) for (const fixture of items) {
    const route = Object.keys(fixture.routes)[alternate ? 1 : 0];
    const path = join(out, fixture.id + '-' + route + '-' + (mi+1) + '.json');
    console.log(new Date().toISOString(), 'Starting', fixture.id, route, model);
    const result = await playOne(fixture,route,model);
    writeFileSync(path,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log(new Date().toISOString(), fixture.id, route, result.completed+'/'+result.expected,
      'checks for review='+result.unexpectedChecks, result.turns.at(-1)?.error ?? 'complete');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(); } catch(error) { console.error(error.message); process.exitCode = 1; }
}
