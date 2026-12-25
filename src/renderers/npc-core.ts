import {array,record,type Metadata,type ProjectedNote} from '../core/model.js';
import {formatDate,linkTarget} from '../core/chronology.js';
import {npcNarrative,npcTextIdentity,type NpcModel,type NpcEventGroup} from '../core/npc-projection.js';
import type {CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import type {EntityPageContext} from './entity-pages.js';
import {renderCarousel} from '../ui/carousel.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import {extractLegacyBody} from '../core/legacy-body.js';
import {npcTimeline} from '../core/timeline.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const known=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0)&&!(typeof v==='string'&&/^\[?(?:unknown|none|n\/a)\]?\.?$/i.test(v.trim()));
const section=(title:string,html:string)=>'<section class="entity-section npc-section"><h2>'+title+'</h2>'+html+'</section>';
const fold=(title:string,html:string,cl='')=>'<details class="session-entry '+cl+'"><summary><span class="session-entry-title">'+title+'</span></summary><div class="session-entry-inner">'+html+'</div></details>';
const empty=(v:string)=>'<p class="journal-empty">'+v+'</p>';
const badge=(status:string)=>'<span class="npc-status-badge npc-status-'+esc(status.toLowerCase().replace(/[^a-z]/g,''))+'">'+esc(status)+'</span>';
export async function renderCoreNpc(note:ProjectedNote,tail:string,c:EntityPageContext,m:NpcModel){
 const d=note.data;
 for(const code of m.diagnostics)c.diagnostic(code);
 const fact=async(label:string,value:unknown)=>known(value)?'<div><strong>'+label+':</strong> '+await c.value(value)+'</div>':'';
 const field=async(label:string,value:unknown)=>known(value)?'<div class="entity-field"><span>'+label+'</span><div>'+await c.value(value)+'</div></div>':'';
 const fields=async(obj:Metadata,pairs:[string,string][])=>'<div class="entity-detail-grid">'+(await Promise.all(pairs.map(([label,key])=>field(label,obj[key])))).join('')+'</div>';
 const dateLink=(date:string)=>{const n=c.notes.find(n=>n.data.campaign===d.campaign&&n.data.session_date===date&&String(n.data.type).toLowerCase()==='sessionsummary'&&n.path==='1-Campaigns/'+d.campaign+'/1 - Session Summaries/'+date+'/'+d.campaign+' '+date+' Session Summary.md');return n?c.dateLink(n,formatDate(date)):esc(formatDate(date));};
 const source=(r:CoreRow)=>{const ref=/(?:#|:)(L\d+(?:-L?\d+)?)$/i.exec(String(r.record.transcript_reference??''));return ref?'<p class="journal-quote-context">Recorded transcript reference: '+esc(ref[1])+'</p>':'';};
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
  for(const [label,key] of detailKeys){
   const v=newValues(r.record[key],seen);if(known(v))html+=await fact(label,v);
  }
  return html?html+source(r):'';
 };
 const archiveFacts=async(fields:[string,unknown][],seen:Set<string>)=>
  (await Promise.all(fields.map(async([label,value])=>fact(label,newValues(value,seen))))).join('');
 // Canonical event/date account coverage for comparing retained native authoring
 // stores, not a global prose filter across unrelated events or sessions.
 const represented=new Map<string,Set<string>>();
 const representedDay=(path:string,date:string)=>{const key=path+'|'+date;let v=represented.get(key);if(!v){v=new Set();represented.set(key,v);}return v;};

 const image=await renderCarousel(note,c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<section class="entity-profile">'+(image?'<div class="entity-portrait">'+image+'</div>':'')+'<div class="npc-profile-details">'+await fields(d,[['Race','race'],['Class','class'],['Age','age'],['Gender','gender'],['Status','status'],['Alignment','alignment'],['Titles','titles'],['Affiliations','affiliations'],['Description','description_summary']])+'</div></section>';
 if(!c.nativeInfobox&&!image&&known(d.primary_image))html+=empty('Illustration unavailable in this preview.');
 let overview=m.overview?await c.value(m.overview.value):empty('No current overview recorded.');
 if(m.overview?.row){
  const r=m.overview.row,scope=String(r.record.record_scope??'');
  overview='<p class="npc-source-label">'+(scope==='legacy_cumulative_baseline'?'Imported cumulative overview (not a dated event)':scope==='current_status_snapshot'?'Tracking snapshot (not a dated event)':'Current overview from '+dateLink(r.date))+'</p>'+overview;
  if(m.overview.alternates.length)overview+='<p class="item-review">Different overview accounts exist on the latest indexed date. Review the original sources.</p>'+fold('Other recorded overview accounts',(await Promise.all(m.overview.alternates.map(r=>c.value(r.record.current_overview)))).join(''));
  if(known(d.summary)&&JSON.stringify(d.summary)!==JSON.stringify(m.overview.value))overview+=fold('Stored NPC-note overview (reference)',await c.value(d.summary));
 }else if(m.overview)overview='<p class="npc-source-label">Stored NPC note</p>'+overview;
 html+=section('Current overview',overview);
 let status='<div class="entity-detail-grid">';
 for(const x of m.status)status+='<div class="entity-field"><span>'+esc(x.label)+'</span><div>'+await c.value(x.value)+'</div><p class="npc-source-label">'+esc(x.source)+(x.date?' · '+dateLink(x.date):'')+'</p></div>';
 html+=section('Current status',status+'</div>');
 const physical=await fields(d,[['Appearance','description_appearance'],['Notable features','description_features'],['Personality overview','personality_overview'],['Key traits','key_traits'],['Motivations','motivations']]);
 html+=section('Appearance and personality',physical+(known(d.quotes)?'<h3>Recorded quotes</h3>'+(await Promise.all(array(d.quotes).filter(known).map(async q=>'<blockquote class="journal-quote">'+await c.value(q)+'</blockquote>'))).join(''):''));
 let timeline='';
 for(const day of m.scenes){
  let rows='';
  for(const {scene:s,actorRows,explicitParticipant} of day.entries){
   const r=s.record;
   const role=actorRows.filter(x=>npcNarrative(x.record));
   let text='<p class="npc-source-label">'+(explicitParticipant?'Recorded scene participant':'Explicitly linked actor account')+'</p>';
   text+='<div class="npc-scene-context"><strong>Scene context</strong>'+await c.value(r.summary??r.description)+await fact('Location',r.location)+await fact('Other recorded participants',array(r.participants).filter(v=>{const ref=typeof v==='string'?c.resolve(linkTarget(v)):undefined;return ref?.path!==note.path;}))+await fact('Linked events',r.related_events??r.related_event)+await fact('Related quests',r.related_quests)+'</div>';
   if(role.length){text+='<div class="npc-personal-role"><strong>NPC-specific recorded accounts</strong>';for(const a of role)text+='<div class="faction-account">'+await rowText(a)+'</div>';text+='</div>';}
   text+=source(s);
   rows+=fold(esc(r.title??'Recorded scene'),text,'npc-scene-card');
  }
  timeline+='<div class="npc-timeline-day"><h3>'+dateLink(day.date)+' <span class="chapter-count">'+day.entries.length+' scenes</span></h3><div class="session-entry-list">'+rows+'</div></div>';
 }
 html+=section('Timeline summary',timeline||empty('No explicit dated scenes recorded for this NPC.'));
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
   const sceneRefs=day.scenes.map(r=>r.record.title).filter(known);
   days+='<div class="npc-event-day"><p class="npc-source-label">'+dateLink(day.date)+'</p>'+prose+(other?fold('Additional dated accounts',other):'')+(sceneRefs.length?await fact('Associated scenes (context only)',sceneRefs):'')+'</div>';
  }
  if(g.archive.length){
   const knownValues=new Set(g.dates.flatMap(d=>[...representedDay(g.target.path,d.date)]));
   const archive=representedDay(g.target.path,'');
   for(const v of knownValues)archive.add(v);
   let earlier='';for(const r of g.archive){const content=await rowText(r,archive);if(content)earlier+='<div class="faction-account">'+content+'</div>';}
   if(earlier)days+=fold('Earlier descriptions (date not recorded)',earlier);
  }
  return fold(c.dateLink(g.target,g.target.title)+' <span class="chapter-count">'+g.dates.length+' sessions</span>',days,'npc-event-card');
 };
 html+=section('Events and interactions',m.events.length?'<div class="session-entry-list">'+(await Promise.all(m.events.map(eventGroup))).join('')+'</div>':empty('No dated NPC-specific event account recorded. Scene context is listed separately.'));
 if(m.quests.length)html+=section('Quest involvement','<div class="session-entry-list">'+(await Promise.all(m.quests.map(eventGroup))).join('')+'</div>');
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
 const additional=async(rows:CoreRow[])=>{let result='';for(const r of rows){const content=await rowText(r);if(content)result+=fold(esc(r.date)+' · '+esc(r.record.title??humanLabel(r.record.section??r.field)),content);}return result;};
 if(m.direct.length||m.references.length)html+=section('Other recorded activity and references',(m.direct.length?fold('Other explicitly recorded NPC activity ('+m.direct.length+')',await additional(m.direct)):'')+(m.references.length?fold('Recorded mentions ('+m.references.length+')',await additional(m.references)):''));
 let storedHistory='';
 if(record(d.npc_events))for(const [key,x] of Object.entries(d.npc_events))if(record(x)&&policy.isPublicRecord(x)){
  const target=c.resolve(linkTarget(key)),scope=target?target.path:key;
  const seen=representedDay(scope,'');
  // Stored NPC notes often repeat the precise migrated Event account. The
  // archive has no independently established date: compare only same Event,
  // retain any novel outcome, locations or characters, and never infer a date.
  const group=m.events.find(g=>g.target.path===target?.path);
  if(group)for(const day of group.dates)for(const v of representedDay(scope,day.date))seen.add(v);
  const content=await archiveFacts([['Stored narrative',x.summary],['Locations',x.locations],['Characters',x.characters],['Outcome',x.outcome],['Relationship changes',x.relationship_changes]],seen);
  if(content)storedHistory+=fold(await c.value(key),content);
 }
 for(const x of npcTimeline(note,c.notes)){
  // Only the exact same Event/Quest and authored session date can suppress
  // a stored dated activity; identical prose for different dates stays.
  const seen=representedDay(x.page.path,x.date),content=newValues(x.activity,seen);
  if(known(content))storedHistory+=fold(esc(x.formattedDate)+' · '+c.dateLink(x.page,x.page.title),await c.value(content));
 }
 if(m.archived.length){
  let archive='';for(const r of m.archived){const content=await rowText(r);if(content)archive+=fold(esc(r.record.title??String(r.record.section??'Earlier recorded account').replace(/_/g,' ')),content);}
  if(archive)storedHistory+=fold('Tracking archive (date unknown)',archive);
 }
 if(storedHistory)html+=section('Historical source references','<p>These are stored note accounts or undated Tracking archives, not additional inferred session events.</p><div class="session-entry-list">'+storedHistory+'</div>');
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
  if(skills||assets)html+=section('Abilities and inventory',(skills?'<h3>Abilities and skills</h3>'+skills:'')+(assets?'<h3>Inventory and assets</h3>'+assets:''));
 }
 if(record(d.revealed_secrets)){
  const personal=await namedReference(d.revealed_secrets.shared_personal),world=await namedReference(d.revealed_secrets.revealed_world),hooks=await namedReference(d.revealed_secrets.plot_hooks);
  if(personal||world||hooks)html+=section('Revealed secrets and knowledge',(personal?'<h3>Shared personal secrets</h3>'+personal:'')+(world?'<h3>Shared world secrets</h3>'+world:'')+(hooks?fold('Private DM plot hooks',hooks):''));
 }
 if(!c.nativeInfobox)html+=section('Related campaign notes',await fields(d,[['Quests','related_quests'],['Locations','related_locations'],['Items','related_items'],['Events','related_events'],['Factions','related_factions'],['NPCs','related_npcs'],['Party members','related_pcs']]));
 if(tail){const legacy=extractLegacyBody(tail);if(legacy.markdown)html+=section('Additional authored notes',await c.markdown(legacy.markdown));}
 return html;
}
