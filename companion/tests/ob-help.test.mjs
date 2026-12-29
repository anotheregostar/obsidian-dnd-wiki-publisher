import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../worker.mjs';
import {COMMANDS} from '../commands.mjs';
const app='123456789012345678',guild='123456789012345679',channel='123456789012345680',user='123456789012345681';
const key=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
const pub=Buffer.from(await crypto.subtle.exportKey('raw',key.publicKey)).toString('hex');
let reads=0,logs=0,feedback=0;
const worker=createWorker({loader:async()=>{reads++;throw Error('should not reach index')},fetcher:async()=>{reads++;throw Error('should not fetch')},questionLogger:{write:async()=>{logs++;throw Error('should not write')}},feedbackStore:{stage:async()=>{feedback++;throw Error('should not stage')}}});
async function help({valid=true,configured=['Waterdeep','Candlekeep'],wrongChannel=false,options=[],enabled=true}={}){
 const env={DISCORD_APPLICATION_ID:app,DISCORD_PUBLIC_KEY:pub,COMPANION_CHANNELS:JSON.stringify({[guild]:{[channel]:configured}}),QUESTION_LOG_ENABLED:'true',QUESTION_LOG_NOTICE_ACKNOWLEDGED:enabled?'true':'false',QUESTION_LOG:{},QUESTION_LOG_RETENTION_DAYS:'30',COMPANION_FEEDBACK_ENABLED:'true',COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED:enabled?'true':'false',FEEDBACK_DB:{},COMPANION_FEEDBACK_RETENTION_DAYS:'30',COMPANION_REPEAT_PRIVACY_NOTICES:'false'};
 const body={type:2,id:'123456789012345682',application_id:app,guild_id:guild,channel_id:wrongChannel?'123456789012345689':channel,member:{user:{id:user}},token:'synthetic-no-secret-token',data:{name:'ob-help',options}};
 const raw=JSON.stringify(body),ts=String(Math.floor(Date.now()/1000)),sig=Buffer.from(await crypto.subtle.sign('Ed25519',key.privateKey,new TextEncoder().encode(ts+raw))).toString('hex');
 const tasks=[],r=await worker.fetch(new Request('https://unit.invalid/interactions',{method:'POST',headers:{'X-Signature-Ed25519':valid?sig:'0'.repeat(128),'X-Signature-Timestamp':ts},body:raw}),env,{waitUntil:p=>tasks.push(p)});
 assert.equal(tasks.length,0);return {status:r.status,reply:r.status===200?await r.json():null};
}
test('registered command has no options and each documented command exists',()=>{
 assert.deepEqual(COMMANDS.find(c=>c.name==='ob-help').options,[]);assert.equal(new Set(COMMANDS.map(c=>c.name)).size,9);
});
test('signed help is instant private, readable, bounded and contains accurate notice',async()=>{
 const {reply}=await help();assert.equal(reply.type,4);assert.equal(reply.data.flags,64);assert(reply.data.content.length<=2000);
 for(const {name} of COMMANDS)assert(reply.data.content.includes('/'+name),name);
 assert.match(reply.data.content,/30 days/);assert.match(reply.data.content,/10 minutes/);assert.match(reply.data.content,/not logged/);
 assert.match(reply.data.components[0].components[0].url,/https:\/\/anotheregostar\.github\.io\/obelisk\//);
 assert.equal(reads,0);assert.equal(logs,0);assert.equal(feedback,0);
});
test('help respects channel scope, feature switches, and signature/options validation',async()=>{
 const {reply}=await help({configured:['Candlekeep'],enabled:false});
 assert.match(reply.data.content,/Campaigns here: Candlekeep\./);assert.doesNotMatch(reply.data.content,/Waterdeep/);assert.match(reply.data.content,/diagnostics are currently off/);
 assert.match((await help({wrongChannel:true})).reply.data.content,/not enabled/);
 assert.match((await help({configured:[]})).reply.data.content,/No campaign/);
 assert.match((await help({options:[{name:'share',value:true}]})).reply.data.content,/Invalid help options/);
 assert.equal((await help({valid:false})).status,401);assert.equal(reads+logs+feedback,0);
});
