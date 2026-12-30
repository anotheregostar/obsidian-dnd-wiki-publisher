// Explicitly enabled, separate private D1 diagnostics storage. Not connected to
// the published index, AI provider or player-facing search. Never log to console.
export const DEFAULT_RETENTION_DAYS=30;
const ID=/^[a-f0-9]{64}$/;
const NOTE=/^n-[a-f0-9]{24}$/;
const ANCHOR=/^read-section-\d+$/;
const PUBLIC_CAMPAIGNS=new Set(['Waterdeep','Candlekeep']);
const COMMANDS=new Set(['ask','who','quest','recap','relationships','search','status','view']);
const KINDS=new Set(['lookup','not-found','ambiguous','suggestion','invalid','evidence','search-results','ai-assisted','runtime-error']);
const bounded=(v,n)=>String(v??'').slice(0,n);
export function retentionDays(env){
 const n=Number(env.QUESTION_LOG_RETENTION_DAYS);
 return Number.isInteger(n)&&n>=7&&n<=90?n:DEFAULT_RETENTION_DAYS;
}
export function logEnabled(env){
 return env.QUESTION_LOG_ENABLED==='true'&&env.QUESTION_LOG_NOTICE_ACKNOWLEDGED==='true'&&!!env.QUESTION_LOG;
}
export function auditNotice(env){
 // A server-wide notice is still required before enabling private storage.
 if(env.COMPANION_REPEAT_PRIVACY_NOTICES==='false')return '';
 return logEnabled(env)?'Private question diagnostics enabled ('+retentionDays(env)+' days). Avoid personal information.\n\n':'';
}
// Best-effort sanitization. Exact question wording matters for debugging spelling
// and vague language, but never retain recognizable credentials, contact details
// or Discord mention tokens. This isn't a guarantee against volunteered PII.
export function redact(value,limit=900){
 const raw=String(value??'');
 let clean=raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ')
  .replace(/<[@#][!&]?\d{16,22}>/g,'[discord mention]')
  .replace(/\b\d{16,22}\b/g,'[identifier]')
  .replace(/\b(?:mfa\.[\w-]{15,}|[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{18,})\b/g,'[credential]')
  .replace(/\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{12,}|AIza[A-Za-z0-9_-]{20,})\b/g,'[credential]')
  .replace(/\b(?:api[ _-]?key|password|passcode|secret|access[ _-]?token|bot[ _-]?token|authorization)\s*[:=]\s*(?:bearer\s+)?(?:["'][^"']{1,400}["']|[^\s,;]+)/gi,'[credential]')
  .replace(/\bBearer\s+[A-Za-z0-9._~-]{12,}/gi,'[credential]')
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[email]')
  .replace(/(?:\+?1[ .-]?)?(?:\(\d{3}\)|\b\d{3})[ .-]?\d{3}[ .-]?\d{4}\b/g,'[phone]')
  .replace(/https?:\/\/[^\s<>"']+/gi,'[url]')
  .replace(/\b(?:my (?:real )?name is|my (?:home )?address is)\s+[^.!?\n]+/gi,'[personal detail]');
 return {text:bounded(clean,limit),redacted:clean!==raw};
}
export function captureQuestion(command,opts){
 // Retain all of the user's question arguments (not identity or configuration).
 const parts=[];
 if(command==='recap')parts.push(opts.date?'Date: '+opts.date:'Latest published session');
 else if(command==='status')parts.push('Wiki version/status');
 else{
  parts.push(opts.question||opts.name||'');
  if(command==='relationships'&&opts.target)parts.push('Target: '+opts.target);
  if(command==='view'&&opts.renderer)parts.push('Renderer: '+opts.renderer);
 }
 return redact(parts.join('\n'),900);
}
export async function eventId(scopeKey,interactionId){
 // Idempotent retry key. The scope hash is itself not stored in diagnostics.
 if(!ID.test(scopeKey||'')||!/^\d{16,22}$/.test(interactionId||'')){
  const random=crypto.getRandomValues(new Uint8Array(32));
  return Array.from(random,b=>b.toString(16).padStart(2,'0')).join('');
 }
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('companion-question-log-v1|'+scopeKey+'|'+interactionId)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function sources(answer,campaign){
 const map=new Map();
 for(const r of answer.refs||[]){
  if(r.campaign!==campaign||!NOTE.test(r.id)||r.anchor&&!ANCHOR.test(r.anchor))continue;
  const anchor=r.anchor||null,key=r.id+'|'+anchor;
  if(!map.has(key))map.set(key,{id:r.id,anchor,title:redact(r.title,120).text});
  if(map.size>=20)break;
 }
 return [...map.values()];
}
function classification({answer,delivery,operation,declined,control,state}){
 if(delivery!=='delivered')return 'delivery-failed';
 if(answer.kind==='runtime-error')return 'runtime-error';
 if(answer.restricted===true)return 'restricted';
 if(control)return 'control';
 if(declined)return 'declined';
 if(operation==='unavailable')return 'restricted';
 if(state?.pending||answer.pending||['ambiguous','suggestion'].includes(answer.kind))return 'clarification';
 if(answer.kind==='lookup')return 'answered';
 if(answer.kind==='ai-assisted')return 'ai-assisted';
 if(answer.kind==='search-results'||answer.kind==='evidence'&&operation==='search')return 'search-results';
 if(answer.kind==='evidence')return 'evidence-only';
 if(answer.kind==='invalid')return 'invalid';
 return 'unanswered';
}
export function auditOutcome(data){return classification(data);}
export function resolutionMethod(data,outcome){
 if(outcome==='answered'){
  if(data.continuation)return 'clarified';
  if(/\(spelling match\)/.test(data.answer.text||''))return 'spelling-match';
  if(/\(recorded or campaign alias\)/.test(data.answer.text||''))return 'campaign-alias';
  if(data.answer.cards)return 'renderer-card';
  if(data.answer.images)return 'published-artwork';
  return 'deterministic-lookup';
 }
 if(outcome==='clarification')return 'asked-clarification';
 if(outcome==='evidence-only'||outcome==='search-results')return 'evidence-retrieval';
 return outcome;
}

export function createQuestionLogger({clock=()=>Date.now()}={}){
 let lastCleanup=0;
 async function cleanup(env){
  if(!env.QUESTION_LOG)return false;
  try{await env.QUESTION_LOG.prepare('DELETE FROM companion_question_log WHERE created_ms<?1').bind(clock()-retentionDays(env)*86400000).run();lastCleanup=clock();return true;}catch{return false;}
 }
 return {
  async write(env,data){
   if(!logEnabled(env))return false;
   if(!PUBLIC_CAMPAIGNS.has(data.campaign)||!COMMANDS.has(data.command)||!ID.test(data.eventId||'')||!ID.test(data.chainId||''))return false;
   const question=captureQuestion(data.command,data.opts||{}),answer=data.answer||{};
   // Retain a bounded redacted excerpt of what the bot actually attempted to
   // deliver, plus route/outcome and public source IDs for later reproduction.
   const cardTitles=(answer.cards?.records||[]).slice(0,4).map(x=>x.title).join('; ');
   const imageTitles=(answer.images||[]).slice(0,4).map(x=>x.caption).join('; ');
   const preview=redact([bounded(answer.text,750),cardTitles?'Cards: '+cardTitles:'',imageTitles?'Artwork: '+imageTitles:''].filter(Boolean).join('\n'),1000);
   const operation=/^[a-z-]{1,40}$/.test(data.operation||'')?data.operation:'unknown';
   const kind=KINDS.has(answer.kind)?answer.kind:'unknown';
   const outcome=classification({...data,answer,operation});
   try{
    await env.QUESTION_LOG.prepare(`INSERT OR IGNORE INTO companion_question_log
      (event_id,chain_id,created_ms,campaign,revision,command,question,operation,outcome,answer_kind,resolution_method,preview,refs,cards,images,response_ms,delivery,is_followup,redacted)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)`).bind(
        data.eventId,data.chainId,data.created,data.campaign,ID.test(data.revision||'')?data.revision:null,data.command,question.text,operation,outcome,kind,resolutionMethod({...data,answer},outcome),preview.text,
        JSON.stringify(sources(answer,data.campaign)),Math.min(10000,answer.cards?.records?.length||0),Math.min(8,answer.images?.length||0),
        Math.max(0,Math.min(120000,clock()-data.created)),data.delivery==='delivered'?'delivered':'failed',data.continuation?1:0,question.redacted||preview.redacted?1:0
      ).run();
    // Cron handles expiration even when nobody asks. A periodic opportunistic
    // purge also helps if an operator forgets to install the scheduled trigger.
    if(clock()-lastCleanup>3600000)await cleanup(env);
    return true;
   }catch{return false;}
  },
  cleanup
 };
}
