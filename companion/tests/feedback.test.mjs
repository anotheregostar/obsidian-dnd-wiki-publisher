import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createWorker} from '../worker.mjs';
import {createReleaseLoader} from '../release.mjs';
import {createFeedbackStore,feedbackEnabled,FEEDBACK_TTL_MS} from '../feedback.mjs';
const folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
if(!folder||!release)throw Error('Set COMPANION_INDEX_DIR and COMPANION_RELEASE_DIR.');
const sql=await readFile(new URL('../feedback.sql',import.meta.url),'utf8');
const W='Waterdeep',C='Candlekeep';
const APP='123456789012345678',GUILD='123456789012345679',CHANNEL='123456789012345680',USER='123456789012345681',OTHER='123456789012345682',OTHER_CHANNEL='123456789012345683';
const privateToken='synthetic_test_only_never_store';
const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
const pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
const baseLoader=createReleaseLoader({fetcher:async url=>{
 const path=new URL(url).pathname.replace(/^\/obelisk\//,'');
 return new Response(await readFile(path==='version.json'?join(release,path):join(folder,path)));
}});
async function harness(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(sql);
 let clock=Date.now(),id=123456789000000000n,failDB=false,failDelivery=false,stale=false;
 const DB={prepare(s){return {bind(...args){
  const bound=Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]));
  return {
    async run(){if(failDB)throw Error('synthetic unavailable');const m=sqlite.prepare(s).run(bound);return {success:true,meta:{changes:m.changes}};},
    async first(){if(failDB)throw Error('synthetic unavailable');return sqlite.prepare(s).get(bound)||null;}
  };
 }}}};
 const replies=[],env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:APP,COMPANION_CHANNELS:JSON.stringify({[GUILD]:{[CHANNEL]:[W,C],[OTHER_CHANNEL]:W}}),AI_ENABLED:'false',
  FEEDBACK_DB:DB,COMPANION_FEEDBACK_ENABLED:'true',COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED:'true'};
 const worker=createWorker({now:()=>clock,loader:async c=>{
   const e=await baseLoader(c);return stale?{index:{release:{versionSha256:'f'.repeat(64)}}}:e;
 },fetcher:async (url,{method,body})=>{
  assert.equal(method,'PATCH');assert(url.startsWith('https://discord.com/api/v10/webhooks/'));
  replies.push(JSON.parse(body));return new Response('{}',{status:failDelivery?500:200});
 }});
 const create=(type,data,override={})=>({id:String(++id),type,application_id:APP,guild_id:GUILD,channel_id:CHANNEL,token:privateToken,member:{user:{id:USER,username:'NEVER-PERSIST'}},data,...override});
 async function request(body,{invalid=false,age=0}={}){
  const ts=String(Math.floor(clock/1000)-age),raw=JSON.stringify(body),sig=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex');
  const tasks=[],r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':invalid?'0'.repeat(128):sig,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  await Promise.all(tasks);return {status:r.status,body:r.status===200?await r.json():await r.text()};
 }
 function ask(name='Jarlaxle',share=false){return create(2,{name:'who',options:[{name:'name',value:name},{name:'campaign',value:W},{name:'share',value:share}]});}
 function buttons(){return replies.at(-1).components?.flatMap(x=>x.components).filter(x=>x.custom_id?.startsWith('obfeed:'))||[];}
 function vote(custom_id,override={},data={}){return create(3,{custom_id,component_type:2,...data},override);}
 function rows(table='companion_feedback_review'){return sqlite.prepare('SELECT * FROM '+table).all();}
 return {sqlite,env,worker,replies,request,create,ask,buttons,vote,rows,advance:ms=>clock+=ms,setFailDB:v=>failDB=v,setFailDelivery:v=>failDelivery=v,setStale:v=>stale=v};
}
test('private feedback is disabled without storage and both notice/enable settings, no diagnostic logging implied',async()=>{
 const h=await harness();
 for(const env of [{},{...h.env,FEEDBACK_DB:null},{...h.env,COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED:'false'},{...h.env,COMPANION_FEEDBACK_ENABLED:'false'}])assert(!feedbackEnabled(env));
 h.env.COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED='false';
 await h.request(h.ask());
 assert.equal(h.buttons().length,0);
 assert.equal(h.rows('companion_feedback_pending').length,0);
 assert.equal(h.rows().length,0);
 h.env.COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED='true';h.setFailDB(true);
 const result=await h.request(h.ask());
 assert.equal(result.body.type,5);assert.match(h.replies.at(-1).content,/Jarlaxle/i);
 assert.equal(h.buttons().length,0);assert.equal(h.rows('companion_feedback_pending').length,0);
 h.sqlite.close();
});
test('signed shared answer has exact scoped ephemeral feedback, optional reason, no account identity or duplicates',async()=>{
 const h=await harness(),slash=h.ask('Jarlaxle',true);
 const answer=await h.request(slash);assert.equal(answer.body.type,5);assert.equal(answer.body.data.flags,undefined);
 const rendered=h.replies.at(-1);assert.match(rendered.content,/held privately for 10 min/);assert(rendered.content.length<=2000);
 const buttons=h.buttons();assert.deepEqual(buttons.map(x=>x.label),['Helpful','Flag for review']);assert(buttons.every(x=>x.custom_id.length<=100));assert(rendered.components.length<=5);
 const pend=h.rows('companion_feedback_pending');assert.equal(pend.length,1);assert.equal(h.rows().length,0);
 assert.equal(pend[0].question,'Jarlaxle');assert.match(pend[0].preview,/Jarlaxle/i);assert.match(pend[0].revision,/^[a-f0-9]{64}$/);
 assert(JSON.parse(pend[0].refs).some(x=>x.title==='Jarlaxle'));
 const saved=await h.request(h.vote(buttons[1].custom_id));assert.equal(saved.body.type,5);assert.equal(saved.body.data.flags,64);
 assert.match(h.replies.at(-1).content,/flagged for private review/);
 const select=h.replies.at(-1).components[0].components[0];assert.equal(select.type,3);assert.deepEqual(select.options.map(x=>x.value),['incorrect','incomplete','wrong-entity','formatting','other']);
 let review=h.rows();assert.equal(review.length,1);assert.equal(review[0].rating,'flag');assert.equal(review[0].reason,null);
 assert.equal(review[0].question,pend[0].question);assert.equal(review[0].preview,pend[0].preview);assert.equal(review[0].refs,pend[0].refs);assert.equal(review[0].revision,pend[0].revision);
 const reason=h.vote(select.custom_id,{}, {component_type:3,values:['incorrect']});await h.request(reason);assert.match(h.replies.at(-1).content,/reason was saved/);
 await h.request(reason);await h.request(h.vote(select.custom_id,{}, {component_type:3,values:['formatting']}));assert.match(h.replies.at(-1).content,/already saved/);
 await h.request(h.vote(buttons[1].custom_id));assert.equal(h.rows().length,1);
 await h.request(h.vote(buttons[0].custom_id));assert.match(h.replies.at(-1).content,/already flagged/);
 review=h.rows();assert.equal(review[0].reason,'incorrect');assert.equal(review[0].rating,'flag');
 assert.deepEqual(review.map(x=>x.question),['Jarlaxle']);
 assert.equal(h.rows('companion_flagged_feedback').length,1);
 const reviewJSON=JSON.stringify(review);for(const v of [USER,GUILD,CHANNEL,APP,privateToken,'NEVER-PERSIST',pend[0].scope,pend[0].delivery_key])assert(!reviewJSON.includes(v));
 h.sqlite.close();
});
test('cross-user/channel/campaign, forged signature/nonces, stale revision or timestamp and invalid reason fail closed',async()=>{
 const h=await harness();await h.request(h.ask());const id=h.buttons()[1].custom_id;
 const cases=[h.vote(id,{member:{user:{id:OTHER}}}),h.vote(id,{channel_id:OTHER_CHANNEL}),h.vote(id.replace('obfeed:w:','obfeed:c:')),h.vote(id.replace(/[a-f0-9]{32}/,'0'.repeat(32)))];
 for(const req of cases){const ack=await h.request(req);assert.equal(ack.body.data.flags,64);assert.match(h.replies.at(-1).content,/expired or belongs/);assert.equal(h.rows().length,0);}
 assert.equal((await h.request(h.vote(id),{invalid:true})).status,401);
 assert.equal((await h.request(h.vote(id),{age:600})).status,401);
 assert.equal((await h.request(h.vote(id,{guild_id:'000'}))).body.type,4);
 assert.equal((await h.request(h.vote(id,{application_id:OTHER}))).body.type,4);
 assert.equal((await h.request(h.vote(id.replace(':flag',':reason'),{}, {component_type:3,values:['my raw personal detail']}))).body.type,4);
 assert.equal((await h.request(h.vote(id.replace(':flag',':reason'),{}, {component_type:3,values:['incorrect','other']}))).body.type,4);
 await h.request(h.vote(id.replace(':flag',':reason'),{}, {component_type:3,values:['incorrect']}));assert.match(h.replies.at(-1).content,/Flag the answer first|Flag the answer before/);assert.equal(h.rows().length,0);
 h.setStale(true);await h.request(h.vote(id));assert.match(h.replies.at(-1).content,/expired or belongs/);
 h.setStale(false);h.advance(FEEDBACK_TTL_MS+1);await h.request(h.vote(id));assert.match(h.replies.at(-1).content,/expired or belongs/);
 assert.equal(h.rows().length,0);
 const tasks=[];await h.worker.scheduled({},h.env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);assert.equal(h.rows('companion_feedback_pending').length,0);
 h.sqlite.close();
});
test('helpful, redacted failure review, signed answer replay and retention cleanup; no false positive on failed delivery',async()=>{
 const h=await harness();const q=h.ask('Jarlaxle');
 await h.request(q);const first=h.buttons()[0].custom_id;
 await h.request(q);assert.equal(h.rows('companion_feedback_pending').length,1);assert.equal(h.buttons()[0].custom_id,first);
 await h.request(h.vote(first));assert.match(h.replies.at(-1).content,/Helpful feedback saved privately/);
 assert.equal(h.rows()[0].rating,'helpful');assert.equal(h.rows('companion_flagged_feedback').length,0);
 await h.request(h.vote(first));assert.equal(h.rows().length,1);
 await h.request(h.ask('email example@private.test password=Secret123 my real name is John Doe'));
 const pend=h.rows('companion_feedback_pending').at(-1);assert(!JSON.stringify(pend).includes('example@private.test'));assert(!JSON.stringify(pend).includes('Secret123'));assert(!JSON.stringify(pend).includes('John Doe'));
 const id=h.buttons()[1].custom_id;h.setFailDB(true);await h.request(h.vote(id));assert.match(h.replies.at(-1).content,/unavailable/);assert.equal(h.rows().length,1);
 h.setFailDB(false);h.env.COMPANION_FEEDBACK_ENABLED='false';assert.equal((await h.request(h.vote(id))).body.type,4);assert.equal(h.rows().length,1);
 h.env.COMPANION_FEEDBACK_ENABLED='true';h.setFailDelivery(true);const before=h.rows('companion_feedback_pending').length;await h.request(h.ask('Cote'));assert.equal(h.rows('companion_feedback_pending').length,before);
 h.setFailDelivery(false);h.advance(31*86400000);h.env.COMPANION_FEEDBACK_ENABLED='false';const tasks=[];await h.worker.scheduled({},h.env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);assert.equal(h.rows().length,0);assert.equal(h.rows('companion_feedback_pending').length,0);h.sqlite.close();
});
test('feedback coexists with clarification choices and does not replace conversation context',async()=>{
 const h=await harness();
 await h.request(h.create(2,{name:'ask',options:[{name:'question',value:'Who has the stone?'},{name:'campaign',value:W},{name:'ai',value:false}]}));
 const rows=h.replies.at(-1).components;assert(rows.length<=5);const choice=rows.flatMap(x=>x.components).find(x=>x.custom_id?.startsWith('obpick:')&&x.label.includes('Golorr'));assert(choice);
 const flag=h.buttons()[1];await h.request(h.vote(flag.custom_id));
 await h.request(h.create(3,{custom_id:choice.custom_id,component_type:2}));
 assert.match(h.replies.at(-1).content,/Laeral/);assert.equal(h.buttons().length,2);
 h.sqlite.close();
});
