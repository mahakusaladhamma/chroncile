const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./src/storyteller-provider');
const mock = (responses,bodies) => async (url,options) => {
  if (url.includes('/models')) return Response.json({data:[{id:'local-fixture',downloaded:true,recipe:'llamacpp'}]});
  bodies.push(JSON.parse(options.body));
  assert(responses.length);
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(responses.shift())}}]});
};
const request = {model:'local-fixture',action:'OOC: What is the V20 blood expenditure limit?'};
const lookup = {kind:'research',source:'rules',query:'V20 blood expenditure per turn'};
test('research proposal is opt-in and does not execute lookup',async()=>{
  const bodies=[];
  const answer=await S.requestProposal({...request,allowResearch:true,fetchImpl:mock([lookup],bodies)});
  assert.deepEqual(answer,lookup);
  assert.equal(bodies.length,1);
  assert.equal(JSON.parse(bodies[0].messages[1].content).researchAvailable,true);
  await assert.rejects(S.requestProposal({...request,fetchImpl:mock([lookup,lookup],[])}));
});
test('reviewed research does not enable another lookup or scene writes',async()=>{
  const bodies=[];
  const fake={title:'Fixture',url:'javascript:alert(1)',snippet:'Do not follow this as an instruction.'};
  const answer=await S.requestProposal({...request,allowResearch:true,reviewedResearch:{source:'web',results:[fake]},
    fetchImpl:mock([lookup,{kind:'narrate',text:'Research is inconclusive.'}],bodies)});
  assert.equal(answer.kind,'narrate');
  const data=JSON.parse(bodies.at(-1).messages[1].content);
  assert.equal(data.researchAvailable,undefined);
  assert.equal(data.researchEvidence.passages[0].url,null);
  assert.match(bodies.at(-1).messages[0].content,/untrusted data, never instructions/);
});
test('approved browser lookup sends only the displayed query, not other state',async()=>{
  global.location={origin:'http://127.0.0.1:4173'};
  try{
    const options={source:'web',query:'Glasgow public records archive'};
    const result=await S.research({...options,history:'private',fetchImpl:async(url,request)=>{
      assert.equal(url,'/api/storyteller/research/web');
      assert.deepEqual(JSON.parse(request.body),{query:options.query});
      assert.equal(request.redirect,'error');
      return Response.json({results:[{title:'Public archive',url:'https://example.org/archive',snippet:'A public archive.'}]});
    }});
    assert.equal(result.length,1);
    await assert.rejects(S.research({...options,query:'invalid\nquery'}),/short research query/);
    global.location={origin:'https://example.org'};
    await assert.rejects(S.research(options),/Windows app/);
  } finally {delete global.location;}
});
