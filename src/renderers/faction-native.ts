import {array,record,type Note,type ProjectedNote} from '../core/model.js';
import {dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {projectFaction,factionResolver,type FactionAccount} from '../core/faction-native-projection.js';
import type {EntityPageContext} from './entity-pages.js';
import {renderCarousel} from '../ui/carousel.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import {extractLegacyBody} from '../core/legacy-body.js';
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
 const label=(a:FactionAccount)=>a.contextOnly?(a.kind==='overview'?'Recorded overview context':a.kind==='scene'?'Related scene (context only)':'Related faction development (context only)'):a.stored?'Stored faction-note reference':a.kind==='event'?'Faction event account':a.kind==='milestone'?'Faction milestone':'Faction development';
 const meta=async(a:FactionAccount)=>a.metadata.length?'<div class="entity-detail-grid">'+(await Promise.all(a.metadata.map(async m=>'<div class="entity-field"><span>'+esc(m.label)+'</span><div>'+await value(m.value)+'</div></div>'))).join('')+'</div>':'';
 const account=async(a:FactionAccount,heading=true)=>'<div class="faction-account">'+(heading?'<strong>'+esc(label(a))+'</strong>':'')+
  (a.event&&heading?'<div>'+c.dateLink(a.event,a.event.title)+'</div>':a.eventRef&&heading?'<div>'+await value(a.eventRef)+'</div>':'')+await value(a.text)+await meta(a)+'</div>';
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
 const stored=array(d.faction_relationships).filter(record).filter(policy.isPublicRecord);
 let storedRelationships='';
 for(const r of stored){
  if(!has(r.target))continue;
  storedRelationships+='<tr><td>'+await value(r.target)+'</td><td>'+await value(r.status)+'</td><td>'+(has(r.nature)?await value(r.nature):'')+(has(r.notes)?fold('Stored notes',await value(r.notes)):'')+'</td></tr>';
 }
 let relationships=tracking.relationships?'<h3>Recorded directional relationships</h3>'+tracking.relationships:'';
 if(storedRelationships)relationships+='<h3>Stored faction-note relationships</h3><table><thead><tr><th>Faction / entity</th><th>Recorded status</th><th>Nature / notes</th></tr></thead><tbody>'+storedRelationships+'</tbody></table>';
 if(!c.nativeInfobox&&(has(d.primary_allies)||has(d.primary_enemies)))relationships+=await bullets([['Stored allies',d.primary_allies],['Stored rivals',d.primary_enemies]]);
 if(relationships)html+=section('Faction Relationships',relationships,'cyan');
 let activity='';
 for(const group of model.groups.filter(g=>!g.primary.contextOnly)){
  const a=group.primary;
  const title=a.event?c.dateLink(a.event,a.event.title):a.eventRef?await value(a.eventRef):a.contextOnly?esc(label(a)):esc(a.title||'Faction development');
  const supporting=group.additional.length?fold('Additional recorded accounts ('+group.additional.length+')',(await Promise.all(group.additional.map(x=>account(x)))).join('')):'';
  activity+='<tr class="faction-activity-row"><td>'+dateLink(group.date)+await chapter(group.date)+'</td><td>'+title+'</td><td>'+await account(a,false)+supporting+'</td></tr>';
 }
 let history=activity?'<table class="quest-history-table faction-activity-table"><thead><tr><th>Session date / chapter</th><th>Faction Activity</th><th>Development / Outcome</th></tr></thead><tbody>'+activity+'</tbody></table>':'<p>No dated faction activity recorded.</p>';
 html+=section('Significant Faction Activity',history,'cyan');
 let roles='';const filters:{key:string;label:string;count:number}[]=[];
 for(const g of model.roles){
  if(!g.actions.some(a=>!a.context))continue;
  const key='actor-'+filters.length;filters.push({key,label:g.actor.title,count:1});
  let actions='';
  const days=[...new Set(g.actions.filter(a=>!a.context).map(a=>a.date))];
  for(const day of days){
   const dated=g.actions.filter(a=>a.date===day),direct=dated.filter(a=>!a.context),contextual=dated.filter(a=>a.context);
   const renderAction=async(a:typeof dated[number])=>'<div class="faction-account">'+(a.context?'<p class="npc-source-label">Related Event account (not membership)'+(a.event?' · '+c.dateLink(a.event,a.event.title):'')+'</p>':'')+await value(a.text)+'</div>';
   actions+='<div>'+(days.length>1?'<p class="npc-source-label">'+dateLink(day)+'</p>':'')+(await Promise.all((direct.length?direct:contextual).map(renderAction))).join('');
   if(direct.length&&contextual.length)actions+=fold('Expand related Event accounts',(await Promise.all(contextual.map(renderAction))).join(''));
   actions+='</div>';
  }
  roles+='<tr class="faction-role-row" data-quest-key="'+key+'"><td>'+c.dateLink(g.actor,g.actor.title)+'</td><td>'+actions+'</td></tr>';
 }
 html+=section('NPC / PC Involvement',roles?'<div data-quest-filter-group><div class="timeline-toolbar"><div class="timeline-filters"><button type="button" data-quest-filter="all" aria-pressed="true">All ('+filters.length+')</button>'+filters.map(f=>'<button type="button" data-quest-filter="'+f.key+'" aria-pressed="false">'+esc(f.label)+' ('+f.count+')</button>').join('')+'</div></div><table class="journal-table faction-role-table"><thead><tr><th>NPC / PC</th><th>Role / Action for this Faction</th></tr></thead><tbody>'+roles+'</tbody></table></div>':'<p>No actor-specific faction involvement recorded.</p>');
 // Preserve, but do not broaden, the previously approved DM reference
 // disclosure and exact authored secret / hook fields.
 const lore=record(d.rumors_secrets_hooks)?d.rumors_secrets_hooks:undefined;
 if(lore){
  const external=has(lore.external_knowledge)?'<h3>Established External Knowledge</h3>'+await value(lore.external_knowledge):'';
  const secrets=has(lore.internal_secrets)?'<h3>Internal Secrets</h3>'+await value(lore.internal_secrets):'';
  const hooks=has(lore.plot_hooks)?'<h3>Plot Hooks</h3>'+await value(lore.plot_hooks):'';
  if(external||secrets||hooks)html+=section('Rumors, Secrets &amp; Hooks',external+(secrets||hooks?fold('Private DM reference: secrets and hooks',secrets+hooks):''),'yellow');
 }
 if(!c.nativeInfobox){
  const pairs:[string,unknown][]=[['Quests',d.related_quests],['NPCs',d.related_npcs],['Party members',d.related_pcs],['Locations',d.related_locations],['Items',d.related_items],['Factions',d.related_factions],['Events',d.related_events],['Sessions',d.related_sessions]];
  if(pairs.some(([,v])=>has(v)))html+=section('Related campaign notes',await bullets(pairs));
 }
 return html;
}
