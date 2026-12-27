import sanitizeHtml from 'sanitize-html';
import {array,record,type Metadata,type Note,type ProjectedNote} from '../core/model.js';
import {linkTarget,dateKey} from '../core/chronology.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const present=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0);
const lower=(v:unknown)=>String(v??'').trim().toLowerCase();
const norm=(v:string)=>v.replace(/\.md$/i,'').toLowerCase();
const labels:Record<string,string>={key_events:'Key events and scenes',quests:'Quest progress',decisions:'Decisions',continuity:'Continuity threads',npcs:'Relationship developments',faction_movements:'Faction movements',mysteries:'Mysteries and open questions',arcs:'Character arcs',items:'Item changes',world_changes:'World changes',locations:'Locations',handoff:'Outstanding handoffs'};
const reports=new Set(['key_events','faction_movements','world_changes','locations']);
const embeds=new Set(['quests','decisions','continuity','npcs','mysteries','arcs','items','handoff']);
type LedgerRow={field:string;r:Metadata};
type Value=(v:unknown)=>Promise<string>;
const empty=(message:string)=>'<p class="journal-empty">'+message+'</p>';
const textTitle=(v:unknown,fallback:string)=>typeof v==='string'&&v.trim()?v:fallback;
const plainTitle=(v:string)=>sanitizeHtml(v,{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
const fieldLabels:Record<string,string>={related_event:'Linked event',related_events:'Linked events',related_quests:'Related quests',related_pcs:'Related PCs',related_npcs:'Related NPCs',related_factions:'Related factions',related_locations:'Related locations',source_locator:'Recorded source locator',relationship_change:'Relationship change',relationship_status:'Relationship status',participants:'Explicit participants',status:'Status',role:'Recorded role / mention',development:'Recorded development',appearance:'Recorded appearance',notes:'Notes',session_summary:'Recorded account',details:'Details',current_state:'Recorded current state',prior_state:'Prior state',interpretation:'Recorded interpretation',next_step:'Next step',interaction:'Interaction',relationship_description:'Relationship description',summary:'Recorded summary',update:'Recorded progress',from_holder:'From',to_holder:'To',recipient_scope:'Recipient scope',record_scope:'Record scope',title:'Title'};
const human=(k:string)=>fieldLabels[k]??k.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase());
const common=['related_event','related_events','related_quests','related_pcs','related_npcs','related_factions','related_locations','location'];
const fields:Record<string,string[]>={
 timeline_beats:['summary','scene_type','participants','outcome',...common],
 quest_progress:['update','quest','status','change','completed_steps','open_objectives','blockers',...common],
 decisions:['decision','decision_makers','immediate_outcome','later_consequence','status','follow_up',...common],
 continuity_threads:['development','category','status','change','origin','prior_state','next_step',...common],
 tracking_handoff:['summary','status','related_quests'],
 npc_relationships:['npc','target','perspective','interaction','interactions','relationship_status','relationship_change','relationship_description','relationship','status','change','current_state','prior_state','observed_response','interpretation','follow_up','outcome','notes','evidence',...common],
 entity_details:['entity','participant','target','interaction','text','relationship_status','relationship_change','relationship_description','relationship','status','change','prior_state','current_state','observed_response','follow_up','interpretation','evidence',...common],
 entity_activity:['entity','summary','activity_kind','category','change','current_state','entities',...common],
 session_entity_mentions:['entity','role','appearance','category','related_events'],
 mystery_tracker:['question','status','clues','leads','theories','confirmed_answer','related_people','related_quests','related_events'],
 character_arcs:['character','development','status','change','known_goal','prior_state','interpretation','next_step','evidence','relationships','related_quests','related_sessions'],
 inventory_log:['item','action','certainty','quantity','from_holder','to_holder','recipient_scope','custody','perspective','details','notes','session_summary',...common],
 session_location_descriptions:['location','description']
};
const normalizedRef=(v:unknown)=>norm(linkTarget(v));
/** Dated, source-neutral projection of the known private DM report blocks.
 * Never infer reciprocal relationships, attendance, visits or item custody.
 * A duplicate marker suppresses an account only when its referenced source is eligible.
 */
export async function renderDmBlock(name:string,params:Map<string,string>,note:ProjectedNote,owner:Note,value:Value,warning:(code:string)=>void):Promise<string>{
 const section=params.get(name==='session-report'?'section':'view')??'';
 const valid=name==='session-report'?reports.has(section)&&[...params.keys()].every(k=>k==='section'||k==='source'):name==='session-embed'&&embeds.has(section)&&[...params.keys()].every(k=>['view','collapsed','source',...(section==='continuity'?['handoff']:[])].includes(k))&&[undefined,'true','false'].includes(params.get('collapsed'))&&(section!=='continuity'||[undefined,'false'].includes(params.get('handoff')));
 if(!valid){warning('CORE_DM_BLOCK_UNSUPPORTED');return empty('Unsupported DM summary block; source not evaluated.');}
 const date=dateKey(note.data.session_date);
 const expected='1-Campaigns/'+note.data.campaign+'/1 - Session Summaries/'+date+'/'+note.data.campaign+' '+date+' Session Tracking.md';
 const target=(v:unknown)=>typeof v==='string'&&!linkTarget(v.replace(/^["']|["']$/g,'')).includes('#')&&norm(linkTarget(v.replace(/^["']|["']$/g,'')))===norm(expected);
 const wrap=(inner:string)=>'<section class="dm-ledger" aria-label="'+labels[section]+'"><h3>'+labels[section]+'</h3>'+inner+'</section>';
 if(!date||owner.path!==expected||owner.data.session_date!==date||owner.data.campaign!==note.data.campaign||!target(note.data.session_tracking_note)||(params.has('source')&&!target(params.get('source')))){
  warning('CORE_DM_OWNER_MISMATCH');return wrap(empty('Tracking identity does not match this session; records withheld.'));
 }
 const rows=(field:string):LedgerRow[]=>{
  const all=array(owner.data[field]).filter(record),counts=new Map<string,number>();
  for(const r of all)if(typeof r.id==='string'&&r.id.trim())counts.set(r.id,(counts.get(r.id)??0)+1);
  return all.flatMap(r=>{
   if(!policy.isSessionRecord(r,date)||r.event_date&&r.event_date!==date)return [];
   if(typeof r.id==='string'&&(counts.get(r.id)??0)>1){warning('CORE_DM_DUPLICATE_RECORD');return [];}
   return [{field,r}];
  });
 };
 const scenes=rows('timeline_beats'),byScene=new Map(scenes.filter(x=>typeof x.r.id==='string').map(x=>[x.r.id,x.r]));
 const select=(field:string,predicate:(r:Metadata)=>boolean=()=>true)=>rows(field).filter(x=>predicate(x.r));
 let selected:LedgerRow[]=[];
 switch(section){
 case 'key_events':selected=[...scenes,...select('entity_activity',r=>lower(r.activity_kind)==='event'),...select('session_entity_mentions',r=>lower(r.category)==='event')];break;
 case 'quests':selected=rows('quest_progress');break;
 case 'decisions':selected=rows('decisions');break;
 case 'continuity':selected=rows('continuity_threads');break;
 case 'npcs':{
  const all=[...rows('npc_relationships'),...select('entity_details',r=>lower(r.section)==='relationship')];
  selected=all.filter(x=>!x.r.relationship_duplicate_of||!all.some(y=>y!==x&&y.r.id===x.r.relationship_duplicate_of&&!y.r.relationship_duplicate_of));break;
 }
 case 'faction_movements':selected=[...select('entity_activity',r=>['faction activity','faction activity detail'].includes(lower(r.activity_kind))),...select('session_entity_mentions',r=>lower(r.category)==='faction')];break;
 case 'mysteries':selected=rows('mystery_tracker');break;
 case 'arcs':selected=rows('character_arcs');break;
 case 'items':selected=rows('inventory_log');break;
 case 'world_changes':selected=select('entity_activity',r=>lower(r.activity_kind)==='world change');break;
 case 'locations':selected=[...select('session_entity_mentions',r=>lower(r.category)==='location'),...rows('session_location_descriptions')];break;
 case 'handoff':selected=select('tracking_handoff',r=>!['closed','resolved','completed','cancelled','canceled'].includes(lower(r.status)));break;
 }
 const cleanNested=(v:unknown):unknown=>{
  if(Array.isArray(v))return v.filter(x=>!record(x)||policy.isSessionRecord(x,date)&&(!x.event_date||x.event_date===date)).map(cleanNested);
  if(record(v)){
   if(!policy.isSessionRecord(v,date)||v.event_date&&v.event_date!==date)return undefined;
   return Object.fromEntries(Object.entries(v).filter(([k])=>!['id','source_basis','review_status','record_scope','source_sha256','source_entity_note','source_locator','transcript_reference','beat_id','beat_ids','visibility','private','dm_only'].includes(k)).map(([k,x])=>[k,cleanNested(x)]).filter(([,x])=>present(x)));
  }
  return v;
 };
 const fact=async(label:string,v:unknown)=>present(v)?'<div><strong>'+esc(label)+':</strong> '+await value(cleanNested(v))+'</div>':'';
 const threads=rows('continuity_threads');
 const title=async(x:LedgerRow)=>{
  const r=x.r;
  if(x.field==='entity_details'&&present(r.entity)&&present(r.participant??r.target))return (await value(r.entity))+' → '+await value(r.participant??r.target);
  if(x.field==='tracking_handoff'&&r.thread_id){const hits=threads.filter(t=>t.r.id===r.thread_id);if(hits.length===1&&present(hits[0].r.title))return value(hits[0].r.title);}
  const v=r.title??r.quest??r.item??r.npc??r.character??r.entity??r.location??r.question;
  return present(v)?value(v):'Recorded entry';
 };
 const card=async(x:LedgerRow,i:number)=>{
  const r=x.r;
  const sourceLabel=x.field==='timeline_beats'?'Scene':x.field==='session_entity_mentions'?'Mention / reference':x.field==='session_location_descriptions'?'Location description':x.field==='entity_activity'?'Recorded activity':x.field==='entity_details'?'Directional relationship':x.field==='npc_relationships'?'NPC interaction / relationship':'Recorded entry';
  const heading=plainTitle(await title(x))||sourceLabel;
  const bodyParts:string[]=[];
  // Keep the recorded narrative readable in a closed card; expansion is
  // for supporting context, not a duplicate of the same summary.
  const briefKeys:Record<string,string[]>={timeline_beats:['summary'],quest_progress:['update'],decisions:['decision'],continuity_threads:['development'],npc_relationships:['interaction','relationship_description','current_state'],entity_details:['interaction','relationship_description','text'],entity_activity:['summary'],session_entity_mentions:['role'],mystery_tracker:['question'],character_arcs:['development'],inventory_log:['session_summary','details','notes','custody'],session_location_descriptions:['description'],tracking_handoff:['summary']};
  const briefKey=(briefKeys[x.field]??[]).find(k=>typeof r[k]==='string'&&String(r[k]).trim());
  const brief=briefKey?String(r[briefKey]):'';
  const briefHtml=brief&&plainTitle(await value(brief))!==heading?await value(brief):'';
  const seen=new Set<string>(briefKey?[JSON.stringify(r[briefKey])]:[]);
  for(const k of [...new Set(fields[x.field]??[])]){
   if(!present(r[k])||k===briefKey)continue;
   const fingerprint=JSON.stringify(r[k]);
   // Keep exact distinct narrative fields; do not duplicate identical narrative aliases.
   if(['summary','details','notes','session_summary','text','interaction','relationship_description'].includes(k)&&seen.has(fingerprint))continue;
   seen.add(fingerprint);bodyParts.push(await fact(human(k),r[k]));
  }
  const sceneIds=[...new Set([...array(r.beat_id),...array(r.beat_ids)].filter(x=>typeof x==='string'))],linked=sceneIds.map(id=>byScene.get(id)).filter(Boolean);
  if(linked.length&&x.field!=='timeline_beats')bodyParts.push(await fact('Explicitly linked scenes',linked.map(s=>s!.title??s!.id)));
  if(x.field==='tracking_handoff'&&r.thread_id){const hits=threads.filter(t=>t.r.id===r.thread_id);if(hits.length===1){bodyParts.push(await fact('Related continuity thread',hits[0].r.title));bodyParts.push(await fact('Recorded thread state',hits[0].r.status));}else bodyParts.push('<p class="journal-empty">Related continuity thread unresolved.</p>');}
  const lines=/(?:#|:)(L\d+(?:-L?\d+)?)$/i.exec(String(r.transcript_reference??''));
  if(lines)bodyParts.push('<p class="journal-quote-context">Recorded transcript reference: '+esc(lines[1])+'</p>');
  return '<details class="session-entry dm-record"'+(params.get('collapsed')==='false'?' open':'')+'><summary><span class="session-entry-step">'+String(i+1).padStart(2,'0')+'</span><span class="session-entry-title">'+heading+(briefHtml?'<span class="dm-record-preview">'+briefHtml+'</span>':'')+'</span><span class="dm-record-label">'+esc(sourceLabel)+'</span></summary><div class="session-entry-inner">'+bodyParts.join('')+'</div></details>';
 };
 // Location visits derive only from scene-level location references; mentions and
 // descriptions are distinct recorded accounts, never a promoted visit.
 let prefix='';
 if(section==='locations'){
  const groups=new Map<string,{ref:unknown;scenes:Metadata[]}>();
  for(const x of scenes)for(const ref of array(x.r.location).filter(v=>typeof v==='string'&&v.trim())){
   const key=normalizedRef(ref);const g=groups.get(key)??{ref,scenes:[]};g.scenes.push(x.r);groups.set(key,g);
  }
  if(groups.size){
   prefix='<div class="dm-locations"><strong>Explicit scene locations</strong>';
   for(const g of groups.values())prefix+='<div class="entity-field">'+await value(g.ref)+await fact('Recorded scenes',g.scenes.map(s=>s.title))+'</div>';
   prefix+='</div>';
  }
 }
 if(!selected.length)return wrap(prefix+empty('No matching dated records in this session.'));
 const groupKey=(x:LedgerRow):unknown=>section==='arcs'?x.r.character??'Unattributed character':section==='faction_movements'?x.r.entity??'Unattributed faction':section==='locations'?x.r.entity??x.r.location??'Unattributed location':section==='npcs'?x.r.npc??x.r.entity??'Unattributed relationship':undefined;
 let cards='';
 if(section==='key_events'){
  const eventRows=selected.filter(x=>x.field==='entity_activity'&&lower(x.r.activity_kind)==='event');
  const groups=new Map<string,{title:unknown;entries:LedgerRow[]}>();
  const remainder:LedgerRow[]=[];
  for(const x of eventRows){const k=normalizedRef(x.r.entity);if(!k){remainder.push(x);continue;}const g=groups.get(k)??{title:x.r.entity,entries:[]};g.entries.push(x);groups.set(k,g);}
  for(const x of selected.filter(x=>!eventRows.includes(x))){
   const candidateKeys=x.field==='timeline_beats'?[...new Set([...array(x.r.related_event),...array(x.r.related_events)].map(normalizedRef).filter(k=>groups.has(k)))]:x.field==='session_entity_mentions'?[normalizedRef(x.r.entity)].filter(k=>groups.has(k)):[];
   if(x.field==='timeline_beats'&&!candidateKeys.length){for(const [k,g] of groups)if(g.entries.some(e=>[...array(e.r.beat_id),...array(e.r.beat_ids)].map(String).includes(String(x.r.id))))candidateKeys.push(k);}
   if(candidateKeys.length===1)groups.get(candidateKeys[0])!.entries.push(x);else remainder.push(x);
  }
  for(const g of groups.values())cards+='<details class="session-entry dm-record-group" open><summary><span class="session-entry-title">'+(plainTitle(await value(g.title))||'Recorded event')+'</span><span class="dm-record-label">'+g.entries.length+' records</span></summary><div class="session-entry-inner">'+(await Promise.all(g.entries.map(card))).join('')+'</div></details>';
  cards+=(await Promise.all(remainder.map(card))).join('');
 }else if(['arcs','faction_movements','locations','npcs'].includes(section)){
  const groups=new Map<string,{title:unknown;entries:LedgerRow[]}>();
  for(const x of selected){const key=groupKey(x);const group=groups.get(normalizedRef(key))??{title:key,entries:[]};group.entries.push(x);groups.set(normalizedRef(key),group);}
  for(const g of groups.values()){
   const rendered=plainTitle(await value(g.title))||'Recorded group';
   const children=(await Promise.all(g.entries.map(card))).join('');
   cards+='<details class="session-entry dm-record-group" open><summary><span class="session-entry-title">'+rendered+'</span><span class="dm-record-label">'+g.entries.length+' records</span></summary><div class="session-entry-inner">'+children+'</div></details>';
  }
 }else cards=(await Promise.all(selected.map(card))).join('');
 return wrap(prefix+'<p class="dm-ledger-count">'+selected.length+' dated records</p><div class="session-entry-list">'+cards+'</div>');
}
