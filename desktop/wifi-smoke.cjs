// Opt-in integration test: the temporary listener and mock model stop in finally.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {X509Certificate,createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
async function wait(fn,label) {
  for(let i=0;i<150;i++){const value=await fn();if(value)return value;await sleep(100);}
  throw Error('Timed out: '+label);
}
const [ip,exe] = process.argv.slice(2);
if(!net.isIPv4(ip)||!exe)throw Error('Usage: node desktop/wifi-smoke.cjs <private-IPv4> <ChronicleDesk.exe>');
const chat = text => ({choices:[{finish_reason:'stop',message:{content:text}}]});
const answer = JSON.stringify({kind:'narrate',text:'The archive clerk opens the register.'});
let calls = 0;
const backend = http.createServer(async(req,res)=>{
  if(req.url==='/v1/models') return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({data:[{id:'wifi-fixture'}]}));
  if(req.url!=='/v1/chat/completions'||req.method!=='POST')return res.writeHead(404).end();
  let payload='';for await(const chunk of req)payload+=chunk;
  const body=JSON.parse(payload);
  calls++;
  if(body.stream){
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    return res.end('data: '+JSON.stringify({choices:[{delta:{content:'PC model reply'},finish_reason:null}]})+
      '\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
  }
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(chat(answer)));
});
(async()=>{
  await new Promise(r=>backend.listen(0,'127.0.0.1',r));
  const port = await new Promise(r=>{const s=net.createServer().listen(0,ip,()=>{const p=s.address().port;s.close(()=>r(p));});});
  const base='https://'+ip+':'+port;
  const out=await fs.mkdtemp(path.resolve('artifacts/wifi-test-'));
  // Relative output directory is intentionally in the ignored test artifacts folder.
  let child,chrome,ws;
  try {
    child=spawn(path.resolve(exe),['--serve-wifi-test',String(port),ip,String(backend.address().port),out],{windowsHide:true,stdio:'ignore'});
    const code=await wait(async()=>fs.readFile(path.join(out,'pair.txt'),'utf8').catch(()=>null),'test listener and cert generation');
    const root=new X509Certificate(await fs.readFile(path.join(out,'root.cer')));
    const leaf=new X509Certificate(await fs.readFile(path.join(out,'leaf.cer')));
    assert.equal(leaf.checkIP(ip),ip);
    const get=(route,{method='GET',headers={},body,ca=root.toString()}={})=>new Promise((resolve,reject)=>{
      const req=https.request(base+route,{method,headers,ca,timeout:3000},res=>{
        let content='';res.on('data',chunk=>content+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,content}));
      });
      req.on('timeout',()=>req.destroy(Error('TLS timeout')));req.on('error',reject);req.end(body);
    });
    const direct=await get('/');
    assert.match(direct.content,/Pair this browser/);
    const proxy='/api/wifi-model/llamacpp/v1';
    const meta={'Sec-Fetch-Site':'same-origin','X-ChronicleDesk-Bridge':'1'};
    assert.equal((await get(proxy+'/models',{headers:meta})).status,401);
    assert.equal((await get('/api/storyteller/status',{headers:meta})).status,401);
    assert.equal((await get('/scenarios/oneshots.json')).status,401);
    await assert.rejects(get('/',{ca:[]}));
    const form='code='+code;
    const pair={method:'POST',body:form,headers:{'Content-Type':'application/x-www-form-urlencoded','Content-Length':form.length,...meta}};
    assert.equal((await get('/__wifi_pair',{...pair,headers:{...pair.headers,Origin:'https://example.invalid'}})).status,403);
    const spki=createHash('sha256').update(leaf.publicKey.export({type:'spki',format:'der'})).digest('base64');
    const profile=path.join(out,'chrome-profile');
    chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'--ignore-certificate-errors-spki-list='+spki,'about:blank'],{stdio:'ignore',windowsHide:true});
    const info=await wait(()=>fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>null),'Chrome startup');
    const [debugPort,debugPath]=info.trim().split(/\r?\n/);
    ws=new WebSocket('ws://127.0.0.1:'+debugPort+debugPath);
    await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
    let seq=0;const inflight=new Map();
    ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&inflight.has(x.id)){const y=inflight.get(x.id);inflight.delete(x.id);x.error?y[1](Error(x.error.message)):y[0](x.result);}});
    const cmd=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params,sessionId}));});
    const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await cmd('Target.attachToTarget',{targetId,flatten:true});
    const c=(method,params)=>cmd(method,params,sessionId);
    const e=async(expression)=>{const out=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(out.exceptionDetails)throw Error(out.exceptionDetails.exception?.description??out.exceptionDetails.text);return out.result.value;};
    await c('Page.enable',{});await c('Network.enable',{});
    await c('Emulation.setDeviceMetricsOverride',{width:390,height:820,deviceScaleFactor:1,mobile:true});
    await c('Page.navigate',{url:base});
    await wait(()=>e("!!document.querySelector('#code')").catch(()=>false),'pair form');
    await e("document.getElementById('code').value="+JSON.stringify(code)+";document.querySelector('form button').click()");
    await wait(()=>e("!!document.querySelector('#new-chronicle') && ChronicleStoryteller.pairedWifi").catch(()=>false),'authenticated app').catch(async err=>{console.error(await e('JSON.stringify({url:location.href,secure:isSecureContext,body:document.body?.innerText.slice(0,200)})').catch(()=>''));throw err;});
    const {cookies}=await c('Network.getCookies',{urls:[base]});
    const auth=cookies.find(cookie=>cookie.name==='__Host-ChronicleDesk-Wifi');
    assert.ok(auth?.secure&&auth.httpOnly&&auth.sameSite==='Strict');
    assert.equal((await get('/__wifi_pair',{...pair,headers:{...pair.headers,Origin:base}})).headers['set-cookie'],undefined);
    const cookie=auth.name+'='+auth.value;
    assert.equal((await get(proxy+'/models',{headers:{...meta,Cookie:cookie}})).status,200);
    assert.equal((await get(proxy+'/models',{headers:{...meta,Cookie:cookie,'Sec-Fetch-Site':'cross-site',Origin:'https://example.invalid'}})).status,403);
    assert.equal((await get('/api/storyteller/status',{headers:{...meta,Cookie:cookie}})).status,200);
    assert.equal((await get(proxy+'/admin',{headers:{...meta,Cookie:cookie}})).status,404);
    assert.equal((await get(proxy+'/models?url=http://example.invalid',{headers:{...meta,Cookie:cookie}})).status,400);
    assert.equal(await e("isSecureContext && !!navigator.locks && !!crypto.subtle"),true);
    await wait(()=>e("!!document.querySelector('[data-scenario=the-last-carbon-copy-v2]')"),'scenario catalog');
    await e("document.querySelector('[data-scenario=the-last-carbon-copy-v2]').click()");
    await wait(()=>e('host?.scenarioId==="the-last-carbon-copy-v2"'),'solo start');
    await e("document.getElementById('storyteller-provider').value='llamacpp';document.getElementById('storyteller-provider').onchange();document.getElementById('storyteller-refresh').click()");
    await wait(()=>e("!!document.querySelector('#storyteller-model option[value=wifi-fixture]')"),'PC model list');
    await e("document.getElementById('storyteller-model').value='wifi-fixture';document.getElementById('storyteller-save').click()");
    await wait(()=>e("!document.getElementById('storyteller-dialog').open"),'model settings saved');
    await e("document.getElementById('entry').value='I ask Nessa about the ledger.';document.getElementById('composer').requestSubmit()");
    await wait(()=>e("host?.entries.some(row=>row.text==='The archive clerk opens the register.')"),'storyteller reply from PC');
    const lab=await e("ChronicleStoryteller.runLab({provider:'llamacpp',model:'wifi-fixture',prompt:'Hi',stream:true})");
    assert.equal(lab.answer,'PC model reply');assert.equal(lab.streamed,true);
    await c('Page.reload',{});
    await wait(()=>e("!!document.querySelector('#resume') && !document.querySelector('#resume').closest('[hidden]')").catch(()=>false),'resume available');
    await e("document.getElementById('resume').click()");
    await wait(()=>e("host?.entries.some(row=>row.text==='The archive clerk opens the register.')"),'saved chronicle after reload');
    await e("document.getElementById('leave').click()");
    await wait(()=>e("!host && !!document.querySelector('#new-chronicle').getClientRects().length"),'leave solo');
    await e("document.getElementById('new-chronicle').click();document.getElementById('title').value='Wi-Fi table';document.getElementById('rules').value='v20@1';document.querySelector('#create button[value=coop]').click()");
    await wait(()=>e("host?.title==='Wi-Fi table' && sessionMode==='coop'"),'hosting from Wi-Fi origin');
    const onDisk=await fs.readFile(path.join(out,'sessions.json'),'utf8');
    assert.ok(!onDisk.includes(auth.value));
    assert.deepEqual(Object.keys(JSON.parse(onDisk)),[createHash('sha256').update(auth.value).digest('hex').toUpperCase()]);
    await new Promise(resolve=>{child.once('exit',resolve);child.kill();});
    child=spawn(path.resolve(exe),['--serve-wifi-test',String(port),ip,String(backend.address().port),out],{windowsHide:true,stdio:'ignore'});
    const root2=await wait(async()=>{
      const next = new X509Certificate(await fs.readFile(path.join(out,'root.cer')).catch(()=>root.raw));
      return next.fingerprint256===root.fingerprint256 ? null : next.toString();
    },'restart');
    assert.equal((await get(proxy+'/models',{ca:root2,headers:{...meta,Cookie:cookie}})).status,200);

    assert.equal(calls,2);
    console.log('PASS: verified TLS chain, unpaired and cross-site denial, one-use code, secure session, solo save/resume, PC model selection, Storyteller and streamed Lab.');
  }finally{
    if(ws)ws.close();if(chrome)chrome.kill();if(child)child.kill();backend.close();
    for(const file of ['root.cer','leaf.cer','pair.txt','sessions.json'])await fs.unlink(path.join(out,file)).catch(()=>{});
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
