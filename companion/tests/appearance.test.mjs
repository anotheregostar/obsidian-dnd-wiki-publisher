import test from 'node:test';
import assert from 'node:assert/strict';
import {BRAND_ICONS,BRAND_PALETTES,DEFAULT_APPEARANCE,APPEARANCE_STORAGE_KEY,brandAccent,brandAsset,normalizeAppearance,readAppearance,writeAppearance,workerAppearance} from '../appearance.mjs';
import {discordMessage} from '../worker.mjs';
import {kindColor} from '../answer-links.mjs';

test('all 16 combinations, safe paths, and independent defaults',()=>{
 for(const icon of Object.keys(BRAND_ICONS))for(const palette of Object.keys(BRAND_PALETTES)){
  const a={icon,palette};assert.deepEqual(normalizeAppearance(a),a);
  assert.equal(brandAsset(a),'branding/'+icon+'/'+palette+'/app.png');
  assert.equal(brandAsset(a,'favicon'),'branding/'+icon+'/'+palette+'/favicon.png');
  assert.equal(brandAccent(a),BRAND_PALETTES[palette].accent);
 }
 assert.deepEqual(normalizeAppearance(),DEFAULT_APPEARANCE);
 assert.deepEqual(normalizeAppearance({icon:'rune',palette:'../../wrong'}),{icon:'rune',palette:'monolith'});
 assert.deepEqual(normalizeAppearance({icon:'constructor',palette:'waystone'}),{icon:'archive',palette:'waystone'});
 assert.equal(brandAsset({icon:'../unsafe',palette:'__proto__'},'../unsafe'),'branding/archive/monolith/app.png');
 assert.deepEqual(workerAppearance({}),DEFAULT_APPEARANCE);
 assert.deepEqual(workerAppearance({COMPANION_BRAND_ICON:'waystone',COMPANION_BRAND_PALETTE:'rune'}),{icon:'waystone',palette:'rune'});
});
test('storage-denied and malformed saved preference remain safe',()=>{
 const entries=new Map([['obelisk.wiki.appearance.v1','sentinel']]);
 const storage={getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v)};
 assert.deepEqual(readAppearance(storage),DEFAULT_APPEARANCE);
 assert.equal(writeAppearance(storage,{icon:'waystone',palette:'rune'}),true);
 assert.deepEqual(readAppearance(storage),{icon:'waystone',palette:'rune'});
 assert.equal(entries.get('obelisk.wiki.appearance.v1'),'sentinel');
 entries.set(APPEARANCE_STORAGE_KEY,'oops');assert.deepEqual(readAppearance(storage),DEFAULT_APPEARANCE);
 const denied={getItem(){throw Error('permission denied')},setItem(){throw Error('permission denied')}};
 assert.deepEqual(readAppearance(denied),DEFAULT_APPEARANCE);
 assert.equal(writeAppearance(denied,{icon:'rune',palette:'archive'}),false);
 assert.equal(writeAppearance(null,{icon:'rune',palette:'archive'}),false);
});
test('generic Discord accents follow palette but typed semantic note colors survive',()=>{
 const ref={id:'n-843892b9ccdf516851621b9d',title:'Cote'};
 const profile={ref,title:'Cote',summary:'Recorded description',fields:[],label:'Player',kind:'player'};
 const answer={text:'Cote',refs:[ref],profile};
 for(const palette of Object.keys(BRAND_PALETTES)){
  const m=discordMessage(answer,null,null,{icon:'archive',palette});
  assert.equal(m.embeds.find(x=>x.title==='Cote').color,kindColor('player'));
  assert.equal(m.embeds.find(x=>x.title==='Published wiki sources').color,BRAND_PALETTES[palette].accent);
  assert.equal(m.content,'Cote');assert.deepEqual(m.allowed_mentions,{parse:[]});
 }
 assert.equal(discordMessage(answer).embeds.find(x=>x.title==='Published wiki sources').color,BRAND_PALETTES.monolith.accent);
});

test('signed Discord Worker reads its independent appearance environment',async()=>{
 const {createWorker}=await import('../worker.mjs');
 const {CompanionEngine}=await import('../engine.mjs');
 const {readFile}=await import('node:fs/promises');
 const {join}=await import('node:path');
 assert.ok(process.env.COMPANION_INDEX_DIR,'Set COMPANION_INDEX_DIR to the pinned test index.');
 const engine=new CompanionEngine(JSON.parse(await readFile(join(process.env.COMPANION_INDEX_DIR,'companion-index.json'))));
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const clock=Date.now(),stamp=String(Math.floor(clock/1000));
 const pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
 const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681';
 const env={DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:'Waterdeep'}}),AI_ENABLED:'false',COMPANION_BRAND_ICON:'waystone',COMPANION_BRAND_PALETTE:'rune'};
 const replies=[];
 const worker=createWorker({loader:async()=>engine,now:()=>clock,synthesizer:async()=>{throw new Error('Unexpected AI')},
  fetcher:async(url,opt)=>{assert.match(url,/^https:\/\/discord\.com\/api\/v10\/webhooks\//);replies.push(JSON.parse(opt.body));return new Response('{}')}});
 const body={type:2,application_id:app,guild_id:guild,channel_id:channel,token:'fake_token_for_mock_interactions_1234',member:{user:{id:user}},data:{name:'who',options:[{name:'name',value:'Cote'}]}};
 const raw=JSON.stringify(body),signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(stamp+raw))).toString('hex');
 const tasks=[],r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':stamp},body:raw}),env,{waitUntil:p=>tasks.push(p)});
 assert.equal((await r.json()).type,5);await Promise.all(tasks);
 assert.equal(replies.length,1);assert.equal(replies[0].embeds.find(x=>x.title==='Published wiki sources').color,BRAND_PALETTES.rune.accent);
 assert.equal(replies[0].embeds.find(x=>x.title==='Cote').color,kindColor('player'));
});
