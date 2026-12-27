import {array,record,type Metadata,type Note,type ProjectedNote} from '../core/model.js';
import {sessionText,sessionTranscript,sessionEligible} from '../core/session-native-projection.js';
import {basename,linkTarget} from '../core/chronology.js';
type Value=(v:unknown)=>Promise<string>;
type Resolve=(ref:unknown)=>string|undefined;
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const clean=sessionText;
const plain=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
const token=(v:unknown)=>String(v??'unknown').toLowerCase().replace(/[^a-z0-9]+/g,'-');
const inner=async(value:Value,v:unknown)=>(await value(v)).replace(/^<p>|<\/p>\s*$/g,'');
const label=(s:string)=>s.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase());
const widget=(section:string,body:string)=>'<div class="session-native-widget session-native-player-detail" data-session-widget="'+esc(section)+'">'+body+'</div>';
const fact=async(value:Value,k:string,v:unknown)=>clean(v)||Array.isArray(v)&&v.length?'<div class="session-native-fact"><span>'+esc(k)+'</span><div>'+await value(v)+'</div></div>':'';
const block=async(value:Value,k:string,vs:unknown[])=>vs.length?'<div class="session-native-prose-fact"><small>'+esc(k)+'</small><ul>'+ (await Promise.all(vs.map(async v=>'<li>'+await inner(value,v)+'</li>'))).join('')+'</ul></div>':'';
const source=(r:Metadata,c:string,d:string)=>{const s=sessionTranscript(r.transcript_reference,c,d);return s?'<div class="session-native-fact"><span>Transcript reference</span><div>'+esc(s)+'</div></div>':'';};
const card=(head:string,body:string,open=false,hidden=false)=>'<details class="session-native-row session-native-journal-card"'+(open?' open':'')+(hidden?' hidden':'')+'><summary><span class="session-native-head">'+head+'</span></summary><div class="session-native-body">'+(body||'<p class="journal-empty">No additional details recorded.</p>')+'</div></details>';
const badge=(v:unknown)=>clean(v)?'<span class="session-native-badge theme-'+esc(token(v))+'">'+esc(label(v))+'</span>':'';
export async function renderPlayerSummaryDetail(section:string,owner:Note,actor:ProjectedNote,spotlight:Metadata|undefined,arcs:Metadata[],rows:(k:string)=>Metadata[],resolve:Resolve,value:Value,options:{expanded:boolean;date:string;campaign:string;limit?:number}){
 const {expanded,date,campaign}=options;
 const own=(ref:unknown)=>resolve(ref)===actor.path;
 const nested=(v:unknown)=>array(v).filter(x=>typeof x==='string'?clean(x):sessionEligible(x,date));
 const nestedText=(v:unknown)=>nested(v).map(x=>typeof x==='string'?x:record(x)?x.text??x.observation:undefined).filter(clean);
 const scenes=rows('timeline_beats');
 const sceneFor=(r:Metadata)=>{const keys=new Set([...array(r.beat_id),...array(r.beat_ids)].map(String));return scenes.filter(s=>keys.has(String(s.id)));};
 const sceneFacts=async(r:Metadata)=>{const related=sceneFor(r);return await fact(value,'Scenes',related.map(x=>x.title).filter(clean))+source(r,campaign,date)};
 const relatedRefs=async(r:Metadata)=>await fact(value,'Location',r.location)+await fact(value,'Related events',array(r.related_events??r.related_event).filter(clean));
 const evidence=async(r:Metadata)=>{const e=nestedText(r.evidence);return await block(value,'Recorded evidence',e);};
 const arcDetails=async(r:Metadata)=>{let body='';for(const k of ['status','known_goal','prior_state','interpretation','next_step','related_quests'])body+=await fact(value,label(k),r[k]);return body+await evidence(r)+await sceneFacts(r);};
 const title=(r:Metadata,fallback:string)=>clean(r.title)?r.title:fallback;
 const head=async(r:Metadata,summary:unknown,fallback:string)=>badge(r.change)+'<strong>'+await inner(value,title(r,fallback))+'</strong>'+(clean(summary)?'<div>'+await value(summary)+'</div>':'');
 const empty=(message:string)=>'<p class="journal-empty">'+message+'</p>';
 if(section==='changes'){
  const cards=await Promise.all(arcs.filter(a=>clean(a.development)&&!['unchanged','unknown'].includes(String(a.change??'').toLowerCase())).map(async a=>card(await head(a,a.development,'Character development'),await arcDetails(a),expanded)));
  return widget(section,cards.length?'<div class="session-native-cards">'+cards.join('')+'</div>':empty('No recorded character changes.'));
 }
 if(section==='quotes'){
  const quotes=nested(spotlight?.quotes).filter((q):q is Metadata=>record(q)&&clean(q.text)&&(q.speaker==null||own(q.speaker))&&(q.quote_speaker==null||own(q.quote_speaker)));
  if(!quotes.length)return widget(section,empty(spotlight?'No recorded quotes.':'No matching recorded character spotlight for this session.'));
  const list=(await Promise.all(quotes.map(async q=>'<blockquote class="session-native-quote"><strong>'+await inner(value,q.text)+'</strong>'+(clean(q.context)?'<div><em>Context:</em> '+await inner(value,q.context)+'</div>':'')+'</blockquote>'))).join('');
  return widget(section,'<details class="session-native-row"><summary><strong>Recorded quotes ('+quotes.length+')</strong></summary><div class="session-native-body">'+list+'</div></details>');
 }
 if(section==='next'){
  const steps=nestedText(spotlight?.next_steps);if(steps.length)return widget(section,await block(value,'Recorded next steps',steps));
  const quests=new Set(arcs.flatMap(a=>array(a.related_quests)).map(resolve).filter(Boolean));
  const threads=rows('continuity_threads'),progress=rows('quest_progress'),candidates:Metadata[]=[];
  for(const h of rows('tracking_handoff')){
   if(!clean(h.summary)||['closed','resolved','completed','cancelled','canceled'].includes(String(h.status??'').toLowerCase())||!h.thread_id)continue;
   const hits=threads.filter(t=>t.id===h.thread_id);
   if(hits.length!==1||!array(hits[0].related_quests).some(q=>quests.has(resolve(q))))continue;
   candidates.push({...h,title:hits[0].title,related_quests:hits[0].related_quests});
  }
  const cards:string[]=[];
  for(const r of candidates){
   const related=new Set(array(r.related_quests).map(resolve).filter(Boolean));
   const objectives=progress.filter(q=>related.has(resolve(q.quest))).flatMap(q=>array(q.open_objectives)).filter(clean);
   cards.push(card(await head(r,r.summary,'Related party follow-up'),await block(value,'Related quest objectives',[...new Set(objectives)])+source(r,campaign,date),expanded));
  }
  if(!cards.length)for(const a of arcs.filter(a=>clean(a.next_step)))cards.push(card(await head(a,a.next_step,'Open character thread'),await fact(value,'Related quests',a.related_quests)+source(a,campaign,date),expanded));
  return widget(section,cards.length?'<p class="session-native-review-note">Recorded open matters linked to this character, not confirmed private thoughts or future events.</p><div class="session-native-cards">'+cards.join('')+'</div>':empty(spotlight?'No character-specific next steps recorded.':'No matching recorded character spotlight for this session.'));
 }
 // Combine explicitly attributed highlights, recorded spotlight moments, and
 // supported character arcs. Attendance alone must never become attribution.
 type Moment={raw:Metadata;title:string;summary:string;kind:string;rank:number;order:number;quote?:string};
 const moments:Moment[]=[];
 const seen=new Set<string>(),add=(raw:Metadata,t:string,text:string,kind:string,rank:number,quote?:string)=>{const key=plain(text)+(quote?'|'+plain(quote):'');if(seen.has(key))return;seen.add(key);moments.push({raw,title:t,summary:text,kind,rank,order:moments.length,quote});};
 for(const h of rows('highlights')){
  const explicit=own(h.character??h.actor),spoken=own(h.quote_speaker)&&clean(h.quote);
  // A recorded wiki reference in authored highlight prose is a mention, not
  // an inferred action or a statement that the character was present.
  const mentioned=[h.title,h.summary].filter(clean).some(s=>[...s.matchAll(/\[\[[^\]\n]+\]\]/g)].some(m=>own(m[0])));
  if(!explicit&&!spoken&&!mentioned)continue;
  const content=(explicit||mentioned)&&clean(h.summary)?h.summary:spoken?String(h.quote):'';
  if(content)add(h,title(h,'Recorded highlight'),content,explicit?'Attributed highlight':spoken?'Recorded quote':'Highlight mentioning character',spoken?10:9,spoken&&content!==h.quote?String(h.quote):undefined);
 }
 for(const m of nested(spotlight?.interesting_moments)){
  const r:Metadata=typeof m==='string'?{text:m}:record(m)?m:{};if(clean(r.text))add(r,title(r,'Memorable moment'),r.text,'Recorded spotlight',8);
 }
 for(const a of arcs){if(!clean(a.development)||!nestedText(a.evidence).length)continue;add(a,title(a,'Recorded character development'),a.development,'Character arc',7);}
 const limit=options.limit??4;moments.sort((a,b)=>b.rank-a.rank||a.order-b.order);
 if(!moments.length)return widget(section,empty(spotlight?'No matching recorded memorable moments.':'No matching recorded character spotlight for this session.'));
 const cardHtml=await Promise.all(moments.map(async(m,i)=>{
  const r=m.raw;
  const meta=(m.quote?'<blockquote class="session-native-quote">'+await value(m.quote)+'</blockquote>':'')+await relatedRefs(r)+await fact(value,'Context',r.context)+await evidence(r)+await sceneFacts(r);
  return card('<small class="session-native-review-note">'+esc(m.kind)+'</small><strong>'+await inner(value,m.title)+'</strong><div>'+await value(m.summary)+'</div>',meta,expanded,i>=limit);
 }));
 return widget(section,'<div class="session-native-cards">'+cardHtml.join('')+'</div>'+(moments.length>limit?'<button type="button" data-session-more="'+limit+'" aria-expanded="false">Show more ('+(moments.length-limit)+' more)</button>':''));
}
