const test = require('node:test');
const assert = require('node:assert/strict');
const {cloudStatus,listModels,requestProposal} = require('../src/storyteller-provider.js');
const reply = (text='The room is quiet.') => Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'narrate',text})}}]
});
for (const provider of ['openai','anthropic']) {
  test(provider + ' only uses the fixed desktop bridge and common proposal parser', async () => {
    const calls = [];
    const fetchImpl = async (url, opts) => {
      calls.push({url,opts});
      if (opts.method === 'GET') return Response.json({data:[{id:'cloud-test',downloaded:true,recipe:'llamacpp'}]});
      return reply();
    };
    assert.deepEqual(await listModels({provider,endpoint:'https://unused.invalid',fetchImpl}),['cloud-test']);
    const result = await requestProposal({provider,endpoint:'https://unused.invalid',model:'cloud-test',
      action:'I wait.',entries:[{kind:'narration',text:'audience-only secret',audience:'other'},{kind:'narration',text:'public description',audience:''}],
      profile:{temperature:0.1,thinking:true,max_tokens:9000},fetchImpl});
    assert.equal(result.kind,'narrate');
    assert.deepEqual(calls.map(x=>x.url),['/api/storyteller/'+provider+'/models?downloaded=true','/api/storyteller/'+provider+'/chat/completions']);
    assert.ok(calls.every(({opts})=>opts.credentials==='omit' && opts.redirect==='error' && opts.headers['X-ChronicleDesk-Bridge']==='1'));
    const body = JSON.parse(calls[1].opts.body);
    assert.equal(body.max_tokens,2048);
    assert.equal(body.temperature,undefined);
    assert.equal(body.enable_thinking,undefined);
    assert.equal(body.tools,undefined);
    assert.match(calls[1].opts.body,/public description/);
    assert.doesNotMatch(calls[1].opts.body,/audience-only secret/);
  });
}
test('cloud errors never fall back to Lemonade and never echo the upstream response', async () => {
  const calls = [];
  await assert.rejects(requestProposal({provider:'openai',model:'cloud-test',action:'I wait.',
    fetchImpl:async url=>{calls.push(url);return new Response('untrusted upstream detail',{status:429});}}), error=>
      /429/.test(error.message) && !error.message.includes('untrusted upstream detail'));
  assert.deepEqual(calls,['/api/storyteller/openai/chat/completions']);
  await assert.rejects(listModels({provider:'https://elsewhere.invalid'}),/Unknown Storyteller provider/);
});
test('desktop status never requests a provider or exposes credentials', async () => {
  const data = await cloudStatus({fetchImpl:async (url,opts)=>{
    assert.equal(url,'/api/storyteller/status');
    assert.equal(opts.headers['X-ChronicleDesk-Bridge'],'1');
    return Response.json({openai:true,anthropic:false,unexpected:'ignored'});
  }});
  assert.deepEqual(data,{openai:true,anthropic:false});
});