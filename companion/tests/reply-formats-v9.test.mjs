import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {createReleaseLoader} from '../release.mjs';
import {answerConversation} from '../conversation.mjs';
import {discordMessage} from '../worker.mjs';
const root=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
const load=createReleaseLoader({fetcher:async u=>{const p=new URL(u).pathname.replace(/^\/obelisk\//,'');return new Response(fs.readFileSync(p==='version.json'?join(release,p):join(root,p)))}});
const W='Waterdeep',C='Candlekeep';
const plain=s=>String(s||'').replace(/\[([^\]]+)\]\(https?:[^)]+\)/g,'$1');
const visible=m=>plain([m.content,...(m.embeds||[]).flatMap(e=>[e.title,e.description,...(e.fields||[]).flatMap(f=>[f.name,f.value])])].filter(Boolean).join('\n'));
function limits(m,e,c){
 assert.ok(m.content.length<=2000);
 assert.ok((m.embeds||[]).length<=10);
 let total=0;
 for(const b of m.embeds||[]){assert.ok((b.title||'').length<=256);assert.ok((b.description||'').length<=4096);total+=(b.title||'').length+(b.description||'').length+(b.footer?.text||'').length;for(const f of b.fields||[]){assert.ok(f.name.length<=256&&f.value.length<=1024);total+=f.name.length+f.value.length;}}
 assert.ok(total<=6000);assert.ok((m.components||[]).length<=5);assert.ok((m.components||[]).every(x=>x.components.length<=5));
 for(const id of JSON.stringify(m).match(/n-[a-f0-9]{24}(?=\.html)/g)||[])assert.equal(e.docs.get(id)?.campaign,c);
 assert.deepEqual(m.allowed_mentions,{parse:[]});
}
async function ask(q,c=W,previous=null,extra={}){const e=await load(c);const o=await answerConversation(e,'ask',{campaign:c,question:q,...extra},previous);const m=discordMessage(o.answer,e,c);limits(m,e,c);return {...o,m,text:visible(m),e};}
const cases=[
 ['What are Cote’s relationships?',W,'lookup',/Party.*character profile[\s\S]*Incoming[\s\S]*Hlam[\s\S]*Friendly[\s\S]*protective globes/],
 ['How does Pip feel about Jarlaxle?',W,'not-found',/Pip → Jarlaxle[\s\S]*Not recorded/],
 ['What are the active quests?',W,'lookup',/Collect the Caches[\s\S]*Free Lif[\s\S]*Investigate the Icewind Dale Curse[\s\S]*Stop the Arcane Brotherhood Expedition/],
 ['What do we still need to do for Investigate the Icewind Dale Curse?',W,'lookup',/3 remaining[\s\S]*Remaining objectives[\s\S]*Harpers/],
 ['What can the Stone of Golorr do?',W,'lookup',/Abilities[\s\S]*Reads the memories[\s\S]*Legend Lore[\s\S]*Properties[\s\S]*Laeral Silverhand/],
 ['What items does Saman have?',W,'lookup',/Held individually[\s\S]*Bag of Holding[\s\S]*Shared party possession[\s\S]*Lords of the Edge Pins/],
 ['What are our next steps?',W,'lookup',/Where we left off[\s\S]*Next steps[\s\S]*bronze grids[\s\S]*Barok/],
 ['Who was there last session?',W,'lookup',/Recorded present \(4\)[\s\S]*Cote.*Pip.*Saman.*Tinkler/],
 ['What level and race is Cote?',W,'lookup',/Cote[\s\S]*Level: 5 · Race: Half-Drow/],
 ['What race is Cote and Pip?',W,'lookup',/Cote · Race: Half-Drow[\s\S]*Pip · Race: Halfling/],
 ['When did we last meet Jarlaxle?',W,'lookup',/2026-10-17[\s\S]*Laeral accepts the vault outcome[\s\S]*not proof of a direct conversation/],
 ['What are the names of the factions in Waterdeep?',W,'lookup',/Factions \(13\)[\s\S]*Arcane Brotherhood[\s\S]*Zhentarim/],
 ['Show me all members of Bregan D’aerthe',W,'lookup',/Known members[\s\S]*Captain Zardoz Zord[\s\S]*Jarlaxle[\s\S]*Captain Lorith Farn/],
 ['Show me the player timeline for Pip',W,'lookup',/Pip · timeline[\s\S]*2026-11-21[\s\S]*The barrier closes around the party/],
 ['Where is Trollskull Manor located?',W,'lookup',/Location:[\s\S]*Trollskull Alley[\s\S]*North Ward/],
 ['What do we know about the sealed manor?',W,'ambiguous',/The Seal at Trollskull Manor.*Event[\s\S]*Trollskull Manor.*Location/],
 ['Which NPCs were in Maerin?',C,'lookup',/Recorded participants[\s\S]*Willard[\s\S]*Mentioned, not confirmed present[\s\S]*Ratman/],
 ['What are the outstanding threads from the last session?',W,'lookup',/Open threads[\s\S]*The cue and the creaking hatch[\s\S]*Established clues/]
];
for(const [q,c,kind,match] of cases)test(q,async()=>{const x=await ask(q,c);assert.equal(x.answer.kind,kind);assert.match(x.text,match);assert.doesNotMatch(x.text,/recorded or campaign alias/);});
test('both clarification choices are nonce- and campaign-bound; both records returned exactly once',async()=>{
 const a=await ask('What do we know about the sealed manor?');assert.equal(a.state.pending.choices.length,2);assert.equal(a.answer.clarification.allowBoth,true);
 const nonce=a.state.pending.nonce;const invalid=await ask('',W,a.state,{choiceButton:{nonce:'0'.repeat(32),index:7}});assert.equal(invalid.answer.kind,'invalid');
 const b=await ask('',W,a.state,{choiceButton:{nonce,index:7}});assert.equal(b.answer.kind,'lookup');assert.equal(new Set(b.answer.subjects).size,2);
 const wrong=await ask('',C,a.state,{choiceButton:{nonce,index:7}});assert.equal(wrong.answer.kind,'invalid');
});
test('new timeline paging keeps session records; no raw question in saved route',async()=>{
 const a=await ask('Show me the player timeline for Pip');assert(a.state.presentationContext.total>1);const context=a.state.presentationContext;assert.equal(context.route.intent,'profile-view');assert.match(context.route.name,/^n-[a-f0-9]{24}$/);
 const b=await ask('next page',W,a.state);assert.equal(b.answer.presentationPage.index,1);assert.notEqual(b.text,a.text);
});
test('private notes remain excluded',async()=>{const a=await ask('Show me DM summary');assert.equal(a.answer.restricted,true);assert.equal(a.answer.refs.length,0);});

test('signed Discord interaction renders both results and rejects another player',async()=>{
 const {createWorker}=await import('../worker.mjs');
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
 let clock=Date.now(),seq=BigInt('123456789012345850'),last;
 const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681',other='123456789012345682';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:W}}),AI_ENABLED:'false'};
 const worker=createWorker({loader:load,now:()=>clock,synthesizer:async()=>{throw Error('No AI expected')},fetcher:async(_,opts)=>{last=JSON.parse(opts.body);return new Response('{}')}});
 async function call(data,type=2,who=user){
  const ts=String(Math.floor(clock/1000)),raw=JSON.stringify({id:String(seq++),type,application_id:app,guild_id:guild,channel_id:channel,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data});
  const sig=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex'),tasks=[];
  const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':sig,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});const ack=await r.json();await Promise.all(tasks);return {ack,last};
 }
 const started=await call({name:'ask',options:[{name:'question',value:'What do we know about the sealed manor?'}]});
 assert.equal(started.ack.type,5);const both=started.last.components.flatMap(r=>r.components).find(b=>b.label==='Both');assert(both);
 const stranger=await call({custom_id:both.custom_id},3,other);assert.match(stranger.last.content,/expired or belongs/);
 const picked=await call({custom_id:both.custom_id},3);assert.match(visible(picked.last),/Trollskull Manor/);assert.match(visible(picked.last),/The Seal at Trollskull Manor/);
 const stale=await call({custom_id:both.custom_id},3);assert.match(stale.last.content,/expired or belongs/);
});
