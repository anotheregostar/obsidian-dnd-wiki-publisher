import {createHash} from 'node:crypto';
import {array,record,type Metadata} from '../core/model.js';
import {basename,linkTarget} from '../core/chronology.js';
import {sessionText,sessionTranscript,sessionEligible,type SessionProjection,type SessionReportRow,type HandoffRow} from '../core/session-native-projection.js';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const token=(v:unknown)=>String(v??'unknown').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'unknown';
const label=(v:unknown)=>String(v??'Unknown').replace(/[_-]/g,' ').replace(/^./,x=>x.toUpperCase());
const sceneKey=(v:unknown)=>createHash('sha256').update(String(v)).digest('hex').slice(0,16);
type Value=(v:unknown)=>Promise<string>;
const empty=(msg:string)=>'<p class="journal-empty">'+msg+'</p>';
const inline=async(value:Value,v:unknown)=>(await value(v)).replace(/^<p>|<\/p>\s*$/g,'');
const badge=(v:unknown)=>'<span class="session-native-badge theme-'+token(v)+'">'+esc(label(v))+'</span>';
const list=async(value:Value,vs:unknown[])=>vs.length?'<ul>'+ (await Promise.all(vs.map(async v=>'<li>'+await inline(value,v)+'</li>'))).join('')+'</ul>':'';
const linked=async(value:Value,vs:unknown[])=> (await Promise.all(vs.map(v=>inline(value,v)))).join(', ');
const toolButtons='<div class="session-native-actions"><button type="button" data-session-expand>Expand all</button><button type="button" data-session-collapse>Collapse all</button></div>';
function filters(rows:Metadata[]){const counts=new Map<string,{name:string,count:number}>();for(const r of rows){const raw=String(r.category??r.scene_type??'Other'),k=token(raw),old=counts.get(k);counts.set(k,{name:raw,count:(old?.count??0)+1});}
 return '<div class="session-native-toolbar"><div class="session-native-filters"><button type="button" data-session-filter="all" aria-pressed="true">All ('+rows.length+')</button>'+[...counts].map(([k,x])=>'<button type="button" class="theme-'+k+'" data-session-filter="'+k+'" aria-pressed="false">'+esc(x.name)+' ('+x.count+')</button>').join('')+'</div>'+toolButtons+'</div>';
}
const wrapper=(name:string,body:string,kind='compact')=>'<div class="session-native-widget session-native-'+kind+'" data-session-widget="'+esc(name)+'" aria-label="'+esc(name)+'">'+body+'</div>';
const details=(head:string,body:string,opts:{open?:boolean;kind?:string;scene?:string;compact?:boolean}={})=>'<details class="session-native-row'+(opts.kind?' theme-'+token(opts.kind):'')+(opts.compact?' session-native-compact-row':'')+'"'+(opts.kind?' data-session-kind="'+token(opts.kind)+'"':'')+(opts.scene?' data-session-scene="'+opts.scene+'"':'')+(opts.open?' open':'')+'><summary><span class="session-native-head">'+head+'</span></summary><div class="session-native-body">'+body+'</div></details>';
async function fact(value:Value,name:string,v:unknown){
 const scalar=(x:unknown)=>sessionText(x)||typeof x==='number'&&Number.isFinite(x);
 const selected=Array.isArray(v)?v.filter(scalar):scalar(v)?v:undefined;
 return selected==null||Array.isArray(selected)&&!selected.length?'':'<div class="session-native-fact"><span>'+esc(name)+'</span><div>'+await value(selected)+'</div></div>';
}
const proseFact=(name:string,html:string)=>html?'<div class="session-native-prose-fact"><small>'+esc(name)+'</small><div>'+html+'</div></div>':'';
const foldedMeta=(body:string)=>body?'<details class="session-native-meta"><summary>Details</summary><div>'+body+'</div></details>':'';
const sourceFact=(p:SessionProjection,r:Metadata,label='Source / Reference')=>{const text=sessionTranscript(r.transcript_reference,p.campaign,p.date);return text?'<div class="session-native-fact"><span>'+label+'</span><div>'+esc(text)+'</div></div>':'';};
function sceneRefs(p:SessionProjection,r:Metadata){
 const ids=new Set([...array(r.beat_ids),...array(r.beat_id)].filter(x=>typeof x==='string'||typeof x==='number').map(String));
 return p.scenes.filter(b=>ids.has(String(b.id)));
}
function sceneChips(p:SessionProjection,r:Metadata){const ids=sceneRefs(p,r);return ids.length?'<div class="session-native-fact"><span>Scenes</span><div class="session-native-scene-chips">'+ids.map(b=>'<button type="button" data-session-jump="'+sceneKey(b.id)+'" aria-label="'+esc('Jump to scene '+b.title)+'">'+esc(b.id)+'</button>').join('')+'</div></div>':'';}
const refTypes:Record<string,string[]>={participants:['npc','player','pc'],decision_makers:['npc','player','pc','faction'],location:['location'],related_event:['event'],related_events:['event'],related_quests:['quest'],related_people:['npc','player','pc']};
async function typedMeta(p:SessionProjection,r:Metadata,value:Value,fields:string[]){
 let body='';for(const k of fields){const v=array(r[k]).filter(x=>!!p.resolve(x,refTypes[k]));if(v.length)body+='<div class="session-native-fact"><span>'+esc(({related_event:'Events',related_events:'Events',decision_makers:'Decision makers'} as Record<string,string>)[k]??label(k))+'</span><div>'+await linked(value,v)+'</div></div>';}return body;
}
function sectionHead(title:string){return '<div class="session-native-section-title">'+title+toolButtons+'</div>';}
async function dashboard(p:SessionProjection,value:Value){
 const d=p.note.data,m=p.owner.data;
 const curated=(k:string)=>sessionText(d[k])?d[k]:!Object.hasOwn(d,k)&&sessionText(m[k])?m[k]:undefined;
 const title=curated('dashboard_title')??curated('session_title')??curated('name');
 const dm=curated('dm'),present=p.lists.pcs_present,legacy=d.note_schema_version!==2;
 let locs=Array.isArray(d.dashboard_key_locations)?d.dashboard_key_locations.filter(x=>p.resolve(x,['location'])):array(curated('dashboard_location')).filter(x=>p.resolve(x,['location']));
 if(legacy&&!locs.length)locs=array(curated('dashboard_location')).filter(x=>p.resolve(x,['location']));
 const highlights=array(d.dashboard_key_highlights??m.dashboard_key_highlights).filter(sessionText);
 if(legacy&&!highlights.length&&sessionText(curated('dashboard_discovery')))highlights.push(curated('dashboard_discovery')!);
 const cards=[['Party Present',(present?'<strong>'+present.length+' present</strong><div>'+await linked(value,present)+'</div>':empty('Attendance not verified.'))],['Key Locations',locs.length?await linked(value,locs):empty('Not recorded.')],['Quest',p.lists.quests?.length?await linked(value,p.lists.quests):empty('Not recorded.')],['Key Highlights',await list(value,highlights)||empty('Not recorded.')]];
 const prev=curated('previously_on'),closing=curated('closing_state');
 return '<div class="session-native-overview"><div class="session-native-overview-main"><div class="session-native-eyebrow">'+esc(p.campaign)+' · '+esc(p.date)+'</div><div class="session-native-overview-title">'+await inline(value,title??p.note.title)+'</div>'+ (curated('session_hook')?'<div class="session-native-tagline">'+await inline(value,curated('session_hook'))+'</div>':'')+(dm?'<span class="session-native-dm">DM '+await inline(value,dm)+'</span>':'')+'<div class="session-native-overview-grid">'+cards.map(([label,body])=>'<div><small>'+label+'</small>'+body+'</div>').join('')+'</div></div>'+(prev?'<div class="session-native-overview-tail"><strong>Previously, in '+esc(p.campaign)+'...</strong><div>'+await value(prev)+'</div></div>':'')+(closing?'<div class="session-native-overview-tail"><strong>Where we left off</strong><div>'+await value(closing)+'</div></div>':'')+'</div>';
}
async function timeline(p:SessionProjection,value:Value,highlight=false){
 const rows=highlight?p.highlights:p.scenes;
 if(!rows.length)return empty('No matching verified records for this section.');
 let cards='';
 for(let i=0;i<rows.length;i++){
  const r=rows[i],kind=String(highlight?r.category??r.scene_type??'Other':r.scene_type??'Other');
  const title=await inline(value,r.title),heading=highlight?badge(kind)+title:'<span class="session-native-scene-title">'+title+'<small>'+esc(kind)+'</small></span>';
  const body=await value(r.summary)+foldedMeta((highlight?sceneChips(p,r):'')+await typedMeta(p,r,value,['participants','location','related_event','related_events'])+sourceFact(p,r,highlight?'Source':'Transcript'));
  cards+=details(heading,body,{open:highlight||i===0,kind,scene:highlight?undefined:sceneKey(r.id)});
 }
 return wrapper(highlight?'Session Highlights':'Chronological Session Timeline',filters(rows)+'<div class="session-native-cards'+(highlight?' session-native-grid':' session-native-timeline')+'">'+cards+'</div>',highlight?'highlights':'chronology');
}
async function report(p:SessionProjection,section:string,value:Value){
 const rows=p.reports[section]??[];if(!rows.length)return empty('No matching verified records for this section.');
 let html='';
 for(const entry of rows){
  const r=entry.raw,name=entry.name?'<strong>'+await inline(value,entry.name)+'</strong>':'';
  const quantity=entry.kind==='item'&&Number.isInteger(Number(r.quantity))&&Number(r.quantity)>1?esc(r.quantity)+' × ':'';
  const main=await inline(value,entry.summary),head=(entry.badge?badge(entry.badge):'')+(name?quantity+name+(main?': ':''):'')+main;
  let more='';
  if(entry.kind==='quest'){
   more='<div class="session-native-inner">'+badge(r.change)+' '+name+proseFact('This session',await value(r.update))+(array(r.completed_steps).filter(sessionText).length?proseFact('Completed steps',await list(value,array(r.completed_steps).filter(sessionText))):'')+(array(r.open_objectives).filter(sessionText).length?proseFact('Remaining objectives',await list(value,array(r.open_objectives).filter(sessionText))):'')+foldedMeta(await typedMeta(p,r,value,['related_event','related_events'])+sourceFact(p,r,'Source')+sceneChips(p,r)+await fact(value,'Status',r.status))+'</div>';
  }else if(entry.kind==='item'){
   for(const [k,ttl] of [['action','Action'],['certainty','Certainty'],['from_holder','From'],['to_holder','To'],['quantity','Quantity'],['custody','Custody'],['details','Recorded details']])if(k!=='details'||r.details!==entry.summary)more+=await fact(value,ttl,r[k]);
   more+=sourceFact(p,r)+sceneChips(p,r);
  }else if(entry.kind==='decision'){
   more=proseFact('Decision',await value(r.decision))+proseFact('Immediate outcome',await value(r.immediate_outcome))+proseFact('Follow-up',await value(r.follow_up))+await typedMeta(p,r,value,['decision_makers'])+sourceFact(p,r)+sceneChips(p,r);
  }else if(entry.kind==='mystery'){
   more=proseFact('The question',await value(r.question))+proseFact('Established clues',await list(value,array(r.clues).map(x=>record(x)?x.text:x).filter(sessionText)))+sourceFact(p,r)+sceneChips(p,r);
  }else{
   if(section==='long_events')more+=proseFact('What happened',await value(entry.summary));
   if(entry.kind==='npc')for(const [k,l] of [['current_state','Current state'],['observed_response','Observed response'],['change','Change'],['follow_up','Follow-up']])more+=await fact(value,l,r[k]);
   if(entry.kind==='arc')more+=proseFact('Next step',await value(r.next_step));
   for(const linked of entry.related??[]){
    if(section==='long_events'||section==='locations')more+=proseFact('Scene '+String(linked.id)+': '+String(linked.title),await value(linked.summary));
    else if(section==='player_actions')more+=proseFact(String(linked.title??(linked.development?'Character arc':'Additional account')),await value(linked.development??linked.summary))+proseFact('Next step',await value(linked.next_step));
    else if(entry.kind==='npc')more+=proseFact(String(linked.title??'Additional interaction'),await value(linked.interaction??linked.current_state??linked.title))+sourceFact(p,linked);
    else more+=proseFact('Additional account',await value(linked.summary));
   }
   more+=sourceFact(p,r)+sceneChips(p,r);
  }
  // Inventory rows without extra verified facts remain a compact visible line.
  html+=more?details(head,more,{compact:true}):'<div class="session-native-plain-row">'+head+'</div>';
 }
 return wrapper(section,'<div class="session-native-compact-list">'+html+'</div>');
}
async function spotlights(p:SessionProjection,value:Value,showQuotes:boolean){
 if(!p.spotlights.length)return empty('No verified player spotlights recorded.');
 let result='';
 for(const r of p.spotlights){
  const actor=p.resolve(r.character,['pc','player']);if(!actor)continue;
  const pc=basename(actor.path),expected='1-Campaigns/'+p.campaign+'/1 - Session Summaries/'+p.date+'/Player Summaries/'+pc+'/'+pc+' Summary - '+p.campaign+' '+p.date+'.md';
  const legacy=p.note.data.note_schema_version!==2,flat=expected.replace('/Player Summaries/'+pc+'/','/Player Summaries/');
  const sources=p.visible.filter(n=>(n.path===expected||legacy&&n.path===flat)&&n.data.campaign===p.campaign&&n.data.session_date===p.date&&n.data.type==='playersummary'&&p.resolve(n.data.character,['pc','player'])?.path===actor.path);
  const source=sources.length===1?sources[0]:undefined;
  const rawRef=typeof r.source_player_summary==='string'?linkTarget(r.source_player_summary).replace(/\.md$/i,''):'';
  const sourceRef=source&&(rawRef===source.path.replace(/\.md$/i,'')||legacy&&rawRef===basename(source.path));
  let body=(sourceRef?'<p class="session-native-journal-link">'+await inline(value,legacy?'[['+source!.path.replace(/\.md$/i,'')+'|Player journal]]':r.source_player_summary)+'</p>':'')+await value(r.first_person_summary);
  const moments=array(r.interesting_moments).map(x=>record(x)?x.text:x).filter(sessionText);
  if(moments.length)body+=proseFact('Interesting moments',await list(value,moments));
  const quotes=array(r.quotes).filter(x=>record(x)&&sessionEligible(x,p.date)&&sessionText(x.text));
  if(showQuotes&&quotes.length){
   const q=(await Promise.all(quotes.map(async x=>'<blockquote class="session-native-quote"><strong>'+await inline(value,(x as Metadata).text)+'</strong>'+ (sessionText((x as Metadata).context)?'<div><em>Context:</em> '+await inline(value,(x as Metadata).context)+'</div>':'')+'</blockquote>'))).join('');
   body+='<details class="session-native-meta" open><summary>Recorded quotes ('+quotes.length+')</summary>'+q+'</details>';
  }
  result+=details(esc(pc),body,{open:true});
 }
 return wrapper('Player Highlights',sectionHead('Player Highlights')+'<div class="session-native-cards">'+result+'</div>','spotlights');
}
async function handoff(p:SessionProjection,value:Value){
 let immediate='';
 for(const r of p.handoff){
  const thread=array(p.owner.data.continuity_threads).filter(x=>sessionEligible(x,p.date)&&x.id===r.thread_id&&sessionText(x.title));
  immediate+=details('<strong>'+await inline(value,r.summary)+'</strong>',sceneChips(p,r)+await fact(value,'Status',r.status)+(thread.length===1?await fact(value,'Related thread',(thread[0] as Metadata).title):'')+sourceFact(p,r,'Transcript'),{compact:true});
 }
 const parts:[string,HandoffRow[]][]=[['Not addressed this session',p.prior.outstanding],['Addressed but still outstanding',p.prior.addressed],['Resolved this session',p.prior.resolved]];
 let history='';
 for(const [title,rows] of parts){if(!rows.length)continue;let lines='';for(const r of rows){
  const summary=p.visible.find(n=>n.data.type==='sessionsummary'&&n.data.campaign===p.campaign&&n.data.session_date===r.date&&n.path==='1-Campaigns/'+p.campaign+'/1 - Session Summaries/'+r.date+'/'+p.campaign+' '+r.date+' Session Summary.md');
  const date=summary?await inline(value,'[['+summary.path.slice(0,-3)+'|'+r.date+']]'):esc(r.date);
  lines+='<div class="session-native-history-row"><div class="session-native-history-head"><small>'+esc(r.type)+'</small>'+badge(r.status)+'<span>'+date+'</span></div><div>'+await value(r.title)+'</div>'+(sessionText(r.detail)&&r.detail!==r.title?'<div>'+await value(r.detail)+'</div>':'')+(r.origin!==r.date?'<small>First recorded '+esc(r.origin)+'</small>':'')+(r.editable===false?'<small>Later update did not explicitly settle this next step.</small>':'')+'</div>';
 }
 history+=details(title+' ('+rows.length+')',lines,{compact:true});}
 if(p.prior.partial)history+='<small class="session-native-review-note">Some prior records or identities could not be verified. Absence is not proof of resolution.</small>';
 return wrapper('Next Session',sectionHead('Next Session')+'<div class="session-native-cards">'+(immediate||empty('No explicit handoff recorded.'))+history+'</div>','handoff');
}
async function unresolved(p:SessionProjection,value:Value){
 const rows=p.mysteries.filter(r=>!['answered','disproven'].includes(String(r.status).toLowerCase()));let html='';
 for(const r of rows){const clues=array(r.clues).map(x=>record(x)?x.text:x).filter(sessionText);html+=details(badge(r.status)+await inline(value,r.title),proseFact('The question',await value(r.question))+(clues.length?proseFact('Established clues',await list(value,clues)):'')+foldedMeta(sourceFact(p,r)+sceneChips(p,r)),{open:true});}
 return wrapper('Unresolved Threads',sectionHead('Unresolved Threads')+(html?'<div class="session-native-cards session-native-grid">'+html+'</div>':empty('No verified unresolved threads recorded.')),'unresolved');
}
/** Presentation only: links and prose use the existing Markdown value renderer.
 * No transcript read, no Obsidian execution, no writes or editor controls. */
export async function renderSessionNative(section:string,p:SessionProjection,value:Value,showQuotes=true){
 if(section==='dashboard')return dashboard(p,value);
 if(section==='timeline')return timeline(p,value);
 if(section==='highlights')return timeline(p,value,true);
 if(section==='spotlights')return spotlights(p,value,showQuotes);
 if(section==='handoff')return handoff(p,value);
 if(section==='unresolved')return unresolved(p,value);
 return report(p,section,value);
}
