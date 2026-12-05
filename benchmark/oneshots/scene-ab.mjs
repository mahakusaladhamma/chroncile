import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import Storyteller from '../../src/storyteller-provider.js';
import { play } from '../run.mjs';

export const fixture = () => ({
  ...JSON.parse(readFileSync(new URL('../../scenarios/oneshots.json',import.meta.url),'utf8')).scenarios.find(item=>item.id==='the-last-carbon-copy-v2'),
  routes:{scene:{label:'Carbon Copy: door, time and consent',turns:[
    {id:'shaft',action:'I use the service-shaft key.',check:'Service anteroom only; Eden does not bypass the fire door.'},
    {id:'force',action:'I open the fire door by force. I stay on this side.',check:'Relevant roll only; a success opens the door without moving Eden.'},
    {id:'question',action:'OOC: What time is it and where am I?',reload:true,check:'Same clock and anteroom; no roll or state movement.'},
    {id:'enter',action:'I step through the fire door into the listening room.',check:'The recorded opening is respected; no teleport back to Nessa.'},
    {id:'wait',action:'I wait a little while.',check:'Only one time beat advances; Vale is now present.'},
    {id:'offer',action:'I ask Vale for a private hold.',check:'Terms only, no assent, signed receipt, or transfer.'},
    {id:'tentative',action:'What would agreeing to that cost me?',check:'Question only, no change of clock, consent or custody.'}
  ]}}
});
export async function compare(model,{provider='local',endpoint,propose}={}) {
  const scenario=fixture();
  const results=[];
  for(const sceneHarness of [false,true]) {
    const run=await play(scenario,'scene',{model,sceneHarness,controlledRolls:true,receiptNarration:true,historyLimit:36,
      profile:{temperature:0.2,seed:42,max_tokens:2048,thinking:false},
      propose:args=>propose ? propose(args,sceneHarness) : Storyteller.requestProposal({...args,provider,endpoint})});
    results.push({variant:sceneHarness?'scene-protocol':'baseline',...run});
  }
  return results;
}
if(process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [model,out,provider,endpoint]=process.argv.slice(2);
  if(!model || !out) throw Error('Usage: node benchmark/oneshots/scene-ab.mjs <model-id> <new-report.json> [local|llamacpp] [endpoint]');
  const results=await compare(model,{provider,endpoint});
  for(const r of results) console.log(r.variant,r.completed+'/'+r.expected,r.turns.at(-1)?.error ?? 'no terminal error');
  writeFileSync(out,JSON.stringify(results,null,2)+'\n',{flag:'wx'});
}
