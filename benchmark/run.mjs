import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID as id, createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import Backup from '../src/chronicle-backup.js';
import Sheets from '../src/v20-sheets.js';
import Turns from '../src/chronicle-turns.js';
import Dice from '../src/v20-dice.js';
import Storyteller from '../src/storyteller-provider.js';

const dir = new URL('./chronicles/', import.meta.url);
const mechanics = {derivePool:Sheets.derivePool, roll:Dice.rollV20, resolve:Dice.resolve, format:Dice.formatOutcome};
const defaultProfile = Object.freeze({temperature:0.2,max_tokens:2048});
const slug = value => typeof value === 'string' && /^[a-z0-9-]+$/.test(value);
export const guides = fixture => fixture.world.join('\n\n');
export function fixtures() {
  return readdirSync(dir).filter(name=>name.endsWith('.json')).sort().map(name => {
    const fixture = JSON.parse(readFileSync(new URL(name,dir),'utf8'));
    assert.equal(name, fixture.id + '.json');
    assert(slug(fixture.id) && fixture.title.length <= 80);
    assert(typeof fixture.opening === 'string' && fixture.opening.length <= 500);
    assert(Array.isArray(fixture.world) && fixture.world.length >= 5 && guides(fixture).length <= 8000);
    Sheets.normalizeSheet(fixture.player);
    assert(Object.keys(fixture.routes).length >= 2);
    for (const [route,scenario] of Object.entries(fixture.routes)) {
      assert(slug(route) && scenario.label && scenario.turns.length >= 5);
      assert.equal(scenario.turns.filter(turn=>turn.reload).length,1);
      const reload = scenario.turns.findIndex(turn=>turn.reload);
      assert(reload > 0 && reload < scenario.turns.length-1);
      const ids = new Set();
      for (const turn of scenario.turns) {
        assert(slug(turn.id) && !ids.has(turn.id));
        assert(typeof turn.action === 'string' && turn.action.length <= 2000);
        assert(typeof turn.check === 'string' && turn.check.length);
        ids.add(turn.id);
      }
    }
    return fixture;
  });
}
export function newBackup(fixture) {
  const started = Date.UTC(2026, 0, 1);
  return Backup.serialize({
    id:id(), title:fixture.title, rules:'v20@1', seats:[], turns:[],
    ...(fixture.language ? {scenarioId:fixture.id} : {}),
    sheets:[{...Sheets.normalizeSheet(fixture.player),id:id(),revision:1}],
    entries:[{id:id(),kind:'narration',style:'scene',author:'Storyteller',audience:'',at:started,text:fixture.opening}]
  });
}
const roundTrip = table => Backup.restore(Backup.serialize(table), id());
const now = (history, offset) => Date.UTC(2026,0,1) + history.length * 100 + offset;

export async function play(fixture, route, {model, profile = defaultProfile, historyLimit, timeoutMs = 180000, propose = args => Storyteller.requestProposal(args)} = {}) {
  if (!Object.hasOwn(fixture.routes,route)) throw Error('Unknown fixture route.');
  const scenario = fixture.routes[route];
  const result = {
    ...(historyLimit ? {historyLimit,timeoutMs} : {}),
    fixture:fixture.id, fixtureSha256:createHash('sha256').update(JSON.stringify(fixture)).digest('hex'),
    route, model, profile, opening:fixture.opening, turns:[]
  };
  let table = Backup.restore(newBackup(fixture),id());
  for (const step of scenario.turns) {
    const row = {id:step.id, action:step.action, reload:Boolean(step.reload), retries:[]};
    const started = performance.now();
    result.turns.push(row);
    try {
      if (step.reload) {
        const previous = table;
        table = roundTrip(table);
        assert.deepEqual(table.entries,previous.entries);
        assert.deepEqual(table.turns,previous.turns);
        assert.deepEqual(table.sheets,previous.sheets);
        row.restoreVerified = true;
      }
      const character = table.sheets[0];
      table = Turns.start(table,character.id,step.action,{turn:id(),action:id(),roll:id()},now(result.turns,0));
      const turn = Turns.active(table);
      const entries = Turns.visible(table).filter(entry=>entry.turnId !== turn.id && Turns.shared(entry));
      const next = await propose({model, character, action:step.action, entries, graded:true, profile,
        ...(fixture.language ? { scenarioGuide:guides(fixture), scenarioId:fixture.id } : { systemPrompt:guides(fixture) }), responseLanguage:fixture.language, historyLimit, signal:AbortSignal.timeout(timeoutMs),
        onRetry:reason=>row.retries.push(reason)});
      if (next.kind === 'roll') {
        row.generatedCheck = {attribute:next.attribute,ability:next.ability,difficulty:next.difficulty,stakes:next.stakes};
        const rolled = Turns.roll(table,{...next,aiCheck:true},mechanics,now(result.turns,1));
        table = rolled.table;
        row.roll = rolled.entry.receipt;
        const outcome = Turns.plannedOutcome(row.roll);
        assert(outcome, 'Graded check did not produce an engine-selected branch.');
        row.narration = outcome.text;
      } else {
        assert.equal(next.kind,'narrate');
        row.narration = next.text;
      }
      table = Turns.finish(table,row.narration,null,id(),now(result.turns,2),'script',true);
      row.closed = true;
    } catch (error) {
      row.error = error.message;
      break; // No made-up response to get past a failed turn.
    } finally { row.elapsedMs = Math.round(performance.now()-started); }
  }
  result.completed = result.turns.filter(row=>row.closed).length;
  result.expected = scenario.turns.length;
  result.unexpectedChecks = result.turns.filter(row=>row.generatedCheck).length;
  result.transcript = Turns.publicTranscript(table);
  // Only here do scoring annotations meet the model transcript. Never pass them to provider.
  result.review = scenario.turns.map(({id,check})=>({id,criterion:check,rating:null,evidence:null}));
  return result;
}

const write = (target, text) => writeFileSync(target,text,{flag:'wx'});
function mainFiles() {
  return fixtures();
}
async function main() {
  const [command,...args] = process.argv.slice(2);
  const items = mainFiles();
  if (command === 'check' && args.length === 0) {
    for (const f of items) {
      const table = Backup.restore(newBackup(f),id());
      assert.equal(table.title,f.title);
      assert.equal(table.entries[0].text,f.opening);
      console.log(f.id + ': valid save and ' + Object.keys(f.routes).length + ' benchmark routes');
    }
  } else if (command === 'pack' && args.length === 1) {
    mkdirSync(args[0],{recursive:true});
    for (const f of items) {
      write(join(args[0],f.id + '.chronicle.json'),newBackup(f) + '\n');
      write(join(args[0],f.id + '.storyteller.txt'),guides(f) + '\n');
    }
    console.log('Created ' + items.length + ' clean saves and matching Storyteller guides in ' + args[0]);
  } else if (command === 'run' && args.length === 4) {
    const [item,route,model,output] = args;
    const fixture = items.find(f=>f.id === item);
    if (!fixture) throw Error('Unknown chronicle: ' + item);
    const result = await play(fixture,route,{model});
    write(output,JSON.stringify(result,null,2) + '\n');
    console.log(fixture.id + '/' + route + ': ' + result.completed + '/' + result.expected + ' turns finished; ' + result.unexpectedChecks + ' unexpected checks; narrative review pending.');
    if (result.completed !== result.expected) {
      console.error(result.turns.at(-1)?.error);
      process.exitCode = 1;
    }
  } else {
    throw Error('Usage: node benchmark/run.mjs check | pack <output-dir> | run <chronicle-id> <route> <downloaded-model-id> <new-result.json>');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
