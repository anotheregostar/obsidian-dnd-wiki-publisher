import {array,record,type Metadata,type ProjectedNote} from '../core/model.js';
import {basename,dateKey,formatDate,linkTarget} from '../core/chronology.js';
import {renderCarousel} from '../ui/carousel.js';
import {journalListHtml} from '../ui/journal-list.js';
import {inlineChapter} from '../ui/session-layout.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import {extractLegacyBody} from '../core/legacy-body.js';
import policy from '../vendor/campaign-core/shared/record-policy.js';
export const isCharacterNote=(n:ProjectedNote)=>['player','pc'].includes(String(n.data.type).toLowerCase());
export interface EntityPageContext {
 value(v:unknown):Promise<string>; image(v:unknown):Promise<string>; markdown(v:string):Promise<string>;
 notes:ProjectedNote[]; resolve(reference:string):ProjectedNote|undefined; dateLink(note:ProjectedNote,label:string):string;
 diagnostic(code:string):void;
 nativeInfobox?:boolean;
}
const nonempty=(v:unknown)=>v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0);
const pairs=(d:Metadata,keys:[string,string][])=>keys.filter(([,k])=>nonempty(d[k]));
const section=(title:string,html:string)=>html?'<section class="entity-section"><h2>'+title+'</h2>'+html+'</section>':'';
async function fields(d:Metadata,keys:[string,string][],c:EntityPageContext){
 return (await Promise.all(pairs(d,keys).map(async ([label,k])=>'<div class="entity-field"><span>'+label+'</span><div>'+await c.value(d[k])+'</div></div>'))).join('');
}
const relatedKeys:[string,string][]=[['Quests','related_quests'],['NPCs','related_npcs'],['Party members','related_pcs'],['Locations','related_locations'],['Items','related_items'],['Factions','related_factions'],['Events','related_events'],['Sessions','related_sessions']];
function profile(image:string,fields:string){return '<section class="entity-profile">'+(image?'<div class="entity-portrait">'+image+'</div>':'')+'<div class="entity-detail-grid">'+fields+'</div></section>';}
async function authored(source:string,c:EntityPageContext,label:string){
 if(!source.trim())return '';
 const p=extractLegacyBody(source);
 if(p.omittedBlocks||p.omittedControls)c.diagnostic('LEGACY_AUTHORING_CONTROLS_OMITTED');
 if(p.unterminated)c.diagnostic('LEGACY_BODY_UNTERMINATED_FENCE');
 return p.markdown?section(label,await c.markdown(p.markdown)):'';
}
export async function renderCharacter(note:ProjectedNote,c:EntityPageContext,tabs?:{timeline:string;relationships:string;backstory:string;render:(journals:string)=>string}){
 const d=note.data,body=extractLegacyBody(note.body);
 let image='';
 if(nonempty(d.primary_image)||array(d.alternate_images).some(record))image=await renderCarousel(note,c);
 else if(body.images.length===1)image=await renderCarousel({...note,data:{...d,primary_image:body.images[0]}},c);
 else if(body.images.length>1)c.diagnostic('CHARACTER_PORTRAIT_AMBIGUOUS');
 const details=await fields(d,[['Race','race'],['Class','class'],['Level','level'],['Age','age'],['Age group','age_group'],['Gender','gender'],['Status','status'],['Alignment','alignment'],['Role','role'],['Titles','titles'],['Affiliations','affiliations']],c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):profile(image,details);
 if(tabs){
  const overview=(nonempty(d.profile_epithet)?'<h3 class="pc-epithet">'+(await c.value(d.profile_epithet)).replace(/^<p>|<\/p>\s*$/g,'')+'</h3>':'')+await c.value(d.summary)+(nonempty(d.backstory_summary)?'<h3>Background</h3>'+await c.value(d.backstory_summary):'');
  html+=section('Character overview',overview);
 }else {if(nonempty(d.summary))html+=section('Character overview',await c.value(d.summary));html+=await authored(note.body,c,'Character notes and backstory');}
 if(!c.nativeInfobox)html+=section('Related campaign notes','<div class="entity-link-grid">'+await fields(d,relatedKeys,c)+'</div>');
 if(tabs){
  if(nonempty(d.profile_epigraph))html+='<blockquote class="pc-epigraph">'+await c.value(d.profile_epigraph)+'</blockquote>';
  const personality=await fields(d,[['Personality','personality_overview'],['Defining traits','key_traits'],['Motivations','motivations']],c);
  if(personality)html+=section('Personality and motivation','<div class="entity-detail-grid pc-profile-grid">'+personality+'</div>');
  const appearance=await fields(d,[['Appearance','description_appearance'],['Distinctive features and equipment','description_features']],c);
  if(appearance)html+=section('Canonical appearance','<div class="entity-detail-grid pc-profile-grid">'+appearance+'</div>');
 }
 if(tabs)html='<div class="character-profile-stack">'+html+'</div>';
 const journals=c.notes.filter(n=>{
  if(String(n.data.type).toLowerCase()!=='playersummary'||n.data.campaign!==d.campaign||typeof n.data.character!=='string'||!dateKey(n.data.session_date))return false;
  const ref=linkTarget(n.data.character);if(!ref||ref.includes('#'))return false;
  return c.resolve(ref)?.path===note.path;
 }).sort((a,b)=>dateKey(b.data.session_date)!.localeCompare(dateKey(a.data.session_date)!)||a.path.localeCompare(b.path));
 let journalHtml='';
 if(journals.length){
  const rows:string[]=[];
  for(const n of journals){
   const date=dateKey(n.data.session_date)!;
   const session=c.notes.find(q=>q.data.campaign===d.campaign&&String(q.data.type).toLowerCase()==='sessionsummary'&&dateKey(q.data.session_date)===date);
   const chapter=session?.data.chapter??n.data.chapter;
   rows.push('<tr><th scope="row"><div>'+c.dateLink(session??n,formatDate(date))+'</div>'+(nonempty(chapter)?'<div class="journal-chapter">'+await inlineChapter(chapter,c.value)+'</div>':'')+'</th><td>'+await c.value(n.data.summary)+'</td></tr>');
  }
  journalHtml=section('Player journals',journalListHtml(rows,true));
 }
 return html+(tabs?tabs.render(journalHtml):journalHtml);
}
export async function renderFaction(note:ProjectedNote,tail:string,c:EntityPageContext,tracking:{activity:string;involvement:string;relationships:string;overview:string}){
 const d=note.data;
 const detail=await fields(d,[['Faction type','faction_type'],['Alignment','alignment'],['Influence','influence_scope'],['Stored status','status'],['Controlled locations','controlled_locations']],c);
 const overview=nonempty(d.summary)?'<div class="item-overview"><h2>Overview</h2>'+await c.value(d.summary)+'</div>':nonempty(d.description)?'<div class="item-overview"><h2>Overview</h2>'+await c.value(d.description)+'</div>':'';
 const image=await renderCarousel(note,c);let html=c.nativeInfobox?await renderNativeInfobox(note,c,image)+section('Overview',nonempty(d.summary)?await c.value(d.summary):nonempty(d.description)?await c.value(d.description):''):profile(image,detail+overview);
 if(!c.nativeInfobox&&!image&&nonempty(d.primary_image))html+='<p class="journal-empty">Illustration unavailable in this preview.</p>';
 if(nonempty(d.description)&&JSON.stringify(d.description)!==JSON.stringify(d.summary)&&nonempty(d.summary))html+=section('Description',await c.value(d.description));
 if(tracking.overview)html+=section('Latest recorded overview',tracking.overview);
 const memberList=nonempty(d.known_members)?'<div class="entity-field"><span>Known members (faction note)</span><div>'+await c.value(d.known_members)+'</div></div>':'';
 // Affiliations on character notes are separately sourced. Never assume that
 // a related_factions link or scene participation establishes membership.
 const affiliations=c.notes.filter(n=>['npc','player','pc','character'].includes(String(n.data.type).toLowerCase())&&n.data.campaign===d.campaign&&!policy.isHidden(n.data)&&array(n.data.affiliations).some(r=>typeof r==='string'&&!linkTarget(r).includes('#')&&c.resolve(linkTarget(r))?.path===note.path))
  .sort((a,b)=>a.title.localeCompare(b.title));
 const affiliated=affiliations.length?'<div class="entity-field"><span>Affiliations recorded on character notes</span><ul>'+affiliations.map(n=>'<li>'+c.dateLink(n,n.title)+'</li>').join('')+'</ul></div>':'';
 html+=section('Membership and affiliations',memberList||affiliated?'<p>These lists reflect their respective stored notes, rather than participation inferred from an event.</p><div class="entity-link-grid">'+memberList+affiliated+'</div>':'<p>No explicit members or affiliations recorded.</p>');
 if(nonempty(d.faction_identity))html+=section('Faction identity',await c.value(d.faction_identity));
 const assetKeys:[string,string][]=[['Magical assets','magical_assets'],['Military power','military_power'],['Political leverage','political_leverage'],['Economic influence','economic_influence'],['Special assets','special_assets']];
 const assets=record(d.assets_capabilities)?await fields(d.assets_capabilities,assetKeys,c):nonempty(d.assets_capabilities)?await c.value(d.assets_capabilities):'';
 if(assets)html+=section('Assets and capabilities','<div class="entity-detail-grid">'+assets+'</div>');
 const relationships=await fields(d,[['Stored allies','primary_allies'],['Stored rivals','primary_enemies']],c);
 let storedRelations= '';
 for(const r of array(d.faction_relationships).filter(record)){
  const info=await fields(r,[['Status','status'],['Nature','nature'],['Notes','notes']],c);
  if(nonempty(r.target)||info)storedRelations+='<div class="faction-relationship"><div class="faction-relationship-target">'+await c.value(r.target)+'</div><div class="entity-detail-grid">'+info+'</div></div>';
 }
 if(relationships||storedRelations||tracking.relationships)html+=section('Faction relationships',(relationships||storedRelations?'<h3>Stored faction-note relationships</h3><div class="entity-link-grid">'+relationships+'</div>'+storedRelations:'')+(tracking.relationships?'<h3>Recorded directional relationships</h3>'+tracking.relationships:''));
 html+=section('Significant faction activity',tracking.activity);
 html+=section('NPC / PC involvement',tracking.involvement);
 const lore=record(d.rumors_secrets_hooks)?d.rumors_secrets_hooks:undefined;
 if(lore&&!policy.isHidden(lore)&&lore.visibility!=='hidden'){
  const visible=(v:unknown):unknown=>Array.isArray(v)?v.map(visible).filter(nonempty):record(v)?policy.isHidden(v)||v.visibility==='hidden'?undefined:Object.fromEntries(Object.entries(v).filter(([k])=>!['private','dm_only','visibility','draft','mycontainer'].includes(k)).map(([k,value])=>[k,visible(value)]).filter(([,value])=>nonempty(value))):v;
  let loreBody='';
  for(const [label,key] of [['Internal Secrets','internal_secrets'],['External Knowledge','external_knowledge'],['Plot Hooks','plot_hooks']]){
   const v=visible(lore[key]);if(nonempty(v))loreBody+='<h3>'+label+'</h3>'+await c.value(v);
  }
  if(loreBody)html+='<section class="entity-section character-card theme-yellow faction-lore"><h2>Rumors, Secrets &amp; Hooks</h2>'+loreBody+'</section>';
 }
 const timeline=nonempty(d.timeline)?'<details class="session-entry"><summary><span class="session-entry-title">Stored faction timeline</span></summary><div class="session-entry-inner">'+await c.value(d.timeline)+'</div></details>':'';
 let events='';
 if(record(d.npc_events))for(const [ref,entry] of Object.entries(d.npc_events)){
  if(!nonempty(entry))continue;
  events+='<details class="session-entry"><summary><span class="session-entry-title">'+await c.value(ref)+'</span></summary><div class="session-entry-inner">'+await c.value(entry)+'</div></details>';
 }
 if(timeline||events)html+=section('Historical faction-note accounts','<p>Preserved as recorded in the Faction note, separate from dated Tracking activity.</p><div class="session-entry-list">'+timeline+events+'</div>');
 const links=await fields(d,relatedKeys,c);if(!c.nativeInfobox&&links)html+=section('Related campaign notes','<div class="entity-link-grid">'+links+'</div>');

 return html;
}
export async function renderItem(note:ProjectedNote,tail:string,c:EntityPageContext,tracking:{state:string;activity:string}){
 const d=note.data;
 const details=await fields(d,[['Item type','item_type'],['Rarity','rarity'],['Stored status','status'],['First seen','first_appearance'],['Discovered in','discovered_in'],['Found in','found_in']],c);
 const image=await renderCarousel(note,c);
 const overview=nonempty(d.summary)?'<div class="item-overview"><h2>Overview</h2>'+await c.value(d.summary)+'</div>':'';
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image)+section('Overview',nonempty(d.summary)?await c.value(d.summary):''):profile(image,details+overview);
 if(!c.nativeInfobox&&!image&&nonempty(d.primary_image))html+='<p class="journal-empty">Illustration unavailable in this preview.</p>';
 const seen=new Set<string>(nonempty(d.summary)?[JSON.stringify(d.summary)]:[]);
 for(const [label,key] of [['Description','description'],['General description','general_description'],['Short description','short_description']]){
  const v=d[key];if(!nonempty(v))continue;
  const fingerprint=JSON.stringify(v);if(seen.has(fingerprint))continue;seen.add(fingerprint);html+=section(label,await c.value(v));
 }
 const ability=nonempty(d.abilities)?'<h3>Abilities</h3>'+await c.value(d.abilities):'';
 const properties=nonempty(d.properties)?'<h3>Properties</h3>'+await c.value(d.properties):'';
 html+=section('Abilities and properties',ability+properties);
 const stored=await fields(d,[['Stored holder','current_holder'],['Stored owner','owner'],['Previous holders','previous_holders'],['Attunement','attunement']],c);
 const stateKeys:[string,string][]=[['Location','location'],['Attunement','attunement'],['Knowledge level','knowledge_level'],['Active powers','active_powers'],['Condition','condition'],['Identification','identification']];
 const stateData=record(d.current_state)?d.current_state:undefined;
 const stateFields=stateData?await fields(stateData,stateKeys,c):'';
 const stateExtras=stateData?Object.fromEntries(Object.entries(stateData).filter(([key,v])=>!stateKeys.some(([,k])=>k===key)&&nonempty(v))):{};
 const storedState=stateData?(stateFields?'<div class="entity-detail-grid item-state-grid">'+stateFields+'</div>':'')+(Object.keys(stateExtras).length?await c.value(stateExtras):''):nonempty(d.current_state)?await c.value(d.current_state):'';
 html+=section('Current state',tracking.state+(stored||storedState?'<div class="item-stored"><h3>Stored item-note state</h3><p>These values are from the item note, separate from dated activity.</p><div class="entity-detail-grid">'+stored+'</div>'+storedState+'</div>':''));
 html+=section('Significant activity',tracking.activity);
 const lore=record(d.history_lore)?d.history_lore:undefined;
 if(lore){
  const history=nonempty(lore.known_history)?'<h3>Known history</h3>'+await c.value(lore.known_history):'';
  const rumors=nonempty(lore.rumors_legends)?'<h3>Rumors and legends</h3>'+await c.value(lore.rumors_legends):'';
  const extras=Object.fromEntries(Object.entries(lore).filter(([k,v])=>!['known_history','rumors_legends'].includes(k)&&nonempty(v)));
  html+=section('History and lore',history+rumors+(Object.keys(extras).length?await c.value(extras):''));
 }else if(nonempty(d.history_lore))html+=section('History and lore',await c.value(d.history_lore));
 const storedHistory=nonempty(d.ownership_history)?'<details class="session-entry"><summary><span class="session-entry-title">Stored ownership history</span></summary><div class="session-entry-inner">'+await c.value(d.ownership_history)+'</div></details>':'';
 const timeline=nonempty(d.timeline)?'<details class="session-entry"><summary><span class="session-entry-title">Stored timeline</span></summary><div class="session-entry-inner">'+await c.value(d.timeline)+'</div></details>':'';
 if(storedHistory||timeline)html+=section('Historical item-note accounts','<p>Preserved from the item note; dates and certainty are as recorded, not inferred.</p><div class="session-entry-list">'+storedHistory+timeline+'</div>');
 const links=await fields(d,relatedKeys,c);if(!c.nativeInfobox&&links)html+=section('Related campaign notes','<div class="entity-link-grid">'+links+'</div>');

 return html;
}
export async function renderLocation(note:ProjectedNote,tail:string,c:EntityPageContext,projectedHistory?:{encounters:string;discoveries:string;overview?:string}){
 const d=note.data;
 const details=await fields(d,[['Status','status'],['Terrain','terrain_type'],['Climate','climate'],['Size / scope','size_scope'],['Type','location_type'],['Subtype','location_subtype'],['Region','region'],['Within','location_container'],['Population','population'],['Ruling power','ruling_power'],['Dominant inhabitants','dominant_inhabitants'],['Known factions','known_factions'],['Primary factions','primary_factions'],['Resources','key_resources']],c);
 const image=await renderCarousel(note,c);let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):profile(image,details);
 const known=(v:unknown)=>nonempty(v)&&!(typeof v==='string'&&/^\[?(?:unknown|none)\]?$/i.test(v.trim()));
 const seen=new Set<string>();
 const part=async(label:string,v:unknown)=>{if(!known(v))return '';const fingerprint=JSON.stringify(v);if(seen.has(fingerprint))return '';seen.add(fingerprint);return '<h3>'+label+'</h3>'+await c.value(v);};
 let overview=await part('Current Overview',projectedHistory?.overview??d.summary);
 overview+=await part('General Overview',known(d.general_description)?d.general_description:d.description);
 const description=record(d.physical_description)?d.physical_description:undefined;
 if(description){let features='';for(const [label,key] of [['Sensory Details','sensory_details'],['Points of Interest','points_of_interest']])if(known(description[key]))features+='<li><strong>'+label+':</strong>'+await c.value(description[key])+'</li>';if(features)overview+='<h3>Physical Features</h3><ul>'+features+'</ul>';}else if(known(d.physical_description))overview+='<h3>Physical Features</h3>'+await c.value(d.physical_description);
 const safeTitle=String(note.title).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
 html+='<div class="character-profile-stack">'+(overview?'<section class="entity-section character-card location-overview"><h2>'+safeTitle+'</h2>'+overview+'</section>':'');
 const lore=record(d.history_lore)?d.history_lore:undefined;
 let loreBody='';
 if(lore){for(const [label,key] of [['Established Background','known_history'],['Rumors and Legends','rumors_legends']])if(known(lore[key]))loreBody+='<h3>'+label+'</h3>'+await c.value(lore[key]);}else if(known(d.history_lore))loreBody=await c.value(d.history_lore);
 if(loreBody)html+='<section class="entity-section character-card theme-cyan location-lore"><h2>History &amp; Lore</h2>'+loreBody+'</section>';
 const sub=await fields(d,[['Sub-locations','sub_locations'],['Notable locations','notable_locations'],['Notable NPCs','notable_npcs'],['Notable items','notable_items'],['Notable events','notable_events'],...relatedKeys],c);
 if(!c.nativeInfobox&&sub)html+=section('Related campaign notes','<div class="entity-link-grid">'+sub+'</div>');
 // Direct callers without the pinned Tracking projector still keep original data.
 if(projectedHistory===undefined){const historical:[string,string][]=[['Encounters and events','encounters_events'],['Player discoveries','player_discoveries'],['Stored discovery records','eai_discoveries'],['Stored encounter records','eai_encounters'],['Stored timeline','timeline']];let legacy='';for(const [label,key] of pairs(d,historical))legacy+='<details class="session-entry"><summary><span class="session-entry-title">'+label+'</span></summary><div class="session-entry-inner">'+await c.value(d[key])+'</div></details>';if(legacy)html+=section('Stored history and discoveries','<div class="session-entry-list">'+legacy+'</div>');}
 else html+=projectedHistory.encounters;
 html+='</div>';
 if(projectedHistory!==undefined)html+=projectedHistory.discoveries;
 return html;
}
