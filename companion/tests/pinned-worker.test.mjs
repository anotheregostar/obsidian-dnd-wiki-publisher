import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createPinnedAssetWorker,pinnedAssetFetcher} from '../pinned-worker.mjs';
const folder=new URL('../../player-data/',import.meta.url).pathname;
const versionPath=process.env.TEST_PUBLIC_VERSION;
if(!versionPath)throw Error('Set TEST_PUBLIC_VERSION to the approved public snapshot version.json.');
const version=await readFile(versionPath);
const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
const key=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681';
const now=Date.now();
const manifest=JSON.parse(await readFile(join(folder,'companion-manifest.json'),'utf8'));
async function harness({changedVersion=false,tamper=false,noAssets=false}={}){
 const reads=[],upstream=[],replies=[];
 const env={DISCORD_PUBLIC_KEY:key,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:['Waterdeep','Candlekeep']}}),AI_ENABLED:'false'};
 if(!noAssets)env.PLAYER_DATA={fetch:async req=>{
  const p=new URL(req.url).pathname.slice(1);reads.push(p);
  if(tamper&&p==='companion/waterdeep/catalog.json')return new Response('{}');
  try{return new Response(await readFile(join(folder,p)))}catch{return new Response('Not found',{status:404})}
 }};
 let changed=changedVersion;
 const worker=createPinnedAssetWorker({now:()=>now,upstreamFetch:async url=>{
  upstream.push(url);assert.equal(url,'https://anotheregostar.github.io/obelisk/version.json');
  return new Response(changed?JSON.stringify({...JSON.parse(version),rendererCommit:'f'.repeat(40)}):version);
 },discordFetch:async(url,options)=>{assert(url.startsWith('https://discord.com/api/v10/webhooks/'));replies.push(JSON.parse(options.body));return new Response('{}')}});
 async function invoke(body,valid=true){
  const ts=String(Math.floor(now/1000)),raw=JSON.stringify(body),sig=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex'),tasks=[];
  const r=await worker.fetch(new Request('https://example.invalid/interactions',{method:'POST',headers:{'X-Signature-Ed25519':valid?sig:'0'.repeat(128),'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  await Promise.all(tasks);return r;
 }
 const command={id:'123456789012345684',type:2,application_id:app,guild_id:guild,channel_id:channel,token:'synthetic-token-no-secrets',member:{user:{id:user}},data:{name:'who',options:[{name:'name',value:'Jarlaxle'},{name:'campaign',value:'Waterdeep'}]}};
 return {env,worker,reads,upstream,replies,invoke,command,makeChanged:()=>changed=true};
}
test('only signed Discord POSTs access internal assets; public direct paths and other origins are denied',async()=>{
 const h=await harness();
 for(const path of ['/companion-manifest.json','/companion/waterdeep/catalog.json','/companion/candlekeep/note-n-000000000000000000000000.json','/interactions','/'])assert.equal((await h.worker.fetch(new Request('https://example.invalid'+path),h.env,{})).status,404);
 assert.equal(h.reads.length,0);assert.equal(h.upstream.length,0);
 assert.equal((await h.invoke({type:1})).status,200);assert.equal(h.reads.length,0);
 assert.equal((await h.invoke(h.command,false)).status,401);
 assert.equal(h.reads.length,0);assert.equal(h.upstream.length,0);
 assert.equal((await h.invoke(h.command)).status,200);
 assert.match(h.replies.at(-1).content,/Jarlaxle/);assert(h.replies.at(-1).embeds.some(x=>x.url?.startsWith('https://anotheregostar.github.io/obelisk/')));
 assert(h.upstream.length>=2);assert(h.reads.includes('companion-manifest.json'));assert(h.reads.includes(manifest.campaigns.Waterdeep.catalog.file));assert(!h.reads.some(p=>p.includes('candlekeep')));
 const f=pinnedAssetFetcher(h.env.PLAYER_DATA,()=>{throw Error('Unexpected upstream')});
 for(const u of ['https://evil.invalid/obelisk/version.json','https://anotheregostar.github.io/private/version.json','https://anotheregostar.github.io/obelisk/companion/waterdeep/evil.json','https://anotheregostar.github.io/obelisk/companion-manifest.json?unsafe=1'])assert.equal((await f(u)).status,404);
});
test('changed live wiki, tampered catalogue or missing binding fail closed; cached answers are reverified',async()=>{
 for(const opts of [{changedVersion:true},{tamper:true},{noAssets:true}]){
  const h=await harness(opts);assert.equal((await h.invoke(h.command)).status,200);assert.match(h.replies.at(-1).content,/unavailable or no longer matches/);assert(!h.replies.at(-1).embeds);
 }
 const h=await harness();await h.invoke(h.command);assert.match(h.replies.at(-1).content,/Jarlaxle/);h.makeChanged();await h.invoke(h.command);
 assert.match(h.replies.at(-1).content,/unavailable or no longer matches/);assert(!h.replies.at(-1).embeds);
});
