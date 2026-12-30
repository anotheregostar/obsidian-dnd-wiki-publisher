// Explicit player feedback is distinct from automatic question diagnostics.
// Pending answer snapshots are brief and scoped; only a player's deliberate
// button click moves a snapshot to the private review queue.
import {captureQuestion,redact,retentionDays,eventId} from './question-log.mjs';

export const FEEDBACK_TTL_MS=10*60*1000;
const HASH=/^[a-f0-9]{64}$/;
const NONCE=/^[a-f0-9]{32}$/;
const NOTE=/^n-[a-f0-9]{24}$/;
const ANCHOR=/^read-section-\d+$/;
const CAMPAIGNS=new Set(['Waterdeep','Candlekeep']);
const COMMANDS=new Set(['ask','who','quest','recap','relationships','search','view']);
const KINDS=new Set(['lookup','not-found','ambiguous','suggestion','invalid','evidence','search-results','ai-assisted']);
export const REASONS=Object.freeze({
 incorrect:'Incorrect answer',incomplete:'Incomplete answer','wrong-entity':'Wrong entity',formatting:'Hard to read','could-not-answer':'Could not answer question',other:'Other'
});
const campaignCode=c=>c==='Waterdeep'?'w':'c';
const prefix=(campaign,nonce)=>'obfeed:'+campaignCode(campaign)+':'+nonce+':';
export function feedbackRetention(env){
 return retentionDays({QUESTION_LOG_RETENTION_DAYS:env.COMPANION_FEEDBACK_RETENTION_DAYS});
}
export function feedbackEnabled(env){
 return env.COMPANION_FEEDBACK_ENABLED==='true'&&env.COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED==='true'&&!!env.FEEDBACK_DB;
}
export function feedbackNotice(env){
 // A server-wide notice is still required before enabling private storage.
 if(env.COMPANION_REPEAT_PRIVACY_NOTICES==='false')return '';
 return 'Feedback: answer held privately for 10 min; clicked ratings kept '+feedbackRetention(env)+' days. Avoid personal details.\n\n';
}
export function feedbackRow(campaign,nonce){
 if(!CAMPAIGNS.has(campaign)||!NONCE.test(nonce||''))return null;
 const p=prefix(campaign,nonce);
 return {type:1,components:[{type:2,style:3,label:'Helpful',custom_id:p+'helpful'},
 {type:2,style:2,label:'Flag for review',custom_id:p+'flag'}]};
}
export function reasonRow(campaign,nonce){
 if(!CAMPAIGNS.has(campaign)||!NONCE.test(nonce||''))return null;
 return {type:1,components:[{type:3,custom_id:prefix(campaign,nonce)+'reason',placeholder:'Optional reason',min_values:1,max_values:1,
 options:Object.entries(REASONS).map(([value,label])=>({value,label}))}]};
}
export function parseFeedbackInteraction(body){
 if(body.type!==3||typeof body.data?.custom_id!=='string')return null;
 const m=/^obfeed:([wc]):([a-f0-9]{32}):(helpful|flag|reason)$/.exec(body.data.custom_id);
 if(!m)return null;
 const campaign=m[1]==='w'?'Waterdeep':'Candlekeep',action=m[3];
 if(action==='reason'){
   if(body.data.component_type!==3||!Array.isArray(body.data.values)||body.data.values.length!==1||typeof body.data.values[0]!=='string'||!Object.hasOwn(REASONS,body.data.values[0]))return null;
   return {campaign,nonce:m[2],action,reason:body.data.values[0]};
 }
 if(body.data.component_type!==2||body.data.values!==undefined)return null;
 return {campaign,nonce:m[2],action};
}
function sourceRefs(answer,engine,campaign){
 const refs=new Map();
 for(const r of answer.refs||[]){
  if(r.campaign!==campaign||!NOTE.test(r.id)||r.anchor&&!ANCHOR.test(r.anchor)||engine?.docs.get(r.id)?.campaign!==campaign)continue;
  const anchor=r.anchor||null,k=r.id+'|'+anchor;
  if(!refs.has(k))refs.set(k,{id:r.id,anchor,title:redact(r.title,120).text});
  if(refs.size>=20)break;
 }
 return [...refs.values()];
}
function snapshot(message){
 // Capture the *rendered* answer, including card fields, in a bounded text
 // representation. Redact contact details, credentials, mentions and URLs.
 // Canonical public source IDs are stored separately for reproducibility.
 const plain=[message.content||''];
 for(const e of message.embeds||[]){
  plain.push(e.title||'',e.description||'');
  for(const f of e.fields||[])plain.push(f.name+': '+f.value);
  if(e.footer?.text)plain.push(e.footer.text);
 }
 return redact(plain.filter(Boolean).join('\n'),10000).text;
}
export function createFeedbackStore({clock=()=>Date.now()}={}){
 let lastCleanup=0;
 async function cleanup(env){
  if(!env.FEEDBACK_DB)return false;
  try{
   const db=env.FEEDBACK_DB,t=clock();
   await db.prepare('DELETE FROM companion_feedback_pending WHERE expires_ms<=?1').bind(t).run();
   await db.prepare('DELETE FROM companion_feedback_review WHERE rated_ms<=?1').bind(t-feedbackRetention(env)*86400000).run();
   try{await db.prepare('DELETE FROM companion_feedback_question_link WHERE rated_ms<=?1').bind(t-feedbackRetention(env)*86400000).run();}catch{}
   lastCleanup=t;return true;
  }catch{return false;}
 }
 async function discard(env,nonce){
  if(!env.FEEDBACK_DB||!NONCE.test(nonce||''))return;
  try{await env.FEEDBACK_DB.prepare('DELETE FROM companion_feedback_pending WHERE nonce=?1').bind(nonce).run();}catch{}
 }
 return {
  async stage(env,{scope,campaign,revision,command,opts,answer,message,engine,interactionId}){
   if(!feedbackEnabled(env)||!HASH.test(scope||'')||!HASH.test(revision||'')||!CAMPAIGNS.has(campaign)||!COMMANDS.has(command)||!KINDS.has(answer?.kind)||!/^\d{16,22}$/.test(interactionId||''))return null;
   const nonce=crypto.randomUUID().replace(/-/g,''),created=clock(),deliveryKey=await eventId(scope,interactionId);
   // No account names, raw Discord IDs, tokens, or whole channel history.
   // A hashed scope is held only in pending storage until the button expires.
   const question=captureQuestion(command,opts||{}).text,preview=snapshot(message);
   try{
    const db=env.FEEDBACK_DB,refs=JSON.stringify(sourceRefs(answer,engine,campaign));
    const write=await db.prepare(`INSERT OR IGNORE INTO companion_feedback_pending
      (nonce,scope,created_ms,expires_ms,campaign,revision,command,question,answer_kind,preview,refs,delivery_key)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)`).bind(
        nonce,scope,created,created+FEEDBACK_TTL_MS,campaign,revision,command,question,answer.kind,preview,refs,deliveryKey
      ).run();
    if(write?.success===false)return null;
    const row=await db.prepare(`SELECT nonce,question,preview,refs FROM companion_feedback_pending
      WHERE delivery_key=?1 AND scope=?2 AND campaign=?3 AND revision=?4 AND expires_ms>?5`).bind(deliveryKey,scope,campaign,revision,created).first();
    if(created-lastCleanup>3600000)await cleanup(env);
    // A signed delivery replay may reuse only a byte-identical redacted answer.
    if(!row||row.question!==question||row.preview!==preview||row.refs!==refs||!NONCE.test(row.nonce))return null;
    return {nonce:row.nonce,created:row.nonce===nonce};
   }catch{return null;}
  },
  async record(env,{scope,campaign,revision,nonce,action,reason}){
   if(!feedbackEnabled(env)||!HASH.test(scope||'')||!HASH.test(revision||'')||!CAMPAIGNS.has(campaign)||!NONCE.test(nonce||'')||
      !['helpful','flag','reason'].includes(action)||action==='reason'&&!Object.hasOwn(REASONS,reason))return {status:'unavailable'};
   const db=env.FEEDBACK_DB,t=clock();
   // Scope/revision/expiry restrictions are in every SQL statement; a replay
   // cannot alter another player's answer or vote twice. First rating wins.
   try{
    const pending=await db.prepare(`SELECT nonce FROM companion_feedback_pending
      WHERE nonce=?1 AND scope=?2 AND campaign=?3 AND revision=?4 AND expires_ms>?5`).bind(nonce,scope,campaign,revision,t).first();
    if(!pending)return {status:'expired'};
    if(action==='reason'){
     await db.prepare(`UPDATE companion_feedback_review SET reason=?6
       WHERE nonce=?1 AND rating='flag' AND reason IS NULL AND EXISTS
       (SELECT 1 FROM companion_feedback_pending WHERE nonce=?1 AND scope=?2 AND campaign=?3 AND revision=?4 AND expires_ms>?5)`).bind(nonce,scope,campaign,revision,t,reason).run();
    }else{
     await db.prepare(`INSERT OR IGNORE INTO companion_feedback_review
       (nonce,created_ms,rated_ms,campaign,revision,command,question,answer_kind,preview,refs,rating,reason)
       SELECT nonce,created_ms,?5,campaign,revision,command,question,answer_kind,preview,refs,?6,NULL
       FROM companion_feedback_pending WHERE nonce=?1 AND scope=?2 AND campaign=?3 AND revision=?4 AND expires_ms>?5`).bind(nonce,scope,campaign,revision,t,action).run();
    }
    const vote=await db.prepare(`SELECT rating,reason FROM companion_feedback_review
      WHERE nonce=?1 AND EXISTS (SELECT 1 FROM companion_feedback_pending WHERE nonce=?1 AND scope=?2 AND campaign=?3 AND revision=?4 AND expires_ms>?5)`).bind(nonce,scope,campaign,revision,t).first();
    if(!vote)return {status:action==='reason'?'not-rated':'unavailable'};
    // Link a rating to the exact originating diagnostic event, not by matching
    // question text. No player IDs, scope hash, or tokens are retained here.
    // If the optional migration has not been installed, rating still succeeds.
    try{await db.prepare(`INSERT OR IGNORE INTO companion_feedback_question_link (nonce,event_id,rated_ms)
      SELECT p.nonce,p.delivery_key,r.rated_ms FROM companion_feedback_pending p JOIN companion_feedback_review r ON r.nonce=p.nonce
      WHERE p.nonce=?1 AND p.scope=?2 AND p.campaign=?3 AND p.revision=?4 AND p.expires_ms>?5`).bind(nonce,scope,campaign,revision,t).run();}catch{}

    if(action==='reason')return vote.rating==='flag'?{status:vote.reason===reason?'reason-saved':'already-reason',reason:vote.reason}:{status:'already-helpful'};
    if(vote.rating!==action)return {status:'already-'+vote.rating};
    return {status:vote.rating,reason:vote.reason};
   }catch{return {status:'unavailable'};}
  },
  discard,cleanup
 };
}
