import { array, fail, record, type ProjectedNote } from '../core/model.js';
import { dateKey, formatDate, sessionContext } from '../core/chronology.js';
import { renderCarousel } from '../ui/carousel.js';
import { renderNativeInfobox } from '../ui/native-infobox.js';
import type { NpcContext } from './npc.js';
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

