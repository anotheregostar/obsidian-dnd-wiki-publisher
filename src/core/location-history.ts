import {array,record,type Note,type Metadata,type ProjectedNote} from './model.js';
import {dateKey,basename,linkTarget} from './chronology.js';
import type {EntityPageContext} from '../renderers/entity-pages.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(none|unknown)\]?$/i.test(v.trim());
const norm=(v:unknown)=>String(v??'').replace(/^Text:\s*/i,'').replace(/\s+/g,' ').trim();
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const inline=(s:string)=>s.replace(/^<p>|<\/p>\s*$/g,'');
const rows=(v:unknown)=>Array.isArray(v)?v.filter(record):[];
const hidden=(v:unknown):boolean=>v!==null&&typeof v==='object'&&(policy.isHidden(v)||Object.values(v).some(hidden));
const prose=(r:Metadata)=>[r.text,r.summary,r.update,r.description].find(clean);
const eligible=(r:Metadata,date:string)=>policy.isSessionRecord(r,date)&&!hidden(r)&&(!r.event_date||r.event_date===date);
const dedup=(vs:unknown[])=>{const seen=new Set<string>();return vs.filter(v=>{if(!clean(v))return false;const n=norm(v);if(seen.has(n))return false;seen.add(n);return true;});};
const stableId=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)?String(v):clean(v)&&v===v.trim()?v:undefined;
const uniqueRows=(input:unknown)=>{const all=rows(input),counts=new Map<string,number>();for(const r of all){const id=stableId(r.id);if(id)counts.set(id,(counts.get(id)??0)+1);}return all.map((r,index)=>({r,index})).filter(({r})=>{const id=stableId(r.id);return !!id&&counts.get(id)===1;});};
type Entry={date:string;event?:ProjectedNote;title:unknown;primary:unknown[];scenes:{title:unknown;text:unknown}[];people:unknown[];outcome:unknown[];archive:unknown[];line:number;};
export interface LocationHistory {campaign:string;entries:Entry[];discoveries:{label:string;text:string}[];overview?:string}
/** Location reference selection mirrors the installed Location Body: exact Location
 * records, transcript-verified directly located scenes, and retained discoveries.
 * Related-location context and generic authored/source dumps are not encounters. */
export function projectLocationHistory(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[],historicalOwners:Iterable<Note>=[]):LocationHistory{
 const campaign=String(note.data.campaign),known=visible.filter(n=>n.data.campaign===campaign&&n.path.startsWith('1-Campaigns/'+campaign+'/')&&!policy.isHidden(n.data));
 const resolve=(ref:unknown,type:string)=>{
  if(typeof ref!=='string'||!/^\[\[[^\[\]|#\r\n]+(?:\|[^\[\]\r\n]+)?\]\]$/.test(ref))return undefined;
  const t=linkTarget(ref).replace(/\.md$/i,'').toLowerCase();if(t.includes('\\')||t.split('/').includes('..'))return undefined;
  const hits=known.filter(n=>(t.includes('/')?n.path.replace(/\.md$/i,''):basename(n.path)).toLowerCase()===t);
  return hits.length===1&&String(hits[0].data.type).toLowerCase()===type?hits[0]:undefined;
 };
 const own=(v:unknown)=>resolve(v,'location')?.path===note.path;
 const entries=new Map<string,Entry>(),discoveries:LocationHistory['discoveries']=[],seenDiscovery=new Set<string>();
 const discovery=(r:Metadata)=>{
  const raw=prose(r);if(!raw||hidden(r)||['text','summary','description','interaction'].some(k=>clean(r[k])&&r[k]!==raw))return;
  const wrapped=/^Label:[ \t]*(.*?)\s+Text:[ \t]*([\s\S]+)$/i.exec(raw),label=clean(r.label)?r.label.trim():wrapped?.[1].trim()??'';
  if(wrapped&&clean(r.label)&&r.label.trim()!==wrapped[1].trim())return;
  const text=(wrapped?.[2]??raw.replace(/^Text:\s*/i,'')).trim(),key=JSON.stringify([label,norm(text)]);
  if(!clean(text)||seenDiscovery.has(key))return;seenDiscovery.add(key);discoveries.push({label,text});
 };
 const make=(key:string,date:string,title:unknown,event?:ProjectedNote,line=Number.MAX_SAFE_INTEGER)=>{
  const old=entries.get(key);if(old){old.line=Math.min(old.line,line);return old;}
  const e:Entry={date,title,event,primary:[],scenes:[],people:[],outcome:[],archive:[],line};entries.set(key,e);return e;
 };
 const canonical=[...owners].filter(n=>n.data.campaign===campaign&&!hidden(n.data.wiki)&&!policy.isHidden(n.data));
 const canonDates=new Set(canonical.map(n=>dateKey(n.data.session_date)));
 const history=[...historicalOwners].filter(n=>n.data.campaign===campaign&&!policy.isHidden(n.data)&&!canonDates.has(dateKey(n.data.session_date)));
 const sorted=[...canonical,...history].sort((a,b)=>String(a.data.session_date).localeCompare(String(b.data.session_date)));
 let overview:string|undefined;
 for(const owner of sorted){
  const d=owner.data,date=dateKey(d.session_date);if(!date||d.type!=='sessiontracking')continue;
  const historical=history.includes(owner),expected=historical?'1-Campaigns/'+campaign+'/9 - Historical Records/'+campaign+' '+date+' Historical Record.md':'1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/'+campaign+' '+date+' Session Tracking.md';
  if(owner.path!==expected||d.session_date!==date)continue;
  const exactHistorical=(r:Metadata)=>!historical||(r.record_scope==='session_event'&&r.source_basis==='accepted_campaign_note'&&own(r.source_entity_note)&&clean(r.source_locator));
  if(!historical){const candidates=uniqueRows(d.entity_summary_updates).map(x=>x.r).filter(r=>policy.isPublicRecord(r)&&!hidden(r)&&policy.matchesRecordDate(r,date)&&(!r.event_date||r.event_date===date)&&own(r.entity)&&clean(r.current_overview)&&['','session_event','legacy_cumulative_baseline','current_status_snapshot'].includes(String(r.record_scope??'').trim().toLowerCase()));
   const values=[...new Set(candidates.map(r=>String(r.current_overview)))];if(values.length===1)overview=values[0];
  }
  const lineOf=(r:Metadata)=>{if(!clean(r.transcript_reference))return Number.MAX_SAFE_INTEGER;const m=/^(.+?)(?:\.md)?[:#]L(\d+)(?:-L?\d+)?(?:\s*;\s*L\d+(?:-L?\d+)?)*$/i.exec(r.transcript_reference.trim().replace(/^\[\[|\]\]$/g,''));const name=campaign+' '+date+' Final Transcript';return m&&[name,'1-Campaigns/'+campaign+'/1 - Session Summaries/'+date+'/Transcript/'+name].includes(m[1])?Number(m[2]):Number.MAX_SAFE_INTEGER;};
  const sceneRows=uniqueRows(d.timeline_beats);
  for(const [field,all] of [['entity_details',uniqueRows(d.entity_details)],['timeline_beats',sceneRows]] as const){
   for(const {r,index} of all){
    if(!eligible(r,date)||!exactHistorical(r))continue;
    if(field==='entity_details'){
     if(!own(r.entity))continue;
     if(r.section==='discovery'){discovery(r);continue;}
     if(r.section!=='event'||!prose(r))continue;
    }else if(historical||!own(r.location)||!clean(r.title)||!clean(r.summary)||r.review_status!=='transcript_verified'||r.source_basis!=='transcript'||lineOf(r)===Number.MAX_SAFE_INTEGER)continue;
    const refs=[...array(r.related_event),...array(r.related_events)].filter(clean);
    // Exact accepted historical migration from a typed Event subsection.
    const locator=typeof r.source_locator==='string'?r.source_locator:'';
    if(!refs.length&&field==='entity_details'&&r.source_basis==='accepted_campaign_note'&&own(r.source_entity_note)){
     const target=locator.match(/\[\[[^\]]+\]\]/)?.[0];if(target&&resolve(target,'event'))refs.push(target);
    }
    const resolved=refs.map(v=>resolve(v,'event')),unique=[...new Set(resolved.filter(Boolean).map(v=>v!.path))];
    const event=refs.length&&resolved.every(Boolean)&&unique.length===1?resolved[0]:undefined;
    if(refs.length&&!event)continue;
    const text=prose(r)!;
    const wrapper=historical&&locator.startsWith('> #### ')?/^>\s*-\s*\*\*(Summary of Event|Characters Involved|Outcome, Decisions & Consequences)\*\*:\s*([\s\S]+)$/i.exec(text):null;
    if(historical&&locator.startsWith('> #### ')&&!wrapper)continue;
    const key=date+'|'+(event?event.path:field+'|'+String(r.id??index));
    const title=event?'[['+event.path+'|'+event.title+']]':r.title??'Recorded encounter';
    const e=make(key,date,title,event,lineOf(r));
    if(wrapper){const kind=wrapper[1].toLowerCase(),body=wrapper[2].trim();if(kind==='summary of event')e.primary.push(body);else if(kind==='characters involved')e.people.push(...body.split(/,\s*/));else e.outcome.push(body);continue;}
    if(field==='timeline_beats')e.scenes.push({title:r.title,text});else e.primary.push(text);
    e.people.push(...array(r.participants),...array(r.characters),...array(r.participant));e.outcome.push(...[r.outcome,r.immediate_outcome,r.relationship_changes].filter(clean));
   }
  }
 }
 const local=note.data;
 // The modern template excludes unmigrated encounters_events; legacy fallback
 // remains for direct renderer callers. eai_encounters supplies retained context,
 // never an invented date. Exact unambiguous linked events attach as detail.
 for(const field of ['eai_encounters']){
  const old=local[field];if(!record(old))continue;
  for(const [ref,r] of Object.entries(old)){
   if(ref==='player_discoveries'||!record(r)||hidden(r)||!clean(r.summary))continue;
   const event=resolve(ref,'event'),matches=[...entries.values()].filter(e=>event&&e.event?.path===event.path);
   const e=matches.length===1?matches[0]:make('archive|'+(event?.path??ref),'',ref,event);
   e.archive.push(r.summary);e.people.push(...array(r.characters),...array(r.participants));if(clean(r.outcome))e.outcome.push(r.outcome);
  }
 }
 const legacy=Array.isArray(local.eai_discoveries)?local.eai_discoveries:array(local.player_discoveries??(record(local.encounters_events)?local.encounters_events.player_discoveries:undefined));
 for(const r of legacy){if(typeof r==='string')discovery({text:r});else if(record(r)&&!hidden(r))discovery(r);}
 const sortedEntries=[...entries.values()].filter(e=>e.primary.length||e.scenes.length||e.archive.length).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||Number(!!b.event)-Number(!!a.event)||a.line-b.line);
 return {campaign,entries:sortedEntries,discoveries,overview};
}
export async function renderLocationHistoryParts(model:LocationHistory,c:EntityPageContext){
 let out='';
 if(model.entries.length){
  out+='<section class="entity-section character-card location-encounters"><h2>Events &amp; Interactions</h2><table class="quest-history-table location-event-table"><thead><tr><th>Related Event</th><th>Session Date / Chapter</th><th>Summary of Interaction</th></tr></thead><tbody>';
  for(const e of model.entries){
   const primary=dedup(e.primary.length?e.primary:e.scenes.length?[e.scenes[0].text]:e.archive),seen=new Set(primary.map(norm));
   const title=inline(await c.value(e.title));
   const receivers=c.notes.filter(n=>n.data.type==='sessionsummary'&&n.data.campaign===model.campaign&&dateKey(n.data.session_date)===e.date&&n.path==='1-Campaigns/'+model.campaign+'/1 - Session Summaries/'+e.date+'/'+model.campaign+' '+e.date+' Session Summary.md');
   const receiver=receivers.length===1?receivers[0]:undefined;
   const chapter=receiver?(await Promise.all(array(receiver.data.chapter).filter(clean).map(async v=>inline(await c.value(v))))).join(', '):'';
   out+='<tr class="location-encounter"><td>'+title+'</td><td>'+(receiver?c.dateLink(receiver,e.date):esc(e.date||'Date unknown'))+(chapter?'<small class="item-activity-chapter">'+chapter+'</small>':'')+'</td><td>';
   for(const v of primary)out+=await c.value(v);
   const details:{label:string;v:unknown}[]=[];
   for(const s of e.scenes){if(!seen.has(norm(s.text))){seen.add(norm(s.text));details.push({label:String(s.title),v:s.text});}}
   for(const a of dedup(e.archive)){if(!seen.has(norm(a))){seen.add(norm(a));details.push({label:'Original Location-note account',v:a});}}
   const people=dedup(e.people),outcomes=dedup(e.outcome);
   if(people.length)details.push({label:'Participants',v:people.join(', ')});if(outcomes.length)details.push({label:'Outcome',v:outcomes});
   if(details.length){out+='<details class="pc-scene-details"><summary>Details</summary>';for(const d of details)out+='<div><strong>'+esc(d.label)+':</strong> '+await c.value(d.v)+'</div>';out+='</details>';}
   out+='</td></tr>';
  }
  out+='</tbody></table></section>';
 }
 const encounters=out;out='<section class="entity-section character-card theme-yellow location-discoveries"><h2>Player Discoveries</h2>';
 if(model.discoveries.length){out+='<ul>';for(const d of model.discoveries)out+='<li>'+(d.label?'<strong>'+esc(d.label)+':</strong> ':'')+inline(await c.value(d.text))+'</li>';out+='</ul>';}else out+='<p class="pc-empty">No player discoveries recorded.</p>';
 return {encounters,discoveries:out+'</section>'};
}
export async function renderLocationHistory(model:LocationHistory,c:EntityPageContext){const parts=await renderLocationHistoryParts(model,c);return parts.encounters+parts.discoveries;}
