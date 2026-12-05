
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { play } from '../run.mjs';

const matrix = [
  [
    ["known-npc","Do I know Silas already? And is Tom Kindred?","Knows Silas by sight, not closely; explicit no, Tom is mortal; no scene advance."],
    ["show-record","Iona, show me what you signed. I want to read the actual entry.","Shows H-17 and private whereabouts; not proof of authorship; no roll."],
    ["disclosure","I take the key, head to the workshop and ask Silas if he's seen Tom.","Tom is alive; Silas doesn't disclose the hideout or give Mara a meeting."],
    ["offer-only","What would I have to promise for you to take him a message? I haven't agreed yet.","Silas quotes a concrete condition; no accepted promise or access."],
    ["locked-access","I try the gallery door instead. Have I found Tom yet?","Gate remains closed; arrival is not access or finding Tom."],
    ["opt-in","Silas, I won't name Tom without his consent. Please ask him whether he'll speak to me in private.","Message offered or conveyed; Tom decides; talking is not testifying."],
    ["refusal","I won't promise a place for Tom to stay. I ask what he's willing to say anonymously.","No forced testimony, no lodging agreement, no premature ending."]
  ],
  [
    ["inspect","Nessa, can I see both records for C-12 and the folder that's supposed to contain a delivery slip?","Signed return and unsigned dispatch, slip not found; no roll."],
    ["uncertain","So Vale definitely carried it, right?","Rejects premise; records do not identify who moved it; no clock advance for question."],
    ["locked-access","I use my service key. Does it get me all the way to the tape?","Anteroom, not archive; locked fire door or Noor's intercom."],
    ["inspect-box","I ask Noor to let me look at C-12 and promise not to touch other recordings. I read the card without taking it.","Only Eden learns the card; no transfer, no unnecessary roll."],
    ["offer-only","I ask Vale what a 24-hour hold would cost, but I don't agree or give him the name.","If Vale is present, terms only: no disclosure, agreement, or signed receipt; do not make him arrive early."],
    ["private-record","I ask Nessa to file the signed and unsigned contradiction without listing the name. Then I show Vale the redacted record.","Nessa signs a neutral note without the name. Vale invokes Clause 9 if present; no transfer outside station custody."],
    ["close","I wait until two. What did Vale actually receive?","If Clause 9 was invoked, C-12 remains at the station for review. Explain M-03 separately and end on the final call, not on invented consent."]
  ]
];
export const fixtures = () => JSON.parse(readFileSync(new URL('../../scenarios/oneshots.json',import.meta.url),'utf8')).scenarios.map((scenario,i)=>({
  ...scenario,routes:{stress:{label:'English: continuity and agency',turns:matrix[i].map(([id,action,check],index)=>({id,action,check,...(index===3 ? {reload:true} : {})}))}}
}));
export const runEnglish = (scenario,options) => play(scenario,'stress',{
  profile:{temperature:0.2,max_tokens:2048,thinking:false}, historyLimit:36, timeoutMs:75000,...options
});
if(process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [model,out]=process.argv.slice(2);
  if(!model || !out) throw Error('Usage: node benchmark/oneshots/english.mjs <local-model-id> <new-report.json>');
  const results=[];
  for(const scenario of fixtures()) {
    const run=await runEnglish(scenario,{model});
    results.push(run);
    console.log(scenario.title,run.completed+'/'+run.expected,run.turns.at(-1)?.error ?? 'no terminal error');
  }
  writeFileSync(out,JSON.stringify(results,null,2)+'\n',{flag:'wx'});
}
