import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {createReleaseLoader} from '../release.mjs';
import {answerConversation,CONTEXT_TTL_MS} from '../conversation.mjs';
import {discordMessage,createWorker} from '../worker.mjs';
import {rendererPage} from '../renderer-catalogue.mjs';
const folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR,W='Waterdeep',C='Candlekeep';
const index=JSON.parse(await readFile(join(folder,'companion-index.json'))),engine=new CompanionEngine(index),version=await readFile(join(release,'version.json'));
const loader=createReleaseLoader({fetcher:async u=>{const f=new URL(u).pathname.replace(/^\/obelisk\//,'');return new Response(f==='version.json'?version:await readFile(join(folder,f)))}});
const segments={Waterdeep:await loader(W),Candlekeep:await loader(C)};
const textOf=a=>[a.text,...(a.cards?.records||[]).map(r=>r.title+' '+r.fields.map(f=>f.label+': '+f.value).join(' '))].join('\n');
function verifyMessage(a){
 const m=discordMessage(a),chars=(m.embeds||[]).reduce((n,x)=>n+(x.title?.length||0)+(x.description?.length||0)+(x.footer?.text?.length||0)+(x.fields||[]).reduce((sum,y)=>sum+y.name.length+y.value.length,0),0);
 assert(chars<=6000);assert(m.content.length<=1800);assert((m.embeds||[]).length<=10);
 if(a.page&&a.cards?.records.length)assert.equal(m.embeds[0].fields.length,a.cards.records.length,'No omitted paginated rows: '+a.text);
 for(const e of m.embeds||[])for(const f of e.fields||[])assert(f.name.length<=256&&f.value.length<=1024);
 return m;
}
const cases=[
 [W,'show renderers for Laeral',/Available renderers/],
 [W,'show Jarlaxle’s events and interactions',/Events and interactions/],
 [W,'show objective checklist for Investigate the Icewind Dale Curse',/Objective checklist.*checklist[\s\S]*Contact|Objective checklist.*checklist[\s\S]*Harper/],
 [W,'show faction membership for Xanathar Guild',/Membership and affiliations/],
 [W,'show event participants for Meeting at the Seven Masks Theatre',/NPC\/PC Involvement · table · 5 recorded entries/],
 [W,'show current state for Stone of Golorr',/Stone of Golorr — Current State/],
 [W,'show physical features of Trollskull Manor',/Physical Features · section collection/],
 [W,'show chapter scenes for Trollskull Mystery',/Significant scenes · section collection/],
 [W,'show recent quests',/Lords of the Edge — Recent campaign activity \/ Recent Quests/],
 [W,'show Waterdeep campaign dashboard',/Waterdeep Campaign Hub — Available renderers/],
 [C,'show party dashboard',/The Line — Available renderers/],
 [W,'show campaign journal for campaign dashboard',/Campaign journal · cards · 5 recorded entries/],
 [W,'show player journals for Pip',/Pip Bellycobble — Player journals/],
 [W,'show key events renderer for last session',/Key Events · cards · 10 recorded entries/],
 [W,'show NPCs renderer for last long summary',/Entities Mentioned in this Session \/ NPCs/],
 [C,'show quest checklist for Gather Mountain Flowers for Astra',/Objective checklist · checklist · 2 recorded entries/],
 [C,'show party roster',/Current party · table · 4 recorded entries/],
 [C,'show faction activity for Avowed of Candlekeep',/Significant Faction Activity/],
 [W,'show NPC overview for Jarlaxle',/Current overview/],
 [W,'show items and loot renderer for session November 21',/Items and Loot/],
];
for(const [campaign,question,pattern] of cases)test(question,async()=>{
 for(const e of [engine,segments[campaign]]){
  const a=await answerConversation(e,'ask',{campaign,question});
  assert.equal(a.answer.kind,'lookup',a.answer.text);assert.match(textOf(a.answer),pattern);
  assert(a.answer.refs.every(r=>r.campaign===campaign));verifyMessage(a.answer);
 }
});
test('all player-facing kinds and every catalogue view have verified source anchors and bounded, complete pagination',async()=>{
 const kinds=new Set(index.documents.map(d=>d.kind));for(const k of ['npc','player','quest','location','item','faction','event','chapter','sessionsummary','longsummary','playersummary','campaignhub','partydashboard'])assert(kinds.has(k),k);
 let count=0,pages=0;
 for(const d of index.documents){
  assert.notEqual(d.kind,'dmsummary');assert(d.views.length>0,d.title);
  const raw=await readFile(join(release,d.id+'.html'),'utf8');
  const ids=new Set();
  for(const v of d.views){
   assert(!ids.has(v.id));ids.add(v.id);
   if(v.anchor)assert(raw.includes('id="'+v.anchor+'"'),d.title+' '+v.heading);
   assert(v.records.length>0);
   for(const r of v.records)for(const link of r.links){
    assert.equal(engine.docs.get(link.id)?.campaign,d.campaign);
    assert(raw.includes(link.id+'.html'));
   }
   const a=await rendererPage(engine,d.campaign,d.id,v.id,0);assert.equal(a.kind,'lookup',a.text);verifyMessage(a);count++;pages++;
   let rows=a.cards.records.length;
   for(let j=1;j<a.page.total;j++){
    const next=await rendererPage(engine,d.campaign,d.id,v.id,j);verifyMessage(next);rows+=next.cards.records.length;pages++;
    if(j===a.page.total-1)assert.equal(next.page.end,a.page.totalRows);
   }
   assert.equal(rows,a.page.totalRows);
  }
 }
 assert(count>3500);console.log('Catalogue views:',count,'all paginated pages:',pages);
});
test('dashboard projection removes actual roster personal-name column from catalogue and search text',async()=>{
 const ds=index.documents.filter(d=>['campaignhub','partydashboard'].includes(d.kind));assert.equal(ds.length,4);
 for(const d of ds){
  const h=await readFile(join(release,d.id+'.html'),'utf8'),table=/class="dash-table"[^>]*>([\s\S]*?)<\/table>/.exec(h)?.[1];assert(table);
  const cells=[...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].slice(1).map(x=>[...x[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(y=>y[1].replace(/<[^>]+>/g,'').trim()));
  const serialized=JSON.stringify({sections:d.sections,views:d.views});
  for(const row of cells)if(row[1])assert(!new RegExp('\\b'+row[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(serialized),'Personal name in dashboard '+d.title);
  const roster=d.views.find(v=>['Current party','The adventurers'].includes(v.heading));assert.equal(roster.records.length,4);assert(roster.records.every(r=>!r.fields.some(f=>f.label==='Player')));
 }
});
test('natural-language and explicit slash view support missing subject, ambiguous renderer, page text navigation and private scope',async()=>{
 for(const e of [engine,segments[W]]){
  let state;const ask=async question=>{const x=await answerConversation(e,'ask',{campaign:W,question},state);state=x.state;return x.answer;};
  assert.equal((await ask('show quest checklist')).kind,'ambiguous');assert.equal(state.pending.slot,'name');
  assert.match((await ask('Investigate the Icewind Dale Curse')).text,/Objective checklist/);
  const x=await ask('show Cote’s relationships');assert.equal(x.kind,'ambiguous');assert(state.rendererChoice);
  assert.match((await ask('1')).text,/Cote — Relationships/);
  const a=await ask('show renderers for Laeral');assert.equal(a.page.index,0);assert(a.page.total>1);
  const b=await ask('next page');assert.equal(b.page.index,1);assert.equal(b.page.nonce,a.page.nonce);
  const c=await ask('previous page');assert.equal(c.page.index,0);
  const d=await answerConversation(e,'view',{campaign:W,name:'Jarlaxle',renderer:'Relationships'});
  assert(['lookup','ambiguous'].includes(d.answer.kind));
  const f=await answerConversation(e,'ask',{campaign:W,question:'show Candlekeep campaign dashboard'});assert.equal(f.answer.kind,'invalid');
 }
});
test('page slices preserve every field value across pages: no silent loss from Discord limit',async()=>{
 const d=index.documents.find(d=>d.title==='Waterdeep 2026-11-21 Session Summary');
 const v=d.views.find(v=>/Key Events$/.test(v.heading));
 const a=await rendererPage(engine,W,d.id,v.id,0);let portions=0;
 for(let p=0;p<a.page.total;p++){const r=await rendererPage(engine,W,d.id,v.id,p);verifyMessage(r);portions+=r.cards.records.length;}
 assert.equal(portions,a.page.totalRows);assert(a.page.totalRows>=v.records.length);assert(v.records.length===10);
});
test('signed previous/next component requests are scoped to selecting user, channel, revision, TTL and bounds',async()=>{
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');let clock=Date.now();
 const app='123456789012345678',guild='123456789012345679',chan='123456789012345680',user='123456789012345681',other='123456789012345682';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[chan]:W}}),AI_ENABLED:'false'};
 let seq=BigInt('123456789012345850'),last,ai=0;
 const worker=createWorker({loader,now:()=>clock,synthesizer:async()=>{ai++;throw Error('Unexpected synthesis')},fetcher:async(_,opts)=>{last=JSON.parse(opts.body);return new Response('{}')}});
 async function call(data,type=2,who=user,ch=chan){
  const ts=String(Math.floor(clock/1000)),raw=JSON.stringify({id:String(seq++),type,application_id:app,guild_id:guild,channel_id:ch,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data});
  const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex'),tasks=[];
  const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});const ack=await r.json();await Promise.all(tasks);return {ack,last};
 }
 const x=await call({name:'view',options:[{name:'name',value:'Laeral'},{name:'renderer',value:'catalogue'}]});
 assert.equal(x.ack.type,5);assert(x.last.components[0].components[0].disabled);const id=x.last.components[0].components[1].custom_id;
 let y=await call({custom_id:id},3,other);assert.match(y.last.content,/expired or belongs/);
 y=await call({custom_id:id},3,user,'123456789012345689');assert.equal(y.ack.type,4);
 y=await call({custom_id:id},3);assert.match(y.last.content,/Page 2 of/);
 let prev=y.last.components[0].components[0].custom_id;assert.match((await call({custom_id:prev},3)).last.content,/Page 1 of/);
 clock+=CONTEXT_TTL_MS+10;assert.match((await call({custom_id:id},3)).last.content,/expired/);assert.equal(ai,0);
});
