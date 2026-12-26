import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {createReleaseLoader} from '../release.mjs';
import {answerConversation} from '../conversation.mjs';
import {discordMessage,createWorker} from '../worker.mjs';
const W='Waterdeep',C='Candlekeep',folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
const index=JSON.parse(await readFile(join(folder,'companion-index.json'))),engine=new CompanionEngine(index);
const version=await readFile(join(release,'version.json'));
const fetcher=async url=>{const f=new URL(url).pathname.replace(/^\/obelisk\//,'');return new Response(f==='version.json'?version:await readFile(join(folder,f)))};
const loader=createReleaseLoader({fetcher}),segments={Waterdeep:await loader(W),Candlekeep:await loader(C)};
const textOf=a=>[a.text,...(a.cards?.records||[]).map(x=>x.title+' '+x.fields.map(f=>f.label+': '+f.value).join(' '))].join('\n');
const cases=[
 [W,'What should we do next?','lookup',/bronze grids[\s\S]*Investigate the Icewind Dale Curse/],
 [W,'Give me a quick briefing before tonight’s game.','lookup',/Next-session briefing[\s\S]*Barok/],
 [W,'What are our next steps?','lookup',/Next-session briefing/],
 [C,'Help me prepare for the next session','lookup',/Willard[\s\S]*Vermillion/],
 [W,'What quests are still active?','lookup',/4 recorded active quests[\s\S]*Free Lif/],
 [W,'Show me our active quests','lookup',/4 recorded active quests/],
 [W,'What quests do we have left?','lookup',/Free Lif/],
 [C,'Which quests are active?','lookup',/Protect the Caravan Routes/],
 [W,'What leads haven’t we investigated?','lookup',/Open leads[\s\S]*creaking hatch/],
 [W,'What mysteries are still open?','lookup',/creaking hatch/],
 [C,'What leads remain unresolved?','lookup',/red-haired visitor/],
 [W,'Who were we supposed to meet, and where?','lookup',/Recorded contacts[\s\S]*Revel.s End/],
 [W,'Which contacts?','ambiguous',/planned meetings or people we met/],
 [W,'Who are we meeting next?','lookup',/Recorded contacts/],
 [W,'What promises have we made?','lookup',/Barok[\s\S]*Earlier/],
 [W,'What did we say we would do?','lookup',/commitments/],
 [W,'Who was the guy we met at the theatre?','lookup',/cannot tell which person[\s\S]*Seven Masks Theatre[\s\S]*Which person/],
 [W,'Who is the person at the windmill?','lookup',/Calian/],
 [W,'Who was the man with a braided goatee?','ambiguous',/Jarlaxle/],
 [W,'What do we know about the Xanathar Guild?','lookup',/criminal organization/],
 [W,'Have we been to Seven Masks Theatre before?','lookup',/Meeting at the Seven Masks Theatre/],
 [W,'Did we ever visit Trollskull Manor?','lookup',/recorded location encounters/],
 [W,'What happened the last time we spoke to Laeral?','lookup',/Laeral Silverhand[\s\S]*2026-10-17/],
 [W,'Remind me of our last meeting with Jarlaxle','lookup',/recorded character activity/],
 [W,'Who has each magical item?','lookup',/Stone of Golorr[\s\S]*Laeral Silverhand/],
 [W,'List all items and their holders','lookup',/Bag of Holding/],
 [W,'What rewards are we still owed?','lookup',/not an outstanding balance[\s\S]*5,000 gp/],
 [W,'What rewards haven’t we collected yet?','lookup',/Promised/],
 [C,'Who still owes us gold?','lookup',/partial payment/],
 [W,'What do we know about the Dragonstaff’s powers?','lookup',/Recorded abilities and properties/],
 [W,'What can the Stone do?','lookup',/Stone of Golorr[\s\S]*abilities/],
 [W,'What items did we acquire last session?','not-found',/no item explicitly marked acquired/],
 [C,'What items did we acquire last session?','lookup',/Mind-Guarding Draughts/],
 [W,'Show our relationship graph for Jarlaxle','lookup',/recorded connected directions/],
 [W,'Show Jarlaxle’s relationship graph','lookup',/interactive graph/],
 [W,'Show a map of the Sword Coast','lookup',/published map artwork/],
 [W,'Show a map or picture of Trollskull Manor','lookup',/may be an illustration/],
 [W,'Show Pip’s timeline','lookup',/2026-11-21[\s\S]*barrier/],
 [W,'Show Pip timeline','lookup',/published timeline/],
 [W,'Show Pip’s timeline for last session','lookup',/published timeline renderer for 2026-11-21/],
 [W,'Show Pip’s timeline on October 17','lookup',/published timeline renderer for 2026-10-17/],
 [W,'Show Pip’s latest journal entries','lookup',/Latest 5 published player journal entries/],
 [W,'Show Pip’s backstory','lookup',/published backstory/],
 [W,'What happened since I last played?','ambiguous',/When was the last session you played/],
 [W,'Catch me up since October 17','lookup',/Catch-up — 1 published session[\s\S]*2026-11-21/],
 [W,'What changed between the last two sessions?','lookup',/2026-10-17[\s\S]*2026-11-21/],
 [C,'Compare our last two sessions','lookup',/Last two sessions/],
 [W,'What happened?','ambiguous',/Which session did you mean/],
 [W,'Show me a map','ambiguous',/Which location/],
 [W,'What is the status?','ambiguous',/Which quest/],
 [W,'quests','ambiguous',/active quests or completed quests/],
 [W,'active quests','lookup',/4 recorded active quests/],
 [W,'rewards','ambiguous',/reward review/],
 [W,'reward review','lookup',/not an outstanding balance/],
 [W,'inventory','ambiguous',/party’s recorded inventory/],
 [W,'all item holders','lookup',/Recorded holder/],
 [W,'planned contacts','lookup',/Recorded contacts/],
 [W,'Show the relationship graph','ambiguous',/Which character/],
];
for(const [campaign,q,kind,pattern] of cases)test(q,async()=>{
 for(const e of [engine,segments[campaign]]){
   const a=await e.answer('ask',{campaign,question:q});assert.equal(a.kind,kind,a.text);assert.match(textOf(a),pattern);
   assert(a.refs.every(r=>r.campaign===campaign),q);
   for(const r of a.refs){assert(e.docs.has(r.id));const doc=await e.fullDocument(e.docs.get(r.id));assert(!r.anchor||doc.sections.some(s=>s.anchor===r.anchor)||doc.renderers.some(s=>s.anchor===r.anchor));}
   const msg=discordMessage(a);
   const embedChars=(msg.embeds||[]).reduce((sum,x)=>sum+(x.title?.length||0)+(x.description?.length||0)+(x.footer?.text?.length||0)+(x.fields||[]).reduce((sum,f)=>sum+f.name.length+f.value.length,0),0);
   assert(embedChars<=6000);assert((msg.embeds||[]).length<=10);assert(msg.content.length<=1800);if(a.pending&&a.pending.slot==='name'&&a.text.includes('Which person'))assert(msg.content.includes('Which person'));
 }
});
test('vague subject, omitted date, named topic, pronoun and clarification replies preserve typed operation',async()=>{
 for(const e of [engine,segments[W]]){
  let state=null;
  const ask=async question=>{const r=await answerConversation(e,'ask',{campaign:W,question},state);state=r.state;return r.answer;};
  assert.equal((await ask('What is the status?')).kind,'ambiguous');assert(state.pending);assert(!JSON.stringify(state).includes('What is'));
  assert.match((await ask('Dragonstaff quest')).text,/Completed/);
  assert.equal((await ask('What happened since I last played?')).kind,'ambiguous');
  assert.equal(state.pending.slot,'date');
  assert.match((await ask('October 17')).text,/1 published session/);
  assert.equal((await ask('What happened since I last played?')).kind,'ambiguous');
  assert.match((await ask('October')).text,/1 published session/);
  assert.equal((await ask('What happened?')).kind,'ambiguous');
  assert.match((await ask('2')).text,/2026-10-17/);
  assert.equal((await ask('Show me a map')).kind,'ambiguous');
  assert.match((await ask('Trollskull Manor')).text,/published location artwork/);
  assert.match((await ask('Have we been to this location before?')).text,/Trollskull Manor.*recorded location encounters/);
  assert.equal((await ask('clear context')).kind,'lookup');
  assert.equal((await ask('the Stone')).kind,'ambiguous');
  assert.match((await ask('powers')).text,/Stone of Golorr[\s\S]*abilities/);
  assert.equal((await ask('clear context')).kind,'lookup');
  assert.equal((await ask('What do we know about this item’s powers?')).kind,'not-found');
  assert(state.pending);
  assert.match((await ask('the Stone')).text,/Recorded abilities/);
  assert.match((await ask('Who was the guy we met at the theatre?')).text,/Which person/);
  assert(state.pending.choices.length>0);
  assert.match((await ask('the one with a braided goatee')).text,/Did you mean Jarlaxle/);
  assert.match((await ask('yes')).text,/Confirmed: Jarlaxle/);
  assert.match((await ask('Who was the guy we met at the theatre?')).text,/Which person/);
  const choice=state.pending.choices[0],name=e.docs.get(choice).title;
  const confirmed=await ask('1');assert.match(confirmed.text,/Confirmed:/);assert(confirmed.text.includes(name));
 }
});
test('cards retain exact sources, current status and received-vs-promised distinctions',async()=>{
 const a=await engine.answer('ask',{campaign:W,question:'What rewards are we owed?'});
 assert.equal(a.cards.records.length,3);const dragon=a.cards.records.find(r=>r.title.includes('Dragonstaff'));
 assert.match(dragon.fields.find(f=>f.label==='Promised / offered').value,/5,000 gp/);
 assert.match(dragon.fields.find(f=>f.label==='Received record').value,/5 gp/);
 assert(a.refs.some(r=>r.id===dragon.source.id&&r.anchor===dragon.source.anchor));
 const b=await engine.answer('ask',{campaign:W,question:'What promises have we made?'});
 assert(b.cards.records.some(r=>r.title.startsWith('Earlier')&&r.fields.some(f=>/Not re-confirmed/.test(f.value))));
 const msg=discordMessage(b);assert(msg.embeds[0].fields.some(f=>f.value.includes('[Source](')));
});
test('companion does not infer an acquisition from transfers or mere item updates',async()=>{
 const w=await engine.answer('ask',{campaign:W,question:'What items did we acquire last session?'});
 assert.equal(w.kind,'not-found');assert(!w.cards);
 const c=await engine.answer('ask',{campaign:C,question:'What items did we acquire last session?'});
 assert.deepEqual(c.cards.records.map(r=>r.title),['Mind-Guarding Draughts']);
});
test('new routes do not bypass campaign scope or leak DM-only material through follow-up',async()=>{
 const a=await answerConversation(segments[W],'ask',{campaign:W,question:'Show the relationship graph'});
 const b=await answerConversation(segments[W],'ask',{campaign:W,question:'Astra in Candlekeep'},a.state);
 assert.equal(b.answer.kind,'invalid');
 const c=await answerConversation(segments[W],'ask',{campaign:W,question:'Show the DM summary'},a.state);
 assert.equal(c.answer.kind,'not-found');assert.match(c.answer.text,/cannot access DM summaries/);
});
test('signed Discord flow yields briefing, date clarification, reward cards, vague person confirmation and artwork with zero AI',async()=>{
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex'),clock=Date.now(),ts=String(Math.floor(clock/1000));
 const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:W}}),AI_ENABLED:'true'};
 let seq=BigInt('123456789012345700'),last,calls=0;
 const worker=createWorker({loader,now:()=>clock,synthesizer:async(...args)=>{calls++;return args[2]},fetcher:async(url,opts)=>{last=JSON.parse(opts.body);return new Response('{}')}});
 async function ask(question,who=user){
  const body={id:String(seq++),type:2,application_id:app,guild_id:guild,channel_id:channel,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data:{name:'ask',options:[{name:'question',value:question}]}};
  const raw=JSON.stringify(body),signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex');
  const tasks=[];const response=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  assert.equal((await response.json()).type,5);await Promise.all(tasks);return last;
 }
 assert.match((await ask('What should we do next?')).content,/Next-session briefing/);
 assert.match((await ask('What happened since I last played?')).content,/When was the last session/);
 assert.match((await ask('October 17')).content,/1 published session/);
 assert.match((await ask('What rewards are we still owed?')).embeds[0].fields[0].value,/Promised \/ offered/);
 assert.match((await ask('Who was the guy we met at the theatre?')).content,/Which person/);
 assert.match((await ask('the one with a braided goatee')).content,/Did you mean Jarlaxle/);
 assert.match((await ask('yes')).content,/Confirmed: Jarlaxle/);
 assert.equal((await ask('Show me his pictures')).embeds.filter(x=>x.image).length,5);
 assert.equal(calls,0);
});
test('PC timeline cards match actual published significant-scene renderer, with no nested duplication',async()=>{
 for(const campaign of [W,C])for(const e of [engine,segments[campaign]])for(const d of [...e.docs.values()].filter(d=>d.campaign===campaign&&d.kind==='player')){
  const raw=await readFile(join(release,d.id+'.html'),'utf8');
  const expected=[...raw.matchAll(/class="session-entry pc-timeline-scene"/g)].length;
  const a=await e.answer('ask',{campaign,question:'Show '+d.title+'’s timeline'});
  assert.equal(a.cards.records.length,expected);
  assert(a.cards.records.every(r=>r.fields.some(f=>f.label==='Session'&&/^\d{4}-\d{2}-\d{2}$/.test(f.value))));
  const dupe=new Set(a.cards.records.map(r=>r.title+'|'+r.fields.find(f=>f.label==='Session').value));
  assert.equal(dupe.size,expected);assert(a.cards.ref.anchor===d.renderers?.[0]?.anchor||/^read-section-\d+$/.test(a.cards.ref.anchor));
 }
});
