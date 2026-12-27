import {array,record,type Metadata,type Note,type ProjectedNote} from './model.js';
import {basename,dateKey} from './chronology.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

export const sessionText=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(?:none|unknown)\]?$|^[-–]$/i.test(v.trim());
const lower=(v:unknown)=>String(v??'').trim().toLowerCase();
const own=(d:Metadata,k:string)=>Object.hasOwn(d,k);
const key=(v:string)=>v.replace(/\.md$/i,'').toLowerCase();
const campaignPath=(c:string)=>'1-Campaigns/'+c+'/';
const hidden=(r:Metadata)=>policy.isHidden(r)||lower(r.visibility)==='hidden'||record(r.wiki)&&lower(r.wiki.visibility)==='hidden';
const id=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?String(v):sessionText(v)&&v===v.trim()?v:undefined;
const target=(v:unknown)=>typeof v==='string'?v.match(/^\[\[([^\[\]|#\r\n]+)(?:\|[^\[\]#|\r\n]+)?\]\]$/)?.[1]:undefined;
const stableDate=(v:unknown)=>typeof v==='string'&&dateKey(v)===v?v:undefined;
const typesByField:Record<string,string[]>={pcs_present:['player','pc'],pcs_absent:['player','pc'],npcs:['npc'],quests:['quest'],events:['event'],locations:['location'],factions:['faction'],items:['item']};
const canonicalOwner=(c:string,d:string)=>campaignPath(c)+'1 - Session Summaries/'+d+'/'+c+' '+d+' Session Tracking.md';
const canonicalSummary=(c:string,d:string,t='sessionsummary')=>canonicalOwner(c,d).replace(' Session Tracking.md',t==='longsummary'?' Long Summary.md':' Session Summary.md');
const isOwner=(n:Note,c:string,d:string)=>n.path===canonicalOwner(c,d)&&n.data.type==='sessiontracking'&&n.data.campaign===c&&n.data.session_date===d&&[undefined,1].includes(n.data.note_schema_version as number|undefined)&&!hidden(n.data);
export function sessionEligible(r:unknown,date:string):r is Metadata{return record(r)&&!hidden(r)&&policy.isSessionRecord(r,date)&&(!own(r,'event_date')||r.event_date===date);}
export function sessionRows(d:Metadata,field:string,date:string):Metadata[]{
 const raw=d[field];if(!Array.isArray(raw)||raw.length>4096)return [];
 const counts=new Map<string,number>();
 for(const r of raw){const k=record(r)?id(r.id):undefined;if(k)counts.set(k,(counts.get(k)||0)+1);}
 return raw.filter((r):r is Metadata=>sessionEligible(r,date)&&!!id(r.id)&&counts.get(id(r.id)!)===1);
}
const publicNote=(n:ProjectedNote)=>!hidden(n.data);
export function sessionResolver(campaign:string,visible:ProjectedNote[],paths:string[]=visible.map(n=>n.path)){
 const known=visible.filter(n=>n.data.campaign===campaign&&n.path.startsWith(campaignPath(campaign)));
 const candidates=paths.filter(p=>p.startsWith(campaignPath(campaign))&&p.endsWith('.md'));
 return (ref:unknown,types?:string[]):ProjectedNote|undefined=>{
  const v=target(ref);if(!v||v!==v.trim()||v.includes('\\')||v.split('/').includes('..'))return;
  let matches=known.filter(n=>key(v)===key(v.includes('/')?n.path:basename(n.path)));
  const exactPaths=candidates.filter(p=>key(v)===key(v.includes('/')?p:basename(p))&&(v.includes('/')||p.split('/').length===4));
  if(exactPaths.length&&(exactPaths.length!==1||matches.length!==1||matches[0].path!==exactPaths[0]))return;
  if(!matches.length&&!v.includes('/')&&!exactPaths.length)matches=known.filter(n=>[...array(n.data.aliases),...array(n.data.alias),n.data.name,n.data.title].filter(sessionText).some(x=>key(x)===key(v)));
  if(matches.length!==1||!publicNote(matches[0]))return;
  const t=String(matches[0].data.type??(matches[0].data.icon_type==='party'?'party':'')).toLowerCase();
  if(types&&!types.includes(t))return;
  return matches[0];
 };
}
type Resolver=ReturnType<typeof sessionResolver>;
export interface SessionReportRow {kind:string;raw:Metadata;name?:string;summary:string;badge?:string;related?:Metadata[]}
export interface HandoffRow {key:string;id:string;type:string;date:string;origin:string;addressedDate:string;title:string;detail:string;status:string;closed:boolean;objectives:string[];thread?:string;editable?:boolean}
export interface HandoffProjection {outstanding:HandoffRow[];addressed:HandoffRow[];resolved:HandoffRow[];partial:boolean}
export interface SessionProjection {
 note:ProjectedNote;owner:Note;date:string;campaign:string;resolve:Resolver;
 lists:Record<string,unknown[]|undefined>;scenes:Metadata[];highlights:Metadata[];spotlights:Metadata[];mysteries:Metadata[];handoff:Metadata[];
 reports:Record<string,SessionReportRow[]>;prior:HandoffProjection;visible:ProjectedNote[];
}
const valid=(r:Metadata,k:string)=>sessionText(r[k]);
const refsOf=(r:Metadata)=>[...array(r.beat_ids),...array(r.beat_id)].map(id).filter((x):x is string=>!!x);
const refsFields:Record<string,string[]>={participants:['pcs_present','npcs'],decision_makers:['pcs_present','npcs','factions'],related_people:['pcs_present','npcs','pcs_absent'],related_pcs:['pcs_present','pcs_absent'],related_npcs:['npcs'],related_factions:['factions'],related_quests:['quests'],related_quest:['quests'],related_events:['events'],related_event:['events'],related_locations:['locations'],related_items:['items'],location:['locations'],quote_speaker:['pcs_present','npcs'],character:['pcs_present'],actor:['pcs_present','npcs'],entity:Object.keys(typesByField)};
export function sessionTranscript(v:unknown,campaign:string,date:string){
 if(typeof v!=='string')return;
 const m=/^(.+?)(?:\.md)?[:#](L\d+(?:-L?\d+)?(?:\s*;\s*L\d+(?:-L?\d+)?)*)$/i.exec(v.trim().replace(/^\[\[|\]\]$/g,''));
 const name=campaign+' '+date+' Final Transcript',full=campaignPath(campaign)+'1 - Session Summaries/'+date+'/Transcript/'+name;
 if(!m||![name,full].includes(m[1]))return;
 const ranges=[...m[2].matchAll(/L(\d+)(?:-L?(\d+))?/gi)].map(x=>[Number(x[1]),Number(x[2]??x[1])]);
 if(!ranges.length||ranges.some(([a,b])=>!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a))return;
 return name+' · Lines '+ranges.map(([a,b])=>a===b?String(a):a+'-'+b).join('; ');
}
function safeNested(r:Metadata,date:string,refsOK:(r:Metadata)=>boolean){
 const out={...r};for(const n of ['clues','interesting_moments','quotes','evidence','next_steps'])if(Array.isArray(r[n]))out[n]=array(r[n]).filter(x=>sessionText(x)||sessionEligible(x,date)&&refsOK(x));
 return out;
}
export function projectSessionNative(note:ProjectedNote,owner:Note,owners:Note[],visible:ProjectedNote[],paths:string[]=visible.map(n=>n.path)):SessionProjection|undefined{
 const c=String(note.data.campaign??''),date=stableDate(note.data.session_date),type=String(note.data.type);
 if(!c||/[\\/]/.test(c)||!date||!['sessionsummary','longsummary'].includes(type)||note.path!==canonicalSummary(c,date,type)||!isOwner(owner,c,date)||hidden(note.data))return;
 const source=target(note.data.session_tracking_note);
 // Schema 2 may omit the owner link at the exact canonical receiver; an
 // explicit alternate, invalid or mismatched source never falls back.
 if(own(note.data,'session_tracking_note')?(!source||key(source)!==key(owner.path)):note.data.note_schema_version!==2)return;
 if(![undefined,1,2].includes(note.data.note_schema_version as number|undefined))return;
 const resolve=sessionResolver(c,visible,paths),m=owner.data,rows=(k:string)=>sessionRows(m,k,date);
 const legacy=note.data.note_schema_version!==2;
 // Older notes may store a literal item without a corresponding item note,
 // including legacy wikilink syntax. Never turn a private/ambiguous/wrong-type
 // target into a plain label or infer a different target.
 const literal=(v:unknown):string|undefined=>{
  if(!sessionText(v))return;
  if(!/[<>\[\]]/.test(v))return v;
  if(!legacy)return;
  const raw=target(v);if(!raw||raw.includes('/')||raw.includes('\\')||raw.includes('..'))return;
  if(paths.some(p=>p.startsWith(campaignPath(c))&&key(basename(p))===key(raw))||visible.some(n=>n.data.campaign===c&&[n.title,n.data.name,n.data.title,...array(n.data.aliases),...array(n.data.alias)].filter(sessionText).some(a=>key(a)===key(raw))))return;
  return raw;
 };
 const typed=(v:unknown,t:string[])=>!!resolve(v,t);
 const name=(v:unknown,t:string[])=>resolve(v,t)?.path;
 const lists:Record<string,unknown[]|undefined>={};
 for(const [k,t] of Object.entries(typesByField)){
  let raw=own(note.data,k)?note.data[k]:m[k];
  // An explicit historical "None" means no recorded absences; null remains
  // unknown and does not erase an independently recorded present roster.
  if(legacy&&k==='pcs_absent'&&Array.isArray(raw)&&raw.length===1&&typeof raw[0]==='string'&&/^\[?none\]?$/i.test(raw[0].trim()))raw=[];
  if(!Array.isArray(raw)||raw.some(v=>!typed(v,t)))continue;
  const ids=raw.map(v=>name(v,t));
  if(new Set(ids).size===ids.length)lists[k]=raw;
 }
 const present=lists.pcs_present,absent=lists.pcs_absent,absenceRaw=own(note.data,'pcs_absent')?note.data.pcs_absent:m.pcs_absent;
 if(!present||(!absent&&(!legacy||absenceRaw!=null))||present.some(v=>absent?.some(a=>name(v,typesByField.pcs_present)===name(a,typesByField.pcs_absent)))){delete lists.pcs_present;delete lists.pcs_absent;}
 const refListed=(v:unknown,keys:string[])=>keys.some(k=>{const p=resolve(v,typesByField[k]);return !!p&&lists[k]?.some(x=>resolve(x,typesByField[k])?.path===p.path);});
 const refsOK=(r:Metadata)=>Object.entries(refsFields).every(([k,fields])=>r[k]==null||r[k]===''||array(r[k]).every(v=>refListed(v,fields)));
 const acceptedScenes=rows('timeline_beats').filter(r=>valid(r,'title')&&valid(r,'summary'));
 // A schema-2 scene is an explicit typed session record, not attendance.
 // Keep only verified roster references for schema 2.
 // Unresolved historical references (e.g. a familiar without a public page)
 // do not invalidate an explicitly recorded scene or highlight. Only resolved
 // typed links appear in metadata; the existing safe prose renderer still
 // handles unavailable references without inventing an identity.
 const rowRefsOK=(r:Metadata)=>legacy||refsOK(r);
 const scenes=acceptedScenes.filter(rowRefsOK);
 const highlights=rows('highlights').filter(r=>valid(r,'title')&&valid(r,'summary')&&rowRefsOK(r)).map(r=>safeNested(r,date,rowRefsOK));
 const spotlightRows=rows('player_spotlights').filter(r=>typed(r.character,['pc','player'])&&refListed(r.character,['pcs_present'])&&rowRefsOK(r)&&valid(r,'first_person_summary'));
 const spotlights=spotlightRows.filter(r=>spotlightRows.filter(q=>name(q.character,['pc','player'])===name(r.character,['pc','player'])).length===1).map(r=>safeNested(r,date,rowRefsOK));
 const reports:Record<string,SessionReportRow[]>={};
 const rrow=(kind:string,raw:Metadata,summary:string,who?:unknown,badge?:string,related?:Metadata[]):SessionReportRow=>({kind,raw,summary,...(sessionText(who)?{name:who}:{}),...(badge?{badge}:{}),...(related?.length?{related}:{})});
 const mentions=(category:string,t:string[])=>rows('session_entity_mentions').filter(r=>r.category===category&&valid(r,'role')&&(typed(r.entity,t)||category==='npc'&&!r.entity&&sessionText(r.label)&&!/[<>\[\]]/.test(r.label)||legacy&&['npc','item'].includes(category)&&!!literal(r.entity)));
 const unique=(a:Metadata[],field:string,t:string[])=>{const seen=new Set<string>();return a.filter(r=>{const p=name(r[field],t)??String(r[field]??r.label??'');if(!p||seen.has(p))return false;seen.add(p);return true;});};
 const npcTypes=['npc'];const roster=mentions('npc',npcTypes);const allRels=rows('npc_relationships').filter(r=>typed(r.npc,npcTypes)&&[r.interaction,r.current_state,r.title].some(sessionText));const rels=unique(allRels,'npc',npcTypes);
 const npcRows=(rosterFirst:boolean)=>{const seen=new Set<string>(),out:SessionReportRow[]=[];
  for(const r of rels){const p=name(r.npc,npcTypes)!;seen.add(p);const match=roster.find(q=>name(q.entity,npcTypes)===p);const brief=(rosterFirst&&match?.role||[r.interaction,r.current_state,r.relationship_description,r.relationship,r.nature,r.title].find(sessionText)) as string;out.push(rrow('npc',r,brief,r.npc,undefined,legacy?allRels.filter(q=>q!==r&&name(q.npc,npcTypes)===p):undefined));}
  for(const r of unique(roster,'entity',npcTypes)){const p=name(r.entity,npcTypes)??literal(r.entity)??String(r.label);if(seen.has(p))continue;seen.add(p);out.push(rrow('mention',r,String(r.role),(typed(r.entity,npcTypes)?r.entity:literal(r.entity)??r.label),lower(r.appearance)==='mentioned'?'mentioned':undefined));}
  return out;};
 reports.mentions=npcRows(true);reports.npc_interactions=npcRows(false);
 const locSeen=new Set<string>(),locBeats=acceptedScenes.filter(r=>typed(r.location,['location']));
 reports.locations=unique(mentions('location',['location']),'entity',['location']).map(r=>{const p=name(r.entity,['location'])!;locSeen.add(p);const linked=locBeats.filter(b=>name(b.location,['location'])===p);const appearance=lower(r.appearance);return rrow('location',r,String(r.role),r.entity,appearance==='visited'||linked.length?'visited':'mentioned',linked);});
 if(legacy)for(const r of rows('session_location_descriptions').filter(r=>typed(r.location,['location'])&&valid(r,'description'))){const p=name(r.location,['location'])!;if(locSeen.has(p))continue;locSeen.add(p);const linked=locBeats.filter(b=>name(b.location,['location'])===p);reports.locations.push(rrow('location',r,String(r.description),r.location,linked.length?'visited':'recorded',linked));}
 for(const b of locBeats){const p=name(b.location,['location'])!;if(locSeen.has(p))continue;locSeen.add(p);const linked=locBeats.filter(x=>name(x.location,['location'])===p);reports.locations.push(rrow('location',b,'Scenes: '+linked.map(x=>x.title).join('; '),b.location,'visited',linked));}
 const activities=(kind:string,t:string[])=>rows('entity_activity').filter(r=>lower(r.activity_kind)===kind&&typed(r.entity,t)&&valid(r,'summary'));
 const events=activities('event',['event']),eventSeen=new Set<string>();
 reports.long_events=[];
 for(const r of events){const p=name(r.entity,['event'])!;if(eventSeen.has(p))continue;eventSeen.add(p);reports.long_events.push(rrow('activity',r,String(r.summary),undefined,undefined,acceptedScenes.filter(b=>array(b.related_event).concat(array(b.related_events)).some(e=>name(e,['event'])===p))));}
 for(const r of mentions('event',['event'])){const p=name(r.entity,['event'])!;if(eventSeen.has(p))continue;eventSeen.add(p);reports.long_events.push(rrow('mention',r,String(r.role),r.entity,'mentioned',acceptedScenes.filter(b=>array(b.related_event).concat(array(b.related_events)).some(e=>name(e,['event'])===p))));}
 if(legacy)for(const b of acceptedScenes)for(const ref of [...array(b.related_event),...array(b.related_events)]){const p=name(ref,['event']);if(!p||eventSeen.has(p))continue;eventSeen.add(p);const linked=acceptedScenes.filter(x=>array(x.related_event).concat(array(x.related_events)).some(v=>name(v,['event'])===p));reports.long_events.push(rrow('scene',b,String(b.summary),ref,'recorded event',linked.filter(x=>x!==b)));}
 if(!reports.long_events.length)reports.long_events=acceptedScenes.map(b=>rrow('scene',b,String(b.summary),b.title,legacy?'recorded scene':undefined));
 const factions=activities('faction activity',['faction','party']),fseen=new Set<string>();reports.long_factions=[];
 for(const r of factions){const p=name(r.entity,['faction','party'])!;if(fseen.has(p))continue;fseen.add(p);reports.long_factions.push(rrow('activity',r,String(r.summary),undefined,undefined,factions.filter(x=>x!==r&&name(x.entity,['faction','party'])===p)));}
 for(const r of mentions('faction',['faction','party'])){const p=name(r.entity,['faction','party'])!;if(fseen.has(p))continue;fseen.add(p);reports.long_factions.push(rrow('mention',r,String(r.role),r.entity));}
 const quests=rows('quest_progress').filter(r=>typed(r.quest,['quest'])&&valid(r,'update'));
 reports.long_quests=quests.map(r=>rrow('quest',r,String(r.update),r.quest,String(r.change??'unknown')));
 for(const r of mentions('quest',['quest']))if(!quests.some(q=>name(q.quest,['quest'])===name(r.entity,['quest'])))reports.long_quests.push(rrow('mention',r,String(r.role),r.entity,'mentioned'));
 const inventory=rows('inventory_log').filter(r=>sessionText(r.item)&&(typed(r.item,['item'])||!!literal(r.item))&&sessionText(r.action??r.change));
 const itemBrief=(r:Metadata)=>[r.session_summary,r.details,r.notes,r.custody,r.title].find(sessionText)??'';
 reports.items=inventory.map(r=>rrow('item',r,itemBrief(r),typed(r.item,['item'])?r.item:literal(r.item),String(r.action??r.change)));
 for(const r of mentions('item',['item'])){
  const resolved=name(r.entity,['item']),text=literal(r.entity);
  if(!inventory.some(q=>resolved?name(q.item,['item'])===resolved:!!text&&literal(q.item)===text))reports.items.push(rrow('mention',r,String(r.role),resolved?r.entity:text,'mentioned'));
 }
 const discoveries=rows('session_discoveries').filter(r=>valid(r,'text'));reports.discoveries=discoveries.map(r=>rrow('discovery',r,String(r.text)));
 const decisions=rows('decisions').filter(r=>valid(r,'title')&&valid(r,'decision')&&rowRefsOK(r));
 const mysteries=rows('mystery_tracker').filter(r=>valid(r,'title')&&valid(r,'question')&&rowRefsOK(r)).map(r=>safeNested(r,date,rowRefsOK));
 reports.decisions=decisions.map(r=>rrow('decision',r,String(r.decision),r.title,String(r.status??'unknown')));
 reports.mysteries=mysteries.map(r=>rrow('mystery',r,String(r.question),r.title,String(r.status??'unknown')));
 if(!reports.discoveries.length)for(const r of mysteries)for(const x of array(r.clues)){const text=record(x)?x.text:x;if(sessionText(text))reports.discoveries.push(rrow('clue',record(x)?x:r,text));}
 const actions=activities('pc activity',['pc','player']),arcs=rows('character_arcs').filter(r=>typed(r.character,['pc','player'])&&valid(r,'development'));
 reports.player_actions=actions.length?(legacy?unique(actions,'entity',['pc','player']):actions).map(r=>rrow('activity',r,String(r.summary),undefined,undefined,[...(legacy?actions.filter(a=>a!==r&&name(a.entity,['pc','player'])===name(r.entity,['pc','player'])):[]),...arcs.filter(a=>name(a.character,['pc','player'])===name(r.entity,['pc','player']))])):arcs.map(r=>rrow('arc',r,String(r.development),r.character));
 for(const r of mentions('pc',['pc','player']))if(!actions.some(a=>name(a.entity,['pc','player'])===name(r.entity,['pc','player']))&&!arcs.some(a=>name(a.character,['pc','player'])===name(r.entity,['pc','player'])))reports.player_actions.push(rrow('mention',r,String(r.role),r.entity,'mentioned'));
 const handoff=rows('tracking_handoff').filter(r=>valid(r,'summary')&&rowRefsOK(r));
 const prior=projectCampaignHandoff(c,date,owners,visible,paths);
 return {note,owner,campaign:c,date,resolve,lists,scenes,highlights,spotlights,mysteries,handoff,reports,prior,visible};
}
/** Adapt the native campaign handoff rollup: only canonical dated, unique
 * identities and explicit typed references can change previous state. */
export function projectCampaignHandoff(campaign:string,cutoff:string,owners:Note[],visible:ProjectedNote[],paths:string[]=visible.map(n=>n.path)):HandoffProjection{
 const resolve=sessionResolver(campaign,visible,paths),latest=new Map<string,HandoffRow>(),first=new Map<string,string>(),blocked=new Set<string>();
 let partial=false;
 const text=(v:unknown):v is string=>sessionText(v)&&!v.trim().startsWith('<');
 const kinds={Mystery:'mystery_tracker',Continuity:'continuity_threads',Decision:'decisions',Task:'tracking_handoff',Quest:'quest_progress',Arc:'character_arcs'};
 const types:Record<string,string[]>={related_people:['player','pc','npc'],decision_makers:['player','pc','npc'],related_quests:['quest'],related_quest:['quest'],related_events:['event'],related_event:['event'],related_pcs:['player','pc'],related_npcs:['npc'],related_items:['item'],related_locations:['location'],related_factions:['faction']};
 const statuses:Record<string,string[]>={Mystery:['open','partial','answered','disproven','unknown'],Continuity:['open','resolved','unknown'],Decision:['pending','resolved','disproven','unknown'],Task:['open','closed','unknown'],Quest:['active','completed','on_hold','failed','abandoned','unknown'],Arc:['active','ongoing','resolved','unknown']};
 const closedSet:Record<string,string[]>={Mystery:['answered','disproven'],Continuity:['resolved'],Decision:['resolved','disproven'],Task:['closed'],Quest:['completed','failed','abandoned'],Arc:['resolved']};
 const days=[...new Set([...owners.filter(o=>o.data.campaign===campaign&&stableDate(o.data.session_date)&&String(o.data.session_date)<=cutoff).map(o=>String(o.data.session_date)),...paths.flatMap(p=>{const d=p.split('/')[3];return stableDate(d)&&d<=cutoff&&p===canonicalOwner(campaign,d)?[d]:[];})])].sort();
 if(!days.includes(cutoff))partial=true;
 for(const day of days){
  const candidates=owners.filter(o=>o.data.campaign===campaign&&o.data.session_date===day);
  if(candidates.length!==1||!isOwner(candidates[0],campaign,day)){partial=true;continue;}
  const fm=candidates[0].data;
  for(const [type,collection] of Object.entries(kinds)){
   const stored=collection==='decisions'&&!own(fm,collection)&&own(fm,'decision_log')?'decision_log':collection,rows=fm[stored];
   if(rows==null)continue;if(!Array.isArray(rows)||rows.length>4096){partial=true;continue;}
   const counts=new Map<string,number>(),keys=new Map<Metadata,{key:string}>();
   for(const r of rows){
    if(!record(r)||!text(r.id)||r.id!==r.id.trim()||['undated_legacy_snapshot','legacy_cumulative_baseline','current_status_snapshot'].includes(lower(r.record_scope)))continue;
    const t=type==='Quest'?resolve(r.quest,['quest']):type==='Arc'&&(text(r.next_step)||['resolved','completed'].includes(lower(r.status??r.change))||[...latest.values()].some(x=>x.type==='Arc'&&x.id===r.id))?resolve(r.character,['player','pc']):undefined;
    if(type==='Arc'&&!t)continue;if(type==='Quest'&&!t){partial=true;continue;}
    const k=JSON.stringify([collection,type==='Quest'?t!.path:type==='Arc'?[t!.path,r.id]:r.id]);keys.set(r,{key:k});counts.set(k,(counts.get(k)||0)+1);
   }
   for(const [r,{key:k}] of keys){
    if(counts.get(k)!==1||!sessionEligible(r,day)||r.certainty!=null&&r.certainty!=='confirmed'){partial=true;blocked.add(k);latest.delete(k);continue;}
    const previous=latest.get(k);if(previous&&type!=='Quest'&&/^(?:[HMDAQT]|THREAD)[-_]?\d+$/i.test(String(r.id))&&previous.title!==(type==='Task'?r.summary:r.title)){partial=true;blocked.add(k);latest.delete(k);continue;}
    let status=lower(r.status??'unknown').replace(/[ -]/g,'_'),change=lower(r.change);if(!statuses[type].includes(status))status='unknown';
    let closed=closedSet[type].includes(status);
    if(type==='Mystery'&&status==='answered'&&!text(r.confirmed_answer)){closed=false;status='unknown';}
    if(type==='Quest'||type==='Arc'){
     const end=type==='Quest'?['completed','failed','abandoned']:['completed','resolved'];
     if(end.includes(change)&&!closed&&status!=='unknown'||closed&&['reopened','resumed','started','advanced','setback'].includes(change)){partial=true;blocked.add(k);latest.delete(k);continue;}
     if(end.includes(change)&&status==='unknown'){closed=true;status=type==='Arc'?'resolved':change;}
    }
    let title=r.title,detail='',objectives:string[]=[];
    if(type==='Task')title=r.summary;
    else if(type==='Mystery')detail=String(closed&&status==='answered'?r.confirmed_answer??'':r.question??'');
    else if(type==='Continuity')detail=String(closed?r.development??'':text(r.next_step)?r.next_step:r.development??'');
    else if(type==='Decision')detail=String(closed&&text(r.immediate_outcome)?r.immediate_outcome:text(r.follow_up)?r.follow_up:r.decision??'');
    else if(type==='Quest'){
     title=r.quest;objectives=Array.isArray(r.open_objectives)&&r.open_objectives.every(text)?r.open_objectives:[];
     const completed=Array.isArray(r.completed_steps)&&r.completed_steps.every(text)?r.completed_steps:[];
     if(!closed&&!Array.isArray(r.open_objectives)&&previous?.objectives?.length){
      const done=new Set(completed.map(v=>v.trim())),outstanding=previous.objectives.filter(x=>!done.has(x));
      if(outstanding.length){partial=true;latest.set(k,{...previous,objectives:outstanding,detail:outstanding.join('\n'),status,closed:false,addressedDate:day,editable:false});continue;}
     }
     if(!closed&&!objectives.length){latest.delete(k);blocked.delete(k);continue;}
     detail=(closed?completed:objectives).join('\n')||String(r.update??'');
    }else{
     if(!closed&&!text(r.next_step)){if(previous&&!previous.closed){partial=true;latest.set(k,{...previous,addressedDate:day,editable:false});}continue;}
     detail=String(closed?r.development??'':r.next_step??'');
    }
    const required:Record<string,string>={Mystery:'question',Continuity:'development',Decision:'decision',Arc:'development'};
    if(!text(title)||required[type]&&!text(r[required[type]])||!Object.entries(types).every(([field,allowed])=>r[field]==null||r[field]===''||array(r[field]).every(v=>!!resolve(v,allowed)))){partial=true;blocked.add(k);latest.delete(k);continue;}
    if(!first.has(k))first.set(k,day);blocked.delete(k);
    const threadRows=type==='Task'&&text(r.thread_id)?sessionRows(fm,'continuity_threads',day).filter(t=>t.id===r.thread_id):[];
    latest.set(k,{key:k,id:String(r.id),type,date:day,origin:first.get(k)!,addressedDate:day,title,detail,status,closed,objectives,...(threadRows.length===1&&text(threadRows[0].title)?{thread:String(threadRows[0].title)}:{})});
   }
  }
 }
 const out:HandoffProjection={outstanding:[],addressed:[],resolved:[],partial};
 for(const r of latest.values()){
  if(blocked.has(r.key))continue;if(r.closed){if(r.date===cutoff)out.resolved.push(r);continue;}
  if(r.addressedDate===cutoff){if(r.type!=='Task')out.addressed.push(r);}
  else if(['Mystery','Continuity'].includes(r.type))out.outstanding.push(r);
 }
 for(const rows of [out.outstanding,out.addressed,out.resolved])rows.sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type)||a.key.localeCompare(b.key));
 return out;
}
