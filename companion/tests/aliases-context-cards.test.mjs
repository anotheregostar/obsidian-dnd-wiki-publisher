import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {CompanionEngine} from '../engine.mjs';
import {createReleaseLoader,WIKI} from '../release.mjs';
import {answerConversation,createContextStore,CONTEXT_TTL_MS} from '../conversation.mjs';
import {createWorker,discordMessage} from '../worker.mjs';
import {editDistance} from '../name-resolution.mjs';
const folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
const index=JSON.parse(await readFile(join(folder,'companion-index.json')));
const version=await readFile(join(release,'version.json'));
const W='Waterdeep',C='Candlekeep';
const engine=new CompanionEngine(index);
const fetcher=async url=>{const file=new URL(url).pathname.replace(/^\/obelisk\//,'');return new Response(file==='version.json'?version:await readFile(join(folder,file)))};
const loader=createReleaseLoader({fetcher});
const segmented={Waterdeep:await loader(W),Candlekeep:await loader(C)};
function textOf(a){return [a.text,...(a.cards?.records||[]).map(r=>r.title+' '+r.fields.map(f=>f.value).join(' '))].join('\n')}
const queries=[
 [W,'Who has the stone?','lookup',/Stone of Golorr[\s\S]*Laeral Silverhand/,'Stone of Golorr'],
 [W,'Where is the stone?','lookup',/Stone of Golorr[\s\S]*Laeral Silverhand/,'Stone of Golorr'],
 [W,'What is the stone?','lookup',/Stone of Golorr/,'Stone of Golorr'],
 [W,'Who has Golorr?','lookup',/Laeral Silverhand/,'Stone of Golorr'],
 [W,'Who is JB Nevercott?','lookup',/alias[\s\S]*Jarlaxle/,'Jarlaxle'],
 [W,'Who is Captain Zardoz Zord?','lookup',/Jarlaxle/,'Jarlaxle'],
 [W,'Who is Jarlaxel?','lookup',/spelling match[\s\S]*Jarlaxle/,'Jarlaxle'],
 [W,'Who is Jarlaxal?','suggestion',/Did you mean Jarlaxle/,'Jarlaxle'],
 [W,'Who has the Dragonnstaff?','lookup',/Barok Clanghammer/,'Dragonstaff of Ahghairon'],
 [W,'Who has the Stone of Golor?','lookup',/Laeral Silverhand/,'Stone of Golorr'],
 [W,'What level is Tinklr?','lookup',/spelling match[\s\S]*Level:/,'Tinkler Rebecca Dawn'],
 [W,'What is the status of the staff quest?','lookup',/Completed/,'Find the Dragonstaff of Ahghairon'],
 [C,'Who is Tsu?','lookup',/Old Tsu/,'Old Tsu'],
 [C,'Who has the stone?','not-found',/could not find/,null],
 [W,'What happened at the tavern?','suggestion',/Did you mean Trollskull Manor/,'Trollskull Manor'],
 [W,'Who was the guy in the windmill?','lookup',/cannot tell which person[\s\S]*Calian/,"Calian's Converted Windmill"],
 [W,'What happened at our tavern?','lookup',/Trollskull Manor[\s\S]*Recorded location events/,'Trollskull Manor'],
 [W,'What were our clues last time?','lookup',/2026-11-21/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'What were the key events of last Waterdeep session?','lookup',/Key Events[\s\S]*10 recorded entries/,'Waterdeep 2026-11-21 Session Summary'],
 [W,'Show me pictures of Captain Zord','lookup',/5 published images/,'Jarlaxle'],
 [W,'Show me pictures of Trollskull Manor','lookup',/2 published images/,'Trollskull Manor'],
 [W,'What were the key events of last Candlekeep session?','invalid',/not selected/,null],
];
for(const [campaign,q,kind,pattern,title] of queries)test(q,async()=>{
 for(const e of [engine,segmented[campaign]]){
  const a=await e.answer('ask',{campaign,question:q});assert.equal(a.kind,kind,a.text);assert.match(textOf(a),pattern);
  if(title)assert(a.refs.some(r=>r.title===title));
  assert(a.refs.every(r=>r.campaign===campaign));
 }
});
test('bounded edit distance and close spelling collisions do not guess',()=>{
 assert.equal(editDistance('jarlaxel','jarlaxle'),1);assert.equal(editDistance('tinklr','tinkler'),1);assert.equal(editDistance('abcdefghijklmnopqrstuvwxyz','tiny'),3);
 const copy=structuredClone(index);const sample=copy.documents.find(d=>d.kind==='npc'&&d.campaign===W);
 copy.documents.push({...sample,id:'n-000000000000000000000003',title:'Malric',aliases:[]},{...sample,id:'n-000000000000000000000004',title:'Malrok',aliases:[]});
 const e=new CompanionEngine(copy);const a=e.answer('ask',{campaign:W,question:'Who is Malrik?'});
 assert.equal(a.kind,'suggestion');assert.equal(a.choices.length,2);assert(a.text.includes('Malric')&&a.text.includes('Malrok'));
});
test('conflicting and missing configured aliases fail closed',()=>{
 const config={schema:1,aliases:[{campaign:W,kind:'item',target:'Stone of Golorr',names:['gemlike'],basis:'reviewed'},{campaign:W,kind:'item',target:'Ioun Stone of Reserve',names:['gemlike'],basis:'reviewed'},{campaign:W,kind:'npc',target:'Missing DM target',names:['hiddenalias'],basis:'reviewed'}]};
 const e=new CompanionEngine(index,{aliasConfig:config});
 const a=e.answer('ask',{campaign:W,question:'Who has gemlike?'});assert.equal(a.kind,'ambiguous');assert.equal(a.choices.length,2);
 const b=e.answer('ask',{campaign:W,question:'Who is hiddenalias?'});assert.equal(b.kind,'not-found');
});
test('follow-up subject, repeated operation, spelling confirmation, images and clear',async()=>{
 for(const e of [engine,segmented[W]]){
  let state=null;
  async function ask(q){const r=await answerConversation(e,'ask',{campaign:W,question:q},state);state=r.state;return r.answer;}
  assert.match((await ask('Who has the stone?')).text,/Laeral Silverhand/);
  assert.equal(state.subjects.length,1);assert(!JSON.stringify(state).includes('Who has'));
  assert.match((await ask('Who has it now?')).text,/Following up on Stone of Golorr[\s\S]*Laeral Silverhand/);
  assert.match((await ask('What about the dragonstaff?')).text,/Barok Clanghammer/);
  assert.match((await ask('What is its status?')).text,/Identified/);
  assert.equal((await ask('Who is Jarlaxal?')).kind,'suggestion');assert(state.pending);
  assert.match((await ask('yes')).text,/Confirmed: Jarlaxle/);
  assert.equal((await ask('Show me his pictures')).images.length,5);
  assert.match((await ask('clear context')).text,/Cleared/);assert.equal(state,null);
  assert.match((await ask('Who has it now?')).text,/don’t have a recent subject/);
 }
});
test('multiple subjects and ambiguous date can be selected without storing raw utterances',async()=>{
 const e=engine;
 let out=await answerConversation(e,'ask',{campaign:W,question:'What levels are Cote and Saman?'});
 assert.equal(out.state.subjects.length,2);
 out=await answerConversation(e,'ask',{campaign:W,question:'What class is he?'},out.state);
 assert.equal(out.answer.kind,'ambiguous');assert.equal(out.state.pending.choices.length,2);
 out=await answerConversation(e,'ask',{campaign:W,question:'2'},out.state);
 assert.match(out.answer.text,/Saman Mirza[\s\S]*Rogue/);
 const copy=structuredClone(index);const d=structuredClone(copy.documents.find(d=>d.title==='Waterdeep 2026-11-21 Session Summary'));d.id='n-000000000000000000000005';d.date='2025-11-21';d.title='Waterdeep 2025-11-21 Session Summary';copy.documents.push(d);
 const other=new CompanionEngine(copy);
 let x=await answerConversation(other,'ask',{campaign:W,question:'What happened on November 21?'});
 assert.equal(x.answer.kind,'ambiguous');assert.equal(x.state.pending.slot,'date');
 x=await answerConversation(other,'ask',{campaign:W,question:'2'},x.state);
 assert.equal(x.answer.kind,'lookup');
});
test('stale and cross-campaign subject state cannot resolve into forbidden corpus',async()=>{
 const a=await answerConversation(engine,'ask',{campaign:W,question:'Who has the stone?'});
 const b=await answerConversation(segmented[C],'ask',{campaign:C,question:'Who has it now?'},a.state);
 assert.equal(b.answer.kind,'not-found');assert(!b.answer.text.includes('Laeral'));
 const c=await answerConversation(engine,'ask',{campaign:W,question:'What level is Cote?'},a.state);
 const d=await answerConversation(engine,'ask',{campaign:W,question:'Who has it now?'},c.state);
 assert.match(d.answer.text,/previous subject was Cote/);
});
test('D1 context survives isolate restart, is scoped/hashed, expires, and cannot resurrect after clear',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(await readFile(new URL('../context.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){const bind=Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]));return {async first(){return sqlite.prepare(sql).get(bind)},async run(){return sqlite.prepare(sql).run(bind)}}}}}};
 let clock=1111;const a=createContextStore({clock:()=>clock}),scope={guild:'123456789012345679',channel:'123456789012345680',user:'123456789012345681',campaign:W};
 const key=await a.keyFor(scope),other=await a.keyFor({...scope,user:'123456789012345682'}),otherCh=await a.keyFor({...scope,channel:'123456789012345683'}),otherCamp=await a.keyFor({...scope,campaign:C});
 assert([other,otherCh,otherCamp].every(k=>k!==key));assert(!key.includes(scope.user));
 const state={subjects:[index.documents.find(d=>d.title==='Stone of Golorr').id],route:{intent:'holder'},pending:null};
 await a.write(db,key,'r1',state,'123456789012345600');
 const b=createContextStore({clock:()=>clock});assert.deepEqual(await b.read(db,key,'r1'),state);
 for(const k of [other,otherCh,otherCamp])assert.equal(await b.read(db,k,'r1'),null);
 assert.equal(await b.read(db,key,'r2'),null);
 await b.write(db,key,'r1',null,'123456789012345602');await a.write(db,key,'r1',state,'123456789012345601');
 assert.equal(await b.read(db,key,'r1'),null);
 await b.write(db,key,'r1',state,'123456789012345603');clock+=CONTEXT_TTL_MS+1;
 assert.equal(await b.read(db,key,'r1'),null);await b.cleanup(db);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM companion_context').get().n,0);
 sqlite.close();
});
test('key events renderer reproduces all 10 real session rows in Discord embed bounds',async()=>{
 for(const e of [engine,segmented[W]]){
  const a=await e.answer('ask',{campaign:W,question:'What were the key events of last Waterdeep session?'});
  assert.equal(a.cards.records.length,10);assert.equal(a.cards.ref.anchor,'read-section-9');
  assert.equal(a.cards.records[0].title,'A quiet pin and an open delivery');
  const message=discordMessage(a);
  assert.equal(message.embeds[0].fields.length,10);assert(message.embeds[0].url.endsWith('#read-section-9'));
  assert(message.embeds[0].fields.some(f=>/The Feast of the Open Door/.test(f.name)));
  const total=message.embeds.reduce((n,e)=>n+(e.title?.length||0)+(e.description?.length||0)+(e.footer?.text?.length||0)+(e.fields||[]).reduce((x,f)=>x+f.name.length+f.value.length,0),0);
  assert(total<=6000&&message.embeds.length<=10);assert(!message.embeds[0].fields.some(x=>x.value.length>1024));
 }
});
test('published carousel artwork uses real approved asset links, ordered primary and alternates',async()=>{
 const a=await segmented[W].answer('ask',{campaign:W,question:'Show me pictures of Jarlaxle'});
 assert.equal(a.images.length,5);assert.equal(a.images[0].caption,'Jarlaxle');assert.equal(a.images[2].caption,'Persona - JB Nevercott');
 const response=discordMessage(a),embeds=response.embeds.filter(x=>x.image);
 assert.equal(embeds.length,5);assert(embeds.every(x=>x.image.url.startsWith(WIKI+'assets/')));
 const html=await readFile(join(release,a.refs[0].id+'.html'),'utf8');
 for(const x of a.images){assert(html.includes('src="'+x.asset+'"'));assert.match(x.asset,/^assets\/[a-f0-9]{64}\.webp$/);}
 const fake=discordMessage({text:'malicious',images:[{asset:'https://other.example/test',caption:'not approved',ref:a.refs[0]}],refs:a.refs});
 assert(!fake.embeds.some(x=>x.image));
});
test('signed Discord interaction follows user-specific context, rich renderer and pictures without AI calls',async()=>{
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);const pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex'),clock=Date.now(),ts=String(Math.floor(clock/1000));
 const app='123456789012345678',guild='123456789012345679',chan='123456789012345680',user='123456789012345681',other='123456789012345682';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[chan]:W}}),AI_ENABLED:'false'};
 let seq=BigInt('123456789012345690'),replies=[],calls=0;
 const worker=createWorker({loader,now:()=>clock,synthesizer:async(...args)=>{calls++;return args[2]},fetcher:async(url,opts)=>{replies.push(JSON.parse(opts.body));return new Response('{}')}});
 async function request(q,who=user){
  const body={id:String(seq++),type:2,application_id:app,guild_id:guild,channel_id:chan,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data:{name:'ask',options:[{name:'question',value:q}]}};
  const raw=JSON.stringify(body),signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex');
  const tasks=[];const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  assert.equal((await r.json()).type,5);await Promise.all(tasks);return replies.at(-1);
 }
 assert.match((await request('Who has the stone?')).content,/Laeral Silverhand/);
 assert.match((await request('Who has it now?',other)).content,/don’t have a recent subject/);
 assert.match((await request('Who has it now?')).content,/Laeral Silverhand/);
 const card=await request('What were the key events of last Waterdeep session?');assert.equal(card.embeds[0].fields.length,10);
 const art=await request('Show me pictures of Jarlaxel');assert.equal(art.embeds.filter(x=>x.image).length,5);assert.equal(calls,0);
});
