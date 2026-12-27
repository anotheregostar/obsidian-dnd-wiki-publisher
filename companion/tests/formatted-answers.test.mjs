import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {answerConversation} from '../conversation.mjs';
import {discordMessage} from '../worker.mjs';
const dir=process.env.COMPANION_INDEX_DIR;
const data=JSON.parse(fs.readFileSync(dir?join(dir,'companion-index.json'):new URL('../../formatted-index/companion-index.json',import.meta.url),'utf8'));
const e=new CompanionEngine(data);
const ask=async(q,c='Waterdeep')=>(await answerConversation(e,'ask',{campaign:c,question:q,ai:false})).answer;
test('direct location variations follow source-backed contained-in hierarchy',async()=>{
 for(const q of ['Where is Trollskull Manor located?','Where is Trollskull Manor?','What is the location of Trollskull Manor?']){
  const a=await ask(q);assert.equal(a.kind,'lookup');assert.match(a.text,/Trollskull Alley → Waterdeep/);assert.match(a.text,/North Ward/);assert.ok(a.refs.some(r=>r.title==='Trollskull Alley'));assert.match(discordMessage(a,e,'Waterdeep').content,/\[Trollskull Alley\]\(https:/);
 }
});
test('location lookup does not invent a parent when absent or follow a cycle',async()=>{
 const ids=['n-'+'a'.repeat(24),'n-'+'b'.repeat(24)];
 const base={kind:'location',date:null,campaign:'Waterdeep',status:'',summary:'',sections:[{heading:'Overview',anchor:null,text:'Recorded location.'}],aliases:[],images:[],views:[]};
 const a={...base,id:ids[0],title:'Tower',fields:{'Contained in':'Ward'}};const b={...base,id:ids[1],title:'Ward',fields:{'Contained in':'Tower'}};
 const d=new CompanionEngine({schema:1,campaigns:['Waterdeep'],documents:[a,b],relationships:[],release:{}});
 const cyclic=await d.whereAnswer('Tower','Waterdeep');assert.match(cyclic.text,/Recorded location: Ward/);assert.doesNotMatch(cyclic.text,/Ward → Tower/);
 a.fields={};const strict=new CompanionEngine({schema:1,campaigns:['Waterdeep'],documents:[a],relationships:[],release:{}});const missing=await strict.whereAnswer('Tower','Waterdeep');assert.equal(missing.kind,'not-found');
});
test('holder direct answer is concise; explicit current location remains separate',async()=>{
 const a=await ask('Who has the Stone of Golorr?');assert.match(a.text,/Recorded item-note holder: Laeral Silverhand/);assert.doesNotMatch(a.text,/Further Ownership History|Discovered by/);assert.ok(a.text.length<400);assert.match(a.text,/\n\n/);
 const b=await ask('Where is the Stone of Golorr located?');assert.match(b.text,/Recorded last known location: In the custody of Laeral Silverhand/);
});
test('recap retains actual paragraph breaks and source anchors',async()=>{
 const a=await ask('What happened last session?');assert.equal(a.kind,'lookup');assert.ok(a.text.split('\n\n').length>=3);assert.ok(a.refs.some(r=>r.heading.includes('Prose Summary')));
 assert.doesNotMatch(a.text,/Pip Bellycobble 's/);
});
test('current state renderer has labeled records rather than fragmented text',async()=>{
 const a=await ask('Show me current state of Stone of Golorr');assert.ok(a.cards.records.some(r=>r.title==='Current Holder'&&r.fields.some(f=>f.value==='Laeral Silverhand')));assert.ok(a.cards.records.some(r=>r.title==='Last Known Location'&&r.fields.some(f=>f.value==='In the custody of Laeral Silverhand.')));
});
test('formatting data and direct query results remain restricted to approved campaigns',async()=>{
 assert.equal(data.documents.length,332);assert.ok(data.documents.every(d=>d.kind!=='dmsummary'));assert.ok(data.documents.some(d=>d.sections.some(s=>s.display?.includes('\n\n'))));const a=await ask('Where is Trollskull Manor located?','Candlekeep');assert.ok(!a.refs.some(r=>r.campaign==='Waterdeep'));
});
