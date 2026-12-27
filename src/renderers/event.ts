import { array, fail, record, type ProjectedNote, type Note } from '../core/model.js';
import { dateKey, formatDate, sessionContext } from '../core/chronology.js';
import { renderCarousel } from '../ui/carousel.js';
import {inlineChapter,timelineActions} from '../ui/session-layout.js';
import { renderNativeInfobox } from '../ui/native-infobox.js';
import type { NpcContext } from './npc.js';
import { projectEvent, type EventReference } from '../core/event-projection.js';
export interface EventContext extends NpcContext {
 /** Undefined means the entire participant/activity row is not approved. */
 participant(reference:string):Promise<string|undefined>;
 /** Explicitly scoped private compatibility mode only. */
 legacyDateMaps?:boolean;
}
export interface EventMilestone {date?:string; milestone:string}
export function eventMilestones(note:ProjectedNote,diagnostic:(code:string)=>void,legacyDateMaps=false):EventMilestone[] {
 const dates=array(note.data.session_date);
 const timeline=array(note.data.timeline);
 const valid=(v:unknown)=>{const date=dateKey(v);if(!date)fail('INVALID_EVENT_DATE');return date;};
 if(!timeline.length)return dates.map(d=>({date:valid(d),milestone:'—'}));
 return timeline.map((entry,i)=>{
  if(typeof entry!=='string'){
   if(legacyDateMaps&&record(entry)&&Object.keys(entry).length===1){
    const [date,milestone]=Object.entries(entry)[0];
    if(dateKey(date)===date&&typeof milestone==='string'&&milestone.trim()){diagnostic('CORE_EVENT_LEGACY_DATE_MAP');return {date,milestone};}
   }
   fail('INVALID_EVENT_TIMELINE');
  }
  const prefix=entry.match(/^(\d{4}-\d{2}-\d{2})\s*(?::|-)\s*/);
  const rawDate=prefix?.[1]??dates[i];
  if(rawDate==null)diagnostic('UNDATED_EVENT_MILESTONE');
  return {date:rawDate==null?undefined:valid(rawDate),milestone:prefix?entry.slice(prefix[0].length):entry};
 });
}
export async function renderEvent(note:ProjectedNote,c:EventContext):Promise<string> {
 const d=note.data;
 const section=(title:string,body:string,color='plain-dark-blue')=>'<section class="callout" data-callout="'+color+'"><h2>'+title+'</h2>'+body+'</section>';
 const table=(head:string[],body:string)=>'<table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
 const dateCell=(date:string|undefined)=>{if(!date)return '—';const ctx=sessionContext(note,c.notes,date);return ctx.dateTarget&&c.dateLink?c.dateLink(ctx.dateTarget,formatDate(date)):formatDate(date);};
 const chapterValue=(v:unknown)=>record(v)&&typeof v.path==='string'?'[['+v.path+']]':v;
 let details='';
 for(const [label,key] of [['Event Name','name'],['Location','location'],['Dates','session_date'],['Source','source'],['Related Quests','related_quests'],['Related NPCs','related_npcs'],['Related Factions','related_factions']]){
  if(d[key]!=null)details+='<tr><th scope="row">'+label+'</th><td>'+await c.value(d[key])+'</td></tr>';
 }
 const image=await renderCarousel(note,c);let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<aside class="infobox">'+image+'<h2>Event Details</h2><table><tbody>'+details+'</tbody></table></aside>';
 html+=section('Event Summary',await c.value(d.summary));
 let timeline='';
 for(const row of eventMilestones(note,c.diagnostic,c.legacyDateMaps)){
  const canonicalChapter=row.date?sessionContext(note,c.notes,row.date).chapter:undefined;
  const chapter=chapterValue(canonicalChapter??array(d.chapter)[0]??'—');
  timeline+='<tr><td>'+dateCell(row.date)+'</td><td>'+await c.value(chapter)+'</td><td>'+await c.value(row.milestone)+'</td></tr>';
 }
 html+=section('Timeline',table(['Session Date','Chapter','Milestone'],timeline));
 if(d.npc_activity!=null&&!record(d.npc_activity))fail('INVALID_EVENT_ACTIVITY');
 const involvement:{date:string;reference:string;activity:unknown}[]=[];
 for(const [rawDate,npcs] of Object.entries(d.npc_activity??{})){
  const date=dateKey(rawDate);if(!date)fail('INVALID_EVENT_DATE');
  if(!record(npcs))fail('INVALID_EVENT_ACTIVITY');
  for(const [reference,activity] of Object.entries(npcs))involvement.push({date,reference,activity});
 }
 involvement.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.reference<b.reference?-1:a.reference>b.reference?1:0);
 let activityRows='';
 for(const row of involvement){
  const name=await c.participant(row.reference);
  if(name===undefined)continue; // Do not render restricted actors' activity prose.
  activityRows+='<tr><td>'+dateCell(row.date)+'</td><td>'+name+'</td><td>'+await c.value(row.activity)+'</td></tr>';
 }
 html+=section('NPC/PC Involvement',table(['Session Date','Name','Activity'],activityRows));
 html+=section('Consequences and Significance',await c.value(d.consequences),'plain-dark-cyan');
 html+=section('Hooks and Threads',await c.value(d.hooks_and_threads));
 return html;
}


/** Native Campaign Core Event dashboard presentation for approved compatibility
 * exports. The original legacy/player renderer above retains its strict policy
 * and is never implicitly upgraded to use private Tracking. */
export async function renderProjectedEvent(note:ProjectedNote,c:EventContext,owners:Iterable<Note>):Promise<string>{
 const model=projectEvent(note,owners,c.notes),d=note.data;
 for(const code of model.diagnostics)c.diagnostic(code);
 const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
 const section=(title:string,body:string,color='plain-dark-blue')=>'<section class="callout event-reading-card" data-callout="'+color+'"><h2>'+title+'</h2>'+body+'</section>';
 const empty=(text:string)=>'<p class="journal-empty">'+text+'</p>';
 const dateLabel=(date?:string)=>{
  if(!date)return 'Date not recorded';
  const campaign=String(d.campaign),path='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Summary.md';
  const matches=c.notes.filter(n=>n.path===path&&n.data.type==='sessionsummary'&&n.data.campaign===campaign&&n.data.session_date===date);
  return matches.length===1&&c.dateLink?c.dateLink(matches[0],formatDate(date)):esc(formatDate(date));
 };
 const detail=async(label:string,v:unknown)=>v==null||v===''||Array.isArray(v)&&!v.length?'':'<div class="entity-field"><strong>'+label+'</strong><div>'+await c.value(v)+'</div></div>';
 const sceneDetails=async(date:string,historical:boolean)=>{
  const campaign=String(d.campaign),path='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Summary.md';
  const session=c.notes.find(n=>n.path===path&&n.data.type==='sessionsummary'&&n.data.campaign===campaign&&n.data.session_date===date);
  return '<div class="entity-field"><strong>Session / Chapter</strong><div>'+dateLabel(date)+(historical?' · Historical record':'')+(session?.data.chapter?await c.value(session.data.chapter):'')+'</div></div>';
 };
 const image=await renderCarousel(note,c);
 let html=await renderNativeInfobox(note,c,image);
 let summary=await c.value(model.overview);
 if(model.overviewConflict?.length){
  summary+='<p class="npc-source-label">Conflicting current overviews on the latest date. Review the Session Tracking sources.</p><details><summary>Other recorded overview wording</summary>'+await c.value(model.overviewConflict.filter(v=>v!==model.overview))+'</details>';
 }
 html+=section('Event Summary',summary||empty('No event summary recorded.'));
 let timeline='';
 const sessionRows=new Map<string,{historical:boolean;html:string}>();
 for(const scene of model.scenes){
  const body=await c.value(scene.summary)+
   '<details class="event-scene-details"><summary>Details</summary>'+await sceneDetails(scene.date,scene.historical)+
   await detail('Location',scene.location)+await detail('Participants',scene.participants)+'</details>';
  const group=sessionRows.get(scene.date)??{historical:scene.historical,html:''};
  group.html+='<details class="session-entry event-scene-card character-scene scene-'+esc(scene.category.toLowerCase().replace(/[^a-z]/g,''))+'"><summary><span class="scene-heading"><span class="session-entry-title">'+esc(scene.title)+'</span><small>'+esc(scene.category)+'</small></span></summary><div class="session-entry-inner">'+body+'</div></details>';
  sessionRows.set(scene.date,group);
 }
 for(const [date,group] of sessionRows){
  const session=c.notes.find(n=>n.data.type==='sessionsummary'&&n.data.campaign===d.campaign&&n.data.session_date===date&&n.path==='1-Campaigns/'+d.campaign+'/1 - Session Summaries/'+date+'/'+d.campaign+' '+date+' Session Summary.md');
  const chapter=await inlineChapter(session?.data.chapter,c.value);
  timeline+='<div class="character-timeline-day" data-timeline-date="'+esc(date)+'"><div class="timeline-session-heading"><span class="timeline-session-label">'+dateLabel(date)+(group.historical?' · Historical record':'')+(chapter?' <span class="pc-timeline-chapter"> · '+chapter+'</span>':'')+'</span>'+timelineActions+'</div><div class="session-entry-list">'+group.html+'</div></div>';
 }
 const renderRef=async(r:EventReference)=>{
  return '<div class="faction-account"><p class="npc-source-label">'+esc(r.kind)+(r.person?' · '+await c.value(r.person):'')+(r.date?' · '+dateLabel(r.date):' · Date not recorded')+(r.historical?' · Historical record':'')+'</p>'+await c.value(r.text)+'</div>';
 };
 if(timeline)timeline='<div data-character-timeline><div class="session-entry-list">'+timeline+'</div></div>';
 else if(model.milestones.length){
  timeline='<p class="npc-source-label">Earlier milestones from the Event note.</p>'+(await Promise.all(model.milestones.map(renderRef))).join('');
 }
 html+=section('Event Timeline',timeline||empty('No explicit Event scenes or stored milestones recorded.'));
 let activity='';
 for(const g of model.roles){
  const actor=await c.participant(g.person);if(actor===undefined)continue;
  let prose='';
  for(const day of g.dates){
   const source=day.source==='legacy'?' · Earlier Event-note account':day.historical?' · Historical record':'';
   prose+='<div class="event-person-session">'+(g.dates.length>1?'<p class="npc-source-label">'+dateLabel(day.date)+source+'</p>':'')+await c.value(day.paragraphs.join(' '))+'</div>';
  }
  activity+='<tr><td>'+actor+'</td><td>'+prose+'</td></tr>';
 }
 html+=section('NPC/PC Involvement',activity?'<table class="journal-table event-involvement-table"><thead><tr><th scope="col">NPC / PC</th><th scope="col">Role / Action in this Event</th></tr></thead><tbody>'+activity+'</tbody></table>':empty('No explicit Event-owned participant accounts recorded. Scene participants, if recorded, are shown in the timeline.'));
 // These are authored Event-note references, not conclusions inferred from
 // scene participation or Tracking co-occurrence.
 html+=section('Consequences and Significance',await c.value(d.consequences),'plain-dark-cyan');
 html+=section('Hooks and Threads',await c.value(d.hooks_and_threads));
 return '<div class="character-profile-stack">'+html+'</div>';
}
