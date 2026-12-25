'use strict';
const policy=require('../shared/record-policy');
const domain=require('../shared/domain-presentation');
/**
 * Entity Activity Index -- pure, runtime-dependency-free engine.
 * Reads the two canonical note kinds:
 *   - sessionsummary: timeline_beats and highlights
 *   - sessiontracking: structured history (including optional entity_activity)
 * No original entity notes are ever mutated.
 */
const OWNERS = Object.freeze({
  sessionsummary: ['timeline_beats', 'highlights'],
  sessiontracking: ['entity_summary_updates', 'entity_details', 'session_entity_mentions', 'session_location_descriptions', 'timeline_beats', 'highlights', 'decisions', 'mystery_tracker', 'continuity_threads', 'tracking_handoff', 'quest_progress', 'character_arcs', 'player_spotlights', 'npc_relationships', 'inventory_log', 'entity_activity'],
});
const DISPLAY_NAMES = Object.freeze({
  entity_summary_updates: 'Narrative update', entity_details: 'Entity detail', session_entity_mentions:'Session mention',session_location_descriptions:'Location description',timeline_beats: 'Timeline scene', highlights: 'Highlight', decisions: 'Decision',
  mystery_tracker: 'Mystery', continuity_threads: 'Continuity',
  tracking_handoff: 'Follow-up', quest_progress: 'Quest progress',
  character_arcs: 'Character arc', player_spotlights:'Character spotlight',npc_relationships: 'NPC interaction',
  inventory_log: 'Item movement', entity_activity: 'Entity activity',
});
// Explicitly declared relationship fields only. Do not mine descriptions for
// stray wikilinks or confuse textual mentions with actual session involvement.
const LINK_FIELDS = Object.freeze({
  entity_summary_updates: ['entity'],
  entity_details: ['entity','related_entities'],
  session_entity_mentions: ['entity'],
  session_location_descriptions: ['location'],
  timeline_beats: ['location','participants','related_event','related_events','related_quests','related_items','related_npcs','related_factions','related_locations','related_pcs'],
  highlights: ['participants','related_event','related_events','related_quests','related_items','related_npcs','related_factions','related_locations','related_pcs'],
  decisions: ['decision_makers','related_quests','related_event','related_events','related_npcs','related_factions','related_items','related_locations','related_pcs'],
  mystery_tracker: ['related_people','related_quests','related_events','related_items','related_npcs','related_factions','related_locations'],
  continuity_threads: ['related_quests','related_events','related_people','related_npcs','related_items','related_factions','related_locations','related_pcs'],
  tracking_handoff: ['related_quests','related_events','related_npcs','related_items','related_factions','related_locations','related_pcs'],
  quest_progress: ['quest','related_quests','related_events','related_items','related_npcs','related_factions','related_locations','related_pcs'],
  character_arcs: ['character','relationships','related_quests','related_events','related_npcs','related_items','related_factions','related_locations','related_pcs'],
  player_spotlights: ['character','player','related_quests','related_events','related_npcs','related_items','related_factions','related_locations','related_pcs'],
  npc_relationships: ['npc','related_quests','related_factions','related_events','related_npcs','related_items','related_locations','related_pcs'],
  inventory_log: ['item','from_holder','to_holder','related_quests','related_event','related_events','related_factions','related_npcs','related_locations','related_pcs'],
  entity_activity: ['entity','entities','participants','location','related_quests','related_events','related_items','related_npcs','related_factions','related_locations','related_pcs'],
});
function text(v){return v == null?'':String(v).trim();}
function stripMd(s){return text(s).replace(/\.md$/i,'');}
function norm(s){return stripMd(s).replace(/\\/g,'/').toLowerCase();}
function wikilinks(value){
  const found=[];
  for(const v of Array.isArray(value)?value:[value]){
    if(typeof v!=='string')continue;
    const regex=/\[\[([^\]\n]+)\]\]/g;let m;
    while((m=regex.exec(v))!==null){const target=m[1].split('|')[0].split('#')[0].trim();if(target)found.push(target);}
  }
  return found;
}
function recordRefs(record,key){
  const fields=LINK_FIELDS[key]||[];
  const refs=[];
  for(const field of fields) if(Object.prototype.hasOwnProperty.call(record,field)) refs.push(...wikilinks(record[field]));
  return [...new Set(refs)];
}
function labelFor(r,key){
  for(const prop of ['text','title','update','development','decision','question','current_state','interaction','details','summary','description','role','current_overview','summary_update','name']){
    const value=r[prop];if(typeof value==='string'&&value.trim())return value.trim();
  }
  return key==='inventory_log' ? 'Item movement' : DISPLAY_NAMES[key];
}
function shortSummary(r,key){
  for(const prop of ['text','update','development','decision','question','interaction','details','summary','description','role','current_overview','summary_update','current_state','immediate_outcome','title']){
    const value=r[prop];if(typeof value==='string'&&value.trim())return value.trim();
  }
  return labelFor(r,key);
}
const isDate=policy.isISODate;
function noteIdentity(note){
  const fm=note.frontmatter||{};
  return {campaign:text(fm.campaign).toLowerCase(),date:fm.session_date instanceof Date && !Number.isNaN(fm.session_date.valueOf())?fm.session_date.toISOString().slice(0,10):text(fm.session_date),type:text(fm.type).toLowerCase()};
}
function buildIndex(sourceNotes){
  const warnings=[], rows=[], indexed=[],owners=new Map(),candidates=[];
  for(const note of sourceNotes||[]){
    if(!note||!note.path||!note.frontmatter||typeof note.frontmatter!=='object')continue;
    const {campaign,date,type}=noteIdentity(note);
    if(!OWNERS[type]||!campaign||!isDate(date)||policy.isHidden(note.frontmatter))continue;
    const k=`${campaign}\u0000${date}\u0000${type}`;
    if(!owners.has(k))owners.set(k,[]);owners.get(k).push(note);
    candidates.push({note,campaign,date,type,key:k});
  }
  // Session revisions, imports, and old test folders often contain copied
  // Session Summary / Tracking files with identical owner metadata. Keep the
  // one file in the canonical campaign/date folder, if exactly one exists.
  // Never select arbitrarily between multiple equally plausible sources.
  const chosenOwners=new Map(),ambiguousKeys=new Set();
  for(const [key,notes] of owners){
    if(notes.length===1){chosenOwners.set(key,notes[0]);continue;}
    const [campaign,date,type]=key.split('\u0000');
    const expectedType=type==='sessionsummary'?'Session Summary':'Session Tracking';
    const targetName=`${campaign} ${date} ${expectedType}.md`.toLowerCase();
    const winnerCandidates=notes.filter(note=>{
      const path=note.path.replace(/\\/g,'/').toLowerCase();
      const pieces=path.split('/');
      if(pieces.at(-1)!==targetName || pieces.at(-2)!==date)return false;
      const suffix=pieces.slice(-5);
      // Absolute or vault-relative paths both work, but "test" folders do not.
      return suffix[0]==='1-campaigns' && suffix[1]===campaign &&
        suffix[2]==='1 - session summaries';
    });
    if(winnerCandidates.length===1){
      const chosen=winnerCandidates[0];chosenOwners.set(key,chosen);
      const ignored=notes.filter(note=>note!==chosen);
      warnings.push(`Extra ${type} copies excluded for ${campaign} / ${date}. Canonical: ${chosen.path}. Ignored: ${ignored.map(n=>n.path).join('; ')}.`);
    }else{
      ambiguousKeys.add(key);
      warnings.push(`Ambiguous session sources (${key.replace(/\u0000/g, ' / ')}): ${notes.map(n=>n.path).join('; ')}. Records withheld because no unique canonical file was found.`);
    }
  }
  for(const {note,campaign,date,type,key} of candidates){
    if(ambiguousKeys.has(key)||chosenOwners.get(key)!==note)continue;
    indexed.push({path:note.path,basename:note.basename||note.path.split('/').pop().replace(/\.md$/i,''),campaign,date,type});
    for(const field of OWNERS[type]){
      const records=note.frontmatter[field];if(!Array.isArray(records)){
        if(records!==undefined && records!==null)warnings.push(`${note.path}: ${field} is not a YAML list; skipped.`);
        continue;
      }
      for(let index=0;index<records.length;index++){
        const record=records[index];if(!record||typeof record!=='object'||Array.isArray(record))continue;
        if(!policy.isPublicRecord(record))continue; // This is a display filter, NOT access control.
        const refs=recordRefs(record,field);
        if(!refs.length)continue;
        const row={campaign,date,owner:type,field,kind:field==='entity_activity'&&text(record.activity_kind)?text(record.activity_kind):DISPLAY_NAMES[field],id:text(record.id)||`${field}/${index+1}`,index,path:note.path,sourceName:note.basename||note.path.split('/').pop().replace(/\.md$/i,''),refs,label:labelFor(record,field),summary:shortSummary(record,field),record};
        rows.push(row);
      }
    }
  }
  // Stable ordering even when sessions are added in an arbitrary scan order.
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.field.localeCompare(b.field)||a.index-b.index);
  return {rows,notes:indexed,warnings,stats:{scanned:(sourceNotes||[]).length,canonicalNotes:indexed.length,records:rows.length}};
}
function canonicalMatch(ref,target,sourcePath,resolve,uniqueName){
  if(!ref||!target)return false;
  if(typeof resolve==='function'){
    const resolved=resolve(ref,sourcePath);
    if(resolved){return norm(resolved.path||resolved)===norm(target.path||target);}
  }
  const path=target.path||target;
  // The fallback must be unambiguous across the vault, not just the campaign.
  const r=norm(ref),t=norm(path);
  if(r===t||r===stripMd(t))return true;
  const basename=norm(String(path).split('/').pop());
  const rb=norm(String(ref).split('/').pop());
  return rb===basename && typeof uniqueName==='function' && uniqueName(rb,ref)===true;
}
function entriesFor(index,{campaign,target,resolve,uniqueName,fields,limit,sort='desc'}={}){
  const c=text(campaign).toLowerCase();
  if(!c||!target)return [];
  const acceptFields=Array.isArray(fields)&&fields.length?new Set(fields):null;
  const rows=index.rows.filter(row=>row.campaign===c && (!acceptFields||acceptFields.has(row.field)) && row.refs.some(ref=>canonicalMatch(ref,target,row.path,resolve,uniqueName)));
  const sorted=sort==='asc'?rows:[...rows].reverse();
  return Number.isInteger(limit)&&limit>0?sorted.slice(0,limit):sorted;
}
// Adapt Session Timeline's campaign-scoped, owner-validated activity records to
// the existing display rows. A single structured record can mention an entity
// through several fields; it still appears only once in that entity's history.
function entriesFromShared(records,{fields,limit,sort='desc'}={}){
  const acceptFields=Array.isArray(fields)&&fields.length?new Set(fields):null;
  const seen=new Set(),rows=[];
  for(const activity of records||[]){
    const field=activity.record,record=activity.data;
    if(!record||typeof record!=='object'||Array.isArray(record)||!OWNERS.sessiontracking.includes(field))continue;
    if(acceptFields&&!acceptFields.has(field))continue;
    if(!policy.isPublicRecord(record))continue;
    const identity=[activity.sourcePath,field,activity.recordIndex].join('\u0000');
    if(seen.has(identity))continue;
    seen.add(identity);
    const path=activity.sourcePath||activity.sessionPath;
    const index=Number.isInteger(activity.recordIndex)?activity.recordIndex:0;
    rows.push({campaign:activity.campaign,date:activity.date,owner:'sessiontracking',field,
      kind:field==='entity_activity'&&text(record.activity_kind)?text(record.activity_kind):DISPLAY_NAMES[field]||field,
      id:text(record.id)||`${field}/${index+1}`,index,path,
      sourceName:path.split('/').pop().replace(/\.md$/i,''),refs:recordRefs(record,field),
      label:labelFor(record,field),summary:shortSummary(record,field),record,
      reviewStatus:activity.reviewStatus,sourceBasis:activity.sourceBasis,evidenceLocator:activity.evidenceLocator,
      associationKind:activity.kind});
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.field.localeCompare(b.field)||a.index-b.index);
  const ordered=sort==='asc'?rows:rows.reverse();
  return Number.isInteger(limit)&&limit>0?ordered.slice(0,limit):ordered;
}
// Item-only source-of-truth model. No ownership is reconstructed from legacy
// Item-note YAML, narrative text, related entities, or mere retention.
function itemAction(record){return domain.actionToken(record?.action);}
const ITEM_INCOMING=new Set(['acquired','recovered','transferred','stolen','received','given','handed_off']);
const ITEM_OUTGOING=new Set(['lost','consumed','destroyed','discarded']);
function itemSameHolder(record){
 const f=wikilinks(record?.from_holder),t=wikilinks(record?.to_holder);
 return f.length===1&&t.length===1&&norm(f[0])===norm(t[0]);
}
function isItemCustodyMovement(record){
 if(!record||typeof record!=='object')return false;
 const action=itemAction(record);
 // An unallocated group receipt and an unknown transfer are still custody
 // events. They simply cannot establish a specific individual's possession.
 return (ITEM_INCOMING.has(action)||ITEM_OUTGOING.has(action))&&
   !(ITEM_INCOMING.has(action)&&itemSameHolder(record));
}
function isItemUsageRecord(record){return ['used','activated','employed'].includes(itemAction(record));}
function itemActivityCategory(row){
 const rec=row?.record||{};
 if(row?.field==='inventory_log'){
  const action=itemAction(rec);
  if(['retained','kept','held','still_held','confirmed_held','unchanged'].includes(action)||itemSameHolder(rec)&&ITEM_INCOMING.has(action))return null;
  if(isItemCustodyMovement(rec))return 'custody';
  if(isItemUsageRecord(rec))return 'use';
  if(['not_acquired','failed_to_acquire','attempted_acquisition','offered','refused','declined'].includes(action))return 'outcome';
  if(['found','discovered','uncovered','located','revealed'].includes(action))return 'discovery';
  if(['identified','examined','inspected','appraised','studied'].includes(action))return 'identification';
  if(['attuned','unattuned','attunement_changed','bonded','unbonded'].includes(action))return 'attunement';
  if(['moved','relocated','stored','hidden','placed'].includes(action))return 'location';
  if(['damaged','repaired','restored','changed','cursed','uncursed','depleted','recharged','transformed'].includes(action))return 'state';
  return action?'other':null;
 }
 if(row?.field==='timeline_beats')return 'scene';
 if(row?.field==='entity_details'){
  const sec=text(rec.section).toLowerCase().replace(/[\s-]+/g,'_');
  if(sec==='state_change')return itemStateCategory(rec.state_key);
  const categories=new Set(['discovery','identification','attunement','location','state','timeline']);
  return categories.has(sec)?(sec==='timeline'?'milestone':sec):null;
 }
 return null;
}
// Stage 3: item state is an independently evidenced history, NOT custody.
// Strictly typed changes in entity_details are the sole automatic state source.
const ITEM_STATE_KEYS=Object.freeze(['identification','attunement','location','condition','active_powers']);
function itemStateCategory(key){
 const k=text(key).toLowerCase().replace(/[\s-]+/g,'_');
 return ITEM_STATE_KEYS.includes(k)?({condition:'state',active_powers:'state'}[k]||k):null;
}
function itemStateUndated(record){
 const scope=text(record?.record_scope).toLowerCase(),basis=text(record?.source_basis).toLowerCase();
 return policy.isUndatedScope(record)||(!scope&&basis==='legacy_entity_note_backfill');
}
function itemStateRecord(row){
 const r=row?.record||{};
 return row?.field==='entity_details'&&text(r.section).toLowerCase().replace(/[\s-]+/g,'_')==='state_change'&&
   ITEM_STATE_KEYS.includes(text(r.state_key).toLowerCase().replace(/[\s-]+/g,'_'));
}
function itemStateVerified(record){
 const certainty=text(record?.certainty).toLowerCase();
 return !certainty||certainty==='confirmed';
}
function itemStateEventDate(row){
 // Imported historical notes can never inherit the date of their containing
 // Tracking file. Other state changes are session events unless explicitly
 // given a validated event_date (for primary-source corroborated backfills).
 if(itemStateUndated(row.record))return null;
 const explicit=text(row.record?.event_date);
 if(explicit&&(!isDate(explicit)||explicit!==text(row.date)))return null;
 return isDate(text(row.date))?text(row.date):null;
}
function itemStateValue(record){
 // No interpretation from free-form text or narrative; explicit only.
 const value=record?.state_value;
 return typeof value==='string'?text(value):'';
}
function itemStateChangeModel(rows){
 const byKey={};
 for(const key of ITEM_STATE_KEYS)byKey[key]=[];
 const ignored=[];
 for(const row of rows||[]){
  if(!itemStateRecord(row))continue;
  const key=text(row.record.state_key).toLowerCase().replace(/[\s-]+/g,'_');
  const date=itemStateEventDate(row),value=itemStateValue(row.record);
  if(!date||!value||['[none]'].includes(value.toLowerCase())){ignored.push(row);continue;}
  byKey[key].push({...row,eventDate:date,stateValue:value});
 }
 const result={};
 for(const key of ITEM_STATE_KEYS){
  const valid=byKey[key].sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||text(a.path).localeCompare(text(b.path))||(a.index??0)-(b.index??0));
  if(!valid.length){result[key]={status:'unrecorded',evidence:[],uncertain:[]};continue;}
  const approved=valid.filter(r=>itemStateVerified(r.record));
  const unapproved=valid.filter(r=>!itemStateVerified(r.record));
  if(!approved.length){result[key]={status:'unconfirmed',evidence:[],uncertain:unapproved};continue;}
  const {date,rows:same}=domain.latestDateGroup(approved,r=>r.eventDate);
  const explicitOrder=(r)=>itemOrder(r.record);
  const ordered=same.every(r=>explicitOrder(r)!==null)&&new Set(same.map(explicitOrder)).size===same.length;
  const different=[...new Set(same.map(r=>r.stateValue))];
  if(different.length>1&&!ordered){result[key]={status:'conflict',date,evidence:same,uncertain:unapproved,
   text:'Conflicting state changes on the same date without a proven sequence.'};continue;}
  const winner=ordered?[...same].sort((a,b)=>explicitOrder(a)-explicitOrder(b)).at(-1):same.at(-1);
  const latestOrder=explicitOrder(winner);
  const uncertain=unapproved.filter(r=>r.eventDate>date||(r.eventDate===date&&
   (latestOrder===null||explicitOrder(r)===null||explicitOrder(r)>latestOrder)));
  const unknown=['[unknown]','unknown'].includes(winner.stateValue.toLowerCase());
  result[key]={status:uncertain.length?'uncertain_after':unknown?'unknown':'confirmed',date,
   value:unknown?'[Unknown]':winner.stateValue,evidence:same,uncertain,
   text:uncertain.length?'Later unverified state change; current value not established.':unknown?'State explicitly recorded as unknown.':'Confirmed Tracking state.'};
 }
 return {states:result,ignored};
}
function itemPartyReceipt(record){
 const explicit=text(record?.recipient_scope||record?.holder_scope||record?.custody_scope).toLowerCase();
 // The canonical 2026-09-12 Tracking uses custody: "Party receipt established;
 // individual holder [Unknown]." This is structured custody information.
 return ITEM_INCOMING.has(itemAction(record)) && !wikilinks(record?.to_holder).length &&
  (['party','group','party_unallocated','party_unknown_individual'].includes(explicit)||
   /\bparty receipt established\b/i.test(text(record?.custody)));
}
function itemOrder(record){
 for(const field of ['event_order','activity_order','sequence','order']){
  const value=record?.[field];
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim()))return Number(value);
 }
 return null;
}
function itemSameRecordKey(row){
 const id=text(row.record?.id);
 return id?`${row.path}|${row.date}|${row.field}|${id}`:
  `${row.path}|${row.date}|${row.field}|index:${row.index}`;
}
function itemDedupeRows(rows){
 const seen=new Set();return rows.filter(r=>{const key=itemSameRecordKey(r);if(seen.has(key))return false;seen.add(key);return true;});
}
function itemCustodyOutcome(row){
 const action=itemAction(row.record),to=wikilinks(row.record?.to_holder);
 if(ITEM_OUTGOING.has(action))return {status:'no_confirmed_holder',action};
 if(to.length===1)return {status:'holder',holder:to[0],action};
 if(itemPartyReceipt(row.record))return {status:'party_holder_unknown',action};
 return {status:'no_confirmed_holder',action,unknownRecipient:true};
}
function itemCustodyChain(rows){
 // Same-session transfers can be sequenced explicitly or, conservatively,
 // reconstructed only when their from/to fields make ONE unambiguous chain.
 if(rows.length===1)return rows;
 const orders=rows.map(r=>itemOrder(r.record));
 if(orders.every(n=>n!==null)&&new Set(orders).size===rows.length){
  return [...rows].sort((a,b)=>itemOrder(a.record)-itemOrder(b.record));
 }
 const startMap=new Map(),destinations=new Set();
 for(const row of rows){
  const from=wikilinks(row.record?.from_holder),to=wikilinks(row.record?.to_holder);
  if(from.length!==1||startMap.has(norm(from[0])))return null;
  startMap.set(norm(from[0]),row);
  if(to.length===1)destinations.add(norm(to[0]));
 }
 const roots=[...startMap.keys()].filter(from=>!destinations.has(from));
 if(roots.length!==1)return null;
 const out=[],seen=new Set();let cursor=roots[0];
 while(startMap.has(cursor)){
  const row=startMap.get(cursor),key=itemSameRecordKey(row);
  if(seen.has(key))return null;
  seen.add(key);out.push(row);
  const next=wikilinks(row.record?.to_holder);cursor=next.length===1?norm(next[0]):'';
 }
 return out.length===rows.length?out:null;
}
function latestKnownHolder(rows){
 const eligible=itemDedupeRows(rows.filter(row=>row.field==='inventory_log' && row.record &&
   text(row.record.item) && isItemCustodyMovement(row.record)));
 const confirmed=eligible.filter(row=>itemStateVerified(row.record))
  .sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.index-b.index);
 if(!confirmed.length)return eligible.length?
  {status:'unconfirmed',text:'Custody changes are recorded but none is confirmed. Holder remains unverified.'}:
  {status:'unrecorded',text:'No verified custody transition in the structured session records. Refer to the detailed item note.'};
 const {date:lastDate,rows:latest}=domain.latestDateGroup(confirmed);
 // No cross-session inference from the order of entries in YAML. A usable
 // sequence must be explicit or demonstrably linked by from/to transitions.
 const chain=itemCustodyChain(latest);
 if(!chain)return {status:'unconfirmed',date:lastDate,evidence:latest,
  text:'Multiple custody movements on the same date cannot be ordered with certainty; current holder unconfirmed.'};
 // A demonstrable chain cannot contain a contradictory from-holder or a
 // destroyed/consumed item followed by an unlinked acquisition.
 for(let i=1;i<chain.length;i++){
  const previous=itemCustodyOutcome(chain[i-1]);
  const from=wikilinks(chain[i].record?.from_holder);
  if(previous.status==='holder'&&from.length===1&&norm(from[0])!==norm(previous.holder))
   return {status:'unconfirmed',date:lastDate,evidence:latest,text:'Contradictory custody records; holder unconfirmed.'};
 }
 const outcome=itemCustodyOutcome(chain.at(-1)),last=chain.at(-1);
 const confirmedLastOrder=itemOrder(chain.at(-1).record);
 const later=eligible.filter(row=>row.date>lastDate || (row.date===lastDate&&
  !itemStateVerified(row.record) &&
  (confirmedLastOrder===null || itemOrder(row.record)===null || itemOrder(row.record)>confirmedLastOrder)));
 const status=outcome.status;
 let value={...outcome,date:lastDate,evidence:chain,
  text:status==='holder'?`Last explicitly confirmed holder: [[${outcome.holder}]] (${lastDate}).`:
   status==='party_holder_unknown'?`Party receipt confirmed (${lastDate}); individual holder unknown.`:
   `Confirmed custody change; present holder not established (${lastDate}).`};
 if(later.length){
  value={...value,status:'uncertain_after',holder:undefined,lastConfirmedStatus:status,
   lastConfirmedHolder:outcome.holder||null,uncertainMovements:later,
   text:value.text+' Later uncertain custody-changing records require review; present custody is not confirmed.'};
 }
 return value;
}
// Group explicitly correlated activity, then fold an unambiguous initial
// acquisition into the matching discovery. Keep the original Tracking rows.
function itemActivityGroups(rows){
 const relevant=itemDedupeRows(rows.filter(row=>itemActivityCategory(row)));
 const sorted=[...relevant].sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.index-b.index);
 const groups=sorted.map(row=>({row,rows:[row],category:itemActivityCategory(row)}));
 const inventory=groups.filter(g=>g.row.field==='inventory_log');
 const merged=new Set();
 const explicitIds=(r)=>({activity:text(r.record?.activity_id),inventory:text(r.record?.related_inventory_id||r.record?.inventory_record_id||r.record?.source_inventory_id),
  beat:text(r.record?.beat_id)});
 const compatible=(a,b)=>a.row.path===b.row.path&&a.row.date===b.row.date;
 const sourceKey=g=>text(g.row.record?.id);
 // First attach separately recorded item milestone / scene to its unique
 // inventory action, but never merge two distinct inventory actions.
 for(const g of groups){
  if(g.row.field==='inventory_log')continue;
  const ids=explicitIds(g.row);
  const matches=inventory.filter(target=>compatible(g,target)&&(
    ids.activity&&ids.activity===text(target.row.record?.activity_id)||
    ids.inventory&&ids.inventory===sourceKey(target)||
    g.row.field==='timeline_beats'&&sourceKey(g)&&
      [target.row.record?.beat_id,...(Array.isArray(target.row.record?.beat_ids)?target.row.record.beat_ids:[])].map(text).includes(sourceKey(g))
  ));
  if(matches.length===1){matches[0].rows.push(g.row);merged.add(g);}
 }
 // Where no inventory action exists, an explicit shared activity_id or
 // source beat reference can still unite scene and milestone records.
 const remaining=groups.filter(g=>!merged.has(g)&&g.row.field!=='inventory_log');
 for(const g of remaining){
  if(merged.has(g))continue;
  const aid=text(g.row.record?.activity_id),beat=text(g.row.record?.beat_id);
  if(!aid&&!beat)continue;
  const candidates=remaining.filter(target=>target!==g&&!merged.has(target)&&compatible(g,target)&&target.row.field!==g.row.field&&(
    aid&&aid===text(target.row.record?.activity_id)||
    beat&&target.row.field==='timeline_beats'&&beat===sourceKey(target)||
    g.row.field==='timeline_beats'&&sourceKey(g)&&text(target.row.record?.beat_id)===sourceKey(g)
  ));
  if(candidates.length===1){
   const preferred=[g,candidates[0]].sort((x,y)=>(x.row.field==='entity_details'?0:1)-(y.row.field==='entity_details'?0:1));
   preferred[0].rows.push(...preferred[1].rows);merged.add(preferred[1]);
  }
 }
 const itemKey=row=>norm(wikilinks(row.record?.item||row.record?.entity)[0]);
 for(const custody of inventory.filter(g=>g.category==='custody')){
  const {row}=custody,rec=row.record,key=itemKey(row);
  if(!key||!['acquired','recovered','received'].includes(itemAction(rec))||
    !itemStateVerified(rec)||itemStateUndated(rec))continue;
  const movements=sorted.filter(candidate=>candidate.field==='inventory_log'&&
   itemActivityCategory(candidate)==='custody'&&itemKey(candidate)===key&&!itemStateUndated(candidate.record));
  if(movements.some(candidate=>candidate.date<row.date))continue;
  const sameDay=movements.filter(candidate=>candidate.date===row.date);
  if(sameDay.some(candidate=>candidate.path!==row.path||!itemStateVerified(candidate.record))||
    itemCustodyChain(sameDay)?.[0]!==row)continue;
  const linked=custody.rows.filter(candidate=>itemActivityCategory(candidate)==='discovery'&&itemKey(candidate)===key);
  if(linked.length===1){
   custody.row=linked[0];custody.category='discovery';custody.initialCustody=row;
   continue;
  }
  if(linked.length)continue;
  const eventRefs=record=>wikilinks(record.related_event).map(norm);
  const events=eventRefs(rec);
  const discoveries=groups.filter(g=>!merged.has(g)&&g.category==='discovery'&&compatible(g,custody)&&
   itemKey(g.row)===key&&!itemStateUndated(g.row.record)&&
   (!events.length||!eventRefs(g.row.record).length||eventRefs(g.row.record).some(event=>events.includes(event))));
  if(discoveries.length!==1)continue;
  discoveries[0].rows.push(...custody.rows);
  discoveries[0].initialCustody=row;
  merged.add(custody);
 }
 // One transcript passage can record several independent state changes.
 // Share its narrative only when the item, source and text match exactly.
 const passages=new Map();
 const result=[];
 for(const group of groups){
  if(merged.has(group))continue;
  group.rows=itemDedupeRows(group.rows);
  const {row}=group,rec=row.record;
  const narrative=text(rec.text||rec.details).replace(/\s+/g,' ');
  const source=text(rec.transcript_reference);
  if(row.field==='entity_details'&&itemStateRecord(row)&&narrative&&source&&!/^\[(none|unknown)\]$/i.test(source)){
   const key=JSON.stringify([row.path,row.date,norm(rec.entity),source,narrative,itemStateVerified(rec)]);
   const prior=passages.get(key);
   if(prior){prior.rows=itemDedupeRows([...prior.rows,...group.rows]);continue;}
   passages.set(key,group);
  }
  result.push(group);
 }
 return result;
}

function questStatus(rows){
  const known=new Set(['active','in progress','in_progress','completed','failed','on hold','on_hold','paused','abandoned','closed','resolved','not started','not_started','pending']);
  const relevant=rows.filter(r=>r.field==='quest_progress'&&typeof r.record.status==='string'&&known.has(text(r.record.status).toLowerCase()))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.index-b.index);
  if(!relevant.length)return {status:'unrecorded',text:'No explicit quest status in indexed session records.'};
  const date=relevant.at(-1).date;
  const same=relevant.filter(r=>r.date===date).map(r=>text(r.record.status).toLowerCase());
  const unique=[...new Set(same)];
  if(unique.length!==1)return {status:'conflict',date,text:'Contradictory statuses were recorded for this quest on the latest date.'};
  return {status:unique[0],date,text:`Last recorded quest status: ${unique[0]} (${date}).`};
}
// Read-only combined Quest objective view. Never mutates either the canonical
// quest YAML or Session Tracking, and never assumes a missing record means done.
function questObjectiveModel(rows){
 const clean=v=>String(v??'').trim();
 const key=domain.objectiveKey;
 const list=v=>Array.isArray(v)?v:(clean(v)?[v]:[]);
 const visible=v=>clean(v)&&!/^\[(?:none|unknown)\]$/i.test(clean(v));
 const objectiveRows=rows.filter(r=>r.field==='entity_details'&&r.record?.section==='objective'&&visible(r.record.text));
 const progressRows=rows.filter(r=>r.field==='quest_progress').sort((a,b)=>clean(a.date).localeCompare(clean(b.date))||(a.index??0)-(b.index??0));
 const objectiveByKey=new Map();
 for(const row of objectiveRows){
  const identity=key(row.record.text),date=clean(row.record.snapshot_date)||clean(row.date);
  if(!identity)continue;
  const entry=objectiveByKey.get(identity);
  if(!entry||date>entry.date)objectiveByKey.set(identity,{text:row.record.text,key:identity,date,order:Number(row.record.order)||0,states:[row.record.completed],sources:[row]});
  else if(date===entry.date){entry.states.push(row.record.completed);entry.sources.push(row);}
 }
 const checklist=[...objectiveByKey.values()].map(o=>{
  return {...o,status:domain.objectiveCompletion(o.states)};
 }).sort((a,b)=>a.order-b.order||a.key.localeCompare(b.key));
 const warnings=[];
 for(const o of checklist)if(o.status==='conflict')warnings.push(`Conflicting completion states for "${o.text}" (${o.date}); the source must be reviewed.`);
 const {date:progressDate,rows:latestProgress}=domain.latestDateGroup(progressRows,r=>clean(r.date));
 const latestDate=progressDate||'';
 const uniqueItems=(name)=>{
  const seen=new Set(),items=[];
  for(const row of latestProgress){for(const val of list(row.record?.[name])){
   if(!visible(val))continue;
   const identity=key(val);if(identity&&!seen.has(identity)){items.push({text:val,source:row});seen.add(identity);}
  }}return items;
 };
 const completedSteps=uniqueItems('completed_steps'),openObjectives=uniqueItems('open_objectives'),blockers=uniqueItems('blockers');
 const completedKeys=new Set(completedSteps.map(x=>key(x.text))),openKeys=new Set(openObjectives.map(x=>key(x.text)));
 for(const identity of completedKeys)if(openKeys.has(identity))warnings.push('A step is recorded as both completed and open in the latest quest-progress entry. Review required.');
 const states=[...new Set(latestProgress.map(r=>clean(r.record.status).toLowerCase()).filter(Boolean))];
 const changes=[...new Set(latestProgress.map(r=>clean(r.record.change).toLowerCase()).filter(Boolean))];
 if(states.length>1)warnings.push('Conflicting quest statuses in latest Tracking records; no status selected.');
 if(changes.length>1)warnings.push('Conflicting quest changes in latest Tracking records; no change selected.');
 for(const item of checklist){
  if(item.status==='complete'&&openKeys.has(item.key))warnings.push(`The checklist marks "${item.text}" complete but current progress still lists it as open.`);
  if(item.status==='open'&&completedKeys.has(item.key))warnings.push(`The checklist leaves "${item.text}" open but progress records it completed.`);
 }
 return {checklist,completedSteps,openObjectives,blockers,warnings,
  latestDate,status:states.length===1?states[0]:null,change:changes.length===1?changes[0]:null};
}

module.exports={OWNERS,DISPLAY_NAMES,LINK_FIELDS,wikilinks,recordRefs,buildIndex,entriesFor,entriesFromShared,canonicalMatch,isItemCustodyMovement,isItemUsageRecord,itemActivityCategory,itemPartyReceipt,itemCustodyChain,itemActivityGroups,latestKnownHolder,itemStateCategory,itemStateUndated,itemStateRecord,itemStateVerified,itemStateChangeModel,ITEM_STATE_KEYS,questStatus,questObjectiveModel};
