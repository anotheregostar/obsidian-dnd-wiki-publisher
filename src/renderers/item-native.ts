import {array,record,type Metadata,type Note,type ProjectedNote} from '../core/model.js';
import {dateKey,formatDate} from '../core/chronology.js';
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
 return target.length===1?{date:c.dateLink(target[0],formatDate(date)),chapter:array(target[0].data.chapter).filter(itemKnown)}:{date:esc(formatDate(date)),chapter:[]};
}
const groupCategories=(g:ItemGroup)=>[...new Set([g.category,...g.rows.map(r=>engine.itemActivityCategory(r)).filter((v):v is string=>!!v)])];
async function renderGroup(note:ProjectedNote,g:ItemGroup,c:EntityPageContext){
 const r=g.row.record;
 const heading=r.action==='updated'&&r.custody==='holder_confirmed'?'Holder confirmation':labels[g.category]??human(g.category);
 const title=itemText(r.title),primary=itemNarrative(g.row);
 let content='';
 const seenProse=new Set<string>(),seenFacts=new Set<string>(),facts:string[]=[];
 // Distinct authored narratives remain available; exact copies in correlated
 // rows render once. State attributes remain typed and do not imply transfers.
 for(const row of [g.row,...g.rows.filter(x=>x!==g.row)]){
  const rec=row.record,prose=itemNarrative(row),norm=itemNorm(prose);
  if(itemKnown(prose)&&norm&&!seenProse.has(norm)){
   seenProse.add(norm);const otherTitle=itemText(rec.title);
   if(row!==g.row&&otherTitle&&itemNorm(otherTitle)!==norm&&itemNorm(otherTitle)!==itemNorm(title))content+='<h4>'+esc(otherTitle)+'</h4>';
   const lines=prose.split(/\r?\n/).filter(v=>v.trim()).map(v=>/^(Holder|Notes|Who|Where|During):\s*(\S.*)$/i.exec(v.trim()));
   if(lines.length&&lines.every(Boolean))for(const match of lines)content+='<div><strong>'+esc(match![1])+':</strong> '+await c.value(match![2])+'</div>';
   else content+=await c.value(prose);
  }
  const values:[string,unknown][]=[['Action',row.field==='inventory_log'?rec.action:undefined],['Certainty',rec.certainty],['From',rec.from_holder],['To',rec.to_holder],['Recipient scope',rec.recipient_scope],['Quantity',rec.quantity],['Custody',rec.custody],['Related event',rec.related_event],['Related events',rec.related_events],['Related quests',rec.related_quests],['Location',rec.location],['Participants',rec.participants],['How identified',rec.identification_method],['Identified as',rec.identified_as],['Identification source',rec.identification_reference],['Perspective',rec.perspective],['Status',rec.status]];
  if(row.field==='entity_details'&&rec.section==='state_change'&&itemText(rec.state_key))values.push([stateLabel[String(rec.state_key)]??human(String(rec.state_key)),rec.state_value]);
  for(const [label,value] of values){
   if(!itemKnown(value))continue;
   const key=label+'|'+ JSON.stringify(value);
   if(seenFacts.has(key))continue;seenFacts.add(key);
   facts.push('<div><strong>'+esc(label)+':</strong> '+await itemValue(value,c)+'</div>');
  }
 }
 const when=sessionCell(note,g.row.date,c),chapter=when.chapter.length?'<small class="item-activity-chapter">'+(await Promise.all(when.chapter.map(async v=>(await c.value(v)).replace(/^<p>|<\/p>\s*$/g,'')))).join(' · ')+'</small>':'';
 const distinctTitle=title&&itemNorm(title)!==itemNorm(primary)&&itemNorm(title)!==itemNorm(heading);
 const archive=g.row.path.includes('/9 - Historical Records/')?'<p class="journal-quote-context">Explicit dated historical Item-note account.</p>':'';
 const categories=groupCategories(g);
 return '<tr class="item-native-activity" data-quest-key="'+esc(categories.join(' '))+'"><td>'+when.date+chapter+'</td><td>'+categories.map(key=>'<span class="item-category-badge item-category-'+esc(key)+'">'+esc(labels[key]??human(key))+'</span>').join('')+'</td><td>'+(heading==='Holder confirmation'?'<strong>Holder confirmation</strong> ':'')+(distinctTitle?'<strong>'+esc(title)+'</strong> ':'')+archive+content+(facts.length?fold('Recorded details',facts.join('')):'')+'</td></tr>';

}
export async function renderProjectedItem(note:ProjectedNote,tail:string,c:EntityPageContext,tracking:{state:string;activity:string},owners:Iterable<Note>):Promise<string>{
 const d=note.data,m=projectItemNative(note,c.notes,owners);
 const image=await renderCarousel(note,c);
 let html=c.nativeInfobox?await renderNativeInfobox(note,c,image):'<section class="entity-profile">'+image+'<div class="entity-detail-grid">'+await fields(c,d,[['Item type','item_type'],['Rarity','rarity'],['Status','status'],['First seen','first_appearance'],['Discovery location','discovered_in']])+'</div></section>';
 if(!image&&!c.nativeInfobox&&itemKnown(d.primary_image))html+=muted('Illustration unavailable in this preview.');
 // Permanent source prose remains available; exact identical fields appear once.
 const seen=new Set<string>();
 const reference=async(v:unknown)=>{if(!itemKnown(v))return '';const k=typeof v==='string'?itemNorm(v):JSON.stringify(v);if(seen.has(k))return '';seen.add(k);return itemValue(v,c);};
 const summary=await reference(d.summary)||await reference(d.general_description)||await reference(d.description)||await reference(d.short_description);
 let overview=summary||muted('No item overview recorded.');
 for(const [label,key] of [['General Overview','general_description'],['Brief Description','description'],['Short Description','short_description']]){
  const prose=await reference(d[key]);if(prose)overview+='<h3>'+label+'</h3>'+prose;
 }
 const abilities=await itemValue(d.abilities,c),properties=await itemValue(d.properties,c);
 html+=section('Overview',overview+(abilities?'<h3>Item Abilities</h3>'+abilities:'')+(properties?'<h3>Properties</h3>'+properties:''));
 // Do not re-derive the holder. The prior pinned custody model handles
 // uncertainty, party receipt and explicit confirmation without a transfer date.
 const state=record(d.current_state)?d.current_state:{};
 const stored=await fields(c,d,[['Stored holder','current_holder'],['Stored owner','owner'],['Previous holders','previous_holders'],['Stored condition','condition']]);
 const stateFields=await fields(c,state,[['Last known location (item note)','location'],['Condition (item note)','condition'],['Attunement requirement (not attuned to)','attunement'],['Identification / knowledge level (item note)','knowledge_level'],['Identification (item note)','identification'],['Active powers (item note)','active_powers']]);
 const extras=Object.fromEntries(Object.entries(state).filter(([k,v])=>!['location','condition','attunement','knowledge_level','identification','active_powers'].includes(k)&&itemKnown(v)));
 const storedAttunement=itemKnown(d.attunement)&&!itemKnown(state.attunement)?'<div class="entity-field"><span>Attunement requirement (not attuned to)</span><div>'+await itemValue(d.attunement,c)+'</div></div>':'';
 const noteState=stored+stateFields+storedAttunement;
 const storedBody=noteState||Object.keys(extras).length?'<p>Item-note reference. These are not dated Tracking movements; an attunement requirement does not identify the person attuned.</p><div class="entity-detail-grid">'+noteState+'</div>'+await itemValue(extras,c):'';
 // Earlier notes remain as reference rather than new events. Exact same-date
 // milestones already represented by Tracking are omitted, distinct ones kept.
 const history=record(d.ownership_history)?d.ownership_history:undefined;
 const holderRows=history?array(history.holders).filter(record):[];
 let ownership='';
 if(history){
  const discovery=record(history.discovered_by)?history.discovered_by:undefined;
  if(discovery){let desc=await fields(c,discovery,[['Discovered by','who'],['Where','where'],['During','during']]);if(desc)ownership+='<h3>Discovery reference</h3><div class="entity-detail-grid">'+desc+'</div>';}
  if(holderRows.length){
   ownership+='<h3>Earlier recorded holders (undated)</h3><ul>';
   for(const h of holderRows){ownership+='<li>'+await c.value(h.holder)+(itemKnown(h.notes)?' — '+await c.value(h.notes):'')+'</li>';}
   ownership+='</ul>';
  }
  const extra=Object.fromEntries(Object.entries(history).filter(([k,v])=>!['discovered_by','holders'].includes(k)&&itemKnown(v)));ownership+=await itemValue(extra,c);
 }else if(itemKnown(d.ownership_history))ownership=await itemValue(d.ownership_history,c);
 if(m.ownershipReferences.length){ownership+='<h3>Other imported ownership references (not transfers)</h3><ul>';for(const row of m.ownershipReferences)ownership+='<li>'+await c.value(itemNarrative(row))+'</li>';ownership+='</ul>';}
 let earlier='';
 if(m.legacyTimeline.length){earlier='<ul>';for(const row of m.legacyTimeline)earlier+='<li>'+(row.date?esc(formatDate(row.date))+' · ':'Date not established · ')+await itemValue(row.value,c)+'</li>';earlier+='</ul>';}
 html+=section('Current State',tracking.state+fold('Recorded Item-note State',storedBody)+fold('Further Ownership History',ownership),'cyan');
 // Explicit, same-campaign inventory movements, item state, milestones and
 // related-item scenes only. No generic entity context/reference dump.
 html='<div class="character-profile-stack">'+html+'</div>';
 const groups=(await Promise.all(m.groups.map(g=>renderGroup(note,g,c)))).join('');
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
