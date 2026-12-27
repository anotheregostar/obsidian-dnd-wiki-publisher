import { array, record, type Metadata, type Note, type ProjectedNote } from './model.js';
import { basename, dateKey, linkTarget } from './chronology.js';
import engine, {type CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(?:none|unknown)\]?$/i.test(v.trim());
const norm=(v:unknown)=>String(v??'').trim().replace(/^[-*]\s*\[[ xX]\]\s*/,'').replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g,'$2').replace(/\[\[([^|\]]+)\]\]/g,'$1').replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();
const token=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/[\s-]+/g,'_');
const stable=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)?String(v):clean(v)&&v.trim()===v?v:undefined;
const validDate=(v:unknown):v is string=>typeof v==='string'&&dateKey(v)===v;
const rows=(v:unknown)=>Array.isArray(v)?v.filter(record):[];
const prose=(r:Metadata)=>[r.update,r.text,r.summary,r.description].find(clean);
const normStatus=(v:unknown)=>{const k=token(String(v??'').replace(/^[^\p{L}\p{N}]+/u,''));return ({in_progress:'active',resolved:'completed',closed:'completed',on_hold:'paused'} as Record<string,string>)[k]??k;};
const statuses=new Set(['active','completed','failed','abandoned','paused','not_started','pending']);
const changes=new Set(['started','assigned','advanced','completed','failed','abandoned','paused','resumed','reopened','status_changed']);
const details=new Set(['timeline','discovery','reward_promised','reward_received','involvement','objective']);
const eligible=(r:Metadata,date:string,allowSnapshot=false)=>policy.isSessionRecord(r,date,{allowSnapshot})&&(!r.event_date||r.event_date===date);
const actorTypes=new Set(['npc','player','pc','character']);
type Row=CoreRow&{ownerNote?:Note;historical?:boolean;stored?:boolean};
export type QuestActivity={date?:string;category:string;text:string;row?:Row;stored?:boolean;supporting:QuestActivity[]};
export type QuestPerson={date:string;actor:string;actorPath:string;text:string;row?:Row;stored?:boolean;supporting:string[]};
type QuestDiscovery={date?:string;text:string;label?:string};
export type QuestProjection={
 status:string;statusDate?:string;storedStatus:string;statusConflict:boolean;statusDiscrepancy:boolean;
 objective:ReturnType<typeof engine.questObjectiveModel>;
 discoveries:QuestDiscovery[];
 rewards:{promised:string[];received:string[];olderPromised:string[];olderReceived:string[]};
 activity:QuestActivity[];involvement:QuestPerson[];warnings:string[];
};

function exactResolver(note:ProjectedNote,visible:ProjectedNote[]){
 const campaign=note.data.campaign,known=visible.filter(n=>n.data.campaign===campaign&&!policy.isHidden(n.data));
 return (ref:unknown,types:Set<string>)=>{
  if(typeof ref!=='string'||!/^\[\[[^\[\]|#\r\n]+(?:\|[^\[\]\r\n]+)?\]\]$/.test(ref))return undefined;
  const t=linkTarget(ref).replace(/\.md$/i,'').toLowerCase();if(!t||t.includes('\\')||t.split('/').includes('..'))return undefined;
  let hits=known.filter(n=>(t.includes('/')?n.path.replace(/\.md$/i,''):basename(n.path)).toLowerCase()===t);
  if(!hits.length&&!t.includes('/'))hits=known.filter(n=>array(n.data.aliases).some(a=>typeof a==='string'&&a.trim().toLowerCase()===t));
  return hits.length===1&&types.has(String(hits[0].data.type).toLowerCase())?hits[0]:undefined;
 };
}
function canonicalRows(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[]):Row[]{
 const campaign=String(note.data.campaign??'');if(!campaign||campaign!==campaign.trim()||/[\\/]/.test(campaign))return [];
 const resolve=exactResolver(note,visible),own=(v:unknown)=>resolve(v,new Set(['quest']))?.path===note.path;
 const sources=[...owners].flatMap(n=>{const d=n.data,date=d.session_date;if(d.type!=='sessiontracking'||d.campaign!==campaign||!validDate(date)||policy.isHidden(d)||record(d.wiki)&&d.wiki.visibility==='hidden')return [];
  const canonical='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Tracking.md',
    historical='1-Campaigns/'+campaign+'/9 - Historical Records/'+campaign+' '+date+' Historical Record.md';
  return n.path===canonical||n.path===historical?[{n,date,historical:n.path===historical}]:[];
 });
 const unique=new Map<string,typeof sources>();for(const s of sources){const key=s.date+'|'+s.historical,old=unique.get(key)??[];old.push(s);unique.set(key,old);}
 const datesWithPrimary=new Set(sources.filter(s=>!s.historical).map(s=>s.date));
 const out:Row[]=[];
 for(const group of unique.values()){
  if(group.length!==1)continue;const {n,date,historical}=group[0];if(historical&&datesWithPrimary.has(date))continue;
  for(const field of ['quest_progress','entity_details']){
   const all=rows(n.data[field]),counts=new Map<string,number>();for(const r of all){const id=stable(r.id);if(id)counts.set(id,(counts.get(id)??0)+1);}
   for(const [index,r] of all.entries()){
    const id=stable(r.id),section=String(r.section??'');
    if(id&&counts.get(id)!==1||!own(field==='quest_progress'?r.quest:r.entity)||field==='entity_details'&&!details.has(section)||!eligible(r,date,field==='entity_details'&&section==='objective'))continue;
    if(historical&&!(r.record_scope==='session_event'&&clean(r.source_basis)&&(clean(r.source_locator)||clean(r.transcript_reference))))continue;
    out.push({campaign,date,owner:'sessiontracking',field,kind:field,id:id??String(index),index,path:n.path,refs:[],label:'',summary:prose(r)??'',record:r,ownerNote:n,historical});
   }
  }
 }
 return out.sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.index-b.index);
}
const MAX=Number.MAX_SAFE_INTEGER;
function lineRange(v:unknown,campaign:string,date:string){
 if(typeof v!=='string')return undefined;
 const m=/^(.+?)(?:\.md)?[:#](L\d+(?:-L?\d+)?(?:\s*;\s*L\d+(?:-L?\d+)?)*)$/i.exec(v.trim().replace(/^\[\[|\]\]$/g,''));
 if(!m)return undefined;
 const name=m[1].replace(/\.md$/i,''),expected=campaign+' '+date+' Final Transcript',full='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/Transcript/'+expected;
 if(name!==expected&&name!==full)return undefined;
 const ranges=[...m[2].matchAll(/L(\d+)(?:-L?(\d+))?/gi)].map(x=>[Number(x[1]),Number(x[2]||x[1])]);
 if(!ranges.length||ranges.some(([a,b])=>!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a))return undefined;
 return {start:Math.min(...ranges.map(x=>x[0])),end:Math.max(...ranges.map(x=>x[1]))};
}
// Same ordered comparison as native questChronology. No migration locator,
// mention, guessed scene or arbitrary filename is allowed to become a date.
function chronology(row?:Row):number[]{
 if(!row||row.historical||row.stored||!row.ownerNote)return [2,MAX,MAX,MAX];
 const {record:r,date,campaign}=row,beats=rows(row.ownerNote.data.timeline_beats),counts=new Map<string,number>();
 for(const b of beats){const id=stable(b.id);if(id)counts.set(id,(counts.get(id)??0)+1);}
 const scenes=beats.flatMap((b,i)=>{const id=stable(b.id);return id&&counts.get(id)===1&&eligible(b,date)?[{id,index:i,ref:lineRange(b.transcript_reference,campaign,date)}]:[];});
 const direct=lineRange(r.transcript_reference,campaign,date);
 const ids=[r.beat_id,...(Array.isArray(r.beat_ids)?r.beat_ids:[])].map(stable).filter(Boolean);
 const linked=scenes.filter(s=>ids.includes(s.id)).sort((a,b)=>(a.ref?.start??MAX)-(b.ref?.start??MAX)||a.index-b.index);
 if(direct){const containing=scenes.filter(s=>s.ref&&s.ref.start<=direct.start&&s.ref.end>=direct.start),explicit=linked.filter(s=>containing.includes(s)),scene=explicit.length===1?explicit[0]:!ids.length&&containing.length===1?containing[0]:undefined;
  return [0,scene?.ref?.start??direct.start,direct.start,scene?.index??MAX];}
 if(linked.length){const s=linked[0];return s.ref?[0,s.ref.start,MAX,s.index]:[1,s.index,MAX,MAX];}
 return [2,typeof r.event_order==='number'&&Number.isFinite(r.event_order)?r.event_order:MAX,MAX,MAX];
}
function compare(a:{date?:string;row?:Row},b:{date?:string;row?:Row}){
 if(a.date!==b.date)return (a.date??'9999-99-99').localeCompare(b.date??'9999-99-99');
 const x=chronology(a.row),y=chronology(b.row);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i];return (a.row?.index??MAX)-(b.row?.index??MAX);
}
function uniqueText(values:unknown[]):string[]{
 const seen=new Set<string>();return values.filter((v):v is string=>{if(!clean(v))return false;const k=norm(v);if(seen.has(k))return false;seen.add(k);return true;});
}
function checklistRows(note:ProjectedNote,all:Row[]):Row[]{
 const tracked=all.filter(r=>r.field==='entity_details'&&r.record.section==='objective'),keys=new Set(tracked.map(r=>norm(r.record.text))),ref=new Map<string,{text:string;completed?:boolean}>();
 for(const raw of array(note.data.objectives)){
  let text='',completed:boolean|undefined;
  if(typeof raw==='string'){const m=raw.trim().match(/^[-*]?\s*\[([ xX])\]\s*(.+)$/s);text=m?m[2]:raw.trim();completed=m?m[1].toLowerCase()==='x':undefined;}
  else if(record(raw)){text=String(raw.text||raw.description||'').trim();completed=typeof raw.completed==='boolean'?raw.completed:undefined;}
  if(clean(text))ref.set(norm(text),{text,completed});
 }
 const extras:Row[]=[];for(const [key,value] of ref){if(keys.has(key))continue;const i=extras.length;extras.push({campaign:String(note.data.campaign),date:'',owner:'quest',field:'entity_details',kind:'reference',id:'stored-'+i,index:i,path:note.path,refs:[],label:'',summary:value.text,record:{section:'objective',text:value.text,completed:value.completed,order:i,record_scope:'undated_reference'},stored:true});}
 return [...all,...extras];
}
// Companion note accounts can be nested only when the retained source locator
// and date identify the same category and a unique transcript account. The
// native comparison is presentation-only: retain the actual text even when nested.
function supportingScore(short:string,full:string,category:string){
 const stop=new Set(['after','before','further','future','would','with','their','party','ongoing','generous','reward','service','during','into','from','that','this','were','have','been','them','also','under','about','said','asked','known','found','clear','vault']);
 const words=(s:string)=>new Set(s.toLowerCase().replace(/\b(?:cleared|clearing|clearance|secured|securing|secure)\b/g,'clear').replace(/\b(?:rewards?|compensation|payment)\b/g,'reward').replace(/\b(?:commissioned|commissioning)\b/g,'commission').replace(/\b(?:supplied|supplying)\b/g,'supply').match(/[a-z]{3,}/g)?.map(w=>w.length>4?w.replace(/s$/,''):w).filter(w=>!stop.has(w))||[]);
 const a=words(short),b=words(full),common=[...a].filter(w=>b.has(w));
 if(category==='reward_promised'){
  const terms=/\b(equipment|patronage|compensation|service|reward|rewards|payment)\b/;
  if(!terms.test(short)||!terms.test(full))return 0;
  const at=new Set(short.match(/\b(?:equipment|patronage|compensation|reward|rewards|service|payment)\b/g)||[]),bt=new Set(full.match(/\b(?:equipment|patronage|compensation|reward|rewards|service|payment)\b/g)||[]);
  if([...at].some(w=>bt.has(w))&&(common.length>=1||at.size>=2))return .65;
  const condition=/\b(?:after|if|conditional|upon|provided)\b/,completion=/\b(?:secured|clear(?:ed|ing|ance)?|completed?|completion|successfully)\b/;
  if(condition.test(short)&&condition.test(full)&&completion.test(short)&&completion.test(full))return .55;return common.length>=2?.55:0;
 }
 if(category==='reward_received'||common.length<3||common.length/a.size<.45)return 0;
 if(category==='discovery'&&!common.some(w=>['guardian','treasure','chamber','hoard','trapdoor','mechanism','entrance'].includes(w)))return 0;
 if(category==='discovery'&&/\blocation\b|lies beneath/i.test(short)&&!/(?:lies beneath|located at|location of)/i.test(full))return 0;
 return Math.min(.85,.45+.4*common.length/a.size);
}
export function projectQuest(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[]):QuestProjection{
 const all=canonicalRows(note,owners,visible),resolve=exactResolver(note,visible);
 const progress=all.filter(r=>r.field==='quest_progress'),latest=progress.filter(r=>statuses.has(normStatus(r.record.status))),statusDate=latest.at(-1)?.date;
 const states=[...new Set(latest.filter(r=>r.date===statusDate).map(r=>normStatus(r.record.status)))],storedStatus=normStatus(note.data.status),status=states.length>1?'conflict':states[0]??(statuses.has(storedStatus)?storedStatus:'unknown');
 const objective=engine.questObjectiveModel(checklistRows(note,all));
 const warnings=[...objective.warnings];
 for(const o of objective.checklist){
  const matches=all.filter(r=>r.field==='entity_details'&&r.record.section==='objective'&&norm(r.record.text)===norm(o.text));
  const ids=new Set(matches.map(r=>r.record.objective_id).filter(Boolean)),links=new Set(matches.map(r=>JSON.stringify(String(r.record.text??'').match(/\[\[[^\]]+\]\]/g)||[])));
  if(ids.size>1||links.size>1){o.status='conflict';warnings.push('Conflicting source identities for an objective; completion is not assumed.');}
 }
 const discoveries:QuestDiscovery[]=[],seenFacts=new Set<string>(),datedFacts=new Set<string>();
 for(const row of all.filter(r=>r.record.section==='discovery').sort((a,b)=>compare({date:a.date,row:a},{date:b.date,row:b}))){
  const text=prose(row.record);if(!text)continue;const k=norm(text),id=stable(row.record.activity_id),key=row.date+'|'+(id?'id:'+id:k);if(datedFacts.has(key))continue;datedFacts.add(key);seenFacts.add(k);discoveries.push({date:row.date,text});
 }
 for(const text of uniqueText(array(note.data.key_info)))if(!seenFacts.has(norm(text))){seenFacts.add(norm(text));discoveries.push({text});}
 const rewardText=(v:unknown[])=>uniqueText(v).filter(s=>!/^(?:list of promised rewards|list of rewards already received)[.!]?$/i.test(s.trim()));
 const rewardGroup=(kind:string)=>{const tracked=rewardText(all.filter(r=>r.record.section==='reward_'+kind).map(r=>prose(r.record))),retained=rewardText(array(note.data['rewards_'+kind]));return {primary:tracked.length?tracked:retained,older:tracked.length?retained.filter(r=>!tracked.some(t=>norm(t)===norm(r))):[]};};
 const promised=rewardGroup('promised'),received=rewardGroup('received');
 let activity:QuestActivity[]=[];const seenActivity=new Set<string>();
 for(const row of all){
  const r=row.record,category=row.field==='quest_progress'?token(r.change):String(r.section),text=prose(r)??'';
  if(row.field==='quest_progress'){if(!changes.has(category)||!text&&!array(r.completed_steps).some(clean)&&!['completed','failed','abandoned'].includes(normStatus(r.status)))continue;}
  else if(!['timeline','discovery','reward_promised','reward_received'].includes(category)||!text)continue;
  const id=stable(r.activity_id)??stable(r.related_quest_progress_id),key=row.date+'|'+category+'|'+(id?'id:'+id:norm(text));
  if(seenActivity.has(key))continue;seenActivity.add(key);activity.push({date:row.date,category,text,row,supporting:[]});
 }
 activity.sort(compare);
 const nested=new Set<QuestActivity>();
 for(const e of activity){
  const r=e.row?.record;if(!r||r.source_basis!=='accepted_campaign_note'||resolve(r.source_entity_note,new Set(['quest']))?.path!==note.path||r.transcript_reference||r.beat_id!=null||array(r.beat_ids).length||r.activity_id||r.related_quest_progress_id)continue;
  const locator=String(r.source_locator??''),valid=e.category==='reward_received'?/^rewards_received\[\d+\]$/.test(locator):e.category==='reward_promised'?/^rewards_promised\[\d+\]$/.test(locator):e.category==='timeline'?/^timeline\[\d+\]$/.test(locator):e.category==='discovery'?/^key_info\[\d+\]$/.test(locator):false;
  if(!valid)continue;
  const score=activity.filter(p=>p!==e&&p.date===e.date&&p.row?.path===e.row?.path&&p.row?.record.transcript_reference&&!p.row.record.activity_id&&!p.row.record.related_quest_progress_id&&chronology(p.row)[0]===0&&(e.category==='timeline'?['started','assigned','advanced','completed','discovery'].includes(p.category):p.category===e.category)).map(p=>({p,score:(' '+norm(p.text)+' ').includes(' '+norm(e.text)+' ')?1:supportingScore(norm(e.text),norm(p.text),e.category)})).filter(v=>v.score>0).sort((a,b)=>b.score-a.score);
  if(score.length&&(!score[1]||score[0].score-score[1].score>=.15)){score[0].p.supporting.push(e);nested.add(e);}
 }
 // Preserve legacy milestones that have no same-date exact copy, including
 // undated authored entries. Never promote an undated value to a dated event.
 const allActivity=activity.slice();activity=activity.filter(e=>!nested.has(e));
 for(const [index,raw] of array(note.data.timeline).entries()){
  if(!clean(raw))continue;
  const m=raw.match(/^(\d{4}-\d{2}-\d{2})\s*[:\-]\s*(.+)$/s),date=m&&validDate(m[1])?m[1]:undefined,text=date?m![2]:raw;
  if(allActivity.some(e=>e.date===date&&norm(e.text)===norm(text)))continue;
  const item:QuestActivity={date,text,category:'timeline',stored:true,supporting:[]};
  // A migration may retain an older wording even after the author edits the
  // original note. Correlate by its explicit unique source locator and date,
  // not fuzzy wording. Retain the authored account under the same activity.
  const sourceRows=date?all.filter(r=>r.date===date&&r.field==='entity_details'&&r.record.section==='timeline'&&r.record.source_basis==='accepted_campaign_note'&&r.record.source_locator==='timeline['+index+']'&&resolve(r.record.source_entity_note,new Set(['quest']))?.path===note.path):[];
  if(sourceRows.length===1){
   const match=allActivity.find(e=>e.row===sourceRows[0]);
   const parent=match&&(activity.find(e=>e===match||e.supporting.includes(match)));
   if(parent){parent.supporting.push(item);continue;}
  }
  if(!activity.some(e=>e.stored&&e.date===date&&norm(e.text)===norm(text)))activity.push(item);
 }
 activity.sort(compare);
 const involvement:QuestPerson[]=[],seenPeople=new Set<string>();
 for(const row of all.filter(r=>r.record.section==='involvement').sort((a,b)=>compare({date:a.date,row:a},{date:b.date,row:b}))){
  const r=row.record,actor=resolve(r.participant,actorTypes),text=prose(r);if(!actor||!text||typeof r.participant!=='string')continue;
  const id=stable(r.activity_id),key=row.date+'|'+actor.path+'|'+(id?'id:'+id:norm(text));if(seenPeople.has(key))continue;seenPeople.add(key);
  involvement.push({date:row.date,actor:r.participant,actorPath:actor.path,text,row,supporting:[]});
 }
 if(record(note.data.npc_activity))for(const [date,actors] of Object.entries(note.data.npc_activity)){
  if(!validDate(date)||!record(actors))continue;
  for(const [ref,value] of Object.entries(actors)){
   const actor=resolve(ref,actorTypes);if(!actor||!clean(value))continue;
   const matching=involvement.filter(p=>p.date===date&&p.actorPath===actor.path);
   if(matching.some(p=>norm(p.text)===norm(value)))continue;
   if(matching.length===1){matching[0].supporting.push(value);continue;}
   // Multiple distinct tracked accounts: do not pick one arbitrarily.
   involvement.push({date,actor:ref,actorPath:actor.path,text:value,stored:true,supporting:[]});
  }
 }
 involvement.sort(compare);
 // The owner object was used only to compute chronology. Returned presentation
 // records never retain the rest of the Tracking note.
 for(const row of all)delete row.ownerNote;
 return {status,statusDate,storedStatus,statusConflict:states.length>1,statusDiscrepancy:states.length===1&&statuses.has(storedStatus)&&storedStatus!==status,objective,discoveries,rewards:{promised:promised.primary,received:received.primary,olderPromised:promised.older,olderReceived:received.older},activity,involvement,warnings:[...new Set(warnings)]};
}
