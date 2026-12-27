import {array,record,type Metadata,type ProjectedNote} from '../core/model.js';
import {formatDate,linkTarget} from '../core/chronology.js';
import {npcNarrative,npcTextIdentity,type NpcModel,type NpcEventGroup} from '../core/npc-projection.js';
import type {CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import type {EntityPageContext} from './entity-pages.js';
import {renderCarousel} from '../ui/carousel.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
import {inlineChapter,timelineActions} from '../ui/session-layout.js';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const known=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0)&&!(typeof v==='string'&&/^\[?(?:unknown|none|n\/a)\]?\.?$/i.test(v.trim()));
const section=(title:string,html:string,theme='blue')=>'<section class="entity-section npc-section character-card theme-'+theme+'"><h2>'+title+'</h2>'+html+'</section>';
const fold=(title:string,html:string,cl='')=>'<details class="session-entry '+cl+'"><summary><span class="session-entry-title">'+title+'</span></summary><div class="session-entry-inner">'+html+'</div></details>';
const empty=(v:string)=>'<p class="journal-empty">'+v+'</p>';
const badge=(status:string)=>'<span class="npc-status-badge npc-status-'+esc(status.toLowerCase().replace(/[^a-z]/g,''))+'">'+esc(status)+'</span>';
export async function renderCoreNpc(note:ProjectedNote,tail:string,c:EntityPageContext,m:NpcModel){
 const d=note.data;
 for(const code of m.diagnostics)c.diagnostic(code);
 const fact=async(label:string,value:unknown)=>known(value)?'<div><strong>'+label+':</strong> '+await c.value(value)+'</div>':'';
 const field=async(label:string,value:unknown)=>known(value)?'<div class="entity-field"><span>'+label+'</span><div>'+await c.value(value)+'</div></div>':'';
 const fields=async(obj:Metadata,pairs:[string,string][])=>'<div class="entity-detail-grid">'+(await Promise.all(pairs.map(([label,key])=>field(label,obj[key])))).join('')+'</div>';
 const session=(date:string)=>c.notes.find(n=>n.data.campaign===d.campaign&&n.data.session_date===date&&String(n.data.type).toLowerCase()==='sessionsummary'&&n.path==='1-Campaigns/'+d.campaign+'/1 - Session Summaries/'+date+'/'+d.campaign+' '+date+' Session Summary.md');
 const dateLink=(date:string)=>{const n=session(date);return n?c.dateLink(n,formatDate(date)):esc(formatDate(date));};
 const dateChapter=async(date:string)=>dateLink(date)+(known(session(date)?.data.chapter)?'<div class="journal-chapter">'+await inlineChapter(session(date)?.data.chapter,c.value)+'</div>':'');
 const detailKeys=[['Summary','summary'],['Recorded detail','text'],['Description','description'],['Interaction','interaction'],['Details','details'],['Recorded role','role'],['Development','development'],['Update','update'],['Outcome','outcome'],['Outcome','immediate_outcome'],['Relationship change','relationship_change'],['Relationship changes','relationship_changes'],['Relationship change','change'],['Relationship status','relationship_status'],['Relationship description','relationship_description'],['Explicit location','location'],['Other locations','locations'],['Recorded participants','participants'],['Characters','characters'],['Related event','related_event'],['Related events','related_events'],['Related quests','related_quests']];
 const values=(v:unknown):unknown[]=>Array.isArray(v)?v.flatMap(values):known(v)?[v]:[];
 const keyOf=(v:unknown)=>npcTextIdentity(v)||(record(v)?JSON.stringify(v):typeof v==='number'||typeof v==='boolean'?String(v):'');
 const newValues=(v:unknown,seen:Set<string>)=>{
  const distinct=values(v).filter(x=>{const key=keyOf(x);if(!key||seen.has(key))return false;seen.add(key);return true;});
  return Array.isArray(v)?distinct:distinct[0];
 };
 const rowText=async(r:CoreRow,seen=new Set<string>())=>{
  const main=npcNarrative(r.record),fresh=newValues(main,seen);
  let html=known(fresh)?await c.value(fresh):'';
  let details='';
  for(const [label,key] of detailKeys){
   const v=newValues(r.record[key],seen);if(known(v))details+=await fact(label,v);
  }
  return html+(details?'<details class="pc-scene-details"><summary>Details</summary>'+details+'</details>':'');
 };
 // Deduplicate identical prose within each event/date only.
 const represented=new Map<string,Set<string>>();
 const representedDay=(path:string,date:string)=>{const key=path+'|'+date;let v=represented.get(key);if(!v){v=new Set();represented.set(key,v);}return v;};

 const image=await renderCarousel(note,c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<section class="entity-profile">'+(image?'<div class="entity-portrait">'+image+'</div>':'')+'<div class="npc-profile-details">'+await fields(d,[['Race','race'],['Class','class'],['Age','age'],['Gender','gender'],['Status','status'],['Alignment','alignment'],['Titles','titles'],['Affiliations','affiliations'],['Description','description_summary']])+'</div></section>';
 if(!c.nativeInfobox&&!image&&known(d.primary_image))html+=empty('Illustration unavailable in this preview.');
 let overview=m.overview?await c.value(m.overview.value):empty('No current overview recorded.');
 html+=section('Current overview',overview);
 const appearance=await fields(d,[['Appearance','description_appearance'],['Notable features','description_features']]);
 if(known(d.description_appearance)||known(d.description_features))html+=section('Physical description',appearance,'cyan');
 const personality=await fields(d,[['Overview','personality_overview'],['Key traits','key_traits'],['Motivations','motivations']]);
 if(known(d.personality_overview)||known(d.key_traits)||known(d.motivations))html+=section('Personality',personality);
 if(known(d.quotes))html+='<blockquote class="journal-quote npc-epigraph">'+await c.value(d.quotes)+'<footer>~ '+esc(note.title)+'</footer></blockquote>';
 html='<div class="character-profile-stack">'+html+'</div>';
 let status='<div class="entity-detail-grid">';
 for(const x of m.status)status+='<div class="entity-field"><span>'+esc(x.label)+'</span><div>'+await c.value(x.value)+'</div></div>';
 html+=section('Current status',status+'</div>','green');
 let timeline='<div class="character-timeline" data-character-timeline><div class="timeline-toolbar"><div class="timeline-filters"><button type="button" data-timeline-filter="all" aria-pressed="true">All sessions</button>'+m.scenes.map(day=>'<button type="button" data-timeline-filter="'+esc(day.date)+'" aria-pressed="false">'+esc(day.date)+'</button>').join('')+'</div></div>';
 for(const day of m.scenes){
  let rows='';
  for(const {scene:s} of day.entries){
   const r=s.record,type=String(r.scene_type??r.type??'Scene'),category=type.toLowerCase().replace(/[^a-z]/g,'');
   const details=await fact('Location',r.location)+await fact('Other characters',array(r.participants).filter(v=>{const ref=typeof v==='string'?c.resolve(linkTarget(v)):undefined;return ref?.path!==note.path;}))+await fact('Related events',r.related_events??r.related_event)+await fact('Related quests',r.related_quests);
   rows+='<details class="session-entry character-scene scene-'+esc(category)+'"><summary><span class="scene-heading"><span class="session-entry-title">'+esc(r.title??'Recorded scene')+'</span><small>'+esc(type)+'</small></span></summary><div class="session-entry-inner">'+await c.value(r.summary??r.description)+(details?'<details class="pc-scene-details"><summary>Details</summary>'+details+'</details>':'')+'</div></details>';
  }
  const receiver=c.notes.find(n=>n.data.campaign===d.campaign&&n.data.session_date===day.date&&String(n.data.type).toLowerCase()==='sessionsummary');
  const chapter=receiver?.data.chapter;
  timeline+='<div class="npc-timeline-day character-timeline-day" data-timeline-date="'+esc(day.date)+'"><div class="timeline-session-heading"><span class="timeline-session-label">'+dateLink(day.date)+(known(chapter)?'<span class="pc-timeline-chapter"> · '+await inlineChapter(chapter,c.value)+'</span>':'')+'</span>'+timelineActions+'</div><div class="session-entry-list">'+rows+'</div></div>';
 }
 html+=section('Timeline summary',m.scenes.length?timeline+'</div>':empty('No explicit dated scenes recorded for this NPC.'));
 const eventGroup=async(g:NpcEventGroup)=>{
  let days='';
  for(const day of g.dates){
   const primary=day.accounts.filter(r=>r.field==='entity_details'&&String(r.record.section).toLowerCase()==='event');
   const main=primary.length?primary:day.accounts;
   const seen=representedDay(g.target.path,day.date);let prose='',other='';
   for(const r of [...main,...day.accounts.filter(r=>!main.includes(r))]){
    const content=await rowText(r,seen);if(!content)continue;
    const x='<div class="faction-account">'+content+'</div>';
    if(main.includes(r))prose+=x;else other+=x;
   }
   days+='<div class="npc-event-day">'+(g.dates.length>1?'<p class="npc-source-label">'+dateLink(day.date)+'</p>':'')+prose+(other?'<div class="npc-event-additional">'+other+'</div>':'')+'</div>';
  }
  return '<tr><th scope="row">'+c.dateLink(g.target,g.target.title)+'</th><td>'+(await Promise.all(g.dates.map(day=>dateChapter(day.date)))).join('<br>')+'</td><td>'+days+'</td></tr>';
 };
 html+=section('Events and interactions',m.events.length?'<table class="journal-table npc-events-table"><thead><tr><th>Related event</th><th>Session date / chapter</th><th>Summary of interaction</th></tr></thead><tbody>'+(await Promise.all(m.events.map(eventGroup))).join('')+'</tbody></table>':empty('No dated NPC-specific event account recorded. Scene context is listed separately.'));

 let rel='';
 for(const {group:g,dated} of m.relationships){
  const target=c.notes.find(n=>n.path===g.counterpart.path);
  let body='<div class="npc-rel-head">'+(target?c.dateLink(target,target.title):esc(g.counterpart.basename))+' '+(!g.hasDated&&!g.manualOverride&&g.manualEntries.length?'<span class="npc-source-label">Stored identities</span>':badge(g.statusLabel))+'</div>';
  if(g.manualOverride)body+='<p class="npc-source-label">Stored NPC-note relationship</p>'+await c.value(g.description);
  else if(g.hasDated)body+='<p class="npc-source-label">Recorded directional relationship</p>'+await c.value(g.description||'Not recorded');
  if(g.manualEntries.length){
   for(const entry of g.manualEntries)body+='<div class="faction-account"><strong>Stored identity: '+esc(entry.label??entry.target)+'</strong> '+badge(entry.statusLabel??entry.status)+await c.value(entry.description)+await fact('Notes',entry.notes)+'</div>';
  }
  if(g.manualOverride)body+=await fact('Stored notes',g.manualSource?.notes);
  const manualRecords=[...(g.manualSource?[g.manualSource]:[]),...g.manualEntries];
  for(const entry of manualRecords){
   const raw=record(d.npc_relationships)?d.npc_relationships[entry.target]:undefined;
   if(record(raw)&&policy.isPublicRecord(raw)&&known(raw.interactions))body+=fold('Stored interaction accounts (undated)',await c.value(raw.interactions));
  }
  if(dated&&g.manualOverride&&(dated.statusLabel!==g.statusLabel||dated.description!==g.description))body+='<div class="item-review"><strong>Tracking record differs from stored reference</strong> '+badge(dated.statusLabel)+await c.value(dated.description||'Not recorded')+'</div>';
  let hist='';
  for(const h of g.history)hist+='<div class="faction-account"><p class="npc-source-label">'+dateLink(h.date)+'</p>'+await c.value(h.interaction)+await fact('Recorded change',h.change)+await fact('Locations',h.locations)+await fact('Events',h.events)+await fact('Other participants',h.participants)+await fact('Notes',h.notes)+await fact('Outcome',h.outcome)+'</div>';
  if(hist)body+=fold('Notable interactions ('+g.history.length+')',hist);
  rel+='<div class="npc-relationship-card">'+body+'</div>';
 }
 if(m.unresolvedManual.length){
  let unresolved='';
  for(const x of m.unresolvedManual)unresolved+='<div class="faction-account"><strong>'+esc(x.target)+'</strong>'+await fact('Stored status',x.data.status)+await fact('Stored relationship',x.data.relationship)+await fact('Stored notes',x.data.notes)+await fact('Stored interactions',x.data.interactions)+'</div>';
  rel+=fold('Unresolved stored relationships (review)',unresolved);
 }
 html+=section('Relationships','<div class="npc-native-relationships">'+(rel||empty('No visible directional or stored relationship records.'))+'</div>');
 const humanLabel=(v:unknown)=>String(v??'Recorded account').replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
 // Native NPC reference views prune placeholders, display author-written
 // label/text pairs, and humanize structured inventory keys (not raw YAML).
 async function namedReference(value:unknown):Promise<string>{
  if(!known(value))return '';
  if(Array.isArray(value)){
   let result='';for(const v of value){const child=await namedReference(v);if(child)result+='<li>'+child+'</li>';}
   return result?'<ul>'+result+'</ul>':'';
  }
  if(record(value)){
   if(!policy.isPublicRecord(value))return '';
   const name=value.label??value.name,description=value.text??value.description;
   let body='';
   if(known(name)&&known(description))body='<strong>'+await c.value(name)+'</strong>'+await namedReference(description);
   const skip=new Set(body?['label','name','text','description']:[]);
   let facts='';
   for(const [key,v] of Object.entries(value)){
    if(skip.has(key)||['private','dm_only','visibility','draft','mycontainer'].includes(key))continue;
    const detail=await namedReference(v);if(detail)facts+='<li><strong>'+esc(humanLabel(key))+':</strong> '+detail+'</li>';
   }
   return body+(facts?'<ul>'+facts+'</ul>':'');
  }
  return c.value(value);
 }
 if(record(d.abilities_items)){
  const skills=await namedReference(d.abilities_items.abilities_skills),assets=await namedReference(d.abilities_items.inventory_assets);
  if(skills||assets)html+=section('Abilities and inventory',(skills?'<h3>Abilities and skills</h3>'+skills:'')+(assets?'<h3>Inventory and assets</h3>'+assets:''),'cyan');
 }
 if(record(d.revealed_secrets)){
  const personal=await namedReference(d.revealed_secrets.shared_personal),world=await namedReference(d.revealed_secrets.revealed_world);
  if(personal||world)html+=section('Revealed secrets and knowledge',(personal?'<h3>Shared personal secrets</h3>'+personal:'')+(world?'<h3>Shared world secrets</h3>'+world:''),'yellow');
 }
 if(!c.nativeInfobox)html+=section('Related campaign notes',await fields(d,[['Quests','related_quests'],['Locations','related_locations'],['Items','related_items'],['Events','related_events'],['Factions','related_factions'],['NPCs','related_npcs'],['Party members','related_pcs']]));

 return html;
}
