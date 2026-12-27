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
type EngineGroup=ReturnType<typeof engine.itemActivityGroups>[number];
export type ItemGroup=EngineGroup & {related?:EngineGroup[]};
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
 const modern=Number(note.data.note_schema_version)>=2;
 const hiddenTree=(v:unknown):boolean=>Array.isArray(v)?v.some(hiddenTree):record(v)?policy.isHidden(v)||Object.values(v).some(hiddenTree):false;
 for(const owner of candidates){
  const date=String(owner.data.session_date),archived=archive(owner,date);
  if(!canonical(owner,date)&&(!archived||currentDates.has(date)))continue;
  for(const field of ['inventory_log','entity_details','timeline_beats'] as const){
   const list=owner.data[field];if(!Array.isArray(list))continue;
   const counts=new Map<string,number>();
   for(const r of list)if(record(r)&&itemText(r.id))counts.set(itemText(r.id),(counts.get(itemText(r.id))??0)+1);
   for(let i=0;i<list.length;i++){
    const r=list[i];if(!record(r)||hiddenTree(r)||r.event_date&&r.event_date!==date||r.session_date&&r.session_date!==date)continue;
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
    // Schema-2 native activity uses specific inventory and entity records,
    // not a generic scene that happens to link this item. Keep legacy behavior.
    if(modern){
      if(field==='timeline_beats'||!itemText(r.id))continue;
      const reviewedNarrative=field==='entity_details'&&['timeline','discovery'].includes(String(r.section))&&!Object.hasOwn(r,'certainty')&&['confirmed','transcript_verified'].includes(String(r.review_status))&&r.record_scope==='session_event'&&itemKnown(itemNarrative(row));
      if(!itemText(r.certainty)&&!reviewedNarrative)continue;
      if(field==='entity_details'&&r.section==='timeline'){
       const keys=['text','summary'].filter(k=>Object.hasOwn(r,k));
       if(!keys.length||!itemKnown(r[keys[0]])||keys.some(k=>r[k]!==r[keys[0]]))continue;

      }
    }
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
 const groups=modern?groupItemDisplayAccounts(note,visible,engine.itemActivityGroups(rows),exact):engine.itemActivityGroups(rows);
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

/** Native second-stage occurrence grouping: keep distinct source accounts as
 * children of a uniquely matched primary, never merge independent movements.
 * The first-stage rows have already passed unique canonical owner/ID checks. */
function groupItemDisplayAccounts(note:ProjectedNote,visible:ProjectedNote[],entries:EngineGroup[],exact:(v:unknown)=>boolean):ItemGroup[]{
 const campaign=String(note.data.campaign);
 const prose=(e:EngineGroup)=>itemNarrative(e.row);
 const norm=(v:unknown)=>itemText(v).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(_,p,l)=>l||p.split('/').at(-1)).toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 const raw=(e:EngineGroup)=>e.row.record;
 const date=(e:EngineGroup)=>e.row.date;
 const archived=(e:EngineGroup)=>e.row.path.includes('/9 - Historical Records/');
 const retained=(e:EngineGroup)=>!archived(e)&&e.category==='milestone'&&e.row.field==='entity_details'&&raw(e).section==='timeline'&&raw(e).source_basis==='accepted_campaign_note'&&policy.isSessionRecord(raw(e),date(e))&&exact(raw(e).source_entity_note);
 const refs=(e:EngineGroup)=>{
  const found=new Map<string,string>();
  for(const target of [prose(e),raw(e).related_event,raw(e).related_events,raw(e).location,raw(e).locations].flatMap(engine.wikilinks)){
   const text=target.replace(/\.md$/i,'').toLowerCase();
   const matches=visible.filter(n=>n.data.campaign===campaign&&!policy.isHidden(n.data)&&(text.includes('/')?n.path.replace(/\.md$/i,'').toLowerCase()===text:basename(n.path).toLowerCase()===text));
   if(matches.length===1)found.set(matches[0].path,String(matches[0].data.type).toLowerCase());
  }
  return found;
 };
 const contexts=new Map(entries.map(e=>[e,refs(e)]));
 const context=(e:EngineGroup)=>contexts.get(e)!;
 const events=(e:EngineGroup)=>[...context(e)].filter(([,t])=>t==='event');
 const sharedEvent=(a:EngineGroup,b:EngineGroup)=>events(a).some(([k])=>context(b).get(k)==='event');
 const compatibleEvents=(a:EngineGroup,b:EngineGroup)=>!events(a).length||!events(b).length||sharedEvent(a,b);
 const groups=new Map<EngineGroup,EngineGroup[]>(),children=new Set<EngineGroup>();
 const attach=(p:EngineGroup,c:EngineGroup)=>{groups.set(p,[...(groups.get(p)??[]),c]);children.add(c);};
 const ids=['activity_id','related_inventory_id','occurrence_id'];
 const validParent=(p:EngineGroup,c:EngineGroup)=>p!==c&&date(p)===date(c)&&!archived(p)&&!children.has(p)&&policy.isSessionRecord(raw(p),date(p))&&!ids.some(k=>raw(c)[k]!=null&&raw(p)[k]!=null&&raw(c)[k]!==raw(p)[k]);
 const navigation=(v:string)=>/\b(?:directions?|guid(?:e[ds]?|ing)|locat(?:e[ds]?|ing)|led|lead|consult(?:ed|ing)?|point(?:ed|ing)?)\b/i.test(v)&&/\b(?:entrance|access|passage|location|chamber|destination|route)\b/i.test(v);
 const novel=(v:string)=>/\b(?:ability|abilities|power|powers|awaken(?:ed|ing)?|attun(?:ed|ement)|identif(?:ied|ication)|spell|cast|transfer(?:red)?|acquir(?:ed|ing)|receiv(?:ed|ing)|destroy(?:ed|ing)|condition|new|revealed)\b/i.test(v);
 for(const c of entries){
  if(!retained(c)||!norm(prose(c)))continue;
  const matches=entries.filter(p=>{
   if(!validParent(p,c)||p.category==='milestone'||!compatibleEvents(p,c))return false;
   if(norm(prose(p))===norm(prose(c)))return true;
   if(p.category!=='use'||p.row.field!=='inventory_log'||novel(prose(c))||!navigation(prose(c))||!navigation(prose(p))||events(c).length!==1||!sharedEvent(c,p))return false;
   const destinations=[...context(c)].filter(([,t])=>t==='location');return destinations.length>0&&destinations.every(([k])=>context(p).get(k)==='location');
  });
  if(matches.length===1)attach(matches[0],c);
 }
 const facts=(e:EngineGroup)=>{const r=raw(e);
  // The native verified mapper treats an exact retained timeline match as the
  // stored account (without repeated raw prose). Preserve that prioritization.
  const retainedIndex=/^timeline\[(\d+)\]$/.exec(itemText(r.source_locator));
  const stored=retainedIndex&&exact(r.source_entity_note)?itemText(array(note.data.timeline)[Number(retainedIndex[1])]):'';
  const storedMatch=stored&&(/^\d{4}-\d{2}-\d{2}(?::\s+|\s+-\s+)([\s\S]+)$/.exec(stored));
  const sameStored=storedMatch&&stored.slice(0,10)===date(e)&&itemNorm(storedMatch[1])===itemNorm(prose(e));
  const v=norm((sameStored?[prose(e)]:[prose(e),r.text,r.details,r.summary,r.identified_as,r.state_value,r.identification_method]).filter(x=>typeof x==='string').join(' '));
  const anti=/\banti ?magic\b/.test(v),id=/\bidentif\w*\b/.test(v),blocked=anti&&id&&/\b(?:prevent\w*|could not|unable|unidentif\w*|unauthenticated|not identified)\b/.test(v);
  return {v,blocked,discovery:/\b(?:found|discover\w*|recover\w*|retriev\w*|unearth\w*|located)\b/.test(v),recovery:/\b(?:recover\w*|retriev\w*|unearth\w*)\b/.test(v),custody:/\b(?:handed|transferred|passed|given|safekeeping|sold|lost|destroyed)\b/.test(v),awakening:!blocked&&(anti&&/\b(?:awaken\w*|spoke|telepath\w*)\b/.test(v)||/\bawaken\w*\b/.test(v)&&id),id};};
 const stop=new Set('this that with from were have been into when then after before during within about would could their they them party item found discover discovered recovered retrieval retrieved recorded described during believed suspected identified stone'.split(' '));
 const terms=(v:string)=>new Set(v.replace(/\bgrey\b/g,'gray').split(' ').filter(w=>w.length>=4&&!stop.has(w)));
 const sharedTerms=(a:string,b:string)=>{const x=terms(a),y=terms(b);return [...x].filter(t=>y.has(t)).length;};
 const additional=new Map<EngineGroup,EngineGroup>();
 for(const c of entries){
  if(children.has(c)||groups.has(c)||!retained(c))continue;
  const cf=facts(c),cr=raw(c);
  const matches=entries.filter(p=>{
   if(!validParent(p,c)||!compatibleEvents(c,p))return false;
   const pf=facts(p),r=raw(p),kind=p.category;
   const sameOccurrence=ids.some(k=>cr[k]!=null&&cr[k]!==''&&cr[k]===r[k])||cr.related_inventory_id&&cr.related_inventory_id===r.id;
   const sameSource=cr.source_locator&&cr.source_locator===r.source_locator&&exact(cr.source_entity_note)&&exact(r.source_entity_note);
   if((sameOccurrence||sameSource)&&(!retained(p)||pf.v.length>cf.v.length))return true;
   if(kind==='discovery'&&cf.discovery&&pf.discovery&&!cf.custody&&!cf.blocked&&!navigation(prose(c))&&!navigation(prose(p))&&!novel(prose(c))&&sharedTerms(cf.v,pf.v)>=3)return true;
   if(kind==='discovery'&&cf.recovery&&pf.recovery&&sharedEvent(c,p)&&!cf.blocked&&!pf.blocked&&!cf.custody)return true;
   if(kind==='milestone'&&retained(p)&&cf.blocked&&pf.blocked&&sharedEvent(c,p)&&pf.v.length>cf.v.length)return true;
   if((kind==='identification'||p.rows.some(r=>engine.itemActivityCategory(r)==='identification'))&&r.section==='state_change'&&r.state_key==='identification'&&pf.awakening&&!cf.blocked&&(cf.awakening||cf.id&&/\bawaken\w*\b/.test(cf.v)))return true;
   return false;
  });
  if(matches.length===1)additional.set(c,matches[0]);
 }
 for(const [c,p] of additional){if(additional.has(p)||[...additional.values()].includes(c))continue;attach(p,c);}
 return entries.filter(e=>!children.has(e)).map(primary=>groups.has(primary)?{...primary,related:groups.get(primary)}:primary);
}
