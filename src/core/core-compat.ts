// Isolated DM preview adapter; never an access-control or publication decision.
import sanitizeHtml from 'sanitize-html';
import engine, {type CoreIndex,type CoreRow} from '../vendor/campaign-core/entity-activity-index/engine.js';
import relationships from '../vendor/campaign-core/entity-activity-index/relationships.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
import {parseNote} from './parse.js';
import {projectPCScenes,renderPCSceneTimeline} from './pc-timeline.js';
import {projectLocationHistory,renderLocationHistoryParts} from './location-history.js';
import type {EntityPageContext} from '../renderers/entity-pages.js';
import {array,record,fail,type Diagnostic,type Metadata,type Note,type ProjectedNote,type VaultReader} from './model.js';
import {isDmSummary,isPlayerJournal} from './summaries.js';
import {renderDmBlock} from '../renderers/dm-ledger.js';
import {projectNpc} from './npc-projection.js';
import {projectSessionNative,type SessionProjection} from './session-native-projection.js';
import {renderSessionNative} from '../renderers/session-native.js';
import {basename,dateKey,linkTarget} from './chronology.js';
const {buildIndex,entriesFor,questStatus,questObjectiveModel,latestKnownHolder,itemActivityGroups,itemActivityCategory,itemStateChangeModel}=engine;
const {aggregate}=relationships;
const {isHidden,isSessionRecord}=policy;
export const coreHashes={
 chapter:["dfa3834a3326f3e6986ee082ef137791660c151401c9d0d84bfb226532201710","a4b8dd7937f32baf775476261ca070dc3f11c39d01987afc37f0f4ce922dcacc"],
 faction:['e421f5c8c4f0f8c9e171e1395d5ecab135ce53e89262db3e8c3f3da142788038'],
 item:['416d7fdf6e55d39bb131e0b832559244ec8a949ee906ac8739a885ff1fb543c2'],
 location:['50e14637fc3fe8015241ac8d69c6a3dbd7ddd1622777f05a5c7e52595a76d65a'],
 npc:['26dd167286d042bb5df05c5d754ad24842089848515a7e0b6d9c666db9eef129','6823ae207fbfe21602594f240a40d9992eeed879d8b7115f3891d71f4c5b1d4c'],
 quest:['f8ffc76585a5c9bb887943158dceac74ab4a73123c7c84d37242df3f9a06bdd2','ed7efd11cf6cfce33d0a2c7d6fbce1be45cfcade1e2982dbbf9b86188891bde5'],
 event:['7ea2efd8594a7209a76a37701e402d1aa68eeaf988cb0855761a3de6cb8b37f6','02027d2874597ad57f19eab337be7fc8ede96dd2b1f3c77211ef5bbbcf22773e']
};
const ownerPattern=/^1-Campaigns\/([^/]+)\/1 - Session Summaries\/(\d{4}-\d{2}-\d{2})\/([^/]+)\.md$/;
const campaignOf=(n:Note)=>typeof n.data.campaign==='string'?n.data.campaign:'';
const eligibleOwner=(p:string)=>{const m=ownerPattern.exec(p);return m&&m[3].toLowerCase()===`${m[1]} ${m[2]} session tracking`.toLowerCase()?m:undefined;};
const norm=(s:string)=>s.replace(/\.md$/i,'').toLowerCase();
const texts=(r:Metadata,keys:string[])=>keys.flatMap(k=>r[k]===undefined||r[k]===null||r[k]===''?[]:[[k,r[k]] as [string,unknown]]);
const sectionKeys:Record<string,string[]>={
 mentions:['session_entity_mentions'], locations:['session_location_descriptions','session_entity_mentions'], items:['inventory_log'],
 long_events:['timeline_beats'],long_factions:['session_entity_mentions','entity_activity'],long_quests:['quest_progress'],
 discoveries:['session_discoveries'],decisions:['decisions'],mysteries:['mystery_tracker'],npc_interactions:['npc_relationships'],
 player_actions:['character_arcs','entity_activity'],timeline:['timeline_beats'],highlights:['highlights'],handoff:['tracking_handoff'],
 spotlights:['player_spotlights']
};
const displayKeys=['entity','location','character','npc','quest','item','title','role','description','summary','text','update','status','action','details','change','decision','immediate_outcome','question','clues','interaction','development','first_person_summary','interesting_moments','next_steps','quotes','completed_steps','open_objectives','participants','related_event'];
const fieldLabel=(s:string)=>s.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
export function dynamicFence(name:string):boolean {return /^(?:session-|entity-|campaign-)/i.test(name);}
export class CorePreview {
 private constructor(readonly index:CoreIndex,readonly owners:Map<string,Note>,readonly paths:string[],readonly diagnostics:Diagnostic[],readonly journalActors:Set<string>,readonly historicalOwners:Map<string,Note>,readonly visibleNotes:ProjectedNote[]){}
 private readonly sessionNativeCache=new Map<string,SessionProjection|undefined>();
 static async load(vault:VaultReader,paths:string[],notes:ProjectedNote[],diagnostics:Diagnostic[]):Promise<CorePreview>{
  const campaigns=new Set(notes.map(campaignOf).filter(Boolean).map(s=>s.toLowerCase()));
  const candidates=new Map<string,Note[]>();
  for(const p of paths){
   const m=eligibleOwner(p);if(!m||!campaigns.has(m[1].toLowerCase()))continue;
   try{
    const n=parseNote(p,new TextDecoder().decode(await vault.read(p)));
    if(n.data.wiki && (!record(n.data.wiki)||n.data.wiki.visibility==='hidden'))continue;
    if(isHidden(n.data)||n.data.type!=='sessiontracking'||campaignOf(n)!==m[1]||dateKey(n.data.session_date)!==m[2]){
     diagnostics.push({code:'CORE_TRACKING_OWNER_WITHHELD',severity:'warning'});continue;
    }
    const key=m[1].toLowerCase()+'|'+m[2];
    candidates.set(key,[...(candidates.get(key)??[]),n]);
   }catch{diagnostics.push({code:'CORE_TRACKING_OWNER_INVALID',severity:'warning'});}
  }
  const owners=new Map<string,Note>();for(const [key,c] of candidates) {
   if(c.length!==1){diagnostics.push({code:'CORE_TRACKING_OWNER_AMBIGUOUS',severity:'warning'});continue;}
   owners.set(key,c[0]);
  }
  const index=buildIndex([...owners.values()].map(n=>({path:n.path,frontmatter:n.data})));
  if(index.warnings.length)diagnostics.push({code:'CORE_INDEX_REPORTED_WARNINGS',severity:'warning'});
  const historicalOwners=new Map<string,Note>();
  for(const p of paths){const m=/^1-Campaigns\/([^/]+)\/9 - Historical Records\/(\1) (\d{4}-\d{2}-\d{2}) Historical Record\.md$/.exec(p);if(!m||!campaigns.has(m[1].toLowerCase()))continue;
   try{const n=parseNote(p,new TextDecoder().decode(await vault.read(p)));if(n.data.type!=='sessiontracking'||n.data.campaign!==m[1]||n.data.session_date!==m[3]||![undefined,1].includes(n.data.note_schema_version as number|undefined)||isHidden(n.data)||n.data.wiki&&(!record(n.data.wiki)||n.data.wiki.visibility==='hidden'))continue;historicalOwners.set(p,n);}catch{diagnostics.push({code:'CORE_HISTORICAL_OWNER_INVALID',severity:'warning'});}
  }
  return new CorePreview(index,owners,paths,diagnostics,new Set(notes.filter(n=>['player','pc'].includes(String(n.data.type).toLowerCase())&&n.path.split('/')[1]===campaignOf(n)&&n.path.split('/')[2]==='2 - The Party'&&!isHidden(n.data)).map(n=>n.path)),historicalOwners,notes);
 }
 private resolve(ref:unknown,campaign:string):{path:string;basename:string}|undefined{
  if(typeof ref!=='string'||!ref.trim())return undefined;
  const raw=linkTarget(ref).split('#')[0].trim();if(!raw||raw.includes('\\')||raw.split('/').includes('..'))return undefined;
  const target=norm(raw);
  const candidates=this.paths.filter(p=>p.startsWith('1-Campaigns/')&&p.endsWith('.md'));
  const exact=candidates.filter(p=>norm(p)===target);
  let matches=exact.length?exact:candidates.filter(p=>norm(basename(p))===target);
  if(!exact.length&&matches.length>1){
   const scoped=matches.filter(p=>p.split('/')[1]?.toLowerCase()===campaign.toLowerCase());
   if(scoped.length===1)matches=scoped;
  }
  if(matches.length!==1||matches[0].split('/')[1]?.toLowerCase()!==campaign.toLowerCase())return undefined;
  return {path:matches[0],basename:basename(matches[0])};
 }
 private scopedRows(note:ProjectedNote,includeSnapshots=false):CoreRow[]{
  const campaign=campaignOf(note);
  return entriesFor(this.index,{campaign,target:{path:note.path},resolve:r=>this.resolve(r,campaign),uniqueName:()=>false,sort:'asc'})
   .filter(r=>(isSessionRecord(r.record,r.date)||(includeSnapshots&&r.field==='entity_details'&&r.record.section==='objective'&&r.record.record_scope==='current_status_snapshot'))&&(!r.record.event_date||r.record.event_date===r.date));
 }
 private owner(note:ProjectedNote):Note|undefined{
  const date=dateKey(note.data.session_date);return date?this.owners.get(campaignOf(note).toLowerCase()+'|'+date):undefined;
 }
 private warning(code:string){this.diagnostics.push({code,severity:'warning'});}
 async block(name:string,config:string,note:ProjectedNote,value:(v:unknown)=>Promise<string>):Promise<string>{
  const params=new Map<string,string>();for(const l of config.trim().split(/\r?\n/).filter(Boolean)){
   const m=/^([a-z_]+):\s*(.*?)\s*$/.exec(l.trim());if(!m||params.has(m[1]))return this.unsupported();params.set(m[1],m[2]);
  }
  this.warning('CORE_SESSION_PREVIEW_NOT_PARITY_CERTIFIED');
  const owner=this.owner(note);if(!owner){this.warning('CORE_SESSION_OWNER_MISSING');return '<p>Session Tracking source unavailable for this preview.</p>';}
  const date=dateKey(note.data.session_date)!;
  const keys=[...params.keys()];
  if(isDmSummary(note))return renderDmBlock(name,params,note,owner,value,code=>this.warning(code));
  if(name==='session-player-detail')return this.journalBlock(params,note,owner,date,value);
   // Both canonical legacy and schema-2 Session Summary receivers use the
   // native presentation. Long Summary and journals retain their own adapters.
   // A legacy receiver must explicitly reference its exact dated owner.
   if(note.data.type==='sessionsummary'&&(note.data.note_schema_version===2||Object.hasOwn(note.data,'session_tracking_note'))){
    if(!this.sessionNativeCache.has(note.path))this.sessionNativeCache.set(note.path,projectSessionNative(note,owner,[...this.owners.values()],this.visibleNotes,this.paths));
    const native=this.sessionNativeCache.get(note.path);
    if(!native){this.warning('CORE_SESSION_NATIVE_OWNER_UNVERIFIED');return '<p>Verified Session Tracking source unavailable for this preview.</p>';}
    let selected:string|undefined;
    if(name==='session-dashboard'&&keys.every(k=>['layout','theme','cards'].includes(k))&&params.get('cards')==='party, location, quests, discovery')selected='dashboard';
    if(name==='session-report'&&keys.every(k=>k==='section')&&Object.hasOwn(native.reports,params.get('section')??''))selected=params.get('section');
    if(name==='session-embed'&&keys.every(k=>['view','source'].includes(k))&&['timeline','highlights','handoff','mysteries'].includes(params.get('view')??'')){
     const source=params.get('source');
     if(source&&norm(linkTarget(source.replace(/^["']|["']$/g,'')))!==norm(owner.path))return this.unsupported();
     selected=params.get('view')==='mysteries'?'unresolved':params.get('view');
    }
    if(name==='session-player-highlights'&&keys.every(k=>['quotes','summary'].includes(k))&&['true','false',undefined].includes(params.get('quotes'))&&['full',undefined].includes(params.get('summary')))selected='spotlights';
    if(selected)return renderSessionNative(selected,native,value,params.get('quotes')!=='false');
    return this.unsupported();
   }
  if(name==='session-dashboard'){
   if(keys.some(k=>!['layout','theme','cards'].includes(k))||params.get('cards')!=='party, location, quests, discovery')return this.unsupported();
   const md=owner.data;
   const cards=[['party','Party',md.pcs_present],['location','Location',md.dashboard_location??md.dashboard_key_locations],['quests','Quests',md.quests],['discovery','Discovery',md.dashboard_discovery]] as const;
   const rendered=await Promise.all(cards.map(async ([id,label,v])=>{
    const count=Array.isArray(v)?v.length:0;
    const content=await value(v);
    return '<div class="session-card session-card-'+id+'"><div class="session-card-label">'+label+(count>0?' <span>'+count+'</span>':'')+'</div><div class="session-card-value">'+(content||'<p>Not recorded</p>')+'</div></div>';
   }));
   return '<section class="session-dashboard" aria-label="Session dashboard">'+rendered.join('')+'</section>';
  }
  let section:string|undefined;
  if(name==='session-report'&&keys.every(k=>k==='section'))section=params.get('section');
  if(name==='session-embed'&&keys.every(k=>['view','source'].includes(k))){
   section=params.get('view');
   const source=params.get('source');
   if(source&&norm(linkTarget(source.replace(/^["']|["']$/g,'')))!==norm(owner.path))return this.unsupported();
  }
  if(name==='session-player-highlights'&&keys.every(k=>['quotes','summary'].includes(k))&&['true',undefined].includes(params.get('quotes'))&&['full',undefined].includes(params.get('summary')))section='spotlights';
  if(!section||!Object.hasOwn(sectionKeys,section))return this.unsupported();
  const entries:Metadata[]=[];
  for(const field of sectionKeys[section]){
   for(const r of array(owner.data[field])){
    if(!record(r)||!isSessionRecord(r,date))continue;
    const category=String(r.category??'').toLowerCase();
    const kind=String(r.activity_kind??'').toLowerCase();
    if(section==='locations'&&field==='session_entity_mentions'&&category!=='location')continue;
    if(section==='long_factions'&&field==='session_entity_mentions'&&category!=='faction')continue;
    if(section==='long_factions'&&field==='entity_activity'&&!kind.includes('faction'))continue;
    if(section==='player_actions'&&field==='entity_activity'&&!kind.includes('player')&&!kind.includes('character'))continue;
    entries.push(r);
   }
  }
  if(!entries.length)return '<p>No matching records in this preview.</p>';
  const cards=await Promise.all(entries.map(async (r,i)=>{
   // The header is derived from the same resolved record content; no raw
   // identities, summary invention or truncation. Every existing field stays
   // inside the native, keyboard-operable disclosure.
   const candidate=['title','entity','npc','character','quest','item','location','question'].map(k=>r[k]).find(v=>typeof v==='string'&&v.trim());
   const title=candidate?sanitizeHtml(await value(candidate),{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim():'';
   return '<details class="session-entry"'+(i===0&&section==='timeline'?' open':'')+'><summary><span class="session-entry-step">'+String(i+1).padStart(2,'0')+'</span><span class="session-entry-title">'+(title||'Recorded entry')+'</span></summary><div class="session-entry-inner">'+await this.fields(r,displayKeys,value)+'</div></details>';
  }));
  return '<section class="session-entry-list" aria-label="Session records">'+cards.join('')+'</section>';
 }
 /** Exact owner/date/character selection. No attendance-only attribution, no
  * inference from another character's journal, and no executable plugin code. */
 private async journalBlock(params:Map<string,string>,note:ProjectedNote,owner:Note,date:string,value:(v:unknown)=>Promise<string>){
  if(!isPlayerJournal(note)||[...params.keys()].some(k=>!['section','collapsed'].includes(k))||![undefined,'true','false'].includes(params.get('collapsed')))return this.unsupported();
  const section=params.get('section');
  if(!section||!['changes','moments','quotes','next'].includes(section))return this.unsupported();
  const campaign=campaignOf(note),actor=this.resolve(note.data.character,campaign);
  const missing=(message:string)=>'<p class="journal-empty">'+message+'</p>';
  if(!actor||linkTarget(note.data.character).includes('#')||!this.journalActors.has(actor.path)){this.warning('CORE_JOURNAL_ACTOR_UNAVAILABLE');return missing('Character identity unavailable; no Tracking records displayed.');}
  if(note.data.session_tracking_note!=null&&(linkTarget(note.data.session_tracking_note).includes('#')||this.resolve(note.data.session_tracking_note,campaign)?.path!==owner.path)){this.warning('CORE_JOURNAL_OWNER_MISMATCH');return missing('The journal’s Tracking reference does not match this session.');}
  const own=(r:Metadata)=>this.resolve(r.character,campaign)?.path===actor.path;
  const rows=(key:string)=>array(owner.data[key]).filter((r):r is Metadata=>record(r)&&isSessionRecord(r,date)&&(!r.event_date||r.event_date===date));
  const nested=(v:unknown)=>array(v).filter(x=>typeof x==='string'?!!x.trim():record(x)&&isSessionRecord(x,date)&&(!x.event_date||x.event_date===date));
  const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!['[None]','[Unknown]'].includes(v.trim());
  const select=rows('player_spotlights').filter(own);
  const spotlight=select.length===1&&(!select[0].source_player_summary||this.resolve(select[0].source_player_summary,campaign)?.path===note.path)?select[0]:undefined;
  if(select.length&&!spotlight)this.warning('CORE_JOURNAL_SPOTLIGHT_AMBIGUOUS');
  const arcs=rows('character_arcs').filter(own);
  const opened=params.get('collapsed')==='false'?' open':'';
  const card=async(title:unknown,body:string,ordinal:number)=>'<details class="session-entry"'+opened+'><summary><span class="session-entry-step">'+String(ordinal).padStart(2,'0')+'</span><span class="session-entry-title">'+(sanitizeHtml(await value(title),{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim()||'Recorded entry')+'</span></summary><div class="session-entry-inner">'+body+'</div></details>';
  const textRows=async(v:unknown)=>{const out:string[]=[];for(const x of nested(v)){const t=typeof x==='string'?x:record(x)?x.text??x.observation:undefined;if(clean(t))out.push('<li>'+await value(t)+'</li>');}return out.length?'<ul>'+out.join('')+'</ul>':'';};
  const evidence=async(v:unknown)=>{const html=await textRows(v);return html?'<div><strong>Recorded evidence:</strong>'+html+'</div>':'';};
  const cards:string[]=[];
  if(section==='changes'){
   for(const arc of arcs.filter(a=>clean(a.development)&&!['unchanged','unknown'].includes(String(a.change??'').toLowerCase()))){
    cards.push(await card(arc.title??'Character development',await this.fields(arc,['change','status','development','known_goal','prior_state','interpretation','next_step','related_quests'],value)+await evidence(arc.evidence),cards.length+1));
   }
  }else if(section==='moments'){
   // Directly stored character moments take precedence. Explicitly attributed
   // highlight quotes and supported arc evidence can be shown as separate
   // recorded accounts without assigning other participants' actions to the PC.
   for(const m of nested(spotlight?.interesting_moments)){
    const text=typeof m==='string'?m:record(m)?m.text:undefined;
    if(!clean(text))continue;
    const details=record(m)?await this.fields(m,['context','location','related_events','related_event'],value):'';
    // The actual moment is immediately readable, not hidden under repeated
    // generic "Memorable moment" labels. Only supplemental detail collapses.
    cards.push('<div class="journal-moment"><span class="session-entry-step">'+String(cards.length+1).padStart(2,'0')+'</span><div>'+await value(text)+(details?await card(record(m)&&clean(m.title)?m.title:'More details',details,cards.length+1):'')+'</div></div>');
   }
   for(const h of rows('highlights')){
    const attributed=this.resolve(h.character??h.actor,campaign)?.path===actor.path;
    const spoken=this.resolve(h.quote_speaker,campaign)?.path===actor.path&&clean(h.quote);
    if(!attributed&&!spoken)continue;
    const content=(attributed?await this.fields(h,['summary','location','related_events','related_event'],value):'')+(spoken?'<div><strong>Recorded quote:</strong> '+await value(h.quote)+'</div>':'');
    if(content)cards.push(await card(h.title??'Recorded highlight',content,cards.length+1));
   }
   if(!cards.length){
    for(const arc of arcs){if(!clean(arc.development))continue;const e=await evidence(arc.evidence);if(e)cards.push(await card(arc.title??'Recorded development',await this.fields(arc,['development'],value)+e,cards.length+1));}
   }
  }else if(section==='quotes'){
   for(const q of nested(spotlight?.quotes)){
    if(!record(q)||!clean(q.text))continue;
    if(q.speaker!=null&&this.resolve(q.speaker,campaign)?.path!==actor.path)continue;
    if(q.quote_speaker!=null&&this.resolve(q.quote_speaker,campaign)?.path!==actor.path)continue;
    cards.push('<blockquote class="journal-quote">'+await value(q.text)+(clean(q.context)?'<div class="journal-quote-context"><strong>Context:</strong> '+await value(q.context)+'</div>':'')+'</blockquote>');
   }
  }else if(section==='next'){
   const steps=await textRows(spotlight?.next_steps);
   if(steps)return '<section class="journal-next"><h4>Recorded next steps</h4>'+steps+'</section>';
   for(const arc of arcs)if(clean(arc.next_step))cards.push(await card(arc.title??'Recorded next step',await this.fields(arc,['next_step','related_quests'],value),cards.length+1));
   // Existing quest-associated handoffs are party follow-ups, not private intent.
   const linked=new Set(arcs.flatMap(a=>array(a.related_quests)).map(q=>this.resolve(q,campaign)?.path).filter(Boolean));
   if(linked.size)for(const h of rows('tracking_handoff')){
    if(!clean(h.summary)||String(h.status??'open').toLowerCase()==='closed'||!h.thread_id)continue;
    const threads=rows('continuity_threads').filter(t=>t.id===h.thread_id);
    if(threads.length!==1||!array(threads[0].related_quests).some(q=>linked.has(this.resolve(q,campaign)?.path)))continue;
    cards.push(await card('Related party follow-up',await this.fields(h,['summary','status'],value)+await this.fields(threads[0],['title','related_quests'],value),cards.length+1));
   }
  }
  if(!cards.length){
   if(!spotlight&&['moments','quotes','next'].includes(section)){this.warning('CORE_JOURNAL_SPOTLIGHT_MISSING');return missing('No matching recorded character spotlight for this session.');}
   return missing('No matching entries recorded for this session.');
  }
  return '<section class="'+(section==='quotes'?'journal-quotes':'session-entry-list')+'" aria-label="Recorded character '+section+'">'+cards.join('')+'</section>';
 }
 private unsupported(){this.warning('CORE_DYNAMIC_BLOCK_UNSUPPORTED');return '<p>Unsupported Campaign Core block; omitted from this local preview.</p>';}
 private async fields(data:Metadata,keys:string[],value:(v:unknown)=>Promise<string>){
  return (await Promise.all(texts(data,keys).map(async ([k,v])=>'<div><strong>'+fieldLabel(k)+':</strong> '+await value(v)+'</div>'))).join('');
 }
 async locationHistory(note:ProjectedNote,c:EntityPageContext){const model=projectLocationHistory(note,this.owners.values(),c.notes,this.historicalOwners.values());return {...await renderLocationHistoryParts(model,c),overview:model.overview};}
 async pcSceneTimeline(note:ProjectedNote,c:EntityPageContext){return renderPCSceneTimeline(projectPCScenes(note,this.owners.values(),this.historicalOwners.values(),c.notes),c);}
 async profileHistory(note:ProjectedNote,kind:'character'|'location',value:(v:unknown)=>Promise<string>):Promise<string>{
  const parts=await this.profileHistoryParts(note,kind,value);return parts.timeline+parts.relationships;
 }
 async profileHistoryParts(note:ProjectedNote,kind:'character'|'location',value:(v:unknown)=>Promise<string>,groupDates=false,relationshipsOnly=false):Promise<{timeline:string;relationships:string}>{
  this.warning('CORE_HISTORY_PREVIEW_NOT_PARITY_CERTIFIED');
  const fields=kind==='character'
   ?new Set(['character_arcs','player_spotlights','timeline_beats','session_entity_mentions','entity_details','npc_relationships','inventory_log','quest_progress','entity_activity','highlights','decisions'])
   :new Set(['timeline_beats','session_location_descriptions','session_entity_mentions','entity_details','entity_activity','highlights','quest_progress','inventory_log','decisions']);
  const rows=relationshipsOnly?[]:this.scopedRows(note).filter(r=>fields.has(r.field));
  const moreKeys=[...displayKeys,'scene_type','category','activity_kind','known_goal','prior_state','short_summary','location_description','outcome','to_holder','from_holder','related_quests','related_factions','related_npcs','related_pcs','related_locations','related_items'];
  let html='';
  if(rows.length){
   html='<section class="entity-section"><h2>Related session activity</h2><p>Links and records from canonical Session Tracking. A reference does not by itself establish participation or attendance.</p><div class="session-entry-list">';
   let currentDate='';
   for(const row of (groupDates?[...rows].sort((a,b)=>b.date.localeCompare(a.date)||Number(a.record.order??0)-Number(b.record.order??0)||a.index-b.index):rows)){
    if(groupDates&&row.date!==currentDate){if(currentDate)html+='</div></details>';currentDate=row.date;html+='<details class="pc-session-group"'+(row.date===[...rows].sort((a,b)=>b.date.localeCompare(a.date))[0]?.date?' open':'')+'><summary>'+row.date+'</summary><div class="session-entry-list">';}
    const title=sanitizeHtml(await value(row.label),{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
    html+='<details class="session-entry"><summary><span class="session-entry-step">'+row.date+'</span><span class="session-entry-title">'+(title||fieldLabel(row.field))+'</span></summary><div class="session-entry-inner"><div><strong>Record type:</strong> '+fieldLabel(row.field)+'</div>'+await this.fields(row.record,moreKeys,value)+'</div></details>';
   }
   if(groupDates&&currentDate)html+='</div></details>';
   html+='</div></section>';
  }
  const timeline=html;html='';
  if(kind==='character'){
   const groups=aggregate(this.index.rows,{campaign:campaignOf(note),sourcePath:note.path,resolve:r=>this.resolve(r,campaignOf(note))});
   if(groups.length){
    html+='<section class="entity-section"><h2>Recorded directional relationships</h2><div class="session-entry-list">';
    for(const g of groups){
     const label=sanitizeHtml(await value('[['+g.counterpart.path+']]'),{allowedTags:[],allowedAttributes:{}});
     html+='<details class="session-entry"><summary><span class="session-entry-title">'+label+'</span></summary><div class="session-entry-inner">'+await value('[['+g.counterpart.path+']]')+await value(g.statusLabel)+await value(g.description);
     for(const h of g.history)html+='<div>'+h.date+' '+await value(h.interaction)+'</div>';
     html+='</div></details>';
    }
    html+='</div></section>';
   }
  }
  return {timeline,relationships:html};
 }
 /** Canonical item identity, not a match in unrelated prose. The pinned Core
  * functions decide custody, state and significant activity; current note
  * snapshots remain separate and cannot silently replace recorded movements. */
 /** Private Faction projection: an explicitly linked organization, a member,
  * an actor's documented action and a mere reference have distinct meanings. */
 async factionHistory(note:ProjectedNote,visible:ProjectedNote[],value:(v:unknown)=>Promise<string>,relationshipsOnly=false):Promise<{activity:string;involvement:string;relationships:string;overview:string}>{
  this.warning('CORE_FACTION_PREVIEW_NOT_PARITY_CERTIFIED');
  const campaign=campaignOf(note),known=new Map(visible.filter(n=>campaignOf(n)===campaign&&n.path.split('/')[1]===campaign&&!isHidden(n.data)).map(n=>[n.path,n]));
  const exact=(v:unknown)=>typeof v==='string'&&!linkTarget(v).includes('#')&&this.resolve(v,campaign)?.path===note.path;
  const target=(v:unknown,kinds:string[])=>{
   if(typeof v!=='string'||linkTarget(v).includes('#'))return undefined;
   const path=this.resolve(v,campaign)?.path,found=path?known.get(path):undefined;
   return found&&kinds.includes(String(found.data.type).toLowerCase())?found:undefined;
  };
  const clean=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&!/^\[(unknown|none)\]$/i.test(v.trim());
  const rows:CoreRow[]=[];
  // Read the already-selected canonical owners, including explicit typed
  // names from older source notes. No arbitrary text scan or fuzzy join.
  for(const owner of this.owners.values()){
   if(campaignOf(owner)!==campaign)continue;const date=dateKey(owner.data.session_date);if(!date)continue;
   for(const field of ['entity_details','entity_activity','entity_summary_updates','timeline_beats','session_entity_mentions']){
    const list=owner.data[field];if(!Array.isArray(list))continue;
    const ids=new Map<string,number>();
    for(const rec of list)if(record(rec)&&clean(rec.id))ids.set(rec.id,(ids.get(rec.id)??0)+1);
    for(let index=0;index<list.length;index++){
     const rec=list[index];if(!record(rec)||!isSessionRecord(rec,date)||rec.event_date&&rec.event_date!==date)continue;
     if(clean(rec.id)&&(ids.get(rec.id)??0)>1){if(exact(rec.entity)||array(rec.related_factions).some(exact))this.warning('CORE_FACTION_DUPLICATE_RECORD');continue;}
     rows.push({campaign:campaign.toLowerCase(),date,owner:'sessiontracking',field,kind:field,id:String(rec.id??field+'/'+(index+1)),index,path:owner.path,refs:[],label:String(rec.title??rec.text??rec.summary??rec.role??field),summary:String(rec.text??rec.summary??rec.role??''),record:rec});
    }
   }
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||Number(a.record.order??0)-Number(b.record.order??0)||a.index-b.index);
  const direct=rows.filter(r=>r.field==='timeline_beats'?array(r.record.related_factions).some(exact):r.field==='session_entity_mentions'?String(r.record.category??'').toLowerCase()==='faction'&&exact(r.record.entity):exact(r.record.entity));
  const activityRows=direct.filter(r=>r.field==='entity_activity'||r.field==='entity_summary_updates'||r.field==='timeline_beats'||r.field==='entity_details'&&['event','timeline'].includes(String(r.record.section).toLowerCase()));
  const refRows=rows.filter(r=>r.field==='entity_activity'&&!exact(r.record.entity)&&array(r.record.entities).some(exact));
  const explicitParticipant=rows.filter(r=>r.field==='entity_details'&&r.record.section==='involvement'&&exact(r.record.participant)&&!!target(r.record.entity,['event']));
  const rank=(r:CoreRow)=>r.field==='entity_details'?(r.record.section==='event'?0:1):r.field==='entity_activity'?2:r.field==='timeline_beats'?3:4;
  const bodyText=(r:CoreRow)=>[r.record.text,r.record.summary,r.record.description,r.record.current_overview,r.record.summary_update,r.record.role,r.record.title].find(clean);
  const display=['text','summary','description','current_overview','summary_update','role','title','outcome','relationship_changes','related_event','related_events','location','locations','participants','characters','related_quests'];
  const safeTitle=async(v:unknown)=>sanitizeHtml(await value(v),{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
  let activity='',involvement='';
  if(!relationshipsOnly){
  const account=async(r:CoreRow,related=false)=>{
   const text=bodyText(r);if(!text)return '';
   const eventParticipation=explicitParticipant.includes(r);
   const label=eventParticipation?'Faction participation in an event':related?'Related development':r.field==='timeline_beats'?'Related scene':r.field==='entity_summary_updates'?'Overview update':r.field==='entity_details'?(r.record.section==='event'?'Event account':'Recorded milestone'):'Faction development';
   const keys=display.filter(k=>r.record[k]!==text);
   return '<div class="faction-account"><span class="item-state-label">'+label+'</span>'+await value(text)+(eventParticipation?'<div><strong>Event:</strong> '+await value(r.record.entity)+'</div>':'')+await this.fields(r.record,keys,value)+'</div>';
  };
  const byDate=new Map<string,CoreRow[]>();
  for(const r of [...activityRows,...refRows,...explicitParticipant])if(bodyText(r))byDate.set(r.date,[...(byDate.get(r.date)??[]),r]);

  for(const [date,group] of [...byDate].sort(([a],[b])=>a.localeCompare(b))){
   const sorted=group.sort((a,b)=>Number(refRows.includes(a))-Number(refRows.includes(b))||rank(a)-rank(b)||a.index-b.index);
   const seen=new Set<string>(),distinct=sorted.filter(r=>{const key=JSON.stringify([bodyText(r),...display.filter(k=>r.record[k]!==bodyText(r)).map(k=>r.record[k]),explicitParticipant.includes(r)?r.record.entity:null]);if(seen.has(key))return false;seen.add(key);return true;});
   const first=distinct[0];if(!first)continue;
   const session=visible.filter(n=>campaignOf(n)===campaign&&String(n.data.type).toLowerCase()==='sessionsummary'&&dateKey(n.data.session_date)===date);
   const sessionLink=session.length===1?sanitizeHtml(await value('[['+session[0].path+'|'+date+']]'),{allowedTags:['a','span'],allowedAttributes:{a:['href'],span:['class']},allowedSchemes:[],allowProtocolRelative:false}):date;
   activity+='<section class="faction-day"><h3>'+sessionLink+'</h3>'+await account(first,refRows.includes(first));
   if(distinct.length>1)activity+='<details class="faction-extra"><summary>Additional recorded accounts ('+(distinct.length-1)+')</summary>'+(await Promise.all(distinct.slice(1).map(r=>account(r,refRows.includes(r))))).join('')+'</details>';
   activity+='</section>';
  }
  if(!activity)activity='<p>No dated faction activity recorded.</p>';
  const mentions=direct.filter(r=>r.field==='session_entity_mentions'||r.field==='entity_details'&&r.record.section==='session_mention_context');
  if(mentions.length){
   activity+='<details class="faction-extra"><summary>Other explicit faction references ('+mentions.length+')</summary>';
   for(const r of mentions)activity+='<div class="faction-account"><span class="item-state-label">'+r.date+' · Reference only</span>'+await value(bodyText(r))+'</div>';
   activity+='</details>';
  }
  // Preserve actor-specific roles only when the source explicitly names the
  // actor and faction, or an Event linked by that faction in the same session
  // explicitly links the faction in that actor's recorded action.
  const eventKey=(r:CoreRow,v:unknown)=>{const event=target(v,['event']);return event?r.path+'|'+r.date+'|'+event.path:'';};
  const events=new Set(direct.map(r=>eventKey(r,r.record.related_event)).filter(Boolean));
  const hasFactionLink=(v:unknown)=>typeof v==='string'&&[...v.matchAll(/\[\[([^\]\n]+)\]\]/g)].some(m=>exact('[['+m[1]+']]'));
  const actorRows=direct.filter(r=>r.field==='entity_details'&&['involvement','relationship'].includes(String(r.record.section).toLowerCase()));
  const eventRows=rows.filter(r=>r.field==='entity_details'&&r.record.section==='involvement'&&events.has(eventKey(r,r.record.entity))&&hasFactionLink(r.record.text));
  const actors=new Map<string,{actor:ProjectedNote;actions:{row:CoreRow;text:string;event:string}[]}>();
  for(const r of [...actorRows,...eventRows]){
   const rec=r.record,actor=target(rec.participant??rec.target??rec.related_entity,['npc','pc','player','character']);
   const text=[rec.text,rec.interaction].find(clean);if(!actor||!text||rec.relationship_duplicate_of||rec.relationship_change==='mention')continue;
   const event=eventKey(r,actorRows.includes(r)?rec.related_event:rec.entity),g=actors.get(actor.path)??{actor,actions:[]};
   if(!g.actions.some(a=>a.row.date===r.date&&a.text.trim()===text.trim()&&a.event===event))g.actions.push({row:r,text,event});
   actors.set(actor.path,g);
  }

  for(const {actor,actions} of [...actors.values()].sort((a,b)=>a.actor.title.localeCompare(b.actor.title))){
   involvement+='<details class="session-entry"><summary><span class="session-entry-title">'+await safeTitle('[['+actor.path+']]')+'</span><span class="faction-count">'+actions.length+'</span></summary><div class="session-entry-inner">'+await value('[['+actor.path+']]');
   for(const {row,text} of actions.sort((a,b)=>a.row.date.localeCompare(b.row.date)||a.row.index-b.row.index))involvement+='<div class="faction-account"><span class="item-state-label">'+row.date+'</span>'+await value(text)+'</div>';
   involvement+='</div></details>';
  }
  involvement=involvement?'<p>Recorded actions and interactions, not inferred membership.</p><div class="session-entry-list">'+involvement+'</div>':'<p>No actor-specific faction involvement recorded.</p>';
  }
  // Only the organization's outgoing directional records. Do not equate
  // interaction-only records with status changes or invent reverse attitudes.
  const relationRows=direct.filter(r=>r.field==='entity_details'&&r.record.section==='relationship');
  const groups=aggregate(relationRows,{campaign,sourcePath:note.path,resolve:r=>{const t=target(r,['faction','npc','player','pc','character']);return t?{path:t.path,basename:t.title}:exact(r)?{path:note.path,basename:note.title}:undefined;}});
  let relations='';
  for(const g of groups){
   relations+='<details class="session-entry"><summary><span class="session-entry-title">'+await safeTitle('[['+g.counterpart.path+']]')+'</span><span class="faction-count">'+await safeTitle(g.statusLabel)+'</span></summary><div class="session-entry-inner"><div><strong>Recorded direction:</strong> '+await value('[['+note.path+']]')+' → '+await value('[['+g.counterpart.path+']]')+'</div>'+await value(g.description);
   for(const h of g.history)relations+='<div class="faction-account"><span class="item-state-label">'+h.date+'</span>'+await value(h.interaction)+await this.fields(Object.fromEntries(Object.entries({change:h.change,locations:h.locations,events:h.events,participants:h.participants,notes:h.notes,outcome:h.outcome}).filter(([,v])=>Array.isArray(v)&&v.length)),['change','locations','events','participants','notes','outcome'],value)+'</div>';
   relations+='</div></details>';
  }
  const overview=direct.filter(r=>r.field==='entity_summary_updates'&&clean(r.record.current_overview)).at(-1);
  return {activity,involvement,relationships:relations?'<div class="session-entry-list">'+relations+'</div>':'',overview:overview&&!relationshipsOnly?'<div class="faction-account"><span class="item-state-label">Recorded overview · '+overview.date+'</span>'+await value(overview.record.current_overview)+'</div>':''};
 }
 async itemHistory(note:ProjectedNote,value:(v:unknown)=>Promise<string>,stateOnly=false):Promise<{state:string;activity:string;current:{custody:ReturnType<typeof latestKnownHolder>;states:ReturnType<typeof itemStateChangeModel>['states'];holderDiffers:boolean}}>{
  this.warning('CORE_ITEM_PREVIEW_NOT_PARITY_CERTIFIED');
  const campaign=campaignOf(note);
  const exact=(v:unknown)=>typeof v==='string'&&!linkTarget(v).includes('#')&&this.resolve(v,campaign)?.path===note.path;
  const direct=(r:CoreRow)=>{
   if(r.field==='inventory_log')return exact(r.record.item);
   if(r.field==='entity_details')return (exact(r.record.item)||exact(r.record.entity))&&(!r.record.item||exact(r.record.item))&&(!r.record.entity||exact(r.record.entity));
   if(r.field==='session_entity_mentions')return exact(r.record.entity)&&String(r.record.category??'').toLowerCase()==='item';
   return false;
  };
  const scope=this.scopedRows(note),matched=new Set(scope);
  const rows=this.index.rows.filter(r=>r.campaign===campaign.toLowerCase()&&isSessionRecord(r.record,r.date)&&(!r.record.event_date||r.record.event_date===r.date)&&(direct(r)||r.field==='timeline_beats'&&matched.has(r)));
  // The shared index deliberately requires a wikilink. A few legacy records
  // instead explicitly store the exact item name in the typed item/entity
  // field. Add read-only view rows only for uniquely resolved direct names;
  // never promote an incidental mention, an alias, or an undated snapshot.
  const have=new Set(rows.map(r=>r.path+'|'+r.field+'|'+r.index));
  for(const owner of this.owners.values()){
   if(campaignOf(owner)!==campaign)continue;
   const date=dateKey(owner.data.session_date);if(!date)continue;
   for(const field of ['inventory_log','entity_details','session_entity_mentions']){
    const list=owner.data[field];if(!Array.isArray(list))continue;
    for(let index=0;index<list.length;index++){
     const rec=list[index];if(!record(rec)||!isSessionRecord(rec,date)||rec.event_date&&rec.event_date!==date||have.has(owner.path+'|'+field+'|'+index))continue;
     const r:CoreRow={campaign:campaign.toLowerCase(),date,owner:'sessiontracking',field,kind:field,id:String(rec.id??field+'/'+(index+1)),index,path:owner.path,refs:[note.path],label:String(rec.title??rec.text??rec.details??rec.role??field),summary:String(rec.text??rec.details??rec.role??''),record:rec};
     if(direct(r))rows.push(r);
    }
   }
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path)||a.field.localeCompare(b.field)||a.index-b.index);
  const movement=latestKnownHolder(rows),states=itemStateChangeModel(rows);
  let custody=movement;
  // A dated report of a pre-existing holder is not a custody movement. Only
  // an explicit, confirmed marker can supersede older movement evidence.
  // Same-day or later movements and conflicting confirmations stay reviewable.
  const confirmations=rows.filter(r=>r.field==='inventory_log'&&r.record.action==='updated'&&r.record.custody==='holder_confirmed'&&r.record.certainty==='confirmed'&&typeof r.record.to_holder==='string'&&engine.wikilinks(r.record.to_holder).length===1&&this.resolve(r.record.to_holder,campaign));
  const lastConfirmation=confirmations.at(-1);
  if(lastConfirmation&&!rows.some(r=>r.field==='inventory_log'&&r.date>=lastConfirmation.date&&engine.isItemCustodyMovement(r.record))){
   const same=confirmations.filter(r=>r.date===lastConfirmation.date);
   const targets=new Set(same.map(r=>this.resolve(r.record.to_holder as string,campaign)?.path));
   if(targets.size===1){
    const holder=engine.wikilinks(lastConfirmation.record.to_holder)[0];
    custody={status:'holder',holder,date:lastConfirmation.date,text:`Last explicitly confirmed holder: [[${holder}]] (confirmation on ${lastConfirmation.date}; transfer date not established by this record).`};
   }else custody={status:'unconfirmed',date:lastConfirmation.date,text:'Conflicting holder confirmations on the same date; current holder requires review.'};
  }
  let holderDiffers=false;
  let state='<div class="item-custody"><span class="item-state-label">Tracking custody</span>'+await value(custody.text)+'</div>';
  if(custody!==movement)state+='<div class="item-custody"><span class="item-state-label">Earlier movement evidence</span>'+await value(movement.text)+'</div>';
  if(custody.status==='holder'&&custody.holder&&typeof note.data.current_holder==='string'){
   const recorded=this.resolve(custody.holder,campaign),stored=this.resolve(note.data.current_holder,campaign);
   if(recorded&&stored&&recorded.path!==stored.path){
    holderDiffers=true;
    this.warning('CORE_ITEM_STORED_CUSTODY_DIFFERS');
    state+='<p class="item-review">Stored holder and last confirmed Tracking holder differ. Review the records; neither value was changed.</p>';
   }
  }
  const stateRows=Object.entries(states.states).filter(([,s])=>s.status!=='unrecorded');
  if(stateRows.length){
   state+='<div class="entity-detail-grid">';
   for(const [key,s] of stateRows){
    state+='<div class="entity-field"><span>'+fieldLabel(key)+(s.date?' · '+s.date:'')+'</span><div>'+await value(s.text??s.status)+(s.value?'<div><strong>'+(s.status==='confirmed'?'Recorded value:':'Last recorded value:')+'</strong>'+await value(s.value)+'</div>':'')+'</div></div>';
   }
   state+='</div>';
  }
  const current={custody,states:states.states,holderDiffers};
  if(stateOnly)return {state,activity:'',current};
  const keys=['title','action','certainty','details','text','summary','session_summary','description','role','category','section','from_holder','to_holder','quantity','recipient_scope','custody','perspective','location','status','state_key','state_value','related_event','related_events','related_quests','participants'];
  const groups=itemActivityGroups(rows);
  const used=new Set<CoreRow>();
  const cards:string[]=[];
  const rowHtml=async(r:CoreRow)=>'<div class="item-record"><strong>'+fieldLabel(r.field)+'</strong>'+await this.fields(r.record,keys,value)+'</div>';
  const labels:Record<string,string>={custody:'Custody movement',use:'Use',outcome:'Acquisition outcome',discovery:'Discovery',identification:'Identification',attunement:'Attunement',location:'Location',state:'State change',milestone:'Milestone',scene:'Related scene',other:'Other activity',active_powers:'Power change'};
  for(const g of groups){
   for(const r of g.rows)used.add(r);
   const cat=g.row.record.action==='updated'&&g.row.record.custody==='holder_confirmed'?'Holder confirmation':labels[g.category]??fieldLabel(g.category);
   const title=sanitizeHtml(await value(g.row.record.title??g.row.record.action??cat),{allowedTags:[],allowedAttributes:{}}).replace(/\s+/g,' ').trim();
   cards.push('<details class="session-entry"><summary><span class="session-entry-step">'+g.row.date+'</span><span class="session-entry-title">'+cat+(title&&title.toLowerCase()!==cat.toLowerCase()?' · '+title:'')+'</span></summary><div class="session-entry-inner">'+(await Promise.all(g.rows.map(rowHtml))).join('')+'</div></details>');
  }
  let activity=cards.length?'<div class="session-entry-list">'+cards.join('')+'</div>':'<p>No significant dated item activity recorded.</p>';
  const mentions=rows.filter(r=>!used.has(r)&&!itemActivityCategory(r));
  if(mentions.length){
   activity+='<details class="item-mentions"><summary>Other explicit item references ('+mentions.length+')</summary><div class="session-entry-list">';
   for(const r of mentions)activity+='<details class="session-entry"><summary><span class="session-entry-step">'+r.date+'</span><span class="session-entry-title">'+fieldLabel(r.field)+'</span></summary><div class="session-entry-inner">'+await rowHtml(r)+'</div></details>';
   activity+='</div></details>';
  }
  return {state,activity,current};
 }
 npcModel(note:ProjectedNote,notes:ProjectedNote[]){return projectNpc(note,notes,this.paths,this.owners);}
 async history(note:ProjectedNote,value:(v:unknown)=>Promise<string>):Promise<string>{
  const type=String(note.data.type); const rows=this.scopedRows(note);
  this.warning('CORE_HISTORY_PREVIEW_NOT_PARITY_CERTIFIED');
  const fieldSet=type==='npc'?['entity_details','timeline_beats','session_entity_mentions','entity_activity']:type==='quest'?['quest_progress','entity_details','timeline_beats']:['timeline_beats','entity_details'];
  let html='<section class="callout"><h2>Campaign Core activity (preview)</h2>';
  if(type==='quest'){
   const progress=this.scopedRows(note,true).filter(r=>r.field==='quest_progress'&&this.resolve(r.record.quest,campaignOf(note))?.path===note.path||r.field==='entity_details'&&r.record.section==='objective'&&this.resolve(r.record.entity,campaignOf(note))?.path===note.path);
   const status=questStatus(progress),objective=questObjectiveModel(progress);
   html+='<h3>Tracking quest status and objectives</h3>'+await value(status.text);
   for(const item of objective.checklist)html+='<div>'+await value(item.status+' — '+item.text)+'</div>';
   for(const [label,items] of [['Completed steps',objective.completedSteps],['Open objectives',objective.openObjectives],['Blockers',objective.blockers]] as const){
    if(items.length)html+='<h4>'+label+'</h4>'+await value(items.map(i=>i.text));
   }
   if(objective.warnings.length){this.warning('CORE_QUEST_OBJECTIVE_REVIEW');html+='<h4>Review required</h4>'+await value(objective.warnings);}
  }
  for(const row of rows.filter(r=>fieldSet.includes(r.field))){
   html+='<section><h3>'+row.date+' · '+fieldLabel(row.field)+'</h3>'+await this.fields(row.record,displayKeys,value)+'</section>';
  }
  if(type==='npc'){
   const groups=aggregate(this.index.rows,{campaign:campaignOf(note),sourcePath:note.path,resolve:r=>this.resolve(r,campaignOf(note))});
   if(groups.length){html+='<h3>Directional relationships</h3>';for(const g of groups){
    html+='<section>'+await value('[['+g.counterpart.path+']]')+await value(g.statusLabel)+await value(g.description);
    for(const h of g.history)html+='<div>'+h.date+' '+await value(h.interaction)+'</div>';html+='</section>';
   }}
  }
  return html+'</section>';
 }
}
