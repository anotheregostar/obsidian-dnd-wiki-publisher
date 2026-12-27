import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {CompanionEngine} from '../engine.mjs';
import {answerConversation} from '../conversation.mjs';
import {discordMessage} from '../worker.mjs';
const data=JSON.parse(fs.readFileSync(join(process.env.COMPANION_INDEX_DIR||'formatted-index','companion-index.json'),'utf8'));
const e=new CompanionEngine(data);
const ask=(q,prev=null,campaign='Waterdeep',extra={})=>answerConversation(e,'ask',{campaign,question:q,...extra},prev);
const names=r=>r.answer.choices.map(id=>e.docs.get(id).title);
test('ambiguous item shorthand has two actual wiki candidates and no presumed holder',async()=>{
 const r=await ask('Who has the stone?');
 assert.equal(r.answer.kind,'ambiguous');assert.deepEqual(names(r),['Stone of Golorr','Ioun Stone of Reserve']);
 assert.doesNotMatch(r.answer.text,/Recorded item-note holder/);
 assert.ok(r.answer.refs.every(x=>x.campaign==='Waterdeep'));
 const a=await ask('1',r.state);assert.equal(a.answer.kind,'lookup');assert.match(a.answer.text,/Recorded item-note holder: Laeral Silverhand/);
 const b=await ask('the Ioun stone',r.state);assert.equal(b.answer.kind,'lookup');assert.match(b.answer.text,/Recorded item-note holder: Lords of the Edge/);
 const c=await ask('Where did we find it?',b.state);assert.match(c.answer.text,/Old Tower in the Dock Ward/);
});
test('reject listed possibilities, then search a new descriptive clue without forgetting original question',async()=>{
 const r=await ask('Who has the stone?');
 const a=await ask('something else',r.state);assert.equal(a.state.pending.route.intent,'holder');assert.deepEqual(a.state.pending.choices,[]);
 const b=await ask('pink pyramidal',a.state);assert.equal(b.answer.kind,'suggestion');assert.deepEqual(names(b),['Ioun Stone of Reserve']);
 const c=await ask('yes',b.state);assert.match(c.answer.text,/Lords of the Edge/);
});
test('a description searches actual visible item content instead of guessing',async()=>{
 const r=await ask('Who has the pink pyramidal stone?');assert.equal(r.answer.kind,'suggestion');assert.deepEqual(names(r),['Ioun Stone of Reserve']);
 const c=await ask('yes',r.state);assert.match(c.answer.text,/Recorded item-note holder: Lords of the Edge/);
 const wrong=await ask('Who has the pink pyramidal stone?',null,'Candlekeep');assert.ok(!wrong.answer.refs.some(r=>r.campaign!=='Candlekeep'));assert.ok(!wrong.answer.text.includes('Ioun Stone of Reserve'));
});
test('full canonical title bypasses clarification; ambiguous renderer keeps original operation',async()=>{
 const a=await ask('Who has the Stone of Golorr?');assert.equal(a.answer.kind,'lookup');assert.match(a.answer.text,/Laeral Silverhand/);
 const r=await ask('Show current state for the stone');assert.equal(r.answer.kind,'ambiguous');assert.ok(names(r).includes('Ioun Stone of Reserve'));
 const c=await ask('Ioun Stone of Reserve',r.state);assert.equal(c.answer.kind,'lookup');assert.match(c.answer.text,/Current State/);assert.ok(c.answer.cards.records.some(x=>x.title==='Current Holder'));
});
test('new unrelated question abandons pending lookup safely',async()=>{
 const r=await ask('Who has the stone?');const a=await ask('What level is Cote?',r.state);assert.equal(a.answer.kind,'lookup');assert.match(a.answer.text,/5/);assert.equal(a.state.pending,null);
});
test('Discord choice buttons are bounded and expire across turns/users/campaigns',async()=>{
 const r=await ask('Who has the stone?');const m=discordMessage(r.answer,e,'Waterdeep');
 const buttons=m.components.flatMap(x=>x.components).filter(x=>x.custom_id);
 assert.equal(buttons.length,3);assert.ok(buttons.every(x=>x.custom_id.length<=100));assert.ok(m.components.every(x=>x.components.length<=5));
 const choiceButton={nonce:r.state.pending.nonce,index:1};
 const a=await ask('2',r.state,'Waterdeep',{choiceButton});assert.match(a.answer.text,/Lords of the Edge/);
 assert.equal((await ask('2',a.state,'Waterdeep',{choiceButton})).answer.kind,'invalid');
 assert.equal((await ask('2',null,'Waterdeep',{choiceButton})).answer.kind,'invalid');
 assert.equal((await ask('2',r.state,'Candlekeep',{choiceButton})).answer.kind,'invalid');
});
test('signed Discord clarification interaction uses the same revision and user-scoped context',async()=>{
 const {createWorker}=await import('../worker.mjs');
 const {createReleaseLoader}=await import('../release.mjs');
 const folder=process.env.COMPANION_INDEX_DIR||'formatted-index',release=process.env.COMPANION_RELEASE_DIR||'approved-public';
 const loader=createReleaseLoader({fetcher:async u=>{const path=new URL(u).pathname.replace(/^\/obelisk\//,'');return new Response(fs.readFileSync(path==='version.json'?join(release,path):join(folder,path)));}});
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
 let clock=Date.now(),seq=BigInt('123456789012345850'),last;
 const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681',other='123456789012345682';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:'Waterdeep'}}),AI_ENABLED:'false'};
 const worker=createWorker({loader,now:()=>clock,synthesizer:async()=>{throw Error('No AI expected')},fetcher:async(_,opts)=>{last=JSON.parse(opts.body);return new Response('{}')}});
 async function call(data,type=2,who=user){
  const ts=String(Math.floor(clock/1000)),raw=JSON.stringify({id:String(seq++),type,application_id:app,guild_id:guild,channel_id:channel,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data});
  const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex'),tasks=[];
  const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});const ack=await r.json();await Promise.all(tasks);return {ack,last};
 }
 const start=await call({name:'ask',options:[{name:'question',value:'Who has the stone?'}]});
 assert.equal(start.ack.type,5);assert.match(start.last.content,/Ioun Stone of Reserve/);
 const id=start.last.components.flatMap(r=>r.components).find(b=>b.label.includes('Ioun Stone')).custom_id;
 const stranger=await call({custom_id:id},3,other);assert.match(stranger.last.content,/expired or belongs/);
 const selected=await call({custom_id:id},3);assert.match(selected.last.content,/Recorded item-note holder:.*Lords of the Edge/);
 const stale=await call({custom_id:id},3);assert.match(stale.last.content,/expired or belongs/);
});
test('natural descriptive replies remove conversational filler, and repeating ambiguous shorthand does not choose',async()=>{
 const r=await ask('Who has the stone?');
 for(const clue of ['the pink pyramidal one','the pink one','the one that stores spells']){
  const p=await ask(clue,r.state);assert.equal(p.answer.kind,'suggestion',p.answer.text);assert.deepEqual(names(p),['Ioun Stone of Reserve']);
 }
 const p=await ask('the stone',r.state);assert.equal(p.answer.kind,'ambiguous');assert.equal(p.answer.choices.length,2);
});
