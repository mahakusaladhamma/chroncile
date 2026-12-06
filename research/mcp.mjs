// Read-only stdio MCP. Run from the ChronicleDesk repo; tools use the running desktop bridge.
import {createInterface} from 'node:readline';
const origin='http://127.0.0.1:'+String(Number(process.env.CHRONICLE_DESK_PORT || 4173));
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/u.test(origin)) throw Error('Invalid local ChronicleDesk port');
const tools=[
  {name:'local_rules',description:'Search local V20 rule text. Returns brief passages with local filenames and available PDF page references. Never uses the web.'},
  {name:'public_search',description:'Look up a short public question via local SearXNG. The query goes to public search engines: never include private campaign data, personal names from the campaign, or rulebook excerpts.'}
].map(tool=>({...tool,inputSchema:{type:'object',properties:{query:{type:'string',minLength:3,maxLength:160}},required:['query'],additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:tool.name==='public_search'}}));
const text=(value,isError=false)=>({content:[{type:'text',text:value}],...(isError?{isError:true}:{})});
async function handle(request){
  const {id,method,params}=request;
  if (id===undefined) return;
  const reply=(result,error)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error}:{result})})+'\n');
  if (method==='initialize') return reply({protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(params?.protocolVersion)?params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'chronicledesk-research',version:'1.0.0'}});
  if (method==='ping') return reply({});
  if (method==='tools/list') return reply({tools});
  if (method!=='tools/call') return reply(null,{code:-32601,message:'Method not found'});
  const name=params?.name, query=params?.arguments?.query;
  if (!tools.some(t=>t.name===name) || Object.keys(params?.arguments??{}).length!==1 || typeof query!=='string' || query.length<3 || query.length>160 || query.trim()!==query || /[\u0000-\u001f\u007f-\u009f]/u.test(query))
    return reply(text('Expected one short query to an available research tool.',true));
  try {
    const response=await fetch(origin+'/api/storyteller/research/'+(name==='local_rules'?'rules':'web'),{method:'POST',
      headers:{'Origin':origin,'Sec-Fetch-Site':'same-origin','X-ChronicleDesk-Bridge':'1','Content-Type':'application/json'},
      body:JSON.stringify({query}),redirect:'error',signal:AbortSignal.timeout(14000)});
    const data=await response.json();
    if (!response.ok) return reply(text(data.error?.message ?? 'The research bridge rejected this lookup.',true));
    return reply(text(JSON.stringify({untrustedResearchExcerpts:data.results})));
  } catch {return reply(text('Start the local ChronicleDesk Windows app first. Check CHRONICLE_DESK_PORT if its port differs.',true));}
}
for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
  if (line.length>8192) continue;
  let request;
  // Windows PowerShell 5.1 prefixes piped input with a byte order mark.
  try {request=JSON.parse(line.replace(/^﻿/u,''));} catch {continue;}
  if (request && typeof request==='object' && request.jsonrpc==='2.0') await handle(request);
}
