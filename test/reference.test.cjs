const test = require('node:test');
const assert = require('node:assert/strict');
const reference = require('../src/v20-reference');

test('offline almanac retains the checked source page for each revised card',()=>{
  const results=reference.search('');
  assert(results.length >= 50);
  for(const [group,title,pages,summary,tags,pdf] of results){
    assert(group&&title&&tags&&summary);
    assert.deepEqual((pdf.match(/\d+/g)||[]).map(Number),(pages.match(/\d+/g)||[]).map(n=>Number(n)+8));
  }
});
test('named powers and German synonyms favor the updated card',()=>{
  const card=reference.search('Beherrschung Gedächtnis verändern')[0];
  assert.match(card[1],/Forgetful Mind/);
  assert.match(card[3],/Wits \+ Subterfuge/);
  assert.match(card[3],/two erase without rewriting/);
  assert.match(card[3],/permanent Willpower/);
  assert.match(reference.search('Obfuscate Unseen Presence')[0][3],/Wits \+ Stealth/);
});
test('quick reference distinguishes untrained abilities, book success tiers and separate resource costs',()=>{
  const [, , , untrained]=reference.search('untrained')[0];
  assert.match(untrained,/no Skill, raise difficulty by one/);
  assert.match(untrained,/Knowledge cannot simply be attempted/);
  assert.match(reference.search('success quality')[0][3],/five or more as phenomenal/);
  assert.match(reference.search('potence')[0][3],/one blood point turns those dice into automatic successes/);
});
