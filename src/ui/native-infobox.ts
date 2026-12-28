import {record,type ProjectedNote} from '../core/model.js';
// Read-only adaptation of native Campaign Infobox 0.1.35 and ITS Theme.
// No Obsidian or Meta Bind code runs in the exported wiki.
type Row=[string,string,('chips')?];
type Group=[string,Row[]];
type Kind='npc'|'player'|'quest'|'item'|'location'|'event'|'faction';
export const nativeInfoboxSettings={
 npc:{layout:'a',accent:'#82a9d1',bar:'left',label:'NPC'},
 player:{layout:'c',accent:'#78a89b',bar:'left',label:'PC'},
 quest:{layout:'a',accent:'#d7ad60',bar:'top',label:'Quest'},
 item:{layout:'a',accent:'#b39adb',bar:'top',label:'Item'},
 location:{layout:'b',accent:'#70b4ae',bar:'left',label:'Location'},
 event:{layout:'b',accent:'#8a9fdb',bar:'left',label:'Event'},
 faction:{layout:'d',accent:'#d68c94',bar:'left',label:'Faction'},
} as const;
const details:Record<Kind,Group[]>={
 npc:[['Identity',[['Race','race'],['Class','class'],['Age','age'],['Gender','gender'],['Alignment','alignment']]],['Titles and affiliations',[['Titles','titles','chips'],['Affiliations','affiliations','chips']]]],
 player:[['Character identity',[['Player','player'],['Race','race'],['Class','class'],['Subclass','subclass'],['Level','level'],['Age','age'],['Age','age_group'],['Gender','gender'],['Alignment','alignment'],['Role','role']]],['Party and affiliations',[['Party','party'],['Titles','titles','chips'],['Affiliations','affiliations','chips']]]],
 quest:[['Quest details',[['Objective','objective_summary'],['Quest giver','quest_giver'],['Reward','reward_summary'],['First assigned','given_on'],['Last activity','last_updated']]]],
 item:[['Artifact details',[['Item type','item_type'],['Rarity','rarity'],['Stored holder','current_holder'],['First appearance','first_appearance'],['Discovered in','discovered_in'],['Found in','found_in']]]],
 location:[['Location details',[['Terrain','terrain_type'],['Climate','climate'],['Size / scope','size_scope'],['Type','location_type'],['Subtype','location_subtype'],['Region','region'],['Contained in','location_container'],['Population','population'],['Ruling power','ruling_power'],['Inhabitants','dominant_inhabitants'],['Known factions','known_factions','chips'],['Primary factions','primary_factions','chips'],['Resources','key_resources']]]],
 event:[['Event details',[['Event name','name'],['Location','location'],['Dates','session_date'],['Source','source','chips']]]],
 faction:[['Faction details',[['Faction type','faction_type'],['Alignment','alignment'],['Influence','influence_scope'],['Known members','known_members','chips'],['Controlled locations','controlled_locations','chips'],['Stored rivals','primary_enemies','chips'],['Stored allies','primary_allies','chips']]]],
};
const related:Row[]=[['Quests','related_quests','chips'],['NPCs','related_npcs','chips'],['Party members','related_pcs','chips'],['Locations','related_locations','chips'],['Items','related_items','chips'],['Factions','related_factions','chips'],['Events','related_events','chips'],['Sessions','related_sessions','chips']];
const quick:Record<Kind,Row[]>={
 npc:[['Race','race'],['Age','age'],['Status','status']],
 player:[['Race','race'],['Class','class'],['Level','level']],
 quest:[['Status','status'],['Quest giver','quest_giver'],['Assigned','given_on']],
 item:[['Rarity','rarity'],['Stored holder','current_holder'],['Item type','item_type']],
 location:[['Terrain','terrain_type'],['Scope','size_scope'],['Location','location_container']],
 event:[['Location','location'],['Date','session_date'],['Status','status']],
 faction:[['Type','faction_type'],['Influence','influence_scope'],['Member','known_members']],
};
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const has=(v:unknown)=>v!=null&&v!==''&&!(typeof v==='string'&&/^\[?(?:unknown|none|n\/a)\]?\.?$/i.test(v.trim()))&&(!Array.isArray(v)||v.length>0)&&(!record(v)||Object.keys(v).length>0);
function kind(note:ProjectedNote):Kind|undefined{const t=String(note.data.type).toLowerCase().replace(/^pc$/,'player');return Object.hasOwn(nativeInfoboxSettings,t)?t as Kind:undefined;}
type Ctx={value(v:unknown):Promise<string>};
export async function renderNativeInfobox(note:ProjectedNote,c:Ctx,image:string){
 const k=kind(note);if(!k)throw Error('Unsupported native infobox type');
 const d=note.data,cfg=nativeInfoboxSettings[k];
 const renderValue=async(v:unknown,mode?:string)=>{
  if(mode==='chips'&&Array.isArray(v))return '<div class="native-info-chips">'+(await Promise.all(v.filter(has).map(async v=>'<span class="native-info-chip">'+await c.value(v)+'</span>'))).join('')+'</div>';
  return c.value(v);
 };
 const rows=async(items:Row[])=>(await Promise.all(items.filter(([,key])=>has(d[key])&&!(key==='age_group'&&has(d.age))).map(async([label,key,mode])=>'<div class="native-info-row"><span>'+esc(label)+'</span><div>'+await renderValue(d[key],mode)+'</div></div>'))).join('');
 const groups=await Promise.all(details[k].map(async([label,items])=>{const content=await rows(items);return content?'<div class="native-info-group"><div class="native-info-group-title">'+esc(label)+'</div>'+content+'</div>':'';}));
 const linked=await rows(k==='location'?[['Sub-locations','sub_locations','chips'],['Notable locations','notable_locations','chips'],['Notable NPCs','notable_npcs','chips'],['Notable items','notable_items','chips'],['Notable events','notable_events','chips'],...related]:related);
 const status=has(d.status)?await c.value(d.status):'';
 const description=d.description_summary??d.short_description??d.description??(k==='player'?d.summary:undefined);
 const descriptionHtml=has(description)?'<div class="native-info-description">'+await c.value(description)+'</div>':'';
 const tone=/dead|deceased|failed|abandoned/i.test(String(d.status))?'negative':/alive|active|complete|friendly/i.test(String(d.status))?'positive':'neutral';
 const header='<header class="native-info-header"><div class="native-info-topline"><span class="native-info-type">'+cfg.label+'</span>'+(status?'<div class="native-info-status native-info-status-'+tone+'" aria-label="Recorded status">'+status+'</div>':'')+'</div><div class="native-info-title">'+esc(note.title)+'</div>'+(cfg.layout==='b'?'':descriptionHtml)+'</header>';
 const facts=(cfg.layout==='b'||cfg.layout==='d')?(await Promise.all(quick[k].filter(([,key])=>has(d[key])).map(async([label,key])=>'<div class="native-info-fact"><span>'+label+'</span><div>'+await c.value(d[key])+'</div></div>'))).join(''):'';
 const artwork=image?'<div class="native-info-art">'+image+'</div>':has(d.primary_image)?'<p class="journal-empty native-info-art">Illustration unavailable in this preview.</p>':'';
 const tabs='<div class="native-info-tabs" aria-label="Infobox views"><button type="button" data-ci-tab="details" aria-pressed="true">Details</button><button type="button" data-ci-tab="related" aria-pressed="false">Related Notes</button></div>';
 // Without JS both labelled panels remain readable. Script only toggles visibility.
 return '<aside class="wiki-infobox native-info-'+k+' native-layout-'+cfg.layout+' native-bar-'+cfg.bar+(image?'':' native-no-image')+'" aria-label="'+esc(note.title)+' infobox"><div class="native-info-content">'+header+artwork+(facts?'<div class="native-info-facts">'+facts+'</div>':'')+(cfg.layout==='b'?descriptionHtml:'')+tabs+'<div class="native-info-panel" data-ci-panel="details" aria-label="Details">'+(groups.join('')||'<p class="journal-empty">No details recorded.</p>')+'</div><div class="native-info-panel" data-ci-panel="related" aria-label="Related Notes"><div class="native-info-group-title">Stored related notes</div>'+(linked||'<p class="journal-empty">No stored related notes.</p>')+'</div></div></aside>';
}
export const nativeInfoboxScript=String.raw`
 for(const card of document.querySelectorAll('.wiki-infobox')){
  const buttons=[...card.querySelectorAll(':scope > .native-info-content > .native-info-tabs > button')];
  const panels=[...card.querySelectorAll(':scope > .native-info-content > .native-info-panel')];
  if(buttons.length!==2||panels.length!==2)continue;
  const show=key=>{for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.ciTab===key));for(const p of panels)p.hidden=p.dataset.ciPanel!==key;};
  for(const b of buttons)b.addEventListener('click',()=>show(b.dataset.ciTab));
  show('details');
 }
`;
export const nativeInfoboxCss=`
.wiki-infobox{--ci-color:#82a9d1;--ci-line:#39485a;--ci-muted:#a9bdd1;--ci-surface:#18212e;--ci-surface2:#111a27;--ci-fg:#e3e9f1;box-sizing:border-box;float:right;width:clamp(270px,38%,350px);max-width:100%;margin:0 0 18px 18px;padding:.6rem .8rem .8rem;background:var(--ci-surface);border:1px solid var(--ci-line);border-radius:14px;box-shadow:0 10px 30px #0004;color:var(--ci-fg);overflow-wrap:anywhere}
.native-info-player{--ci-color:#78a89b}.native-info-quest{--ci-color:#d7ad60}.native-info-item{--ci-color:#b39adb}.native-info-location{--ci-color:#70b4ae}.native-info-event{--ci-color:#8a9fdb}.native-info-faction{--ci-color:#d68c94}
.native-bar-left{border-left:5px solid var(--ci-color)}.native-bar-top{border-top:5px solid var(--ci-color)}
.wiki-infobox [hidden]{display:none!important}.native-info-content{display:flex;flex-direction:column;min-width:0}.native-info-header{min-width:0;margin:.5rem 0 .7rem;position:relative;z-index:1}.native-info-topline{display:flex;align-items:center;justify-content:space-between;gap:.4rem;flex-wrap:wrap;margin-bottom:.5rem}.native-info-type{font-size:.72rem;font-weight:800;text-transform:uppercase;letter-spacing:.11em;border:1px solid color-mix(in srgb,var(--ci-color) 70%,transparent);border-radius:6px;color:var(--ci-color);padding:.34rem .56rem;background:color-mix(in srgb,var(--ci-color) 8%,transparent)}.native-info-status{border:1px solid color-mix(in srgb,currentColor 60%,transparent);border-radius:100px;font-weight:700;font-size:.76rem;padding:.2rem .6rem;background:#6c598021;color:#c8bcdc}.native-info-status-positive{color:#a8d7b6;background:#47715321}.native-info-status-negative{color:#ecaaaa;background:#85444421}.native-info-status p{margin:0!important;display:inline}.native-info-title{font-size:1.58rem;line-height:1.18;letter-spacing:-.025em;font-weight:780}.native-info-description{font-size:.88rem;line-height:1.45;margin:.5rem 0;color:var(--ci-fg)}.native-info-description p{margin:.25rem 0!important}
.native-info-art{min-width:0;max-width:100%}.native-info-art>img{display:block;width:100%;height:auto;object-fit:contain;border:1px solid var(--ci-line);border-radius:9px;background:var(--ci-surface2)}.wiki-infobox .wiki-carousel{margin:.35rem 0 .6rem;padding:0;border:0;border-radius:9px;background:transparent}.wiki-infobox .carousel-frame>img{max-height:800px;width:100%;height:auto;object-fit:contain}.wiki-infobox .carousel-slide figcaption{font-size:.82rem;color:var(--ci-muted);padding:.35rem 0}.native-layout-c .carousel-controls button{width:30px;height:30px;font-size:22px}.native-layout-c .carousel-controls [data-carousel-expand]{font-size:16px}.native-layout-c .carousel-count{font-size:.68rem}

.native-info-tabs{display:flex;gap:.28rem;margin:.55rem 0 .35rem;padding:.22rem;border:1px solid var(--ci-line);border-radius:9px;background:var(--ci-surface2)}.native-info-tabs button{flex:1 1 0;appearance:none;border:0;border-radius:6px;background:transparent;color:var(--ci-muted);font-size:.83rem;font-weight:650;line-height:1.3;padding:.47rem .4rem;cursor:pointer}.native-info-tabs button[aria-pressed="true"]{color:var(--ci-fg);background:color-mix(in srgb,var(--ci-color) 22%,var(--ci-surface))}.native-info-tabs button:focus-visible{outline:2px solid var(--ci-color);outline-offset:2px}.native-info-panel{min-width:0;font-size:.92rem;padding:.22rem 0 .3rem}.native-info-group{margin:.3rem 0 .8rem}.native-info-group-title{font-size:.73rem;font-weight:800;text-transform:uppercase;letter-spacing:.095em;color:var(--ci-color);background:color-mix(in srgb,var(--ci-color) 17%,var(--ci-surface));padding:.25rem .4rem;border-radius:4px;margin:.5rem 0 .2rem}.native-info-row{display:grid;grid-template-columns:minmax(0,37%) minmax(0,63%);gap:.15rem;border-bottom:1px solid var(--ci-line);padding:.34rem .2rem;align-items:start}.native-info-row:last-child{border-bottom:0}.native-info-row>span{color:var(--ci-muted);font-weight:650;overflow-wrap:anywhere}.native-info-row>div{min-width:0;line-height:1.52;overflow-wrap:anywhere}.native-info-row p,.native-info-chip p,.native-info-fact p{margin:0!important}.native-info-row ul{padding-left:1.08rem;margin:0}.native-info-chips{display:flex;flex-wrap:wrap;gap:.28rem}.native-info-chip{display:inline-block;max-width:100%;padding:.25rem .47rem;border:1px solid color-mix(in srgb,var(--ci-color) 32%,var(--ci-line));border-radius:6px;background:color-mix(in srgb,var(--ci-color) 12%,var(--ci-surface2));font-size:.86em;line-height:1.3;overflow-wrap:anywhere}
.native-info-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.4rem;margin:.25rem 0 .65rem}.native-info-fact{padding:.4rem;min-width:0;border:1px solid var(--ci-line);border-radius:7px;background:color-mix(in srgb,var(--ci-color) 7%,var(--ci-surface2));font-size:.8rem;overflow-wrap:anywhere}.native-info-fact>span{display:block;color:var(--ci-muted);font-size:.65rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;margin-bottom:.2rem}
.native-layout-a .native-info-header{order:-2}.native-layout-a .native-info-art{order:-1}
.native-layout-b{background:linear-gradient(180deg,var(--ci-surface),var(--ci-surface2))}.native-layout-b .native-info-art{order:-2}.native-layout-b .native-info-header{order:-1;margin:.2rem 0 .55rem}.native-layout-b .native-info-title{text-shadow:0 2px 8px #000c;font-size:1.6rem}.native-layout-b .native-info-description{padding:.55rem .65rem;border-left:3px solid var(--ci-color);border-radius:2px 7px 7px 2px;background:color-mix(in srgb,var(--ci-color) 10%,var(--ci-surface))}
.native-layout-c{width:clamp(310px,46%,430px)}.native-layout-c .native-info-content{display:grid;grid-template-columns:minmax(0,41%) minmax(0,59%);gap:.4rem;align-items:start}.native-layout-c .native-info-art{grid-column:1;grid-row:1}.native-layout-c .native-info-header{grid-column:2;grid-row:1;margin:.3rem 0;font-size:.85rem}.native-layout-c .native-info-title{font-size:1.34rem}.native-layout-c.native-no-image .native-info-header{grid-column:1/-1}.native-layout-c .native-info-tabs,.native-layout-c .native-info-panel{grid-column:1/-1}
.native-layout-d{background:linear-gradient(130deg,color-mix(in srgb,var(--ci-color) 8%,var(--ci-surface)),var(--ci-surface) 55%);float:none;width:100%;margin:0 0 16px}.native-layout-d .native-info-content{container-type:inline-size;display:grid;grid-template-columns:minmax(0,37fr) minmax(0,63fr);gap:.4rem .7rem;align-items:start}.native-layout-d .native-info-header{grid-column:2;grid-row:1;padding:.45rem .15rem .7rem .1rem;margin:0}.native-layout-d .native-info-title{font-family:Georgia,Cambria,serif;font-size:1.66rem;font-weight:700}.native-layout-d .native-info-art{grid-column:1;grid-row:1;min-width:0}.native-layout-d .native-info-facts{display:none}.native-layout-d.native-no-image .native-info-header{grid-column:1/-1}.native-layout-d.native-no-image .native-info-art{grid-column:1/-1;grid-row:2}.native-layout-d .native-info-tabs,.native-layout-d .native-info-panel{grid-column:1/-1;min-width:0}.native-layout-d .carousel-controls{flex-wrap:wrap;justify-content:center;gap:.25rem}.native-layout-d .carousel-count{white-space:nowrap}
@container(max-width:340px){.native-layout-d .native-info-header{grid-column:1/-1;grid-row:1;padding:.4rem .15rem .6rem}.native-layout-d .native-info-art{grid-column:1/-1;grid-row:2}}
.wiki-infobox~.entity-section,.wiki-infobox~.callout{display:flow-root;min-width:0;overflow-wrap:anywhere}.reader-content:has(>.wiki-infobox)::after{content:'';display:block;clear:both}
@media(max-width:760px){.wiki-infobox{float:none;width:100%;max-width:100%;margin:0 0 16px}.wiki-infobox~.entity-section,.wiki-infobox~.callout{display:block}.native-info-row{grid-template-columns:minmax(0,33%) minmax(0,67%)}.native-layout-c .native-info-content{display:flex;flex-direction:column;gap:0}.native-layout-c .native-info-art{width:100%;order:-1}.native-layout-c .native-info-header{order:-2}.native-layout-c .native-info-panel,.native-layout-c .native-info-tabs{width:100%}}
`;
