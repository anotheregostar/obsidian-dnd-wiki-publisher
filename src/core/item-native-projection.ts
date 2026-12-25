import {array,record,type Metadata,type Note,type ProjectedNote} from './model.js';
import {basename,dateKey,linkTarget} from './chronology.js';
import engine,{type CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';

/** Read-only native-aligned Item projection. Current state/custody stays in the
 * established CorePreview model; this model only selects significant history. */
export const itemText=(v:unknown):string=>typeof v==='string'?v.trim():'';
export const itemKnown=(v:unknown):boolean=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0)&&!(typeof v==='string'&&/^\[?(none|unknown|n\/a)\]?\.?$/i.test(v.trim()));
export const itemNorm=(v:unknown):string=>itemText(v).replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,target,caption)=>caption||target).replace(/\s+/g,' ').replace(/[.\s]+$/,'').toLowerCase();
export const itemNarrative=(row:CoreRow):string=>{
 const r=row.record;return row.field==='inventory_log'?itemText(r.details)||itemText(r.custody):
  row.field==='timeline_beats'?itemText(r.summary)||itemText(r.description):
  itemText(r.text)||itemText(r.details)||itemText(r.summary)||itemText(r.description);
};
export type ItemGroup=ReturnType<typeof engine.itemActivityGroups>[number];
export interface ItemLegacyMilestone {date?:string;value:unknown}
export interface ItemNativeProjection {groups:ItemGroup[];legacyTimeline:ItemLegacyMilestone[];ownershipReferences:CoreRow[];historicalGroupCount:number;omittedDuplicateMilestones:number}

export function projectItemNative(note:ProjectedNote,visible:ProjectedNote[],owners:Iterable<Note>):ItemNativeProjection{
 const campaign=String(note.data.campaign??'');
 const items=[...new Map([note,...visible].filter(n=>n.data.campaign===campaign&&String(n.data.type).toLowerCase()==='item'&&n.path.startsWith('1-Campaigns/'+campaign+'/6 - Items/')&&!policy.isHidden(n.data)).map(n=>[n.path,n])).values()];
 const exact=(v:unknown):boolean=>{
  if(typeof v!=='string'||!v.trim()||v.includes('#'))return false;
  const target=linkTarget(v).replace(/\.md$/i,'').toLowerCase();
  const matches=items.filter(n=>target.includes('/')?n.path.replace(/\.md$/i,'').toLowerCase()===target:basename(n.path).toLowerCase()===target);
  return matches.length===1&&matches[0].path===note.path;
 };
 const canonical=(n:Note,date:string)=>n.path==='1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Tracking.md';
 const archive=(n:Note,date:string)=>n.path==='1-Campaigns/'+campaign+'/9 - Historical Records/'+campaign+' '+date+' Historical Record.md';
 const candidates=[...owners].filter(n=>n.data.campaign===campaign&&String(n.data.type).toLowerCase()==='sessiontracking'&&!policy.isHidden(n.data)&&dateKey(n.data.session_date)&&String(n.data.session_date)===dateKey(n.data.session_date));
 const currentDates=new Set(candidates.filter(n=>canonical(n,String(n.data.session_date))).map(n=>String(n.data.session_date)));
 const rows:CoreRow[]=[],ownership:CoreRow[]=[];
 for(const owner of candidates){
  const date=String(owner.data.session_date),archived=archive(owner,date);
  if(!canonical(owner,date)&&(!archived||currentDates.has(date)))continue;
  for(const field of ['inventory_log','entity_details','timeline_beats'] as const){
   const list=owner.data[field];if(!Array.isArray(list))continue;
   const counts=new Map<string,number>();
   for(const r of list)if(record(r)&&itemText(r.id))counts.set(itemText(r.id),(counts.get(itemText(r.id))??0)+1);
   for(let i=0;i<list.length;i++){
    const r=list[i];if(!record(r)||policy.isHidden(r)||r.event_date&&r.event_date!==date||r.session_date&&r.session_date!==date)continue;
    if(itemText(r.id)&&(counts.get(itemText(r.id))??0)>1)continue;
    const own=field==='inventory_log'?exact(r.item):
      field==='entity_details'?(exact(r.entity)||exact(r.item))&&(!r.entity||exact(r.entity))&&(!r.item||exact(r.item)):
      array(r.related_items).some(exact);
    if(!own)continue;
    const row:CoreRow={campaign:campaign.toLowerCase(),date,path:owner.path,owner:'sessiontracking',field,kind:field,id:itemText(r.id)||field+'/'+(i+1),index:i,refs:[note.path],label:itemText(r.title)||itemText(r.summary)||itemText(r.text)||itemText(r.details)||field,summary:itemText(r.summary)||itemText(r.text)||itemText(r.details),record:r};
    // Ownership imports reflect a note reference, not custody on the enclosing session.
    if(field==='entity_details'&&itemText(r.section).toLowerCase()==='ownership'){
      if(!archived&&(!r.record_scope||['session_event','undated_legacy_snapshot','legacy_cumulative_baseline'].includes(String(r.record_scope))))ownership.push(row);
      continue;
    }
    if(!policy.isSessionRecord(r,date)||!engine.itemActivityCategory(row))continue;
    // Archived records are explicitly dated accepted historical notes, never
    // invented from the containing file or promoted into custody/current state.
    if(archived&&(
      field!=='entity_details'||!exact(r.source_entity_note)||
      String(r.record_scope)!=='session_event'||!itemText(r.source_basis)||
      !(itemText(r.source_locator)||itemText(r.transcript_reference))||
      !itemText(r.id)
    ))continue;
    rows.push(row);
   }
  }
 }
 const groups=engine.itemActivityGroups(rows);
 // Preserve legacy timeline as a clearly separated reference only if its own
 // explicit date + narrative are not already represented by a selected row.
 const seen=new Set(rows.map(r=>r.date+'|'+itemNorm(itemNarrative(r))).filter(k=>!k.endsWith('|')));
 const legacyTimeline:ItemLegacyMilestone[]=[];let omittedDuplicateMilestones=0;
 for(const entry of array(note.data.timeline)){
  if(!itemKnown(entry))continue;
  const text=itemText(entry),m=/^(\d{4}-\d{2}-\d{2})\s*(?::|\s-\s)\s*([\s\S]+)$/.exec(text);
  const date=m&&dateKey(m[1])===m[1]?m[1]:undefined;
  const value=date?m![2].trim():entry;
  const key=(date??'undated')+'|'+itemNorm(value);
  if(itemNorm(value)&&seen.has(key)){omittedDuplicateMilestones++;continue;}
  if(itemNorm(value))seen.add(key);
  legacyTimeline.push({date,value});
 }
 // Imported snapshots that reproduce a specific stored holder's exact notes
 // add nothing. Distinct holder descriptions are retained (even same holder).
 const holders=record(note.data.ownership_history)?array(note.data.ownership_history.holders).filter(record):[];
 const holderNorm=(v:unknown)=>itemText(linkTarget(v)).replace(/\.md$/i,'').split('/').at(-1)?.toLowerCase()||'';
 const storedAccounts=new Set(holders.flatMap(h=>[itemNorm(h.notes),itemNorm('Holder: '+itemText(h.holder)+'\nNotes: '+itemText(h.notes))].filter(Boolean).map(text=>holderNorm(h.holder)+'|'+text)));
 const unique=new Set<string>();
 const ownershipReferences=ownership.filter(r=>{
   const rec=r.record,prose=itemNarrative(r);
   if(!itemKnown(prose))return false;
   const actor=holderNorm(rec.participant??rec.holder),key=actor+'|'+itemNorm(prose);
   if(unique.has(key)||storedAccounts.has(key))return false;
   unique.add(key);return true;
 });
 return {groups,legacyTimeline,ownershipReferences,historicalGroupCount:groups.filter(g=>g.row.path.includes('/9 - Historical Records/')).length,omittedDuplicateMilestones};
}
