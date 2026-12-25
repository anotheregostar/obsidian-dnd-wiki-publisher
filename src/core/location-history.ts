
import {array,record,type Note,type Metadata,type ProjectedNote} from './model.js';
import {dateKey,basename,linkTarget} from './chronology.js';
import type {EntityPageContext} from '../renderers/entity-pages.js';
import sanitizeHtml from 'sanitize-html';
import policy from '../vendor/campaign-core/shared/record-policy.js';
const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[?(none|unknown)\]?$/i.test(v.trim());
const norm=(v:unknown)=>String(v??'').replace(/^Text:\s*/i,'').replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>b||a).replace(/\s+/g,' ').replace(/[.\s]+$/,'').trim().toLowerCase();
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const plain=(s:string)=>sanitizeHtml(s,{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
const rows=(v:unknown)=>Array.isArray(v)?v.filter(record):[];
const prose=(r:Metadata)=>[r.text,r.summary,r.update,r.description].find(clean);
const eligible=(r:Metadata,date:string)=>policy.isSessionRecord(r,date)&&(!r.event_date||r.event_date===date);
const dedup=(vs:unknown[])=>{const seen=new Set<string>();return vs.filter(v=>{if(!clean(v))return false;const n=norm(v);if(seen.has(n))return false;seen.add(n);return true;});};
type Entry={date:string;event?:ProjectedNote;title:unknown;primary:unknown[];scenes:{title:unknown;text:unknown}[];people:unknown[];outcome:unknown[];archive:unknown[];ambiguous?:boolean;};
export interface LocationHistory {entries:Entry[];discoveries:{label:string;text:string}[]}
export function projectLocationHistory(note:ProjectedNote,owners:Iterable<Note>,visible:ProjectedNote[]):LocationHistory{
 const campaign=String(note.data.campaign),known=visible.filter(n=>n.data.campaign===campaign&&!policy.isHidden(n.data));
 const resolve=(ref:unknown,type:string)=>{
  if(typeof ref!=='string'||!/^\[\[[^\[\]|#\r\n]+(?:\|[^\[\]\r\n]+)?\]\]$/.test(ref))return undefined;
  const t=linkTarget(ref).replace(/\.md$/i,'').toLowerCase();if(t.includes('\\')||t.split('/').includes('..'))return undefined;
  const hits=known.filter(n=>(t.includes('/')?n.path.replace(/\.md$/i,''):basename(n.path)).toLowerCase()===t);
  return hits.length===1&&String(hits[0].data.type).toLowerCase()===type?hits[0]:undefined;
 };
 const own=(v:unknown)=>resolve(v,'location')?.path===note.path;
 const entries=new Map<string,Entry>(),discoveries:LocationHistory['discoveries']=[],seenDiscovery=new Set<string>();
 const discovery=(r:Metadata)=>{
  const raw=prose(r);if(!raw)return;
  const wrapped=/^Label:[ \t]*(.*?)\s+Text:[ \t]*([\s\S]+)$/i.exec(raw),label=clean(r.label)?r.label.trim():wrapped?.[1].trim()??'';
  if(wrapped&&clean(r.label)&&r.label.trim()!==wrapped[1].trim())return;
  const text=(wrapped?.[2]??raw.replace(/^Text:\s*/i,'')).trim(),key=norm(text);
  if(!clean(text)||seenDiscovery.has(key))return;seenDiscovery.add(key);discoveries.push({label,text});
 };
 const make=(key:string,date:string,title:unknown,event?:ProjectedNote,ambiguous=false)=>{
  const old=entries.get(key);if(old)return old;
  const e:Entry={date,title,event,primary:[],scenes:[],people:[],outcome:[],archive:[],ambiguous};entries.set(key,e);return e;
 };
 const add=(entry:Entry,r:Metadata,scene=false)=>{
  const text=prose(r);
  if(text){if(scene)entry.scenes.push({title:r.title??'Scene context',text});else entry.primary.push(text);}
  entry.people.push(...array(r.participants),...array(r.characters),...array(r.participant));entry.outcome.push(r.outcome,r.immediate_outcome);
 };
 const sorted=[...owners].filter(n=>n.data.campaign===campaign).sort((a,b)=>String(a.data.session_date).localeCompare(String(b.data.session_date)));
 for(const owner of sorted){
  const d=owner.data,date=dateKey(d.session_date);if(!date)continue;
  for(const [field,all] of [['entity_details',rows(d.entity_details)],['timeline_beats',rows(d.timeline_beats)]] as const){
   const counts=new Map<string,number>();for(const r of all)if(r.id!=null){const id=String(r.id);counts.set(id,(counts.get(id)??0)+1);}
   for(const [index,r] of all.entries()){
    if(!eligible(r,date)||r.id!=null&&counts.get(String(r.id))!==1)continue;
    if(field==='entity_details'){
     if(!own(r.entity))continue;
     if(r.section==='discovery'){discovery(r);continue;}
     if(r.section!=='event'||!prose(r))continue;
    }else if(!own(r.location)||!clean(r.title)||!prose(r))continue;
    const refs=[...array(r.related_event),...array(r.related_events)].filter(clean);
    // Native migrated fragments have an explicit event link in source_locator.
    if(!refs.length&&field==='entity_details'&&typeof r.source_locator==='string'){
     const target=r.source_locator.match(/\[\[[^\]]+\]\]/)?.[0];if(target&&resolve(target,'event'))refs.push(target);
    }
    const resolved=refs.map(v=>resolve(v,'event')),unique=[...new Set(resolved.filter(Boolean).map(v=>v!.path))];
    const event=refs.length&&resolved.every(Boolean)&&unique.length===1?resolved[0]:undefined;
    const ambiguous=refs.length>0&&!event;
    const key=date+'|'+(event?event.path:field+'|'+String(r.id??index));
    const title=event?'[['+event.path+'|'+event.title+']]':r.title??'Recorded encounter';
    const e=make(key,date,title,event,ambiguous);add(e,r,field==='timeline_beats');
   }
  }
 }
 // A stored location-note account is retained as source material, never
 // assigned an invented date. Merge only an exact unambiguous event identity.
 const local=note.data;
 for(const field of ['encounters_events','eai_encounters']){
  const old=local[field];if(!record(old))continue;
  for(const [ref,r] of Object.entries(old)){
   if(ref==='player_discoveries'||!record(r)||policy.isHidden(r))continue;
   const event=resolve(ref,'event'),matches=[...entries.values()].filter(e=>event&&e.event?.path===event.path);
   const e=matches.length===1?matches[0]:make('archive|'+(event?.path??ref),'',ref,event);
   if(clean(r.summary))e.archive.push(r.summary);
   e.people.push(...array(r.characters),...array(r.participants));e.outcome.push(r.outcome);
  }
 }
 const legacy=Array.isArray(local.eai_discoveries)?local.eai_discoveries:array(local.player_discoveries??(record(local.encounters_events)?local.encounters_events.player_discoveries:undefined));
 for(const r of legacy){if(typeof r==='string')discovery({text:r});else if(record(r)&&!policy.isHidden(r))discovery(r);}
 const sortedEntries=[...entries.values()].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
 return {entries:sortedEntries,discoveries};
}
export async function renderLocationHistory(model:LocationHistory,c:EntityPageContext){
 let out='';
 if(model.entries.length){
  out+='<section class="entity-section"><h2>Events &amp; Interactions</h2><div class="session-entry-list">';
  for(const e of model.entries){
   const primary=dedup(e.primary.length?e.primary:e.scenes.length?[e.scenes[0].text]:e.archive),seen=new Set(primary.map(norm));
   const title=plain(await c.value(e.title));
   const receiver=c.notes.find(n=>n.data.type==='sessionsummary'&&n.data.campaign===e.event?.data.campaign&&dateKey(n.data.session_date)===e.date);
   out+='<details class="session-entry location-encounter"><summary><span class="session-entry-title">'+title+'</span><span class="session-entry-step">'+esc(e.date||'Date unknown')+'</span></summary><div class="session-entry-inner">';
   for(const v of primary)out+=await c.value(v);
   if(e.ambiguous)out+='<p class="pc-empty">Scene has more than one or unresolved recorded Event reference; no single Event assigned.</p>';
   const details:{label:string;v:unknown}[]=[];
   for(const s of e.scenes){if(!seen.has(norm(s.text))){seen.add(norm(s.text));details.push({label:String(s.title),v:s.text});}}
   for(const a of dedup(e.archive)){if(!seen.has(norm(a))){seen.add(norm(a));details.push({label:'Original Location-note account',v:a});}}
   const people=dedup(e.people),outcomes=dedup(e.outcome);
   if(people.length)details.push({label:'Participants',v:people});if(outcomes.length)details.push({label:'Outcome',v:outcomes});
   if(e.event)details.unshift({label:'Related Event',v:'[['+e.event.path+'|'+e.event.title+']]'});
   if(receiver)details.push({label:'Session',v:'[['+receiver.path+'|'+e.date+']]'});
   if(details.length){out+='<details class="pc-scene-details"><summary>Details</summary>';for(const d of details)out+='<div><strong>'+esc(d.label)+':</strong> '+await c.value(d.v)+'</div>';out+='</details>';}
   out+='</div></details>';
  }
  out+='</div></section>';
 }
 out+='<section class="entity-section"><h2>Player Discoveries</h2>';
 if(model.discoveries.length){out+='<ul>';for(const d of model.discoveries)out+='<li>'+(d.label?'<strong>'+esc(d.label)+':</strong> ':'')+await c.value(d.text)+'</li>';out+='</ul>';}else out+='<p class="pc-empty">No player discoveries recorded.</p>';
 return out+'</section>';
}
