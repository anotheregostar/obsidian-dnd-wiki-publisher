import {array,record,type Note,type Metadata,type ProjectedNote} from './model.js';
import {basename,dateKey,linkTarget} from './chronology.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
import relationships from '../vendor/campaign-core/entity-activity-index/relationships.js';
import nativePresentation from '../vendor/campaign-core/entity-inline-editor/relationship-presentation.js';
import type {CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import type {Counterpart,DatedGroup,PresentedGroup} from '../vendor/campaign-core/entity-inline-editor/relationship-presentation.js';

// The vendored runtime supports this faction reconciliation option, while its
// original declaration only described the five-argument NPC variant.
type FactionRelationship=PresentedGroup & {datedDescription?:string};
const reconcile=nativePresentation.projectReadOnly as (groups:DatedGroup[],fm:Metadata,resolve:(v:unknown)=>Counterpart|undefined,path:string,preferences:Metadata,options:{factionReconcile:boolean})=>FactionRelationship[];

const lower=(v:unknown)=>String(v??'').trim().toLowerCase();
const text=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^(?:\[?(?:unknown|none)\]?|—|-|missing)$/i.test(v.trim());
const visibleRecord=(v:unknown):boolean=>Array.isArray(v)?v.every(visibleRecord):record(v)?policy.isPublicRecord(v)&&lower(v.visibility)!=='hidden'&&(!record(v.wiki)||lower(v.wiki.visibility)!=='hidden')&&Object.values(v).every(visibleRecord):true;
const publicNote=(n:Note)=>policy.isPublicRecord(n.data)&&(!n.data.wiki || record(n.data.wiki)&&n.data.wiki.visibility!=='hidden');
const date=(v:unknown)=>typeof v==='string'&&dateKey(v)===v?v:undefined;
const stripDate=(s:string)=>s.replace(/^\s*(?:>\s*)*[-*]\s+\*\*\d{4}-\d{2}-\d{2}(?:\s*\/[^*\r\n]+)?\*\*:\s*/,'');
const fieldLabels:Record<string,string>={related_event:'Related event',related_events:'Related events',outcome:'Outcome',relationship_changes:'Relationship changes',location:'Location',locations:'Locations',participants:'Participants',characters:'Characters',related_quests:'Related quests'};
const fields=Object.keys(fieldLabels);
type Source={path:string;field:string;index:number};
type AccountKind='event'|'milestone'|'activity'|'scene'|'overview'|'context'|'reference'|'stored_event'|'stored_timeline';
export interface FactionAccount {
 date?:string;kind:AccountKind;text:string;title?:string;event?:ProjectedNote;eventRef?:string;
 rank:number;contextOnly:boolean;stored:boolean;metadata:{label:string;value:unknown}[];source:Source;sequence:number[];
}
export interface FactionRole {date:string;actor:ProjectedNote;text:string;event?:ProjectedNote;context:boolean;source:Source;sequence:number[]}
export interface FactionProjection {
 overview?:{value:unknown;date?:string};groups:{date:string;primary:FactionAccount;additional:FactionAccount[]}[];
 references:FactionAccount[];archive:FactionAccount[];roles:{actor:ProjectedNote;actions:FactionRole[]}[];
 relationships:FactionRelationship[];diagnostics:string[];
}

const canonicalFolders:Record<string,string[]>={faction:['8 - Factions'],event:['7 - Events'],quest:['4 - Quests'],npc:['3 - NPC Summaries (Player Facing)'],pc:['2 - The Party'],player:['2 - The Party'],character:['2 - The Party']};
export function factionResolver(note:ProjectedNote,visible:ProjectedNote[]){
 const campaign=String(note.data.campaign??'');
 // Use only canonical, same-campaign identities. Alias labels are decoration,
 // not identities; ambiguous and restricted notes do not resolve.
 const known=visible.filter(n=>n.data.campaign===campaign&&n.path.startsWith('1-Campaigns/'+campaign+'/')&&canonicalFolders[lower(n.data.type)]?.includes(n.path.split('/')[2])&&n.path.split('/').length===4);
 return (ref:unknown,types?:string[],plain=false)=>{
  if(typeof ref!=='string')return undefined;
  const raw=ref.trim(),matched=/^\[\[([^\[\]|#\r\n]+)(?:\|[^\[\]#\r\n]+)?\]\]$/.exec(raw);
  const v=matched?.[1]??(plain&&!raw.includes('[[')&&!raw.includes('#')?raw:'');
  if(!v||v.includes('\\')||v.split('/').includes('..'))return undefined;
  const target=v.replace(/\.md$/i,'').toLowerCase();
  const candidates=known.filter(n=>(v.includes('/')?n.path.replace(/\.md$/i,''):basename(n.path)).toLowerCase()===target);
  if(candidates.length!==1||!publicNote(candidates[0])||types&&!types.includes(lower(candidates[0].data.type)))return undefined;
  return candidates[0];
 };
}
type Resolver=ReturnType<typeof factionResolver>;
const key=(v:string,resolve:Resolver)=>v.replace(/\[\[([^\[\]|#\r\n]+)(?:\|[^\[\]#\r\n]+)?\]\]/g,(ref,target)=>'[['+(resolve(ref)?.path??String(target).replace(/\.md$/i,'')).toLowerCase()+']]').replace(/\s+/g,' ').trim().replace(/[.\s]+$/,'').toLowerCase();
const rank=(k:AccountKind)=>k==='event'||k==='stored_event'?0:k==='milestone'||k==='stored_timeline'?1:k==='activity'?2:k==='context'||k==='scene'?3:4;
const source=(path:string,field:string,index:number):Source=>({path,field,index});
const MAX=Number.MAX_SAFE_INTEGER;
const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:MAX;
const compare=(a:number[],b:number[])=>{for(let i=0;i<Math.max(a.length,b.length);i++){const diff=(a[i]??MAX)-(b[i]??MAX);if(diff)return diff;}return 0;};
const refRange=(v:unknown,campaign:string,day:string)=>{
 if(typeof v!=='string')return undefined;
 const m=/^(.+?)(?:\.md)?[:#](L\d+(?:-L?\d+)?(?:\s*;\s*L\d+(?:-L?\d+)?)*)$/i.exec(v.trim().replace(/^\[\[|\]\]$/g,''));
 const name=campaign+' '+day+' Final Transcript',full='1-Campaigns/'+campaign+'/1 - Session Summaries/'+day+'/Transcript/'+name;
 if(!m||![name,full].includes(m[1].replace(/\.md$/i,'')))return undefined;
 const ranges=[...m[2].matchAll(/L(\d+)(?:-L?(\d+))?/gi)].map(x=>[Number(x[1]),Number(x[2]??x[1])]);
 if(!ranges.length||ranges.some(([a,b])=>!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a))return undefined;
 return {start:Math.min(...ranges.map(x=>x[0])),end:Math.max(...ranges.map(x=>x[1]))};
};
/** Same-session chronology only; source_locator is note provenance, not transcript order. */
function chronology(owner:Note,r:Metadata,day:string,index:number){
 const campaign=String(owner.data.campaign),beats=array(owner.data.timeline_beats).filter(record);
 const id=(v:unknown)=>typeof v==='string'&&v.trim()||typeof v==='number'&&Number.isSafeInteger(v)?String(v):'';
 const counts=new Map<string,number>();for(const b of beats){const i=id(b.id);if(i)counts.set(i,(counts.get(i)??0)+1);}
 const scenes=beats.flatMap((b,i)=>id(b.id)&&counts.get(id(b.id))===1&&policy.isSessionRecord(b,day)&&(!b.event_date||b.event_date===day)?[{id:id(b.id),index:i,ref:refRange(b.transcript_reference,campaign,day)}]:[]);
 const ref=refRange(r.transcript_reference,campaign,day),ids=[r.beat_id,...array(r.beat_ids)].map(id).filter(Boolean);
 const linked=scenes.filter(s=>ids.includes(s.id)).sort((a,b)=>(a.ref?.start??MAX)-(b.ref?.start??MAX)||a.index-b.index);
 if(ref){
  const containing=scenes.filter(s=>s.ref&&s.ref.start<=ref.start&&s.ref.end>=ref.start),explicit=linked.filter(s=>containing.includes(s));
  const scene=explicit.length===1?explicit[0]:!ids.length&&containing.length===1?containing[0]:undefined;
  return [0,scene?.ref?.start??ref.start,ref.start,scene?.index??MAX,index];
 }
 if(linked.length){const s=linked[0];return s.ref?[0,s.ref.start,MAX,s.index,index]:[1,s.index,MAX,MAX,index];}
 return [2,number(r.event_order),number(r.order),MAX,index];
}
const content=(r:Metadata,k:string)=>(
 k==='entity_details'?[r.text,r.summary,r.description]:k==='timeline_beats'?[r.summary,r.description,r.title]:k==='entity_summary_updates'?[r.current_overview,r.summary_update,r.summary]:k==='session_entity_mentions'?[r.role,r.summary,r.description,r.text]:[r.summary,r.text,r.description,r.role,r.title]
 ).find(text);
const plainMeta=(v:unknown):unknown=>Array.isArray(v)?v.filter(x=>typeof x==='string'&&text(x)):text(v)?v:undefined;
const related=(r:Metadata,resolve:Resolver)=>{
 const vs=[...array(r.related_event),...array(r.related_events)].filter(text),hits=vs.map(v=>resolve(v,['event']));
 const paths=[...new Set(hits.filter(Boolean).map(n=>n!.path))];
 return vs.length&&hits.every(Boolean)&&paths.length===1?hits[0]:undefined;
};
const makeMeta=(r:Metadata,body:string)=>fields.flatMap(k=>{const value=plainMeta(r[k]);return value!==undefined&&(!Array.isArray(value)||value.length)&&value!==body?[{label:fieldLabels[k],value}]:[];});
/** Exact same text on the same date; two distinct explicit event identities
 * remain distinct. If one source is a plain milestone, merge only into one
 * unambiguous matching account and carry distinct recorded metadata, never
 * infer extra participation. */
function dedup(accounts:FactionAccount[],resolve:Resolver){
 const out:FactionAccount[]=[];
 for(const a of accounts){
  const ak=key(a.text,resolve),ae=a.event?.path??(a.eventRef?linkTarget(a.eventRef).toLowerCase():undefined);
  const matches=out.filter(b=>{
   const be=b.event?.path??(b.eventRef?linkTarget(b.eventRef).toLowerCase():undefined);
   return a.date===b.date&&ak===key(b.text,resolve)&&(!ae||!be||ae===be);
  });
  // An unanchored exact duplicate with no new metadata is already represented
  // by the dated accounts; suppress its repeated prose without assigning it
  // to either Event. If it carries distinct details, retain it separately.
  if(matches.length>1&&!ae&&!a.metadata.length)continue;
  if(matches.length!==1){out.push({...a,metadata:[...a.metadata]});continue;}
  const b=matches[0],exists=new Set(b.metadata.map(m=>m.label+'|'+JSON.stringify(m.value)));
  for(const m of a.metadata)if(!exists.has(m.label+'|'+JSON.stringify(m.value))){exists.add(m.label+'|'+JSON.stringify(m.value));b.metadata.push(m);}
 }
 return out;
}
const linkedDate=(r:Metadata)=>{
 const values=[r.event_date,r.session_date,r.date].filter(v=>v!=null&&v!=='').map(date);
 return values.length&&values.every(v=>v&&v===values[0])?values[0]:undefined;
};
export function projectFaction(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[]):FactionProjection{
 const campaign=String(note.data.campaign??''),resolve=factionResolver(note,visible),match=(v:unknown)=>resolve(v,['faction'],true)?.path===note.path;
 const diagnostics=new Set<string>(),accounts:FactionAccount[]=[],references:FactionAccount[]=[],archive:FactionAccount[]=[],roles:FactionRole[]=[],relationshipRows:CoreRow[]=[];
 const candidates=[...owners].filter(o=>{const d=date(o.data.session_date);return d&&o.data.campaign===campaign&&o.data.type==='sessiontracking'&&o.path==='1-Campaigns/'+campaign+'/1 - Session Summaries/'+d+'/'+campaign+' '+d+' Session Tracking.md'&&publicNote(o);});
 const ownerCounts=new Map<string,number>();for(const o of candidates){const day=String(o.data.session_date);ownerCounts.set(day,(ownerCounts.get(day)??0)+1);}
 const canonical=candidates.filter(o=>ownerCounts.get(String(o.data.session_date))===1).sort((a,b)=>String(a.data.session_date).localeCompare(String(b.data.session_date)));
 const dated=(o:Note,k:string)=>{
  const list=array(o.data[k]),ids=new Map<string,number>();
  for(const r of list)if(record(r)&&typeof r.id==='string'&&r.id.trim())ids.set(r.id,(ids.get(r.id)??0)+1);
  return list.flatMap((v,index)=>{
   if(!record(v)||!visibleRecord(v)||!policy.isSessionRecord(v,String(o.data.session_date))||v.event_date&&v.event_date!==o.data.session_date)return [];
   if(typeof v.id==='string'&&(ids.get(v.id)??0)>1){if(match(v.entity)||array(v.related_factions).some(match))diagnostics.add('FACTION_DUPLICATE_RECORD');return [];}
   return [{v,index}];
  });
 };
 let overview:FactionProjection['overview'];
 for(const owner of canonical){
  const day=String(owner.data.session_date),details=dated(owner,'entity_details');
  // Same exact, unique dated owners as the native directional reducer.
  for(const [field,rows] of [['entity_details',details],['npc_relationships',dated(owner,'npc_relationships')]] as const){
   for(const {v:r,index} of rows){const source=field==='entity_details'?r.entity:r.npc;if(!match(source)||(field==='entity_details'&&lower(r.section)!=='relationship')||!text(r.id))continue;
    relationshipRows.push({campaign,date:day,owner:'sessiontracking',field,kind:'relationship',id:r.id,index,path:owner.path,refs:[],label:'',summary:'',record:r});
   }
  }
  const directEvents=new Set<string>();
  for(const k of ['entity_details','entity_activity','timeline_beats','entity_summary_updates','session_entity_mentions']){
   for(const {v:r,index} of dated(owner,k)){
    const direct=k==='timeline_beats'?array(r.related_factions).some(match):k==='session_entity_mentions'?lower(r.category)==='faction'&&match(r.entity):match(r.entity);
    const indirect=k==='entity_activity'&&!direct&&array(r.entities).some(match);
    const eventParticipating=k==='entity_details'&&lower(r.section)==='involvement'&&match(r.participant)&&!!resolve(r.entity,['event']);
    if(!direct&&!indirect&&!eventParticipating)continue;
    const event=eventParticipating?resolve(r.entity,['event']):related(r,resolve);
    if(direct&&event)directEvents.add(event.path);
    if(k==='entity_summary_updates'&&direct&&text(r.current_overview))overview={value:r.current_overview,date:day};
    const kind:AccountKind|undefined=k==='timeline_beats'?'scene':k==='entity_summary_updates'?'overview':k==='session_entity_mentions'||k==='entity_details'&&lower(r.section)==='session_mention_context'?'reference':eventParticipating||indirect?'context':k==='entity_activity'?'activity':k==='entity_details'&&lower(r.section)==='event'?'event':k==='entity_details'&&lower(r.section)==='timeline'?'milestone':undefined;
    const raw=content(r,k),body=raw&&stripDate(raw).trim();
    if(!kind||!body)continue;
    const a:FactionAccount={date:day,kind,text:body,title:text(r.title)?r.title:undefined,event,eventRef:!event&&text(r.related_event)?r.related_event:undefined,rank:rank(kind),contextOnly:['scene','context','reference','overview'].includes(kind),stored:false,metadata:makeMeta(r,raw),source:source(owner.path,k,index),sequence:chronology(owner,r,day,index)};
    (kind==='reference'?references:accounts).push(a);
   }
  }
  const hasLink=(v:unknown)=>typeof v==='string'&&[...v.matchAll(/\[\[[^\[\]\r\n]+\]\]/g)].some(m=>match(m[0]));
  for(const {v:r,index} of details){
   const section=lower(r.section),own=match(r.entity)&&['involvement','relationship'].includes(section);
   const contextual=section==='involvement'&&!own&&!!resolve(r.entity,['event'])&&directEvents.has(resolve(r.entity,['event'])!.path)&&hasLink(r.text);
   if(!own&&!contextual)continue;
   if(r.relationship_duplicate_of||lower(r.relationship_change)==='mention')continue;
   const actor=resolve(r.participant??r.target??r.related_entity,['npc','pc','player','character']),action=[r.text,r.interaction].find(text);
   if(!actor||!action)continue;
   const event=own?related(r,resolve):resolve(r.entity,['event']);
   roles.push({date:day,actor,text:action,event,context:contextual,source:source(owner.path,'entity_details',index),sequence:chronology(owner,r,day,index)});
  }
 }
 // Existing note-authored timeline and event accounts were already visible on
 // the approved wiki. Only explicit dates are assigned; event note dates are
 // never borrowed. No new archived Tracking content is introduced.
 for(const [i,v] of array(note.data.timeline).entries()){
  if(!text(v))continue;
  const m=/^(\d{4}-\d{2}-\d{2})(?::\s*|\s+[-–—]\s+)([\s\S]+)$/.exec(v.trim()),day=m&&date(m[1])||undefined,body=day&&m?m[2].trim():v;
  const a:FactionAccount={date:day,text:body,kind:'stored_timeline',rank:1,contextOnly:false,stored:true,metadata:[],source:source(note.path,'timeline',i),sequence:[2,MAX,MAX,MAX,i]};
  (day?accounts:archive).push(a);
 }
 if(record(note.data.npc_events))for(const [i,[ref,v]] of Object.entries(note.data.npc_events).entries()){
  if(!record(v)||!policy.isPublicRecord(v))continue;
  const body=content(v,'entity_details');if(!body)continue;
  const event=resolve(ref,['event','quest']),explicit=linkedDate(v);
  const a:FactionAccount={date:explicit,text:body,kind:'stored_event',rank:0,event,eventRef:ref,contextOnly:false,stored:true,metadata:makeMeta(v,body),source:source(note.path,'npc_events',i),sequence:[2,MAX,MAX,MAX,i]};
  if(explicit){accounts.push(a);continue;}
  // The local undated prose can be a verbatim duplicate of a canonical dated
  // account. Only if a unique exact same-event account agrees do we suppress
  // its copy, carrying its distinct metadata as still-stored reference.
  const matches=accounts.filter(b=>!b.stored&&!!event&&b.event?.path===event.path&&key(b.text,resolve)===key(a.text,resolve));
  if(matches.length===1){const b=matches[0],seen=new Set(b.metadata.map(m=>m.label+'|'+JSON.stringify(m.value)));for(const m of a.metadata)if(!seen.has(m.label+'|'+JSON.stringify(m.value)))b.metadata.push({label:'Stored note '+m.label.toLowerCase(),value:m.value});}
  else archive.push(a);
 }
 const ordering=(a:FactionAccount,b:FactionAccount)=>(a.date??'9999').localeCompare(b.date??'9999')||compare(a.sequence,b.sequence);
 // Native ranking chooses one preferred dated account. Secondary entries
 // keep chronologically distinct authored accounts and context.
 const groups=new Map<string,FactionAccount[]>();
 for(const a of accounts.filter(a=>a.date).sort(ordering)){const g=groups.get(a.date!)??[];g.push(a);groups.set(a.date!,g);}
 const result:FactionProjection['groups']=[];
 for(const [day,group] of groups){
  const ranked=[...group].sort((a,b)=>a.rank-b.rank||Number(a.stored)-Number(b.stored)||compare(a.sequence,b.sequence));
  const distinct=dedup(ranked,resolve);const primary=distinct[0];if(!primary)continue;
  result.push({date:day,primary,additional:distinct.slice(1).sort(ordering)});
 }
 const actors=new Map<string,{actor:ProjectedNote;actions:FactionRole[]}>();
 for(const action of roles.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.context)-Number(b.context)||compare(a.sequence,b.sequence))){
  const group=actors.get(action.actor.path)??{actor:action.actor,actions:[]};
  if(!group.actions.some(a=>a.date===action.date&&key(a.text,resolve)===key(action.text,resolve)&&(!a.event||!action.event||a.event.path===action.event.path)))group.actions.push(action);
  actors.set(action.actor.path,group);
 }
 const relResolve=(ref:unknown)=>{const n=resolve(ref,['faction','npc','player','pc','character'],true);return n?{path:n.path,basename:basename(n.path)}:undefined;};
 const datedRelations=relationships.aggregate(relationshipRows,{campaign,sourcePath:note.path,resolve:relResolve});
 const manual={...note.data,faction_relationships:array(note.data.faction_relationships).filter(visibleRecord),npc_relationships:record(note.data.npc_relationships)?Object.fromEntries(Object.entries(note.data.npc_relationships).filter(([,v])=>visibleRecord(v))):undefined};
 const relationGroups=reconcile(datedRelations,manual,relResolve,note.path,{}, {factionReconcile:true});
 return {overview:overview??(text(note.data.summary)||Array.isArray(note.data.summary)?{value:note.data.summary}:text(note.data.description)?{value:note.data.description}:undefined),groups:result,references:dedup(references.sort(ordering),resolve),archive:dedup(archive,resolve),roles:[...actors.values()],relationships:relationGroups,diagnostics:[...diagnostics]};
}
