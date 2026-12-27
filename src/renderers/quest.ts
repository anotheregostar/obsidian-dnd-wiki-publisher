import { summaryKind, uniqueSummary } from '../core/summaries.js';
import { array, fail, record, type ProjectedNote, type Note, type Metadata } from '../core/model.js';
import { basename, campaigns, dateKey, formatDate, noteOrder } from '../core/chronology.js';
import { renderCarousel } from '../ui/carousel.js';
import { renderNativeInfobox } from '../ui/native-infobox.js';
import {projectQuest} from '../core/quest-projection.js';
import type { EventContext } from './event.js';
export interface QuestContext extends EventContext {
 resolveNote(reference:unknown):ProjectedNote|undefined;
}
export function questMilestones(note:ProjectedNote,diagnostic:(code:string)=>void) {
 return array(note.data.timeline).map(entry=>{
  if(typeof entry!=='string')fail('INVALID_QUEST_TIMELINE');
  const prefix=entry.match(/^(\d{4}-\d{2}-\d{2})\s*(:|-)\s*(.+)$/s);
  if(!prefix){diagnostic('UNDATED_QUEST_MILESTONE');return {date:undefined,prose:entry};}
  const date=dateKey(prefix[1]);if(!date)fail('INVALID_QUEST_DATE');
  if(prefix[2]==='-')diagnostic('QUEST_TIMELINE_HYPHEN');
  return {date,prose:prefix[3]};
 });
}
export async function renderQuest(note:ProjectedNote,c:QuestContext):Promise<string> {
 const d=note.data;
 const scoped=c.notes.filter(n=>campaigns(n).some(v=>campaigns(note).includes(v))).sort(noteOrder);
 const chapterValue=(v:unknown)=>record(v)&&typeof v.path==='string'?'[['+v.path+']]':v;
 const chapter=async(date:string|undefined)=>{
  const own=array(d.chapter);
  if(own.length===1)return c.value(chapterValue(own[0]));
  if(date)for(const reference of array(d.related_sessions)){
   const session=c.resolveNote(reference);
   if(!session||!scoped.includes(session))continue;
   if(array(session.data.session_date).some(v=>dateKey(v)===date)&&array(session.data.chapter).length)
    return c.value(chapterValue(array(session.data.chapter)[0]));
  }
  return c.value(chapterValue(own[0]??'—'));
 };
 const dateCell=(date:string|undefined)=>{
  if(!date)return '—';
  const matches=(n:ProjectedNote,type:string)=>summaryKind(n)===type&&array(n.data.session_date).some(v=>dateKey(v)===date);
  const target=uniqueSummary(scoped.filter(n=>matches(n,'longsummary')))??uniqueSummary(scoped.filter(n=>matches(n,'sessionsummary')))??
   scoped.find(n=>campaigns(note).some(v=>basename(n.path).toLowerCase()==='running '+v+' summaries'));
  return target&&c.dateLink?c.dateLink(target,formatDate(date)):formatDate(date);
 };
 const section=(title:string,body:string,color='plain-dark-blue')=>'<section class="callout" data-callout="'+color+'"><h2>'+title+'</h2>'+body+'</section>';
 const table=(headers:string[],body:string)=>'<table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
 const joined=async(v:unknown,separator:string)=> (await Promise.all(array(v).map(x=>c.value(x)))).join(separator);
 let details='';
 for(const [label,key] of [['Objective','objective_summary'],['Status','status'],['Quest Giver','quest_giver'],['Reward','reward_summary'],['First Assigned','given_on'],['Last Activity','last_updated']]){
  if(d[key]!=null)details+='<tr><th scope="row">'+label+'</th><td>'+(key==='reward_summary'?await joined(d[key],'<br>'):await c.value(d[key]))+'</td></tr>';
 }
 const image=await renderCarousel(note,c);let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<aside class="infobox">'+image+'<h2>Quest Details</h2><table><tbody>'+details+'</tbody></table></aside>';
 html+=section('Summary',await joined(d.summary_prose,'\n')+'<h3>Why It Matters</h3>'+await c.value(d.matters_because));
 html+=section('Key Information &amp; Discoveries',await c.value(d.key_info),'plain-yellow');
 const objectives=array(d.objectives);
 if(objectives.some(v=>typeof v!=='string'))fail('INVALID_QUEST_OBJECTIVES');
 html+=section('Objectives &amp; Progress',await c.value(objectives.map(v=>String(v).replace(/^(\s*-\s+)\[([ xX])\]/,(_,prefix,state)=>prefix+(state===' '?'☐':'☑')).trimEnd()).join('\n')),'plain-cyan');
 // Task state is retained as visible Unicode markers without interactive controls.
 let timeline='';
 for(const row of questMilestones(note,c.diagnostic))timeline+='<tr><td>'+dateCell(row.date)+'</td><td>'+await chapter(row.date)+'</td><td>'+await c.value(row.prose)+'</td></tr>';
 html+=section('Timeline',table(['Session Date','Chapter','Milestone'],timeline));
 if(d.npc_activity!=null&&!record(d.npc_activity))fail('INVALID_QUEST_ACTIVITY');
 const rows:{date:string;reference:string;activity:unknown}[]=[];
 for(const [rawDate,actors] of Object.entries(d.npc_activity??{})){
  const date=dateKey(rawDate);if(!date)fail('INVALID_QUEST_DATE');
  if(!record(actors))fail('INVALID_QUEST_ACTIVITY');
  for(const [reference,activity] of Object.entries(actors))rows.push({date,reference,activity});
 }
 rows.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.reference<b.reference?-1:a.reference>b.reference?1:0);
 let involvement='';
 for(const row of rows){
  const actor=await c.participant(row.reference);
  if(actor===undefined)continue;
  involvement+='<tr><td>'+dateCell(row.date)+'</td><td>'+await chapter(row.date)+'</td><td>'+actor+'</td><td>'+await c.value(row.activity)+'</td></tr>';
 }
 html+=section('NPC/PC Involvement',table(['Session Date','Chapter','NPC','Activity'],involvement));
 html+=section('Rewards','<ul><li><strong>Promised:</strong> '+await joined(d.rewards_promised,'<br>')+'</li><li><strong>Received:</strong> '+await joined(d.rewards_received,'<br>')+'</li></ul>','plain-green');
 return html;
}




/** Native read-only Quest dashboard. Generic linked Tracking rows are excluded;
 * only exact Quest-owned state and activity contribute to these sections. */
export async function renderProjectedQuest(note:ProjectedNote,c:QuestContext,owners:Iterable<Note>):Promise<string>{
 const d=note.data,m=projectQuest(note,owners,c.notes);
 const known=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(?:none|unknown)\]?$/i.test(v.trim());
 const safe=(v:unknown)=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]!));
 const distinct=(vs:unknown[])=>[...new Set(vs.filter(known))];
 const section=(title:string,body:string,color='plain-dark-blue')=>'<section class="callout quest-reading-card" data-callout="'+color+'"><h2>'+title+'</h2>'+body+'</section>';
 const list=async(v:unknown[])=>{const items=distinct(v);return items.length?'<ul>'+ (await Promise.all(items.map(async x=>'<li>'+await c.value(x)+'</li>'))).join('')+'</ul>':'';};
 const inline=async(v:unknown)=>(await c.value(v)).replace(/^<p>|<\/p>\s*$/g,'');
 const table=(headers:string[],body:string)=>'<table class="quest-history-table"><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
 const when=(date?:string)=>{
  if(!date)return {text:'Date unknown',chapter:undefined};
  const campaign=note.data.campaign,path='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Summary.md';
  const hits=c.notes.filter(n=>n.path===path&&n.data.campaign===campaign&&summaryKind(n)==='sessionsummary'&&dateKey(n.data.session_date)===date);
  const target=hits.length===1?hits[0]:undefined;
  return {text:target&&c.dateLink?c.dateLink(target,date):date,chapter:target?array(target.data.chapter)[0]:undefined};
 };
 const whenCell=async(date?:string)=>{const at=when(date);return at.text+(at.chapter!=null?'<div class="quest-date-chapter">'+await inline(at.chapter)+'</div>':'');};
 const label=(status:string)=>({active:'Active',completed:'Completed',paused:'Paused',not_started:'Not Started',pending:'Pending',failed:'Failed',abandoned:'Abandoned',conflict:'Needs Review',unknown:'Unknown'}[status]??status);
 const image=await renderCarousel(note,c);
 // Do not create a second Stored Status badge. The native infobox remains
 // read-only; only explicit, same-Quest status records can update its display.
 const displayNote={...note,data:{...d,status:label(m.status)}};
 let html= c.nativeInfobox?await renderNativeInfobox(displayNote,c,image):'<aside class="infobox">'+image+'<h2>Quest Details</h2><p>'+safe(label(m.status))+'</p>'+await c.value(d.objective_summary)+'</aside>';
 const summary=distinct([...array(d.summary),...array(d.summary_prose),...array(d.description)]);
 let overview='';if(summary.length){overview+=await c.value(summary[0]);if(summary.length>1)overview+='<h3>Narrative History</h3>'+(await Promise.all(summary.slice(1).map(v=>c.value(v)))).join('');}
 if(known(d.matters_because)||Array.isArray(d.matters_because)&&d.matters_because.some(known))overview+='<h3>Why It Matters</h3>'+await c.value(d.matters_because);
 if(overview)html+=section('Summary',overview);
 html='<div class="character-profile-stack">'+html+'</div>';
 const model=m.objective,done=model.checklist.filter(o=>o.status==='complete').length,total=model.checklist.length,conflicts=model.checklist.filter(o=>o.status==='conflict').length;
 let objectives='<div class="quest-progress-head"><strong>'+safe(m.status==='completed'?'Complete':m.status==='failed'||m.status==='abandoned'?'Failed':m.status==='unknown'||m.status==='conflict'?'Needs Review':'In Progress')+'</strong>';
 if(total)objectives+=' <span>'+done+' of '+total+' objectives completed'+(conflicts?' · '+conflicts+' conflicted':'')+'</span><br><progress value="'+done+'" max="'+total+'" aria-label="Recorded quest checklist progress">'+done+' of '+total+'</progress>';
 objectives+='</div>';
 const objectiveKey=(v:unknown)=>String(v??'').trim().replace(/^[-*]\s*\[[ xX]\]\s*/,'').replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^|\]]+)\]\]/g,'$1').replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();
 const checklist=new Set(model.checklist.map(o=>objectiveKey(o.text)));
 const next=model.openObjectives.map(o=>o.text).filter(v=>!checklist.has(objectiveKey(v))),blockers=model.blockers.map(o=>o.text);
 if(next.length)objectives+='<h3>Next steps</h3>'+await list(next);
 if(blockers.length)objectives+='<h3>Known blockers</h3>'+await list(blockers);
 if(total){
  objectives+='<h3>Objective checklist</h3><ul class="quest-objective-checklist">';
  for(const o of model.checklist){
   const marker=o.status==='complete'?'☑':o.status==='conflict'?'⚠':o.status==='unknown'?'?':'☐';
   objectives+='<li class="quest-objective-'+safe(o.status)+'"><span aria-label="'+safe(o.status)+'">'+marker+'</span> '+await inline(o.text)+(o.status==='conflict'?' <small>Conflicting sources</small>':o.status==='unknown'?' <small>Unknown completion</small>':'')+'</li>';
  }
  objectives+='</ul>';
 }else objectives+='<p>No checklist objectives recorded.</p>';
 if(m.statusConflict||m.statusDiscrepancy)objectives+='<p class="quest-status-review"><strong>Review required:</strong> '+(m.statusConflict?'Conflicting explicit statuses on the latest date.':'The stored note status differs from the latest recorded progress.')+'</p>';
 if(m.warnings.length)objectives+='<details class="quest-progress-details"><summary>Objective evidence requiring review</summary>'+await list(m.warnings)+'</details>';
 if(model.completedSteps.length)objectives+='<details class="quest-progress-details"><summary>Additional recorded steps</summary>'+await list(model.completedSteps.map(o=>o.text))+'</details>';
 html+=section('Objectives &amp; Progress',objectives,'plain-cyan');
 let discoveries='<ul class="quest-discovery-list">';
 for(const row of m.discoveries.filter(r=>r.date))discoveries+='<li><strong>'+when(row.date).text+':</strong> '+await inline(row.text)+'</li>';
 discoveries+='</ul>';
 const retained=m.discoveries.filter(r=>!r.date);
 if(retained.length)discoveries+='<details class="quest-progress-details"><summary>Retained reference (date not verified)</summary>'+await list(retained.map(r=>r.text))+'</details>';
 const unresolved=distinct([...model.openObjectives.map(o=>o.text),...blockers]);
 if(unresolved.length)discoveries+='<h3>Unresolved Questions &amp; Objectives</h3>'+await list(unresolved);
 if(!m.discoveries.length&&!unresolved.length)discoveries='<p>No discoveries recorded.</p>';
 html+=section('Key Information &amp; Discoveries',discoveries,'plain-yellow');
 let rewards='<div class="quest-reward-grid">';
 for(const [title,values,older] of [['Promised',m.rewards.promised,m.rewards.olderPromised],['Received',m.rewards.received,m.rewards.olderReceived]] as const){
  rewards+='<div class="quest-reward-panel"><h3>'+title+'</h3>'+(values.length?await list(values):'<p>None recorded.</p>');
  if(older.length)rewards+='<details class="quest-progress-details"><summary>Additional stored reward references</summary>'+await list(older)+'</details>';
  rewards+='</div>';
 }
 rewards+='</div>';html+=section('Quest Rewards',rewards,'plain-green');
 const activityLabels:Record<string,string>={started:'Assigned',assigned:'Assigned',advanced:'Advanced',completed:'Completed',failed:'Failed',abandoned:'Abandoned',paused:'Paused',resumed:'Resumed',reopened:'Reopened',status_changed:'Status changed',discovery:'Discovery',timeline:'Milestone',reward_promised:'Reward promised',reward_received:'Reward received'};
 const filterBar=(items:Map<string,{label:string;count:number}>,total:number)=>'<div class="timeline-toolbar quest-filters"><div class="timeline-filters"><button type="button" data-quest-filter="all" aria-pressed="true">All ('+total+')</button>'+[...items.entries()].map(([key,x])=>'<button type="button" data-quest-filter="'+safe(key)+'" aria-pressed="false">'+safe(x.label)+' ('+x.count+')</button>').join('')+'</div></div>';
 const categories=new Map<string,{label:string;count:number}>();
 const actors=new Map<string,{label:string;count:number}>();
 const actorKeys=new Map<string,string>();
 const extra=async(r:Metadata|undefined,keys:[string,string][])=>{
  if(!r)return '';let out='';for(const [label,key] of keys){const vals=array(r[key]).filter(known);if(vals.length)out+='<div><strong>'+label+':</strong> '+(vals.length===1?await inline(vals[0]):await list(vals))+'</div>';}return out;
 };
 let activity='';
 for(const row of m.activity){
  let more=await extra(row.row?.record,[['Status at this update','status'],['Completed steps','completed_steps'],['Open objectives','open_objectives'],['Blockers','blockers'],['Related event','related_event'],['Related events','related_events'],['Outcome','outcome']]);
  if(row.stored)more+='<p>Stored Quest-note milestone.</p>';
  if(row.supporting.length)more+='<h4>Additional recorded accounts</h4>'+await list(row.supporting.map(s=>s.text));
  const category=row.category,labelText=activityLabels[category]??'Milestone';
  const previous=categories.get(category);categories.set(category,{label:labelText,count:(previous?.count??0)+1});
  activity+='<tr class="quest-activity-row" data-quest-key="'+safe(category)+'"><td>'+await whenCell(row.date)+'</td><td><span class="quest-activity-badge quest-category-'+safe(category)+'">'+safe(labelText)+'</span></td><td>'+await c.value(row.text)+(more?'<details class="quest-activity-details"><summary>Details</summary>'+more+'</details>':'')+'</td></tr>';
 }
 html+=section('Significant Quest Activity',activity?'<div data-quest-filter-group>'+filterBar(categories,m.activity.length)+table(['Session Date / Chapter','Quest Activity','Development / Outcome'],activity)+'</div>':'<p>No dated activity recorded.</p>');
 let involved='';
 for(const row of m.involvement){
  const participant=await c.participant(row.actor);if(participant===undefined)continue;
  let more=await extra(row.row?.record,[['Role','role'],['Related event','related_event'],['Related events','related_events'],['Outcome','outcome']]);
  if(row.stored)more+='<p>Stored Quest-note reference.</p>';
  if(row.supporting.length)more+='<h4>Additional stored account</h4>'+await list(row.supporting);
  if(!actorKeys.has(row.actorPath))actorKeys.set(row.actorPath,'actor-'+actorKeys.size);
  const key=actorKeys.get(row.actorPath)!,target=c.notes.find(n=>n.path===row.actorPath),previous=actors.get(key);
  actors.set(key,{label:target?.title??'Character',count:(previous?.count??0)+1});
  involved+='<tr class="quest-involvement-row" data-quest-key="'+key+'"><td>' +await whenCell(row.date)+'</td><td>'+participant+'</td><td>'+await c.value(row.text)+(more?'<details class="quest-activity-details"><summary>Details</summary>'+more+'</details>':'')+'</td></tr>';
 }
 html+=section('NPC/PC Involvement',involved?'<div data-quest-filter-group>'+filterBar(actors,[...actors.values()].reduce((n,x)=>n+x.count,0))+table(['Session Date / Chapter','NPC / PC','Role / Action for this Quest'],involved)+'</div>':'<p>No explicit NPC or player-character involvement recorded.</p>');
 return html;
}
