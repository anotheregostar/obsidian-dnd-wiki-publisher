import { summaryKind, uniqueSummary } from '../core/summaries.js';
import { array, fail, record, type ProjectedNote } from '../core/model.js';
import { basename, campaigns, dateKey, formatDate, noteOrder } from '../core/chronology.js';
import { renderCarousel } from '../ui/carousel.js';
import { renderNativeInfobox } from '../ui/native-infobox.js';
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



