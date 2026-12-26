import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createReleaseLoader} from '../release.mjs';
import {createWorker} from '../worker.mjs';
import {createQuestionLogger,redact,eventId,logEnabled,auditOutcome,retentionDays} from '../question-log.mjs';
import {summarize,htmlReport,csvReport} from '../audit-report.mjs';
const W='Waterdeep',C='Candlekeep',folder=process.env.COMPANION_INDEX_DIR,release=process.env.COMPANION_RELEASE_DIR;
const schema=await readFile(new URL('../question-log.sql',import.meta.url),'utf8');
const contextSchema=await readFile(new URL('../context.sql',import.meta.url),'utf8');
const version=await readFile(join(release,'version.json'));
const dataLoader=createReleaseLoader({fetcher:async url=>{const f=new URL(url).pathname.replace(/^\/obelisk\//,'');return new Response(f==='version.json'?version:await readFile(join(folder,f)))}});
function d1(sql){
 const db=new DatabaseSync(':memory:');db.exec(sql);
 const binding={prepare(q){return {bind(...args){
  const p=Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]));
  return {async run(){return db.prepare(q).run(p)},async first(){return db.prepare(q).get(p)},async all(){return {results:db.prepare(q).all(p)}}};
 }}}};
 return {db,binding};
}
function envFor(binding){return {QUESTION_LOG:binding,QUESTION_LOG_ENABLED:'true',QUESTION_LOG_NOTICE_ACKNOWLEDGED:'true',QUESTION_LOG_RETENTION_DAYS:'30'};}
const now=Date.now(),revision='a'.repeat(64);
const first=(id,overrides={})=>({eventId:id.repeat(64),chainId:id.repeat(64),created:now,campaign:W,revision,command:'ask',opts:{question:'What is the Stone?'},operation:'describe',answer:{kind:'lookup',text:'Stone of Golorr',refs:[]},delivery:'delivered',continuation:false,...overrides});
function allRows(db){return db.prepare('SELECT * FROM companion_question_log ORDER BY seq').all();}
test('log defaults disabled, requires separate binding and notice acknowledgement',async()=>{
 const {db,binding}=d1(schema),logger=createQuestionLogger({clock:()=>now});
 assert(!logEnabled({}));assert(!logEnabled({QUESTION_LOG:binding,QUESTION_LOG_ENABLED:'true'}));
 assert.equal(await logger.write({QUESTION_LOG:binding,QUESTION_LOG_ENABLED:'true'},first('1')),false);
 assert.equal(allRows(db).length,0);
 assert.equal(await logger.write(envFor(binding),first('1')),true);
 assert.equal(allRows(db).length,1);
 db.close();
});
test('private diagnostic redactor preserves ordinary spelling and dates, masks common secrets and IDs',()=>{
 const a=redact('Who has the ston of Golor on 2026-11-21? mail toy@example.test 250-555-0100 <@123456789012345681> password=fake_secret_value https://example.test/path?secret=abc');
 assert.match(a.text,/ston of Golor on 2026-11-21/);
 assert(!/toy@example|250-555|123456789012345681|fake_secret_value|example.test\/path/.test(a.text));
 assert(a.redacted);
 const b=redact('token: sk-proj-fakeabcdefghijklmnop');
 assert(!b.text.includes('fakeabcdefghijklmnop'));
 assert.equal(redact('What is Jarlaxel’s faction?').redacted,false);
});
test('write idempotency, bounded preview, source scope, outcome, alias and spelling method, response time',async()=>{
 const {db,binding}=d1(schema),env=envFor(binding),logger=createQuestionLogger({clock:()=>now+150});
 const a=first('2',{answer:{kind:'lookup',text:'Interpreting “Jarlaxel” as Jarlaxle (spelling match).\n'+ 'x'.repeat(1200),refs:[{id:'n-'+'3'.repeat(24),campaign:W,anchor:'read-section-4',title:'Jarlaxle'},{id:'n-'+'4'.repeat(24),campaign:C,title:'unpermitted'},{id:'bad',campaign:W}]}});
 assert(await logger.write(env,a));assert(await logger.write(env,a));
 const rows=allRows(db);assert.equal(rows.length,1);assert.equal(rows[0].outcome,'answered');assert.equal(rows[0].resolution_method,'spelling-match');assert.equal(rows[0].response_ms,150);
 assert(rows[0].preview.length<=1000);assert.equal(JSON.parse(rows[0].refs).length,1);
 assert(!('user' in rows[0])&&!('guild' in rows[0])&&!('channel' in rows[0]));
 const k=await eventId('a'.repeat(64),'123456789012345681');assert.equal(k,await eventId('a'.repeat(64),'123456789012345681'));assert(!k.includes('123456789012345681'));
 db.close();
});
test('classification distinguishes clarification from lookup, evidence-only, search, refusal, AI and delivery failure',()=>{
 const value=first('a');
 assert.equal(auditOutcome({...value,state:{pending:{slot:'name'}}}),'clarification');
 assert.equal(auditOutcome({...value,answer:{kind:'evidence'},operation:'search'}),'search-results');
 assert.equal(auditOutcome({...value,answer:{kind:'evidence'}}),'evidence-only');
 assert.equal(auditOutcome({...value,answer:{kind:'ai-assisted'}}),'ai-assisted');
 assert.equal(auditOutcome({...value,answer:{kind:'not-found'},operation:'unavailable'}),'restricted');
 assert.equal(auditOutcome({...value,delivery:'failed'}),'delivery-failed');
 assert.equal(auditOutcome({...value,declined:true}),'declined');
 assert.equal(auditOutcome({...value,control:true}),'control');
 assert.equal(auditOutcome({...value,answer:{kind:'runtime-error'}}),'runtime-error');
});
test('SQL review and report group clarification chains without treating each prompt as an unanswered question',async()=>{
 const {db,binding}=d1(schema),env=envFor(binding),logger=createQuestionLogger({clock:()=>now});
 const pending={kind:'ambiguous',text:'Which person?'};
 await logger.write(env,first('1',{created:now-700000,opts:{question:'Who was that?'},answer:pending,state:{pending:{slot:'name'}}}));
 await logger.write(env,first('2',{created:now-10000,opts:{question:'What happened?'},answer:pending,state:{pending:{slot:'date'}}}));
 await logger.write(env,first('3',{created:now-3000,chainId:'2'.repeat(64),opts:{question:'October 17'},answer:{kind:'lookup',text:'Recorded summary'},continuation:true}));
 await logger.write(env,first('4',{opts:{question:'Where?'},answer:pending,state:{pending:{slot:'name'}}}));
 await logger.write(env,first('5',{opts:{question:'What is unknown thing?'},answer:{kind:'not-found',text:'Not documented'}}));
 const rows=allRows(db),data=summarize([{success:true,results:rows}],{now});
 assert.equal(data.rows,5);assert.equal(data.chains.length,4);assert.equal(data.counts['resolved-after-clarification'],1);assert.equal(data.counts['unresolved-clarification'],1);assert.equal(data.counts.pending,1);assert.equal(data.counts.unanswered,1);
 const view=db.prepare('SELECT original_question, review_status, turns FROM companion_question_review').all();
 assert(view.some(r=>r.original_question==='What happened?'&&r.turns===2&&r.review_status==='resolved-after-clarification'));
 assert(view.some(r=>r.original_question==='Who was that?'&&r.review_status==='unresolved-clarification'));
 assert.match(htmlReport(data),/needs better answers/);assert.match(csvReport(data),/resolved-after-clarification/);db.close();
});
test('retention purges old rows; supports short configurable retention and ignores invalid values',async()=>{
 const {db,binding}=d1(schema),env=envFor(binding);let clock=now;
 const logger=createQuestionLogger({clock:()=>clock});
 assert.equal(retentionDays({QUESTION_LOG_RETENTION_DAYS:'2'}),30);assert.equal(retentionDays({QUESTION_LOG_RETENTION_DAYS:'7'}),7);
 await logger.write(env,first('6'));assert.equal(allRows(db).length,1);
 clock+=31*86400000;env.QUESTION_LOG_ENABLED='false';assert(await logger.cleanup(env));assert.equal(allRows(db).length,0);db.close();
});
test('private report resists HTML and spreadsheet formula injection',async()=>{
 const {db,binding}=d1(schema),logger=createQuestionLogger({clock:()=>now});
 await logger.write(envFor(binding),first('7',{opts:{question:'=CMD(1) <script>bad()</script>'},answer:{kind:'not-found',text:'<img src=x onerror=alert(1)>'}}));
 const data=summarize(allRows(db),{now});const html=htmlReport(data),csv=csvReport(data);
 assert(html.includes('&lt;script&gt;bad()&lt;/script&gt;'));assert(!html.includes('<script>bad()'));assert(!html.includes('<img src=x onerror'));
 assert(csv.includes('"\'=CMD(1)'));
 assert.throws(()=>summarize([{...allRows(db)[0],event_id:'invalid'}],{now}),/Invalid/);
 db.close();
});
test('signed worker logs authorized questions, actual replies and clarification chains, without collecting user identity',async()=>{
 const audit=d1(schema),context=d1(contextSchema),pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex'),clock=Date.now(),ts=String(Math.floor(clock/1000));
 const app='123456789012345678',guild='123456789012345679',chan='123456789012345680',user='123456789012345681',other='123456789012345682';
 const env={...envFor(audit.binding),DB:context.binding,DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[chan]:W}}),AI_ENABLED:'false'};
 let seq=BigInt('123456789012345700'),last=null,fail=false;
 const worker=createWorker({loader:dataLoader,now:()=>clock,synthesizer:async()=>{throw Error('unexpected AI')},fetcher:async(url,opts)=>{last=JSON.parse(opts.body);return new Response('{}',{status:fail?500:200})}});
 async function ask(question,{who=user,channel=chan,command='ask',target,signatureOK=true}={}){
  const options=command==='recap'?[{name:'date',value:question}]:[{name:command==='who'||command==='quest'||command==='relationships'?'name':'question',value:question}];
  if(target)options.push({name:'target',value:target});
  const body={id:String(seq++),type:2,application_id:app,guild_id:guild,channel_id:channel,token:'fake_token_for_mock_interactions_1234',member:{user:{id:who}},data:{name:command,options}};
  const raw=JSON.stringify(body),signature=signatureOK?Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex'):'00'.repeat(64);
  const tasks=[];const response=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
  const type=response.ok?(await response.json()).type:response.status;await Promise.all(tasks);return {type,last};
 }
 assert.equal((await ask('Who has the stone?')).type,5);assert.match(last.content,/Private question diagnostics enabled/);
 assert.match(last.content,/Laeral Silverhand/);
 assert.match((await ask('Who was the guy we met at the theatre?')).last.content,/Which person/);
 assert.match((await ask('the one with a braided goatee')).last.content,/Did you mean Jarlaxle/);
 assert.match((await ask('yes')).last.content,/Confirmed: Jarlaxle/);
 await ask('Who has it now?',{who:other});
 await ask('What happened since I last played?');
 await ask('October 17');
 await ask('quests');
 await ask('active quests');
 await ask('What is the status?');
 // unrelated valid new question must not resolve pending status prompt
 await ask('What should we do next?');
 await ask('Who has the stone?',{channel:'123456789012345690'});
 await ask('Who has the stone?',{signatureOK:false});
 await ask('Who was Jarlaxle?',{command:'search'});
 await ask('Show me the DM summary');
 fail=true;await ask('Who is Jarlaxle?',{command:'who'});fail=false;
 const rows=allRows(audit.db);
 assert.equal(rows.length,14);
 assert.equal(rows[0].resolution_method,'campaign-alias');
 assert.equal(rows[1].outcome,'clarification');assert.equal(rows[2].outcome,'clarification');assert.equal(rows[3].outcome,'answered');
 assert.equal(rows[1].chain_id,rows[2].chain_id);assert.equal(rows[2].chain_id,rows[3].chain_id);assert.equal(rows[3].resolution_method,'clarified');
 assert.notEqual(rows[4].chain_id,rows[1].chain_id);assert.equal(rows[5].chain_id,rows[6].chain_id);assert.equal(rows[7].chain_id,rows[8].chain_id);
 assert.notEqual(rows[9].chain_id,rows[10].chain_id);
 assert.equal(rows[11].outcome,'search-results');assert.equal(rows[12].outcome,'restricted');assert.equal(rows[13].outcome,'delivery-failed');
 const joined=JSON.stringify(rows);for(const privateValue of [user,other,guild,chan,app,'fake_token_for_mock_interactions_1234'])assert(!joined.includes(privateValue));
 const contextRows=context.db.prepare('SELECT state FROM companion_context').all();assert(contextRows.every(r=>!r.state.includes('the one with')));
 audit.db.close();context.db.close();
});
test('logging storage failure cannot prevent bot reply or context follow-up; no logging when disabled',async()=>{
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']),pk=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex'),now=Date.now(),ts=String(Math.floor(now/1000));
 const app='123456789012345678',guild='123456789012345679',chan='123456789012345680',user='123456789012345681';
 const bad={prepare(){throw Error('synthetic DB failure')}};
 const env={...envFor(bad),DISCORD_PUBLIC_KEY:pk,DISCORD_APPLICATION_ID:app,COMPANION_CHANNELS:JSON.stringify({[guild]:{[chan]:W}})};
 let next=BigInt('123456789012345800'),last;
 const worker=createWorker({loader:dataLoader,now:()=>now,fetcher:async(_,opts)=>{last=JSON.parse(opts.body);return new Response('{}')}});
 async function ask(question){
  const raw=JSON.stringify({id:String(next++),type:2,application_id:app,guild_id:guild,channel_id:chan,token:'fake_token_for_mock_interactions_1234',member:{user:{id:user}},data:{name:'ask',options:[{name:'question',value:question}]}});
  const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(ts+raw))).toString('hex');
  const tasks=[];const r=await worker.fetch(new Request('https://local.test/interactions',{method:'POST',headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});assert.equal((await r.json()).type,5);await Promise.all(tasks);return last.content;
 }
 assert.match(await ask('Who has the stone?'),/Laeral/);assert.match(await ask('Who has it now?'),/Laeral/);
 env.QUESTION_LOG_ENABLED='false';assert.doesNotMatch(await ask('Who is Jarlaxle?'),/Private question diagnostics enabled/);
});
