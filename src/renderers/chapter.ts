import {array,record,type Metadata,type Note,type ProjectedNote} from '../core/model.js';
import {basename,dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {summaryKind} from '../core/summaries.js';
import type {EntityPageContext} from './entity-pages.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const filled=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0);
const norm=(v:string)=>v.replace(/\.md$/i,'').toLowerCase();
const refMatches=(v:unknown,n:ProjectedNote)=>typeof v==='string'&&!linkTarget(v).includes('#')&&[norm(n.path),norm(basename(n.path))].includes(norm(linkTarget(v)));
const exactRefs=(a:unknown)=>array(a).filter(v=>typeof v==='string'&&v.trim()!=='') as string[];
const unique=(a:string[])=>[...new Map(a.map(v=>[norm(linkTarget(v)),v])).values()];
const section=(title:string,body:string)=>'<section class="entity-section"><h2>'+title+'</h2>'+body+'</section>';
const empty=(text:string)=>'<p class="journal-empty">'+text+'</p>';
const disclosure=(label:string,body:string)=>'<details class="session-entry"><summary><span class="session-entry-title">'+label+'</span></summary><div class="session-entry-inner">'+body+'</div></details>';
const row=(label:string,body:string)=>'<div class="entity-field"><span>'+label+'</span><div>'+body+'</div></div>';
type Session={summary:ProjectedNote;date:string;owner?:Note;long?:ProjectedNote};

/** Canonical membership comes only from the exact saved Session Summary.chapter.
 * Chapter dates, links, Long Summary links and Tracking chapter values are review
 * references, not membership. Never promote an orphan or a cross-campaign record.
 */
export function chapterSessions(chapter:ProjectedNote,notes:ProjectedNote[],owners:ReadonlyMap<string,Note>):Session[]{
 const c=chapter.data.campaign;
 if(typeof c!=='string'||chapter.path.split('/')[1]!==c)return [];
 const chapterCandidates=notes.filter(n=>String(n.data.type).toLowerCase()==='chapter'&&n.data.campaign===c&&n.path.split('/')[1]===c&&!policy.isHidden(n.data));
 const validSession=(n:ProjectedNote,kind:'sessionsummary'|'longsummary')=>{
  const date=dateKey(n.data.session_date);return !!date&&n.data.session_date===date&&n.data.campaign===c&&summaryKind(n)===kind&&!policy.isHidden(n.data)&&n.path==='1-Campaigns/'+c+'/1 - Session Summaries/'+date+'/'+c+' '+date+' '+(kind==='sessionsummary'?'Session Summary':'Long Summary')+'.md';
 };
 return notes.filter(n=>validSession(n,'sessionsummary')&&array(n.data.chapter).some(v=>{
  const matches=chapterCandidates.filter(x=>refMatches(v,x));return matches.length===1&&matches[0].path===chapter.path;
 })).map(summary=>{
  const date=dateKey(summary.data.session_date)!;
  const longs=notes.filter(n=>validSession(n,'longsummary')&&n.data.session_date===date);
  return {summary,date,owner:owners.get(c.toLowerCase()+'|'+date),long:longs.length===1?longs[0]:undefined};
 }).sort((a,b)=>a.date.localeCompare(b.date));
}
function datedRows(s:Session,field:string,c:EntityPageContext):Metadata[]{
 if(!s.owner)return [];
 const raw=array(s.owner.data[field]).filter(record);
 const ids=new Map<string,number>();
 for(const r of raw)if(typeof r.id==='string'&&r.id.trim())ids.set(r.id,(ids.get(r.id)??0)+1);
 const eligible=raw.filter(r=>policy.isSessionRecord(r,s.date)&&(!r.event_date||r.event_date===s.date));
 if(eligible.some(r=>typeof r.id==='string'&&(ids.get(r.id)??0)>1))c.diagnostic('CORE_CHAPTER_DUPLICATE_RECORD');
 // Input order is the canonical stored scene order. Linked beat IDs and
 // transcript line numbers only order subordinate records, never infer a scene.
 const beats=array(s.owner.data.timeline_beats).filter(record);
 const order=(r:Metadata)=>{
  if(field==='timeline_beats')return raw.indexOf(r);
  const ids=[...array(r.beat_ids),...array(r.beat_id)];
  const indices=ids.map(id=>beats.findIndex(x=>x.id===id)).filter(i=>i>=0);
  return indices.length?Math.min(...indices):Number.MAX_SAFE_INTEGER;
 };
 const line=(r:Metadata)=>Number(/(?:#|:)L(\d+)/i.exec(String(r.transcript_reference??''))?.[1]??Number.MAX_SAFE_INTEGER);
 return eligible.filter(r=>typeof r.id!=='string'||(ids.get(r.id)??0)<=1).sort((a,b)=>order(a)-order(b)||line(a)-line(b)||raw.indexOf(a)-raw.indexOf(b));
}
export async function renderChapter(note:ProjectedNote,c:EntityPageContext,owners:ReadonlyMap<string,Note>):Promise<string>{
 const sessions=chapterSessions(note,c.notes,owners),d=note.data;
 const render=(v:unknown)=>c.value(v);
 const field=async(label:string,v:unknown)=>filled(v)?row(label,await render(v)):'';
 const fields=async(r:Metadata,keys:[string,string][])=>'<div class="entity-detail-grid">'+(await Promise.all(keys.map(([label,k])=>field(label,r[k])))).join('')+'</div>';
 const dates=sessions.map(s=>s.date),stored=array(d.session_dates).map(dateKey).filter(Boolean) as string[];
 const onlyStored=stored.filter(x=>!dates.includes(x)),onlyCanonical=dates.filter(x=>!stored.includes(x));
 const dateLink=(s:Session)=>c.dateLink(s.summary,formatDate(s.date));
 const references=async(label:string,v:unknown)=>filled(v)?'<h3>'+label+'</h3>'+await render(v):'';
 const source=(r:Metadata)=>{
  const lines=/(?:#|:)(L\d+(?:-L?\d+)?)$/i.exec(String(r.transcript_reference??''));
  return lines?'<p class="journal-quote-context">Recorded transcript reference: '+esc(lines[1])+'</p>':'';
 };
 const cover=filled(d.primary_image)?await c.image(d.primary_image):'';
 let html=(cover?'<figure class="entity-portrait chapter-cover">'+cover+'</figure>':'')+section('Chapter overview','<div class="journal-context"><div><strong>Campaign</strong><span>'+esc(d.campaign)+'</span></div><div><strong>Indexed sessions</strong><span>'+sessions.length+'</span></div>'+(filled(d.dm)?'<div><strong>DM</strong>'+await render(d.dm)+'</div>':'')+'</div>'+(filled(d.summary)?await render(d.summary):empty('No chapter overview recorded.')));
 let progression='';
 for(const s of sessions){
  const md=s.summary.data;
  const attendance=s.owner?.data;
  let info='<p>'+dateLink(s)+(s.long?' · '+c.dateLink(s.long,'Long summary'):'')+'</p>';
  if(filled(md.summary))info+=await render(md.summary);else info+=empty('No session summary recorded.');
  // The Tracking roster and the Session Summary roster are not interchangeable.
  // Scene participation is shown at scene level, never inferred from either roster.
  info+='<div class="entity-detail-grid">'+await field('Session Summary character roster',md.pcs_present)+await field('Session Summary absent roster',md.pcs_absent)+await field('Tracking recorded roster (not scene participation)',attendance?.pcs_present)+await field('Tracking recorded absent roster',attendance?.pcs_absent)+await field('Explicit player attendance',attendance?.players_present??md.players_present)+await field('Explicit player absences',attendance?.players_absent??md.players_absent)+'</div>';
  if(!attendance)info+=empty('Canonical Tracking unavailable; no scene or item activity inferred.');
  if(!filled(attendance?.players_present??md.players_present)&&!filled(attendance?.players_absent??md.players_absent))info+=empty('No separate player attendance field recorded.');
  progression+=disclosure(esc(formatDate(s.date))+(filled(md.session_title)?' · '+esc(md.session_title):''),info);
 }
 html+=section('Sessions and progression',progression?'<div class="session-entry-list">'+progression+'</div>':empty('No canonical Session Summary names this chapter. Stored references do not establish session membership.'));
 let sceneGroups='', eventGroups='',locationGroups='',quests='',discoveries='',inventory='',peopleRecords='';
 for(const s of sessions){
  const scenes=datedRows(s,'timeline_beats',c);
  const individuals=unique(scenes.flatMap(r=>exactRefs(r.participants)));
  const rosterInfo=await field('Explicit scene participants',individuals)+await field('Tracking NPC roster (not scene attendance)',s.owner?.data.npcs)+await field('Tracking faction roster (not scene attendance)',s.owner?.data.factions);
  if(rosterInfo)peopleRecords+='<h3>'+dateLink(s)+'</h3><div class="entity-link-grid">'+rosterInfo+'</div>';
  let cards='';
  for(const [i,r] of scenes.entries()){
   const title=esc(r.title??('Scene '+(i+1)));
   const body=(filled(r.summary)?await render(r.summary):filled(r.description)?await render(r.description):empty('No scene narrative recorded.'))+await fields(r,[['Scene type','scene_type'],['Scene location','location'],['Explicit participants','participants'],['Related PCs','related_pcs'],['Related NPCs','related_npcs'],['Linked event','related_event'],['Linked events','related_events'],['Outcome','outcome']])+source(r);
   cards+=disclosure(title,body);
  }
  if(cards)sceneGroups+='<h3>'+dateLink(s)+' <span class="chapter-count">'+scenes.length+' scenes</span></h3><div class="session-entry-list">'+cards+'</div>';
  // Group only the scenes with explicit event/location fields. An independent
  // scene is never lost just because it lacks an Event or Location note.
  for(const [kind,keys] of [['event',['related_event','related_events']],['location',['location']]] as const){
   const groups=new Map<string,{ref:string;scenes:Metadata[]}>();
   for(const r of scenes)for(const ref of unique(keys.flatMap(k=>exactRefs(r[k])))){
    const key=norm(linkTarget(ref));const g=groups.get(key)??{ref,scenes:[]};if(!g.scenes.includes(r))g.scenes.push(r);groups.set(key,g);
   }
   let out='';
   for(const g of groups.values()){
    const name=await render(g.ref);
    out+='<div class="entity-field"><span>'+ (kind==='event'?'Explicit event link':'Recorded scene location')+'</span>'+name+'<div><strong>Scenes</strong><ul>'+g.scenes.map(r=>'<li>'+esc(r.title??'Untitled scene')+'</li>').join('')+'</ul></div></div>';
   }
   if(out){const group='<h3>'+dateLink(s)+'</h3><div class="entity-link-grid">'+out+'</div>';if(kind==='event')eventGroups+=group;else locationGroups+=group;}
  }
  for(const r of datedRows(s,'quest_progress',c)){
   quests+=disclosure(esc(s.date)+' · '+esc(linkTarget(r.quest)||'Quest progress'),await fields(r,[['Quest','quest'],['Change','change'],['Status','status'],['Completed steps','completed_steps'],['Open objectives','open_objectives'],['Blockers','blockers'],['Linked events','related_events']])+await references('Recorded progress',r.update)+source(r));
  }
  const facts=datedRows(s,'session_discoveries',c);
  const found=facts.length?facts:datedRows(s,'highlights',c).filter(r=>String(r.category).toLowerCase()==='discovery');
  for(const r of found)discoveries+=disclosure(esc(s.date)+' · '+esc(r.title??'Recorded discovery'),await render(r.text??r.summary)+source(r));
  for(const r of datedRows(s,'inventory_log',c)){
   if(!filled(r.item))continue;
   const narratives=[...new Set([r.details,r.notes,r.session_summary].filter(filled))];
   inventory+=disclosure(esc(s.date)+' · '+esc(linkTarget(r.item)),await fields(r,[['Item','item'],['Action','action'],['Certainty','certainty'],['Quantity','quantity'],['From','from_holder'],['To','to_holder'],['Custody','custody']])+(await Promise.all(narratives.map(x=>render(x)))).join('')+source(r));
  }
 }
 html+=section('Significant scenes',sceneGroups||empty('No dated scene records for indexed sessions.'));
 html+=section('Major events',(eventGroups||empty('No scene-level event links established.'))+await references('Stored event references (not dated activity)',d.related_events));
 html+=section('Quest developments',(quests?'<div class="session-entry-list">'+quests+'</div>':empty('No dated quest progress recorded.'))+await references('Stored quest references',d.related_quests));
 html+=section('Discoveries and important items','<h3>Recorded discoveries</h3>'+(discoveries?'<div class="session-entry-list">'+discoveries+'</div>':empty('No recorded discoveries.'))+'<h3>Important item activity</h3>'+(inventory?'<div class="session-entry-list">'+inventory+'</div>':empty('No dated item movement recorded.'))+await references('Stored item references',d.related_items));
 const people=await fields(d,[['Related party members','related_pcs'],['Related NPCs','related_npcs'],['Related factions','related_factions']]);
 html+=section('Key characters and factions','<p>Stored chapter references are not evidence of attendance. Scene participants and Tracking rosters are listed separately.</p>'+people+peopleRecords);
 html+=section('Locations visited',(locationGroups||empty('No scene-level locations established.'))+await references('Stored location references (not established visits)',d.related_locations));
 const last=sessions.at(-1);
 html+=section('Chapter end state',last&&filled(last.summary.data.closing_state)?'<p>Last indexed session: '+dateLink(last)+'</p>'+await render(last.summary.data.closing_state):empty('No closing state recorded for the last indexed session.'));
 let review='';
 if(onlyStored.length)review+='<p>Stored chapter dates without matching canonical Session Summary: '+esc(onlyStored.join(', '))+'.</p>';
 if(onlyCanonical.length)review+='<p>Canonical sessions missing from stored chapter dates: '+esc(onlyCanonical.join(', '))+'.</p>';
 const linkedRefs=exactRefs(d.related_sessions).filter(v=>/ Session Summary(?:\.md)?$/i.test(linkTarget(v)));
 const mismatched=linkedRefs.filter(v=>!sessions.some(s=>refMatches(v,s.summary)));
 if(mismatched.length)review+=await references('Stored Session Summary references outside canonical membership',mismatched);
 if(review){c.diagnostic('CORE_CHAPTER_MEMBERSHIP_REVIEW');html+=section('Membership review',disclosure('References requiring review',review));}
 return html;
}
