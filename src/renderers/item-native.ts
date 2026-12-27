import {array,record,type Metadata,type Note,type ProjectedNote} from '../core/model.js';
import {formatDate,linkTarget} from '../core/chronology.js';
import engine from '../vendor/campaign-core/entity-activity-index/engine.js';
import {projectItemNative,itemKnown,itemNarrative,itemNorm,itemText,type ItemGroup} from '../core/item-native-projection.js';
import {renderCarousel} from '../ui/carousel.js';
import {renderNativeInfobox} from '../ui/native-infobox.js';
import type {EntityPageContext} from './entity-pages.js';

const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const human=(v:string)=>v.replace(/_/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
const section=(title:string,body:string,theme='blue')=>body?'<section class="entity-section character-card item-reading-card theme-'+theme+'"><h2>'+esc(title)+'</h2>'+body+'</section>':'';
const fold=(title:string,body:string)=>body?'<details class="session-entry"><summary><span class="session-entry-title">'+esc(title)+'</span></summary><div class="session-entry-inner">'+body+'</div></details>':'';
const muted=(v:string)=>'<p class="journal-empty">'+esc(v)+'</p>';
const fields=(async (c:EntityPageContext,obj:Metadata,pairs:[string,string][])=>{
 let html='';for(const [label,key] of pairs)if(itemKnown(obj[key]))html+='<div class="entity-field"><span>'+esc(label)+'</span><div>'+await itemValue(obj[key],c)+'</div></div>';return html;
});
/** Reference sections use readable labels and natural lists instead of generic
 * YAML-like field keys. Leaf values use existing wiki-link/Markdown sanitization. */
export async function itemValue(value:unknown,c:EntityPageContext):Promise<string>{
 if(!itemKnown(value))return '';
 if(Array.isArray(value))return '<ul>'+ (await Promise.all(value.filter(itemKnown).map(async v=>'<li>'+await itemValue(v,c)+'</li>'))).join('')+'</ul>';
 if(record(value)){
  const label=itemText(value.label),text=value.text??value.description;
  if(label&&itemKnown(text)){
   const extra=Object.entries(value).filter(([k,v])=>!['label','text','description'].includes(k)&&itemKnown(v));
   return '<strong>'+esc(label)+'</strong> '+await itemValue(text,c)+(extra.length?await itemValue(Object.fromEntries(extra),c):'');
  }
  return '<ul>'+ (await Promise.all(Object.entries(value).filter(([,v])=>itemKnown(v)).map(async ([key,v])=>'<li><strong>'+esc(human(key))+':</strong> '+await itemValue(v,c)+'</li>'))).join('')+'</ul>';
 }
 return c.value(value);
}
const labels:Record<string,string>={custody:'Custody',use:'Use',outcome:'Acquisition outcome',discovery:'Discovery',identification:'Identification',attunement:'Attunement',location:'Location',state:'State',milestone:'Milestone',scene:'Related scene',other:'Other activity',active_powers:'Power change'};
const stateLabel:Record<string,string>={identification:'Identification',attunement:'Attuned to',location:'Last known location',condition:'Condition',active_powers:'Active powers'};
function sessionCell(note:ProjectedNote,date:string,c:EntityPageContext){
 const target=c.notes.filter(n=>n.data.type==='sessionsummary'&&n.data.campaign===note.data.campaign&&String(n.data.session_date)===date&&n.path==='1-Campaigns/'+note.data.campaign+'/1 - Session Summaries/'+date+'/'+note.data.campaign+' '+date+' Session Summary.md');
 return target.length===1?{date:c.dateLink(target[0],date),chapter:array(target[0].data.chapter).filter(itemKnown)}:{date:esc(date),chapter:[]};
}
const primaryCategories=(g:ItemGroup)=>[...new Set([g.category,...g.rows.filter(r=>r!==g.initialCustody&&r.field==='entity_details'&&r.record.section==='state_change').map(r=>engine.itemActivityCategory(r)).filter((v):v is string=>!!v)])];
const groupCategories=(g:ItemGroup)=>[...new Set([...primaryCategories(g),...(g.related??[]).flatMap(primaryCategories)])];
const inline=async(c:EntityPageContext,v:unknown)=>(await c.value(v)).replace(/^<p>|<\/p>\s*$/g,'');
const line=async(c:EntityPageContext,label:string,v:unknown)=>'<div class="item-state-line"><strong>'+esc(label)+':</strong> '+await inline(c,v)+'</div>';
function sameActor(c:EntityPageContext,a:unknown,b:unknown){
 if(typeof a!=='string'||typeof b!=='string'||!a.trim()||!b.trim())return false;
 const at=linkTarget(a),bt=linkTarget(b),ar=c.resolve(at),br=c.resolve(bt);
 return ar&&br?ar.path===br.path:at===bt;
}
async function renderGroup(note:ProjectedNote,g:ItemGroup,c:EntityPageContext,currentHolder:unknown){
 const r=g.row.record;
 const heading=r.action==='updated'&&r.custody==='holder_confirmed'?'Holder confirmation':labels[g.category]??human(g.category);
 const title=itemText(r.title),primary=itemNarrative(g.row);
 const lines=primary.split(/\r?\n/).filter(v=>v.trim()).map(v=>/^(Holder|Notes|Who|Where|During):\s*(\S.*)$/i.exec(v.trim()));
 const structured=lines.length>0&&lines.every(Boolean);
 const recovered=structured?g.related?.find(x=>itemKnown(itemNarrative(x.row))):undefined;
 let content=structured?(recovered?await c.value(itemNarrative(recovered.row)):''):await c.value(primary),supplement='';
 for(const match of structured?lines:[])content+=await line(c,match![1],match![2]);
 const seenProse=new Set([itemNorm(primary),...(recovered?[itemNorm(itemNarrative(recovered.row))]:[])]),seenFacts=new Set<string>();
 for(const row of g.rows){
  const rec=row.record,prose=itemNarrative(row),norm=itemNorm(prose);
  // The native presentation makes discovery and its initial receipt one row;
  // show only primary narrative by default, acquisition notes in the disclosure.
  if(row===g.initialCustody){
   const holder=engine.latestKnownHolder([row]);
   if(holder.status==='holder'&&holder.holder&&!lines.some(m=>m&&/holder/i.test(m[1]))){
    const ref='[['+holder.holder+']]';
    content+=await line(c,sameActor(c,ref,currentHolder)?'Current holder':'Holder at discovery',ref);
   }
   const notes=itemText(rec.details).replace(/^Holder:[^\r\n]*(?:\r?\n|$)/i,'').replace(/^Notes:\s*/i,'');
   if(itemKnown(notes)&&!seenProse.has(itemNorm(notes))){supplement+=await line(c,'Acquisition notes',notes);seenProse.add(itemNorm(notes));}
  }else if(row!==g.row&&itemKnown(prose)&&norm&&!seenProse.has(norm)){
   { supplement+='<div>'+await c.value(prose)+'</div>';seenProse.add(norm); }
  }
  // Only the native exposed typed fields; certainty matters when not confirmed.
  const stateFields:[string,unknown][]=[];
  if(rec.section==='state_change'&&itemText(rec.state_key)){
   if(engine.itemActivityCategory(row)==='identification'){
    const status=itemText(rec.state_value),statusOnly=/^(?:\[unknown\]|unknown|unidentified|not identified|(?:partially |fully )?identified)$/i.test(status);
    stateFields.push(['How identified',rec.identification_method],['Identified as',rec.identified_as??(statusOnly?'':status)]);
    if(statusOnly)stateFields.push(['Identification status',status]);
   }else stateFields.push([stateLabel[String(rec.state_key)]??human(String(rec.state_key)),rec.state_value]);
  }
  // Uncertainty belongs to the recorded prose, not a generic technical details list.
  for(const [label,v] of stateFields){const key=label+'|'+JSON.stringify(v);if(itemKnown(v)&&!seenFacts.has(key)){content+=await line(c,label,v);seenFacts.add(key);}}
 }
 const meta:[string,unknown][]=[['Linked event',r.related_event],['From',g.category==='custody'?r.from_holder:undefined],['To',g.category==='custody'?r.to_holder:undefined],['Related quest',r.related_quests],['Quantity',Number.isSafeInteger(r.quantity)&&Number(r.quantity)>1?r.quantity:undefined]];
 const shown=title+' '+primary+' '+[...seenProse].join(' ');
 for(const [label,v] of meta)if(itemKnown(v)&&!(typeof v==='string'&&shown.includes(v)))supplement+=await line(c,label,v);
 for(const child of g.related??[]){
  if(child===recovered)continue;
  const narrative=itemNarrative(child.row);if(!itemKnown(narrative)||seenProse.has(itemNorm(narrative)))continue;
  seenProse.add(itemNorm(narrative));supplement+='<div class="item-related-account"><span class="item-category-badge item-category-'+esc(child.category)+'">'+esc(labels[child.category]??human(child.category))+'</span>'+await c.value(narrative)+'</div>';
 }
 const transferred=g.category==='custody'&&r.action==='transferred'&&engine.wikilinks(r.from_holder).length===1&&engine.wikilinks(r.to_holder).length===1?'<strong>Transferred: '+await inline(c,r.from_holder)+' → '+await inline(c,r.to_holder)+'</strong>':'';
 if(transferred)content=transferred+content;
 const when=sessionCell(note,g.row.date,c),chapter=when.chapter.length?'<small class="item-activity-chapter">'+(await Promise.all(when.chapter.map(v=>inline(c,v)))).join(' · ')+'</small>':'';
 const distinctTitle=title&&itemNorm(title)!==itemNorm(primary)&&itemNorm(title)!==itemNorm(heading);
 const archive=g.row.path.includes('/9 - Historical Records/')?'<small class="journal-quote-context">Historical record</small>':'';
 const categories=groupCategories(g);
 return '<tr class="item-native-activity" data-quest-key="'+esc(categories.join(' '))+'" data-quest-primary-category="'+esc(g.category)+'"><td>'+when.date+chapter+'</td><td>'+primaryCategories(g).map(key=>'<span class="item-category-badge item-category-'+esc(key)+'">'+esc(labels[key]??human(key))+'</span>').join('')+'</td><td>'+(heading==='Holder confirmation'?'<strong>Holder confirmation</strong> ':'')+(distinctTitle?'<strong>'+esc(title)+'</strong> ':'')+archive+content+(supplement?'<details class="item-activity-extra"><summary aria-label="Show more activity details" title="Show more activity details"> </summary>'+supplement+'</details>':'')+'</td></tr>';
}
type ItemCurrent={custody:ReturnType<typeof engine.latestKnownHolder>;states:ReturnType<typeof engine.itemStateChangeModel>['states'];holderDiffers:boolean};
function stateText(model:ItemCurrent['states'][string]|undefined):string{
 if(model?.status==='confirmed'||model?.status==='unknown')return model.value||'[Unknown]';
 if(model?.status==='uncertain_after')return 'Unconfirmed (later uncertain report)';
 if(model?.status==='conflict')return 'Conflicting records - review required';
 if(model?.status==='unconfirmed')return 'Uncertain report only';
 return '[Unknown]';
}
export async function renderProjectedItem(note:ProjectedNote,tail:string,c:EntityPageContext,tracking:{state:string;activity:string;current?:ItemCurrent},owners:Iterable<Note>):Promise<string>{
 const d=note.data,m=projectItemNative(note,c.notes,owners);
 const image=await renderCarousel(note,c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<section class="entity-profile">'+image+'<div class="entity-detail-grid">'+await fields(c,d,[['Item type','item_type'],['Rarity','rarity'],['Status','status'],['First seen','first_appearance'],['Discovery location','discovered_in']])+'</div></section>';
 if(!image&&!c.nativeInfobox&&itemKnown(d.primary_image))html+=muted('Illustration unavailable in this preview.');
 // Permanent source prose remains available; exact identical fields appear once.
 const seen=new Set<string>();
 const reference=async(v:unknown)=>{if(!itemKnown(v))return '';const k=typeof v==='string'?itemNorm(v):JSON.stringify(v);if(seen.has(k))return '';seen.add(k);return itemValue(v,c);};
 const summary=await reference(d.general_description)||await reference(d.summary)||await reference(d.description)||await reference(d.short_description);
 let overview=summary||muted('No item overview recorded.');
 const abilities=await itemValue(d.abilities,c),properties=await itemValue(d.properties,c);
 html+=section('Overview',overview+(abilities?'<h3>Item Abilities</h3>'+abilities:'')+(properties?fold('Properties',properties):''));
 // Current State mirrors the combined native ownership panel. Stored
 // overrides remain authoritative, while absent leaves use the pinned reducer.
 const state=record(d.current_state)?d.current_state:{};
 const pinned=tracking.current;
 const currentHolder=pinned?.holderDiffers?'Held for review':Object.hasOwn(d,'current_holder')?d.current_holder??'[Unknown]':pinned?.custody.status==='holder'&&pinned.custody.holder?'[['+pinned.custody.holder+']]':pinned?.custody.text||'[Unknown]';
 const location=Object.hasOwn(state,'location')?state.location??'[Unknown]':stateText(pinned?.states.location);
 const attunement=itemKnown(state.attunement_status)?state.attunement_status:stateText(pinned?.states.attunement)==='[Unknown]'&&['not required','not_required','none','no','not applicable'].includes(itemText(state.attunement).toLowerCase())?'Not Required':stateText(pinned?.states.attunement);
 const compactState=await line(c,'Current Holder',currentHolder)+await line(c,'Last Known Location',location)+await line(c,'Attunement Status',attunement)+(pinned?.holderDiffers?'<div class="item-review">'+await line(c,'Stored holder',d.current_holder)+await line(c,'Last confirmed Tracking holder',pinned.custody.holder?'[['+pinned.custody.holder+']]':pinned.custody.text)+'</div>':'');
 const history=record(d.ownership_history)?d.ownership_history:undefined;
 const holderRows=history?array(history.holders).filter(record):[];
 let discoveryLine='',ownershipRows='';
 if(history){
  const discovery=record(history.discovered_by)?history.discovered_by:undefined;
  if(discovery&&[discovery.who,discovery.where,discovery.during].some(itemKnown))discoveryLine=await line(c,'Discovered by',[itemKnown(discovery.who)?discovery.who:'[Unknown]',itemKnown(discovery.where)?'in '+discovery.where:'',itemKnown(discovery.during)?'during '+discovery.during:''].filter(Boolean).join(' '));
  for(const h of holderRows){
   if(sameActor(c,h.holder,currentHolder)||!itemKnown(h.holder)&&!itemKnown(h.notes))continue;
   ownershipRows+='<li>'+(itemKnown(h.holder)?await inline(c,h.holder):'')+(itemKnown(h.notes)?(itemKnown(h.holder)?': ':'')+await inline(c,h.notes):'')+'</li>';
  }
 }
 // Dated confirmed movements are separate from undated ownership references.
 const shown=new Set(holderRows.map(h=>itemNorm(h.holder)+'|'+itemNorm(h.notes)));
 for(const g of m.groups)for(const row of g.rows){
  if(row.path.includes('/9 - Historical Records/')||row.field!=='inventory_log'||row.record.certainty!=='confirmed'||!engine.isItemCustodyMovement(row.record))continue;
  const rec=row.record,holder=rec.to_holder??rec.from_holder;
  const notes=itemText(rec.details).replace(/^Holder:[^\r\n]*(?:\r?\n|$)/i,'').replace(/^Notes:\s*/i,'')||itemText(rec.custody);
  const key=itemNorm(holder)+'|'+itemNorm(notes);if(shown.has(key)||!itemKnown(notes))continue;shown.add(key);
  ownershipRows+='<li>'+(itemKnown(holder)?await inline(c,holder)+': ':'')+await inline(c,notes)+'</li>';
 }
 const ownership=discoveryLine+(ownershipRows?'<ul>'+ownershipRows+'</ul>':muted('No further ownership history recorded.'));
 let earlier='';
 if(m.legacyTimeline.length){earlier='<ul>';for(const row of m.legacyTimeline)earlier+='<li>'+(row.date?esc(formatDate(row.date))+' · ':'Date not established · ')+await itemValue(row.value,c)+'</li>';earlier+='</ul>';}
 html+=section('Current State','<div class="item-custody">'+compactState+fold('Further Ownership History',ownership)+'</div>','cyan');
 // Explicit, same-campaign inventory movements, item state, milestones and
 // related-item scenes only. No generic entity context/reference dump.
 html='<div class="character-profile-stack">'+html+'</div>';
 const groups=(await Promise.all(m.groups.map(g=>renderGroup(note,g,c,currentHolder)))).join('');
 const counts=new Map<string,number>();for(const g of m.groups)for(const key of groupCategories(g))counts.set(key,(counts.get(key)??0)+1);
 const filters='<div class="timeline-toolbar"><div class="timeline-filters"><button type="button" data-quest-filter="all" aria-pressed="true">All ('+m.groups.length+')</button>'+[...counts.entries()].map(([key,n])=>'<button type="button" data-quest-filter="'+esc(key)+'" aria-pressed="false">'+esc(labels[key]??human(key))+' ('+n+')</button>').join('')+'</div></div>';
 html+=section('Significant Activity',(groups?'<div data-quest-filter-group>'+filters+'<table class="quest-history-table item-activity-table"><thead><tr><th>Session Date / Chapter</th><th>Activity</th><th>Details</th></tr></thead><tbody>'+groups+'</tbody></table></div>':muted('No significant dated item activity recorded.'))+fold('Earlier Item-note timeline (retained reference)',earlier));
 const lore=record(d.history_lore)?d.history_lore:undefined;
 const known=lore?await itemValue(lore.known_history,c):await itemValue(d.history_lore,c);
 const rumors=lore?await itemValue(lore.rumors_legends,c):'';
 const loreExtras=lore?Object.fromEntries(Object.entries(lore).filter(([k,v])=>!['known_history','rumors_legends'].includes(k)&&itemKnown(v))):{};
 html+=section('History & Lore',(known?'<h3>Known Lore</h3>'+known:'')+(rumors?'<h3>Rumors, Legends & Suspicions</h3>'+rumors:'')+await itemValue(loreExtras,c),'cyan');
 return html;
}
