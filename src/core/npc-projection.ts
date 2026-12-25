// Private read-only NPC projection based on Campaign Core v0.1.135.
import {array,record,type Metadata,type ProjectedNote,type Note} from './model.js';
import {basename,linkTarget,dateKey} from './chronology.js';
import type {CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import relationships from '../vendor/campaign-core/entity-activity-index/relationships.js';
import nativePresentation,{type DatedGroup,type PresentedGroup} from '../vendor/campaign-core/entity-inline-editor/relationship-presentation.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
const lower=(v:unknown)=>String(v??'').trim().toLowerCase();
const norm=(v:string)=>v.replace(/\.md$/i,'').toLowerCase();
const known=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(?:unknown|none|n\/a)\]?\.?$/i.test(v.trim())&&!/^[-—]$/.test(v.trim());
export const npcNarrative=(r:Metadata)=>['interaction','role','description','text','details','summary','development','update'].map(k=>r[k]).find(known)??'';
// Match the native displayed-prose identity: aliases and whitespace are
// presentation differences; different wording, punctuation and dates remain.
export const npcTextIdentity=(v:unknown):string=>typeof v==='string'?v.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^\]]+)\]\]/g,'$1').replace(/\s+/g,' ').trim().toLowerCase():Array.isArray(v)?v.map(npcTextIdentity).filter(Boolean).join('\u001e'):'';
const sceneId=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?String(v):known(v)&&v===v.trim()?v:undefined;
const stableBeatIds=(r:Metadata)=>{
 const one=sceneId(r.beat_id),plural=r.beat_ids;
 if(r.beat_id!=null&&r.beat_id!==''&&!one||plural!=null&&(!Array.isArray(plural)||plural.some(v=>!sceneId(v))))return [];
 const many=Array.isArray(plural)?plural.map(v=>sceneId(v)!):[];
 return one&&many.length&&!many.includes(one)?[]:[...new Set([...(one?[one]:[]),...many])];
};
const rowIdentity=(r:CoreRow)=>r.path+'|'+r.field+'|'+r.index;
const nestedHidden=(v:unknown):boolean=>Array.isArray(v)?v.some(nestedHidden):record(v)?policy.isHidden(v)||Object.values(v).some(nestedHidden):false;
const actorActivity=(r:CoreRow)=>r.field==='entity_activity'&&/^(?:npc|pc) (?:activity|interaction|scene detail)$/i.test(String(r.record.activity_kind??'').trim());
const sceneOrder=(a:CoreRow,b:CoreRow)=>a.date.localeCompare(b.date)||(Number(a.record.order)||0)-(Number(b.record.order)||0)||a.index-b.index;

const kinds:Record<string,string>={npc:'3 - NPC Summaries (Player Facing)',player:'2 - The Party',pc:'2 - The Party',quest:'4 - Quests',event:'7 - Events',faction:'8 - Factions',item:'6 - Items',location:'5 - Locations'};
const social=['npc','player','pc','faction','party','character'];
const canonical=(n:ProjectedNote,c:string)=>n.data.campaign===c&&n.path.startsWith('1-Campaigns/'+c+'/')&&n.path.split('/')[2]===kinds[lower(n.data.type)]&&!policy.isHidden(n.data);
const same=(r:CoreRow,s:CoreRow)=>r.path===s.path&&r.date===s.date;
const order=(a:CoreRow,b:CoreRow)=>a.date.localeCompare(b.date)||a.index-b.index||a.field.localeCompare(b.field);
const latest=(rows:CoreRow[])=>[...rows].sort((a,b)=>-order(a,b));
const section=(r:CoreRow)=>lower(r.record.section);
const scope=(r:CoreRow)=>lower(r.record.record_scope);
const dated=(r:CoreRow)=>policy.isSessionRecord(r.record,r.date)&&(!r.record.event_date||r.record.event_date===r.date);
const datedOrSnapshot=(r:CoreRow)=>policy.isSessionRecord(r.record,r.date,{allowSnapshot:true})&&(!r.record.event_date||r.record.event_date===r.date);
const uniqueRows=(rows:CoreRow[])=>[...new Map(rows.map(r=>[r.path+'|'+r.field+'|'+r.index,r])).values()].sort(order);
export interface NpcEventGroup {target:ProjectedNote;dates:{date:string;accounts:CoreRow[];scenes:CoreRow[]}[];archive:CoreRow[]}
export interface NpcSceneGroup {date:string;entries:{scene:CoreRow;actorRows:CoreRow[];explicitParticipant:boolean}[]}
export interface NpcStatusEntry {label:string;value:unknown;source:string;date?:string}
export interface NpcRelationship {group:PresentedGroup;dated?:DatedGroup}
export interface NpcModel {overview?:{value:string;row?:CoreRow;alternates:CoreRow[]};status:NpcStatusEntry[];scenes:NpcSceneGroup[];events:NpcEventGroup[];quests:NpcEventGroup[];relationships:NpcRelationship[];unresolvedManual:{target:string;data:Metadata}[];references:CoreRow[];archived:CoreRow[];direct:CoreRow[];diagnostics:string[]}

/** Canonical identity selection: path precedence, no helper aliases, no
 * textual mentions or guessed attendance. Hidden exact candidates stay withheld. */
export function makeNpcResolver(note:ProjectedNote,notes:ProjectedNote[],paths:string[]){
 const campaign=String(note.data.campaign??'');
 const all=notes.filter(n=>canonical(n,campaign));
 const byPath=new Map(all.map(n=>[norm(n.path),n]));
 const names=new Map<string,Set<ProjectedNote>>();
 for(const n of all)for(const value of [basename(n.path),n.data.name,n.data.title,n.data.npc_name,n.data.faction_name,n.data.character_name,...array(n.data.aliases),...array(n.data.alias)]){
  if(typeof value!=='string'||!value.trim())continue;
  const target=norm(linkTarget(value));
  if(!names.has(target))names.set(target,new Set());
  names.get(target)!.add(n);
 }
 const hiddenExact=new Set(paths.filter(p=>p.startsWith('1-Campaigns/'+campaign+'/')&&Object.values(kinds).includes(p.split('/')[2])&&!byPath.has(norm(p))&&!p.includes('/Backstories/')&&!p.includes('/Character Embeds/')).map(p=>norm(basename(p))));
 return (v:unknown,types?:string[],allowPlain=false):ProjectedNote|undefined=>{
  if(typeof v!=='string'||!v.trim())return undefined;
  const cleaned=v.trim(),wiki=/^\[\[([^\[\]\n|#]+)(?:\|[^\[\]\n#]+)?\]\]$/.exec(cleaned);
  const target=wiki?.[1]??(allowPlain&&!cleaned.includes('[[')&&!cleaned.includes('#')?cleaned:'');
  if(!target||target.includes('\\')||target.split('/').includes('..'))return undefined;
  const key=norm(target);
  let found:ProjectedNote|undefined;
  if(target.includes('/'))found=byPath.get(key);
  else{
   if(hiddenExact.has(key))return undefined;
   const candidates=names.get(key);if(candidates?.size===1)found=[...candidates][0];
  }
  return found&&(!types||types.includes(lower(found.data.type)))?found:undefined;
 };
}
export function projectNpc(note:ProjectedNote,notes:ProjectedNote[],paths:string[],owners:ReadonlyMap<string,Note>):NpcModel{
 const campaign=String(note.data.campaign??''),resolve=makeNpcResolver(note,notes,paths),diag=new Set<string>();
 const all:CoreRow[]=[];
 for(const owner of owners.values()){
  const date=dateKey(owner.data.session_date);if(!date||owner.data.campaign!==campaign||policy.isHidden(owner.data)||owner.path!=='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Tracking.md')continue;
  for(const field of ['entity_summary_updates','entity_details','timeline_beats','entity_activity','npc_relationships','session_entity_mentions','quest_progress']){
   const records=array(owner.data[field]),counts=new Map<string,number>();
   for(const v of records){const id=record(v)?sceneId(v.id):undefined;if(id)counts.set(id,(counts.get(id)??0)+1);}
   for(const [index,r] of records.entries()){
    if(!record(r)||!policy.isPublicRecord(r)||nestedHidden(r)||!policy.matchesRecordDate(r,date)||r.event_date&&r.event_date!==date)continue;
    const id=sceneId(r.id);if(id&&(counts.get(id)??0)>1){diag.add('CORE_NPC_DUPLICATE_RECORD');continue;}
    all.push({campaign:campaign.toLowerCase(),date,owner:'sessiontracking',field,kind:field,id:String(r.id??field+'/'+index),index,path:owner.path,refs:[],label:String(r.title??r.text??r.summary??field),summary:npcNarrative(r),record:r});
   }
  }
 }
 all.sort(order);
 const match=(value:unknown)=>array(value).some(v=>resolve(v)?.path===note.path);
 const own=(r:CoreRow)=>r.field==='npc_relationships'?match(r.record.npc):['entity_details','entity_activity','entity_summary_updates','session_entity_mentions'].includes(r.field)&&match(r.record.entity);
 const involvement=(r:CoreRow)=>r.field==='entity_details'&&section(r)==='involvement'&&match(r.record.participant)&&!own(r);
 const actor=(r:CoreRow)=>own(r)||involvement(r);
 const actorDirect=all.filter(r=>dated(r)&&actor(r)&&['entity_details','entity_activity','npc_relationships'].includes(r.field));
 const detail=actorDirect.filter(r=>r.field==='entity_details'&&own(r)),activities=actorDirect.filter(r=>r.field==='entity_activity'&&own(r));
 const sceneRows=all.filter(r=>r.field==='timeline_beats'&&dated(r)&&sceneId(r.record.id)&&(known(r.record.title)||known(r.record.summary)||known(r.record.description))).sort(sceneOrder);
 const beatIds=(r:CoreRow)=>stableBeatIds(r.record);
 const directScene=(r:CoreRow)=>match(r.record.participants);
 const scenes=sceneRows.flatMap(scene=>{
  const actorRows=actorDirect.filter(r=>same(r,scene)&&!!npcNarrative(r.record)&&!r.record.relationship_duplicate_of&&(r.field!=='entity_activity'||actorActivity(r))&&beatIds(r).includes(sceneId(scene.record.id)!));
  return directScene(scene)||actorRows.length?[{scene,actorRows,explicitParticipant:directScene(scene)}]:[];
 });
 const sceneGroups=new Map<string,NpcSceneGroup['entries']>();
 for(const s of scenes){const group=sceneGroups.get(s.scene.date)??[];group.push(s);sceneGroups.set(s.scene.date,group);}
 const overviewRows=all.filter(r=>r.field==='entity_summary_updates'&&own(r)&&known(r.record.current_overview)&&['','session_event','legacy_cumulative_baseline','current_status_snapshot'].includes(scope(r)));
 const newest=overviewRows.at(-1);
 const overview=newest?{value:String(newest.record.current_overview),row:newest,alternates:overviewRows.filter(r=>r!==newest&&r.date===newest.date&&r.record.current_overview!==newest.record.current_overview)}:known(note.data.summary)?{value:note.data.summary,alternates:[]}:Array.isArray(note.data.summary)&&note.data.summary.some(known)?{value:note.data.summary.filter(known).join('\n\n'),alternates:[]}:undefined;
 if(overview?.alternates.length)diag.add('CORE_NPC_OVERVIEW_CONFLICT');
 const snapshot=all.filter(r=>r.field==='entity_details'&&own(r)&&datedOrSnapshot(r)&&['current_status','status_snapshot','status','current_state'].includes(section(r)));
 const states=detail.filter(r=>section(r)==='state');
 const first=(r:Metadata,keys:string[]):unknown=>{for(const k of keys){if(Array.isArray(r[k])){const v=array(r[k]).filter(known);if(v.length)return v;}else if(known(r[k]))return r[k];}return undefined;};
 const from=(rows:CoreRow[],keys:string[])=>{for(const r of latest(rows)){const value=first(r.record,keys);if(value!==undefined)return {value,source:scope(r)==='current_status_snapshot'?'Tracking snapshot (not a dated event)':'Tracking record',date:scope(r)==='current_status_snapshot'?undefined:r.date};}return undefined;};
 const stored=(keys:string[])=>{const value=first(note.data,keys);return value===undefined?undefined:{value,source:'Stored NPC note'};};
 const status:NpcStatusEntry[]=[];
 const add=(label:string,v:Omit<NpcStatusEntry,'label'>|undefined)=>status.push({label,...(v??{value:'Not recorded',source:'No explicit value'})});
 add('Location',stored(['last_known_location_description','last_known_location'])??from(snapshot,['location_description','last_known_location_description','last_known_location','location'])??from(states.filter(r=>/^(last (documented|known) )?location$/i.test(String(r.record.kind))),['text','description','value'])??from([...scenes.filter(s=>s.explicitParticipant).map(s=>s.scene),...activities],['location','last_known_location']));
 add('State',stored(['last_state'])??from(snapshot,['state_description','last_state','state','status_description'])??from(states.filter(r=>/^(last (documented|known) )?state$/i.test(String(r.record.kind))),['text','description','value']));
 add('Attitude towards players',stored(['attitude_towards_players','attitude_towards_party'])??from(snapshot,['attitude_towards_players','attitude','disposition'])??from(detail.filter(r=>section(r)==='attitude'),['attitude_towards_players','attitude','text']));
 add('Latest interaction',stored(['latest_interaction'])??from(snapshot,['latest_interaction','last_interaction'])??from(detail.filter(r=>section(r)==='latest_interaction'),['text','interaction','summary'])??from(detail.filter(r=>section(r)==='timeline'),['text','summary'])??from(activities,['summary','role','text','interaction']));
 const refs=(r:CoreRow,kind:'event'|'quest'):ProjectedNote[]=>{
  const rec=r.record,values=kind==='event'?[...array(rec.related_event),...array(rec.related_events),...array(rec.event)]:[...array(rec.related_quest),...array(rec.related_quests),...array(rec.quest)];
  if(section(r)==='involvement')values.push(rec.entity);
  if(kind==='event'&&section(r)==='event')values.push(rec.participant);
  return [...new Map(values.map(v=>resolve(v,[kind],true)).filter((v):v is ProjectedNote=>!!v).map(n=>[n.path,n])).values()];
 };
 const relatedGroups=(kind:'event'|'quest')=>{
  const groups=new Map<string,NpcEventGroup>();
  for(const r of actorDirect){
   if(!npcNarrative(r.record)||r.record.relationship_duplicate_of)continue;
   const direct=kind==='event'?(r.field==='entity_details'&&(section(r)==='event'&&own(r)||section(r)==='involvement'&&involvement(r))||r.field==='npc_relationships'||r.field==='entity_activity'&&/^(?:npc|pc) (?:activity|interaction|scene detail)$/i.test(String(r.record.activity_kind))):
    r.field==='entity_details'||r.field==='npc_relationships'||r.field==='entity_activity';
   if(!direct)continue;
   for(const target of refs(r,kind)){
    if(section(r)==='involvement'){
     const parent=resolve(r.record.entity,[kind],true);
     if(parent?.path!==target.path)continue;
     const explicit=kind==='event'?[...array(r.record.related_event),...array(r.record.related_events),...array(r.record.event)]:[...array(r.record.related_quest),...array(r.record.related_quests),...array(r.record.quest)];
     if(explicit.some(v=>resolve(v,[kind],true)?.path!==target.path)){diag.add('CORE_NPC_EVENT_REFERENCE_CONFLICT');continue;}
    }
    const group=groups.get(target.path)??{target,dates:[],archive:[]};
    let day=group.dates.find(d=>d.date===r.date);
    if(!day){day={date:r.date,accounts:[],scenes:[]};group.dates.push(day);}
    day.accounts.push(r);
    day.scenes=uniqueRows([...day.scenes,...scenes.map(s=>s.scene).filter(s=>same(r,s)&&(refs(s,kind).some(n=>n.path===target.path)||beatIds(r).includes(sceneId(s.record.id)!)))]).sort(sceneOrder);
    groups.set(target.path,group);
   }
  }
  if(kind==='event')for(const r of all.filter(r=>!dated(r)&&['undated_legacy_snapshot','legacy_cumulative_baseline'].includes(scope(r))&&r.field==='entity_details'&&section(r)==='event'&&own(r)&&npcNarrative(r.record))){
   for(const target of refs(r,'event')){const g=groups.get(target.path);if(g)g.archive.push(r);}
  }
  return [...groups.values()].map(g=>({...g,dates:g.dates.sort((a,b)=>a.date.localeCompare(b.date)).map(d=>({...d,accounts:uniqueRows(d.accounts)}))})).sort((a,b)=>a.dates[0].date.localeCompare(b.dates[0].date)||(a.dates[0].scenes[0]&&b.dates[0].scenes[0]?sceneOrder(a.dates[0].scenes[0],b.dates[0].scenes[0]):a.dates[0].scenes.length? -1:b.dates[0].scenes.length?1:0)||a.target.title.localeCompare(b.target.title));
 };
 const events=relatedGroups('event'),quests=relatedGroups('quest');
 const relResolve=(value:unknown)=>{const n=resolve(value,social);return n?{path:n.path,basename:basename(n.path)}:undefined;};
 const datedRelationships=relationships.aggregate(all.filter(dated),{campaign,sourcePath:note.path,resolve:relResolve});
 const presented=nativePresentation.projectReadOnly(datedRelationships,note.data,relResolve,note.path,{});
 const relGroups=presented.map(group=>({group,dated:datedRelationships.find(g=>g.counterpart.path===group.counterpart.path)}));
 const unresolvedManual=record(note.data.npc_relationships)?Object.entries(note.data.npc_relationships).filter(([target,d])=>record(d)&&policy.isPublicRecord(d)&&!relResolve(target)).map(([target,d])=>({target,data:d as Metadata})):[];
 const used=new Set([...scenes.flatMap(s=>[s.scene,...s.actorRows]),...events.flatMap(g=>g.dates.flatMap(d=>d.accounts)),...quests.flatMap(g=>g.dates.flatMap(d=>d.accounts)),...datedRelationships.flatMap(g=>g.contributors??[])].map(r=>r.path+'|'+r.field+'|'+r.index));
 const direct=actorDirect.filter(r=>!used.has(r.path+'|'+r.field+'|'+r.index)&&npcNarrative(r.record));
 const references=all.filter(r=>dated(r)&&r.field==='session_entity_mentions'&&own(r));
 // The same retained Tracking record must not appear both within the Event
 // archive and again in a generic NPC archive. Distinct archived facts remain.
 const groupedArchive=new Set(events.flatMap(g=>g.archive.map(rowIdentity)));
 const archived=all.filter(r=>['undated_legacy_snapshot','legacy_cumulative_baseline'].includes(scope(r))&&own(r)&&r.field==='entity_details'&&npcNarrative(r.record)&&!groupedArchive.has(rowIdentity(r)));
 return {overview,status,scenes:[...sceneGroups].map(([date,entries])=>({date,entries})),events,quests,relationships:relGroups,unresolvedManual,references,archived,direct,diagnostics:[...diag]};
}
