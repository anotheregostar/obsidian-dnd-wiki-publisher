import test from 'node:test';
import assert from 'node:assert/strict';
import {answerLinkSegments,discordLinkedText} from '../answer-links.mjs';
import {CompanionEngine} from '../engine.mjs';
import {answerConversation} from '../conversation.mjs';
import {discordMessage} from '../worker.mjs';
import fs from 'node:fs';
import {join} from 'node:path';
const path=process.env.COMPANION_INDEX_DIR?join(process.env.COMPANION_INDEX_DIR,'companion-index.json'):new URL('../../index/companion-index.json',import.meta.url);
const index=JSON.parse(fs.readFileSync(path,'utf8'));
const e=new CompanionEngine(index),ask=(q,c='Waterdeep',p=null)=>answerConversation(e,'ask',{campaign:c,question:q,ai:false},p);
function checkMessage(m,c){
 assert.ok(m.content.length<=2000);assert.ok(!m.allowed_mentions.parse.length);
 assert.ok((m.embeds||[]).length<=10);
 const total=(m.embeds||[]).reduce((n,e)=>n+(e.title||'').length+(e.description||'').length+(e.footer?.text||'').length+(e.fields||[]).reduce((a,b)=>a+b.name.length+b.value.length,0),0);assert.ok(total<=6000,total);
 const fields=(m.embeds||[]).flatMap(e=>e.fields||[]);assert.ok(fields.every(f=>f.name.length<=256&&f.value.length<=1024));
 for(const x of [m.content,...(m.embeds||[]).flatMap(x=>[x.description,...(x.fields||[]).map(f=>f.value)])].filter(Boolean)){
  for(const link of x.matchAll(/https:\/\/anotheregostar\.github\.io\/obelisk\/(n-[a-f0-9]{24})\.html/g))assert.equal(e.docs.get(link[1])?.campaign,c);
  for(const l of x.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g))assert.match(l[1],/^https:\/\/anotheregostar\.github\.io\/obelisk\/(?:n-[a-f0-9]{24}\.html(?:#read-section-\d+)?|)$/);
 }
}
test('resolved answer uses inline links and a direct Open wiki button',async()=>{
 const {answer}=await ask('Who has the Stone of Golorr?'),m=discordMessage(answer,e,'Waterdeep');
 assert.match(m.content,/\[Laeral Silverhand\]\(https:\/\/anotheregostar\.github\.io\/obelisk\/n-/);assert.ok(m.components.flatMap(r=>r.components).some(c=>c.style===5&&c.label==='Open wiki page'));checkMessage(m,'Waterdeep');
});
test('profiles use real note overview, typed fields and portrait',async()=>{
 const {answer}=await ask('Who is Jarlaxle?');assert.equal(answer.profile.title,'Jarlaxle');const m=discordMessage(answer,e,'Waterdeep');
 assert.equal(m.embeds[0].title,'Jarlaxle');assert.match(m.embeds[0].thumbnail.url,/\/assets\/[a-f0-9]{64}\.webp$/);assert.ok(m.embeds[0].fields.length);checkMessage(m,'Waterdeep');
});
test('native renderer cards link related names and keep pagination intact',async()=>{
 let r=await ask('Show me the key events renderer for last session');let m=discordMessage(r.answer,e,'Waterdeep');
 assert.ok(m.embeds[0].fields.some(x=>/\[.+?\]\(https:\/\/anotheregostar/.test(x.value)));assert.ok(m.components[0].components.some(c=>c.label==='Next'));assert.ok(m.components[0].components.some(c=>c.style===5));checkMessage(m,'Waterdeep');
 r=await ask('next page','Waterdeep',r.state);m=discordMessage(r.answer,e,'Waterdeep');assert.equal(r.answer.page.index,1);checkMessage(m,'Waterdeep');
});
test('exact alias linking preserves text, refuses ambiguous and cross-campaign names; no partial URL at small limits',()=>{
 const a={id:'n-'+'a'.repeat(24),title:'Old Tsu',aliases:['Old Tsu','Tsu'],kind:'player',campaign:'Candlekeep'};
 const b={id:'n-'+'b'.repeat(24),title:'Tsu',aliases:['Tsu'],kind:'npc',campaign:'Candlekeep'};
 const c={id:'n-'+'c'.repeat(24),title:'Lif',aliases:[],kind:'npc',campaign:'Waterdeep'};
 const eng={docs:new Map([a,b,c].map(d=>[d.id,d]))};
 const text='Old Tsu talked to Tsu and Lif.',runs=answerLinkSegments(text,eng,'Candlekeep');assert.equal(runs.map(x=>x.text).join(''),text);assert.equal(runs.filter(x=>x.ref).length,1);assert.equal(runs[0].ref.id,a.id);
 assert.equal(discordLinkedText(text,eng,'Candlekeep',[],40),'Old Tsu talked to Tsu and Lif.');assert.ok(!discordLinkedText('Old Tsu '.repeat(300),eng,'Candlekeep',[],200).endsWith('html'));
});
test('all representative lookup, view, search, and clarification answers fit Discord limits in both campaigns',async()=>{
 for(const c of ['Waterdeep','Candlekeep']){
  for(const q of ['What happened last session?','What quests are still active?','What should we do next?','Show renderers for last session','Show me the timeline renderer for last session','What mysteries remain?','What about the suspicious one?','Show me the DM summary']){
   const {answer}=await ask(q,c);checkMessage(discordMessage(answer,e,c),c);
  }
 }
});
