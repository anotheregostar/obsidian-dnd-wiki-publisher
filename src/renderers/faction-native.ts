import {array,record,type Note,type ProjectedNote} from '../core/model.js';
import {dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {projectFaction,factionResolver,type FactionAccount} from '../core/faction-native-projection.js';
import type {EntityPageContext} from './entity-pages.js';
import {renderCarousel} from '../ui/carousel.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const has=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0)&&!(typeof v==='string'&&/^\[?(?:none|unknown)\]?$|^[-—]$/i.test(v.trim()));
const section=(h:string,body:string,theme='blue')=>body?'<section class="entity-section faction-native character-card theme-'+theme+'"><h2>'+h+'</h2>'+body+'</section>':'';
const fold=(title:string,body:string)=>'<details class="faction-extra"><summary>'+title+'</summary>'+body+'</details>';
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const readable=(key:string)=>({motivations_goals:'Motivations & Goals',external_knowledge:'Established External Knowledge'}[key]??key.replace(/_/g,' ').replace(/\b\w/g,x=>x.toUpperCase()));
/** Native-style read-only faction dashboard. The exact existing directional
 * relationship aggregate stays separate from the historical authored map;
 * neither interaction nor mere context can establish membership. */
export async function renderProjectedFaction(note:ProjectedNote,tail:string,c:EntityPageContext,tracking:{activity:string;involvement:string;relationships:string;overview:string},owners:Iterable<Note>):Promise<string>{
 const d=note.data,model=projectFaction(note,owners,c.notes),resolve=factionResolver(note,c.notes);
 for(const code of model.diagnostics)c.diagnostic(code);
 const dateLink=(day:string)=>{
  const expected='1-Campaigns/'+d.campaign+'/1 - Session Summaries/'+day+'/'+d.campaign+' '+day+' Session Summary.md';
  const session=c.notes.find(n=>n.path===expected&&n.data.campaign===d.campaign&&n.data.type==='sessionsummary'&&dateKey(n.data.session_date)===day&&!policy.isHidden(n.data));
  return session?c.dateLink(session,formatDate(day)):esc(formatDate(day));
 };
 const chapter=async(day:string)=>{
  const expected='1-Campaigns/'+d.campaign+'/1 - Session Summaries/'+day+'/'+d.campaign+' '+day+' Session Summary.md';
  const n=c.notes.find(n=>n.path===expected&&n.data.campaign===d.campaign&&n.data.type==='sessionsummary'&&dateKey(n.data.session_date)===day&&!policy.isHidden(n.data));
  return n&&has(n.data.chapter)?'<div>'+await c.value(array(n.data.chapter)[0])+'</div>':'';
 };
 const value=async(v:unknown)=>await c.value(v);
 const bullets=async(items:[string,unknown][])=>'<ul>'+ (await Promise.all(items.filter(([,v])=>has(v)).map(async([label,v])=>'<li><strong>'+esc(readable(label))+':</strong> '+await value(v)+'</li>'))).join('')+'</ul>';
 // Keep the reader presentation compact, just like native table rows. The
 // extra facts remain available behind one contextual disclosure.
 const inline=async(v:unknown)=>(await value(v)).replace(/^<p>|<\/p>\s*$/g,'');
 const rowLabel=async(label:string,v:unknown)=>'<div class="faction-detail-line"><strong>'+esc(label)+':</strong> '+await inline(v)+'</div>';
 const detail= (label:string,body:string)=>body?'<details class="faction-inline-details"><summary aria-label="'+esc(label)+'" title="'+esc(label)+'"> <span class="faction-detail-chevron" aria-hidden="true"></span></summary>'+body+'</details>':'';
 const compactAccount=async(a:FactionAccount)=>{
  let body='';
  if(a.event||a.eventRef)body+=await rowLabel('Related event',a.event?'[['+a.event.path+'|'+a.event.title+']]':a.eventRef);
  for(const item of a.metadata.filter(m=>m.label==='Outcome'))body+=await rowLabel('Outcome',item.value);
  return body;
 };
 const image=await renderCarousel(note,c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<aside class="infobox">'+image+await bullets([['Faction type',d.faction_type],['Alignment',d.alignment],['Influence',d.influence_scope],['Status',d.status]])+'</aside>';
 if(!c.nativeInfobox&&!image&&has(d.primary_image))html+='<p class="journal-empty">Illustration unavailable in this preview.</p>';
 let overview=model.overview?await value(model.overview.value):'';
 html+=section('Current Overview',overview||'<p>No faction overview recorded.</p>');
 const identity=Array.isArray(d.faction_identity)?d.faction_identity.flatMap(v=>record(v)&&policy.isPublicRecord(v)&&typeof v.label==='string'?[[v.label,v.text] as [string,unknown]]:[]):record(d.faction_identity)?Object.entries(d.faction_identity):[];
 if(identity.some(([,v])=>has(v)))html+=section('Faction Identity',await bullets(identity));
 const assetKeys=['magical_assets','military_power','political_leverage','economic_influence','special_assets'];
 if(record(d.assets_capabilities)&&assetKeys.some(k=>has((d.assets_capabilities as Record<string,unknown>)[k])))html+=section('Assets &amp; Capabilities',await bullets(assetKeys.map(k=>[k,(d.assets_capabilities as Record<string,unknown>)[k]])),'cyan');
 html='<div class="character-profile-stack">'+html+'</div>';
 const members=array(d.known_members).filter(has);
 const affiliations=c.notes.filter(n=>['npc','player','pc','character'].includes(String(n.data.type).toLowerCase())&&n.data.campaign===d.campaign&&!policy.isHidden(n.data)&&array(n.data.affiliations).some(v=>resolve(v,['faction'])?.path===note.path)).sort((a,b)=>a.title.localeCompare(b.title));
 let membership=members.length?'<h3>Known members (faction note)</h3>'+await value(members):'';
 if(affiliations.length)membership+='<h3>Affiliations recorded on character notes</h3><ul>'+affiliations.map(n=>'<li>'+c.dateLink(n,n.title)+'</li>').join('')+'</ul>';
 if(!c.nativeInfobox)html+=section('Membership and affiliations',(membership?'<p>Explicitly recorded affiliations, not participation inferred from events.</p>':'')+(membership||'<p>No explicit members or affiliations recorded.</p>'));
 const badge=(status:string,tone?:string)=>'<span class="faction-status-badge faction-status-'+esc(String(tone??status).toLowerCase().replace(/[^a-z0-9-]/g,'-'))+'">'+esc(status||'Unknown')+'</span>';
 let relationRows='';
 for(const group of model.relationships){
  let status=group.hasDated||group.manualOverride?badge(group.statusLabel,group.badge):'';
  let description=group.hasDated||group.manualOverride?'<div class="faction-relationship-description">'+await inline(group.description||'[Unknown]')+'</div>':'';
  for(const entry of group.manualEntries){status+='<div class="faction-manual-variant"><small>'+esc(entry.label??'Stored reference')+'</small>'+badge(entry.statusLabel??entry.status,entry.badge)+'</div>';description+='<div class="faction-manual-variant"><strong>'+esc(entry.label??'Stored reference')+': </strong>'+await inline(entry.description||'[Unknown]')+'</div>';}
  let history='';
  if(group.manualSource?.notes)history+=await rowLabel('Stored notes',group.manualSource.notes);
  if(group.datedDescription)history+=await rowLabel('Recorded relationship',group.datedDescription);
  if(group.history.length){history+='<ol class="faction-relationship-history">';for(const entry of group.history){history+='<li><strong>'+dateLink(entry.date)+'</strong><div>'+await inline(entry.interaction)+'</div>';for(const [label,values] of [['Development',entry.change],['Event',entry.events],['Location',entry.locations],['Other participants',entry.participants],['Outcome',entry.outcome],['Notes',entry.notes]] as [string,string[]|undefined][])if(values?.length)history+=await rowLabel(label,values.join(' · '));history+='</li>';}history+='</ol>';}
  description+=detail(group.hasDated?'Notable interactions':'Details',history);
  relationRows+='<tr><td>'+await inline('[['+group.counterpart.path+'|'+group.counterpart.basename+']]')+'</td><td>'+status+'</td><td>'+description+'</td></tr>';
 }
 // Resolve both recorded and note-authored references into one table; an
 // unresolvable identity is not a valid relationship row.
 let relations=relationRows?'<table class="quest-history-table faction-relationship-table"><thead><tr><th>Related Entity</th><th>Status</th><th>Relationship Description</th></tr></thead><tbody>'+relationRows+'</tbody></table>':'';
 if(!c.nativeInfobox&&(has(d.primary_allies)||has(d.primary_enemies)))relations+=await bullets([['Stored allies',d.primary_allies],['Stored rivals',d.primary_enemies]]);
 if(relations)html+=section('Faction Relationships',relations,'cyan');
 let activity='';
 for(const group of model.groups.filter(g=>!g.primary.contextOnly)){
  const a=group.primary;
  const title=a.event?c.dateLink(a.event,a.event.title):a.eventRef?await inline(a.eventRef):esc(a.title||'Faction development');
  // Native activity: direct dated account first, then one compact disclosure.
  // Indirect related entities/scenes aren't faction actions and must not be
  // added to the table merely because they appear in the same session.
  let support=await compactAccount(a);
  const additional=group.additional.filter(x=>!x.contextOnly||x.kind==='overview');
  for(const x of additional)support+=await rowLabel('Additional account',x.text);
  activity+='<tr class="faction-activity-row"><td>'+dateLink(group.date)+await chapter(group.date)+'</td><td>'+title+'</td><td>'+await value(a.text)+detail('Activity details',support)+'</td></tr>';
 }
 let history=activity?'<table class="quest-history-table faction-activity-table"><thead><tr><th>Session date / chapter</th><th>Faction Activity</th><th>Development / Outcome</th></tr></thead><tbody>'+activity+'</tbody></table>':'<p>No dated faction activity recorded.</p>';
 html+=section('Significant Faction Activity',history,'cyan').replace('faction-native character-card','faction-native faction-significant character-card');
 let roles='';const filters:{key:string;label:string;count:number}[]=[];
 for(const g of model.roles){
  const key='actor-'+filters.length;filters.push({key,label:g.actor.title,count:1});
  let actions='';
  const days=[...new Set(g.actions.map(a=>a.date))];
  for(const day of days){
   const dated=g.actions.filter(a=>a.date===day),direct=dated.filter(a=>!a.context),contextual=dated.filter(a=>a.context);
   // Direct faction role is authoritative; if none exists, the explicit
   // same-event role is sufficient. Repeated event context isn't another role.
   const selected=direct.length?direct:contextual;
   actions+='<div>'+(days.length>1?'<p class="npc-source-label">'+dateLink(day)+'</p>':'')+(await Promise.all(selected.map(async a=>'<div class="faction-account">'+await value(a.text)+'</div>'))).join('');
   actions+='</div>';
  }
  roles+='<tr class="faction-role-row" data-quest-key="'+key+'"><td>'+c.dateLink(g.actor,g.actor.title)+'</td><td>'+actions+'</td></tr>';
 }
 html+=section('NPC / PC Involvement',roles?'<div data-quest-filter-group><div class="timeline-toolbar"><div class="timeline-filters"><button type="button" data-quest-filter="all" aria-pressed="true">All ('+filters.length+')</button>'+filters.map(f=>'<button type="button" data-quest-filter="'+f.key+'" aria-pressed="false">'+esc(f.label)+' ('+f.count+')</button>').join('')+'</div></div><table class="journal-table faction-role-table"><thead><tr><th>NPC / PC</th><th>Role / Action for this Faction</th></tr></thead><tbody>'+roles+'</tbody></table></div>':'<p>No actor-specific faction involvement recorded.</p>');
 // Render permitted authored lore directly, not under a redundant DM panel.
 // Explicitly hidden nested records stay withheld by the projection policy.
 const lore=record(d.rumors_secrets_hooks)?d.rumors_secrets_hooks:undefined;
 const isPublic=(v:Record<string,unknown>)=>policy.isPublicRecord(v)&&String(v.visibility??'').trim().toLowerCase()!=='hidden'&&(!record(v.wiki)||String(v.wiki.visibility??'').trim().toLowerCase()!=='hidden');
 const privacyKeys=new Set(['visibility','private','dm_only','draft','mycontainer','wiki']);
 const present=(v:unknown)=>v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0);
 const approved=(v:unknown):unknown=>{
  if(Array.isArray(v))return v.map(approved).filter(present);
  if(!record(v))return v;
  if(!isPublic(v))return undefined;
  return Object.fromEntries(Object.entries(v).filter(([k])=>!privacyKeys.has(k.toLowerCase())).map(([k,x])=>[k,approved(x)]).filter(([,x])=>present(x)));
 };
 if(lore&&isPublic(lore)){
  const fields:[string,unknown][]=[['Internal Secrets',approved(lore.internal_secrets)],['External Knowledge',approved(lore.external_knowledge)],['Plot Hooks',approved(lore.plot_hooks)]];
  const rendered=(await Promise.all(fields.filter(([,v])=>has(v)).map(async ([label,v])=>'<li><strong>'+esc(label)+':</strong>'+await value(v)+'</li>'))).join('');
  if(rendered)html+=section('Rumors, Secrets &amp; Hooks','<ul class="faction-lore-list">'+rendered+'</ul>','yellow').replace('faction-native character-card','faction-native faction-lore character-card');
 }
 if(!c.nativeInfobox){
  const pairs:[string,unknown][]=[['Quests',d.related_quests],['NPCs',d.related_npcs],['Party members',d.related_pcs],['Locations',d.related_locations],['Items',d.related_items],['Factions',d.related_factions],['Events',d.related_events],['Sessions',d.related_sessions]];
  if(pairs.some(([,v])=>has(v)))html+=section('Related campaign notes',await bullets(pairs));
 }
 return html;
}
