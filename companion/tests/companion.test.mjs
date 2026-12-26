import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {performance} from 'node:perf_hooks';
import {CompanionEngine} from '../engine.mjs';
import {createReleaseLoader,citationUrl,WIKI} from '../release.mjs';
import {createSynthesizer,reserveBudget,MODEL} from '../ai.mjs';
import {createWorker,discordMessage} from '../worker.mjs';
import {COMMANDS} from '../commands.mjs';
const folder=process.env.COMPANION_INDEX_DIR;
const releaseDir=process.env.COMPANION_RELEASE_DIR;
if(!folder||!releaseDir)throw Error('Set COMPANION_INDEX_DIR and COMPANION_RELEASE_DIR to the generated test artifacts and matching release.');
const index=JSON.parse(await readFile(join(folder,'companion-index.json')));
const manifest=JSON.parse(await readFile(join(folder,'companion-manifest.json')));
const version=await readFile(join(releaseDir,'version.json'));
const engine=new CompanionEngine(index);
const docs=new Map(index.documents.map(d=>[d.id,d]));
const W='Waterdeep', C='Candlekeep';
const cases=[
 ['who',W,'Jarlaxle','lookup','Jarlaxle',/drow/i],
 ['who',W,'Cote','lookup','Cote',/Level: 5/],
 ['who',W,'Pip','lookup','Pip Bellycobble',/Halfling/],
 ['who',W,'Saman','lookup','Saman Mirza',/Rogue/],
 ['who',W,'Tinkler','lookup','Tinkler Rebecca Dawn',null],
 ['who',W,'Barnibus','lookup','Barnibus Blastwind',/Alive/],
 ['who',W,'Barok','lookup','Barok Clanghammer',/Alive/],
 ['who',W,'Calian','lookup','Calian',/Alive/],
 ['who',W,'Laeral Silverhand','lookup','Laeral Silverhand',null],
 ['who',W,"Bregan D'aerthe",'lookup',"Bregan D'aerthe",/Faction/],
 ['who',C,'Carric','lookup','Carric',null],
 ['who',C,'Lumpy','lookup','Lumpy',null],
 ['who',C,'Old Tsu','lookup','Old Tsu',null],
 ['who',C,'Traveller','lookup','Traveller',null],
 ['who',C,'Astra','lookup','Astra',/Alive/],
 ['who',C,'Alchrist','lookup','Alchrist',/Alive/],
 ['who',C,'Corvalla','lookup','Corvalla',/Alive/],
 ['who',C,'Amberdune Pack','lookup','Amberdune Pack',/Faction/],
 ['quest',W,'Dragonstaff','lookup','Find the Dragonstaff of Ahghairon',/Completed/],
 ['quest',W,'Collect the Caches','lookup','Collect the Caches',/Active/],
 ['quest',W,'Stone of Golorr','lookup','Find the Stone of Golorr',/Completed/],
 ['quest',W,'Free Lif','lookup','Free Lif from the Trollskull Manor Disturbance',/Active/],
 ['quest',C,'Mountain Flowers','lookup','Gather Mountain Flowers for Astra',/Active/],
 ['quest',C,'Cursed Tomes','lookup','Investigate the Cursed Tomes',/Completed/],
 ['quest',C,'Vermillion','lookup','Investigate Vermillion',/Active/],
 ['quest',C,'Caravan Routes','lookup','Protect the Caravan Routes',/Active/],
 ['ask',W,'Who is Jarlaxle?','lookup','Jarlaxle',/drow/i],
 ['ask',W,'What is the status of the Dragonstaff quest?','lookup','Find the Dragonstaff of Ahghairon',/Completed/],
 ['ask',W,'When did we last meet Jarlaxle?','lookup','Jarlaxle',/2026-10-17/],
 ['ask',W,'Who has the Dragonstaff?','lookup','Dragonstaff of Ahghairon',/Barok Clanghammer/],
 ['ask',W,'What quests are active?','lookup','Free Lif from the Trollskull Manor Disturbance',/Active quests/],
 ['ask',W,'What happened in the latest session?','lookup','Waterdeep 2026-11-21 Session Summary',/2026-11-21/],
 ['search',W,'bronze lattice','evidence',null,/Relevant published records/],
 ['search',W,'Seven Masks Theatre','evidence','Seven Masks Theatre',/Relevant published records/],
 ['search',C,'Meenlock Lair','evidence',null,/Relevant published records/],
 ['ask',W,'What did Jarlaxle pay the party?','evidence',null,/40 platinum|5 gp|Relevant published records/],
 ['who',C,'Jarlaxle','not-found',null,/could not find/],
 ['ask',W,'zxqv noncanonical nonexistent','not-found',null,/couldn’t locate/],
 ['who','Unknown campaign','Cote','invalid',null,/Unknown campaign/],
 ['recap',W,'','lookup','Waterdeep 2026-11-21 Session Summary',/2026-11-21/],
 ['recap',C,'','lookup','Candlekeep 2026-08-07 Session Summary',/2026-08-07/],
 ['recap',W,'2026-10-17','lookup','Waterdeep 2026-10-17 Session Summary',/2026-10-17/],
 ['recap',W,'2026-02-30','invalid',null,/real session date/],
 ['recap',W,'2099-01-01','not-found',null,/No published/],
];
for(const [command,campaign,q,kind,title,pattern] of cases)test(command+' '+campaign+' '+(q||'(latest)'),()=>{
 const r=engine.answer(command,{campaign,question:q,date:command==='recap'?q:null});
 assert.equal(r.kind,kind,r.text);
 if(title)assert(r.refs.some(x=>x.title===title),r.text+' | '+r.refs.map(x=>x.title));
 if(pattern)assert.match(r.text,pattern);
 for(const x of r.refs){assert.equal(docs.get(x.id).campaign,campaign);assert.match(citationUrl(x),/^https:\/\/anotheregostar.github.io\/obelisk\/n-/);}
});
test('explicit directional relation and no invented reverse status',()=>{
 const a=engine.answer('relationships',{campaign:W,name:'Calian',target:'Tinkler'});
 assert.match(a.text,/Calian → Tinkler Rebecca Dawn: Neutral/);
 assert(!a.text.includes('Tinkler Rebecca Dawn → Calian: Neutral'));
});
test('ambiguous names return choices and no guess',()=>{
 const copy=structuredClone(index);const d=structuredClone(copy.documents.find(d=>d.title==='Cote'));d.id='n-000000000000000000000001';d.campaign=C;copy.documents.push(d);
 const answer=new CompanionEngine(copy).answer('who',{name:'Cote'});
 assert.equal(answer.kind,'ambiguous');assert.match(answer.text,/Waterdeep/);assert.match(answer.text,/Candlekeep/);
});
test('DM summaries, dashboards and personal player fields never indexed',()=>{
 assert.equal(index.excluded.dmsummary,18);assert.equal(index.documents.length,328);
 for(const d of index.documents){assert(!/dmsummary|dashboard|campaignhub/.test(d.kind));assert(!Object.hasOwn(d.fields,'Player'));}
 const routes=new Set(docs.keys());for(const e of index.relationships)assert([e.from,e.to,e.source].every(x=>routes.has(x)));
});
test('all section citations are real anchors in the published note HTML',async()=>{
 let count=0;for(const d of index.documents){const html=await readFile(join(releaseDir,d.id+'.html'),'utf8');for(const s of d.sections){if(s.anchor){assert(html.includes('id="'+s.anchor+'"'),d.title+': '+s.anchor);count++;}}}
 assert(count>1000);
});
test('optional AI stays disabled by default, falls back on invalid citation, cap, failure and timeout; valid citations resolve',async()=>{
 const lookup=engine.answer('ask',{campaign:W,question:'What did Jarlaxle pay the party?'});assert.equal(lookup.kind,'evidence');
 let count=0,reservations=0;
 const env={AI_ENABLED:'true',AI_FREE_PLAN_CONFIRMED:'true',DB:{},AI:{run:async(model,body)=>{count++;assert.equal(model,MODEL);assert.equal(body.max_completion_tokens,500);assert.equal(body.store,false);return {response:JSON.stringify({insufficient:false,claims:[{text:'A documented payment appears in the retrieved records.',sources:['E1']}]})}}}};
 const synth=createSynthesizer({reserve:async()=>{reservations++;return true;}});
 assert.equal(await synth({...env,AI_ENABLED:'false'},'test',lookup,'r','u'),lookup);assert.equal(count,0);
 assert.equal(await synth({...env,AI_FREE_PLAN_CONFIRMED:'false'},'test',lookup,'r','u'),lookup);assert.equal(count,0);
 assert.equal(await synth({...env,AI_MODEL:'unapproved-paid-model'},'test',lookup,'r','u'),lookup);assert.equal(count,0);
 const answer=await synth(env,'test',lookup,'r','u');assert.equal(answer.kind,'ai-assisted');assert.equal(count,1);assert.equal(reservations,1);
 assert.equal((await synth(env,'test',lookup,'r','u')).kind,'ai-assisted');assert.equal(count,1);
 const bad={...env,AI:{run:async()=>({response:'{"claims":[{"text":"Unverified","sources":["E999"]}]}'})}};
 assert.equal(await synth(bad,'bad',lookup,'r','u'),lookup);
 assert.equal(await synth({...env,AI:{run:async()=>{throw Error('429')}}},'failure',lookup,'r','u'),lookup);
 assert.equal(await createSynthesizer({reserve:async()=>false})(env,'budget',lookup,'r','u'),lookup);
 assert.equal(await createSynthesizer({reserve:async()=>true,timeoutMs:5})({...env,AI:{run:()=>new Promise(()=>{})}},'timeout',lookup,'r','u'),lookup);
 const dm=engine.answer('who',{campaign:W,name:'Cote'});assert.equal(await synth(env,'lookup',dm,'r','u'),dm);
});
test('atomic free-only daily and per-user reservation caps against actual SQLite',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(await readFile(new URL('../budget.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){return {async first(){const st=sqlite.prepare(sql);return st.get(Object.fromEntries(args.map((v,i)=>['?'+(i+1),v])));}}}}}};
 for(let i=0;i<8;i++)assert.equal(await reserveBudget(db,'2026-12-25','a'),true);
 assert.equal(await reserveBudget(db,'2026-12-25','a'),false);
 for(let i=0;i<42;i++)assert.equal(await reserveBudget(db,'2026-12-25','other'+i),true);
 assert.equal(await reserveBudget(db,'2026-12-25','exhausted'),false);
 assert.equal(await reserveBudget(db,'2026-12-26','a'),true);
 sqlite.close();
});
function fakeFetcher(overrides={}){
 return async url=>{
  const file=new URL(url).pathname.replace(/^\/obelisk\//,'');
  if(Object.hasOwn(overrides,file))return new Response(overrides[file]);
  const p=file==='version.json'?version:await readFile(join(folder,file));
  return new Response(p,{headers:{'content-length':String(p.length)}});
 }
}
test('read-only release loader verifies manifest, exact bytes, campaign and version; rejects stale/corrupt',async()=>{
 const load=createReleaseLoader({fetcher:fakeFetcher()});
 const a=await load(W);assert.equal(a.docs.size,187);assert.equal(await load(W),a);
 const b=await load(C);assert.equal(b.docs.size,141);
 await assert.rejects(()=>createReleaseLoader({fetcher:fakeFetcher({'version.json':JSON.stringify({...JSON.parse(version),vaultCommit:'f'.repeat(40)})})})(W),/revisions differ/);
 await assert.rejects(()=>createReleaseLoader({fetcher:fakeFetcher({'companion/waterdeep/catalog.json':'{}'})})(W),/checksum mismatch/);
 const shard=JSON.parse(await readFile(join(folder,'companion-waterdeep.json')));assert(shard.postings);assert.equal(a.index.documents.every(d=>d.campaign===W),true);
 for(const [command,campaign,q,kind,title,pattern] of cases.filter(x=>x[1]===W||x[1]===C)){const e=campaign===W?a:b;const r=await e.answer(command,{campaign,question:q,date:command==='recap'?q:null});assert.equal(r.kind,kind,r.text);if(title)assert(r.refs.some(x=>x.title===title),r.text);if(pattern)assert.match(r.text,pattern);}
});
test('cached publication is refused if live version changes after first load',async()=>{
 let stale=false;const underlying=fakeFetcher();const l=createReleaseLoader({fetcher:async url=>stale&&url.endsWith('version.json')?new Response(JSON.stringify({...JSON.parse(version),builtAt:'changed'})):underlying(url)});
 await l(W);stale=true;await assert.rejects(()=>l(W),/revisions differ/);
});
test('signed Discord interaction, invalid signature, unknown server/channel, share flag, and no AI on typed lookup',async()=>{
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex'),clock=Date.now(),ts=String(Math.floor(clock/1000));
 const app='123456789012345678',guild='123456789012345679',chan='123456789012345680',user='123456789012345681';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[chan]:W}}),AI_ENABLED:'false'};
 let replies=[],synths=0;
 const worker=createWorker({loader:createReleaseLoader({fetcher:fakeFetcher()}),synthesizer:async(...args)=>{synths++;return args[2]},now:()=>clock,fetcher:async(url,opts)=>{assert(url.startsWith('https://discord.com/api/v10/webhooks/'));replies.push(JSON.parse(opts.body));return new Response('{}')}});
 const body={type:2,application_id:app,guild_id:guild,channel_id:chan,token:'fake_token_for_mock_interactions_1234',member:{user:{id:user}},data:{name:'who',options:[{name:'name',value:'Cote'}]}};
 async function request(obj,invalid=false,stamp=ts){
  const raw=JSON.stringify(obj),signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(stamp+raw))).toString('hex');
  const tasks=[];const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':invalid?'0'.repeat(128):signature,'X-Signature-Timestamp':stamp},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  await Promise.all(tasks);return {status:r.status,body:r.status===200?await r.json():await r.text()};
 }
 assert.equal((await request({type:1})).body.type,1);
 assert.equal((await request(body,true)).status,401);
 assert.equal((await request(body,false,String(Number(ts)-500))).status,401);
 assert.equal((await request({...body,guild_id:'111'})).body.type,4);
 assert.equal((await request({...body,channel_id:'111'})).body.type,4);
 assert.equal((await request({...body,data:{...body.data,options:[...body.data.options,{name:'campaign',value:C}]}})).body.type,4);
 const ok=await request(body);assert.equal(ok.body.type,5);assert.equal(ok.body.data.flags,64);
 assert.match(replies[0].content,/Level: 5/);assert.deepEqual(replies[0].allowed_mentions,{parse:[]});assert.equal(synths,0);
 const publicResult=await request({...body,data:{...body.data,options:[...body.data.options,{name:'share',value:true}]}});
 assert.equal(publicResult.body.type,5);assert.equal(publicResult.body.data.flags,undefined);
 assert.equal(replies.length,2);
 const question={...body,data:{name:'ask',options:[{name:'question',value:'What did Jarlaxle pay the party?'},{name:'ai',value:false}]}};
 await request(question);assert.equal(synths,0);assert.match(replies.at(-1).content,/Relevant published records/);
 assert(replies.at(-1).embeds[0].description.includes('/obelisk/'));
 await request({...question,data:{...question.data,options:[{name:'question',value:'What did Jarlaxle pay the party?'}]}});assert.equal(synths,1);

});
test('command registration manifest is test-guild scoped by script and response limits are safe',()=>{
 assert.equal(COMMANDS.length,7);assert.equal(new Set(COMMANDS.map(x=>x.name)).size,7);
 const r=discordMessage({text:'a'.repeat(3000),refs:[{id:'n-843892b9ccdf516851621b9d',title:'Cote',anchor:null}]});
 assert(r.content.length<=2000);assert(r.embeds[0].description.includes('/obelisk/'));assert.deepEqual(r.allowed_mentions,{parse:[]});
});
test('warm retrieval benchmark (diagnostic, not cloud performance promise)',()=>{
 const t=performance.now();for(let i=0;i<30;i++)engine.answer('search',{campaign:W,question:'Jarlaxle Dragonstaff payment'});console.log('Warm local search average ms:',((performance.now()-t)/30).toFixed(2));
});
