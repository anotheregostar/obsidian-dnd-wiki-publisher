import {array,record,type Metadata,type Note,type ProjectedNote} from './model.js';
import {basename,dateKey,linkTarget} from './chronology.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

// Read-only counterpart of Campaign Core 0.1.135's entity-event dashboard:
// exact Event owners, explicit scenes, grouped per-character role accounts.
// Dated Event-note history fills a missing character/date, never a Tracking role.
const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(?:none|unknown|n\/a)\]?\.?$/i.test(v.trim())&&!/^[-—]$/.test(v.trim());
const key=(v:string)=>v.replace(/\.md$/i,'').trim().toLowerCase();
const norm=(v:unknown)=>String(v??'').replace(/\s+/g,' ').trim().toLowerCase();
const narrativeKey=(v:unknown)=>norm(String(v??'').replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>b||a).replace(/[.\s]+$/,''));
const rows=(v:unknown)=>Array.isArray(v)?v.filter(record):[];
const id=(v:unknown):string|undefined=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?String(v):clean(v)&&v===v.trim()?v:undefined;
const hidden=(v:unknown):boolean=>Array.isArray(v)?v.some(hidden):record(v)?policy.isHidden(v)||Object.values(v).some(hidden):false;
const prose=(r:Metadata)=>[r.text,r.summary,r.description,r.update].find(clean);
const folders:Record<string,string>={event:'7 - Events',npc:'3 - NPC Summaries (Player Facing)',player:'2 - The Party',pc:'2 - The Party',faction:'8 - Factions',location:'5 - Locations',quest:'4 - Quests',item:'6 - Items'};
type SourceRow={record:Metadata;date:string;index:number;path:string;historical:boolean};
export interface EventScene extends SourceRow{ title:string;category:string;summary:string;location:string[];participants:string[] }
export interface EventRoleDay{ date:string;paragraphs:string[];source:'tracking'|'legacy';historical?:boolean }
export interface EventRole{ person:string;path:string;dates:EventRoleDay[] }
export interface EventReference{ date?:string;kind:string;text:string;historical?:boolean;person?:string }
export interface EventProjection{
 overview:unknown;overviewDate?:string;overviewConflict?:string[];
 scenes:EventScene[];roles:EventRole[];
 milestones:EventReference[];references:EventReference[];
 diagnostics:string[];
}
function eventCategory(value:unknown){
 const k=String(value??'').toLowerCase().trim().replace(/[_\s-]+/g,' ');
 const kinds:Record<string,string[]>={Combat:['combat','battle','fight','fighting','skirmish'],Roleplay:['roleplay','role play','conversation','dialogue','dialog','social','social encounter','parley','negotiation','interrogation'],Discovery:['discovery','revelation','reveal','investigation','clue','secret','finding'],Exploration:['exploration','explore','travel','journey','journeying','navigation','investigating location','searching'],Decision:['decision','choice','planning','plan','agreement','strategy','deliberation'],Cliffhanger:['cliffhanger','cliff hanger','suspense','unresolved ending']};
 return Object.entries(kinds).find(([,keys])=>keys.includes(k))?.[0]??'Other';
}
function storedMilestones(value:unknown):EventReference[]{
 const result:EventReference[]=[];
 for(const row of array(value)){
  if(clean(row)){
   const m=/^(\d{4}-\d{2}-\d{2})\s*[:\-–—]\s*([\s\S]+)$/.exec(row);
   const date=m&&dateKey(m[1])===m[1]?m[1]:undefined;
   const text=date?m![2]:row;
   if(clean(text))result.push({date,kind:'Stored Event-note milestone',text});
  }else if(record(row)&&!hidden(row)&&Object.keys(row).length===1){
   const [date,text]=Object.entries(row)[0];
   if(dateKey(date)===date&&clean(text))result.push({date,kind:'Stored Event-note milestone',text});
  }
 }
 return result;
}
const rowOrder=(a:SourceRow,b:SourceRow)=>a.date.localeCompare(b.date)||(Number(a.record.order)||0)-(Number(b.record.order)||0)||a.index-b.index;
export function projectEvent(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[]):EventProjection{
 const campaign=String(note.data.campaign??''),base='1-Campaigns/'+campaign+'/';
 const known=[...new Map([note,...visible].filter(n=>n.data.campaign===campaign&&n.path.startsWith(base)&&!policy.isHidden(n.data)&&folders[String(n.data.type)]===n.path.split('/')[2]).map(n=>[n.path,n])).values()];
 const resolve=(ref:unknown,types?:string[],allowPlain=false):ProjectedNote|undefined=>{
  if(!clean(ref))return undefined;
  const raw=ref.trim();
  const link=/^\[\[([^\[\]|#\r\n]+)(?:\|[^\[\]\r\n#]+)?\]\]$/.exec(raw);
  if(!link&&(!allowPlain||raw.includes('[')||raw.includes(']')||raw.includes('#')))return undefined;
  const target=link?.[1]??raw;
  if(target!==target.trim()||target.startsWith('/')||target.includes('\\')||target.includes(':')||target.split('/').includes('..'))return undefined;
  const k=key(target);
  const candidates=known.filter(n=>target.includes('/')?key(n.path)===k:[basename(n.path),n.data.name,n.data.title,...array(n.data.aliases),...array(n.data.alias)].some(v=>clean(v)&&key(linkTarget(v))===k));
  if(candidates.length!==1||types&&!types.includes(String(candidates[0].data.type)))return undefined;
  return candidates[0];
 };
 const own=(v:unknown)=>array(v).some(x=>resolve(x,['event'])?.path===note.path);
 const personTypes=['npc','pc','player','faction'];
 const asLink=(ref:unknown,n:ProjectedNote)=>{
  const v=String(ref??''),alias=/^\[\[[^|\]]+\|([^\]]+)\]\]$/.exec(v.trim())?.[1];
  return '[['+n.path+(alias?'|'+alias:'|'+n.title)+']]';
 };
 const approvedRefs=(v:unknown,types:string[])=>{
  const out=new Map<string,string>();
  for(const ref of array(v)){const target=resolve(ref,types);if(target&&!out.has(target.path))out.set(target.path,asLink(ref,target));}
  return [...out.values()];
 };
 const diagnostics=new Set<string>(),scenes:EventScene[]=[],overviewRows:SourceRow[]=[],directReferences:EventReference[]=[];
 const consequenceTerms=array(note.data.consequences).filter(clean).map(narrativeKey),hookTerms=array(note.data.hooks_and_threads).filter(clean).map(narrativeKey);
 // Trust neither a Tracking copy nor an archive matching a current canonical date.
 const byDate=new Map<string,{owner:Note;historical:boolean}[]>();
 for(const owner of owners){
  const d=owner.data,date=dateKey(d.session_date);
  if(!date||d.session_date!==date||d.campaign!==campaign||d.type!=='sessiontracking'||policy.isHidden(d)||record(d.wiki)&&d.wiki.visibility==='hidden')continue;
  const canonical=base+'1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Tracking.md';
  const archive=base+'9 - Historical Records/'+campaign+' '+date+' Historical Record.md';
  if(owner.path!==canonical&&owner.path!==archive)continue;
  const historical=owner.path===archive;
  const set=byDate.get(date)??[];set.push({owner,historical});byDate.set(date,set);
 }
 type RoleBucket={tracking:string[];legacy:string[];historical?:boolean};
 const roleMap=new Map<string,{person:string;path:string;dates:Map<string,RoleBucket>}>();
 const addRole=(date:string,ref:unknown,text:unknown,isLegacy:boolean,historical=false)=>{
  if(dateKey(date)!==date||!clean(text))return;
  const target=resolve(ref,personTypes,isLegacy);if(!target){if(!isLegacy)diagnostics.add('CORE_EVENT_PARTICIPANT_UNRESOLVED');return;}
  const group=roleMap.get(target.path)??{person:asLink(ref,target),path:target.path,dates:new Map<string,RoleBucket>()};
  roleMap.set(target.path,group);
  const bucket:RoleBucket=group.dates.get(date)??{tracking:[],legacy:[]};group.dates.set(date,bucket);
  const entries=isLegacy?bucket.legacy:bucket.tracking;
  if(!entries.some(v=>norm(v)===norm(text)))entries.push(text);
  if(!isLegacy&&historical)bucket.historical=true;
 };
 const stored=note.data.npc_activity;
 if(record(stored)&&!policy.isHidden(stored))for(const [date,actors] of Object.entries(stored)){
  if(!record(actors)||policy.isHidden(actors))continue;
  for(const [ref,description] of Object.entries(actors))if(!hidden(description))addRole(date,ref,description,true);
 }
 for(const [date,candidates] of [...byDate].sort(([a],[b])=>a.localeCompare(b))){
  const canonical=candidates.filter(x=>!x.historical),selected=canonical.length?canonical:candidates;
  if(selected.length!==1){diagnostics.add('CORE_EVENT_AMBIGUOUS_OWNER');continue;}
  const {owner,historical}=selected[0];
  for(const field of ['timeline_beats','entity_details','entity_summary_updates','entity_activity'] as const){
   const records=rows(owner.data[field]),counts=new Map<string,number>();
   for(const rec of records){const k=id(rec.id);if(k)counts.set(k,(counts.get(k)??0)+1);}
   for(const [index,r] of records.entries()){
    // Match only explicit Event ownership, not scene co-location, actor links,
    // generic refs, incidental prose, or a related_events-only mention.
    if(!(field==='timeline_beats'?own(r.related_event):own(r.entity)))continue;
    const k=id(r.id);if(k&&counts.get(k)!==1){diagnostics.add('CORE_EVENT_DUPLICATE_RECORD');continue;}
    if(!policy.isPublicRecord(r)||hidden(r))continue;
    if(r.event_date!=null&&r.event_date!==''&&r.event_date!==date)continue;
    const source={record:r,date,index,path:owner.path,historical};
    if(field==='entity_summary_updates'){
     // Native entity-summary selects latest explicit overview; a cumulative
     // snapshot is overview/reference prose, not a dated scene.
     if(policy.matchesRecordDate(r,date)&&clean(r.current_overview)&&(!historical||r.record_scope==='session_event'&&clean(r.source_basis)&&(clean(r.source_locator)||clean(r.transcript_reference))))overviewRows.push(source);
     continue;
    }
    if(!policy.isSessionRecord(r,date)){
     if(['undated_legacy_snapshot','legacy_cumulative_baseline','current_status_snapshot'].includes(String(r.record_scope))&&field==='entity_details'&&clean(prose(r)))directReferences.push({kind:'Earlier recorded '+String(r.section??'Event reference'),text:prose(r)!});
     continue;
    }
    if(historical&&!(r.record_scope==='session_event'&&clean(r.source_basis)&&(clean(r.source_locator)||clean(r.transcript_reference))))continue;
    if(field==='timeline_beats'){
     const summary=[r.summary,r.description].find(clean)??'';
     if(!clean(r.title)&&!summary)continue;
     scenes.push({...source,title:clean(r.title)?r.title:'Scene',category:eventCategory(r.scene_type??r.type),summary,location:approvedRefs(r.location,['location']),participants:approvedRefs(r.participants,personTypes)});
    }else if(field==='entity_details'&&r.section==='involvement'){
     // Native involvement is Event-owned text for a named actor. Scene-only
     // attendance is shown in the scene, never promoted to a role statement.
     if(array(r.entity).length!==1||!clean(r.text))continue;
     const claims=[...array(r.related_event),...array(r.related_events),...array(r.event)];
     if(claims.some(v=>resolve(v,['event'])?.path!==note.path)){diagnostics.add('CORE_EVENT_ROLE_EVENT_CONFLICT');continue;}
     addRole(date,r.participant,r.text,false,historical);
    }else{
     const text=prose(r);if(!text)continue;
     if(field==='entity_details'&&r.section==='consequence'&&consequenceTerms.includes(narrativeKey(text))||field==='entity_details'&&r.section==='hook'&&hookTerms.includes(narrativeKey(text)))continue;
     // Distinct typed supporting prose stays in a collapsed reference view,
     // not another main chronology card (and never becomes an inferred action).
     const kind=field==='entity_activity'?'Additional Event activity':r.section==='timeline'?'Recorded milestone':r.section==='consequence'?'Additional recorded consequence':r.section==='hook'?'Additional recorded hook':'Additional Event account';
     directReferences.push({date,kind,text,historical});
    }
   }
  }
 }
 scenes.sort(rowOrder);
 overviewRows.sort((a,b)=>a.date.localeCompare(b.date)||a.index-b.index);
 const latest=overviewRows.at(-1),conflict=latest?[...new Set(overviewRows.filter(x=>x.date===latest.date).map(x=>String(x.record.current_overview)))]:[];
 if(conflict.length>1)diagnostics.add('CORE_EVENT_OVERVIEW_CONFLICT');
 const roles:EventRole[]=[],olderRoles:EventReference[]=[];
 for(const g of roleMap.values()){
  const dates:EventRoleDay[]=[];
  for(const [date,bucket] of [...g.dates].sort(([a],[b])=>a.localeCompare(b))){
   const paragraphs=bucket.tracking.length?bucket.tracking:bucket.legacy;
   if(!paragraphs.length)continue;
   dates.push({date,paragraphs,source:bucket.tracking.length?'tracking':'legacy',historical:bucket.historical});
   // Legacy copies identical to selected Tracking prose are not repeated.
   if(bucket.tracking.length)for(const text of bucket.legacy)if(!bucket.tracking.some(v=>narrativeKey(v)===narrativeKey(text)))olderRoles.push({date,kind:'Earlier Event-note role',person:g.person,text});
  }
  if(dates.length)roles.push({person:g.person,path:g.path,dates});
 }
 roles.sort((a,b)=>a.dates[0].date.localeCompare(b.dates[0].date)||a.person.localeCompare(b.person));
 const storedTimeline=storedMilestones(note.data.timeline);
 const milestones=scenes.length?[]:storedTimeline;
 const seen=new Set<string>();
 for(const s of scenes)if(clean(s.summary))seen.add((s.date??'')+'|'+narrativeKey(s.summary));
 for(const m of milestones)seen.add((m.date??'')+'|'+narrativeKey(m.text));
 const reference=(r:EventReference)=>{const key=(r.date??'')+'|'+(r.person??'')+narrativeKey(r.text);if(!clean(r.text)||seen.has(key))return false;seen.add(key);return true;};
 const references=[...directReferences,...(scenes.length?storedTimeline:[]),...olderRoles].sort((a,b)=>(a.date??'9999').localeCompare(b.date??'9999')).filter(reference);
 return {overview:latest?.record.current_overview??note.data.summary,overviewDate:latest&&policy.isSessionRecord(latest.record,latest.date)?latest.date:undefined,overviewConflict:conflict.length>1?conflict:undefined,scenes,roles,milestones,references,diagnostics:[...diagnostics]};
}
