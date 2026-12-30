import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {answerConversation,readableText} from '../conversation.mjs';
import {discordMessage} from '../worker.mjs';
const data=JSON.parse(fs.readFileSync(join(process.env.COMPANION_INDEX_DIR||'layout-index','companion-index.json'),'utf8'));
const engine=new CompanionEngine(data);
const ask=async(q,campaign='Waterdeep')=>(await answerConversation(engine,'ask',{campaign,question:q,ai:false})).answer;
const plain=s=>s.replace(/\s+/g,' ').trim();
test('long source prose is split at sentence boundaries without changing words',()=>{
 const sentence='The party went to the tavern and talked with people about the next steps. They discussed their recorded objectives, and then considered what information they needed before leaving. ';
 const source=sentence.repeat(5).trim(),display=readableText(source);assert.ok(display.includes('\n\n'));assert.equal(plain(display),plain(source));
 assert.equal(readableText('• First\n• Second\n\nNext paragraph.'),'• First\n• Second\n\nNext paragraph.');
});
test('real item abilities retain each wiki list item on its own line in answer and Discord',async()=>{
 const a=await ask('What can the Stone of Golorr do?'),m=discordMessage(a,engine,'Waterdeep');
 assert.equal(a.kind,'lookup');assert.ok(a.text.split('\n').filter(x=>x.startsWith('• ')).length>=6);assert.doesNotMatch(a.text,/^•\s*$/m);
 assert.match(a.text,/\n• Reads the memories/);assert.match(a.text,/\n\nProperties\n• /);
 assert.match([m.content,...(m.embeds||[]).map(e=>e.description||'')].join('\n'),/\n• Reads the memories/);
});
test('real quest checklist retains checkbox lines without orphan or duplicate bullet glyphs',async()=>{
 const a=await ask('What do we still need to do for Investigate the Icewind Dale Curse?');
 assert.equal(a.text.split('\n').filter(x=>x.startsWith('☐ ')).length,3);
 assert.doesNotMatch(a.text,/• ☐|^•\s*$/m);
});
test('profiles preserve readable paragraph breaks and source fields in both surfaces',async()=>{
 const a=await ask('Who is Captain Lorith Farn?'),m=discordMessage(a,engine,'Waterdeep');
 assert.ok(a.profile.summary.split('\n\n').length>=3);assert.ok(m.embeds[0].description.split('\n\n').length>=3);
 const b=await ask('What are Laeral’s titles?');assert.match(b.text,/Open Lord of Waterdeep\n\nLady Mage of Waterdeep/);
});
test('native highlights separate badges from the title and retain recorded card rows',async()=>{
 const a=await ask('What are our next steps?');
 const f=a.cards.records[0].fields.find(x=>x.label==='Latest recorded highlights');
 assert.match(f.value,/• The barrier closes around the party\n• The Feast of the Open Door/);
 assert.doesNotMatch(f.value,/DiscoveryThe|RoleplayThe/);
});
test('player journal paragraphs and labelled fields survive Discord formatting',async()=>{
 const a=await ask('Show Pip’s latest journal'),m=discordMessage(a,engine,'Waterdeep');
 assert.ok(a.cards.records[0].fields[0].value.split('\n\n').length>2);
 const value=m.embeds[0].fields[0].value;
 assert.ok(value.split('\n\n').length>1);assert.match(value,/badger/);assert.ok(value.length<=1024);
});
test('locational encounter excerpts have readable field boundaries and approved references',async()=>{
 const a=await ask('What happened when we visited Trollskull Manor?');
 assert.match(a.text,/Related Event:.+\nSession Date \/ Chapter:.+\nSummary of Interaction:/);
 assert.ok(a.refs.every(r=>r.campaign==='Waterdeep'));
});
test('captain alias within longer persona name links to correct published character',async()=>{
 const a=await ask('Who is Captain Lorith Farn?'),m=discordMessage(a,engine,'Waterdeep'),id=data.documents.find(d=>d.title==='Jarlaxle').id;
 assert.match(m.embeds[0].description,new RegExp('\\[Captain Zardoz Zord\\]\\(https://anotheregostar.github.io/obelisk/'+id+'\\.html\\)'));
 assert.doesNotMatch(m.embeds[0].description,/\[Captain\]\(.+?\) Zardoz Zord/);
});
